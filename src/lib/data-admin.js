import { cache } from "react";
import { prisma } from "./prisma.js";
import { JALUR_RESMI, KUOTA_JALUR_PERSEN, hitungKuotaJalur } from "./pendaftaran.js";
import { createClient as createSupabaseServerClient } from "./supabase/server.js";
import { createAdminClient, BUCKET_BERKAS } from "./supabase/storage.js";

// =============================================================================
// DATA AREA ADMIN BACK-OFFICE (100% DATABASE REAL PRISMA)
// =============================================================================

const URUTAN_JALUR = { SNBP: 1, SNBT: 2, MANDIRI_RAPOR: 3 };

/**
 * Mengambil profil admin aktif dari sesi Supabase Auth yang terverifikasi.
 * Mengembalikan null bila belum login atau bukan akun panitia aktif.
 */
export const getAdminAktif = cache(async () => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const emailLower = user.email?.toLowerCase().trim();
    const admin = await prisma.admin.findFirst({
      where: {
        aktif: true,
        ...(emailLower
          ? { OR: [{ authUserId: user.id }, { email: emailLower }] }
          : { authUserId: user.id }),
      },
    });

    if (!admin) return null;

    return {
      id: admin.id,
      nama: admin.nama,
      email: admin.email,
      role: admin.role,
    };
  } catch (err) {
    if (err?.digest) throw err;
    console.error("Gagal mengambil admin aktif dari database:", err.message);
    return null;
  }
});

/**
 * Mengambil ringkasan statistik metrik analytics murni 100% dari database PostgreSQL.
 */
export const getStatistikAdmin = cache(async () => {
  try {
    const [total, perluVerifikasi, revisi, lulus, terverifikasi, prodiList, jalurs, lulusPerJalur] =
      await Promise.all([
        prisma.formulirPendaftaran.count(),
        prisma.formulirPendaftaran.count({
          where: { statusBerkas: { in: ["DIKIRIM", "DALAM_REVIEW"] } },
        }),
        prisma.formulirPendaftaran.count({ where: { statusBerkas: "REVISI" } }),
        prisma.formulirPendaftaran.count({ where: { statusKelulusan: "LULUS" } }),
        prisma.formulirPendaftaran.count({ where: { statusBerkas: "TERVERIFIKASI" } }),
        prisma.programStudi.findMany({ where: { aktif: true }, select: { kuota: true } }),
        prisma.jalurPendaftaran.findMany({ select: { id: true, kode: true } }),
        prisma.formulirPendaftaran.groupBy({
          by: ["jalurId"],
          where: { statusKelulusan: "LULUS" },
          _count: true,
        }),
      ]);

    const jalurById = Object.fromEntries(jalurs.map((j) => [j.id, j.kode]));
    const lulusJalur = { SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 };
    for (const row of lulusPerJalur) {
      const kode = jalurById[row.jalurId];
      if (kode && kode in lulusJalur) lulusJalur[kode] = row._count;
    }

    const kuotaTotal = prodiList.reduce((acc, curr) => acc + (curr.kuota || 0), 0);
    const kuotaJalur = hitungKuotaJalur(kuotaTotal);

    return {
      totalPendaftar: total,
      perluVerifikasi,
      revisi,
      lulus,
      terverifikasi,
      kuotaTotal,
      kuotaJalur,
      lulusJalur,
      sisaMandiri: Math.max(0, kuotaJalur.MANDIRI_RAPOR - lulusJalur.MANDIRI_RAPOR),
      persentaseTerverifikasi: total > 0 ? Math.round((terverifikasi / total) * 100) : 0,
      persentaseLulus: kuotaTotal > 0 ? Math.round((lulus / kuotaTotal) * 100) : 0,
    };
  } catch (err) {
    console.error("Prisma error in getStatistikAdmin:", err.message);
    return {
      totalPendaftar: 0,
      perluVerifikasi: 0,
      revisi: 0,
      lulus: 0,
      terverifikasi: 0,
      kuotaTotal: 0,
      kuotaJalur: { total: 0, SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 },
      lulusJalur: { SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 },
      sisaMandiri: 0,
      persentaseTerverifikasi: 0,
      persentaseLulus: 0,
    };
  }
});

/**
 * Mengambil daftar pendaftar terurut berdasarkan Fakultas -> Program Studi (tidak acak).
 */
