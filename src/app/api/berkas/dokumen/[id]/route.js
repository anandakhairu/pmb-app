import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, BUCKET_BERKAS } from "@/lib/supabase/storage";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    if (!id || !UUID_REGEX.test(id)) {
      return new NextResponse("ID berkas tidak valid", { status: 400 });
    }

    const supabase = await createClient();
    const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
    if (!user) {
      return new NextResponse("Autentikasi diperlukan", { status: 401 });
    }

    const berkas = await prisma.berkasDokumen.findUnique({
      where: { id },
      select: {
        id: true,
        namaFile: true,
        storagePath: true,
        mimeType: true,
        formulir: {
          select: {
            mahasiswa: { select: { authUserId: true, email: true } },
          },
        },
      },
    });

    if (!berkas) {
      return new NextResponse("Dokumen tidak ditemukan di database", { status: 404 });
    }

    const emailLower = user.email?.toLowerCase().trim();
    const pemilik = berkas.formulir?.mahasiswa;
    const isPemilik =
      pemilik &&
      (pemilik.authUserId === user.id || (emailLower && pemilik.email.toLowerCase() === emailLower));

    if (!isPemilik) {
      const admin = await prisma.admin.findFirst({
        where: {
          aktif: true,
          ...(emailLower
            ? { OR: [{ authUserId: user.id }, { email: emailLower }] }
            : { authUserId: user.id }),
        },
        select: { id: true },
      });
      if (!admin) {
        return new NextResponse("Anda tidak memiliki izin mengakses dokumen ini", { status: 403 });
      }
    }

    const storageClient = createAdminClient();
    if (!storageClient) {
      return new NextResponse("Layanan storage tidak tersedia", { status: 503 });
    }

    // Unduh buffer biner dokumen langsung dari private bucket Supabase
    const { data: blob, error } = await storageClient.storage
      .from(BUCKET_BERKAS)
      .download(berkas.storagePath);

    if (error || !blob) {
      console.warn(`[Proxy Dokumen] Gagal download berkas ${berkas.storagePath}:`, error?.message);
      return new NextResponse("Berkas fisik tidak ditemukan di storage", { status: 404 });
    }

    const arrayBuffer = await blob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": berkas.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(berkas.namaFile)}"`,
        "Content-Length": String(buffer.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[Proxy Dokumen] Error:", err.message);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
