"use server";

import { z } from "zod";
import { prisma } from "../prisma.js";
import { TENGGAT_TAGIHAN_JAM, daftarDokumen, hitungKuotaJalur, jenisWajib } from "../pendaftaran.js";
import { simpanOutboxNotifikasi } from "./outbox.js";
import { jalankanOutboxDispatcher } from "./outbox-dispatcher.js";
import { createClient } from "../supabase/server.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Safe wrapper untuk revalidatePath yang bekerja di Next.js maupun runner standalone test
async function safeRevalidate(path) {
  try {
    const { revalidatePath } = await import("next/cache");
    if (typeof revalidatePath === "function") {
      revalidatePath(path);
    }
  } catch {
    // Abaikan jika dipanggil dari luar runtime Next.js (mis. script pengujian QA)
  }
}

/**
 * Identitas server-side dari cookie sesi Supabase. Tanpa sesi -> null.
 * ID dari client tidak pernah dipercaya untuk kepemilikan maupun audit.
 */
async function identitasSesi() {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data?.user ?? null;
}

/** Akun admin aktif (panitia) untuk user sesi saat ini. */
async function adminSesi() {
  const user = await identitasSesi();
  if (!user) throw new Error("Sesi habis. Silakan login ulang.");
  const emailLower = user.email?.toLowerCase().trim();
  const admin = await prisma.admin.findFirst({
    where: {
      aktif: true,
      ...(emailLower
        ? { OR: [{ authUserId: user.id }, { email: emailLower }] }
        : { authUserId: user.id }),
    },
    select: { id: true, nama: true, email: true, role: true },
  });
  if (!admin) throw new Error("Akun ini bukan panitia PMB yang aktif.");
  return admin;
}

/** Akun calon mahasiswa untuk user sesi saat ini. */
async function mahasiswaSesi() {
  const user = await identitasSesi();
  if (!user) throw new Error("Sesi habis. Silakan login ulang.");
  const emailLower = user.email?.toLowerCase().trim();
  const maba = await prisma.calonMahasiswa.findFirst({
    where: emailLower
      ? { OR: [{ authUserId: user.id }, { email: emailLower }] }
      : { authUserId: user.id },
    select: { id: true, namaLengkap: true, email: true },
  });
  if (!maba) throw new Error("Profil calon mahasiswa tidak ditemukan.");
  return maba;
}

async function buatNomorTagihan(tx) {
  const seqRes = await tx.$queryRaw`SELECT nextval('seq_nomor_tagihan') as seq`;
  const nextNum = Number(seqRes[0]?.seq || 1n);
  return `PNB-2027-${String(nextNum).padStart(6, "0")}`;
}

function pesanErrorPrisma(err, fallback) {
  const msg = String(err?.message || "");
  if (msg.includes("Kuota program studi sudah penuh")) return "Kuota program studi sudah penuh.";
  if (msg.includes("Pendaftaran jalur") && msg.includes("sedang ditutup")) return msg;
  if (msg.includes("chk_maba_tgl_lahir")) return "Tanggal lahir harus sebelum hari ini.";
  if (msg.includes("calon_mahasiswa_nik_key")) return "NIK sudah terdaftar pada akun lain.";
  return err?.message || fallback;
}

// =============================================================================
// SERVER ACTIONS: ADMIN VERIFIKASI & MASTER DATA
// =============================================================================

const verifikasiSchema = z
  .object({
    formulirId: z.string().uuid("Formulir ID tidak valid"),
    statusBerkas: z.enum(["TERVERIFIKASI", "REVISI", "DALAM_REVIEW"]),
    catatanRevisi: z.string().nullable().optional(),
    statusKelulusan: z.enum(["BELUM_DITETAPKAN", "LULUS", "TIDAK_LULUS"]).optional(),
    catatanKelulusan: z.string().nullable().optional(),
    hasilPerBerkas: z
      .record(
        z.string(),
        z.object({
          status: z.enum(["VALID", "REVISI", "MENUNGGU"]),
          catatan: z.string().optional().default(""),
        })
      )
      .optional(),
    kirimNotifikasi: z.boolean().default(true),
  })
  .superRefine((d, ctx) => {
    if (d.statusBerkas === "REVISI" && (!d.catatanRevisi || !d.catatanRevisi.trim())) {
      ctx.addIssue({
        code: "custom",
        path: ["catatanRevisi"],
        message: "Catatan revisi wajib diisi jika status formulir PERLU REVISI.",
      });
    }
    if (d.statusKelulusan && d.statusKelulusan !== "BELUM_DITETAPKAN" && d.statusBerkas !== "TERVERIFIKASI") {
      ctx.addIssue({
        code: "custom",
        path: ["statusKelulusan"],
        message: "Kelulusan hanya boleh ditetapkan jika status berkas TERVERIFIKASI.",
      });
    }
    if (d.hasilPerBerkas) {
      for (const [id, detail] of Object.entries(d.hasilPerBerkas)) {
        if (detail.status === "REVISI" && !detail.catatan.trim()) {
          ctx.addIssue({
            code: "custom",
            path: ["hasilPerBerkas", id],
            message: "Setiap dokumen berstatus REVISI wajib diberi catatan perbaikan.",
          });
        }
      }
    }
  });

