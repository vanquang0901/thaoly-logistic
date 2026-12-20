/**
 * Tạo quản trị viên đầu tiên (các tài khoản khác tạo trong màn hình Tài khoản).
 *
 *   npm run admin:create -- admin@congty.vn "Họ Tên"
 *
 * Mật khẩu đọc từ biến môi trường ADMIN_PASSWORD (ít nhất 8 ký tự) để không nằm lại trong lịch sử lệnh:
 *
 *   ADMIN_PASSWORD='...' npm run admin:create -- admin@congty.vn "Họ Tên"
 *
 * Cần NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SECRET_KEY trong .env.local, và đã chạy migration trong supabase/migrations.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const [email, fullName] = process.argv.slice(2);
const password = process.env.ADMIN_PASSWORD;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!url || !secretKey) fail("Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SECRET_KEY trong .env.local.");
if (!email || !/^\S+@\S+\.\S+$/.test(email) || !fullName) {
  fail('Cách dùng: ADMIN_PASSWORD=\'...\' npm run admin:create -- admin@congty.vn "Họ Tên"');
}
if (!password || password.length < 8) fail("Đặt ADMIN_PASSWORD (ít nhất 8 ký tự) trước khi chạy lệnh.");

const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

let userId;
const created = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
if (created.data.user) {
  userId = created.data.user.id;
} else if (created.error?.code === "email_exists") {
  // Email đã có trong Supabase Auth: dùng lại tài khoản đó và đặt lại mật khẩu.
  const { data } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  userId = data?.users.find((user) => user.email?.toLowerCase() === email.toLowerCase())?.id;
  if (!userId) fail(`Email ${email} đã tồn tại nhưng không tìm thấy tài khoản.`);
  await supabase.auth.admin.updateUserById(userId, { password, email_confirm: true });
} else {
  fail(`Không tạo được tài khoản: ${created.error?.message}`);
}

const { error } = await supabase
  .from("profiles")
  .upsert({ id: userId, role: "admin", full_name: fullName, email: email.toLowerCase(), is_active: true });
if (error) fail(`Không tạo được hồ sơ quản trị viên (đã chạy migration chưa?): ${error.message}`);

console.log(`Đã tạo quản trị viên ${fullName} (${email}).`);
