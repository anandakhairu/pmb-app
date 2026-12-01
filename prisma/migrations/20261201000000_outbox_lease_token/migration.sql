-- Add missing lease_token column used by outbox-dispatcher.js fencing
ALTER TABLE "outbox_notifikasi"
  ADD COLUMN IF NOT EXISTS "lease_token" UUID;
