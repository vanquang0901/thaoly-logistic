/**
 * Đọc cấu hình Supabase từ biến môi trường.
 *
 * Phải tham chiếu trực tiếp `process.env.NEXT_PUBLIC_*` (không dùng process.env[name])
 * để Next.js nhúng giá trị vào bundle phía client.
 *
 * Hỗ trợ cả key mới (publishable) lẫn key cũ (anon) — tích hợp Supabase trên Vercel
 * có thể cấp một trong hai tên.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

export function getSupabaseEnv(): { url: string; publishableKey: string } {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error(
      "Thiếu cấu hình Supabase: cần NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY " +
        "(xem .env.example, tạo file .env.local).",
    );
  }
  return { url: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY };
}
