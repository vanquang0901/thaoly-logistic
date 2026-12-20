import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";

import { ROUTES } from "@/config/routes";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** Thông tin người dùng tối thiểu được phép đưa ra UI (không chứa token). */
export type AuthUser = {
  id: string;
  /** `null` với tài khoản đăng nhập bằng số điện thoại. */
  email: string | null;
  /** Số điện thoại dạng quốc tế không có dấu "+" (vd. "84901234567"); `null` với tài khoản email. */
  phone: string | null;
  /** Tên hiển thị: email, hoặc số điện thoại nếu tài khoản không có email. */
  displayName: string;
};

/**
 * Data Access Layer cho xác thực — nơi DUY NHẤT đọc phiên đăng nhập ở server.
 *
 * Dùng `getClaims()` để xác thực chữ ký JWT (không tin dữ liệu thô trong cookie).
 * `cache()` gộp các lần gọi trong cùng một lượt render thành một lần đọc.
 *
 * Hàm này đọc cookie nên component gọi nó phải nằm trong <Suspense> (hoặc có loading.tsx).
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  // Phiên đăng nhập chỉ được kiểm tra ở request thật, không bao giờ trong bản prerender/prefetch:
  // Supabase so sánh hạn token với thời gian hiện tại, kết quả đó không được phép lưu lại.
  await io();

  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return null;

  // Supabase trả chuỗi rỗng cho email/phone mà tài khoản không có.
  const email = typeof data.claims.email === "string" && data.claims.email ? data.claims.email : null;
  const phone = typeof data.claims.phone === "string" && data.claims.phone ? data.claims.phone : null;

  return {
    id: data.claims.sub,
    email,
    phone,
    displayName: email ?? (phone ? `+${phone.replace(/^\+/, "")}` : "Tài khoản"),
  };
});

/**
 * Bắt buộc đăng nhập: trả về user, hoặc chuyển hướng về /login.
 * Gọi ở đầu mọi page private và mọi Server Action cần đăng nhập.
 */
export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect(ROUTES.login);
  return user;
}
