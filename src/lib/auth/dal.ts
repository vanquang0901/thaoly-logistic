import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";

import { ROUTES } from "@/config/routes";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

import { can, isRole, isStaff, type Permission, type Role } from "./roles";

/** Thông tin người dùng tối thiểu được phép đưa ra UI (không chứa token). */
export type AuthUser = {
  id: string;
  /** `null` với tài khoản đăng nhập bằng số điện thoại. */
  email: string | null;
  /** Số điện thoại dạng quốc tế không có dấu "+" (vd. "84901XXXXXX"); `null` với tài khoản email. */
  phone: string | null;
  /** Tên hiển thị: họ tên trong hồ sơ, nếu chưa có thì email hoặc số điện thoại. */
  displayName: string;
  /** Vai trò trong bảng `profiles`. `null` nếu tài khoản chưa có hồ sơ hoặc đã bị khoá. */
  role: Role | null;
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

  // Vai trò đọc từ bảng profiles ở mỗi request (không đọc từ JWT), nên khoá tài khoản hay đổi vai trò
  // có hiệu lực ngay. RLS chỉ cho mỗi người đọc hồ sơ của chính mình.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name, is_active")
    .eq("id", data.claims.sub)
    .maybeSingle();

  const active = profile?.is_active === true && isRole(profile.role);

  return {
    id: data.claims.sub,
    email,
    phone,
    displayName: profile?.full_name || email || (phone ? `+${phone.replace(/^\+/, "")}` : "Tài khoản"),
    role: active ? (profile.role as Role) : null,
  };
});

/** Trang chủ của từng vai trò sau khi đăng nhập. */
export function homePathFor(role: Role | null): string {
  if (role === "driver") return ROUTES.driver;
  if (isStaff(role)) return ROUTES.dashboard;
  return ROUTES.noAccess;
}

/**
 * Bắt buộc đăng nhập: trả về user, hoặc chuyển hướng về /login.
 * Gọi ở đầu mọi page private và mọi Server Action cần đăng nhập.
 */
export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect(ROUTES.login);
  return user;
}

export type StaffUser = AuthUser & { role: Exclude<Role, "driver"> };
export type DriverUser = AuthUser & { role: "driver" };

/**
 * Bắt buộc là nhân viên văn phòng có quyền `permission`.
 * Tài xế bị chuyển về màn hình của tài xế; tài khoản chưa có vai trò về trang "chưa được cấp quyền".
 */
export async function requirePermission(permission: Permission): Promise<StaffUser> {
  const user = await requireUser();
  if (!can(user.role, permission) || !isStaff(user.role)) redirect(homePathFor(user.role));
  return user as StaffUser;
}

/** Bắt buộc là tài xế. Nhân viên văn phòng bị chuyển về Tổng quan. */
export async function requireDriver(): Promise<DriverUser> {
  const user = await requireUser();
  if (user.role !== "driver") redirect(homePathFor(user.role));
  return user as DriverUser;
}
