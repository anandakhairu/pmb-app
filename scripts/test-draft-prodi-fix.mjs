import assert from "node:assert";
import { prisma } from "../src/lib/prisma.js";
import { simpanPilihanJalurProdiAction } from "../src/lib/server/actions.js";

async function main() {
  console.log("🧪 Menguji simpanPilihanJalurProdiAction dengan formulirId 'draft-<UUID>'...");

  // 1. Buat calon mahasiswa baru tanpa formulir di DB
  const testEmail = `draft-test-${Date.now()}@test.pmb.ac.id`;
  const maba = await prisma.calonMahasiswa.create({
    data: {
      authUserId: crypto.randomUUID(),
      email: testEmail,
      namaLengkap: "Tester Draft Fix",
      noHp: "081234567890",
    },
  });

  const draftFormulirId = `draft-${maba.id}`;
  console.log(`Calon Mahasiswa dibuat: ${maba.id}`);
  console.log(`Mengirim formulirId draft: ${draftFormulirId}`);

  // 2. Ambil master data jalur & prodi
  const jalur = await prisma.jalurPendaftaran.findFirst({ where: { aktif: true } });
  const prodi = await prisma.programStudi.findFirst({ where: { aktif: true } });

  assert(jalur, "Jalur aktif ditemukan");
  assert(prodi, "Prodi aktif ditemukan");

  // 3. Panggil action dengan formulirId format draft
  const res = await simpanPilihanJalurProdiAction({
    formulirId: draftFormulirId,
    jalurId: jalur.id,
    prodiId: prodi.id,
    mahasiswaId: maba.id,
  });

  console.log("Respon Server Action:", res);
  assert(res.success === true, `Action harus sukses, tapi error: ${res.error}`);
  assert(res.data?.formulir?.id, "Formulir baru berhasil dibuat dengan UUID valid");
  assert(res.data?.tagihan?.id, "Tagihan pembayaran baru berhasil dibuat");
  console.log(`✅ Berhasil! Formulir ID baru: ${res.data.formulir.id}`);
  console.log(`✅ Tagihan ID: ${res.data.tagihan.id}, Nomor: ${res.data.tagihan.nomorTagihan}`);

  // 4. Cleanup
  await prisma.tagihanPembayaran.deleteMany({ where: { formulirId: res.data.formulir.id } });
  await prisma.formulirPendaftaran.delete({ where: { id: res.data.formulir.id } });
  await prisma.calonMahasiswa.delete({ where: { id: maba.id } });
  console.log("🧹 Cleanup transient test data selesai!");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Test Gagal:", err);
  process.exit(1);
});
