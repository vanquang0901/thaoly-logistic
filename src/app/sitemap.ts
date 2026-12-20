import type { MetadataRoute } from "next";

import { ROUTES, SITEMAP_ROUTES } from "@/config/routes";
import { getSiteUrl } from "@/config/site";

/**
 * Sinh /sitemap.xml từ danh sách route public (SITEMAP_ROUTES trong src/config/routes.ts).
 * Khi có trang động (vd. bài viết, dịch vụ), truy vấn dữ liệu và nối thêm vào mảng trả về.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl();

  return SITEMAP_ROUTES.map((path) => ({
    url: path === ROUTES.home ? siteUrl : `${siteUrl}${path}`,
    changeFrequency: "weekly",
    priority: path === ROUTES.home ? 1 : 0.7,
  }));
}
