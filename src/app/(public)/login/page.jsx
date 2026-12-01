"use client";

import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { ambilProfilPenggunaAction } from "@/lib/server/actions";
import {
  AuthShell,
  FieldError,
  PasswordInput,
  inputClass,
  labelClass,
} from "@/components/auth/auth-shell";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email wajib diisi")
    .email("Format email tidak valid"),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

export default function LoginPage() {
  const [emailVal, setEmailVal] = useState("");
  const [passwordVal, setPasswordVal] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function prosesMasuk(email, password) {
    setErrors({});
    setFormError(null);
    setLoading(true);

    let target = null;
    try {
      const supabase = createClient();
      if (!supabase) {
        throw new Error("Konfigurasi autentikasi Supabase belum tersedia.");
      }

      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authErr) {
        throw new Error(authErr.message || "Email atau kata sandi tidak sesuai.");
      }

      const profil = await ambilProfilPenggunaAction();
      target = profil?.role === "ADMIN" ? "/admin" : "/dashboard";
    } catch (err) {
      setFormError(err.message || "Gagal memproses login. Silakan periksa kembali.");
    } finally {
      setLoading(false);
    }

    if (target) {
      window.location.href = target;
    }
  }

  async function masukCepat(email, password) {
    setEmailVal(email);
    setPasswordVal(password);
    await prosesMasuk(email, password);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError(null);

    const email = emailVal || new FormData(e.currentTarget).get("email") || "";
    const password = passwordVal || new FormData(e.currentTarget).get("password") || "";

    const parsed = loginSchema.safeParse({ email, password });

    if (!parsed.success) {
      const next = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    await prosesMasuk(parsed.data.email, parsed.data.password);
  }

  return (
    <AuthShell>
      <h1 className="text-3xl font-extrabold tracking-tight text-neutral-900">
        Masuk ke portal
      </h1>
      <p className="mt-3 text-[15px] text-neutral-500">
        Belum punya akun?{" "}
        <Link
          href="/register"
          className="font-semibold text-[#4B6E5A] underline-offset-4 hover:underline"
        >
          Daftar sekarang
        </Link>
      </p>

      {/* KOTAK AKUN UJI COBA (HANYA MODE DEVELOPMENT) */}
      {process.env.NODE_ENV !== "production" && (
        <div className="mt-6 rounded-2xl border border-[#4B6E5A]/25 bg-[#4B6E5A]/5 p-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#4B6E5A]/15">
            <p className="text-xs font-bold text-[#2F4A3B]">
              Akun Cepat untuk Uji Coba (Dev):
            </p>
            <span className="text-[10px] font-semibold text-[#4B6E5A] bg-white px-2 py-0.5 rounded-full border border-[#4B6E5A]/20">
              1-Klik Masuk
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              disabled={loading}
              onClick={() => masukCepat("nadia.putri@demo.admitra.id", "Maba12345")}
              className="group rounded-xl border border-neutral-200 bg-white p-2.5 text-left transition-all hover:border-[#4B6E5A] hover:bg-[#4B6E5A]/5 focus-visible:outline-[#4B6E5A]"
            >
              <div className="flex items-center justify-between">
                <p className="font-bold text-neutral-900 group-hover:text-[#4B6E5A]">Nadia (Draft)</p>
                <span className="text-[10px] text-neutral-600 bg-neutral-100 px-1.5 py-0.5 rounded font-medium">Draft</span>
              </div>
              <p className="text-[11px] text-neutral-500 font-mono mt-0.5 truncate">nadia.putri@...</p>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => masukCepat("aulia@example.com", "Maba12345")}
              className="group rounded-xl border border-neutral-200 bg-white p-2.5 text-left transition-all hover:border-[#4B6E5A] hover:bg-[#4B6E5A]/5 focus-visible:outline-[#4B6E5A]"
            >
              <div className="flex items-center justify-between">
                <p className="font-bold text-neutral-900 group-hover:text-[#4B6E5A]">Aulia (Revisi)</p>
                <span className="text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded font-bold">Revisi</span>
              </div>
              <p className="text-[11px] text-neutral-500 font-mono mt-0.5 truncate">aulia@example...</p>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => masukCepat("anindya.kirana@demo.admitra.id", "Maba12345")}
              className="group rounded-xl border border-neutral-200 bg-white p-2.5 text-left transition-all hover:border-[#4B6E5A] hover:bg-[#4B6E5A]/5 focus-visible:outline-[#4B6E5A]"
            >
              <div className="flex items-center justify-between">
                <p className="font-bold text-neutral-900 group-hover:text-[#4B6E5A]">Anindya (Lulus)</p>
                <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-bold">Lulus</span>
              </div>
              <p className="text-[11px] text-neutral-500 font-mono mt-0.5 truncate">anindya.kirana@...</p>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => masukCepat("admin@demo.admitra.id", "Admin12345")}
              className="group rounded-xl border border-neutral-200 bg-white p-2.5 text-left transition-all hover:border-[#4B6E5A] hover:bg-[#4B6E5A]/5 focus-visible:outline-[#4B6E5A]"
            >
              <div className="flex items-center justify-between">
                <p className="font-bold text-neutral-900 group-hover:text-[#4B6E5A]">Admin Panitia</p>
                <span className="text-[10px] text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded font-bold">Admin</span>
              </div>
              <p className="text-[11px] text-neutral-500 font-mono mt-0.5 truncate">admin@demo...</p>
            </button>
          </div>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-10 space-y-6">
        {formError && (
          <p
            role="alert"
            className="rounded-lg border border-[#D97706]/30 bg-[#D97706]/5 px-4 py-3 text-sm font-medium text-[#B45309]"
          >
            {formError}
          </p>
        )}

        <div>
          <Label htmlFor="email" className={labelClass}>
            Email
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="nama@email.com"
            value={emailVal}
            onChange={(e) => setEmailVal(e.target.value)}
            aria-invalid={!!errors.email}
            className={`mt-2 ${inputClass}`}
          />
          <FieldError message={errors.email} />
        </div>

        <div>
          <Label htmlFor="password" className={labelClass}>
            Kata sandi
          </Label>
          <div className="mt-2">
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              placeholder="Masukkan kata sandi"
              value={passwordVal}
              onChange={(e) => setPasswordVal(e.target.value)}
              aria-invalid={!!errors.password}
            />
          </div>
          <FieldError message={errors.password} />
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="h-12 w-full rounded-lg bg-[#4B6E5A] text-[15px] font-semibold text-white hover:bg-[#5C836A] disabled:opacity-70"
        >
          {loading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Memproses
            </>
          ) : (
            "Masuk Portal"
          )}
        </Button>

        <p className="text-center text-xs text-neutral-500">
          Lupa kata sandi? Hubungi panitia PMB di{" "}
          <a href="mailto:pmb@admitra.ac.id" className="font-semibold text-[#4B6E5A] hover:underline">
            pmb@admitra.ac.id
          </a>
        </p>
      </form>
    </AuthShell>
  );
}
