// =============================================================================
// POST /api/berkas/upload
// Validasi lapis 2: tipe, ukuran, kepemilikan formulir, status formulir.
// Lalu: OCR -> Supabase Storage (bucket privat) -> upsert berkas_dokumen.
// =============================================================================

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BATAS_UKURAN_BYTE, TIPE_BERKAS } from "@/lib/berkas";
import { getDataMahasiswa } from "@/lib/data-mahasiswa";
import { ekstrakBerkas } from "@/lib/ai/ocr";
import { BUCKET_BERKAS, buatStoragePath, createAdminClient, tersedia } from "@/lib/supabase/storage";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JENIS_VALID = [
  "PAS_FOTO",
  "KTP_KK",
  "IJAZAH_SKL",
  "RAPOR",
  "SURAT_KETERANGAN_PENGHASILAN",
  "DOKUMEN_PENDUKUNG",
];

function magicBytesCocok(mimeType, buf) {
  if (!buf || buf.length < 4) return false;
  if (mimeType === "application/pdf") {
    return buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46; // %PDF
  }
  if (mimeType === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  return false;
}

const DITOLAK = (pesan, status) => NextResponse.json({ success: false, error: pesan }, { status });

export async function POST(request) {
  try {
    if (!tersedia()) {
      return DITOLAK("Penyimpanan berkas belum dikonfigurasi di server.", 503);
    }

    const form = await request.formData();
    const formulirId = String(form.get("formulirId") || "");
    const jenis = String(form.get("jenis") || "");
    const file = form.get("file");

    if (!UUID_REGEX.test(formulirId) || !JENIS_VALID.includes(jenis)) {
      return DITOLAK("Formulir atau jenis dokumen tidak valid.", 400);
    }
    if (!(file instanceof File)) {
      return DITOLAK("Berkas tidak ditemukan pada permintaan.", 400);
    }
    if (!TIPE_BERKAS.includes(file.type)) {
      return DITOLAK("Format berkas harus PDF, JPG, atau PNG.", 415);
    }
    if (file.size <= 0 || file.size > BATAS_UKURAN_BYTE) {
      return DITOLAK("Ukuran berkas harus antara 1 byte dan 5 MB.", 413);
    }

    // Kepemilikan: formulir harus milik pendaftar yang sedang login.
    const dataMaba = await getDataMahasiswa();
    const formulir = dataMaba?.formulir;
    if (!formulir || formulir.id !== formulirId) {
      return DITOLAK("Formulir tidak ditemukan untuk akun ini.", 403);
    }
    if (formulir.statusBerkas !== "DRAFT" && formulir.statusBerkas !== "REVISI") {
      return DITOLAK("Berkas sudah dikirim dan tidak dapat diubah lagi.", 409);
    }

    // Gate pembayaran: jalur berbayar wajib lunas sebelum mengunggah berkas.
    const butuhBayar = Number(formulir.jalur?.biayaPendaftaran || 0) > 0;
    const sudahLunas = dataMaba.tagihan?.some((t) => t.status === "LUNAS");
    if (formulir.statusBerkas === "DRAFT" && butuhBayar && !sudahLunas) {
      return DITOLAK("Selesaikan pembayaran biaya pendaftaran sebelum mengunggah berkas.", 402);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!magicBytesCocok(file.type, buffer)) {
      return DITOLAK("Isi berkas tidak sesuai dengan format PDF, JPG, atau PNG yang diklaim.", 415);
    }

    // Kegagalan OCR tidak menggagalkan unggahan.
    let hasilOcr = null;
    try {
      hasilOcr = await ekstrakBerkas({ jenis, mimeType: file.type, buffer });
    } catch (err) {
      console.warn("[upload] OCR dilewati:", err.message);
    }

    const storagePath = buatStoragePath(formulirId, jenis, file.type);
    const { error: uploadError } = await createAdminClient()
      .storage.from(BUCKET_BERKAS)
      .upload(storagePath, buffer, { contentType: file.type, upsert: true });

    if (uploadError) {
      console.error("[upload] Supabase Storage:", uploadError.message);
      return DITOLAK("Berkas gagal disimpan. Coba lagi.", 502);
    }

    const data = {
      namaFile: file.name.slice(0, 255),
      storagePath,
      mimeType: file.type,
      ukuranByte: file.size,
      statusVerifikasi: "MENUNGGU",
      catatan: null,
      hasilOcr,
    };

    const berkas = await prisma.berkasDokumen.upsert({
      where: { formulirId_jenis: { formulirId, jenis } },
      create: { formulirId, jenis, ...data },
      update: data,
    });

    return NextResponse.json({
      success: true,
      berkas: {
        id: berkas.id,
        jenis: berkas.jenis,
        statusVerifikasi: berkas.statusVerifikasi,
        namaFile: berkas.namaFile,
        mimeType: berkas.mimeType,
        ukuranByte: berkas.ukuranByte,
        storagePath: berkas.storagePath,
        catatan: berkas.catatan,
      },
      ocr: hasilOcr,
    });
  } catch (err) {
    console.error("API /api/berkas/upload error:", err);
    return DITOLAK("Terjadi kesalahan internal server.", 500);
  }
}