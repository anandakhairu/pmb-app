"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  Check,
  CircleAlert,
  CircleCheck,
  CreditCard,
  Loader2,
  Lock,
  School,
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

const labelClass = "text-sm font-semibold text-neutral-700";

const kelasSelect =
  "h-12 w-full rounded-lg border-neutral-200 bg-white px-4 text-left text-[15px] shadow-none aria-[invalid=true]:border-[#D97706] disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-700 disabled:opacity-100";

function formatTanggal(iso) {
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

function PesanGalat({ id, children }) {
  return (
    <p
      id={id}
      role="alert"
      className="mt-2 flex items-start gap-1.5 text-[13px] font-medium leading-snug text-[#B45309]"
    >
      <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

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
  const [galat, setGalat] = useState({}); // { jalur, prodi }
  const [galatForm, setGalatForm] = useState(null);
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

  const gratis = Number(jalurTerpilih?.biayaPendaftaran ?? 0) === 0;
  const tahapBerikutnya = gratis ? "Unggah Berkas" : "Pembayaran";

  function gantiFakultas(nilai) {
    setFakultasFilter(nilai);
    // Prodi terpilih yang tidak ada di fakultas baru dikosongkan,
    // supaya dropdown tidak tampak kosong padahal nilainya masih tersimpan.
    const tersedia =
      nilai === "SEMUA"
        ? prodiList
        : prodiList.filter((p) => p.fakultas === nilai);
    if (!tersedia.some((p) => p.id === selectedProdiId)) {
      setSelectedProdiId("");
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setGalatForm(null);
    setTersimpan(false);

    const berikut = {};
    if (!selectedJalurId) {
      berikut.jalur = "Pilih salah satu jalur seleksi yang sedang dibuka.";
    }
    if (!selectedProdiId) {
      berikut.prodi = "Pilih program studi tujuan.";
    }
    setGalat(berikut);

    if (berikut.jalur) {
      document.querySelector("[data-jalur-radio]:not([disabled])")?.focus();
      return;
    }
    if (berikut.prodi) {
      document.getElementById("prodiPilihan")?.focus();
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
      setGalatForm(err.message || "Terjadi kesalahan saat menyimpan pilihan. Coba lagi.");
    } finally {
      setMenyimpan(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-12">
      {terkunci ? (
        <div role="status" className="flex gap-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
          <Lock className="mt-0.5 size-5 shrink-0 text-[#4B6E5A]" aria-hidden />
          <div>
            <p className="text-[15px] font-bold text-neutral-900">Pilihan sudah dikunci</p>
            <p className="mt-1 text-sm leading-relaxed text-neutral-600">
              Jalur dan program studi tidak dapat diubah karena formulir sudah
              dikirim atau sedang diverifikasi. Hubungi panitia bila ada perubahan penting.
            </p>
          </div>
        </div>
      ) : (
        <p className="-mb-6 text-sm text-neutral-500">
          Isian bertanda <span className="font-semibold text-[#B45309]">*</span> wajib diisi.
        </p>
      )}

      {/* SEKSI 1: PILIHAN JALUR */}
      <fieldset aria-describedby={galat.jalur ? "jalur-galat" : "jalur-bantuan"}>
        <legend className="text-lg font-extrabold text-neutral-900">
          1. Pilihan jalur seleksi <span aria-hidden className="text-[#B45309]">*</span>
        </legend>
        <p id="jalur-bantuan" className="mb-6 mt-1 max-w-2xl text-sm leading-relaxed text-neutral-600">
          Jalur nasional (SNBP dan SNBT) telah melewati masa pendaftaran. Saat ini jalur mandiri yang buka adalah{" "}
          <strong className="text-[#2F4A3B]">Seleksi Mandiri Nilai Rapor</strong>.
        </p>

        <div role="radiogroup" aria-label="Jalur seleksi" className="grid gap-4 md:grid-cols-3">
          {jalurList.map((jalur) => {
            const lewatTanggal = jalur.tanggalTutup
              ? new Date(jalur.tanggalTutup).getTime() < waktuRef
              : false;
            const buka = jalur.aktif && !lewatTanggal;
            const dipilih = selectedJalurId === jalur.id;
            const bisaDipilih = buka && !terkunci;
            const biaya = Number(jalur.biayaPendaftaran);

            return (
              <button
                key={jalur.id}
                type="button"
                role="radio"
                aria-checked={dipilih && buka}
                data-jalur-radio
                disabled={!bisaDipilih}
                onClick={() => {
                  setSelectedJalurId(jalur.id);
                  setGalat((g) => ({ ...g, jalur: undefined }));
                }}
                className={cn(
                  "relative flex min-w-0 flex-col justify-between rounded-xl border p-5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4B6E5A]",
                  bisaDipilih
                    ? "cursor-pointer hover:border-[#4B6E5A]"
                    : "cursor-not-allowed bg-neutral-50 opacity-75",
                  dipilih && buka
                    ? "border-[#4B6E5A] bg-[#4B6E5A]/5 ring-2 ring-[#4B6E5A]/20"
                    : "border-neutral-200 bg-white",
                  galat.jalur && "border-[#D97706]",
                )}
              >
                <span className="block">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-extrabold text-neutral-900">{jalur.nama}</span>
                    {buka ? (
                      <Badge className="shrink-0 bg-emerald-600 text-[11px] font-semibold text-white hover:bg-emerald-600">
                        Dibuka
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="shrink-0 bg-neutral-200 text-[11px] font-medium text-neutral-600">
                        Ditutup
                      </Badge>
                    )}
                  </span>

                  <span className="mt-2 block text-[13px] leading-relaxed text-neutral-600">
                    {jalur.deskripsi}
                  </span>

                  <span className="mt-4 block space-y-2 text-[13px] text-neutral-500">
                    <span className="flex items-center gap-2">
                      <Calendar className="size-4 shrink-0 text-neutral-400" aria-hidden />
                      <span>
                        {lewatTanggal
                          ? "Periode pendaftaran telah berakhir"
                          : jalur.tanggalTutup
                            ? `Dibuka s.d. ${formatTanggal(jalur.tanggalTutup)}`
                            : "Batas pendaftaran belum ditentukan"}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 font-medium text-neutral-700">
                      <CreditCard className="size-4 shrink-0 text-neutral-400" aria-hidden />
                      <span>
                        Biaya:{" "}
                        <strong className="text-neutral-900">
                          {biaya === 0 ? "Gratis" : rupiah(biaya)}
                        </strong>
                      </span>
                    </span>
                  </span>
                </span>

                <span className="mt-5 flex items-center justify-between border-t border-neutral-100 pt-3">
                  <span className="text-[13px] text-neutral-500">
                    {buka ? "Evaluasi rapor sem 1-5" : "Jalur tidak aktif"}
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full border transition-colors",
                      dipilih && buka
                        ? "border-[#4B6E5A] bg-[#4B6E5A] text-white"
                        : "border-neutral-300 bg-white text-transparent",
                    )}
                  >
                    <Check className="size-3.5 stroke-[3]" />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {galat.jalur && <PesanGalat id="jalur-galat">{galat.jalur}</PesanGalat>}
      </fieldset>

      {/* SEKSI 2: PILIHAN PROGRAM STUDI */}
      <fieldset>
        <legend className="text-lg font-extrabold text-neutral-900">2. Pilihan program studi</legend>
        <p className="mb-6 mt-1 max-w-2xl text-sm leading-relaxed text-neutral-600">
          Tentukan program studi yang ingin kamu tuju. Gunakan saringan fakultas untuk mempersempit daftar.
        </p>

        <div className="grid gap-6">
          <div className="sm:max-w-sm">
            <Label htmlFor="filterFakultas" className={labelClass}>
              Saring berdasarkan fakultas
              <span className="ml-1.5 text-xs font-normal text-neutral-500">(opsional)</span>
            </Label>
            <div className="mt-2">
              <Select value={fakultasFilter} onValueChange={gantiFakultas} disabled={terkunci}>
                <SelectTrigger id="filterFakultas" className={kelasSelect}>
                  <SelectValue placeholder="Semua fakultas" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {daftarFakultas.map((fak) => (
                    <SelectItem key={fak} value={fak}>
                      {fak === "SEMUA" ? `Semua fakultas (${prodiList.length} prodi)` : fak}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="prodiPilihan" className={labelClass}>
              Program studi pilihan utama <span aria-hidden className="ml-0.5 text-[#B45309]">*</span>
            </Label>
            <div className="mt-2">
              <Select
                value={selectedProdiId}
                onValueChange={(v) => {
                  setSelectedProdiId(v);
                  setGalat((g) => ({ ...g, prodi: undefined }));
                }}
                disabled={terkunci}
              >
                <SelectTrigger
                  id="prodiPilihan"
                  aria-invalid={!!galat.prodi}
                  aria-describedby={galat.prodi ? "prodi-galat" : "prodi-bantuan"}
                  className={kelasSelect}
                >
                  <SelectValue placeholder="Pilih program studi" />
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
            {galat.prodi ? (
              <PesanGalat id="prodi-galat">{galat.prodi}</PesanGalat>
            ) : (
              <p id="prodi-bantuan" className="mt-2 text-[13px] leading-snug text-neutral-500">
                Pilihan ini bisa diubah selama formulir belum dikirim.
              </p>
            )}
          </div>

          {/* Ringkasan prodi terpilih */}
          {prodiTerpilih && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-5">
              <div className="flex items-start gap-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#4B6E5A]/15 text-[#2F4A3B]">
                  <School className="size-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-extrabold leading-snug text-neutral-900">
                    {prodiTerpilih.nama} ({prodiTerpilih.jenjang})
                  </h3>
                  <p className="mt-1 text-[13px] text-neutral-600">
                    {prodiTerpilih.fakultas} • Universitas ADMITRA
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge variant="outline" className="border-neutral-300 text-xs font-medium">
                      Akreditasi {prodiTerpilih.akreditasi || "Unggul"}
                    </Badge>
                    <Badge className="border-none bg-[#4B6E5A]/10 text-xs text-[#2F4A3B]">
                      Kuota: {prodiTerpilih.kuota || 100} mahasiswa
                    </Badge>
                  </div>

                  <dl className="mt-4 grid gap-3 border-t border-neutral-200 pt-4 text-[13px] sm:grid-cols-3">
                    <div>
                      <dt className="text-neutral-500">Jalur terpilih</dt>
                      <dd className="mt-0.5 font-semibold text-neutral-900">
                        {jalurTerpilih?.nama || "Belum dipilih"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">Biaya pendaftaran</dt>
                      <dd className="mt-0.5 font-bold text-[#4B6E5A]">
                        {gratis
                          ? "Gratis"
                          : rupiah(Number(jalurTerpilih?.biayaPendaftaran ?? 300_000))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">Tahap berikutnya</dt>
                      <dd className="mt-0.5 font-semibold text-neutral-900">
                        {gratis ? "Unggah Berkas" : "Pembayaran Tagihan (24 Jam)"}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          )}
        </div>
      </fieldset>

      {/* PESAN & TOMBOL SUBMIT */}
      <div className="flex flex-col gap-5 border-t border-neutral-200 pt-8">
        <div aria-live="polite" className="text-sm empty:hidden">
          {tersimpan && (
            <p className="flex items-center gap-2 font-semibold text-[#2F4A3B]">
              <CircleCheck className="size-4 shrink-0 text-[#4B6E5A]" aria-hidden />
              Pilihan tersimpan. Mengalihkan ke halaman {tahapBerikutnya.toLowerCase()}...
            </p>
          )}
          {galatForm && (
            <p role="alert" className="flex items-start gap-2 font-medium text-[#B45309]">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {galatForm}
            </p>
          )}
        </div>

        {!terkunci && (
          <div className="flex flex-col sm:flex-row sm:justify-end">
            <Button
              type="submit"
              disabled={menyimpan}
              className="h-12 w-full rounded-lg bg-[#4B6E5A] px-8 text-[15px] font-semibold text-white hover:bg-[#5C836A] disabled:opacity-70 sm:w-auto"
            >
              {menyimpan ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                  Menyimpan
                </>
              ) : (
                <>
                  Simpan & lanjut ke {tahapBerikutnya.toLowerCase()}
                  <ArrowRight className="ml-2 size-4" aria-hidden />
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    </form>
  );
}