import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function middleware(request) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const pathname = request.nextUrl.pathname;

  // 1. Ambil session asli dari Supabase Auth
  let user = null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (url && anonKey) {
    try {
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            response = NextResponse.next({
              request,
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      });

      const { data: { user: authUser } } = await supabase.auth.getUser();
      user = authUser;
    } catch {
      // Session invalid atau Supabase tidak terjangkau
    }
  }

  // 2. Kunci rute /dashboard dan /admin jika belum login
  const isProtectedPath = pathname.startsWith("/dashboard") || pathname.startsWith("/admin");

  if (isProtectedPath && !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 3. Verifikasi role admin di edge/proxy sebelum page /admin/* di-stream (mencegah parallel RSC render)
  if (pathname.startsWith("/admin") && user) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && serviceKey) {
      try {
        const emailLower = (user.email || "").toLowerCase().trim();
        const filter = emailLower
          ? `or=(auth_user_id.eq.${user.id},email.eq.${encodeURIComponent(emailLower)})`
          : `auth_user_id.eq.${user.id}`;
        const res = await fetch(`${url}/rest/v1/admin?aktif=eq.true&${filter}&select=id&limit=1`, {
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
          },
          cache: "no-store",
        });
        if (res.ok) {
          const rows = await res.json();
          if (!Array.isArray(rows) || rows.length === 0) {
            return NextResponse.redirect(new URL("/dashboard", request.url));
          }
        }
      } catch {
        // Fallback: (admin)/layout.jsx tetap memverifikasi ulang via Prisma
      }
    }
  }

  // 4. Jika sudah login dan mencoba membuka halaman /register
  if (pathname === "/register" && user) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/admin/:path*",
    "/login",
    "/register",
  ],
};