/**
 * Server Action: Menyimpan keputusan verifikasi berkas oleh admin ke database PostgreSQL.
 */
export async function simpanVerifikasiBerkasAction(payload) {
  const parsed = verifikasiSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(" "),
    };
  }

  const {
    formulirId,
    statusBerkas,
    catatanRevisi,
    statusKelulusan,
    catatanKelulusan,
    hasilPerBerkas,
    kirimNotifikasi,
  } = parsed.data;

  try {
    const admin = await adminSesi();

    const hasil = await prisma.$transaction(
      async (tx) => {
        const existingForm = await tx.formulirPendaftaran.findUnique({
          where: { id: formulirId },
          include: { jalur: true, prodi: true },
        });
        if (!existingForm) throw new Error("Formulir pendaftaran tidak ditemukan.");
        if (existingForm.statusBerkas === "DRAFT") {
          throw new Error("Formulir masih berstatus DRAFT dan belum difinalisasi oleh pendaftar.");
        }

        // Verifikasi TERVERIFIKASI hanya sah bila jalur gratis atau biaya pendaftaran lunas.
        const butuhBayar = Number(existingForm.jalur?.biayaPendaftaran || 0) > 0;
        if (statusBerkas === "TERVERIFIKASI" && butuhBayar) {
          const lunas = await tx.tagihanPembayaran.count({
            where: { formulirId, status: "LUNAS" },
          });
          if (!lunas) {
            throw new Error("Biaya pendaftaran belum lunas. Pendaftar harus menyelesaikan pembayaran terlebih dahulu.");
          }
        }

        // Cek kuota per jalur (SNBP 20%, SNBT 40%, Mandiri Rapor 40%) saat menetapkan LULUS.
        if (statusKelulusan === "LULUS" && existingForm.statusKelulusan !== "LULUS") {
          const kuotaJalur = hitungKuotaJalur(existingForm.prodi?.kuota);
          const batasJalur = kuotaJalur[existingForm.jalur?.kode];
          if (typeof batasJalur === "number") {
            const terisiJalur = await tx.formulirPendaftaran.count({
              where: {
                prodiId: existingForm.prodiId,
                jalurId: existingForm.jalurId,
                tahunAkademik: existingForm.tahunAkademik,
                statusKelulusan: "LULUS",
                id: { not: formulirId },
              },
            });
            if (terisiJalur >= batasJalur) {
              throw new Error(
                `Kuota jalur ${existingForm.jalur.nama} untuk ${existingForm.prodi.nama} sudah penuh (${terisiJalur}/${batasJalur}).`
              );
            }
          }
        }

        const waktu = new Date();
        const dataUpdate = {
          statusBerkas,
          catatanRevisi: statusBerkas === "REVISI" ? catatanRevisi.trim() : null,
          verifikatorId: admin.id,
          diverifikasiAt: waktu,
        };

        if (statusKelulusan) {
          dataUpdate.statusKelulusan = statusKelulusan;
          dataUpdate.catatanKelulusan =
            statusKelulusan !== "BELUM_DITETAPKAN" ? catatanKelulusan?.trim() || null : null;
          if (statusKelulusan !== "BELUM_DITETAPKAN") {
            dataUpdate.penetapId = admin.id;
            dataUpdate.ditetapkanAt = waktu;
          } else {
            dataUpdate.penetapId = null;
            dataUpdate.ditetapkanAt = null;
          }
        }

        const formulirUpdate = await tx.formulirPendaftaran.update({
          where: { id: formulirId },
          data: dataUpdate,
        });

        if (hasilPerBerkas) {
          for (const [berkasId, detail] of Object.entries(hasilPerBerkas)) {
            if (!UUID_REGEX.test(berkasId)) continue;
            await tx.berkasDokumen.updateMany({
              where: { id: berkasId, formulirId },
              data: {
                statusVerifikasi: detail.status,
                catatan: detail.catatan?.trim() || null,
              },
            });
          }
        }

        if (kirimNotifikasi && formulirUpdate.mahasiswaId) {
          let judul = statusBerkas === "TERVERIFIKASI" ? "Berkas Terverifikasi" : "Perlu Revisi Berkas";
          let pesanBody =
            statusBerkas === "TERVERIFIKASI"
              ? "Selamat! Berkas pendaftaran Anda telah dinyatakan VALID oleh panitia."
              : "Ada berkas yang memerlukan revisi. Silakan periksa catatan perbaikan di portal.";
          let urlTarget = "/dashboard/berkas";

          if (statusKelulusan && statusKelulusan !== "BELUM_DITETAPKAN") {
            if (statusKelulusan === "LULUS") {
              judul = "Selamat! Anda Diterima di ADMITRA";
              pesanBody =
                "Selamat! Anda dinyatakan LULUS seleksi penerimaan mahasiswa baru. Buka portal untuk melihat bukti kelulusan.";
              urlTarget = "/dashboard/kelulusan";
            } else if (statusKelulusan === "TIDAK_LULUS") {
              judul = "Hasil Seleksi PMB ADMITRA";
              pesanBody = "Hasil seleksi telah diumumkan di portal penerimaan mahasiswa baru.";
              urlTarget = "/dashboard/kelulusan";
            }
          }

          await simpanOutboxNotifikasi(tx, {
            targetId: formulirUpdate.mahasiswaId,
            targetType: "MAHASISWA",
            judul,
            pesan: pesanBody,
            url: urlTarget,
            tag: `pmb-verifikasi-${formulirId}`,
            idempotencyKey: `verif-${formulirId}-${statusBerkas}-${statusKelulusan || "none"}-${waktu.getTime()}`,
          });
        }

        return formulirUpdate;
      },
      { maxWait: 15000, timeout: 20000 }
    );

    await safeRevalidate("/admin");
    await safeRevalidate("/admin/verifikasi");
    await safeRevalidate(`/admin/verifikasi/${formulirId}`);
    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/berkas");
    await safeRevalidate("/dashboard/jalur");
    await safeRevalidate("/dashboard/kelulusan");

    jalankanOutboxDispatcher(10).catch((err) => {
      console.warn("[Outbox] Dispatcher sweep deferred:", err.message);
    });

    return {
      success: true,
      data: {
        id: hasil.id,
        statusBerkas: hasil.statusBerkas,
        statusKelulusan: hasil.statusKelulusan,
        nomorPendaftaran: hasil.nomorPendaftaran,
      },
    };
  } catch (error) {
    console.error("Gagal simpan verifikasi berkas:", error);
    return {
      success: false,
      error: pesanErrorPrisma(error, "Gagal menyimpan keputusan verifikasi. Silakan periksa kembali data Anda."),
    };
  }
}

