// =============================================================================
// DATA HALAMAN PUBLIK
// Menyediakan data program studi, jalur pendaftaran, pengumuman, dan statistik
// yang terhubung langsung ke database PostgreSQL via Prisma dengan fallback statis.
// =============================================================================

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { JALUR_RESMI } from "@/lib/pendaftaran";

/* ------------------------------- FOTO ------------------------------------- */
// Letakkan file foto di folder public/images/ dengan nama di bawah ini.
// Kalau file belum ada, tampil placeholder otomatis (tidak error).
export const GAMBAR = {
  hero: "/images/hero.jpg",
  heroKecil: "/images/hero-2.jpg",
  kampus: "/images/kampus.jpg",
  galeri: ["/images/galeri-1.jpg", "/images/galeri-2.jpg", "/images/galeri-3.jpg"],
};

/* --------------------------- PROGRAM STUDI (64) ---------------------------- */
// Tarif UKT per semester untuk golongan 1, 2, 3 menurut rumpun keilmuan.
export const TARIF_RUMPUN = {
  sosial: [500_000, 2_000_000, 4_000_000],
  ekonomi: [500_000, 2_250_000, 4_750_000],
  sains: [500_000, 2_500_000, 5_500_000],
  teknik: [500_000, 3_000_000, 6_500_000],
  kesehatan: [500_000, 3_500_000, 8_000_000],
  kedokteran: [500_000, 5_000_000, 14_000_000],
};

// Entri prodi berupa teks (ikut rumpun fakultas) atau [nama, rumpun].
const FAKULTAS = [
  { nama: "Fakultas Teknik", rumpun: "teknik", prodi: ["Teknik Sipil", "Teknik Mesin", "Teknik Elektro", "Teknik Industri", "Teknik Kimia", "Arsitektur", "Teknik Lingkungan", "Perencanaan Wilayah dan Kota"] },
  { nama: "Fakultas Ilmu Komputer", rumpun: "teknik", prodi: ["Teknik Informatika", "Sistem Informasi", "Sains Data", "Teknologi Informasi", "Keamanan Siber"] },
  { nama: "Fakultas Ekonomi dan Bisnis", rumpun: "ekonomi", prodi: ["Akuntansi", "Manajemen", "Ekonomi Pembangunan", "Bisnis Digital", "Keuangan dan Perbankan", "Kewirausahaan"] },
  { nama: "Fakultas Hukum", rumpun: "sosial", prodi: ["Ilmu Hukum", "Hukum Bisnis", "Hukum Internasional"] },
  { nama: "Fakultas Keguruan dan Ilmu Pendidikan", rumpun: "sosial", prodi: ["Pendidikan Guru Sekolah Dasar", "Pendidikan Guru PAUD", "Pendidikan Matematika", "Pendidikan Bahasa Indonesia", "Pendidikan Bahasa Inggris", "Pendidikan Biologi", "Pendidikan Jasmani"] },
  { nama: "Fakultas Kedokteran dan Ilmu Kesehatan", rumpun: "kesehatan", prodi: [["Pendidikan Dokter", "kedokteran"], "Keperawatan", "Kebidanan", "Farmasi", "Gizi"] },
  { nama: "Fakultas Kesehatan Masyarakat", rumpun: "kesehatan", prodi: ["Kesehatan Masyarakat", "Kesehatan Lingkungan", "Keselamatan dan Kesehatan Kerja"] },
  { nama: "Fakultas Matematika dan Ilmu Pengetahuan Alam", rumpun: "sains", prodi: ["Matematika", "Fisika", "Kimia", "Biologi", "Statistika", "Ilmu Lingkungan"] },
  { nama: "Fakultas Psikologi", rumpun: "sosial", prodi: ["Psikologi", "Bimbingan dan Konseling"] },
  { nama: "Fakultas Ilmu Sosial dan Ilmu Politik", rumpun: "sosial", prodi: ["Ilmu Komunikasi", "Hubungan Internasional", "Ilmu Pemerintahan", "Administrasi Publik", "Sosiologi", "Ilmu Politik"] },
  { nama: "Fakultas Ilmu Budaya", rumpun: "sosial", prodi: ["Sastra Indonesia", "Sastra Inggris", "Sastra Jepang", "Ilmu Sejarah", "Antropologi"] },
  { nama: "Fakultas Pertanian", rumpun: "sains", prodi: ["Agroteknologi", "Agribisnis", "Teknologi Pangan", "Peternakan", "Budidaya Perairan", "Kehutanan", "Teknik Pertanian", "Ilmu Tanah"] },
];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const PRODI_D4 = new Set(["Kebidanan", "Keselamatan dan Kesehatan Kerja"]);
const AKREDITASI = ["Unggul", "Baik Sekali", "Unggul", "Baik Sekali", "Baik"]; // placeholder

