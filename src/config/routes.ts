/**
 * Khai báo route của ứng dụng — nguồn duy nhất cho proxy, sitemap, robots và điều hướng.
 */
export const ROUTES = {
  home: "/",
  login: "/login",
  dashboard: "/dashboard",
} as const;

/** Tiền tố của toàn bộ API (src/app/apis/...). */
export const API_PREFIX = "/apis";

/**
 * Các tiền tố route PRIVATE — bắt buộc đăng nhập.
 * Khi thêm một khu vực private mới (vd. "/orders"), thêm tiền tố vào đây và đặt page trong src/app/(private)/.
 */
export const PRIVATE_ROUTE_PREFIXES: readonly string[] = [ROUTES.dashboard];

/** Route chỉ dành cho khách chưa đăng nhập — đã đăng nhập thì chuyển về dashboard. */
export const AUTH_ROUTES: readonly string[] = [ROUTES.login];

/** Route public được đưa vào sitemap.xml. */
export const SITEMAP_ROUTES: readonly string[] = [ROUTES.home];

/** Trang đích sau khi đăng nhập thành công. */
export const DEFAULT_LOGIN_REDIRECT = ROUTES.dashboard;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPrivateRoute(pathname: string): boolean {
  return PRIVATE_ROUTE_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
}

export function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.some((route) => matchesPrefix(pathname, route));
}

export function isApiRoute(pathname: string): boolean {
  return matchesPrefix(pathname, API_PREFIX);
}

/**
 * Chỉ chấp nhận đường dẫn nội bộ cho tham số `?next=` để tránh open redirect
 * (vd. `//evil.com`, `/\evil.com`, `https://evil.com` đều bị loại).
 */
export function getSafeRedirectPath(next: unknown): string {
  if (typeof next !== "string") return DEFAULT_LOGIN_REDIRECT;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return DEFAULT_LOGIN_REDIRECT;
  }
  if (isAuthRoute(next.split(/[?#]/)[0])) return DEFAULT_LOGIN_REDIRECT;
  return next;
}