const toggleJalurSchema = z.object({
  kodeJalur: z.string().min(1, "Kode jalur wajib diisi"),
  aktif: z.boolean(),
  biayaPendaftaran: z.number().nonnegative().optional(),
});

/**
 * Server Action: Admin membuka atau menutup jalur pendaftaran.
 */
export async function toggleJalurPendaftaranAction(payload) {
  const parsed = toggleJalurSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Payload tidak valid",
    };
  }

  const { kodeJalur, aktif, biayaPendaftaran } = parsed.data;

  if ((kodeJalur === "SNBP" || kodeJalur === "SNBT") && aktif) {
    return {
      success: false,
      error: `Jalur nasional ${kodeJalur} sudah ditutup permanen dan tidak dapat dibuka kembali.`,
    };
  }

  try {
    await adminSesi();

    const updated = await prisma.jalurPendaftaran.update({
      where: { kode: kodeJalur },
      data: {
        aktif,
        ...(biayaPendaftaran !== undefined ? { biayaPendaftaran } : {}),
      },
    });

    await safeRevalidate("/admin/master-data");
    await safeRevalidate("/");
    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/jalur");

    return {
      success: true,
      data: {
        kode: updated.kode,
        nama: updated.nama,
        aktif: updated.aktif,
        biaya: Number(updated.biayaPendaftaran),
      },
    };
  } catch (error) {
    console.error("Gagal mengubah status jalur pendaftaran:", error);
    return {
      success: false,
      error: error.message || "Gagal memperbarui status pendaftaran jalur.",
    };
  }
}

