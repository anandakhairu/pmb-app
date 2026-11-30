"use server";

import { z } from "zod";
import { prisma } from "../prisma.js";
import { getDataMahasiswa } from "../data-mahasiswa.js";
import { TENGGAT_TAGIHAN_JAM, daftarDokumen, jenisWajib } from "../pendaftaran.js";
import { simpanOutboxNotifikasi } from "./outbox.js";
import { jalankanOutboxDispatcher } from "./outbox-dispatcher.js";
import { createClient } from "../supabase/server.js";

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
  const admin = await prisma.admin.findFirst({
    where: { authUserId: user.id, aktif: true },
    select: { id: true, nama: true },
  });
  if (!admin) throw new Error("Akun ini bukan panitia PMB yang aktif.");
  return admin;
}

// =============================================================================
// SERVER ACTIONS: DATABASE PERSISTENCE & TIER 2 VALIDATION
// =============================================================================

const verifikasiSchema = z.object({
  formulirId: z.string().uuid("Formulir ID tidak valid"),
  adminId: z.string().uuid().nullable().optional(),
  statusBerkas: z.enum(["TERVERIFIKASI", "REVISI", "DALAM_REVIEW"]),
  catatanRevisi: z.string().nullable().optional(),
  hasilPerBerkas: z.record(
    z.string(),
    z.object({
      status: z.enum(["VALID", "REVISI", "MENUNGGU"]),
      catatan: z.string().optional().default(""),
    })
  ).optional(),
  kirimNotifikasi: z.boolean().default(true),
});

/**
 * Server Action: Menyimpan keputusan verifikasi berkas oleh admin ke database PostgreSQL.
 * Menggunakan transaksi atomik untuk mengupdate status formulir dan setiap berkas.
 */
