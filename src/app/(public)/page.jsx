import { Suspense } from "react";
import Link from "next/link";
import {
  Activity,
  BellRing,
  Calculator,
  Clock,
  FileCheck2,
  Mail,
  MapPin,
  Phone,
  Star,
  Users,
} from "lucide-react";
import { HeroCta, UserNav } from "@/components/landing/user-nav";
import { Logo } from "@/components/logo";
import { Foto } from "@/components/landing/foto";
import { KalkulatorUkt } from "@/components/landing/kalkulator-ukt";
import { ProgramStudi } from "@/components/landing/program-studi";
import { Jadwal, Jalur, Pengumuman, Profil } from "@/components/landing/sections";
import { GAMBAR, KONTAK, STATISTIK, getJalurPublik, getPengumumanPublik } from "@/lib/data-publik";

const NAV = [
  { href: "#program-studi", label: "Program Studi" },
  { href: "#jalur", label: "Jalur" },
  { href: "#simulasi-ukt", label: "Simulasi UKT" },
  { href: "#jadwal", label: "Jadwal" },
  { href: "#pengumuman", label: "Pengumuman" },
];

const LINK_CEPAT = [
  ...NAV,
  { href: "/login", label: "Masuk" },
  { href: "/register", label: "Daftar akun" },
];

const IKON_KONTAK = [MapPin, Phone, Mail, Clock];

async function JalurLive() {
  const items = await getJalurPublik();
  return <Jalur items={items} />;
}

async function PengumumanLive() {
  const items = await getPengumumanPublik();
  return <Pengumuman items={items} />;
}

const FITUR_UTAMA = [
  {
    icon: Activity,
    judul: "Pantau Status Real-Time",
    isi: "Lihat perkembangan pendaftaran dan verifikasi langsung dari dashboard.",
  },
  {
    icon: FileCheck2,
    judul: "6 Berkas Digital Terpadu",
    isi: "Unggah seluruh dokumen persyaratan dengan rapi dalam satu portal.",
  },
  {
    icon: BellRing,
    judul: "Notifikasi Otomatis",
    isi: "Terima pembaruan status melalui notifikasi Web Push.",
  },
  {
    icon: Calculator,
    judul: "Simulasi UKT Transparan",
    isi: "Perkirakan biaya kuliah berdasarkan program studi dan kondisi keluarga.",
  },
];