// =============================================================================
// SERVER ACTIONS: PENDAFTAR (MAHASISWA)
// =============================================================================

const biodataSchema = z.object({
  namaLengkap: z.string().trim().min(3, "Nama minimal 3 karakter").max(150),
  nik: z.string().trim().regex(/^[0-9]{16}$/, "NIK harus 16 digit angka"),
  tempatLahir: z.string().trim().min(1, "Tempat lahir wajib diisi").max(100),
  tanggalLahir: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir tidak valid")
    .refine((v) => new Date(v) < new Date(), "Tanggal lahir harus sebelum hari ini"),
  jenisKelamin: z.enum(["LAKI_LAKI", "PEREMPUAN"]),
  noHp: z.string().trim().regex(/^(\+62|62|0)8[0-9]{8,12}$/, "Format nomor HP tidak valid"),
  alamat: z.string().trim().min(1, "Alamat wajib diisi"),
  kotaKabupaten: z.string().trim().min(1, "Kota/kabupaten wajib diisi").max(100),
  provinsi: z.string().trim().min(1, "Provinsi wajib diisi").max(100),
  namaSekolah: z.string().trim().min(1, "Nama sekolah wajib diisi").max(200),
  npsn: z.string().trim().regex(/^([0-9]{8})?$/, "NPSN harus 8 digit angka").optional().nullable(),
  jenisSekolah: z.string().trim().min(1),
  jurusan: z.string().trim().min(1),
  tahunLulus: z.coerce.number().int().min(2000).max(2100),
  nilaiRataRata: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().replace(",", ".") : v),
    z.coerce.number().min(0, "Nilai minimal 0").max(100, "Nilai maksimal 100")
  ),
});

/**
 * Server Action: Menyimpan update biodata mahasiswa & data sekolah ke database.
 */
export async function simpanBiodataAction(formData) {
  const parsed = biodataSchema.safeParse(formData);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const data = parsed.data;

  try {
    const mabaSesi = await mahasiswaSesi();

    await prisma.$transaction(
      async (tx) => {
        const maba = await tx.calonMahasiswa.findUnique({
          where: { id: mabaSesi.id },
          include: { formulir: { orderBy: { createdAt: "desc" } } },
        });
        if (!maba) throw new Error("Data calon mahasiswa tidak ditemukan.");

        const formAktif = maba.formulir?.[0];
        if (formAktif && formAktif.statusBerkas !== "DRAFT" && formAktif.statusBerkas !== "REVISI") {
          throw new Error("Biodata tidak dapat diubah karena formulir sudah dikirim atau terverifikasi.");
        }

        await tx.calonMahasiswa.update({
          where: { id: mabaSesi.id },
          data: {
            namaLengkap: data.namaLengkap,
            nik: data.nik,
            tempatLahir: data.tempatLahir,
            tanggalLahir: new Date(data.tanggalLahir),
            jenisKelamin: data.jenisKelamin,
            noHp: data.noHp,
            alamat: data.alamat,
            kotaKabupaten: data.kotaKabupaten,
            provinsi: data.provinsi,
          },
        });

        await tx.dataAsalSekolah.upsert({
          where: { mahasiswaId: mabaSesi.id },
          update: {
            namaSekolah: data.namaSekolah,
            npsn: data.npsn || null,
            jenisSekolah: data.jenisSekolah,
            jurusan: data.jurusan,
            tahunLulus: data.tahunLulus,
            nilaiRataRata: data.nilaiRataRata,
          },
          create: {
            mahasiswaId: mabaSesi.id,
            namaSekolah: data.namaSekolah,
            npsn: data.npsn || null,
            jenisSekolah: data.jenisSekolah,
            jurusan: data.jurusan,
            tahunLulus: data.tahunLulus,
            nilaiRataRata: data.nilaiRataRata,
          },
        });

        if (formAktif && formAktif.langkahTerakhir < 2) {
          await tx.formulirPendaftaran.update({
            where: { id: formAktif.id },
            data: { langkahTerakhir: 2 },
          });
        }
      },
      { maxWait: 15000, timeout: 20000 }
    );

    await safeRevalidate("/dashboard/biodata");
    await safeRevalidate("/dashboard");

    return { success: true };
  } catch (error) {
    console.error("Gagal simpan biodata:", error);
    return {
      success: false,
      error: pesanErrorPrisma(error, "Gagal menyimpan biodata. Silakan periksa kembali kelengkapan field."),
    };
  }
}

