import type { MetadataRoute } from "next";

import { API_PREFIX, AUTH_ROUTES, PRIVATE_ROUTE_PREFIXES } from "@/config/routes";
import { getSiteUrl, isIndexable } from "@/config/site";

/** Sinh /robots.txt. */
export default function robots(): MetadataRoute.Robots {
  // Bản preview trên Vercel: chặn toàn bộ để không bị index trùng với production.
  if (!isIndexable()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  const siteUrl = getSiteUrl();

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [`${API_PREFIX}/`, ...AUTH_ROUTES, ...PRIVATE_ROUTE_PREFIXES],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