export const getDaftarPendaftarAdmin = cache(
  async ({ status, jalur, fakultas, prodi, q, take = 200 } = {}) => {
    try {
      const where = {};
      if (status && status !== "SEMUA") where.statusBerkas = status;
      if (jalur && jalur !== "SEMUA") where.jalur = { kode: jalur };
      if ((fakultas && fakultas !== "SEMUA") || (prodi && prodi !== "SEMUA")) {
        where.prodi = {
          ...(fakultas && fakultas !== "SEMUA" ? { fakultas } : {}),
          ...(prodi && prodi !== "SEMUA" ? { kode: prodi } : {}),
        };
      }
      if (q) {
        where.OR = [
          { nomorPendaftaran: { contains: q, mode: "insensitive" } },
          { mahasiswa: { namaLengkap: { contains: q, mode: "insensitive" } } },
          { mahasiswa: { nik: { contains: q } } },
          { prodi: { nama: { contains: q, mode: "insensitive" } } },
        ];
      }

      const items = await prisma.formulirPendaftaran.findMany({
        where,
        include: {
          mahasiswa: { include: { asalSekolah: true } },
          prodi: true,
          jalur: true,
          berkas: true,
        },
        orderBy: [
          { prodi: { fakultas: "asc" } },
          { prodi: { nama: "asc" } },
          { createdAt: "desc" },
        ],
        take,
      });

      return items.map((item) => ({
        ...item,
        finalisasiAt: item.finalisasiAt ? item.finalisasiAt.toISOString() : null,
        diverifikasiAt: item.diverifikasiAt ? item.diverifikasiAt.toISOString() : null,
        ditetapkanAt: item.ditetapkanAt ? item.ditetapkanAt.toISOString() : null,
        createdAt: item.createdAt ? item.createdAt.toISOString() : null,
        mahasiswa: {
          ...item.mahasiswa,
          asalSekolah: item.mahasiswa.asalSekolah
            ? {
                ...item.mahasiswa.asalSekolah,
                nilaiRataRata: Number(item.mahasiswa.asalSekolah.nilaiRataRata),
              }
            : null,
        },
        berkas: (item.berkas || []).map((b) => ({
          ...b,
          previewUrl: `/api/berkas/dokumen/${b.id}`,
        })),
      }));
    } catch (err) {
      console.error("Prisma error in getDaftarPendaftarAdmin:", err.message);
      return [];
    }
  }
);

/**
 * Mengambil satu detail formulir pendaftar lengkap dengan rincian kuota prodi per jalur.
 */
export const getDetailPendaftarAdmin = cache(async (id) => {
  try {
    const item = await prisma.formulirPendaftaran.findFirst({
      where: {
        OR: [
          { id: id },
          { nomorPendaftaran: id },
          ...(id === "f1a11111-0001-4000-8000-000000000001" ? [{ nomorPendaftaran: "PMB-2027-000123" }] : []),
        ],
      },
      include: {
        mahasiswa: { include: { asalSekolah: true } },
        prodi: true,
        jalur: true,
        berkas: true,
      },
    });

    if (item) {
      const [jalurs, lulusGroup] = await Promise.all([
        prisma.jalurPendaftaran.findMany({ select: { id: true, kode: true } }),
        prisma.formulirPendaftaran.groupBy({
          by: ["jalurId"],
          where: { prodiId: item.prodiId, statusKelulusan: "LULUS" },
          _count: true,
        }),
      ]);

      const jalurById = Object.fromEntries(jalurs.map((j) => [j.id, j.kode]));
      const terisiJalur = { SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 };
      for (const row of lulusGroup) {
        const kode = jalurById[row.jalurId];
        if (kode && kode in terisiJalur) terisiJalur[kode] = row._count;
      }
      const kuotaJalur = hitungKuotaJalur(item.prodi.kuota);

      const storageClient = createAdminClient();
      const berkasWithUrls = await Promise.all(
        (item.berkas || []).map(async (b) => {
          let directSignedUrl = null;
          if (b.storagePath && storageClient) {
            try {
              const { data } = await storageClient.storage
                .from(BUCKET_BERKAS)
                .createSignedUrl(b.storagePath, 7200);
              if (data?.signedUrl) {
                directSignedUrl = data.signedUrl;
              }
            } catch (err) {
              console.warn("Gagal membuat signed URL untuk berkas:", b.storagePath, err.message);
            }
          }
          return {
            ...b,
            previewUrl: `/api/berkas/dokumen/${b.id}`,
            directUrl: directSignedUrl || `/api/berkas/dokumen/${b.id}`,
          };
        })
      );

      return {
        ...item,
        finalisasiAt: item.finalisasiAt ? item.finalisasiAt.toISOString() : null,
        diverifikasiAt: item.diverifikasiAt ? item.diverifikasiAt.toISOString() : null,
        ditetapkanAt: item.ditetapkanAt ? item.ditetapkanAt.toISOString() : null,
        mahasiswa: {
          ...item.mahasiswa,
          asalSekolah: item.mahasiswa.asalSekolah
            ? {
                ...item.mahasiswa.asalSekolah,
                nilaiRataRata: Number(item.mahasiswa.asalSekolah.nilaiRataRata),
              }
            : null,
        },
        kuotaProdi: {
          kuotaJalur,
          terisiJalur,
          sisaMandiri: Math.max(0, kuotaJalur.MANDIRI_RAPOR - terisiJalur.MANDIRI_RAPOR),
        },
        berkas: berkasWithUrls,
      };
    }
  } catch (err) {
    console.error("Prisma error in getDetailPendaftarAdmin:", err.message);
  }

  return null;
});