/**
 * Server Action: Menyimpan pilihan jalur pendaftaran & program studi mahasiswa,
 * serta menerbitkan/memperbarui tagihan pembayaran otomatis.
 */
export async function simpanPilihanJalurProdiAction({ jalurId, prodiId }) {
  if (!jalurId || !prodiId || !UUID_REGEX.test(jalurId) || !UUID_REGEX.test(prodiId)) {
    return { success: false, error: "Jalur dan Program Studi wajib dipilih." };
  }

  try {
    const maba = await mahasiswaSesi();

    const res = await prisma.$transaction(
      async (tx) => {
        const jalurDipilih = await tx.jalurPendaftaran.findUnique({ where: { id: jalurId } });
        if (!jalurDipilih) throw new Error("Jalur pendaftaran tidak ditemukan.");

        const sekarang = new Date();
        if (jalurDipilih.tanggalTutup && new Date(jalurDipilih.tanggalTutup) < sekarang) {
          throw new Error(`Pendaftaran jalur ${jalurDipilih.nama} sudah ditutup (lewat tanggal).`);
        }
        if (!jalurDipilih.aktif) {
          throw new Error(`Pendaftaran jalur ${jalurDipilih.nama} saat ini tidak dibuka.`);
        }

        const prodiDipilih = await tx.programStudi.findUnique({ where: { id: prodiId } });
        if (!prodiDipilih || !prodiDipilih.aktif) {
          throw new Error("Program studi tidak ditemukan atau sedang nonaktif.");
        }

        let formulir = await tx.formulirPendaftaran.findFirst({
          where: { mahasiswaId: maba.id, tahunAkademik: "2027/2028" },
          orderBy: { createdAt: "desc" },
        });

        const biaya = jalurDipilih.biayaPendaftaran != null ? Number(jalurDipilih.biayaPendaftaran) : 0;
        const targetLangkah = biaya === 0 ? 4 : 3;

        let formulirUpdate;
        if (formulir) {
          if (formulir.statusBerkas !== "DRAFT" && formulir.statusBerkas !== "REVISI") {
            throw new Error("Formulir tidak dapat diubah karena status: " + formulir.statusBerkas);
          }

          formulirUpdate = await tx.formulirPendaftaran.update({
            where: { id: formulir.id },
            data: {
              jalurId,
              prodiId,
              langkahTerakhir: Math.max(formulir.langkahTerakhir || 1, targetLangkah),
            },
          });
        } else {
          formulirUpdate = await tx.formulirPendaftaran.create({
            data: {
              mahasiswaId: maba.id,
              jalurId,
              prodiId,
              tahunAkademik: "2027/2028",
              langkahTerakhir: targetLangkah,
              statusBerkas: "DRAFT",
            },
          });
        }

        // Kedaluwarsakan tagihan BELUM_BAYAR yang sudah melewati jatuh tempo.
        await tx.tagihanPembayaran.updateMany({
          where: {
            formulirId: formulirUpdate.id,
            status: "BELUM_BAYAR",
            jatuhTempo: { lte: sekarang },
          },
          data: { status: "KEDALUWARSA" },
        });

        let tagihan = await tx.tagihanPembayaran.findFirst({
          where: {
            formulirId: formulirUpdate.id,
            status: { in: ["BELUM_BAYAR", "MENUNGGU_KONFIRMASI", "LUNAS"] },
          },
        });

        if (biaya > 0) {
          if (!tagihan) {
            const nomorTagihan = await buatNomorTagihan(tx);
            tagihan = await tx.tagihanPembayaran.create({
              data: {
                formulirId: formulirUpdate.id,
                nomorTagihan,
                deskripsi: `Biaya Pendaftaran - ${jalurDipilih.nama}`,
                nominal: biaya,
                status: "BELUM_BAYAR",
                jatuhTempo: new Date(Date.now() + TENGGAT_TAGIHAN_JAM * 60 * 60 * 1000),
              },
            });
          } else if (tagihan.status === "BELUM_BAYAR") {
            tagihan = await tx.tagihanPembayaran.update({
              where: { id: tagihan.id },
              data: {
                deskripsi: `Biaya Pendaftaran - ${jalurDipilih.nama}`,
                nominal: biaya,
              },
            });
          }
        }

        return { formulir: formulirUpdate, tagihan, gratis: biaya === 0 };
      },
      { maxWait: 15000, timeout: 20000 }
    );

    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/jalur");
    await safeRevalidate("/dashboard/pembayaran");
    await safeRevalidate("/dashboard/berkas");

    return { success: true, data: res };
  } catch (err) {
    console.error("Gagal simpan pilihan jalur & prodi:", err);
    return { success: false, error: err.message || "Gagal menyimpan pilihan jalur dan prodi." };
  }
}

