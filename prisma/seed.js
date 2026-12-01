try { require("dotenv").config(); } catch { /* dotenv opsional */ }

const crypto = require("node:crypto");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const DOMAIN = "demo.admitra.id";
const PASSWORD_ADMIN = process.env.SEED_ADMIN_PASSWORD || "Admin12345";
const PASSWORD_MABA = process.env.SEED_MABA_PASSWORD || "Maba12345";
const TAHUN_AKADEMIK = "2027/2028";

const hariKe = (n) => new Date(Date.now() + n * 86_400_000);

function hitungKuotaJalur(kuotaTotal) {
  const total = Math.max(0, Number(kuotaTotal) || 0);
  const SNBP = Math.round(total * 0.2);
  const SNBT = Math.round(total * 0.4);
  const MANDIRI_RAPOR = Math.max(0, total - SNBP - SNBT);
  return { total, SNBP, SNBT, MANDIRI_RAPOR };
}

/* -------------------------------------------------------------------------- */
/* Akun Supabase Auth                                                         */
/* -------------------------------------------------------------------------- */

function buatSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.warn("! Kunci Supabase tidak ada di .env: akun Auth TIDAK dibuat.");
    return null;
  }
  try {
    const { createClient } = require("@supabase/supabase-js");
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  } catch {
    console.warn("! Paket @supabase/supabase-js belum terpasang.");
    return null;
  }
}

function uuidDariTeks(teks) {
  const h = crypto.createHash("sha1").update(`admitra-seed:${teks}`).digest("hex");
  const variant = ((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}

async function idAkunAuth(supabase, { email, password, nama }) {
  if (!supabase) return uuidDariTeks(email);

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nama_lengkap: nama },
  });
  if (!error) return data.user.id;

  const { data: daftar, error: errDaftar } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (errDaftar) throw errDaftar;
  const ada = daftar.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!ada) throw error;
  return ada.id;
}

/* -------------------------------------------------------------------------- */
/* Data master: 3 jalur resmi (SNBP 20%, SNBT 40%, Mandiri Rapor 40%)         */
/* -------------------------------------------------------------------------- */

const tarifUkt = (g1, g2, g3) => [
  { golongan: 1, minPenghasilan: 0, maxPenghasilan: 2_000_000, biaya: g1 },
  { golongan: 2, minPenghasilan: 2_000_001, maxPenghasilan: 5_000_000, biaya: g2 },
  { golongan: 3, minPenghasilan: 5_000_001, maxPenghasilan: null, biaya: g3 },
];

const PRODI_MINIMAL = [
  { kode: "SI", nama: "Sistem Informasi", fakultas: "Fakultas Ilmu Komputer", jenjang: "S1", akreditasi: "Unggul", kuota: 120, tarif: tarifUkt(500_000, 3_000_000, 6_500_000) },
  { kode: "TI", nama: "Teknik Informatika", fakultas: "Fakultas Ilmu Komputer", jenjang: "S1", akreditasi: "Unggul", kuota: 100, tarif: tarifUkt(500_000, 3_000_000, 6_500_000) },
  { kode: "ILKOM", nama: "Ilmu Komputer", fakultas: "Fakultas Ilmu Komputer", jenjang: "S1", akreditasi: "Baik Sekali", kuota: 80, tarif: tarifUkt(500_000, 2_750_000, 6_000_000) },
];

