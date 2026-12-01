"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  CreditCard,
  Info,
  Loader2,
  Lock,
  School,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { simpanPilihanJalurProdiAction } from "@/lib/server/actions";
import { cn } from "@/lib/utils";
import { rupiah } from "@/lib/pendaftaran";


export function FormPilihanJalurProdi({
  formulir,
  jalurList,
  prodiList,
  terkunci = false,
}) {
  const router = useRouter();

  // Cari jalur aktif yang buka (prioritas Mandiri Rapor)
  const defaultJalur =
    jalurList.find((j) => j.id === formulir.jalur?.id)?.id ||
    jalurList.find((j) => j.kode === "MANDIRI_RAPOR" && j.aktif)?.id ||
    jalurList.find((j) => j.aktif)?.id ||
    "";

  const defaultProdi = formulir.prodi?.id || prodiList[0]?.id || "";

  const [selectedJalurId, setSelectedJalurId] = useState(defaultJalur);
  const [selectedProdiId, setSelectedProdiId] = useState(defaultProdi);
  const [fakultasFilter, setFakultasFilter] = useState("SEMUA");
  const [menyimpan, setMenyimpan] = useState(false);
  const [galat, setGalat] = useState(null);
  const [tersimpan, setTersimpan] = useState(false);
  const [waktuRef] = useState(() => Date.now());

  const daftarFakultas = [
    "SEMUA",
    ...Array.from(new Set(prodiList.map((p) => p.fakultas))).sort(),
  ];

  const prodiTersaring =
    fakultasFilter === "SEMUA"
      ? prodiList
      : prodiList.filter((p) => p.fakultas === fakultasFilter);

  const jalurTerpilih = jalurList.find((j) => j.id === selectedJalurId);
  const prodiTerpilih = prodiList.find((p) => p.id === selectedProdiId);

  async function handleSubmit(e) {
    e.preventDefault();
    setGalat(null);
    setTersimpan(false);

    if (!selectedJalurId) {
      setGalat("Silakan pilih jalur pendaftaran yang sedang dibuka.");
      return;
    }
    if (!selectedProdiId) {
      setGalat("Silakan pilih Program Studi tujuan.");
      return;
    }

    setMenyimpan(true);
    try {
      const res = await simpanPilihanJalurProdiAction({
        jalurId: selectedJalurId,
        prodiId: selectedProdiId,
      });

      if (!res.success) {
        throw new Error(res.error || "Gagal menyimpan pilihan.");
      }

      setTersimpan(true);
      router.push(res.data?.gratis ? "/dashboard/berkas" : "/dashboard/pembayaran");
    } catch (err) {
      setGalat(err.message || "Terjadi kesalahan saat menyimpan pilihan.");
    } finally {
      setMenyimpan(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-10">
      {terkunci && (
        <div className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-600">
          <Lock className="mt-0.5 size-4.5 shrink-0 text-neutral-400" />
          <p>
            Pilihan jalur dan program studi tidak dapat diubah karena formulir sudah
            difinalisasi atau sedang diverifikasi. Hubungi panitia bila ada perubahan penting.
          </p>
        </div>
      )}

      {/* SEKSI 1: PILIHAN JALUR PENDAFTARAN */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-neutral-900">
            1. Pilihan Jalur Seleksi
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            Jalur nasional (SNBP dan SNBT) telah melewati masa pendaftaran. Saat ini jalur mandiri yang buka adalah{" "}
            <strong className="text-[#2F4A3B]">Seleksi Mandiri Nilai Rapor</strong>.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-1 md:grid-cols-3">
          {jalurList.map((jalur) => {
            const lewatTanggal = jalur.tanggalTutup
              ? new Date(jalur.tanggalTutup).getTime() < waktuRef
              : false;
            const buka = jalur.aktif && !lewatTanggal;
            const isSelected = selectedJalurId === jalur.id;

            return (
              <div
                key={jalur.id}
                onClick={() => {
                  if (buka && !terkunci) setSelectedJalurId(jalur.id);
                }}
                className={cn(
                  "relative flex flex-col justify-between rounded-xl border p-5 transition-all",
                  buka && !terkunci ? "cursor-pointer hover:border-[#4B6E5A]" : "cursor-not-allowed opacity-75 bg-neutral-50/70",
                  isSelected && buka
                    ? "border-[#4B6E5A] bg-[#4B6E5A]/5 ring-2 ring-[#4B6E5A]/20"
                    : "border-neutral-200 bg-white"
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-extrabold text-neutral-900">{jalur.nama}</h3>
                    {buka ? (
                      <Badge className="bg-emerald-600 text-white hover:bg-emerald-600 text-[11px] font-semibold">
                        Dibuka
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="bg-neutral-200 text-neutral-600 text-[11px] font-medium">
                        Ditutup (Lewat Tanggal)
                      </Badge>
                    )}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-neutral-600">
                    {jalur.deskripsi}
                  </p>

                  <div className="mt-4 space-y-1.5 text-xs text-neutral-500">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="size-3.5 text-neutral-400" />
                      <span>
                        {lewatTanggal
                          ? "Periode pendaftaran telah berakhir"
                          : "Dibuka s.d. 30 Juni 2027"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium text-neutral-700">
                      <CreditCard className="size-3.5 text-neutral-400" />
                      <span>
                        Biaya:{" "}
                        <strong className="text-neutral-900">
                          {Number(jalur.biayaPendaftaran) === 0
                            ? "Gratis"
                            : rupiah(Number(jalur.biayaPendaftaran))}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 border-t border-neutral-100 pt-3 flex items-center justify-between">
                  <span className="text-xs text-neutral-500">
                    {buka ? "Evaluasi rapor sem 1-5" : "Jalur tidak aktif"}
                  </span>
                  <div
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full border transition-colors",
                      isSelected && buka
                        ? "border-[#4B6E5A] bg-[#4B6E5A] text-white"
                        : "border-neutral-300 bg-white text-transparent"
                    )}
                  >
                    <Check className="size-3.5 stroke-[3]" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SEKSI 2: PILIHAN PROGRAM STUDI */}
      <section className="space-y-6">
        <div>
          <h2 className="text-lg font-extrabold text-neutral-900">
            2. Pilihan Program Studi
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            Tentukan Program Studi yang ingin kamu tuju. Kamu dapat menyaring berdasarkan Fakultas.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          {/* Filter Fakultas */}
          <div>
            <Label htmlFor="filterFakultas" className="text-sm font-semibold text-neutral-700">
              Saring Berdasarkan Fakultas
            </Label>
            <div className="mt-2">
              <Select
                value={fakultasFilter}
                onValueChange={setFakultasFilter}
                disabled={terkunci}
              >
                <SelectTrigger id="filterFakultas" className="h-12 w-full rounded-lg border-neutral-200 bg-white px-4 text-sm shadow-none">
                  <SelectValue placeholder="Semua Fakultas" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {daftarFakultas.map((fak) => (
                    <SelectItem key={fak} value={fak}>
                      {fak === "SEMUA" ? `Semua Fakultas (${prodiList.length} Prodi)` : fak}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Pilih Program Studi */}
          <div>
            <Label htmlFor="prodiPilihan" className="text-sm font-semibold text-neutral-700">
              Program Studi Pilihan Utama <span className="text-rose-500">*</span>
            </Label>
            <div className="mt-2">
              <Select
                value={selectedProdiId}
                onValueChange={setSelectedProdiId}
                disabled={terkunci}
              >
                <SelectTrigger id="prodiPilihan" className="h-12 w-full rounded-lg border-neutral-200 bg-white px-4 text-sm shadow-none">
                  <SelectValue placeholder="Pilih Program Studi" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {prodiTersaring.map((prodi) => (
                    <SelectItem key={prodi.id} value={prodi.id}>
                      {prodi.nama} ({prodi.jenjang}) — {prodi.fakultas}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Kartu Ringkasan Program Studi Terpilih */}
        {prodiTerpilih && (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-5">
            <div className="flex items-start gap-4">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#4B6E5A]/15 text-[#2F4A3B]">
                <School className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-extrabold text-neutral-900 text-base">
                    {prodiTerpilih.nama} ({prodiTerpilih.jenjang})
                  </h3>
                  <Badge variant="outline" className="border-neutral-300 font-medium text-xs">
                    Akreditasi {prodiTerpilih.akreditasi || "Unggul"}
                  </Badge>
                  <Badge className="bg-[#4B6E5A]/10 text-[#2F4A3B] border-none text-xs">
                    Kuota: {prodiTerpilih.kuota || 100} Mahasiswa
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-neutral-600">
                  {prodiTerpilih.fakultas} • Universitas ADMITRA
                </p>

                {/* Info Biaya Pendaftaran & Tagihan Selanjutnya */}
                <div className="mt-4 flex flex-wrap items-center gap-6 border-t border-neutral-200 pt-3 text-xs text-neutral-600">
                  <div>
                    <span className="text-neutral-500">Jalur Terpilih:</span>{" "}
                    <strong className="text-neutral-900">
                      {jalurTerpilih?.nama || "Mandiri Rapor"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500">Biaya Pendaftaran:</span>{" "}
                    <strong className="text-[#4B6E5A] font-bold">
                      {Number(jalurTerpilih?.biayaPendaftaran ?? 0) === 0
                        ? "Gratis"
                        : rupiah(Number(jalurTerpilih?.biayaPendaftaran ?? 300_000))}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500">Tahap Berikutnya:</span>{" "}
                    <strong className="text-neutral-900">Pembayaran Tagihan (24 Jam)</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* PESAN & TOMBOL SUBMIT */}
      <div className="flex flex-col gap-4 border-t border-neutral-200 pt-8 sm:flex-row sm:items-center sm:justify-between">
        <div aria-live="polite" className="text-sm">
          {tersimpan && (
            <p className="flex items-center gap-2 font-semibold text-[#2F4A3B]">
              <CheckCircle2 className="size-4 text-[#4B6E5A]" />
              Pilihan tersimpan. Mengalihkan ke halaman pembayaran...
            </p>
          )}
          {galat && (
            <p role="alert" className="flex items-center gap-2 font-medium text-[#B45309]">
              <XCircle className="size-4 shrink-0 text-[#B45309]" />
              {galat}
            </p>
          )}
        </div>

        {!terkunci && (
          <Button
            type="submit"
            disabled={menyimpan}
            className="h-12 rounded-lg bg-[#4B6E5A] px-8 text-[15px] font-semibold text-white hover:bg-[#5C836A] disabled:opacity-70"
          >
            {menyimpan ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" /> Menyimpan...
              </>
            ) : (
              <>
                Simpan & Lanjutkan ke Pembayaran
                <ArrowRight className="ml-2 size-4.5" />
              </>
            )}
          </Button>
        )}
      </div>
    </form>
  );
}
