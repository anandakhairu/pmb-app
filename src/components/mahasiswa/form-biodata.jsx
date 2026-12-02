"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { ArrowRight, CircleAlert, CircleCheck, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { inputClass, labelClass } from "@/components/auth/auth-shell";
import { simpanBiodataAction } from "@/lib/server/actions";

const wajib = (pesan) => z.string().trim().min(1, pesan);

const biodataSchema = z.object({
  namaLengkap: z.string().trim().min(3, "Nama minimal 3 karakter").max(150, "Nama maksimal 150 karakter"),
  nik: z.string().trim().regex(/^[0-9]{16}$/, "NIK harus 16 digit angka, tanpa spasi atau tanda baca"),
  tempatLahir: wajib("Tempat lahir wajib diisi").max(100, "Tempat lahir maksimal 100 karakter"),
  tanggalLahir: wajib("Tanggal lahir wajib diisi"),
  jenisKelamin: z.enum(["LAKI_LAKI", "PEREMPUAN"], { message: "Pilih jenis kelamin" }),
  noHp: z.string().trim().regex(/^(\+62|62|0)8[0-9]{8,12}$/, "Nomor WhatsApp harus diawali 08 atau +62, contoh 081234567890"),
  alamat: wajib("Alamat wajib diisi"),
  kotaKabupaten: wajib("Kota atau kabupaten wajib diisi"),
  provinsi: wajib("Provinsi wajib diisi"),
  namaSekolah: wajib("Nama sekolah wajib diisi").max(200, "Nama sekolah maksimal 200 karakter"),
  npsn: z.string().trim().regex(/^([0-9]{8})?$/, "NPSN harus 8 digit angka, atau kosongkan jika tidak tahu"),
  jenisSekolah: z.enum(["SMA", "SMK", "MA", "Paket C"], { message: "Pilih jenis sekolah" }),
  jurusan: wajib("Jurusan wajib diisi"),
  tahunLulus: z
    .string()
    .trim()
    .regex(/^[0-9]{4}$/, "Isi tahun lulus 4 digit, contoh 2027")
    .refine((v) => Number(v) >= 2000 && Number(v) <= 2100, "Tahun lulus harus antara 2000 dan 2100"),
  nilaiRataRata: z
    .string()
    .trim()
    .regex(/^[0-9]{1,3}([.,][0-9]{1,2})?$/, "Isi angka saja, contoh 86,5")
    .refine((v) => Number(v.replace(",", ".")) <= 100, "Nilai rata-rata maksimal 100"),
});

// Urutan field di layar: dipakai untuk memindahkan fokus ke error pertama.
const URUTAN_FIELD = [
  "namaLengkap", "nik", "jenisKelamin", "tempatLahir", "tanggalLahir",
  "noHp", "alamat", "kotaKabupaten", "provinsi",
  "namaSekolah", "npsn", "jenisSekolah", "jurusan", "tahunLulus", "nilaiRataRata",
];

// Teks bantuan singkat di bawah field (disembunyikan saat field sedang error).
const BANTUAN = {
  nik: "16 digit sesuai KTP atau Kartu Keluarga.",
  noHp: "Nomor aktif yang bisa dihubungi panitia lewat WhatsApp.",
  tanggalLahir: "Sesuai KTP atau ijazah.",
  alamat: "Tulis lengkap: jalan, RT/RW, kelurahan, kecamatan.",
  npsn: "8 digit, bisa dilihat di rapor atau ijazah.",
  tahunLulus: "Tahun kelulusan yang tertera di ijazah.",
  nilaiRataRata: "Rata-rata seluruh semester. Boleh pakai koma atau titik.",
};

const kelasSelect =
  "h-12 w-full rounded-lg border-neutral-200 bg-white px-4 text-[15px] shadow-none aria-[invalid=true]:border-[#D97706] disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-700 disabled:opacity-100";

const kelasInput =
  `${inputClass} aria-[invalid=true]:border-[#D97706] disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-700 disabled:opacity-100`;

function Bidang({ id, label, galat, opsional = false, children, className }) {
  const bantuan = BANTUAN[id];
  return (
    <div className={className}>
      <Label htmlFor={id} className={labelClass}>
        {label}
        {opsional ? (
          <span className="ml-1.5 text-xs font-normal text-neutral-500">(opsional)</span>
        ) : (
          <span aria-hidden className="ml-0.5 text-[#B45309]">*</span>
        )}
      </Label>
      <div className="mt-2">{children}</div>
      {galat ? (
        <p id={`${id}-galat`} role="alert" className="mt-2 flex items-start gap-1.5 text-[13px] font-medium leading-snug text-[#B45309]">
          <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
          <span>{galat}</span>
        </p>
      ) : (
        bantuan && (
          <p id={`${id}-bantuan`} className="mt-2 text-[13px] leading-snug text-neutral-500">
            {bantuan}
          </p>
        )
      )}
    </div>
  );
}

