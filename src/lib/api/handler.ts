import "server-only";

import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUser, type AuthUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

import { ApiError } from "./errors";
import { fail } from "./response";

type RouteContext<P> = { params: Promise<P> };

type RouteHandler<P> = (request: NextRequest, context: RouteContext<P>) => Response | Promise<Response>;

type AuthContext<P> = RouteContext<P> & {
  /** Người dùng đã được xác thực. */
  user: AuthUser;
  /** Supabase client mang phiên của người dùng — truy vấn chịu ràng buộc RLS. */
  supabase: Awaited<ReturnType<typeof createClient>>;
};

type AuthRouteHandler<P> = (request: NextRequest, context: AuthContext<P>) => Response | Promise<Response>;

/**
 * Bọc một Route Handler PUBLIC: bắt mọi lỗi và trả JSON đúng định dạng.
 *
 *   export const GET = route(async () => ok({ status: "ok" }));
 */
export function route<P = Record<string, never>>(handler: RouteHandler<P>) {
  return async (request: NextRequest, context: RouteContext<P>): Promise<Response> => {
    try {
      return await handler(request, context);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

/**
 * Bọc một Route Handler PRIVATE: chưa đăng nhập thì trả 401 JSON (không redirect).
 *
 *   export const GET = authRoute(async (_request, { user, supabase }) => ok({ user }));
 */
export function authRoute<P = Record<string, never>>(handler: AuthRouteHandler<P>) {
  return route<P>(async (request, context) => {
    const user = await getCurrentUser();
    if (!user) throw ApiError.unauthorized();

    const supabase = await createClient();
    return handler(request, { ...context, user, supabase });
  });
}

/** Đọc và kiểm tra body JSON bằng zod; sai định dạng -> 400, sai dữ liệu -> 422. */
export async function parseJsonBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw ApiError.badRequest("Body phải là JSON hợp lệ.");
  }
  return schema.parse(body);
}

/** Kiểm tra query string bằng zod (vd. phân trang, bộ lọc). */
export function parseSearchParams<T extends z.ZodType>(request: NextRequest, schema: T): z.infer<T> {
  return schema.parse(Object.fromEntries(request.nextUrl.searchParams));
}

function toErrorResponse(error: unknown): Response {
  // Cho các tín hiệu nội bộ của Next.js (redirect, notFound, ...) đi tiếp.
  unstable_rethrow(error);

  if (error instanceof ApiError) {
    return fail(error.status, error.code, error.message, error.details);
  }

  if (error instanceof z.ZodError) {
    return fail(422, "VALIDATION_ERROR", "Dữ liệu không hợp lệ.", z.flattenError(error));
  }

  // Lỗi ngoài dự kiến: ghi log ở server, không lộ chi tiết ra client.
  console.error("[api] Lỗi không xử lý:", error);
  return fail(500, "INTERNAL_ERROR", "Đã có lỗi xảy ra. Vui lòng thử lại sau.");
}
