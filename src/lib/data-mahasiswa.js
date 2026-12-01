import { cache } from "react";
import { prisma } from "./prisma.js";
import { daftarDokumen } from "./pendaftaran.js";
import { createClient as createSupabaseServerClient } from "./supabase/server.js";

// =============================================================================
// DATA AREA MAHASISWA
// Membaca sesi aktif Supabase Auth dan mengambil profil serta formulir
// pendaftaran calon mahasiswa langsung dari database PostgreSQL via Prisma.
// =============================================================================

/* --------------------------------- HELPER ---------------------------------- */

const PRODI_DEFAULT = { kode: "SI", nama: "Sistem Informasi", fakultas: "Fakultas Ilmu Komputer", jenjang: "S1", akreditasi: "Unggul" };
const JALUR_DEFAULT = { kode: "MANDIRI_RAPOR", nama: "Seleksi Mandiri Nilai Rapor", tanggalPengumumanHasil: "2027-07-15T03:00:00.000Z" };

const sekolahPlaceholder = {
  namaSekolah: "",
  npsn: "",
  jenisSekolah: "SMA",
  jurusan: "",
  tahunLulus: 2027,
  nilaiRataRata: "",
};

/**
 * Ambil data pendaftar yang sedang login dari database PostgreSQL via Prisma.
 * Identitas hanya diambil dari sesi Supabase Auth terverifikasi (tanpa fallback demo).
 */
export const getDataMahasiswa = cache(async (idOrEmail) => {
  let authUser = null;
  let where = null;

  if (idOrEmail) {
    const target = String(idOrEmail).trim();
    where = target.includes("@") ? { email: target.toLowerCase() } : { id: target };
  } else {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: { user } } = await supabase.auth.getUser();
    authUser = user ?? null;
    if (!authUser) return null;

    const emailLower = authUser.email?.toLowerCase().trim();
    where = emailLower
      ? { OR: [{ authUserId: authUser.id }, { email: emailLower }] }
      : { authUserId: authUser.id };
  }

  try {

    const include = {
      asalSekolah: true,
      formulir: {
        include: { prodi: true, jalur: true, berkas: true, tagihan: { orderBy: { createdAt: "desc" } } },
        orderBy: { createdAt: "desc" },
      },
    };

    let maba = await prisma.calonMahasiswa.findFirst({
      where,
      include,
      orderBy: { createdAt: "asc" },
    });

    // Pemulihan otomatis: jika akun sudah ada di Supabase Auth (dan bukan admin)
    // tetapi baris calon_mahasiswa belum terbentuk karena error saat registrasi.
    if (!maba && authUser?.email) {
      const emailLower = authUser.email.toLowerCase().trim();
      const isAdmin = await prisma.admin.findFirst({
        where: { OR: [{ authUserId: authUser.id }, { email: emailLower }] },
        select: { id: true },
      });
      if (!isAdmin) {
        maba = await prisma.calonMahasiswa.create({
          data: {
            authUserId: authUser.id,
            email: emailLower,
            namaLengkap: authUser.user_metadata?.nama_lengkap || emailLower.split("@")[0],
          },
          include,
        });
      }
    }

    if (!maba) return null;

    const f = maba.formulir?.[0] || {
      id: "draft-" + maba.id,
      mahasiswaId: maba.id,
      tahunAkademik: "2027/2028",
      prodi: PRODI_DEFAULT,
      jalur: JALUR_DEFAULT,
      nomorPendaftaran: null,
      langkahTerakhir: 1,
      statusBerkas: "DRAFT",
      statusKelulusan: "BELUM_DITETAPKAN",
      catatanRevisi: null,
      catatanKelulusan: null,
      finalisasiAt: null,
      diverifikasiAt: null,
      ditetapkanAt: null,
      berkas: [],
      tagihan: [],
    };

    return {
      mahasiswa: {
        id: maba.id,
        namaLengkap: maba.namaLengkap,
        email: maba.email,
        nik: maba.nik,
        tempatLahir: maba.tempatLahir,
        tanggalLahir: maba.tanggalLahir ? maba.tanggalLahir.toISOString().split("T")[0] : null,
        jenisKelamin: maba.jenisKelamin,
        noHp: maba.noHp,
        alamat: maba.alamat,
        kotaKabupaten: maba.kotaKabupaten,
        provinsi: maba.provinsi,
      },
      sekolah: maba.asalSekolah
        ? {
            ...maba.asalSekolah,
            nilaiRataRata: String(maba.asalSekolah.nilaiRataRata ?? ""),
          }
        : sekolahPlaceholder,
      formulir: {
        id: f.id,
        mahasiswaId: f.mahasiswaId || maba.id,
        tahunAkademik: f.tahunAkademik || "2027/2028",
        prodi: f.prodi || PRODI_DEFAULT,
        jalur: f.jalur
          ? {
              ...f.jalur,
              biayaPendaftaran:
                f.jalur.biayaPendaftaran != null ? Number(f.jalur.biayaPendaftaran) : 0,
            }
          : JALUR_DEFAULT,
        nomorPendaftaran: f.nomorPendaftaran,
        langkahTerakhir: f.langkahTerakhir ?? 1,
        statusBerkas: f.statusBerkas ?? "DRAFT",
        statusKelulusan: f.statusKelulusan ?? "BELUM_DITETAPKAN",
        catatanRevisi: f.catatanRevisi,
        catatanKelulusan: f.catatanKelulusan,
        finalisasiAt: f.finalisasiAt ? new Date(f.finalisasiAt).toISOString() : null,
        diverifikasiAt: f.diverifikasiAt ? new Date(f.diverifikasiAt).toISOString() : null,
        ditetapkanAt: f.ditetapkanAt ? new Date(f.ditetapkanAt).toISOString() : null,
      },
      berkas: f.berkas || [],
      tagihan: (f.tagihan || []).map((t) => ({
        id: t.id,
        nomorTagihan: t.nomorTagihan,
        deskripsi: t.deskripsi,
        nominal: Number(t.nominal),
        status: t.status,
        metode: t.metode,
        buktiBayarUrl: t.buktiBayarUrl,
        jatuhTempo: new Date(t.jatuhTempo).toISOString(),
        dibayarAt: t.dibayarAt ? new Date(t.dibayarAt).toISOString() : null,
        createdAt: new Date(t.createdAt).toISOString(),
      })),
    };
  } catch (err) {
    console.error("Prisma error in getDataMahasiswa:", err.message);
    return null;
  }
});

