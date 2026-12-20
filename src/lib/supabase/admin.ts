import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";

/**
 * Supabase client quyền admin — BỎ QUA Row Level Security.
 *
 * Chỉ dùng ở server cho tác vụ hệ thống (cron, webhook, quản trị người dùng).
 * Tuyệt đối không import vào Client Component và không dùng để phục vụ dữ liệu
 * theo yêu cầu của người dùng khi chưa tự kiểm tra quyền.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "Thiếu cấu hình Supabase admin: cần NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SECRET_KEY (xem .env.example).",
    );
  }

  return createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Client admin dùng cho các bảng của NM Tracking (chưa sinh kiểu bằng `npm run db:types`).
 * Mọi nơi gọi hàm này phải tự kiểm tra quyền của người dùng trước khi ghi.
 */
export function createAdminDb(): SupabaseClient {
  return createAdminClient() as unknown as SupabaseClient;
}
