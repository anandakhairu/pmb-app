import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/shell";
import { getAdminAktif, getStatistikAdmin } from "@/lib/data-admin";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: {
    template: "%s | Admin Back-Office PMB",
    default: "Admin Back-Office PMB",
  },
  description: "Panel kendali verifikasi berkas, analytics pendaftar, dan master data PMB.",
};

export default function AdminLayout({ children }) {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center text-sm text-neutral-500">Memuat panel admin...</div>}>
      <KontenAdminLayout>{children}</KontenAdminLayout>
    </Suspense>
  );
}

async function KontenAdminLayout({ children }) {
  const admin = await getAdminAktif();
  if (!admin) {
    const supabase = await createClient();
    const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
    redirect(user ? "/dashboard" : "/login");
  }

  const stats = await getStatistikAdmin();
  return <AdminShell admin={admin} antreCount={stats.perluVerifikasi}>{children}</AdminShell>;
}