export async function simpanVerifikasiBerkasAction(payload) {
  const parsed = verifikasiSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const { formulirId, adminId, statusBerkas, catatanRevisi, hasilPerBerkas, kirimNotifikasi } = parsed.data;

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      // 1. Verifikator dari sesi admin; fallback admin aktif pertama (tanpa sesi DB).
      const admin = await tx.admin.findFirst({
        where: adminId ? { id: adminId, aktif: true } : { aktif: true },
        select: { id: true, nama: true },
        orderBy: { createdAt: "asc" },
      });

      // 2. State Machine: Hanya formulir yang sudah dikirim yang dapat diverifikasi admin
      const existingForm = await tx.formulirPendaftaran.findUnique({
        where: { id: formulirId },
      });
      if (!existingForm) throw new Error("Formulir pendaftaran tidak ditemukan");
      if (existingForm.statusBerkas === "DRAFT") {
        throw new Error("Formulir masih berstatus DRAFT dan belum difinalisasi oleh pendaftar.");
      }

      // Verifikasi TERVERIFIKASI hanya sah bila biaya pendaftaran sudah lunas.
      if (statusBerkas === "TERVERIFIKASI") {
        const lunas = await tx.tagihanPembayaran.count({ where: { formulirId, status: "LUNAS" } });
        if (!lunas) {
          throw new Error("Biaya pendaftaran belum lunas. Konfirmasi pembayaran pendaftar terlebih dahulu.");
        }
      }

      // 3. Update status formulir pendaftaran
      const formulirUpdate = await tx.formulirPendaftaran.update({
        where: { id: formulirId },
        data: {
          statusBerkas,
          catatanRevisi: statusBerkas === "REVISI" ? catatanRevisi : null,
          verifikatorId: admin?.id || null,
          diverifikasiAt: new Date(),
        },
      });

      // 3. Update status verifikasi per-berkas jika ada data detail berkas
      if (hasilPerBerkas) {
        for (const [berkasId, detail] of Object.entries(hasilPerBerkas)) {
          await tx.berkasDokumen.updateMany({
            where: { id: berkasId, formulirId },
            data: {
              statusVerifikasi: detail.status,
              catatan: detail.catatan || null,
            },
          });
        }
      }

      // 4. Persist intent notifikasi secara atomik ke Transactional Outbox (PostgreSQL)
      if (kirimNotifikasi && formulirUpdate.mahasiswaId) {
        const pesanBody =
          statusBerkas === "TERVERIFIKASI"
            ? "Selamat! Berkas pendaftaran Anda telah dinyatakan VALID oleh panitia."
            : "Ada berkas yang memerlukan revisi. Silakan periksa catatan perbaikan di portal.";

        // Status berkas DIKIRIM juga dipakai saat pendaftar sudah submit tapi belum
        // bayar; admin yang memverifikasi berkas ikut menagih biaya pendaftaran.
        const tagihanBelumLunas =
          statusBerkas === "TERVERIFIKASI" &&
          (await tx.tagihanPembayaran.count({
            where: { formulirId, status: { in: ["BELUM_BAYAR", "MENUNGGU_KONFIRMASI", "KEDALUWARSA"] } },
          })) > 0;

        await simpanOutboxNotifikasi(tx, {
          targetId: formulirUpdate.mahasiswaId,
          targetType: "MAHASISWA",
          judul: statusBerkas === "TERVERIFIKASI" ? "Berkas Terverifikasi" : "Perlu Revisi Berkas",
          pesan: tagihanBelumLunas
            ? `${pesanBody} Namun biaya pendaftaran belum lunas: selesaikan pembayaran di halaman Jalur & pembayaran.`
            : pesanBody,
          url: tagihanBelumLunas ? "/dashboard/jalur" : "/dashboard/berkas",
          tag: `pmb-verifikasi-${formulirId}`,
          idempotencyKey: `verif-${formulirId}-${statusBerkas}`,
        });
      }

      return formulirUpdate;
    }, { maxWait: 15000, timeout: 20000 });

    // Revalidate rute terkait
    await safeRevalidate("/admin");
    await safeRevalidate("/admin/verifikasi");
    await safeRevalidate(`/admin/verifikasi/${formulirId}`);
    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/berkas");
    await safeRevalidate("/dashboard/jalur");

    // 5. Trigger outbox dispatcher di luar transaksi database (non-blocking)
    jalankanOutboxDispatcher(10).catch((err) => {
      console.warn("[Outbox] Dispatcher sweep deferred:", err.message);
    });

    return {
      success: true,
      data: {
        id: hasil.id,
        statusBerkas: hasil.statusBerkas,
        nomorPendaftaran: hasil.nomorPendaftaran,
      },
    };
  } catch (error) {
    console.error("Gagal simpan verifikasi berkas:", error);
    return {
      success: false,
      error: "Gagal menyimpan keputusan verifikasi. Silakan periksa kembali data Anda.",
    };
  }
}