/**
 * Server Action: Menerbitkan ulang tagihan baru (24 jam) jika tagihan sebelumnya kedaluwarsa.
 */
export async function terbitkanUlangTagihanAction() {
  try {
    const maba = await mahasiswaSesi();

    const tagihan = await prisma.$transaction(
      async (tx) => {
        const formulir = await tx.formulirPendaftaran.findFirst({
          where: { mahasiswaId: maba.id, tahunAkademik: "2027/2028" },
          include: { jalur: true },
          orderBy: { createdAt: "desc" },
        });
        if (!formulir) throw new Error("Pilih jalur dan program studi terlebih dahulu.");

        const sekarang = new Date();
        await tx.tagihanPembayaran.updateMany({
          where: {
            formulirId: formulir.id,
            status: "BELUM_BAYAR",
            jatuhTempo: { lte: sekarang },
          },
          data: { status: "KEDALUWARSA" },
        });

        const aktif = await tx.tagihanPembayaran.findFirst({
          where: {
            formulirId: formulir.id,
            status: { in: ["BELUM_BAYAR", "MENUNGGU_KONFIRMASI", "LUNAS"] },
          },
        });
        if (aktif) return aktif;

        const biaya = Number(formulir.jalur?.biayaPendaftaran || 0);
        if (biaya <= 0) throw new Error("Jalur ini tidak memerlukan pembayaran.");

        const nomorTagihan = await buatNomorTagihan(tx);
        return await tx.tagihanPembayaran.create({
          data: {
            formulirId: formulir.id,
            nomorTagihan,
            deskripsi: `Biaya Pendaftaran - ${formulir.jalur.nama}`,
            nominal: biaya,
            status: "BELUM_BAYAR",
            jatuhTempo: new Date(Date.now() + TENGGAT_TAGIHAN_JAM * 60 * 60 * 1000),
          },
        });
      },
      { maxWait: 15000, timeout: 20000 }
    );

    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/pembayaran");

    return { success: true, data: { id: tagihan.id, nomorTagihan: tagihan.nomorTagihan } };
  } catch (err) {
    console.error("Gagal terbitkan ulang tagihan:", err);
    return { success: false, error: err.message || "Gagal menerbitkan ulang tagihan." };
  }
}

/**
 * Server Action: Melunasi tagihan biaya pendaftaran milik pendaftar yang sedang login.
 */