const JALUR_RESMI = [
  {
    kode: "SNBP",
    nama: "SNBP",
    butuhUjianCbt: false,
    biayaPendaftaran: 0,
    aktif: false,
    tanggalBuka: new Date("2026-02-01T00:00:00.000Z"),
    tanggalTutup: new Date("2026-02-15T23:59:59.000Z"),
    tanggalPengumumanHasil: new Date("2026-03-01T08:00:00.000Z"),
    deskripsi: "Seleksi Nasional Berdasarkan Prestasi dengan alokasi kuota 20% per program studi. Periode telah selesai dan peserta lolos telah ditetapkan.",
    persyaratan: ["Lulusan SMA/SMK/MA eligible sekolah", "Nilai rapor semester 1 sampai 5", "Alokasi kuota 20% dari daya tampung prodi"],
  },
  {
    kode: "SNBT",
    nama: "SNBT",
    butuhUjianCbt: false,
    biayaPendaftaran: 200_000,
    aktif: false,
    tanggalBuka: new Date("2026-03-01T00:00:00.000Z"),
    tanggalTutup: new Date("2026-03-30T23:59:59.000Z"),
    tanggalPengumumanHasil: new Date("2026-04-15T08:00:00.000Z"),
    deskripsi: "Seleksi Nasional Berdasarkan Tes (UTBK) dengan alokasi kuota 40% per program studi. Periode telah selesai dan peserta lolos telah ditetapkan.",
    persyaratan: ["Peserta UTBK-SNBT nasional", "Ijazah atau SKL resmi", "Alokasi kuota 40% dari daya tampung prodi"],
  },
  {
    kode: "MANDIRI_RAPOR",
    nama: "Seleksi Mandiri Nilai Rapor",
    butuhUjianCbt: false,
    biayaPendaftaran: 300_000,
    aktif: true,
    tanggalBuka: hariKe(-30),
    tanggalTutup: hariKe(60),
    tanggalPengumumanHasil: hariKe(75),
    deskripsi: "Satu-satunya jalur mandiri yang sedang dibuka dengan alokasi sisa kuota 40% per program studi. Penilaian menggunakan nilai rapor semester 1 sampai 5.",
    persyaratan: ["Lulusan SMA, SMK, MA, atau sederajat", "Nilai rapor semester 1 sampai 5", "Pas foto, KTP atau KK, serta ijazah atau SKL", "Alokasi kuota 40% dari daya tampung prodi"],
  },
];

const JALUR_DIHAPUS = ["MANDIRI", "MANDIRI_UTBK"];

/* -------------------------------------------------------------------------- */
/* Pendaftar demo Mandiri Rapor (lintas fakultas & prodi)                     */
/* -------------------------------------------------------------------------- */

const DOKUMEN = {
  PAS_FOTO: { jenis: "PAS_FOTO", file: "pas-foto.jpg", mime: "image/jpeg", ukuran: 412_000 },
  KTP_KK: { jenis: "KTP_KK", file: "ktp-kk.pdf", mime: "application/pdf", ukuran: 865_000 },
  IJAZAH_SKL: { jenis: "IJAZAH_SKL", file: "ijazah-skl.pdf", mime: "application/pdf", ukuran: 1_240_000 },
  RAPOR: { jenis: "RAPOR", file: "rapor.pdf", mime: "application/pdf", ukuran: 2_100_000 },
};

const DOKUMEN_MANDIRI_RAPOR = ["PAS_FOTO", "KTP_KK", "IJAZAH_SKL", "RAPOR"];