const biodataSchema = z.object({
  mahasiswaId: z.string().uuid("Mahasiswa ID tidak valid"),
  namaLengkap: z.string().trim().min(3).max(150),
  nik: z.string().trim().regex(/^[0-9]{16}$/, "NIK harus 16 digit angka"),
  tempatLahir: z.string().trim().min(1).max(100),
  tanggalLahir: z.string().min(1),
  jenisKelamin: z.enum(["LAKI_LAKI", "PEREMPUAN"]),
  noHp: z.string().trim().regex(/^(\+62|62|0)8[0-9]{8,12}$/),
  alamat: z.string().trim().min(1),
  kotaKabupaten: z.string().trim().min(1).max(100),
  provinsi: z.string().trim().min(1).max(100),
  namaSekolah: z.string().trim().min(1).max(200),
  npsn: z.string().trim().regex(/^([0-9]{8})?$/).optional().nullable(),
  jenisSekolah: z.string().trim().min(1),
  jurusan: z.string().trim().min(1),
  tahunLulus: z.coerce.number().int().min(2000).max(2100),
  nilaiRataRata: z.coerce.number().min(0).max(100),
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
    await prisma.$transaction(async (tx) => {
      // 1. Verifikasi data calon mahasiswa dan kunci status
      const maba = await tx.calonMahasiswa.findUnique({
        where: { id: data.mahasiswaId },
        include: { formulir: true },
      });
      if (!maba) throw new Error("Data calon mahasiswa tidak ditemukan");
      if (maba.formulir?.[0]?.statusBerkas === "TERVERIFIKASI") {
        throw new Error("Biodata tidak dapat diubah karena formulir sudah terverifikasi.");
      }

      // 2. Update profil mahasiswa
      await tx.calonMahasiswa.update({
        where: { id: data.mahasiswaId },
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

      // 2. Upsert data asal sekolah
      await tx.dataAsalSekolah.upsert({
        where: { mahasiswaId: data.mahasiswaId },
        update: {
          namaSekolah: data.namaSekolah,
          npsn: data.npsn || null,
          jenisSekolah: data.jenisSekolah,
          jurusan: data.jurusan,
          tahunLulus: data.tahunLulus,
          nilaiRataRata: data.nilaiRataRata,
        },
        create: {
          mahasiswaId: data.mahasiswaId,
          namaSekolah: data.namaSekolah,
          npsn: data.npsn || null,
          jenisSekolah: data.jenisSekolah,
          jurusan: data.jurusan,
          tahunLulus: data.tahunLulus,
          nilaiRataRata: data.nilaiRataRata,
        },
      });
    }, { maxWait: 15000, timeout: 20000 });

    await safeRevalidate("/dashboard/biodata");
    await safeRevalidate("/dashboard");

    return { success: true };
  } catch (error) {
    console.error("Gagal simpan biodata:", error);
    return {
      success: false,
      error: "Gagal menyimpan biodata. Silakan periksa kembali kelengkapan field.",
    };
  }
}

/**
 * Server Action: Finalisasi pengiriman berkas oleh pendaftar.
 */
export async function finalisasiPendaftaranAction(formulirId) {
  try {
    // Kepemilikan: formulir harus milik pendaftar yang sedang login (cookies tidak bisa dibaca di dalam tx interaktif).
    const { formulir: sesiFormulir } = await getDataMahasiswa();
    if (!sesiFormulir || sesiFormulir.id !== formulirId) {
      throw new Error("Formulir tidak ditemukan untuk akun ini.");
    }

    const hasil = await prisma.$transaction(async (tx) => {
      const formulir = await tx.formulirPendaftaran.findUnique({
        where: { id: formulirId },
        include: { berkas: true },
      });

      if (!formulir) throw new Error("Formulir tidak ditemukan");
      if (formulir.statusBerkas !== "DRAFT" && formulir.statusBerkas !== "REVISI") {
        throw new Error(`Pendaftaran tidak dapat difinalisasi karena status saat ini: ${formulir.statusBerkas}`);
      }

      const dok = await tx.formulirPendaftaran.findUnique({
        where: { id: formulirId },
        include: { berkas: true, jalur: true },
      });

      // Semua dokumen wajib jalur ini harus ada dan belum ditandai perlu revisi.
      const wajib = new Set(jenisWajib(dok.jalur.kode));
      const belum = [...wajib].filter((jenis) => !dok.berkas.some((b) => b.jenis === jenis));
      if (belum.length) {
        const nama = daftarDokumen(dok.jalur.kode).filter((d) => belum.includes(d.jenis)).map((d) => d.nama);
        throw new Error(`Dokumen wajib belum diunggah: ${nama.join(", ")}.`);
      }
      const perluRevisi = dok.berkas.filter((b) => wajib.has(b.jenis) && b.statusVerifikasi === "REVISI");
      if (perluRevisi.length) {
        throw new Error(`Unggah ulang dokumen yang perlu direvisi: ${perluRevisi.map((b) => b.namaFile).join(", ")}.`);
      }

      // Pendaftaran baru sah setelah biaya pendaftaran lunas (CHECK chk_tagihan_bukti).
      const tagihan = await tx.tagihanPembayaran.findFirst({
        where: { formulirId },
        orderBy: { createdAt: "desc" },
      });
      if (tagihan?.status !== "LUNAS") {
        throw new Error("Biaya pendaftaran belum lunas. Selesaikan pembayaran lalu kirim ulang.");
      }

      let nomor = formulir.nomorPendaftaran;
      if (!nomor) {
        const seqRes = await tx.$queryRaw`SELECT nextval('seq_nomor_pendaftaran') as seq`;
        const nextNum = Number(seqRes[0]?.seq || 1n);
        nomor = `PMB-2027-${String(nextNum).padStart(6, "0")}`;
      }

      const updatedForm = await tx.formulirPendaftaran.update({
        where: { id: formulirId },
        data: {
          nomorPendaftaran: nomor,
          statusBerkas: "DIKIRIM",
          finalisasiAt: new Date(),
          langkahTerakhir: 4,
        },
      });

      // Persist intent notifikasi secara atomik ke Outbox
      if (updatedForm.mahasiswaId) {
        await simpanOutboxNotifikasi(tx, {
          targetId: updatedForm.mahasiswaId,
          targetType: "MAHASISWA",
          judul: "Pendaftaran Berhasil Dikirim",
          pesan: `Formulir ${updatedForm.nomorPendaftaran} telah diterima panitia dan sedang antre verifikasi.`,
          url: "/dashboard",
          tag: `pmb-finalisasi-${formulirId}`,
          idempotencyKey: `finalisasi-${formulirId}`,
        });
      }

      return updatedForm;
    }, { maxWait: 15000, timeout: 20000 });

    await safeRevalidate("/dashboard/berkas");
    await safeRevalidate("/dashboard");
    await safeRevalidate("/admin/verifikasi");
    // Trigger outbox dispatcher di luar transaksi database (non-blocking)
    jalankanOutboxDispatcher(10).catch((err) => {
      console.warn("[Outbox] Dispatcher sweep deferred:", err.message);
    });
    return { success: true, nomorPendaftaran: hasil.nomorPendaftaran };
  } catch (error) {
    console.error("Gagal finalisasi pendaftaran:", error);
    return {
      success: false,
      error: error.message || "Gagal memfinalisasi berkas pendaftaran. Silakan coba kembali.",
    };
  }
}

const toggleJalurSchema = z.object({
  kodeJalur: z.string().min(1, "Kode jalur wajib diisi"),
  aktif: z.boolean(),
  biayaPendaftaran: z.number().nonnegative().optional(),
});

/**
 * Server Action: Admin membuka atau menutup jalur pendaftaran (misal: Seleksi Mandiri)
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

  try {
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
      error: "Gagal memperbarui status pendaftaran jalur: " + error.message,
    };
  }
}

/**
 * Server Action: Mendaftarkan profil CalonMahasiswa baru ke database Prisma
 */
export async function registrasiAkunAction({ authUserId, email, namaLengkap, noHp }) {
  try {
    const existing = await prisma.calonMahasiswa.findUnique({ where: { email } });
    if (existing) {
      return { success: false, error: "Email sudah terdaftar di sistem." };
    }

    const maba = await prisma.calonMahasiswa.create({
      data: {
        authUserId: authUserId || crypto.randomUUID(),
        email,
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
 * Server Action: Mengambil profil lengkap pengguna (nama lengkap asli sesuai database)
 */
export async function ambilProfilPenggunaAction(email) {
  if (!email) return null;
  const emailLower = email.toLowerCase().trim();

  try {
    // 1. Cek tabel Admin
    const admin = await prisma.admin.findFirst({
      where: { email: emailLower },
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

    // 2. Cek tabel CalonMahasiswa (nama lengkap sesuai ijazah/biodata)
    const maba = await prisma.calonMahasiswa.findFirst({
      where: { email: emailLower },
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
  } catch (err) {
    console.error("Gagal ambil profil pengguna:", err.message);
  }

  // Fallback jika tidak ada di DB
  return {
    email: emailLower,
    nama: emailLower.split("@")[0],
    role: emailLower.includes("admin") ? "ADMIN" : "PENDAFTAR",
  };
}

/**
 * Server Action: Menyimpan pilihan jalur pendaftaran & program studi mahasiswa,
 * serta menerbitkan tagihan pembayaran otomatis jika belum ada tagihan aktif.
 */
export async function simpanPilihanJalurProdiAction({ formulirId, jalurId, prodiId }) {
  if (!formulirId || !jalurId || !prodiId) {
    return { success: false, error: "Formulir, Jalur, dan Program Studi wajib dipilih." };
  }

  try {
    const res = await prisma.$transaction(async (tx) => {
      // 1. Verifikasi formulir
      const formulir = await tx.formulirPendaftaran.findUnique({
        where: { id: formulirId },
        include: { jalur: true, prodi: true },
      });
      if (!formulir) throw new Error("Formulir pendaftaran tidak ditemukan.");
      if (formulir.statusBerkas !== "DRAFT" && formulir.statusBerkas !== "REVISI") {
        throw new Error("Formulir tidak dapat diubah karena status: " + formulir.statusBerkas);
      }

      // 2. Verifikasi jalur
      const jalurDipilih = await tx.jalurPendaftaran.findUnique({
        where: { id: jalurId },
      });
      if (!jalurDipilih) throw new Error("Jalur pendaftaran tidak ditemukan.");

      const sekarang = new Date();
      if (jalurDipilih.tanggalTutup && new Date(jalurDipilih.tanggalTutup) < sekarang) {
        throw new Error(`Pendaftaran jalur ${jalurDipilih.nama} sudah ditutup (lewat tanggal).`);
      }
      if (!jalurDipilih.aktif) {
        throw new Error(`Pendaftaran jalur ${jalurDipilih.nama} saat ini tidak dibuka.`);
      }

      // 3. Verifikasi prodi
      const prodiDipilih = await tx.programStudi.findUnique({
        where: { id: prodiId },
      });
      if (!prodiDipilih) throw new Error("Program studi tidak ditemukan.");

      // 4. Update formulir pendaftaran
      const formulirUpdate = await tx.formulirPendaftaran.update({
        where: { id: formulirId },
        data: {
          jalurId,
          prodiId,
          langkahTerakhir: Math.max(formulir.langkahTerakhir || 1, 3),
        },
      });

      // 5. Cek apakah sudah ada tagihan aktif
      const tagihanAktif = await tx.tagihanPembayaran.findFirst({
        where: {
          formulirId,
          status: { in: ["BELUM_BAYAR", "MENUNGGU_KONFIRMASI", "LUNAS"] },
        },
      });

      let tagihan = tagihanAktif;
      if (!tagihanAktif) {
        // Terbitkan tagihan baru 24 jam ke depan
        const randNum = Math.floor(100000 + Math.random() * 900000);
        const nomorTagihan = `INV-2027-${randNum}`;
        const biaya = Number(jalurDipilih.biayaPendaftaran) || 300_000;

        tagihan = await tx.tagihanPembayaran.create({
          data: {
            formulirId,
            nomorTagihan,
            deskripsi: `Biaya Pendaftaran - ${jalurDipilih.nama}`,
            nominal: biaya,
            status: "BELUM_BAYAR",
            jatuhTempo: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }

      return { formulir: formulirUpdate, tagihan };
    }, { maxWait: 15000, timeout: 20000 });

    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/jalur");
    await safeRevalidate("/dashboard/pembayaran");

    return { success: true, data: res };
  } catch (err) {
    console.error("Gagal simpan pilihan jalur & prodi:", err);
    return { success: false, error: err.message || "Gagal menyimpan pilihan jalur dan prodi." };
  }
}

/**
 * Server Action: Melunasi tagihan biaya pendaftaran (simulasi pembayaran instan / verifikasi bayar).
 */
export async function bayarTagihanPendaftaranAction({ tagihanId, formulirId, metode = "TRANSFER_BANK" }) {
  if (!tagihanId && !formulirId) {
    return { success: false, error: "ID Tagihan atau ID Formulir wajib disertakan." };
  }

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      // 1. Cari tagihan
      const tagihan = tagihanId
        ? await tx.tagihanPembayaran.findUnique({ where: { id: tagihanId }, include: { formulir: true } })
        : await tx.tagihanPembayaran.findFirst({
            where: { formulirId, status: { in: ["BELUM_BAYAR", "MENUNGGU_KONFIRMASI"] } },
            include: { formulir: true },
          });

      if (!tagihan) throw new Error("Tagihan pembayaran tidak ditemukan.");
      if (tagihan.status === "LUNAS") {
        return tagihan; // Sudah lunas
      }

      const metodeValid = ["TRANSFER_BANK", "QRIS"].includes(metode) ? metode : "TRANSFER_BANK";

      // 2. Update status tagihan ke LUNAS
      const updatedTagihan = await tx.tagihanPembayaran.update({
        where: { id: tagihan.id },
        data: {
          status: "LUNAS",
          dibayarAt: new Date(),
          metode: metodeValid,
          buktiBayarUrl: tagihan.buktiBayarUrl || `/bukti/pembayaran-${tagihan.nomorTagihan}.png`,
        },
      });

      // 3. Update langkah formulir ke langkah 4 (siap unggah berkas)
      await tx.formulirPendaftaran.update({
        where: { id: tagihan.formulirId },
        data: {
          langkahTerakhir: Math.max(tagihan.formulir.langkahTerakhir || 1, 4),
        },
      });

      // 4. Catat notifikasi sukses pembayaran ke outbox
      if (tagihan.formulir.mahasiswaId) {
        await simpanOutboxNotifikasi(tx, {
          targetId: tagihan.formulir.mahasiswaId,
          targetType: "MAHASISWA",
          judul: "Pembayaran Biaya Pendaftaran Berhasil",
          pesan: `Biaya pendaftaran (${tagihan.nomorTagihan}) telah terkonfirmasi lunas. Silakan lanjutkan ke tahap Unggah Dokumen.`,
          url: "/dashboard/berkas",
          tag: `pmb-bayar-${tagihan.id}`,
          idempotencyKey: `bayar-${tagihan.id}`,
        });
      }

      return updatedTagihan;
    }, { maxWait: 15000, timeout: 20000 });

    await safeRevalidate("/dashboard");
    await safeRevalidate("/dashboard/pembayaran");
    await safeRevalidate("/dashboard/berkas");

    jalankanOutboxDispatcher(5).catch(() => {});

    return { success: true, data: hasil };
  } catch (err) {
    console.error("Gagal memproses pembayaran:", err);
    return { success: false, error: err.message || "Gagal memproses pembayaran pendaftaran." };
  }
}

/**
 * Server Action: Mengunggah bukti pembayaran manual (transfer bank / resi)
 */
export async function uploadBuktiBayarAction({ tagihanId, buktiUrl, metode = "TRANSFER_BANK" }) {
  if (!tagihanId || !buktiUrl) {
    return { success: false, error: "ID Tagihan dan file bukti pembayaran wajib disertakan." };
  }

  try {
    const metodeValid = ["TRANSFER_BANK", "QRIS"].includes(metode) ? metode : "TRANSFER_BANK";

    const updated = await prisma.tagihanPembayaran.update({
      where: { id: tagihanId },
      data: {
        status: "MENUNGGU_KONFIRMASI",
        buktiBayarUrl: buktiUrl,
        metode: metodeValid,
      },
    });

    await safeRevalidate("/dashboard/pembayaran");
    await safeRevalidate("/dashboard");

    return { success: true, data: updated };
  } catch (err) {
    console.error("Gagal unggah bukti bayar:", err);
    return { success: false, error: err.message || "Gagal menyimpan bukti pembayaran." };
  }
}