export async function bayarTagihanPendaftaranAction({ tagihanId, metode = "TRANSFER_BANK" } = {}) {
  try {
    const maba = await mahasiswaSesi();

    const hasil = await prisma.$transaction(
      async (tx) => {
        const tagihan =
          tagihanId && UUID_REGEX.test(tagihanId)
            ? await tx.tagihanPembayaran.findFirst({
                where: { id: tagihanId, formulir: { mahasiswaId: maba.id } },
                include: { formulir: true },
              })
            : await tx.tagihanPembayaran.findFirst({
                where: {
                  formulir: { mahasiswaId: maba.id },
                  status: { in: ["BELUM_BAYAR", "MENUNGGU_KONFIRMASI", "LUNAS"] },
                },
                include: { formulir: true },
                orderBy: { createdAt: "desc" },
              });

        if (!tagihan) throw new Error("Tagihan pembayaran tidak ditemukan. Pilih jalur dan prodi terlebih dahulu.");
        if (tagihan.status === "LUNAS") return tagihan;

        if (tagihan.status === "KEDALUWARSA" || new Date(tagihan.jatuhTempo) <= new Date()) {
          if (tagihan.status === "BELUM_BAYAR") {
            await tx.tagihanPembayaran.update({
              where: { id: tagihan.id },
              data: { status: "KEDALUWARSA" },
            });
          }
          throw new Error("Tagihan sudah kedaluwarsa. Klik Terbitkan Tagihan Baru untuk membuat tagihan baru.");
        }

        const metodeValid = ["TRANSFER_BANK", "QRIS"].includes(metode) ? metode : "TRANSFER_BANK";

        const updatedTagihan = await tx.tagihanPembayaran.update({
          where: { id: tagihan.id },
          data: {
            status: "LUNAS",
            dibayarAt: new Date(),
            metode: metodeValid,
            buktiBayarUrl: tagihan.buktiBayarUrl || `/bukti/pembayaran-${tagihan.nomorTagihan}.png`,
          },
        });

        await tx.formulirPendaftaran.update({
          where: { id: tagihan.formulirId },
          data: {
            langkahTerakhir: Math.max(tagihan.formulir.langkahTerakhir || 1, 4),
          },
        });

        await simpanOutboxNotifikasi(tx, {
          targetId: maba.id,
          targetType: "MAHASISWA",
          judul: "Pembayaran Biaya Pendaftaran Berhasil",
          pesan: `Biaya pendaftaran (${tagihan.nomorTagihan}) telah terkonfirmasi lunas. Silakan lanjutkan ke tahap Unggah Dokumen.`,
          url: "/dashboard/berkas",
          tag: `pmb-bayar-${tagihan.id}`,
          idempotencyKey: `bayar-${tagihan.id}`,
        });

        return updatedTagihan;
      },
      { maxWait: 15000, timeout: 20000 }
    );

    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/pembayaran");
    await safeRevalidate("/dashboard/berkas");

    jalankanOutboxDispatcher(5).catch(() => {});

    return { success: true, data: { id: hasil.id, status: hasil.status } };
  } catch (err) {
    console.error("Gagal memproses pembayaran:", err);
    return { success: false, error: err.message || "Gagal memproses pembayaran pendaftaran." };
  }
}

/**
 * Server Action: Finalisasi pengiriman berkas oleh pendaftar yang sedang login.
 */
export async function finalisasiPendaftaranAction(formulirId) {
  if (!formulirId || !UUID_REGEX.test(formulirId)) {
    return { success: false, error: "Formulir pendaftaran tidak valid." };
  }

  try {
    const maba = await mahasiswaSesi();

    const hasil = await prisma.$transaction(
      async (tx) => {
        const formulir = await tx.formulirPendaftaran.findFirst({
          where: { id: formulirId, mahasiswaId: maba.id },
          include: { berkas: true, jalur: true },
        });

        if (!formulir) throw new Error("Formulir tidak ditemukan untuk akun ini.");
        if (formulir.statusBerkas !== "DRAFT" && formulir.statusBerkas !== "REVISI") {
          throw new Error(`Pendaftaran tidak dapat difinalisasi karena status saat ini: ${formulir.statusBerkas}`);
        }

        // Semua dokumen wajib harus ada, dan tidak boleh ada berkas berstatus REVISI.
        const wajib = new Set(jenisWajib(formulir.jalur.kode));
        const belum = [...wajib].filter((jenis) => !formulir.berkas.some((b) => b.jenis === jenis));
        if (belum.length) {
          const nama = daftarDokumen(formulir.jalur.kode)
            .filter((d) => belum.includes(d.jenis))
            .map((d) => d.nama);
          throw new Error(`Dokumen wajib belum diunggah: ${nama.join(", ")}.`);
        }

        const perluRevisi = formulir.berkas.filter((b) => b.statusVerifikasi === "REVISI");
        if (perluRevisi.length) {
          throw new Error(
            `Unggah ulang dokumen yang perlu direvisi: ${perluRevisi.map((b) => b.namaFile).join(", ")}.`
          );
        }

        // Jalur berbayar wajib lunas sebelum finalisasi.
        if (Number(formulir.jalur?.biayaPendaftaran || 0) > 0) {
          const lunas = await tx.tagihanPembayaran.count({
            where: { formulirId, status: "LUNAS" },
          });
          if (!lunas) {
            throw new Error("Biaya pendaftaran belum lunas. Selesaikan pembayaran lalu kirim ulang.");
          }
        }

        let nomor = formulir.nomorPendaftaran;
        if (!nomor) {
          const seqRes = await tx.$queryRaw`SELECT nextval('seq_nomor_pendaftaran') as seq`;
          const nextNum = Number(seqRes[0]?.seq || 1n);
          nomor = `PMB-2027-${String(nextNum).padStart(6, "0")}`;
        }

        const waktu = new Date();
        const updatedForm = await tx.formulirPendaftaran.update({
          where: { id: formulirId },
          data: {
            nomorPendaftaran: nomor,
            statusBerkas: "DIKIRIM",
            finalisasiAt: waktu,
            langkahTerakhir: 4,
          },
        });

        await simpanOutboxNotifikasi(tx, {
          targetId: maba.id,
          targetType: "MAHASISWA",
          judul: "Pendaftaran Berhasil Dikirim",
          pesan: `Formulir ${updatedForm.nomorPendaftaran} telah diterima panitia dan sedang antre verifikasi.`,
          url: "/dashboard",
          tag: `pmb-finalisasi-${formulirId}`,
          idempotencyKey: `finalisasi-${formulirId}-${waktu.getTime()}`,
        });

        return updatedForm;
      },
      { maxWait: 15000, timeout: 20000 }
    );

    await safeRevalidate("/dashboard/berkas");
    await safeRevalidate("/dashboard");
    await safeRevalidate("/admin");
    await safeRevalidate("/admin/verifikasi");

    jalankanOutboxDispatcher(10).catch((err) => {
      console.warn("[Outbox] Dispatcher sweep deferred:", err.message);
    });
    return { success: true, nomorPendaftaran: hasil.nomorPendaftaran };
  } catch (error) {
    console.error("Gagal finalisasi pendaftaran:", error);
    return {
      success: false,
      error: pesanErrorPrisma(error, "Gagal memfinalisasi berkas pendaftaran. Silakan coba kembali."),
    };
  }
}

