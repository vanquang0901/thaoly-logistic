import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { ROUTES } from "@/config/routes";
import { getSiteUrl, siteConfig } from "@/config/site";

export const metadata: Metadata = {
  alternates: { canonical: ROUTES.home },
};

export default function HomePage() {
  const siteUrl = getSiteUrl();

  // Dữ liệu có cấu trúc (schema.org) giúp công cụ tìm kiếm hiểu về doanh nghiệp.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteConfig.name,
    description: siteConfig.description,
    url: siteUrl,
  };

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">{siteConfig.name}</h1>
      <p className="mt-4 max-w-xl text-lg text-muted-foreground text-pretty">{siteConfig.description}</p>
      <Button asChild size="lg" className="mt-8 h-10 px-5">
        <Link href={ROUTES.login}>Đăng nhập hệ thống</Link>
      </Button>
    </main>
  );
}