/**
 * Mengambil master Program Studi terurut Fakultas -> Nama Prodi,
 * lengkap dengan pecahan kuota SNBP (20%), SNBT (40%), Mandiri Rapor (40%) dan jumlah lolos.
 */
export const getMasterProdiAdmin = cache(async () => {
  try {
    const [prodis, jalurs, lulusGroup] = await Promise.all([
      prisma.programStudi.findMany({
        where: { aktif: true },
        orderBy: [{ fakultas: "asc" }, { nama: "asc" }],
      }),
      prisma.jalurPendaftaran.findMany({
        where: { kode: { in: JALUR_RESMI } },
        select: { id: true, kode: true },
      }),
      prisma.formulirPendaftaran.groupBy({
        by: ["prodiId", "jalurId"],
        where: { statusKelulusan: "LULUS" },
        _count: true,
      }),
    ]);

    const jalurById = Object.fromEntries(jalurs.map((j) => [j.id, j.kode]));
    const terisiMap = new Map();
    for (const row of lulusGroup) {
      const kode = jalurById[row.jalurId];
      if (!kode) continue;
      if (!terisiMap.has(row.prodiId)) {
        terisiMap.set(row.prodiId, { SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 });
      }
      terisiMap.get(row.prodiId)[kode] = row._count;
    }

    return prodis.map((p) => {
      const kuotaJalur = hitungKuotaJalur(p.kuota);
      const terisiJalur = terisiMap.get(p.id) || { SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 };
      const terisi = terisiJalur.SNBP + terisiJalur.SNBT + terisiJalur.MANDIRI_RAPOR;
      return {
        id: p.id,
        kode: p.kode,
        nama: p.nama,
        jenjang: p.jenjang,
        fakultas: p.fakultas,
        kuota: p.kuota,
        kuotaJalur,
        terisiJalur,
        terisi,
        sisaMandiri: Math.max(0, kuotaJalur.MANDIRI_RAPOR - terisiJalur.MANDIRI_RAPOR),
        aktif: p.aktif,
        tarifUkt: p.tarifUkt,
      };
    });
  } catch (err) {
    console.error("Prisma error in getMasterProdiAdmin:", err.message);
    return [];
  }
});

/**
 * Mengambil 3 master Jalur Pendaftaran resmi (SNBP 20%, SNBT 40%, Mandiri Rapor 40%).
 */
export const getMasterJalurAdmin = cache(async () => {
  try {
    const jalurs = await prisma.jalurPendaftaran.findMany({
      where: { kode: { in: JALUR_RESMI } },
    });

    return jalurs
      .sort((a, b) => (URUTAN_JALUR[a.kode] || 99) - (URUTAN_JALUR[b.kode] || 99))
      .map((j) => ({
        id: j.id,
        kode: j.kode,
        nama: j.nama,
        deskripsi: j.deskripsi,
        biaya: Number(j.biayaPendaftaran),
        aktif: j.aktif,
        persenKuota: Math.round((KUOTA_JALUR_PERSEN[j.kode] || 0) * 100),
        persyaratan: j.persyaratan,
        tanggalBuka: j.tanggalBuka ? j.tanggalBuka.toISOString() : null,
        tanggalTutup: j.tanggalTutup ? j.tanggalTutup.toISOString() : null,
        tanggalPengumumanHasil: j.tanggalPengumumanHasil ? j.tanggalPengumumanHasil.toISOString() : null,
      }));
  } catch (err) {
    console.error("Prisma error in getMasterJalurAdmin:", err.message);
    return [];
  }
});
