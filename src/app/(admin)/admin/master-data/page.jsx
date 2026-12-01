import { Suspense } from "react";
import { Building2, School } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getMasterJalurAdmin, getMasterProdiAdmin } from "@/lib/data-admin";
import { JalurManager } from "@/components/admin/jalur-manager";

export const metadata = {
  title: "Master Data PMB",
};

export default function MasterDataPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-neutral-500">Memuat master data PMB...</div>}>
      <KontenMasterData />
    </Suspense>
  );
}

async function KontenMasterData() {
  const [prodis, jalurs] = await Promise.all([
    getMasterProdiAdmin(),
    getMasterJalurAdmin(),
  ]);

  const daftarJalur = jalurs.map((j) => ({
    kode: j.kode,
    nama: j.nama,
    biaya: j.biaya,
    aktif: j.aktif,
    persenKuota: j.persenKuota,
  }));

  // Kelompokkan program studi berdasarkan Fakultas
  const perFakultas = new Map();
  for (const p of prodis) {
    if (!perFakultas.has(p.fakultas)) perFakultas.set(p.fakultas, []);
    perFakultas.get(p.fakultas).push(p);
  }
  const grupFakultas = Array.from(perFakultas.entries()).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 sm:text-3xl">
          Master Data PMB
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Alokasi daya tampung per fakultas & prodi: <strong>SNBP 20%</strong>, <strong>SNBT 40%</strong>, dan <strong>Mandiri Nilai Rapor 40%</strong>.
        </p>
      </div>

      {/* SEKSI 1: JALUR PENDAFTARAN (3 JALUR RESMI) */}
      <JalurManager initialJalur={daftarJalur} />

      {/* SEKSI 2: PROGRAM STUDI & PECAHAN KUOTA PER FAKULTAS */}
      <div className="space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-[#4B6E5A]/15 text-[#2F4A3B]">
            <School className="size-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-neutral-900">
              Katalog Program Studi & Kuota per Fakultas ({prodis.length} Prodi)
            </h2>
            <p className="text-xs text-neutral-500">
              Kuota SNBP (20%) dan SNBT (40%) telah terisi; sisa kuota 40% dialokasikan untuk Seleksi Mandiri Nilai Rapor.
            </p>
          </div>
        </div>

        {grupFakultas.map(([fakultas, list]) => (
          <div
            key={fakultas}
            className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-neutral-200/80 bg-neutral-50/80 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Building2 className="size-4 text-[#2F4A3B]" />
                <h3 className="text-sm font-extrabold text-[#2F4A3B]">{fakultas}</h3>
              </div>
              <span className="text-xs font-semibold text-neutral-500">{list.length} Prodi</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-100 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  <tr>
                    <th className="py-3 px-4">Kode</th>
                    <th className="py-3 px-4">Program Studi</th>
                    <th className="py-3 px-3">Jenjang</th>
                    <th className="py-3 px-3">Kuota Total</th>
                    <th className="py-3 px-3">SNBP (20%)</th>
                    <th className="py-3 px-3">SNBT (40%)</th>
                    <th className="py-3 px-3">Mandiri Rapor (40%)</th>
                    <th className="py-3 px-4 text-right">Sisa Mandiri</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-neutral-700">
                  {list.map((prodi) => (
                    <tr key={prodi.kode} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-neutral-800">{prodi.kode}</td>
                      <td className="py-3 px-4 font-semibold text-neutral-900">{prodi.nama}</td>
                      <td className="py-3 px-3">
                        <Badge variant="outline" className="font-mono text-xs">{prodi.jenjang}</Badge>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-bold">{prodi.kuota}</td>
                      <td className="py-3 px-3 font-mono text-xs text-neutral-600">
                        {prodi.terisiJalur.SNBP}/{prodi.kuotaJalur.SNBP}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-neutral-600">
                        {prodi.terisiJalur.SNBT}/{prodi.kuotaJalur.SNBT}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-semibold text-[#2F4A3B]">
                        {prodi.terisiJalur.MANDIRI_RAPOR}/{prodi.kuotaJalur.MANDIRI_RAPOR}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Badge
                          variant={prodi.sisaMandiri > 0 ? "success" : "secondary"}
                          className="font-mono text-xs font-bold"
                        >
                          {prodi.sisaMandiri} kursi
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
