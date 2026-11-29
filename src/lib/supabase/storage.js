// =============================================================================
// SUPABASE STORAGE ADMIN CLIENT
// Bucket privat, akses hanya lewat service role di sisi server.
// =============================================================================

import { createClient } from "@supabase/supabase-js";

export const BUCKET_BERKAS = "berkas-pendaftar";

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

export function tersedia() {
  return Boolean(url() && serviceKey());
}

/** Client service role: bypass RLS, hanya dipakai di route handler/server action. */
export function createAdminClient() {
  if (!tersedia()) return null;
  return createClient(url(), serviceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Path deterministik: berkas/{formulirId}/{jenis}.{ext} — unggah ulang = replace. */
export function buatStoragePath(formulirId, jenis, mimeType) {
  const ext = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" }[mimeType] ?? "bin";
  return `berkas/${formulirId}/${jenis}.${ext}`;
}
