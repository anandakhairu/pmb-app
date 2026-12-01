import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CreditCard, Lock } from "lucide-react";
import { UnggahBerkas } from "@/components/mahasiswa/unggah-berkas";
import { gabungkanBerkas, getDataMahasiswa } from "@/lib/data-mahasiswa";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Unggah Berkas" };

export default function BerkasPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-neutral-500">
          Memuat berkas pendaftar...
        </div>
      }
    >
      <KontenBerkas />
    </Suspense>
  );
}

async function KontenBerkas() {
  const data = await getDataMahasiswa();
  if (!data) redirect("/login");
  const { formulir, berkas, tagihan } = data;
  const tagihanPendaftaran = tagihan?.[0] || null;

  // Gate pembayaran: Jika status DRAFT, jalur berbayar, dan tagihan belum lunas, pendaftar harus bayar dulu
  const butuhBiaya = Number(formulir.jalur?.biayaPendaftaran || 0) > 0;
  const isLunas = tagihanPendaftaran?.status === "LUNAS";
  const butuhBayar = formulir.statusBerkas === "DRAFT" && butuhBiaya && !isLunas;

  return (
    <div>
      <header className="mb-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#4B6E5A]/10 px-3 py-1 text-xs font-bold text-[#2F4A3B]">
          Langkah 4 dari 5
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[#2F4A3B]">Unggah berkas</h1>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-neutral-600">
          Unggah dokumen yang diminta untuk jalur {formulir.jalur.nama}. Panitia memeriksa setiap berkas
          setelah kamu mengirimnya.
        </p>
      </header>

      {butuhBayar ? (
        <div className="space-y-6">
          <div className="rounded-2xl border-2 border-dashed border-[#D97706]/40 bg-[#D97706]/5 p-6 sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#D97706]/20 text-[#B45309]">
                <Lock className="size-6" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-neutral-900">
                  Pembayaran Biaya Pendaftaran Belum Selesai
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
                  Sesuai alur pendaftaran, silakan selesaikan pembayaran biaya seleksi pendaftaran terlebih
                  dahulu sebelum mengunggah dokumen persyaratan.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Link href="/dashboard/pembayaran">
                    <Button className="h-10 bg-[#4B6E5A] px-5 text-sm font-bold text-white hover:bg-[#5C836A]">
                      <CreditCard className="size-4" />
                      Ke Halaman Pembayaran
                      <ArrowRight className="size-4" />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="opacity-60 pointer-events-none filter grayscale">
            <UnggahBerkas
              formulirId={formulir.id}
              dokumen={gabungkanBerkas(berkas, formulir.jalur.kode)}
              statusBerkas={formulir.statusBerkas}
            />
          </div>
        </div>
      ) : (
        <UnggahBerkas
          formulirId={formulir.id}
          dokumen={gabungkanBerkas(berkas, formulir.jalur.kode)}
          statusBerkas={formulir.statusBerkas}
        />
      )}
    </div>
  );
}
