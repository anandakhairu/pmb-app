import { Suspense } from "react";
import Link from "next/link";
import { AlertCircle, Building2, FileCheck2, GraduationCap, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDaftarPendaftarAdmin, getMasterProdiAdmin } from "@/lib/data-admin";
import { formatTanggal } from "@/lib/data-mahasiswa";

export const metadata = {
  title: "Verifikasi & Penetapan Kelulusan",
};

const STATUS_BADGE = {
  DRAFT: { label: "Draft", variant: "secondary" },
  DIKIRIM: { label: "Perlu Verifikasi", variant: "warning" },
  DALAM_REVIEW: { label: "Sedang Diperiksa", variant: "info" },
  REVISI: { label: "Revisi Berkas", variant: "warning" },
  TERVERIFIKASI: { label: "Terverifikasi", variant: "success" },
};

const TAB_JALUR = [
  { key: "MANDIRI_RAPOR", label: "Mandiri Rapor (Aktif • 40%)" },
  { key: "SNBP", label: "SNBP (Lolos • 20%)" },
  { key: "SNBT", label: "SNBT (Lolos • 40%)" },
  { key: "SEMUA", label: "Semua Jalur" },
];

const TAB_STATUS = [
  { key: "SEMUA", label: "Semua Status" },
  { key: "DIKIRIM", label: "Perlu Verifikasi" },
  { key: "DALAM_REVIEW", label: "Sedang Diperiksa" },
  { key: "REVISI", label: "Perlu Revisi" },
  { key: "TERVERIFIKASI", label: "Terverifikasi" },
];

export default function AntreanVerifikasiPage({ searchParams }) {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-neutral-500">Memuat antrean verifikasi...</div>}>
      <KontenAntrean searchParams={searchParams} />
    </Suspense>
  );
}

function buildHref(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v && v !== "SEMUA") qs.set(k, v);
    else if (k === "jalur" && v === "SEMUA") qs.set(k, "SEMUA");
  }
  const str = qs.toString();
  return str ? `/admin/verifikasi?${str}` : "/admin/verifikasi";
}

