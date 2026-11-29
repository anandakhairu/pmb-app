// =============================================================================
// POST /api/berkas/upload
// Validasi lapis 2: tipe, ukuran, kepemilikan formulir, status formulir.
// Lalu: OCR -> Supabase Storage (bucket privat) -> upsert berkas_dokumen.
// =============================================================================

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDataMahasiswa } from "@/lib/data-mahasiswa";
import { ekstrakBerkas } from "@/lib/ai/ocr";
import { BUCKET_BERKAS, buatStoragePath, createAdminClient, tersedia } from "@/lib/supabase/storage";

const TIPE_BERKAS = ["application/pdf", "image/jpeg", "image/png"];
const BATAS_UKURAN_BYTE = 5 * 1024 * 1024;
const JENIS_VALID = [
  "PAS_FOTO",
  "KTP_KK",
  "IJAZAH_SKL",
  "RAPOR",
  "SURAT_KETERANGAN_PENGHASILAN",
  "DOKUMEN_PENDUKUNG",
];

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

    if (!formulirId || !JENIS_VALID.includes(jenis)) {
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
    const { formulir } = await getDataMahasiswa();
    if (!formulir || formulir.id !== formulirId) {
      return DITOLAK("Formulir tidak ditemukan untuk akun ini.", 403);
    }
    if (formulir.statusBerkas !== "DRAFT" && formulir.statusBerkas !== "REVISI") {
      return DITOLAK("Berkas sudah dikirim dan tidak dapat diubah lagi.", 409);
    }

    const buffer = Buffer.from(await file.arrayBuffer());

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
        jenis: berkas.jenis,
        statusVerifikasi: berkas.statusVerifikasi,
        namaFile: berkas.namaFile,
        mimeType: berkas.mimeType,
        ukuranByte: berkas.ukuranByte,
        catatan: berkas.catatan,
      },
      ocr: hasilOcr,
    });
  } catch (err) {
    console.error("API /api/berkas/upload error:", err);
    return DITOLAK("Terjadi kesalahan internal server.", 500);
  }
}