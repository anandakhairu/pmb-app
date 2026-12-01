// =============================================================================
// COMPREHENSIVE END-TO-END (E2E) FLOW TEST SUITE — ADMITRA PMB-APP
// Menguji seluruh flow secara nyata terhadap http://localhost:3000 + Supabase Auth + PostgreSQL:
//   1. Public pages, AI chat, & auth/security boundaries (no header/cookie bypass)
//   2. Real Supabase Auth Student flow (dashboard, biodata, jalur, pembayaran, upload, dokumen proxy)
//   3. Real Supabase Auth Admin flow (dashboard, Fakultas->Prodi grouping, kuota 20/40/40, 0-doc split view)
//   4. Server Actions validation, outbox lease_token dispatcher, & cleanup
// =============================================================================

import { PrismaClient } from "@prisma/client";
import { createServerClient } from "@supabase/ssr";
import {
  simpanBiodataAction,
  simpanVerifikasiBerkasAction,
  toggleJalurPendaftaranAction,
} from "../src/lib/server/actions.js";
import { jalankanOutboxDispatcher } from "../src/lib/server/outbox-dispatcher.js";
import { BUCKET_BERKAS, createAdminClient } from "../src/lib/supabase/storage.js";
import { hitungKuotaJalur } from "../src/lib/pendaftaran.js";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const prisma = new PrismaClient();

let totalAssertions = 0;
let passedAssertions = 0;
let failedAssertions = 0;
const failures = [];

