import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getDataMahasiswa } from "@/lib/data-mahasiswa";
import { HalamanPembayaran } from "@/components/mahasiswa/halaman-pembayaran";

export const metadata = {
  title: "Pembayaran Biaya Pendaftaran",
};

export default function PembayaranPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-neutral-500">
          Memuat rincian invoice & pembayaran...
        </div>
      }
    >
      <KontenPembayaran />
    </Suspense>
  );
}

async function KontenPembayaran() {
  const data = await getDataMahasiswa();
  if (!data) redirect("/login");
  const { mahasiswa, formulir, tagihan } = data;
  const tagihanPendaftaran = tagihan?.[0] || null;

  return (
    <div>
      <header className="mb-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#4B6E5A]/10 px-3 py-1 text-xs font-bold text-[#2F4A3B]">
          Langkah 3 dari 5
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[#2F4A3B]">
          Pembayaran Pendaftaran
        </h1>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-neutral-600">
          Lakukan pelunasan biaya seleksi pendaftaran untuk mengaktifkan akses unggah dokumen dan
          verifikasi berkas oleh panitia PMB.
        </p>
      </header>

      <HalamanPembayaran
        formulir={formulir}
        tagihan={tagihanPendaftaran}
        namaLengkap={mahasiswa.namaLengkap}
      />
    </div>
  );
}
