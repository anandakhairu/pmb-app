import assert from "node:assert";
import { prisma } from "../src/lib/prisma.js";
import { finalisasiPendaftaranAction } from "../src/lib/server/actions.js";
import { BUCKET_BERKAS, createAdminClient } from "../src/lib/supabase/storage.js";

async function main() {
  console.log("🧪 Menguji siklus upload berkas & finalisasi pendaftaran...");

  // 1. Ambil pendaftar aktif dengan formulir DRAFT dan tagihan LUNAS
  const prodi = await prisma.programStudi.findFirst({ where: { aktif: true } });
  const jalur = await prisma.jalurPendaftaran.findFirst({ where: { kode: "MANDIRI_RAPOR" } });

  const testAuthUserId = crypto.randomUUID();
  const testEmail = `upload-test-${Date.now()}@test.pmb.ac.id`;

  const maba = await prisma.calonMahasiswa.create({
    data: {
      authUserId: testAuthUserId,
      email: testEmail,
      namaLengkap: "Tester Upload Berkas",
      noHp: "081234567890",
      formulir: {
        create: {
          tahunAkademik: "2027/2028",
          prodiId: prodi.id,
          jalurId: jalur.id,
          langkahTerakhir: 4,
          statusBerkas: "DRAFT",
          tagihan: {
            create: {
              nomorTagihan: `INV-TEST-${Date.now()}`,
              deskripsi: "Biaya Pendaftaran Test",
              nominal: 300000,
              status: "LUNAS",
              dibayarAt: new Date(),
              buktiBayarUrl: "/bukti/test.png",
              jatuhTempo: new Date(Date.now() + 86400000),
            },
          },
        },
      },
    },
    include: { formulir: { include: { tagihan: true } } },
  });

  const form = maba.formulir[0];
  console.log(`Pendaftar dibuat: ${maba.id}, Formulir ID: ${form.id}`);

  // 2. Simulasikan upload 4 dokumen wajib ke Supabase Storage dan upsert ke tabel berkas_dokumen
  const jenisList = ["PAS_FOTO", "KTP_KK", "IJAZAH_SKL", "RAPOR"];
  const supabase = createAdminClient();

  for (const jenis of jenisList) {
    const dummyContent = Buffer.from(`Konten dummy untuk berkas ${jenis}`);
    const storagePath = `berkas/${form.id}/${jenis}.pdf`;

    const { error: upErr } = await supabase.storage
      .from(BUCKET_BERKAS)
      .upload(storagePath, dummyContent, { contentType: "application/pdf", upsert: true });

    assert(!upErr, `Gagal upload ${jenis} ke Supabase Storage: ${upErr?.message}`);

    await prisma.berkasDokumen.upsert({
      where: { formulirId_jenis: { formulirId: form.id, jenis } },
      create: {
        formulirId: form.id,
        jenis,
        namaFile: `${jenis}.pdf`,
        storagePath,
        mimeType: "application/pdf",
        ukuranByte: dummyContent.length,
        statusVerifikasi: "MENUNGGU",
      },
      update: {
        namaFile: `${jenis}.pdf`,
        storagePath,
        mimeType: "application/pdf",
        ukuranByte: dummyContent.length,
        statusVerifikasi: "MENUNGGU",
      },
    });
    console.log(`  ✓ Dokumen ${jenis} berhasil disimpan`);
  }

  // 3. Verifikasi jumlah berkas di DB
  const count = await prisma.berkasDokumen.count({ where: { formulirId: form.id } });
  assert.strictEqual(count, 4, "4 dokumen wajib harus ada di database");
  console.log("Semua 4 berkas wajib terverifikasi ada di database.");

  // 4. Panggil finalisasiPendaftaranAction
  const finRes = await finalisasiPendaftaranAction(form.id);
  console.log("Hasil finalisasi:", finRes);
  assert.strictEqual(finRes.success, true, `Finalisasi harus sukses: ${finRes.error}`);
  assert(finRes.nomorPendaftaran?.startsWith("PMB-"), "Nomor pendaftaran terbit");

  // 5. Cleanup
  for (const jenis of jenisList) {
    await supabase.storage.from(BUCKET_BERKAS).remove([`berkas/${form.id}/${jenis}.pdf`]);
  }
  await prisma.outboxNotifikasi.deleteMany({ where: { targetId: maba.id } });
  await prisma.berkasDokumen.deleteMany({ where: { formulirId: form.id } });
  await prisma.tagihanPembayaran.deleteMany({ where: { formulirId: form.id } });
  await prisma.formulirPendaftaran.delete({ where: { id: form.id } });
  await prisma.calonMahasiswa.delete({ where: { id: maba.id } });
  console.log("✅ Uji coba upload & finalisasi pendaftaran SUKSES 100%!");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Test Gagal:", err);
  process.exit(1);
});
