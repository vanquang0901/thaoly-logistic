"use server";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { normalizeVietnamPhone } from "@/lib/auth/phone";
import { can } from "@/lib/auth/roles";
import { createAdminDb } from "@/lib/supabase/admin";

/**
 * Quản lý tài khoản — chỉ quản trị viên.
 *
 * - Bộ phận giao nhận / quản trị viên: đăng nhập bằng email + mật khẩu do quản trị viên đặt.
 * - Tài xế: đăng nhập bằng số điện thoại + mã OTP gửi qua SMS, không có mật khẩu.
 */

export type AccountFormState = {
  ok?: true;
  /** Thông báo sau khi tạo thành công. */
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const DENIED: AccountFormState = { error: "Chỉ quản trị viên mới được quản lý tài khoản." };

async function admin() {
  const user = await getCurrentUser();
  return user && can(user.role, "users.manage") ? user : null;
}

/** Tài khoản đã có trong Supabase Auth nhưng chưa có hồ sơ (vd. tạo bằng script cũ) sẽ được dùng lại. */
async function findAuthUser(db: SupabaseClient, match: (user: User) => boolean): Promise<User | null> {
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data.users.length) return null;
    const found = data.users.find(match);
    if (found) return found;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function hasProfile(db: SupabaseClient, id: string): Promise<boolean> {
  const { data } = await db.from("profiles").select("id").eq("id", id).maybeSingle();
  return !!data;
}

const staffSchema = z.object({
  full_name: z.string().trim().min(2, "Nhập họ tên.").max(120),
  email: z.email("Email không hợp lệ.").transform((value) => value.toLowerCase()),
  password: z.string().min(8, "Mật khẩu cần ít nhất 8 ký tự.").max(72),
  role: z.enum(["forwarder", "admin"]),
});

export async function createStaffAccount(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await admin();
  if (!me) return DENIED;
  const parsed = staffSchema.safeParse({
    full_name: formData.get("full_name"),
    email: String(formData.get("email") ?? "").trim(),
    password: formData.get("password"),
    role: formData.get("role"),
  });
  if (!parsed.success) return { error: "Vui lòng kiểm tra lại thông tin.", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { full_name, email, password, role } = parsed.data;

  const db = createAdminDb();
  let userId: string;
  let createdNow = false;

  const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.data.user) {
    userId = created.data.user.id;
    createdNow = true;
  } else if (created.error?.code === "email_exists") {
    const existing = await findAuthUser(db, (user) => user.email?.toLowerCase() === email);
    if (!existing || (await hasProfile(db, existing.id))) {
      return { error: "Email này đã có tài khoản.", fieldErrors: { email: ["Email đã được dùng."] } };
    }
    await db.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
    userId = existing.id;
  } else if (created.error?.code === "weak_password") {
    return { error: "Mật khẩu quá yếu.", fieldErrors: { password: ["Chọn mật khẩu khó đoán hơn."] } };
  } else {
    console.error("[users] Tạo tài khoản thất bại:", created.error?.message);
    return { error: "Không tạo được tài khoản. Vui lòng thử lại." };
  }

  const { error } = await db.from("profiles").insert({ id: userId, role, full_name, email, created_by: me.id });
  if (error) {
    if (createdNow) await db.auth.admin.deleteUser(userId);
    console.error("[users] Tạo hồ sơ thất bại:", error.message);
    return { error: "Không tạo được hồ sơ tài khoản. Vui lòng thử lại." };
  }

  refresh();
  return { ok: true, message: `Đã tạo tài khoản cho ${full_name}. Gửi email và mật khẩu cho người dùng qua kênh riêng.` };
}

const driverSchema = z.object({
  full_name: z.string().trim().min(2, "Nhập họ tên tài xế.").max(120),
  carrier: z.string().trim().min(1, "Nhập tên nhà xe.").max(120),
  truck_plate: z.string().trim().max(20),
  trailer_plate: z.string().trim().max(20),
});

export async function createDriverAccount(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await admin();
  if (!me) return DENIED;
  const parsed = driverSchema.safeParse({
    full_name: formData.get("full_name"),
    carrier: formData.get("carrier"),
    truck_plate: formData.get("truck_plate") ?? "",
    trailer_plate: formData.get("trailer_plate") ?? "",
  });
  const phone = normalizeVietnamPhone(String(formData.get("phone") ?? ""));
  if (!parsed.success || !phone) {
    return {
      error: "Vui lòng kiểm tra lại thông tin.",
      fieldErrors: {
        ...(parsed.success ? {} : z.flattenError(parsed.error).fieldErrors),
        ...(phone ? {} : { phone: ["Số di động Việt Nam không hợp lệ. Ví dụ: 0901 234 567."] }),
      },
    };
  }
  const { full_name, carrier, truck_plate, trailer_plate } = parsed.data;

  const db = createAdminDb();
  let userId: string;
  let createdNow = false;

  // phone_confirm: số đã được văn phòng xác nhận, tài xế đăng nhập được ngay bằng mã OTP.
  const created = await db.auth.admin.createUser({ phone, phone_confirm: true });
  if (created.data.user) {
    userId = created.data.user.id;
    createdNow = true;
  } else if (created.error?.code === "phone_exists") {
    const digits = phone.slice(1);
    const existing = await findAuthUser(db, (user) => user.phone === digits);
    if (!existing || (await hasProfile(db, existing.id))) {
      return { error: "Số điện thoại này đã có tài khoản.", fieldErrors: { phone: ["Số đã được dùng."] } };
    }
    userId = existing.id;
  } else {
    console.error("[users] Tạo tài khoản tài xế thất bại:", created.error?.message);
    return { error: "Không tạo được tài khoản. Vui lòng thử lại." };
  }

  const { error } = await db.from("profiles").insert({
    id: userId,
    role: "driver",
    full_name,
    phone,
    carrier,
    truck_plate: truck_plate || null,
    trailer_plate: trailer_plate || null,
    created_by: me.id,
  });
  if (error) {
    if (createdNow) await db.auth.admin.deleteUser(userId);
    console.error("[users] Tạo hồ sơ tài xế thất bại:", error.message);
    return { error: "Không tạo được hồ sơ tài xế. Vui lòng thử lại." };
  }

  refresh();
  return { ok: true, message: `Đã tạo tài khoản tài xế ${full_name}. Tài xế đăng nhập bằng số điện thoại và mã gửi qua SMS.` };
}

/** Khoá / mở khoá tài khoản. Khoá có hiệu lực ngay: mất quyền đọc dữ liệu và không đăng nhập lại được. */
export async function setAccountActive(userId: string, active: boolean): Promise<{ ok?: true; error?: string }> {
  const me = await admin();
  if (!me) return { error: DENIED.error };
  const id = z.uuid().safeParse(userId);
  if (!id.success) return { error: "Tài khoản không hợp lệ." };
  if (id.data === me.id) return { error: "Bạn không thể khoá tài khoản của chính mình." };

  const db = createAdminDb();
  const { data, error } = await db.from("profiles").update({ is_active: active }).eq("id", id.data).select("id");
  if (error || !data?.length) return { error: "Không cập nhật được tài khoản." };

  // Chặn cả ở Supabase Auth để phiên đang mở không được gia hạn và không đăng nhập lại được.
  await db.auth.admin.updateUserById(id.data, { ban_duration: active ? "none" : "876000h" });
  refresh();
  return { ok: true };
}
