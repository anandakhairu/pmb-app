// =============================================================================
// OCR DOKUMEN VIA GLM VISION
// Ekstraksi teks dari KTP, rapor, ijazah, dan slip penghasilan.
// Kegagalan ekstraksi tidak boleh menggagalkan unggahan: selalu return null.
// =============================================================================

import { koneksiAI } from "@/lib/ai/provider";

const MAX_BASE64 = 6_000_000; // ~4.5MB setelah decode

const INSTRUKSI = {
  KTP_KK: 'Ekstrak dari dokumen KTP/KK ini. Balas HANYA JSON: {"nik":"16 digit atau null","nama":"nama lengkap atau null","tanggalLahir":"YYYY-MM-DD atau null","alamat":"alamat lengkap atau null"}',
  RAPOR: 'Ekstrak dari dokumen rapor ini. Balas HANYA JSON: {"namaSekolah":"atau null","rataRata":angka atau null,"semester":[angka,...]}',
  IJAZAH_SKL: 'Ekstrak dari dokumen ijazah/SKL ini. Balas HANYA JSON: {"nama":"atau null","namaSekolah":"atau null","tahunLulus":angka atau null}',
  SURAT_KETERANGAN_PENGHASILAN: 'Ekstrak dari surat keterangan penghasilan ini. Balas HANYA JSON: {"namaOrangTua":"atau null","penghasilanBulanan":angka tanpa titik atau null}',
  SERTIFIKAT_UTBK: 'Ekstrak dari sertifikat UTBK ini. Balas HANYA JSON: {"nomorPeserta":"atau null","nama":"atau null","skorRataRata":angka atau null}',
  PAS_FOTO: 'Periksa apakah gambar ini foto formal dengan wajah terlihat jelas. Balas HANYA JSON: {"adaWajah":true atau false,"formal":true atau false}',
};

/** Ambil objek JSON pertama dari teks bebas (model kadang menambah penjelasan). */
function ambilJson(teks) {
  if (!teks || typeof teks !== "string") return null;
  const mulai = teks.indexOf("{");
  const akhir = teks.lastIndexOf("}");
  if (mulai === -1 || akhir === -1 || akhir < mulai) return null;
  try {
    return JSON.parse(teks.slice(mulai, akhir + 1));
  } catch {
    return null;
  }
}

/**
 * Ekstrak data dari dokumen.
 * @param {{ jenis: string, mimeType: string, buffer: Buffer }} param
 * @returns {Promise<object|null>}
 */
export async function ekstrakBerkas({ jenis, mimeType, buffer }) {
  try {
    const instruksi = INSTRUKSI[jenis];
    if (!instruksi) return null;

    const { baseUrl, apiKey, model, enabled } = koneksiAI();
    if (!enabled || !apiKey) return null;
    if (!buffer || buffer.length === 0) return null;

    const base64 = buffer.toString("base64");
    if (base64.length > MAX_BASE64) return null;

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || "glm-4v-flash",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: instruksi },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mimeType};base64,${base64}`,
                },
              },
            ],
          },
        ],
        temperature: 0.1,
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const konten = data.choices?.[0]?.message?.content;
    return ambilJson(konten);
  } catch (err) {
    console.error("Gagal ekstrak berkas via OCR:", err.message);
    return null;
  }
}