const MABA_DEMO = [
  {
    email: "aulia@example.com", nama: "Aulia Rahmawati", jk: "PEREMPUAN", noHp: "081234567890",
    profil: { nik: "3374012345670001", tempatLahir: "Semarang", tanggalLahir: "2008-03-14", alamat: "Jl. Sekaran Raya No. 12", kotaKabupaten: "Kota Semarang", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMA Negeri 1 Semarang", npsn: "20328876", jurusan: "MIPA", nilai: "88.50" },
    prodi: "SI", jalur: "MANDIRI_RAPOR", langkah: 4, statusBerkas: "REVISI", nomor: "PMB-2027-000123",
    finalisasi: -8, verifikator: true,
    catatanRevisi: "Perbaikan scan rapor semester 3.",
    tagihan: { status: "LUNAS", jatuhTempo: -8, dibayar: -8 },
    berkas: { RAPOR: ["REVISI", "Halaman semester 3 terpotong di bagian bawah."] },
  },
  {
    email: `nadia.putri@${DOMAIN}`, nama: "Nadia Putri Rahma", jk: "PEREMPUAN", noHp: "081234567801",
    profil: { tempatLahir: "Semarang", tanggalLahir: "2008-03-14" },
    sekolah: null,
    prodi: "SI", jalur: "MANDIRI_RAPOR", langkah: 2, statusBerkas: "DRAFT",
    tagihan: { status: "BELUM_BAYAR", jatuhTempo: 18 },
    berkas: {},
  },
  {
    email: `raka.aditya@${DOMAIN}`, nama: "Raka Aditya Pratama", jk: "LAKI_LAKI", noHp: "081234567802",
    profil: { nik: "3374010505080002", tempatLahir: "Semarang", tanggalLahir: "2008-05-05", alamat: "Jl. Pandanaran No. 21", kotaKabupaten: "Kota Semarang", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMA Negeri 3 Semarang", npsn: "20328852", jurusan: "IPA", nilai: "86.40" },
    prodi: "TI", jalur: "MANDIRI_RAPOR", langkah: 4, statusBerkas: "DIKIRIM", nomor: "PMB-2027-900002",
    finalisasi: -2,
    tagihan: { status: "LUNAS", jatuhTempo: -2, dibayar: -2 },
    berkas: {},
  },
  {
    email: `salsabila.ayu@${DOMAIN}`, nama: "Salsabila Ayu Lestari", jk: "PEREMPUAN", noHp: "081234567803",
    profil: { nik: "3374014409080003", tempatLahir: "Kendal", tanggalLahir: "2008-09-04", alamat: "Jl. Soekarno Hatta No. 8", kotaKabupaten: "Kendal", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMA Negeri 1 Kendal", npsn: "20301567", jurusan: "IPS", nilai: "88.75" },
    prodi: "SI", jalur: "MANDIRI_RAPOR", langkah: 4, statusBerkas: "DALAM_REVIEW", nomor: "PMB-2027-900003",
    finalisasi: -5, verifikator: true,
    tagihan: { status: "LUNAS", jatuhTempo: -5, dibayar: -5 },
    berkas: {},
  },
  {
    email: `dimas.ardiansyah@${DOMAIN}`, nama: "Dimas Ardiansyah", jk: "LAKI_LAKI", noHp: "081234567804",
    profil: { nik: "3374011212070004", tempatLahir: "Demak", tanggalLahir: "2007-12-12", alamat: "Jl. Sultan Fatah No. 15", kotaKabupaten: "Demak", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMK Negeri 2 Semarang", npsn: "20328911", jurusan: "Teknik Komputer dan Jaringan", nilai: "82.10" },
    prodi: "ILKOM", jalur: "MANDIRI_RAPOR", langkah: 3, statusBerkas: "DRAFT",
    tagihan: { status: "KEDALUWARSA", jatuhTempo: -6 },
    berkas: {},
  },
  {
    email: `anindya.kirana@${DOMAIN}`, nama: "Anindya Kirana Dewi", jk: "PEREMPUAN", noHp: "081234567805",
    profil: { nik: "3374015507080005", tempatLahir: "Salatiga", tanggalLahir: "2008-07-15", alamat: "Jl. Diponegoro No. 40", kotaKabupaten: "Salatiga", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMA Negeri 1 Salatiga", npsn: "20329174", jurusan: "IPA", nilai: "94.20" },
    prodi: "TI", jalur: "MANDIRI_RAPOR", langkah: 4, statusBerkas: "TERVERIFIKASI", statusKelulusan: "LULUS", nomor: "PMB-2027-900005",
    finalisasi: -14, diverifikasi: -10, ditetapkan: -2, verifikator: true, penetap: true,
    catatanKelulusan: "Selamat, Anda diterima di Teknik Informatika. Silakan lakukan registrasi ulang.",
    tagihan: { status: "LUNAS", jatuhTempo: -14, dibayar: -14 },
    berkas: {},
  },
  {
    email: `bima.pratama@${DOMAIN}`, nama: "Bima Pratama Wijaya", jk: "LAKI_LAKI", noHp: "081234567806",
    profil: { nik: "3374011002080006", tempatLahir: "Kudus", tanggalLahir: "2008-02-10", alamat: "Jl. Pemuda No. 18", kotaKabupaten: "Kudus", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMA Negeri 1 Kudus", npsn: "20317488", jurusan: "IPS", nilai: "90.40" },
    prodi: "AKT", jalur: "MANDIRI_RAPOR", langkah: 4, statusBerkas: "DIKIRIM", nomor: "PMB-2027-900006",
    finalisasi: -3,
    tagihan: { status: "LUNAS", jatuhTempo: -3, dibayar: -3 },
    berkas: {},
  },
  {
    email: `clara.sinta@${DOMAIN}`, nama: "Clara Sinta Maharani", jk: "PEREMPUAN", noHp: "081234567807",
    profil: { nik: "3374016106080007", tempatLahir: "Surakarta", tanggalLahir: "2008-06-21", alamat: "Jl. Slamet Riyadi No. 88", kotaKabupaten: "Kota Surakarta", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMA Negeri 4 Surakarta", npsn: "20327969", jurusan: "IPS", nilai: "89.10" },
    prodi: "MNJ", jalur: "MANDIRI_RAPOR", langkah: 4, statusBerkas: "TERVERIFIKASI", nomor: "PMB-2027-900007",
    finalisasi: -4, diverifikasi: -1, verifikator: true,
    tagihan: { status: "LUNAS", jatuhTempo: -4, dibayar: -4 },
    berkas: {},
  },
  {
    email: `fajar.nugroho@${DOMAIN}`, nama: "Fajar Nugroho", jk: "LAKI_LAKI", noHp: "081234567808",
    profil: { nik: "3374011908080008", tempatLahir: "Magelang", tanggalLahir: "2008-08-19", alamat: "Jl. Tentara Pelajar No. 5", kotaKabupaten: "Kota Magelang", provinsi: "Jawa Tengah" },
    sekolah: { namaSekolah: "SMA Negeri 1 Magelang", npsn: "20327563", jurusan: "IPS", nilai: "87.80" },
    prodi: "HKM", jalur: "MANDIRI_RAPOR", langkah: 4, statusBerkas: "DIKIRIM", nomor: "PMB-2027-900008",
    finalisasi: -1,
    tagihan: { status: "LUNAS", jatuhTempo: -1, dibayar: -1 },
    berkas: {},
  },
  {
    email: "irfaannnnr@gmail.com", nama: "Irfan Fatkhurrizal", jk: "LAKI_LAKI", noHp: "081234567899",
    profil: { tempatLahir: "Semarang", tanggalLahir: "2006-01-01" },
    sekolah: null,
    prodi: "SI", jalur: null, langkah: 2, statusBerkas: "DRAFT",
    tagihan: null,
    berkas: {},
  },
];

/* -------------------------------------------------------------------------- */
/* Generator nama & sekolah untuk peserta yang sudah LOLOS SNBP & SNBT        */
/* -------------------------------------------------------------------------- */

const NAMA_DEPAN = [
  "Adi", "Agung", "Aisyah", "Alif", "Amalia", "Andika", "Angga", "Anisa", "Arif", "Ayu",
  "Bagas", "Bayu", "Bintang", "Cahya", "Citra", "Daffa", "Danang", "Desi", "Dewi", "Dian",
  "Eka", "Fadli", "Farah", "Fauzan", "Fitri", "Galih", "Gita", "Hafiz", "Hana", "Hendra",
  "Ilham", "Indah", "Intan", "Irfan", "Joko", "Kartika", "Kevin", "Laras", "Lutfi", "Maya",
  "Nabila", "Naufal", "Nisa", "Putra", "Putri", "Rafi", "Rahma", "Raka", "Rani", "Reza",
  "Rina", "Rizky", "Salsa", "Satria", "Siti", "Syifa", "Taufik", "Tiara", "Wahyu", "Zahra",
];

const NAMA_BELAKANG = [
  "Pratama", "Saputra", "Wijaya", "Kusuma", "Santoso", "Hidayat", "Nugroho", "Ramadhan",
  "Lestari", "Anggraini", "Permata", "Setiawan", "Wibowo", "Utami", "Kurniawan", "Rahmawati",
  "Maulana", "Puspita", "Handayani", "Firdaus", "Syahputra", "Kartini", "Prasetyo", "Cahyani",
];

const SEKOLAH_CONTOH = [
  "SMA Negeri 1 Semarang", "SMA Negeri 3 Semarang", "SMA Negeri 1 Surakarta",
  "SMA Negeri 1 Yogyakarta", "SMA Negeri 1 Magelang", "SMA Negeri 1 Salatiga",
  "SMA Negeri 1 Kudus", "SMA Negeri 1 Purwokerto", "MAN 1 Semarang", "SMK Negeri 7 Semarang",
];

async function seedLolosSnbpSnbt(adminId, idJalur) {
  const prodis = await prisma.programStudi.findMany({
    where: { aktif: true },
    orderBy: [{ fakultas: "asc" }, { kode: "asc" }],
    select: { id: true, kode: true, nama: true, kuota: true },
  });

  // Hitung peserta LULUS yang sudah ada per (prodiId, jalurId) agar 100% idempotent
  const existingCounts = await prisma.formulirPendaftaran.groupBy({
    by: ["prodiId", "jalurId"],
    where: { tahunAkademik: TAHUN_AKADEMIK, statusKelulusan: "LULUS" },
    _count: true,
  });

  const countMap = new Map();
  for (const row of existingCounts) {
    countMap.set(`${row.prodiId}:${row.jalurId}`, row._count);
  }

  const mabaBatch = [];
  const sekolahBatch = [];
  const formulirBatch = [];

  const waktuSnbpFinal = new Date("2026-02-12T08:00:00.000Z");
  const waktuSnbpLulus = new Date("2026-03-01T08:00:00.000Z");
  const waktuSnbtFinal = new Date("2026-03-25T08:00:00.000Z");
  const waktuSnbtLulus = new Date("2026-04-15T08:00:00.000Z");

  let globalIdx = 0;

  for (const prodi of prodis) {
    const target = hitungKuotaJalur(prodi.kuota);

    for (const jalurKode of ["SNBP", "SNBT"]) {
      const jalurId = idJalur[jalurKode];
      const kuotaTarget = target[jalurKode];
      const sudahAda = countMap.get(`${prodi.id}:${jalurId}`) || 0;
      const kurang = Math.max(0, kuotaTarget - sudahAda);

      for (let i = sudahAda + 1; i <= sudahAda + kurang; i++) {
        globalIdx++;
        const kodeBersih = prodi.kode.toLowerCase().replace(/[^a-z0-9]/g, "");
        const seq = String(i).padStart(3, "0");
        const email = `${jalurKode.toLowerCase()}.${kodeBersih}.${seq}@lolos.admitra.id`;
        const mabaId = uuidDariTeks(`maba:${email}`);
        const authUserId = uuidDariTeks(`auth:${email}`);
        const nama = `${NAMA_DEPAN[(globalIdx * 7) % NAMA_DEPAN.length]} ${NAMA_BELAKANG[(globalIdx * 11) % NAMA_BELAKANG.length]}`;
        const jk = globalIdx % 2 === 0 ? "PEREMPUAN" : "LAKI_LAKI";
        const nilai = (85 + ((globalIdx * 13) % 130) / 10).toFixed(2); // 85.00 - 97.90
        const nomor = `${jalurKode}-2027-${prodi.kode.toUpperCase()}-${seq}`;

        mabaBatch.push({
          id: mabaId,
          authUserId,
          email,
          namaLengkap: nama,
          jenisKelamin: jk,
          tempatLahir: "Semarang",
          tanggalLahir: new Date("2008-05-15"),
          kotaKabupaten: "Kota Semarang",
          provinsi: "Jawa Tengah",
        });

        sekolahBatch.push({
          mahasiswaId: mabaId,
          namaSekolah: SEKOLAH_CONTOH[globalIdx % SEKOLAH_CONTOH.length],
          jenisSekolah: "SMA",
          jurusan: globalIdx % 3 === 0 ? "IPS" : "MIPA",
          tahunLulus: 2026,
          nilaiRataRata: nilai,
        });

        formulirBatch.push({
          mahasiswaId: mabaId,
          tahunAkademik: TAHUN_AKADEMIK,
          prodiId: prodi.id,
          jalurId,
          nomorPendaftaran: nomor,
          verifikatorId: adminId,
          penetapId: adminId,
          langkahTerakhir: 4,
          statusBerkas: "TERVERIFIKASI",
          statusKelulusan: "LULUS",
          catatanKelulusan: `Diterima melalui jalur ${jalurKode} pada ${prodi.nama}.`,
          finalisasiAt: jalurKode === "SNBP" ? waktuSnbpFinal : waktuSnbtFinal,
          diverifikasiAt: jalurKode === "SNBP" ? waktuSnbpFinal : waktuSnbtFinal,
          ditetapkanAt: jalurKode === "SNBP" ? waktuSnbpLulus : waktuSnbtLulus,
        });
      }
    }
  }

  // Insert bertahap (chunk 250 baris) agar cepat dan aman terhadap batas parameter Postgres
  const CHUNK = 250;
  for (let i = 0; i < mabaBatch.length; i += CHUNK) {
    await prisma.calonMahasiswa.createMany({ data: mabaBatch.slice(i, i + CHUNK), skipDuplicates: true });
    await prisma.dataAsalSekolah.createMany({ data: sekolahBatch.slice(i, i + CHUNK), skipDuplicates: true });
    await prisma.formulirPendaftaran.createMany({ data: formulirBatch.slice(i, i + CHUNK), skipDuplicates: true });
  }

  return { totalProdi: prodis.length, totalDitambahkan: formulirBatch.length };
}

async function main() {
  const supabase = buatSupabaseAdmin();

  // --- 1. Admin ---
  const emailAdmin = `admin@${DOMAIN}`;
  const authAdmin = await idAkunAuth(supabase, { email: emailAdmin, password: PASSWORD_ADMIN, nama: "Panitia PMB ADMITRA" });
  const admin = await prisma.admin.upsert({
    where: { email: emailAdmin },
    create: { authUserId: authAdmin, email: emailAdmin, nama: "Panitia PMB ADMITRA", role: "SUPER_ADMIN", aktif: true },
    update: { authUserId: authAdmin, nama: "Panitia PMB ADMITRA", role: "SUPER_ADMIN", aktif: true },
  });

  // --- 2. Pastikan prodi dasar tersedia (tidak menghapus 65 prodi yang sudah ada) ---
  for (const p of PRODI_MINIMAL) {
    const data = { nama: p.nama, fakultas: p.fakultas, jenjang: p.jenjang, akreditasi: p.akreditasi, kuota: p.kuota, tarifUkt: p.tarif, aktif: true };
    await prisma.programStudi.upsert({ where: { kode: p.kode }, create: { kode: p.kode, ...data }, update: {} });
  }

  const allProdi = await prisma.programStudi.findMany({ select: { id: true, kode: true } });
  const idProdi = Object.fromEntries(allProdi.map((p) => [p.kode, p.id]));

  // --- 3. Upsert 3 jalur resmi (SNBP 20%, SNBT 40%, MANDIRI_RAPOR 40%) ---
  const idJalur = {};
  for (const j of JALUR_RESMI) {
    const data = {
      nama: j.nama,
      deskripsi: j.deskripsi,
      persyaratan: j.persyaratan,
      butuhUjianCbt: j.butuhUjianCbt,
      biayaPendaftaran: j.biayaPendaftaran,
      tanggalBuka: j.tanggalBuka,
      tanggalTutup: j.tanggalTutup,
      tanggalPengumumanHasil: j.tanggalPengumumanHasil,
      aktif: j.aktif,
    };
    const row = await prisma.jalurPendaftaran.upsert({
      where: { kode: j.kode },
      create: { kode: j.kode, ...data },
      update: data,
    });
    idJalur[j.kode] = row.id;
  }

  // --- 4. Pindahkan formulir lama dari MANDIRI (CBT) / MANDIRI_UTBK ke MANDIRI_RAPOR, lalu hapus jalur lama ---
  const jalurLamaRows = await prisma.jalurPendaftaran.findMany({
    where: { kode: { in: JALUR_DIHAPUS } },
    select: { id: true, kode: true },
  });
  if (jalurLamaRows.length > 0) {
    const oldIds = jalurLamaRows.map((r) => r.id);
    await prisma.formulirPendaftaran.updateMany({
      where: { jalurId: { in: oldIds } },
      data: { jalurId: idJalur.MANDIRI_RAPOR, jadwalUjianId: null },
    });
    await prisma.jadwalUjianCbt.deleteMany({ where: { jalurId: { in: oldIds } } });
    await prisma.jalurPendaftaran.deleteMany({ where: { id: { in: oldIds } } });
    console.log(`Dihapus jalur lama: ${jalurLamaRows.map((r) => r.kode).join(", ")}`);
  }

  // --- 5. Akun demo Mandiri Rapor (dengan Supabase Auth) ---
  for (const m of MABA_DEMO) {
    const prodiId = idProdi[m.prodi] || idProdi.SI;
    const authId = await idAkunAuth(supabase, { email: m.email, password: PASSWORD_MABA, nama: m.nama });

    const profil = {
      namaLengkap: m.nama, jenisKelamin: m.jk, noHp: m.noHp,
      nik: m.profil.nik ?? null,
      tempatLahir: m.profil.tempatLahir ?? null,
      tanggalLahir: m.profil.tanggalLahir ? new Date(m.profil.tanggalLahir) : null,
      alamat: m.profil.alamat ?? null,
      kotaKabupaten: m.profil.kotaKabupaten ?? null,
      provinsi: m.profil.provinsi ?? null,
    };
    const maba = await prisma.calonMahasiswa.upsert({
      where: { email: m.email },
      create: { authUserId: authId, email: m.email, ...profil },
      update: { authUserId: authId, ...profil },
    });

    if (m.sekolah) {
      const sekolah = {
        namaSekolah: m.sekolah.namaSekolah, npsn: m.sekolah.npsn,
        jenisSekolah: m.sekolah.namaSekolah.startsWith("SMK") ? "SMK" : "SMA",
        jurusan: m.sekolah.jurusan, tahunLulus: 2026, nilaiRataRata: m.sekolah.nilai,
      };
      await prisma.dataAsalSekolah.upsert({
        where: { mahasiswaId: maba.id },
        create: { mahasiswaId: maba.id, ...sekolah },
        update: sekolah,
      });
    }

    if (!m.jalur || !idJalur[m.jalur]) continue;

    const formulirData = {
      nomorPendaftaran: m.nomor ?? null,
      prodiId,
      jalurId: idJalur[m.jalur],
      verifikatorId: m.verifikator ? admin.id : null,
      penetapId: m.penetap ? admin.id : null,
      langkahTerakhir: m.langkah,
      statusBerkas: m.statusBerkas,
      statusKelulusan: m.statusKelulusan ?? "BELUM_DITETAPKAN",
      catatanRevisi: m.catatanRevisi ?? null,
      catatanKelulusan: m.catatanKelulusan ?? null,
      finalisasiAt: m.finalisasi != null ? hariKe(m.finalisasi) : null,
      diverifikasiAt: m.diverifikasi != null ? hariKe(m.diverifikasi) : null,
      ditetapkanAt: m.ditetapkan != null ? hariKe(m.ditetapkan) : null,
    };
    const formulir = await prisma.formulirPendaftaran.upsert({
      where: { mahasiswaId_tahunAkademik: { mahasiswaId: maba.id, tahunAkademik: TAHUN_AKADEMIK } },
      create: { mahasiswaId: maba.id, tahunAkademik: TAHUN_AKADEMIK, ...formulirData },
      update: formulirData,
    });

    if (m.tagihan) {
      const nomorTagihan = `PNB-SEED-${m.email.split("@")[0].replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 12)}`;
      const existingTagihan = await prisma.tagihanPembayaran.findFirst({
        where: { formulirId: formulir.id, status: { in: ["BELUM_BAYAR", "MENUNGGU_KONFIRMASI", "LUNAS"] } },
      });
      if (!existingTagihan) {
        const createdAt = m.tagihan.dibayar != null ? hariKe(m.tagihan.dibayar - 1) : hariKe(-1);
        const jatuhTempo = new Date(Math.max(createdAt.getTime() + 3_600_000, Date.now() + m.tagihan.jatuhTempo * 3_600_000));
        await prisma.tagihanPembayaran.upsert({
          where: { nomorTagihan },
          create: {
            formulirId: formulir.id,
            nomorTagihan,
            deskripsi: "Biaya Pendaftaran - Seleksi Mandiri Nilai Rapor",
            nominal: 300_000,
            status: m.tagihan.status,
            metode: m.tagihan.status === "LUNAS" ? "TRANSFER_BANK" : null,
            buktiBayarUrl: m.tagihan.status === "LUNAS" ? `/bukti/${nomorTagihan}.png` : null,
            jatuhTempo,
            dibayarAt: m.tagihan.status === "LUNAS" ? hariKe(m.tagihan.dibayar ?? -1) : null,
            createdAt,
          },
          update: {},
        });
      }
    }

    const daftarJenis = m.statusBerkas === "DRAFT" ? [] : DOKUMEN_MANDIRI_RAPOR;
    for (const jenis of daftarJenis) {
      const d = DOKUMEN[jenis];
      const override = m.berkas?.[jenis];
      const status = override
        ? override[0]
        : m.statusBerkas === "TERVERIFIKASI"
        ? "VALID"
        : "MENUNGGU";
      const catatan = override ? override[1] ?? null : null;
      const berkas = {
        namaFile: d.file,
        storagePath: `seed/${m.nomor || formulir.id}/${d.file}`,
        mimeType: d.mime,
        ukuranByte: d.ukuran,
        statusVerifikasi: status,
        catatan,
      };
      await prisma.berkasDokumen.upsert({
        where: { formulirId_jenis: { formulirId: formulir.id, jenis: d.jenis } },
        create: { formulirId: formulir.id, jenis: d.jenis, ...berkas },
        update: berkas,
      });
    }
  }

  // --- 6. Seed peserta LULUS SNBP (20%) & SNBT (40%) untuk semua prodi aktif ---
  const hasilKuota = await seedLolosSnbpSnbt(admin.id, idJalur);
  console.log(
    `Kuota SNBP (20%) + SNBT (40%) terisi untuk ${hasilKuota.totalProdi} prodi (+${hasilKuota.totalDitambahkan} peserta lolos baru). Sisa kuota 40% tersedia untuk Mandiri Rapor.`
  );

  // --- 7. Pengumuman publik ---
  const PENGUMUMAN_DATA = [
    {
      slug: "jadwal-pendaftaran-2027",
      judul: "Jadwal pendaftaran mahasiswa baru 2027/2028 resmi dirilis",
      ringkasan: "Kuota terbagi: SNBP 20%, SNBT 40%, dan Mandiri Nilai Rapor 40%.",
      isi: "Penerimaan Mahasiswa Baru ADMITRA 2027/2028 dibuka dalam 3 jalur resmi: SNBP (20%, telah ditutup), SNBT (40%, telah ditutup), dan Seleksi Mandiri Nilai Rapor (sisa kuota 40%, sedang dibuka).",
      dipublikasikan: true,
      publishedAt: new Date("2026-11-10T08:00:00.000Z"),
    },
    {
      slug: "beasiswa-kip-kuliah",
      judul: "Kuota KIP-Kuliah tersedia di seluruh program studi",
      ringkasan: "Calon mahasiswa dari keluarga kurang mampu dapat mengajukan lewat portal.",
      isi: "Program Indonesia Pintar melalui KIP-Kuliah dialokasikan untuk calon mahasiswa berprestasi yang membutuhkan dukungan finansial di seluruh program studi.",
      dipublikasikan: true,
      publishedAt: new Date("2026-11-02T08:00:00.000Z"),
    },
    {
      slug: "simulasi-ukt",
      judul: "Simulasi UKT kini tersedia di portal",
      ringkasan: "Hitung estimasi biaya kuliah sebelum mendaftar, tanpa perlu login.",
      isi: "Kalkulator interaktif penaksir UKT kini dapat diakses langsung pada beranda portal PMB ADMITRA untuk memberikan transparansi pembiayaan kuliah.",
      dipublikasikan: true,
      publishedAt: new Date("2026-10-25T08:00:00.000Z"),
    },
  ];

  for (const item of PENGUMUMAN_DATA) {
    await prisma.pengumuman.upsert({
      where: { slug: item.slug },
      create: { ...item, adminId: admin.id },
      update: { ...item, adminId: admin.id },
    });
  }

  console.log("\nSeed selesai.\n");
}

main()
  .catch((e) => {
    console.error("\nSeed gagal:", e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