export const FAKULTAS_LIST = FAKULTAS.map((f) => f.nama);

export const PRODI = FAKULTAS.flatMap((f) =>
  f.prodi.map((p) => {
    const [nama, rumpun] = typeof p === "string" ? [p, f.rumpun] : p;
    return { nama, rumpun, fakultas: f.nama };
  }),
).map((p, i) => ({
  value: slug(p.nama),
  nama: p.nama,
  fakultas: p.fakultas,
  jenjang: PRODI_D4.has(p.nama) ? "D4" : "S1",
  akreditasi: AKREDITASI[i % AKREDITASI.length],
  ukt: TARIF_RUMPUN[p.rumpun], // [golongan 1, golongan 2, golongan 3]
}));

/* ------------------------------- LAINNYA ---------------------------------- */

export const STATISTIK = [
  { nilai: String(FAKULTAS_LIST.length), label: "Fakultas" },
  { nilai: String(PRODI.length), label: "Program Studi" },
  { nilai: "85%", label: "Serapan Lulusan" },
  { nilai: "Tersedia", label: "KIP-Kuliah" },
];

export const PROFIL = {
  judul: "Kampus yang menyiapkan kamu untuk bekerja dan berkarya",
  deskripsi: [
    "Kurikulum disusun bersama dunia industri agar lulusan siap bekerja dan siap melanjutkan studi. Kelas kecil, dosen yang mudah dijumpai, dan fasilitas yang dipakai setiap hari.",
    "Penerimaan mahasiswa baru dilakukan secara daring dan transparan, dari pendaftaran sampai pengumuman hasil seleksi.",
  ],
  nilai: [
    { judul: "Kurikulum terkini", isi: "Dirancang bersama praktisi industri." },
    { judul: "Dosen berpengalaman", isi: "Mayoritas bergelar magister dan doktor." },
    { judul: "Biaya terjangkau", isi: "UKT bergolongan dan beasiswa KIP-Kuliah." },
  ],
};

export const JALUR = [
  {
    id: "snbp",
    nama: "SNBP",
    subjudul: "Seleksi Prestasi Nasional",
    status: "TUTUP",
    lewatTanggal: true,
    deskripsi: "Jalur prestasi akademik nasional berdasarkan nilai rapor SMA/SMK/MA. Periode pendaftaran telah berakhir.",
    biaya: 0,
    periode: "Pendaftaran Ditutup (Lewat Tanggal 15 Feb 2026)",
    persyaratan: ["Lulusan SMA, SMK, atau MA tahun 2025 sampai 2027", "Nilai rapor semester 1 sampai 5 terunggah", "Peringkat terbaik di sekolah sesuai kuota", "Pas foto dan scan KTP atau KK"],
  },
  {
    id: "snbt",
    nama: "SNBT",
    subjudul: "Tes UTBK Nasional",
    status: "TUTUP",
    lewatTanggal: true,
    deskripsi: "Seleksi nasional melalui Ujian Tulis Berbasis Komputer (UTBK). Periode pendaftaran telah berakhir.",
    biaya: 200_000,
    periode: "Pendaftaran Ditutup (Lewat Tanggal 30 Mar 2026)",
    persyaratan: ["Lulusan SMA, SMK, atau MA tahun 2025 sampai 2027", "Mengikuti tes berbasis komputer sesuai jadwal", "Ijazah atau surat keterangan lulus", "Pas foto dan scan KTP atau KK"],
  },
  {
    id: "mandiri",
    nama: "Mandiri Rapor",
    subjudul: "Seleksi Mandiri Nilai Rapor (Sedang Dibuka)",
    status: "BUKA",
    lewatTanggal: false,
    deskripsi: "Satu-satunya jalur seleksi mandiri yang saat ini dibuka di Universitas ADMITRA. Penilaian murni menggunakan evaluasi nilai rapor semester 1 sampai 5 tanpa ujian tertulis.",
    biaya: 300_000,
    periode: "Pendaftaran Dibuka s.d. 30 Juni 2027",
    persyaratan: [
      "Lulusan SMA, SMK, MA, atau sederajat",
      "Nilai rapor semester 1 sampai 5 terunggah",
      "Pas foto formal dan scan KTP atau KK",
      "Ijazah atau Surat Keterangan Lulus (SKL)",
      "Surat keterangan penghasilan orang tua untuk UKT",
    ],
  },
];

