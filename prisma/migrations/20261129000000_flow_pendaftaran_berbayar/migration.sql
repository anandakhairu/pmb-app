-- =============================================================================
-- FLOW PENDAFTARAN BERBAYAR: MANDIRI UTBK / MANDIRI RAPOR
--
-- Urutan pendaftaran:
--   akun -> biodata -> pilih jalur & prodi -> tagihan (24 jam) -> unggah berkas
--
-- Migrasi ini menambah:
--   1. jenis_dokumen.SERTIFIKAT_UTBK (syarat jalur UTBK)
--   2. berkas_dokumen.hasil_ocr (ekstraksi dokumen GLM vision)
--   3. sequence nomor tagihan + CHECK kelengkapan bukti bayar
--   4. partial unique index: satu tagihan aktif per formulir
-- =============================================================================

-- 1. Jenis dokumen baru
ALTER TYPE "jenis_dokumen" ADD VALUE IF NOT EXISTS 'SERTIFIKAT_UTBK' AFTER 'SURAT_KETERANGAN_PENGHASILAN';

-- 2. Hasil OCR (kolom sudah ada di schema.prisma, belum pernah dimigrasikan)
ALTER TABLE "berkas_dokumen"
  ADD COLUMN IF NOT EXISTS "hasil_ocr" JSONB;

-- 3. Nomor tagihan: PNB-2027-000001
CREATE SEQUENCE IF NOT EXISTS seq_nomor_tagihan START 1;

ALTER TABLE "tagihan_pembayaran"
  -- Tagihan berstatus menunggu konfirmasi / lunas wajib menyertakan bukti bayar
  ADD CONSTRAINT chk_tagihan_bukti
    CHECK (status NOT IN ('MENUNGGU_KONFIRMASI', 'LUNAS') OR bukti_bayar_url IS NOT NULL),
  -- Jatuh tempo harus setelah tagihan dibuat
  ADD CONSTRAINT chk_tagihan_jatuh_tempo
    CHECK (jatuh_tempo > created_at),
  -- Metode pembayaran resmi
  ADD CONSTRAINT chk_tagihan_metode
    CHECK (metode IS NULL OR metode IN ('TRANSFER_BANK', 'QRIS'));

-- 4. Hanya satu tagihan yang masih hidup per formulir.
--    Tagihan KEDALUWARSA / DIBATALKAN tidak dihitung, sehingga pendaftar bisa
--    menerbitkan tagihan baru setelah tenggat 24 jam lewat.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tagihan_aktif_per_formulir
  ON "tagihan_pembayaran" ("formulir_id")
  WHERE status IN ('BELUM_BAYAR', 'MENUNGGU_KONFIRMASI', 'LUNAS');
