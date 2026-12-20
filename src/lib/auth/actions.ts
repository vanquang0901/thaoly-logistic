"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { ROUTES, getSafeRedirectPath } from "@/config/routes";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

import { normalizeVietnamPhone } from "./phone";

const loginSchema = z.object({
  email: z.email("Email không hợp lệ."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

export type LoginState = {
  /** Lỗi chung của form (sai thông tin, lỗi hệ thống). */
  error?: string;
  fieldErrors?: { email?: string[]; password?: string[] };
  /** Giữ lại email đã nhập khi form báo lỗi. */
  email?: string;
};

export async function login(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = loginSchema.safeParse({ email, password: formData.get("password") });

  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, email };
  }

  if (!isSupabaseConfigured()) {
    return { error: "Hệ thống chưa được cấu hình Supabase. Vui lòng liên hệ quản trị viên.", email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    const message =
      error.code === "invalid_credentials"
        ? "Email hoặc mật khẩu không đúng."
        : "Không thể đăng nhập lúc này. Vui lòng thử lại.";
    return { error: message, email };
  }

  redirect(getSafeRedirectPath(formData.get("next")));
}

// --- Đăng nhập bằng số điện thoại + mã OTP (Supabase Phone Auth) ---------------

export type PhoneOtpRequestState = {
  error?: string;
  /** Giữ lại số người dùng đã nhập khi form báo lỗi. */
  phoneInput?: string;
  /** Có giá trị khi đã chuyển sang bước nhập mã: số điện thoại dạng +84... */
  phone?: string;
  /** Đổi mỗi lần gửi mã, để giao diện bắt đầu lại bước nhập mã và đồng hồ đếm ngược. */
  requestId?: string;
};

export type PhoneOtpVerifyState = {
  error?: string;
  /** Đổi sau mỗi lần xác nhận thất bại, để giao diện xoá mã vừa nhập sai. */
  attemptId?: string;
};

const RATE_LIMIT_CODES = new Set(["over_sms_send_rate_limit", "over_request_rate_limit"]);

/** Bước 1: gửi mã OTP 6 số qua SMS tới số điện thoại. */
export async function requestPhoneOtp(
  _prevState: PhoneOtpRequestState,
  formData: FormData,
): Promise<PhoneOtpRequestState> {
  const phoneInput = String(formData.get("phone") ?? "").trim();
  const phone = normalizeVietnamPhone(phoneInput);

  if (!phone) {
    return { error: "Số điện thoại không hợp lệ. Ví dụ: 0901 XXX XXX.", phoneInput };
  }
  if (!isSupabaseConfigured()) {
    return { error: "Hệ thống chưa được cấu hình Supabase. Vui lòng liên hệ quản trị viên.", phoneInput };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    // Hệ thống nội bộ: không tự tạo tài khoản cho số lạ. Tài khoản do quản trị viên tạo
    // (npm run user:create). Nhờ vậy SMS cũng chỉ được gửi tới số đã có tài khoản.
    options: { shouldCreateUser: false },
  });

  if (error) {
    if (error.status === 429 || RATE_LIMIT_CODES.has(error.code ?? "")) {
      return { error: "Bạn vừa yêu cầu mã. Vui lòng đợi khoảng 1 phút rồi thử lại.", phoneInput };
    }
    if (error.code === "phone_provider_disabled") {
      return { error: "Đăng nhập bằng số điện thoại chưa được bật trên Supabase.", phoneInput };
    }
    if (error.code === "sms_send_failed") {
      // Supabase đã gọi nhà cung cấp SMS và bị từ chối. Nếu đang dùng số thử nghiệm thì nghĩa là
      // số này không khớp mục nào trong "Test Phone Numbers and OTPs" (hoặc danh sách đã hết hạn).
      console.error(`[auth] Gửi SMS tới ${phone} thất bại:`, error.message);
      return { error: "Không gửi được SMS lúc này. Vui lòng thử lại sau.", phoneInput };
    }
    // Số chưa có tài khoản: Supabase báo "otp_disabled" / "signup_disabled" / "user_not_found".
    // Vẫn chuyển sang bước nhập mã để không tiết lộ số nào đã đăng ký trong hệ thống.
    const isUnknownUser = ["otp_disabled", "signup_disabled", "user_not_found"].includes(error.code ?? "");
    if (!isUnknownUser) {
      console.error("[auth] Gửi OTP thất bại:", error.code, error.message);
      return { error: "Không thể gửi mã lúc này. Vui lòng thử lại.", phoneInput };
    }
  }

  return { phone, requestId: crypto.randomUUID() };
}

/** Bước 2: xác nhận mã OTP. Thành công thì tạo phiên đăng nhập và chuyển trang. */
export async function verifyPhoneOtp(
  _prevState: PhoneOtpVerifyState,
  formData: FormData,
): Promise<PhoneOtpVerifyState> {
  const phone = normalizeVietnamPhone(String(formData.get("phone") ?? ""));
  const token = String(formData.get("token") ?? "").trim();

  const fail = (error: string): PhoneOtpVerifyState => ({ error, attemptId: crypto.randomUUID() });

  if (!phone) return fail("Phiên nhập mã không hợp lệ. Vui lòng gửi lại mã.");
  if (!/^\d{6}$/.test(token)) return fail("Vui lòng nhập đủ 6 chữ số.");
  if (!isSupabaseConfigured()) return fail("Hệ thống chưa được cấu hình Supabase.");

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ phone, token, type: "sms" });

  if (error) {
    if (error.status === 429 || RATE_LIMIT_CODES.has(error.code ?? "")) {
      return fail("Bạn thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.");
    }
    return fail("Mã không đúng hoặc đã hết hạn.");
  }

  redirect(getSafeRedirectPath(formData.get("next")));
}

/**
 * Đăng xuất nhưng không chuyển trang: nút Đăng xuất gọi hàm này rồi tự tải lại trang /login,
 * để trình duyệt bỏ hẳn các trang của người vừa đăng xuất (Next giữ trang cũ ẩn trong DOM khi chuyển trang phía client).
 */
export async function signOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
}

/** Đăng xuất rồi chuyển về trang đăng nhập (dùng khi trình duyệt chưa chạy JavaScript). */
export async function logout(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect(ROUTES.login);
}