export const JADWAL = [
  { tanggal: "15 Februari 2026", tahap: "Pendaftaran SNBP ditutup", ket: "Periode seleksi prestasi telah berakhir." },
  { tanggal: "30 Maret 2026", tahap: "Pendaftaran SNBT ditutup", ket: "Periode tes UTBK telah berakhir." },
  { tanggal: "Sedang Berlangsung", tahap: "Pendaftaran Mandiri Rapor dibuka", ket: "Satu-satunya jalur mandiri yang buka saat ini." },
  { tanggal: "30 Juni 2027", tahap: "Batas akhir pendaftaran Mandiri Rapor", ket: "Finalisasi berkas dan pembayaran." },
  { tanggal: "15 Juli 2027", tahap: "Pengumuman hasil seleksi", ket: "Hasil tampil di akun pendaftar masing-masing." },
  { tanggal: "1 Agustus 2027", tahap: "Registrasi ulang mahasiswa baru", ket: "Pembayaran UKT dan verifikasi fisik." },
];

export const PENGUMUMAN = [
  { slug: "jadwal-pendaftaran-2027", tanggal: "10 November 2026", judul: "Jadwal pendaftaran mahasiswa baru 2027/2028 resmi dirilis", ringkasan: "Pendaftaran dibuka mulai Februari 2027 melalui tiga jalur." },
  { slug: "beasiswa-kip-kuliah", tanggal: "2 November 2026", judul: "Kuota KIP-Kuliah tersedia di seluruh program studi", ringkasan: "Calon mahasiswa dari keluarga kurang mampu dapat mengajukan lewat portal." },
  { slug: "simulasi-ukt", tanggal: "25 Oktober 2026", judul: "Simulasi UKT kini tersedia di portal", ringkasan: "Hitung estimasi biaya kuliah sebelum mendaftar, tanpa perlu login." },
];

// Kontak placeholder, ganti dengan data institusi sebenarnya.
export const KONTAK = [
  "Jl. Pendidikan No. 1, Semarang, Jawa Tengah",
  "(024) 000 0000",
  "pmb@admitra.ac.id",
  "Senin sampai Jumat, 08.00 sampai 15.00 WIB",
];

/* --------------------------- GETTER DATABASE (PRISMA) --------------------- */

/**
 * Mengambil daftar program studi langsung dari database PostgreSQL.
 */
export const getProdiPublik = cache(async () => {
  try {
    const list = await prisma.programStudi.findMany({
      where: { aktif: true },
      orderBy: [{ fakultas: "asc" }, { nama: "asc" }],
    });
    if (list.length > 0) {
      return list.map((p) => ({
        id: p.id,
        value: slug(p.nama),
        kode: p.kode,
        nama: p.nama,
        fakultas: p.fakultas,
        jenjang: p.jenjang,
        akreditasi: p.akreditasi,
        kuota: p.kuota,
        ukt: Array.isArray(p.tarifUkt)
          ? p.tarifUkt.map((t) => Number(t.biaya))
          : TARIF_RUMPUN.teknik,
      }));
    }
  } catch (err) {
    console.error("Prisma error in getProdiPublik:", err.message);
  }
  return PRODI;
});

