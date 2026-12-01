"use server";

import { z } from "zod";
import { prisma } from "../prisma.js";
import { createClient } from "../supabase/server.js";
import { isValidPushEndpoint } from "./ssrf-validator.js";

// =============================================================================
// SERVER ACTIONS: SUBSCRIPTION LIFECYCLE (PERANGKAT NOTIFIKASI)
// =============================================================================

async function pemilikSesi(userType) {
  const supabase = await createClient();
  if (!supabase) throw new Error("Sesi autentikasi tidak tersedia.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sesi habis. Silakan login ulang.");

  const emailLower = user.email?.toLowerCase().trim();
  const filter = emailLower
    ? { OR: [{ authUserId: user.id }, { email: emailLower }] }
    : { authUserId: user.id };

  if (userType === "ADMIN") {
    const admin = await prisma.admin.findFirst({
      where: { aktif: true, ...filter },
      select: { id: true },
    });
    if (!admin) throw new Error("Otorisasi admin tidak sah atau akun tidak aktif.");
    return { mahasiswaId: null, adminId: admin.id };
  }

  const maba = await prisma.calonMahasiswa.findFirst({
    where: filter,
    select: { id: true },
  });
  if (!maba) throw new Error("Profil calon mahasiswa tidak ditemukan.");
  return { mahasiswaId: maba.id, adminId: null };
}

const subscriptionSchema = z.object({
  endpoint: z
    .string()
    .url("URL endpoint push tidak valid")
    .startsWith("https://", "Endpoint harus HTTPS")
    .refine((url) => isValidPushEndpoint(url), {
      message: "Endpoint bukan push service browser resmi yang diizinkan (SSRF Protection)",
    }),
  p256dh: z.string().min(60, "Kunci p256dh harus minimal 60 karakter base64url").max(150),
  authKey: z.string().min(16, "Kunci auth harus minimal 16 karakter base64url").max(60),
  userAgent: z.string().max(500).optional().nullable(),
  userType: z.enum(["MAHASISWA", "ADMIN"]).default("MAHASISWA"),
});

/**
 * Mendaftarkan atau memperbarui langganan Web Push perangkat di database
 */
export async function daftarkanPerangkatAction(payload) {
  const parsed = subscriptionSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const { endpoint, p256dh, authKey, userAgent, userType } = parsed.data;

  try {
    const { mahasiswaId: targetMahasiswaId, adminId: targetAdminId } = await pemilikSesi(userType);

    // Upsert atomic: set one foreign key and explicitly null the other to satisfy chk_perangkat_pemilik
    const device = await prisma.perangkatNotifikasi.upsert({
      where: { endpoint },
      create: {
        mahasiswaId: targetMahasiswaId,
        adminId: targetAdminId,
        endpoint,
        p256dh,
        authKey,
        userAgent: userAgent || null,
        aktif: true,
        terakhirDipakai: new Date(),
      },
      update: {
        mahasiswaId: targetMahasiswaId,
        adminId: targetAdminId,
        p256dh,
        authKey,
        userAgent: userAgent || null,
        aktif: true,
        terakhirDipakai: new Date(),
      },
    });

    console.log(`[Subscription] Perangkat ${device.id.slice(0, 8)}... berhasil didaftarkan untuk ${userType}`);
    return {
      success: true,
      data: {
        id: device.id,
        aktif: device.aktif,
      },
    };
  } catch (error) {
    console.error("Gagal mendaftarkan perangkat notifikasi:", error);
    return {
      success: false,
      error: error.message || "Gagal menyimpan langganan notifikasi. Silakan periksa kembali perangkat Anda.",
    };
  }
}

/**
 * Mencabut atau menonaktifkan langganan Web Push perangkat milik user yang sedang login
 */
export async function hapusPerangkatAction(endpoint, userType = "MAHASISWA") {
  if (!endpoint || typeof endpoint !== "string") {
    return { success: false, error: "Endpoint tidak valid" };
  }

  try {
    const { mahasiswaId, adminId } = await pemilikSesi(userType);
    await prisma.perangkatNotifikasi.updateMany({
      where: {
        endpoint,
        ...(adminId ? { adminId } : { mahasiswaId }),
      },
      data: { aktif: false },
    });
    return { success: true };
  } catch (error) {
    console.error("Gagal menonaktifkan perangkat notifikasi:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Mengecek status apakah endpoint browser ini sudah terdaftar dan aktif
 */
export async function cekStatusPerangkatAction(endpoint) {
  if (!endpoint || typeof endpoint !== "string") {
    return { terdaftar: false };
  }

  try {
    const device = await prisma.perangkatNotifikasi.findUnique({
      where: { endpoint },
      select: { id: true, aktif: true, terakhirDipakai: true },
    });
    return { terdaftar: !!device && device.aktif, id: device?.id };
  } catch {
    return { terdaftar: false };
  }
}
