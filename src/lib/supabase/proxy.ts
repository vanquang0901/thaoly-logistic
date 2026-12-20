import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { DEFAULT_LOGIN_REDIRECT, ROUTES, isApiRoute, isAuthRoute, isPrivateRoute } from "@/config/routes";

import { getSupabaseEnv, isSupabaseConfigured } from "./env";

/**
 * Chạy ở mỗi request (gọi từ src/proxy.ts):
 * 1. Làm mới phiên đăng nhập Supabase và ghi cookie mới vào response.
 * 2. Chặn sớm: chưa đăng nhập mà vào route private -> /login?next=...
 * 3. Đã đăng nhập mà vào /login -> dashboard.
 *
 * Đây là lớp chặn "lạc quan" để điều hướng nhanh. Kiểm tra quyền thật sự vẫn nằm ở
 * `requireUser()` (src/lib/auth/dal.ts) trong page, Server Action và Route Handler.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  let isAuthenticated = false;

  if (isSupabaseConfigured()) {
    const { url, publishableKey } = getSupabaseEnv();

    const supabase = createServerClient(url, publishableKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          // Response có cookie phiên đăng nhập thì không được để CDN cache.
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    });

    // QUAN TRỌNG: không chèn code giữa createServerClient và getClaims().
    // getClaims() xác thực chữ ký JWT và tự làm mới token sắp hết hạn.
    const { data } = await supabase.auth.getClaims();
    isAuthenticated = Boolean(data?.claims);
  }

  const { pathname, search } = request.nextUrl;

  // API tự trả JSON 401 (xem src/lib/api/handler.ts) — không redirect sang trang login.
  if (isApiRoute(pathname)) return response;

  if (!isAuthenticated && isPrivateRoute(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = ROUTES.login;
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return redirectKeepingSession(loginUrl, response);
  }

  if (isAuthenticated && isAuthRoute(pathname)) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = DEFAULT_LOGIN_REDIRECT;
    homeUrl.search = "";
    return redirectKeepingSession(homeUrl, response);
  }

  return response;
}

/** Redirect nhưng vẫn giữ cookie phiên vừa được làm mới, tránh làm mất đăng nhập. */
function redirectKeepingSession(url: URL, from: NextResponse): NextResponse {
  const redirectResponse = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(header);
    if (value) redirectResponse.headers.set(header, value);
  }
  return redirectResponse;
}
