// =============================================================================
// ATURAN FLOW PENDAFTARAN BERBAYAR
// Aman dipakai di server maupun client: hanya konstanta dan fungsi murni.
//
// Urutan: akun -> biodata -> pilih jalur & prodi -> tagihan 24 jam
//         -> unggah dokumen + bayar -> kirim -> verifikasi panitia.
// =============================================================================

export const BIAYA_PENDAFTARAN = 300_000;
export const TENGGAT_TAGIHAN_JAM = 24;

/** Jumlah tagihan aktif yang boleh ada per formulir (lihat uq_tagihan_aktif_per_formulir). */
export const MAKS_TAGIHAN_KETAT = 3;

/** Metadata dokumen yang ditampilkan di UI. `wajibBila` kosong = selalu wajib. */
export const KATALOG_DOKUMEN = [
  {
    jenis: "PAS_FOTO",
    nama: "Pas foto",
    petunjuk: "Foto formal berlatar polos, format JPG atau PNG.",
  },
  {
    jenis: "KTP_KK",
    nama: "KTP atau Kartu Keluarga",
    petunjuk: "Pindai dokumen asli. Seluruh tulisan harus terbaca jelas.",
  },
  {
    jenis: "IJAZAH_SKL",
    nama: "Ijazah atau Surat Keterangan Lulus",
    petunjuk: "Unggah ijazah, atau SKL bila ijazah belum terbit.",
  },
  {
    jenis: "RAPOR",
    nama: "Rapor semester 1 sampai 5",
    petunjuk: "Gabungkan semua halaman rapor dalam satu PDF. Wajib untuk jalur Mandiri Rapor.",
    wajibBila: ["MANDIRI_RAPOR"],
  },
  {
    jenis: "SERTIFIKAT_UTBK",
    nama: "Sertifikat atau skor UTBK",
    petunjuk: "Unggah sertifikat UTBK yang masih berlaku. Wajib untuk jalur Mandiri UTBK.",
    wajibBila: ["MANDIRI_UTBK"],
  },
  {
    jenis: "SURAT_KETERANGAN_PENGHASILAN",
    nama: "Surat keterangan penghasilan orang tua",
    petunjuk: "Dipakai panitia untuk menentukan golongan UKT. Opsional.",
    wajibBila: [],
    opsional: true,
  },
];

/** Daftar dokumen untuk satu jalur, lengkap dengan flag wajib. */
export function daftarDokumen(jalurKode) {
  return KATALOG_DOKUMEN.map((d) => ({
    ...d,
    wajib: d.opsional ? false : !d.wajibBila?.length || d.wajibBila.includes(jalurKode),
  }));
}

/** Jenis dokumen wajib (dipakai route upload untuk membedakan wajib/opsional). */
export const jenisWajib = (jalurKode) => daftarDokumen(jalurKode).filter((d) => d.wajib).map((d) => d.jenis);

/**
 * Rupiah dari angka mentah. Sengaja fungsi, bukan Intl.NumberFormat bersama:
 * instance format tidak boleh menyeberang boundary server -> client.
 */
export function rupiah(nominal) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(nominal) || 0);
}

/** Sisa waktu tagihan dalam bentuk ringkas, mis. "21 jam 4 menit". */
export function sisaWaktu(jatuhTempo, sekarang = Date.now()) {
  const sisa = new Date(jatuhTempo).getTime() - sekarang;
  if (sisa <= 0) return "Kedaluwarsa";
  const menit = Math.floor(sisa / 60_000);
  const jam = Math.floor(menit / 60);
  const sisaMenit = menit % 60;
  return jam > 0 ? `${jam} jam ${sisaMenit} menit` : `${sisaMenit} menit`;
}