async function KontenAntrean({ searchParams }) {
  const sp = await searchParams;
  const statusFilter = sp?.status || "SEMUA";
  const jalurFilter = sp?.jalur || "MANDIRI_RAPOR";
  const fakultasFilter = sp?.fakultas || "SEMUA";
  const prodiFilter = sp?.prodi || "SEMUA";
  const query = sp?.q || "";

  const [daftarPendaftar, masterProdi] = await Promise.all([
    getDaftarPendaftarAdmin({
      status: statusFilter,
      jalur: jalurFilter,
      fakultas: fakultasFilter,
      prodi: prodiFilter,
      q: query,
      take: jalurFilter === "MANDIRI_RAPOR" ? 300 : 120,
    }),
    getMasterProdiAdmin(),
  ]);

  const prodiById = new Map(masterProdi.map((p) => [p.id, p]));
  const daftarFakultas = Array.from(new Set(masterProdi.map((p) => p.fakultas))).sort();
  const prodiOpsi =
    fakultasFilter === "SEMUA"
      ? masterProdi
      : masterProdi.filter((p) => p.fakultas === fakultasFilter);

  // Kelompokkan pendaftar secara rapi: Fakultas -> Program Studi (urutan deterministik, nilai rapor tertinggi di atas)
  const grupFakultasMap = new Map();
  for (const p of daftarPendaftar) {
    const fakNama = p.prodi.fakultas || "Lainnya";
    if (!grupFakultasMap.has(fakNama)) {
      grupFakultasMap.set(fakNama, new Map());
    }
    const prodiMap = grupFakultasMap.get(fakNama);
    if (!prodiMap.has(p.prodi.id)) {
      prodiMap.set(p.prodi.id, {
        prodi: p.prodi,
        kuotaInfo: prodiById.get(p.prodi.id) || null,
        pendaftar: [],
      });
    }
    prodiMap.get(p.prodi.id).pendaftar.push(p);
  }

  const grupFakultas = Array.from(grupFakultasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fakultas, prodiMap]) => ({
      fakultas,
      prodiList: Array.from(prodiMap.values())
        .sort((a, b) => a.prodi.nama.localeCompare(b.prodi.nama))
        .map((grp) => ({
          ...grp,
          pendaftar: [...grp.pendaftar].sort(
            (a, b) =>
              (b.mahasiswa.asalSekolah?.nilaiRataRata || 0) -
              (a.mahasiswa.asalSekolah?.nilaiRataRata || 0)
          ),
        })),
    }));

  const antreCount = daftarPendaftar.filter(
    (p) => p.statusBerkas === "DIKIRIM" || p.statusBerkas === "DALAM_REVIEW"
  ).length;

  return (
    <div className="space-y-6">
      {/* ----------------------------- HEADER ----------------------------- */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 sm:text-3xl">
              Verifikasi & Penetapan Kelulusan
            </h1>
            <Badge className="bg-[#4B6E5A]/15 text-[#2F4A3B] border-none font-bold text-xs">
              {antreCount} Perlu Ditinjau
            </Badge>
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            Dikelompokkan berdasarkan <strong>Fakultas &rarr; Program Studi</strong> dengan kuota SNBP 20%, SNBT 40%, dan sisa Mandiri Rapor 40%.
          </p>
        </div>
      </div>

      {/* ----------------------------- TAB JALUR ----------------------------- */}
      <div className="flex flex-wrap items-center gap-2">
        {TAB_JALUR.map((tab) => {
          const aktif = jalurFilter === tab.key;
          return (
            <Link
              key={tab.key}
              href={buildHref({
                jalur: tab.key,
                status: statusFilter,
                fakultas: fakultasFilter,
                prodi: prodiFilter,
                q: query,
              })}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                aktif
                  ? "bg-[#2F4A3B] text-white shadow-xs"
                  : "bg-white text-neutral-600 border border-neutral-200/80 hover:bg-neutral-50 hover:text-neutral-900"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {/* ----------------------------- TAB STATUS ----------------------------- */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200/80 pb-3">
        {TAB_STATUS.map((tab) => {
          const aktif = statusFilter === tab.key;
          return (
            <Link
              key={tab.key}
              href={buildHref({
                jalur: jalurFilter,
                status: tab.key,
                fakultas: fakultasFilter,
                prodi: prodiFilter,
                q: query,
              })}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                aktif
                  ? "bg-[#4B6E5A] text-white shadow-xs"
                  : "bg-white text-neutral-600 border border-neutral-200/80 hover:bg-neutral-50 hover:text-neutral-900"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {/* ----------------------------- FILTER FAKULTAS, PRODI & CARI ----------------------------- */}
      <form
        method="GET"
        action="/admin/verifikasi"
        className="grid gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-xs sm:grid-cols-12"
      >
        <input type="hidden" name="jalur" value={jalurFilter} />
        <input type="hidden" name="status" value={statusFilter} />

        <div className="sm:col-span-4">
          <label htmlFor="fakultas" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Fakultas
          </label>
          <select
            id="fakultas"
            name="fakultas"
            defaultValue={fakultasFilter}
            className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-800 focus:outline-2 focus:outline-[#4B6E5A]"
          >
            <option value="SEMUA">Semua Fakultas ({daftarFakultas.length})</option>
            {daftarFakultas.map((fak) => (
              <option key={fak} value={fak}>
                {fak}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="prodi" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Program Studi
          </label>
          <select
            id="prodi"
            name="prodi"
            defaultValue={prodiFilter}
            className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-800 focus:outline-2 focus:outline-[#4B6E5A]"
          >
            <option value="SEMUA">Semua Program Studi ({prodiOpsi.length})</option>
            {prodiOpsi.map((p) => (
              <option key={p.kode} value={p.kode}>
                {p.nama} ({p.jenjang}) — Sisa Mandiri: {p.sisaMandiri}/{p.kuotaJalur.MANDIRI_RAPOR}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="q" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Cari Pendaftar
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 size-3.5 text-neutral-400" />
              <Input
                id="q"
                name="q"
                defaultValue={query}
                placeholder="Nama, nomor, NIK..."
                className="h-10 rounded-xl border-neutral-200/90 pl-9 text-xs shadow-none focus-visible:outline-[#4B6E5A]"
              />
            </div>
            <Button type="submit" className="h-10 rounded-xl bg-[#4B6E5A] px-4 text-xs font-bold text-white hover:bg-[#5C836A]">
              Terapkan
            </Button>
            <Button asChild variant="outline" className="h-10 rounded-xl border-neutral-200 px-3 text-xs font-semibold text-neutral-600">
              <Link href="/admin/verifikasi">Reset</Link>
            </Button>
          </div>
        </div>
      </form>

      {/* ----------------------------- GRUP FAKULTAS -> PRODI ----------------------------- */}
      {grupFakultas.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-white py-14 text-center shadow-xs">
          <div className="flex flex-col items-center justify-center gap-2">
            <AlertCircle className="size-8 text-neutral-300" />
            <p className="font-semibold text-neutral-700">Tidak ada pendaftar dalam filter ini</p>
            <p className="text-xs text-neutral-400">Coba ubah fakultas, program studi, jalur, atau status filter.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {grupFakultas.map(({ fakultas, prodiList }) => (
            <section key={fakultas} className="space-y-4">
              {/* HEADER FAKULTAS */}
              <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-[#2F4A3B] text-white">
                    <Building2 className="size-4" />
                  </div>
                  <h2 className="text-base font-extrabold text-[#2F4A3B]">{fakultas}</h2>
                </div>
                <span className="text-xs font-semibold text-neutral-500">
                  {prodiList.length} Program Studi • {prodiList.reduce((acc, g) => acc + g.pendaftar.length, 0)} Pendaftar
                </span>
              </div>

              {/* KARTU PER PROGRAM STUDI */}
              <div className="space-y-4">
                {prodiList.map(({ prodi, kuotaInfo, pendaftar }) => (
                  <div
                    key={prodi.id}
                    className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-xs"
                  >
                    {/* HEADER PRODI + PECAHAN KUOTA 20/40/40 */}
                    <div className="flex flex-col justify-between gap-3 border-b border-neutral-200/80 bg-neutral-50/80 px-5 py-4 lg:flex-row lg:items-center">
                      <div className="flex items-center gap-2.5">
                        <GraduationCap className="size-4.5 text-[#4B6E5A]" />
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-extrabold text-neutral-900">
                              {prodi.nama} ({prodi.jenjang})
                            </h3>
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {prodi.kode}
                            </Badge>
                          </div>
                          <p className="text-xs text-neutral-500">
                            {pendaftar.length} pendaftar ditampilkan (urut nilai rapor tertinggi)
                          </p>
                        </div>
                      </div>

                      {kuotaInfo && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-neutral-700">
                            SNBP 20%: <strong>{kuotaInfo.terisiJalur.SNBP}/{kuotaInfo.kuotaJalur.SNBP}</strong>
                          </span>
                          <span className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-neutral-700">
                            SNBT 40%: <strong>{kuotaInfo.terisiJalur.SNBT}/{kuotaInfo.kuotaJalur.SNBT}</strong>
                          </span>
                          <span className="rounded-lg border border-[#4B6E5A]/30 bg-[#4B6E5A]/10 px-2.5 py-1 text-[#2F4A3B]">
                            Mandiri Rapor 40%: <strong>{kuotaInfo.terisiJalur.MANDIRI_RAPOR}/{kuotaInfo.kuotaJalur.MANDIRI_RAPOR}</strong>
                            {" "}• Sisa <strong>{kuotaInfo.sisaMandiri}</strong> kursi
                          </span>
                        </div>
                      )}
                    </div>

                    {/* TABEL PENDAFTAR DALAM PRODI INI */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-neutral-100 bg-white text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          <tr>
                            <th className="py-3 px-5">Calon Mahasiswa</th>
                            <th className="py-3 px-4">Nilai Rapor</th>
                            <th className="py-3 px-4">Jalur</th>
                            <th className="py-3 px-4">Status Berkas & Hasil</th>
                            <th className="py-3 px-4">Finalisasi</th>
                            <th className="py-3 pr-5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 text-neutral-700">
                          {pendaftar.map((p) => {
                            const badgeInfo = STATUS_BADGE[p.statusBerkas] || { label: p.statusBerkas, variant: "secondary" };
                            const nilai = p.mahasiswa.asalSekolah?.nilaiRataRata;

                            return (
                              <tr key={p.id} className="transition-colors hover:bg-neutral-50/80">
                                <td className="py-3.5 px-5">
                                  <div className="font-bold text-neutral-900">{p.mahasiswa.namaLengkap}</div>
                                  <div className="mt-0.5 font-mono text-xs text-neutral-400">
                                    {p.nomorPendaftaran || "Belum finalisasi"} • {p.mahasiswa.asalSekolah?.namaSekolah || "-"}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 font-mono text-xs font-bold text-[#2F4A3B]">
                                  {nilai ? nilai.toFixed(2) : "-"}
                                </td>
                                <td className="py-3.5 px-4">
                                  <span className="rounded-md bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-700">
                                    {p.jalur.nama}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge variant={badgeInfo.variant} className="text-xs font-semibold">
                                      {badgeInfo.label}
                                    </Badge>
                                    {p.statusKelulusan === "LULUS" && (
                                      <span className="rounded-md bg-emerald-100/80 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                        Lulus
                                      </span>
                                    )}
                                    {p.statusKelulusan === "TIDAK_LULUS" && (
                                      <span className="rounded-md bg-rose-100/80 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                                        Tidak Lolos
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="whitespace-nowrap py-3.5 px-4 text-xs text-neutral-500">
                                  {formatTanggal(p.finalisasiAt)}
                                </td>
                                <td className="py-3.5 pr-5 text-right">
                                  <Button
                                    asChild
                                    size="sm"
                                    className="h-8.5 rounded-xl bg-[#4B6E5A] px-3.5 text-xs font-semibold text-white hover:bg-[#5C836A] shadow-xs"
                                  >
                                    <Link href={`/admin/verifikasi/${p.id}`} className="flex items-center gap-1.5">
                                      <FileCheck2 className="size-3.5" />
                                      Periksa & Loloskan
                                    </Link>
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