// =============================================================================
// SERVER ACTIONS: REGISTRASI & PROFIL SESI
// =============================================================================

const registrasiSchema = z.object({
  authUserId: z.string().uuid().optional().nullable(),
  email: z.string().trim().email("Format email tidak valid"),
  namaLengkap: z.string().trim().min(3, "Nama minimal 3 karakter").max(150),
  noHp: z.string().trim().regex(/^(\+62|62|0)8[0-9]{8,12}$/, "Format nomor HP tidak valid"),
});

/**
 * Server Action: Mendaftarkan profil CalonMahasiswa baru ke database Prisma.
 */
export async function registrasiAkunAction(payload) {
  const parsed = registrasiSchema.safeParse(payload);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Data registrasi tidak valid." };
  }

  const emailLower = parsed.data.email.toLowerCase();
  const { namaLengkap, noHp } = parsed.data;

  try {
    const userSesi = await identitasSesi();
    const authUserId = userSesi?.id || parsed.data.authUserId || crypto.randomUUID();

    const existing = await prisma.calonMahasiswa.findUnique({ where: { email: emailLower } });
    if (existing) {
      return { success: false, error: "Email sudah terdaftar di sistem." };
    }

    const maba = await prisma.calonMahasiswa.create({
      data: {
        authUserId,
        email: emailLower,
        namaLengkap,
        noHp,
      },
    });

    return { success: true, data: { id: maba.id, email: maba.email } };
  } catch (error) {
    console.error("Gagal registrasi akun:", error);
    return { success: false, error: "Gagal menyimpan data akun: " + error.message };
  }
}

/**
 * Server Action: Mengambil profil pengguna yang sedang login dari sesi Supabase Auth.
 */
export async function ambilProfilPenggunaAction() {
  try {
    const user = await identitasSesi();
    if (!user?.email) return null;
    const emailLower = user.email.toLowerCase().trim();

    const admin = await prisma.admin.findFirst({
      where: {
        aktif: true,
        OR: [{ authUserId: user.id }, { email: emailLower }],
      },
      select: { id: true, nama: true, email: true, role: true },
    });
    if (admin) {
      return {
        id: admin.id,
        email: admin.email,
        nama: admin.nama,
        role: "ADMIN",
      };
    }

    const maba = await prisma.calonMahasiswa.findFirst({
      where: { OR: [{ authUserId: user.id }, { email: emailLower }] },
      select: { id: true, namaLengkap: true, email: true },
    });
    if (maba) {
      return {
        id: maba.id,
        email: maba.email,
        nama: maba.namaLengkap,
        role: "PENDAFTAR",
      };
    }

    return {
      email: emailLower,
      nama: user.user_metadata?.nama_lengkap || emailLower.split("@")[0],
      role: "PENDAFTAR",
    };
  } catch (err) {
    console.error("Gagal ambil profil pengguna:", err.message);
    return null;
  }
}
