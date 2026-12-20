import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

/**
 * Proxy (tên mới của Middleware từ Next.js 16) — chạy trước mọi request khớp `matcher`.
 * Quy tắc route public/private nằm ở src/config/routes.ts.
 */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Bỏ qua file tĩnh và file metadata để không tốn một lần kiểm tra phiên cho mỗi asset:
     * - _next/static, _next/image
     * - favicon.ico, robots.txt, sitemap.xml
     * - file ảnh / font trong public/
     */
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff2?)$).*)",
  ],
};
