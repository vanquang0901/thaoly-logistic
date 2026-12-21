/**
 * Thông tin chung của website, dùng cho metadata/SEO, sitemap và robots.
 * Sửa tên, mô tả, từ khoá tại đây — mọi nơi khác đều đọc từ file này.
 */
export const siteConfig = {
  /** Số điện thoại văn phòng cho nút "Gọi văn phòng" trên màn hình tài xế (NEXT_PUBLIC_OFFICE_PHONE). */
  officePhone: process.env.NEXT_PUBLIC_OFFICE_PHONE ?? "",
  /** Tên công ty trong tin nhắn gửi tài xế ("Logistic Company gửi anh … chuyến …"). */
  companyName: "Logistic Company",
  /** Hai dòng chữ cạnh logo trên menu, thanh trên của tài xế và trang đăng nhập. */
  brandName: "NM Tracking",
  brandOwner: "NM Shipping",
  /** Tiêu đề trang (title, Open Graph) và trang chủ. */
  name: "Lê Nguyễn Thảo Ly",
  shortName: "Thảo Ly",
  /** Mô tả trang (description, Open Graph) và trang chủ. */
  description: "MSSV: 23132064",
  keywords: ["logistics", "vận chuyển", "giao nhận hàng hoá", "vận tải", "Lê Nguyễn Thảo Ly", "23132064"],
  locale: "vi_VN",
  lang: "vi",
} as const;

/**
 * URL gốc của site (không có dấu "/" ở cuối).
 *
 * Thứ tự ưu tiên:
 * 1. NEXT_PUBLIC_SITE_URL — domain chính thức, nên đặt ở môi trường Production.
 * 2. VERCEL_PROJECT_PRODUCTION_URL — Vercel tự cấp cho bản production.
 * 3. VERCEL_URL — URL của từng bản preview trên Vercel.
 * 4. http://localhost:3000 — khi chạy local.
 *
 * Chỉ gọi ở phía server (metadata, sitemap, robots): biến VERCEL_* không có trong bundle client.
 */
export function getSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;

  return "http://localhost:3000";
}

/**
 * Chỉ cho công cụ tìm kiếm index bản production.
 * Bản preview trên Vercel (VERCEL_ENV = "preview") sẽ bị chặn index.
 */
export function isIndexable(): boolean {
  const vercelEnv = process.env.VERCEL_ENV;
  return vercelEnv ? vercelEnv === "production" : true;
}