/**
 * Mengambil daftar jalur pendaftaran langsung dari database PostgreSQL.
 * @param {boolean} hanyaBuka - jika true, hanya kembalikan yang aktif & belum lewat tanggal.
 */
export const getJalurPublik = cache(async (hanyaBuka = false) => {
  try {
    const list = await prisma.jalurPendaftaran.findMany({
      where: { kode: { in: JALUR_RESMI } },
      orderBy: { kode: "asc" },
    });
    if (list.length > 0) {
      const sekarang = new Date();
      const hasil = list.map((j) => {
        const lewatTanggal = j.tanggalTutup ? new Date(j.tanggalTutup) < sekarang : false;
        const aktifBuka = j.aktif && !lewatTanggal;
        return {
          id: j.kode.toLowerCase().replace(/_/g, "-"),
          kode: j.kode,
          nama: j.nama,
          subjudul: j.kode.includes("RAPOR")
            ? "Seleksi Mandiri Nilai Rapor"
            : j.kode === "SNBP"
            ? "Seleksi Prestasi Nasional"
            : "Seleksi Berbasis Tes",
          deskripsi: j.deskripsi,
          biaya: Number(j.biayaPendaftaran),
          persyaratan: j.persyaratan || [],
          butuhUjianCbt: j.butuhUjianCbt,
          aktif: aktifBuka,
          status: aktifBuka ? "BUKA" : "TUTUP",
          lewatTanggal,
          periode: lewatTanggal
            ? "Pendaftaran Ditutup (Lewat Tanggal)"
            : "Pendaftaran Dibuka s.d. 30 Juni 2027",
          tanggalBuka: j.tanggalBuka ? j.tanggalBuka.toISOString() : null,
          tanggalTutup: j.tanggalTutup ? j.tanggalTutup.toISOString() : null,
        };
      });

      return hanyaBuka ? hasil.filter((j) => j.aktif) : hasil;
    }
  } catch (err) {
    console.error("Prisma error in getJalurPublik:", err.message);
  }
  return hanyaBuka ? JALUR.filter((j) => j.status === "BUKA") : JALUR;
});

/**
 * Mengambil pengumuman resmi yang dipublikasikan langsung dari database PostgreSQL.
 */
export const getPengumumanPublik = cache(async () => {
  try {
    const list = await prisma.pengumuman.findMany({
      where: { dipublikasikan: true },
      orderBy: { publishedAt: "desc" },
    });
    if (list.length > 0) {
      return list.map((p) => ({
        id: p.id,
        slug: p.slug,
        judul: p.judul,
        ringkasan: p.ringkasan,
        isi: p.isi,
        tanggal: p.publishedAt
          ? p.publishedAt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })
          : "",
      }));
    }
  } catch (err) {
    console.error("Prisma error in getPengumumanPublik:", err.message);
  }
  return PENGUMUMAN;
});

/**
 * Mengambil statistik ringkas dari database PostgreSQL.
 */
export const getStatistikPublik = cache(async () => {
  try {
    const [totalFakultas, totalProdi] = await Promise.all([
      prisma.programStudi.findMany({
        where: { aktif: true },
        select: { fakultas: true },
        distinct: ["fakultas"],
      }),
      prisma.programStudi.count({ where: { aktif: true } }),
    ]);

    return [
      { nilai: String(totalFakultas.length || FAKULTAS_LIST.length), label: "Fakultas" },
      { nilai: String(totalProdi || PRODI.length), label: "Program Studi" },
      { nilai: "85%", label: "Serapan Lulusan" },
      { nilai: "Tersedia", label: "KIP-Kuliah" },
    ];
  } catch (err) {
    console.error("Prisma error in getStatistikPublik:", err.message);
    return STATISTIK;
  }
});