function Seksi({ judul, deskripsi, children }) {
  return (
    <fieldset>
      <legend className="text-lg font-extrabold text-neutral-900">{judul}</legend>
      <p className="mb-6 mt-1 text-sm text-neutral-500">{deskripsi}</p>
      <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function FormBiodata({ mahasiswa, sekolah, terkunci = false }) {
  const router = useRouter();
  const [galat, setGalat] = useState({});
  const [galatForm, setGalatForm] = useState(null);
  const [tersimpan, setTersimpan] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);

  const nilaiAwal = { ...mahasiswa, ...sekolah };

  // Hubungkan input dengan pesan error / bantuan untuk pembaca layar.
  function deskripsi(nama) {
    if (galat[nama]) return `${nama}-galat`;
    if (BANTUAN[nama]) return `${nama}-bantuan`;
    return undefined;
  }

  function teks(nama, props = {}) {
    return (
      <Input
        id={nama}
        name={nama}
        defaultValue={nilaiAwal[nama] ?? ""}
        disabled={terkunci}
        aria-invalid={!!galat[nama]}
        aria-describedby={deskripsi(nama)}
        className={kelasInput}
        {...props}
      />
    );
  }

  async function onSubmit(e) {
    e.preventDefault();
    setGalatForm(null);
    setTersimpan(false);

    const data = Object.fromEntries(new FormData(e.currentTarget));
    const hasil = biodataSchema.safeParse(data);

    if (!hasil.success) {
      const berikut = {};
      for (const isu of hasil.error.issues) {
        const kunci = isu.path[0];
        if (!berikut[kunci]) berikut[kunci] = isu.message;
      }
      setGalat(berikut);

      const jumlah = Object.keys(berikut).length;
      setGalatForm(`Ada ${jumlah} isian yang perlu diperbaiki. Periksa kolom yang ditandai.`);

      // Pindahkan fokus ke field error pertama sesuai urutan di layar.
      const pertama = URUTAN_FIELD.find((k) => berikut[k]);
      if (pertama) document.getElementById(pertama)?.focus();
      return;
    }

    setGalat({});
    setMenyimpan(true);
    try {
      const res = await simpanBiodataAction({
        ...hasil.data,
        nilaiRataRata: hasil.data.nilaiRataRata.replace(",", "."),
      });
      if (!res.success) {
        throw new Error(res.error);
      }
      setTersimpan(true);
      router.refresh();
    } catch (err) {
      setGalatForm(err.message || "Data belum tersimpan. Periksa koneksi lalu coba lagi.");
    } finally {
      setMenyimpan(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-14">
      {terkunci ? (
        <div role="status" className="flex gap-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
          <Lock className="mt-0.5 size-5 shrink-0 text-[#4B6E5A]" aria-hidden />
          <div>
            <p className="text-[15px] font-bold text-neutral-900">Biodata sudah dikunci</p>
            <p className="mt-1 text-sm leading-relaxed text-neutral-600">
              Formulir sudah dikirim, jadi biodata tidak bisa diubah lagi. Hubungi panitia bila ada data yang keliru.
            </p>
          </div>
        </div>
      ) : (
        <p className="-mb-6 text-sm text-neutral-500">
          Isian bertanda <span className="font-semibold text-[#B45309]">*</span> wajib diisi.
        </p>
      )}

      <Seksi judul="Data pribadi" deskripsi="Isi sesuai KTP atau Kartu Keluarga.">
        <Bidang id="namaLengkap" label="Nama lengkap" galat={galat.namaLengkap} className="sm:col-span-2">
          {teks("namaLengkap", { autoComplete: "name" })}
        </Bidang>
        <Bidang id="nik" label="NIK" galat={galat.nik}>
          {teks("nik", { inputMode: "numeric", maxLength: 16, placeholder: "3374xxxxxxxxxxxx" })}
        </Bidang>
        <Bidang id="jenisKelamin" label="Jenis kelamin" galat={galat.jenisKelamin}>
          <Select name="jenisKelamin" defaultValue={nilaiAwal.jenisKelamin ?? undefined} disabled={terkunci}>
            <SelectTrigger
              id="jenisKelamin"
              aria-invalid={!!galat.jenisKelamin}
              aria-describedby={deskripsi("jenisKelamin")}
              className={kelasSelect}
            >
              <SelectValue placeholder="Pilih jenis kelamin" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="LAKI_LAKI">Laki-laki</SelectItem>
              <SelectItem value="PEREMPUAN">Perempuan</SelectItem>
            </SelectContent>
          </Select>
        </Bidang>
        <Bidang id="tempatLahir" label="Tempat lahir" galat={galat.tempatLahir}>
          {teks("tempatLahir", { autoComplete: "off" })}
        </Bidang>
        <Bidang id="tanggalLahir" label="Tanggal lahir" galat={galat.tanggalLahir}>
          {teks("tanggalLahir", { type: "date", autoComplete: "bday" })}
        </Bidang>
      </Seksi>

      <Seksi judul="Kontak & alamat" deskripsi="Dipakai panitia untuk menghubungimu dan untuk korespondensi.">
        <Bidang id="noHp" label="Nomor WhatsApp" galat={galat.noHp} className="sm:col-span-2">
          {teks("noHp", { type: "tel", autoComplete: "tel", placeholder: "081234567890" })}
        </Bidang>
        <Bidang id="alamat" label="Alamat" galat={galat.alamat} className="sm:col-span-2">
          {teks("alamat", { autoComplete: "street-address" })}
        </Bidang>
        <Bidang id="kotaKabupaten" label="Kota atau kabupaten" galat={galat.kotaKabupaten}>
          {teks("kotaKabupaten", { autoComplete: "address-level2" })}
        </Bidang>
        <Bidang id="provinsi" label="Provinsi" galat={galat.provinsi}>
          {teks("provinsi", { autoComplete: "address-level1" })}
        </Bidang>
      </Seksi>

      <Seksi judul="Asal sekolah" deskripsi="Isi sesuai ijazah atau surat keterangan lulus.">
        <Bidang id="namaSekolah" label="Nama sekolah" galat={galat.namaSekolah} className="sm:col-span-2">
          {teks("namaSekolah")}
        </Bidang>
        <Bidang id="npsn" label="NPSN" opsional galat={galat.npsn}>
          {teks("npsn", { inputMode: "numeric", maxLength: 8, placeholder: "8 digit" })}
        </Bidang>
        <Bidang id="jenisSekolah" label="Jenis sekolah" galat={galat.jenisSekolah}>
          <Select name="jenisSekolah" defaultValue={nilaiAwal.jenisSekolah ?? undefined} disabled={terkunci}>
            <SelectTrigger
              id="jenisSekolah"
              aria-invalid={!!galat.jenisSekolah}
              aria-describedby={deskripsi("jenisSekolah")}
              className={kelasSelect}
            >
              <SelectValue placeholder="Pilih jenis sekolah" />
            </SelectTrigger>
            <SelectContent>
              {["SMA", "SMK", "MA", "Paket C"].map((j) => (
                <SelectItem key={j} value={j}>{j}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Bidang>
        <Bidang id="jurusan" label="Jurusan" galat={galat.jurusan}>
          {teks("jurusan")}
        </Bidang>
        <Bidang id="tahunLulus" label="Tahun lulus" galat={galat.tahunLulus}>
          {teks("tahunLulus", { inputMode: "numeric", maxLength: 4, placeholder: "2027" })}
        </Bidang>
        <Bidang id="nilaiRataRata" label="Nilai rata-rata rapor" galat={galat.nilaiRataRata} className="sm:col-span-2 sm:max-w-[calc(50%-0.625rem)]">
          {teks("nilaiRataRata", { inputMode: "decimal", placeholder: "86,5" })}
        </Bidang>
      </Seksi>

      <div className="flex flex-col gap-5 border-t border-neutral-200 pt-8">
        <div aria-live="polite" className="text-sm empty:hidden">
          {tersimpan && (
            <p className="flex items-center gap-2 font-semibold text-[#2F4A3B]">
              <CircleCheck className="size-4 shrink-0 text-[#4B6E5A]" aria-hidden />
              Biodata tersimpan. Lanjutkan ke pemilihan jalur & prodi.
            </p>
          )}
          {galatForm && (
            <p role="alert" className="flex items-start gap-2 font-medium text-[#B45309]">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {galatForm}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
          {!terkunci && (
            <Button
              type="submit"
              disabled={menyimpan}
              className="h-12 w-full rounded-lg bg-[#4B6E5A] px-7 text-[15px] font-semibold text-white hover:bg-[#5C836A] disabled:opacity-70 sm:w-auto"
            >
              {menyimpan ? (<><Loader2 className="mr-2 size-4 animate-spin" aria-hidden />Menyimpan</>) : "Simpan biodata"}
            </Button>
          )}
          <Link
            href="/dashboard/jalur"
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-[#4B6E5A] bg-white px-6 text-[15px] font-semibold text-[#4B6E5A] transition-colors hover:bg-[#4B6E5A]/10 sm:w-auto"
          >
            Lanjut: Pilih Jalur & Prodi
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
    </form>
  );
}