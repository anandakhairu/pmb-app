import { Suspense } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getDataMahasiswa } from "@/lib/data-mahasiswa";
import { JALUR_RESMI } from "@/lib/pendaftaran";
import { FormPilihanJalurProdi } from "@/components/mahasiswa/form-pilihan";

export const metadata = {
  title: "Pilih Jalur & Program Studi",
};

export default function JalurProdiPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-neutral-500">
          Memuat pilihan jalur dan program studi...
        </div>
      }
    >
      <KontenJalurProdi />
    </Suspense>
  );
}

async function KontenJalurProdi() {
  const [dataMaba, jalurs, prodis] = await Promise.all([
    getDataMahasiswa(),
    prisma.jalurPendaftaran.findMany({
      where: { kode: { in: JALUR_RESMI } },
      orderBy: { kode: "asc" },
    }),
    prisma.programStudi.findMany({
      where: { aktif: true },
      orderBy: [{ fakultas: "asc" }, { nama: "asc" }],
    }),
  ]);

  if (!dataMaba) redirect("/login");
  const { formulir } = dataMaba;
  const terkunci =
    formulir.statusBerkas !== "DRAFT" && formulir.statusBerkas !== "REVISI";

  const jalurFormatted = jalurs.map((j) => ({
    id: j.id,
    kode: j.kode,
    nama: j.nama,
    deskripsi: j.deskripsi,
    biayaPendaftaran: Number(j.biayaPendaftaran),
    aktif: j.aktif,
    persyaratan: j.persyaratan || [],
    tanggalBuka: j.tanggalBuka ? j.tanggalBuka.toISOString() : null,
    tanggalTutup: j.tanggalTutup ? j.tanggalTutup.toISOString() : null,
  }));

  const prodiFormatted = prodis.map((p) => ({
    id: p.id,
    kode: p.kode,
    nama: p.nama,
    fakultas: p.fakultas,
    jenjang: p.jenjang,
    akreditasi: p.akreditasi,
    kuota: p.kuota,
  }));

  return (
    <div>
      <header className="mb-10">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#2F4A3B]">
          Pilih Jalur & Program Studi
        </h1>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-neutral-600">
          Tentukan jalur penerimaan dan program studi impianmu. Setelah memilih, lanjutkan ke tahap pembayaran biaya pendaftaran untuk mengaktifkan pengunggahan berkas.
        </p>
      </header>

      <FormPilihanJalurProdi
        formulir={formulir}
        jalurList={jalurFormatted}
        prodiList={prodiFormatted}
        terkunci={terkunci}
      />
    </div>
  );
}