function assert(condition, message) {
  totalAssertions++;
  if (condition) {
    passedAssertions++;
  } else {
    failedAssertions++;
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function testStep(name, fn) {
  process.stdout.write(`[E2E] ${name} ... `);
  const t0 = Date.now();
  try {
    await fn();
    console.log(`✅ OK (${Date.now() - t0}ms)`);
  } catch (err) {
    console.log(`❌ FAILED: ${err.message}`);
    failures.push(`${name}: ${err.message}`);
  }
}

/**
 * Login sungguhan via @supabase/ssr agar menghasilkan cookie sesi Supabase asli
 * (format persis sama dengan cookie browser Next.js).
 */
async function loginSupabaseCookie(email, password) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  assert(url && anonKey, "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY harus tersedia");

  const jar = new Map();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => Array.from(jar.entries()).map(([name, value]) => ({ name, value })),
      setAll: (list) => {
        for (const { name, value } of list) {
          if (!value) jar.delete(name);
          else jar.set(name, value);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data?.session) {
    throw new Error(`Supabase signInWithPassword(${email}) gagal: ${error?.message || "no session"}`);
  }

  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function runE2E() {
  console.log("=============================================================");
  console.log("🚀 ADMITRA PMB — LIVE END-TO-END (E2E) FLOW TEST SUITE");
  console.log(`🌐 Target Server: ${BASE_URL}`);
  console.log("=============================================================\n");

  const storageAdmin = createAdminClient();
  let testStudentAuthId = null;
  let testStudentId = null;
  let testFormId = null;
  let uploadedStoragePath = null;
  let uploadedBerkasId = null;

  try {
    // =========================================================================
    // STAGE 1: PUBLIC ROUTES, AI CHAT & SECURITY BOUNDARIES
    // =========================================================================
    console.log("--- STAGE 1: Public Routes, AI Chat & Security Boundaries ---");

    await testStep("1.1 Public Landing, Login, Register (No Dead Links / No CBT)", async () => {
      const resHome = await fetch(`${BASE_URL}/`);
      assert(resHome.status === 200, `GET / harus 200 (dapat ${resHome.status})`);
      const htmlHome = await resHome.text();
      assert(htmlHome.includes("ADMITRA"), "Brand ADMITRA tampil di /");
      assert(htmlHome.includes("Simulasi UKT"), "Kalkulator UKT tampil di /");
      assert(!htmlHome.includes('href="/pengumuman"'), "Link mati /pengumuman tidak boleh ada");
      assert(!htmlHome.includes("Seleksi Mandiri CBT"), "Seleksi Mandiri CBT tidak boleh tampil");
      assert(!htmlHome.includes("Mandiri UTBK"), "Mandiri UTBK tidak boleh tampil");

      const resLogin = await fetch(`${BASE_URL}/login`);
      assert(resLogin.status === 200, "GET /login harus 200");
      const htmlLogin = await resLogin.text();
      assert(htmlLogin.includes("Masuk ke portal"), "Heading login tampil");
      assert(!htmlLogin.includes('href="/lupa-sandi"'), "Link mati /lupa-sandi tidak boleh ada");

      const resReg = await fetch(`${BASE_URL}/register`);
      assert(resReg.status === 200, "GET /register harus 200");
      const htmlReg = await resReg.text();
      assert(htmlReg.includes("Buat akun pendaftar"), "Heading register tampil");
    });

    await testStep("1.2 Auth Bypass Blocked (UA Spoof + Forged pmb_session Cookie)", async () => {
      const forgedCookie = `pmb_session=${encodeURIComponent(JSON.stringify({ email: "admin@demo.admitra.id", role: "SUPER_ADMIN" }))}`;
      for (const path of ["/dashboard", "/dashboard/biodata", "/admin", "/admin/verifikasi"]) {
        const res = await fetch(`${BASE_URL}${path}`, {
          headers: { "User-Agent": "PMB-E2E-Tester/1.0", Cookie: forgedCookie },
          redirect: "manual",
        });
        assert(
          res.status === 307 || res.status === 302,
          `${path} wajib redirect saat unauthenticated (dapat ${res.status})`
        );
      }

      // Proxy dokumen privat harus 401 tanpa sesi
      const anyDoc = await prisma.berkasDokumen.findFirst({ select: { id: true } });
      if (anyDoc) {
        const resDoc = await fetch(`${BASE_URL}/api/berkas/dokumen/${anyDoc.id}`);
        assert(resDoc.status === 401, `GET /api/berkas/dokumen/:id tanpa login wajib 401 (dapat ${resDoc.status})`);
      }
    });

    await testStep("1.3 AI Chat API Validation & Consistency", async () => {
      const resEmpty = await fetch(`${BASE_URL}/api/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "   " }),
      });
      assert(resEmpty.status === 400, "Pesan kosong harus 400");

      const resLong = await fetch(`${BASE_URL}/api/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "a".repeat(1001) }),
      });
      assert(resLong.status === 400, "Pesan > 1000 karakter harus 400");

      const resOk = await fetch(`${BASE_URL}/api/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Berapa biaya pendaftaran Mandiri Rapor?" }),
      });
      assert(resOk.status === 200, `AI chat harus 200 (dapat ${resOk.status})`);
      const json = await resOk.json();
      assert(json.success === true && typeof json.reply === "string" && json.reply.length > 10, "AI chat mengembalikan reply valid");
    });

    // =========================================================================
    // STAGE 2: DATABASE QUOTA INTEGRITY (SNBP 20%, SNBT 40%, MANDIRI RAPOR 40%)
    // =========================================================================
    console.log("\n--- STAGE 2: Database Quota & Track Integrity ---");

    await testStep("2.1 Exactly 3 Official Tracks (No CBT, No Mandiri UTBK)", async () => {
      const jalurs = await prisma.jalurPendaftaran.findMany({ orderBy: { kode: "asc" } });
      const kodes = jalurs.map((j) => j.kode).sort();
      assert(
        JSON.stringify(kodes) === JSON.stringify(["MANDIRI_RAPOR", "SNBP", "SNBT"]),
        `Jalur harus tepat [MANDIRI_RAPOR, SNBP, SNBT], dapat ${JSON.stringify(kodes)}`
      );
      const mandiri = jalurs.find((j) => j.kode === "MANDIRI_RAPOR");
      const snbp = jalurs.find((j) => j.kode === "SNBP");
      const snbt = jalurs.find((j) => j.kode === "SNBT");
      assert(mandiri.aktif === true && !mandiri.butuhUjianCbt, "MANDIRI_RAPOR harus aktif & non-CBT");
      assert(snbp.aktif === false && snbt.aktif === false, "SNBP & SNBT harus tutup");
    });

    await testStep("2.2 Quota Split Verified Across All 65 Prodi (20% / 40% / 40%)", async () => {
      const [prodis, jalurs, groups] = await Promise.all([
        prisma.programStudi.findMany({ where: { aktif: true }, select: { id: true, kode: true, kuota: true } }),
        prisma.jalurPendaftaran.findMany({ select: { id: true, kode: true } }),
        prisma.formulirPendaftaran.groupBy({
          by: ["prodiId", "jalurId"],
          where: { statusKelulusan: "LULUS" },
          _count: true,
        }),
      ]);
      assert(prodis.length >= 3, `Prodi aktif minimal 3 (dapat ${prodis.length})`);

      const jalurById = Object.fromEntries(jalurs.map((j) => [j.id, j.kode]));
      const map = new Map();
      for (const g of groups) {
        const k = jalurById[g.jalurId];
        if (!map.has(g.prodiId)) map.set(g.prodiId, { SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 });
        map.get(g.prodiId)[k] = g._count;
      }

      for (const p of prodis) {
        const target = hitungKuotaJalur(p.kuota);
        const actual = map.get(p.id) || { SNBP: 0, SNBT: 0, MANDIRI_RAPOR: 0 };
        assert(actual.SNBP === target.SNBP, `${p.kode} SNBP harus ${target.SNBP} (dapat ${actual.SNBP})`);
        assert(actual.SNBT === target.SNBT, `${p.kode} SNBT harus ${target.SNBT} (dapat ${actual.SNBT})`);
        assert(actual.MANDIRI_RAPOR <= target.MANDIRI_RAPOR, `${p.kode} Mandiri melebihi batas 40%`);
      }
    });

    // =========================================================================
    // STAGE 3: REAL STUDENT FLOW (SUPABASE AUTH + UPLOAD GATES + PROXY AUTH)
    // =========================================================================
    console.log("\n--- STAGE 3: Real Authenticated Student Flow ---");

    const studentCookie = await loginSupabaseCookie("aulia@example.com", "Maba12345");
    const unpaidCookie = await loginSupabaseCookie("nadia.putri@demo.admitra.id", "Maba12345");

    await testStep("3.1 Student Dashboard All 6 Pages Load Cleanly (200 OK)", async () => {
      const pages = [
        { path: "/dashboard", marker: "Aulia Rahmawati" },
        { path: "/dashboard/biodata", marker: "SMA Negeri 1 Semarang" },
        { path: "/dashboard/jalur", marker: "Seleksi Mandiri Nilai Rapor" },
        { path: "/dashboard/pembayaran", marker: "Pembayaran Pendaftaran" },
        { path: "/dashboard/berkas", marker: "Unggah berkas" },
        { path: "/dashboard/kelulusan", marker: "Hasil seleksi" },
      ];
      for (const p of pages) {
        const res = await fetch(`${BASE_URL}${p.path}`, {
          headers: { Cookie: studentCookie },
          redirect: "manual",
        });
        assert(res.status === 200, `${p.path} harus 200 untuk student login (dapat ${res.status})`);
        const html = await res.text();
        assert(html.includes(p.marker), `Marker "${p.marker}" harus ada di ${p.path}`);
        if (p.path === "/dashboard/jalur") {
          assert(!html.includes("Mandiri UTBK"), "Mandiri UTBK tidak boleh ada di /dashboard/jalur");
          assert(!html.includes("Seleksi Mandiri CBT"), "Mandiri CBT tidak boleh ada di /dashboard/jalur");
        }
      }
    });

    await testStep("3.2 Student Blocked From /admin (Redirect to /dashboard)", async () => {
      const res = await fetch(`${BASE_URL}/admin`, {
        headers: { Cookie: studentCookie },
        redirect: "manual",
      });
      assert(res.status === 307 || res.status === 302, `Student buka /admin wajib redirect (dapat ${res.status})`);
      assert((res.headers.get("location") || "").includes("/dashboard"), "Redirect harus ke /dashboard");
    });

    await testStep("3.3 Unpaid Student Blocked From Upload (402 Payment Required)", async () => {
      const nadia = await prisma.calonMahasiswa.findUnique({
        where: { email: "nadia.putri@demo.admitra.id" },
        include: { formulir: true },
      });
      const form = new FormData();
      form.append("formulirId", nadia.formulir[0].id);
      form.append("jenis", "PAS_FOTO");
      // PNG valid 8-byte signature
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
      form.append("file", new Blob([pngBytes], { type: "image/png" }), "foto.png");

      const res = await fetch(`${BASE_URL}/api/berkas/upload`, {
        method: "POST",
        headers: { Cookie: unpaidCookie },
        body: form,
      });
      assert(res.status === 402, `Upload sebelum lunas wajib 402 (dapat ${res.status})`);
    });

    await testStep("3.4 Upload Magic-Byte Guard + Paid Upload + Private Document Proxy", async () => {
      // Buat student sementara di Supabase Auth + Prisma dengan tagihan LUNAS
      const tempEmail = `e2e.live.${Date.now()}@demo.admitra.id`;
      const tempPass = "TempE2E12345";
      const { data: createdAuth, error: authErr } = await storageAdmin.auth.admin.createUser({
        email: tempEmail,
        password: tempPass,
        email_confirm: true,
        user_metadata: { nama_lengkap: "Tester E2E Live" },
      });
      assert(!authErr && createdAuth?.user?.id, `Gagal create temp auth user: ${authErr?.message}`);
      testStudentAuthId = createdAuth.user.id;

      const prodi = await prisma.programStudi.findFirst({ where: { kode: "SI" } });
      const jalur = await prisma.jalurPendaftaran.findUnique({ where: { kode: "MANDIRI_RAPOR" } });

      const maba = await prisma.calonMahasiswa.create({
        data: {
          authUserId: testStudentAuthId,
          email: tempEmail,
          namaLengkap: "Tester E2E Live",
          noHp: "081299001122",
          formulir: {
            create: {
              tahunAkademik: "2027/2028",
              prodiId: prodi.id,
              jalurId: jalur.id,
              langkahTerakhir: 4,
              statusBerkas: "DRAFT",
              tagihan: {
                create: {
                  nomorTagihan: `PNB-E2E-${Date.now()}`,
                  deskripsi: "Biaya Pendaftaran E2E",
                  nominal: 300_000,
                  status: "LUNAS",
                  metode: "TRANSFER_BANK",
                  buktiBayarUrl: "/bukti/e2e.png",
                  dibayarAt: new Date(),
                  jatuhTempo: new Date(Date.now() + 86_400_000),
                },
              },
            },
          },
        },
        include: { formulir: true },
      });
      testStudentId = maba.id;
      testFormId = maba.formulir[0].id;

      const tempCookie = await loginSupabaseCookie(tempEmail, tempPass);

      // 3.4a Magic bytes palsu (HTML disamarkan sebagai image/png) wajib ditolak 415
      const fakeForm = new FormData();
      fakeForm.append("formulirId", testFormId);
      fakeForm.append("jenis", "PAS_FOTO");
      fakeForm.append("file", new Blob(["<script>alert(1)</script>"], { type: "image/png" }), "evil.png");
      const resFake = await fetch(`${BASE_URL}/api/berkas/upload`, {
        method: "POST",
        headers: { Cookie: tempCookie },
        body: fakeForm,
      });
      assert(resFake.status === 415, `File magic bytes palsu wajib 415 (dapat ${resFake.status})`);

      // 3.4b Valid PDF header (%PDF-1.4) wajib berhasil 200
      const okForm = new FormData();
      okForm.append("formulirId", testFormId);
      okForm.append("jenis", "KTP_KK");
      okForm.append("file", new Blob(["%PDF-1.4\n%E2E test payload\n"], { type: "application/pdf" }), "ktp-e2e.pdf");
      const resOk = await fetch(`${BASE_URL}/api/berkas/upload`, {
        method: "POST",
        headers: { Cookie: tempCookie },
        body: okForm,
      });
      assert(resOk.status === 200, `Upload PDF valid wajib 200 (dapat ${resOk.status})`);
      const uploadJson = await resOk.json();
      assert(uploadJson.success === true && uploadJson.berkas?.id, "Response upload mengembalikan berkas.id");
      uploadedBerkasId = uploadJson.berkas.id;
      uploadedStoragePath = uploadJson.berkas.storagePath;

      // 3.4c Pemilik boleh mengunduh dokumennya (200 + private no-store)
      const resOwner = await fetch(`${BASE_URL}/api/berkas/dokumen/${uploadedBerkasId}`, {
        headers: { Cookie: tempCookie },
      });
      assert(resOwner.status === 200, `Pemilik download berkas sendiri wajib 200 (dapat ${resOwner.status})`);
      assert(
        (resOwner.headers.get("cache-control") || "").includes("private"),
        `Cache-Control wajib private (dapat ${resOwner.headers.get("cache-control")})`
      );

      // 3.4d Mahasiswa lain (Aulia) wajib ditolak 403
      const resOther = await fetch(`${BASE_URL}/api/berkas/dokumen/${uploadedBerkasId}`, {
        headers: { Cookie: studentCookie },
      });
      assert(resOther.status === 403, `Mahasiswa lain akses berkas orang lain wajib 403 (dapat ${resOther.status})`);
    });

    // =========================================================================
    // STAGE 4: REAL ADMIN FLOW (FAKULTAS -> PRODI GROUPING & 0-DOC SAFETY)
    // =========================================================================
    console.log("\n--- STAGE 4: Real Authenticated Admin Flow ---");

    const adminCookie = await loginSupabaseCookie("admin@demo.admitra.id", "Admin12345");

    await testStep("4.1 Admin Pages Load & /admin/pengaturan Removed (404)", async () => {
      const adminPages = [
        { path: "/admin", marker: "Dashboard Analytics" },
        { path: "/admin/verifikasi", marker: "Verifikasi &amp; Penetapan Kelulusan" },
        { path: "/admin/master-data", marker: "Master Data PMB" },
        { path: "/admin/chat", marker: "Chat ADMITRA" },
      ];
      for (const p of adminPages) {
        const res = await fetch(`${BASE_URL}${p.path}`, {
          headers: { Cookie: adminCookie },
          redirect: "manual",
        });
        assert(res.status === 200, `${p.path} harus 200 untuk admin (dapat ${res.status})`);
        const html = await res.text();
        assert(
          html.includes(p.marker) || html.includes(p.marker.replace("&amp;", "&")),
          `Marker "${p.marker}" harus ada di ${p.path}`
        );
        assert(!html.includes("Pengaturan &amp; Web Push") && !html.includes("Pengaturan & Web Push"), `Menu Pengaturan & Web Push tidak boleh muncul di ${p.path}`);
      }

      const resPengaturan = await fetch(`${BASE_URL}/admin/pengaturan`, {
        headers: { Cookie: adminCookie },
      });
      assert(resPengaturan.status === 404, `GET /admin/pengaturan harus 404 (dapat ${resPengaturan.status})`);
    });

    await testStep("4.2 Admin Verification Grouped by Fakultas -> Prodi + Quota Pills", async () => {
      const res = await fetch(`${BASE_URL}/admin/verifikasi`, {
        headers: { Cookie: adminCookie },
      });
      const html = await res.text();
      assert(html.includes("Fakultas Ilmu Komputer"), "Header Fakultas Ilmu Komputer tampil");
      assert(html.includes("Fakultas Ekonomi dan Bisnis"), "Header Fakultas Ekonomi dan Bisnis tampil");
      assert(html.includes("Fakultas Hukum"), "Header Fakultas Hukum tampil");
      assert(html.includes("SNBP 20%"), "Pill kuota SNBP 20% tampil");
      assert(html.includes("SNBT 40%"), "Pill kuota SNBT 40% tampil");
      assert(html.includes("Mandiri Rapor 40%"), "Pill kuota Mandiri Rapor 40% tampil");
      assert(!html.includes("Seleksi Mandiri CBT"), "CBT tidak boleh ada di /admin/verifikasi");
      assert(!html.includes("Mandiri UTBK"), "Mandiri UTBK tidak boleh ada di /admin/verifikasi");
    });

    await testStep("4.3 Admin Split-View Handles 0-Document Applicant Without Crash + Can View Private Doc", async () => {
      // Nadia berstatus DRAFT dengan 0 berkas -> halaman split-view wajib 200 tanpa TypeError crash
      const nadiaForm = await prisma.formulirPendaftaran.findFirst({
        where: { mahasiswa: { email: "nadia.putri@demo.admitra.id" } },
      });
      const resZero = await fetch(`${BASE_URL}/admin/verifikasi/${nadiaForm.id}`, {
        headers: { Cookie: adminCookie },
      });
      assert(resZero.status === 200, `Split-view 0 dokumen wajib 200 (dapat ${resZero.status})`);
      const htmlZero = await resZero.text();
      assert(htmlZero.includes("Belum ada berkas yang diunggah"), "Empty state 0 berkas tampil");

      // Admin boleh mengunduh dokumen privat pendaftar (200)
      if (uploadedBerkasId) {
        const resAdminDoc = await fetch(`${BASE_URL}/api/berkas/dokumen/${uploadedBerkasId}`, {
          headers: { Cookie: adminCookie },
        });
        assert(resAdminDoc.status === 200, `Admin akses berkas pendaftar wajib 200 (dapat ${resAdminDoc.status})`);
      }
    });

    // =========================================================================
    // STAGE 5: SERVER ACTIONS VALIDATION & OUTBOX LEASE_TOKEN DISPATCHER
    // =========================================================================
    console.log("\n--- STAGE 5: Server Actions Guards & Outbox Dispatcher ---");

    await testStep("5.1 Server Actions Reject Unauthenticated & Invalid Payloads", async () => {
      const bioRes = await simpanBiodataAction({
        namaLengkap: "No Session",
        nik: "3374012345670099",
        tempatLahir: "Semarang",
        tanggalLahir: "2008-01-01",
        jenisKelamin: "LAKI_LAKI",
        noHp: "081234567890",
        alamat: "Jl. Test",
        kotaKabupaten: "Semarang",
        provinsi: "Jawa Tengah",
        namaSekolah: "SMA 1",
        jenisSekolah: "SMA",
        jurusan: "IPA",
        tahunLulus: 2026,
        nilaiRataRata: "86,5",
      });
      assert(bioRes.success === false, "simpanBiodataAction tanpa sesi wajib ditolak");

      const revNoNote = await simpanVerifikasiBerkasAction({
        formulirId: "00000000-0000-4000-8000-000000000001",
        statusBerkas: "REVISI",
        catatanRevisi: "   ",
        kirimNotifikasi: false,
      });
      assert(revNoNote.success === false && revNoNote.error.includes("Catatan revisi"), "REVISI tanpa catatan wajib ditolak");

      const lulusWithRevisi = await simpanVerifikasiBerkasAction({
        formulirId: "00000000-0000-4000-8000-000000000001",
        statusBerkas: "REVISI",
        catatanRevisi: "Perbaiki foto",
        statusKelulusan: "LULUS",
        kirimNotifikasi: false,
      });
      assert(lulusWithRevisi.success === false && lulusWithRevisi.error.includes("TERVERIFIKASI"), "LULUS saat REVISI wajib ditolak");

      const toggleRes = await toggleJalurPendaftaranAction({ kodeJalur: "SNBP", aktif: true });
      assert(toggleRes.success === false, "toggleJalurPendaftaranAction tanpa sesi admin wajib ditolak");
    });

    await testStep("5.2 Outbox Dispatcher Works With lease_token Column", async () => {
      const sweep = await jalankanOutboxDispatcher(5);
      assert(!sweep.error, `Outbox dispatcher error: ${sweep.error}`);
    });
  } finally {
    // =========================================================================
    // STAGE 6: CLEANUP TEMPORARY E2E ARTIFACTS
    // =========================================================================
    console.log("\n--- STAGE 6: Cleanup ---");
    await testStep("6.1 Purge Temporary E2E User, DB Rows & Storage Object", async () => {
      if (uploadedStoragePath && storageAdmin) {
        await storageAdmin.storage.from(BUCKET_BERKAS).remove([uploadedStoragePath]).catch(() => {});
      }
      if (testStudentId) {
        await prisma.outboxNotifikasi.deleteMany({ where: { targetId: testStudentId } }).catch(() => {});
        await prisma.calonMahasiswa.delete({ where: { id: testStudentId } }).catch(() => {});
      }
      if (testStudentAuthId && storageAdmin) {
        await storageAdmin.auth.admin.deleteUser(testStudentAuthId).catch(() => {});
      }
      assert(true, "Cleanup selesai");
    });
    await prisma.$disconnect();
  }

  console.log("\n=============================================================");
  console.log("📊 HASIL LIVE E2E FLOW TESTING:");
  console.log(`   Total Assertions : ${totalAssertions}`);
  console.log(`   Passed           : ${passedAssertions}`);
  console.log(`   Failed           : ${failedAssertions}`);
  console.log(`   Status           : ${failedAssertions === 0 ? "PASSED (100% HIJAU) 🎉" : "FAILED"}`);
  console.log("=============================================================");

  if (failures.length > 0) {
    console.error("\nDaftar kegagalan:");
    for (const f of failures) console.error(" -", f);
    process.exit(1);
  }
}

runE2E();
