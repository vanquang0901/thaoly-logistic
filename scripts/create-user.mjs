/**
 * Tạo tài khoản đăng nhập bằng số điện thoại (hệ thống không cho tự đăng ký).
 *
 *   npm run user:create -- 0901234567
 *
 * Cần NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SECRET_KEY trong .env.local.
 * Secret key bỏ qua mọi kiểm tra quyền — chỉ chạy lệnh này trên máy của quản trị viên.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const input = process.argv[2];

if (!url || !secretKey) {
  console.error("Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SECRET_KEY trong .env.local.");
  process.exit(1);
}

// Giữ cùng quy tắc với src/lib/auth/phone.ts.
function normalizeVietnamPhone(value) {
  const digits = String(value ?? "").replace(/[\s.\-()]/g, "");
  let national;
  if (digits.startsWith("+84")) national = digits.slice(3);
  else if (digits.startsWith("84") && digits.length === 11) national = digits.slice(2);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else return null;
  return /^[35789]\d{8}$/.test(national) ? `+84${national}` : null;
}

const phone = normalizeVietnamPhone(input);
if (!phone) {
  console.error("Số điện thoại không hợp lệ. Cách dùng: npm run user:create -- 0901234567");
  process.exit(1);
}

const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

// phone_confirm: đánh dấu số đã xác minh để đăng nhập được ngay bằng OTP.
const { data, error } = await supabase.auth.admin.createUser({ phone, phone_confirm: true });

if (error) {
  console.error(error.code === "phone_exists" ? `Số ${phone} đã có tài khoản.` : `Không tạo được tài khoản: ${error.message}`);
  process.exit(1);
}

console.log(`Đã tạo tài khoản cho ${phone} (id: ${data.user.id}).`);