const LANGKAH_PENDAFTARAN = [
  { nomor: "01", judul: "Buat Akun & Biodata", isi: "Daftar dan lengkapi data diri." },
  { nomor: "02", judul: "Asal Sekolah & Prodi", isi: "Masukkan riwayat sekolah dan pilihan studi." },
  { nomor: "03", judul: "Unggah 6 Berkas", isi: "Kirim dokumen persyaratan secara digital." },
  { nomor: "04", judul: "Verifikasi & Pengumuman", isi: "Pantau proses hingga hasil seleksi." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#F5F6F5]">
      {/* ----------------------------- HEADER ----------------------------- */}
      <header className="sticky top-0 z-40 border-b border-neutral-200/70 bg-[#F5F6F5]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Logo />
          <nav aria-label="Navigasi utama" className="hidden items-center gap-8 text-sm font-medium text-neutral-600 lg:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="transition-colors hover:text-[#4B6E5A]">{n.label}</Link>
            ))}
          </nav>
          <UserNav />
        </div>
      </header>

      {/* ------------------------------ HERO ------------------------------ */}
      <section>
        <div className="mx-auto grid max-w-6xl items-center gap-16 px-6 py-16 sm:py-20 lg:grid-cols-12 lg:gap-10 lg:py-24">
          <div className="lg:col-span-7">
            <p className="inline-flex rounded-full bg-[#4B6E5A]/10 px-3 py-1.5 text-xs font-bold tracking-wide text-[#4B6E5A] sm:text-sm">
              Penerimaan mahasiswa baru 2027/2028
            </p>
            <h1 className="mt-5 max-w-2xl text-4xl font-extrabold leading-[1.05] tracking-tight text-[#2F4A3B] sm:text-6xl lg:text-7xl">
              Mulai Perjalanan Akademikmu di Sini
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-neutral-600 sm:text-lg">
              Daftar, unggah berkas, dan pantau hasil seleksi dari satu akun. Prosesnya jelas dari awal, dan estimasi biaya kuliah bisa kamu hitung sebelum memutuskan.
            </p>
            <HeroCta />
          </div>

          <div className="relative mx-auto w-full max-w-md pb-10 lg:col-span-5 lg:max-w-none">
            <div aria-hidden className="absolute inset-0 bottom-10 translate-x-3 translate-y-3 rounded-2xl bg-[#4B6E5A]/10" />
            <Foto src={GAMBAR.hero} alt="Foto mahasiswa" priority sizes="(min-width: 1024px) 40vw, 90vw" className="aspect-[4/5] rounded-2xl" />
            <div className="absolute bottom-0 left-0 w-2/5 sm:-left-6">
              <Foto src={GAMBAR.heroKecil} alt="Suasana kampus" sizes="20vw" className="aspect-square rounded-2xl border-4 border-[#F5F6F5] shadow-lg" />
            </div>

            <div className="absolute left-3 top-6 flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-lg sm:-left-5">
              <span className="flex size-10 items-center justify-center rounded-full bg-[#D97706]/10 text-[#D97706]">
                <Star className="size-5 fill-current" />
              </span>
              <div>
                <p className="text-sm font-bold text-neutral-900">Akreditasi Unggul</p>
                <p className="text-xs text-neutral-500">BAN-PT</p>
              </div>
            </div>
            <div className="absolute bottom-16 right-3 flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-lg sm:-right-4">
              <span className="flex size-10 items-center justify-center rounded-full bg-[#4B6E5A]/10 text-[#4B6E5A]">
                <Users className="size-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-neutral-900">10.000+</p>
                <p className="text-xs text-neutral-500">Mahasiswa aktif</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------- FITUR UTAMA ------------------------- */}
      <section aria-labelledby="fitur-utama" className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-bold text-[#5C836A]">Semua dalam satu portal</p>
            <h2 id="fitur-utama" className="mt-2 text-3xl font-extrabold leading-tight tracking-tight text-[#2F4A3B] sm:text-4xl">
              Pendaftaran lebih jelas, dari awal sampai akhir
            </h2>
          </div>
          <ul className="mt-9 grid gap-4 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
            {FITUR_UTAMA.map((fitur) => {
              const Icon = fitur.icon;
              return (
                <li key={fitur.judul} className="rounded-2xl border border-neutral-200 bg-[#F5F6F5] p-5 sm:p-6">
                  <span className="flex size-12 items-center justify-center rounded-xl bg-[#4B6E5A] text-white">
                    <Icon aria-hidden="true" className="size-6" />
                  </span>
                  <h3 className="mt-5 text-base font-bold leading-snug text-neutral-900">{fitur.judul}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-neutral-600">{fitur.isi}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* --------------------------- STATISTIK --------------------------- */}
      <section className="bg-[#4B6E5A] text-white">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-px bg-white/15 lg:grid-cols-4">
          {STATISTIK.map((s) => (
            <div key={s.label} className="bg-[#4B6E5A] px-6 py-9 sm:py-12 lg:px-8">
              <dd className="text-4xl font-extrabold tracking-tight sm:text-5xl">{s.nilai}</dd>
              <dt className="mt-2 text-sm text-white/70">{s.label}</dt>
            </div>
          ))}
        </dl>
      </section>

      {/* --------------------- LANGKAH PENDAFTARAN --------------------- */}
      <section aria-labelledby="langkah-pendaftaran" className="bg-[#F5F6F5] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-bold text-[#5C836A]">Alur pendaftaran</p>
            <h2 id="langkah-pendaftaran" className="mt-2 text-3xl font-extrabold leading-tight tracking-tight text-[#2F4A3B] sm:text-4xl">
              Empat langkah menuju kampus pilihanmu
            </h2>
          </div>
          <ol className="mt-9 grid gap-4 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
            {LANGKAH_PENDAFTARAN.map((langkah) => (
              <li key={langkah.nomor} className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
                <span className="flex size-11 items-center justify-center rounded-full bg-[#4B6E5A] text-sm font-extrabold text-white">
                  {langkah.nomor}
                </span>
                <h3 className="mt-5 text-base font-bold leading-snug text-neutral-900">{langkah.judul}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-600">{langkah.isi}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <Profil />
      <ProgramStudi />
      <Suspense fallback={<Jalur />}>
        <JalurLive />
      </Suspense>
      <KalkulatorUkt />
      <Jadwal />
      <Suspense fallback={<Pengumuman />}>
        <PengumumanLive />
      </Suspense>

      {/* ----------------------------- FOOTER ----------------------------- */}
      <footer id="kontak" className="scroll-mt-16 bg-[#2F4A3B] text-white">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 py-16 md:grid-cols-12">
          <div className="md:col-span-5">
            <Logo putih />
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/65">
              Portal resmi penerimaan mahasiswa baru. Pendaftaran, verifikasi berkas, dan pengumuman hasil seleksi dilakukan secara daring.
            </p>
          </div>
          <div className="md:col-span-3">
            <p className="text-sm font-bold">Tautan cepat</p>
            <ul className="mt-5 space-y-3 text-sm text-white/65">
              {LINK_CEPAT.map((l) => (
                <li key={l.label}><Link href={l.href} className="transition-colors hover:text-white">{l.label}</Link></li>
              ))}
            </ul>
          </div>
          <div className="md:col-span-4">
            <p className="text-sm font-bold">Kontak panitia</p>
            <ul className="mt-5 space-y-4 text-sm text-white/65">
              {KONTAK.map((teks, i) => {
                const Icon = IKON_KONTAK[i];
                return (
                  <li key={teks} className="flex gap-3">
                    <Icon className="mt-0.5 size-4 shrink-0 text-white/50" />
                    <span>{teks}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <p className="mx-auto max-w-6xl px-6 py-6 text-[13px] text-white/50">&copy; 2026 ADMITRA. Seluruh hak dilindungi.</p>
        </div>
      </footer>
    </div>
  );
}