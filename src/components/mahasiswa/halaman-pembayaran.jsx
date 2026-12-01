"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FolderUp,
  HelpCircle,
  Loader2,
  QrCode,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { bayarTagihanPendaftaranAction, terbitkanUlangTagihanAction } from "@/lib/server/actions";
import { cn } from "@/lib/utils";
import { rupiah, sisaWaktu } from "@/lib/pendaftaran";


const METODE_BANK = [
  {
    id: "MANDIRI",
    nama: "Bank Mandiri",
    kodeVa: "89312",
    nomor: "89312 0812 3456 7890",
  },
  {
    id: "BCA",
    nama: "Bank Central Asia (BCA)",
    kodeVa: "39012",
    nomor: "39012 0812 3456 7890",
  },
  {
    id: "BNI",
    nama: "Bank Negara Indonesia (BNI)",
    kodeVa: "98812",
    nomor: "98812 0812 3456 7890",
  },
  {
    id: "BRI",
    nama: "Bank Rakyat Indonesia (BRI)",
    kodeVa: "10212",
    nomor: "10212 0812 3456 7890",
  },
];

export function HalamanPembayaran({ formulir, tagihan, namaLengkap }) {
  const router = useRouter();
  const [metodeAktif, setMetodeAktif] = useState("MANDIRI");
  const [salinStatus, setSalinStatus] = useState(false);
  const [memproses, setMemproses] = useState(false);
  const [galat, setGalat] = useState(null);
  const [waktuRef] = useState(() => Date.now());

  if (!tagihan) {
    const gratis = Number(formulir.jalur?.biayaPendaftaran || 0) === 0 && !String(formulir.id).startsWith("draft-");
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 sm:p-8 space-y-4">
        <div className="flex items-start gap-4">
          <AlertCircle className="mt-1 size-6 shrink-0 text-[#4B6E5A]" />
          <div>
            <h2 className="text-lg font-extrabold text-neutral-900">
              {gratis ? "Jalur ini bebas biaya pendaftaran" : "Tagihan belum diterbitkan"}
            </h2>
            <p className="mt-1 text-sm text-neutral-600">
              {gratis
                ? "Jalur seleksi yang Anda pilih tidak memerlukan pembayaran. Silakan langsung unggah berkas persyaratan."
                : "Pilih jalur seleksi dan program studi terlebih dahulu agar sistem menerbitkan rincian tagihan pendaftaran Anda."}
            </p>
          </div>
        </div>
        <Link
          href={gratis ? "/dashboard/berkas" : "/dashboard/jalur"}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#4B6E5A] px-6 text-sm font-bold text-white hover:bg-[#5C836A]"
        >
          {gratis ? "Lanjut ke Unggah Berkas" : "Pilih Jalur & Program Studi"}
          <ArrowRight className="size-4" />
        </Link>
      </div>
    );
  }

  const bankTerpilih = METODE_BANK.find((m) => m.id === metodeAktif) || METODE_BANK[0];
  const isLunas = tagihan.status === "LUNAS";
  const isMenunggu = tagihan.status === "MENUNGGU_KONFIRMASI";
  const isKedaluwarsa =
    !isLunas &&
    (tagihan.status === "KEDALUWARSA" || new Date(tagihan.jatuhTempo).getTime() <= waktuRef);
  const nominalBiaya = Number(tagihan.nominal ?? 0);

  function salinNomor(teks) {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(teks.replace(/\s+/g, ""));
      setSalinStatus(true);
      setTimeout(() => setSalinStatus(false), 2000);
    }
  }

  async function handleSimulasiBayar() {
    setMemproses(true);
    setGalat(null);
    try {
      const res = await bayarTagihanPendaftaranAction({
        tagihanId: tagihan.id,
        metode: "TRANSFER_BANK",
      });

      if (!res.success) {
        throw new Error(res.error || "Gagal memproses pembayaran.");
      }

      router.refresh();
    } catch (err) {
      setGalat(err.message || "Gagal melakukan konfirmasi pembayaran.");
    } finally {
      setMemproses(false);
    }
  }

  async function handleTerbitkanUlang() {
    setMemproses(true);
    setGalat(null);
    try {
      const res = await terbitkanUlangTagihanAction();
      if (!res.success) {
        throw new Error(res.error || "Gagal menerbitkan ulang tagihan.");
      }
      router.refresh();
    } catch (err) {
      setGalat(err.message || "Gagal menerbitkan ulang tagihan.");
    } finally {
      setMemproses(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* BANNER STATUS UTAMA */}
      {isLunas ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <CheckCircle2 className="size-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold text-emerald-950">
                  Pembayaran Biaya Pendaftaran Lunas
                </h2>
                <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                  Lunas
                </Badge>
              </div>
              <p className="mt-1 text-sm text-emerald-800">
                Terima kasih! Biaya pendaftaran telah dikonfirmasi panitia PMB. Anda dapat melanjutkan ke tahap pengunggahan dokumen persyaratan.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/berkas"
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4B6E5A] px-6 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#5C836A]"
          >
            Lanjut: Upload Dokumen
            <ArrowRight className="size-4.5" />
          </Link>
        </div>
      ) : isKedaluwarsa ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-rose-200 bg-rose-50/70 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <AlertCircle className="mt-1 size-6 shrink-0 text-rose-600" />
            <div>
              <h2 className="text-lg font-extrabold text-rose-950">Tagihan Pembayaran Kedaluwarsa</h2>
              <p className="mt-1 text-sm text-rose-800">
                Batas waktu pembayaran 24 jam telah berakhir. Terbitkan tagihan baru untuk melanjutkan pendaftaran.
              </p>
            </div>
          </div>
          <Button
            type="button"
            onClick={handleTerbitkanUlang}
            disabled={memproses}
            className="h-11 shrink-0 rounded-xl bg-[#4B6E5A] px-6 text-sm font-bold text-white hover:bg-[#5C836A]"
          >
            {memproses ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
            Terbitkan Tagihan Baru
          </Button>
        </div>
      ) : isMenunggu ? (
        <div className="flex items-start gap-4 rounded-2xl border border-sky-200 bg-sky-50/70 p-6">
          <Clock className="mt-1 size-6 shrink-0 text-sky-600" />
          <div>
            <h2 className="text-lg font-extrabold text-sky-950">
              Menunggu Verifikasi Pembayaran
            </h2>
            <p className="mt-1 text-sm text-sky-800">
              Bukti pembayaran Anda telah diterima sistem dan sedang dalam antrean verifikasi panitia keuangan.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-6">
          <AlertCircle className="mt-1 size-6 shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold text-amber-950">
                Menunggu Pembayaran Biaya Pendaftaran
              </h2>
              <Badge variant="outline" className="border-amber-300 bg-amber-100 text-amber-900 font-semibold">
                Sisa: {sisaWaktu(tagihan.jatuhTempo, waktuRef)}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-amber-800">
              Selesaikan pembayaran biaya pendaftaran sebesar{" "}
              <strong>{rupiah(nominalBiaya)}</strong> untuk mengaktifkan pengunggahan berkas dokumen dan pendaftaran resmi.
            </p>
          </div>
        </div>
      )}

      {/* KARTU RINCIAN TAGIHAN */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-neutral-100 pb-5 gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#4B6E5A]">
              Rincian Tagihan Resmi
            </span>
            <h3 className="mt-0.5 text-xl font-extrabold text-neutral-900">
              {tagihan?.deskripsi || `Biaya Pendaftaran - ${formulir.jalur?.nama}`}
            </h3>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-xs text-neutral-500">Nomor Tagihan (Invoice)</span>
            <p className="font-mono text-sm font-bold text-neutral-800">
              {tagihan?.nomorTagihan || "INV-2027-PEND"}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-neutral-100 bg-neutral-50/80 p-4">
            <span className="text-xs text-neutral-500">Jalur Pendaftaran</span>
            <p className="mt-1 font-bold text-neutral-900">{formulir.jalur?.nama}</p>
          </div>
          <div className="rounded-xl border border-neutral-100 bg-neutral-50/80 p-4">
            <span className="text-xs text-neutral-500">Program Studi Pilihan</span>
            <p className="mt-1 font-bold text-neutral-900">
              {formulir.prodi?.nama} ({formulir.prodi?.jenjang})
            </p>
          </div>
          <div className="rounded-xl border border-neutral-100 bg-neutral-50/80 p-4">
            <span className="text-xs text-neutral-500">Metode Pembayaran</span>
            <p className="mt-1 font-bold text-neutral-900">
              {tagihan?.metode === "QRIS" ? "QRIS Standard" : "Transfer Bank / VA"}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
            <span className="text-xs text-emerald-700">Total yang Harus Dibayar</span>
            <p className="mt-1 text-xl font-extrabold text-emerald-900">
              {rupiah(nominalBiaya)}
            </p>
          </div>
        </div>

        {/* METODE PEMBAYARAN DAN PETUNJUK TRANSFER */}
        {!isLunas && !isKedaluwarsa && (
          <div className="mt-10 border-t border-neutral-100 pt-8 space-y-6">
            <h4 className="text-base font-extrabold text-neutral-900">
              Pilih Virtual Account Bank
            </h4>

            {/* Pilihan Bank */}
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
              {METODE_BANK.map((bank) => (
                <button
                  key={bank.id}
                  type="button"
                  onClick={() => setMetodeAktif(bank.id)}
                  className={cn(
                    "flex flex-col items-start rounded-xl border p-4 text-left transition-all",
                    metodeAktif === bank.id
                      ? "border-[#4B6E5A] bg-[#4B6E5A]/5 ring-2 ring-[#4B6E5A]/20"
                      : "border-neutral-200 bg-white hover:border-neutral-300"
                  )}
                >
                  <span className="text-xs font-bold text-neutral-900">{bank.nama}</span>
                  <span className="mt-1 text-[11px] text-neutral-500">Verifikasi Otomatis</span>
                </button>
              ))}
            </div>

            {/* Kotak Nomor Virtual Account */}
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <span className="text-xs font-medium text-neutral-500">
                  Nomor Virtual Account ({bankTerpilih.nama})
                </span>
                <p className="mt-1 font-mono text-2xl font-extrabold tracking-wider text-neutral-900">
                  {bankTerpilih.nomor}
                </p>
                <p className="mt-1 text-xs text-neutral-600">
                  Nama Akun: <strong>PMB ADMITRA - {namaLengkap || "Calon Mahasiswa"}</strong>
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={() => salinNomor(bankTerpilih.nomor)}
                className="h-11 border-neutral-300 bg-white font-semibold text-neutral-700 hover:bg-neutral-100"
              >
                {salinStatus ? (
                  <>
                    <Check className="mr-2 size-4 text-emerald-600" />
                    Berhasil Disalin!
                  </>
                ) : (
                  <>
                    <Copy className="mr-2 size-4" />
                    Salin Nomor VA
                  </>
                )}
              </Button>
            </div>

            {/* Panduan Pembayaran */}
            <div className="rounded-xl border border-neutral-200 p-5 space-y-3">
              <h5 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
                <HelpCircle className="size-4 text-[#4B6E5A]" />
                Cara Pembayaran Melalui Mobile Banking
              </h5>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-neutral-600 leading-relaxed">
                <li>Buka aplikasi Mobile Banking bank Anda (Mandiri Livin, BCA Mobile, BNI Mobile, atau BRImo).</li>
                <li>Pilih menu <strong>Bayar / Transfer</strong> lalu pilih <strong>Virtual Account</strong>.</li>
                <li>Masukkan nomor Virtual Account di atas ({bankTerpilih.nomor}).</li>
                <li>Periksa detail tagihan: pastikan nama pendaftar dan total tagihan ({rupiah(nominalBiaya)}) sesuai.</li>
                <li>Konfirmasi pembayaran dan masukkan PIN Anda. Pembayaran akan terverifikasi secara otomatis.</li>
              </ol>
            </div>

            {/* SIMULASI PEMBAYARAN INSTAN (QUICK PAY) */}
            <div className="rounded-xl border-2 border-dashed border-[#4B6E5A]/40 bg-[#4B6E5A]/5 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="size-5 text-[#4B6E5A]" />
                  <h5 className="font-extrabold text-neutral-900 text-sm">
                    Simulasi Pembayaran Langsung (Quick Pay Demo)
                  </h5>
                </div>
                <p className="mt-1 text-xs text-neutral-600 max-w-xl">
                  Untuk kemudahan pengujian dan demonstrasi sistem, Anda dapat menekan tombol di samping untuk mensimulasikan pembayaran lunas seketika tanpa transfer bank manual.
                </p>
              </div>

              <Button
                type="button"
                onClick={handleSimulasiBayar}
                disabled={memproses}
                className="h-12 shrink-0 rounded-xl bg-[#4B6E5A] px-7 text-sm font-bold text-white hover:bg-[#5C836A] shadow-sm"
              >
                {memproses ? (
                  <>
                    <Loader2 className="mr-2 size-4.5 animate-spin" />
                    Memproses...
                  </>
                ) : (
                  <>
                    <CreditCard className="mr-2 size-4.5" />
                    Bayar Sekarang (Simulasi Lunas)
                  </>
                )}
              </Button>
            </div>

            {galat && (
              <p className="text-sm font-medium text-rose-600">{galat}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