/* --------------------------------- HELPER ---------------------------------- */

/** Posisi pendaftar pada stepper 5 tahap: Biodata, Jalur & Prodi, Pembayaran, Berkas, Hasil. */
export function hitungTahap(formulir, tagihan = []) {
  const { statusBerkas, statusKelulusan, langkahTerakhir } = formulir;

  // Jika sudah ada status kelulusan (Lulus / Tidak Lulus)
  if (statusKelulusan && statusKelulusan !== "BELUM_DITETAPKAN") {
    return { indeks: 4, peringatan: false };
  }

  // Jika berkas sudah terverifikasi
  if (statusBerkas === "TERVERIFIKASI") {
    return { indeks: 4, peringatan: false };
  }

  // Jika berkas sedang diverifikasi / dikirim
  if (statusBerkas === "DIKIRIM" || statusBerkas === "DALAM_REVIEW") {
    return { indeks: 3, peringatan: false };
  }

  // Jika berkas revisi
  if (statusBerkas === "REVISI") {
    return { indeks: 3, peringatan: true };
  }

  // Status DRAFT: tentukan berdasarkan langkah & status tagihan
  const isLunas = tagihan?.some((t) => t.status === "LUNAS");

  if (isLunas || langkahTerakhir >= 4) {
    return { indeks: 3, peringatan: false }; // Siap / sedang unggah berkas
  }

  if (langkahTerakhir === 3 || tagihan?.length > 0) {
    return { indeks: 2, peringatan: false }; // Menunggu pembayaran
  }

  if (langkahTerakhir === 2) {
    return { indeks: 1, peringatan: false }; // Pilih jalur & prodi
  }

  return { indeks: 0, peringatan: false }; // Biodata belum selesai
}

/** Gabungkan katalog dokumen untuk jalur ini dengan berkas yang sudah ada di database. */
export function gabungkanBerkas(berkasAda = [], jalurKode) {
  return daftarDokumen(jalurKode).map((d) => {
    const ada = berkasAda.find((b) => b.jenis === d.jenis);
    return {
      ...d,
      berkas: ada ?? null,
      status: ada ? ada.statusVerifikasi : "BELUM_ADA",
    };
  });
}

const tanggalFmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" });
export const formatTanggal = (iso) => (iso ? tanggalFmt.format(new Date(iso)) : "-");
