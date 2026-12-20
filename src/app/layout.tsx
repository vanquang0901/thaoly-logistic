import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Geist_Mono } from "next/font/google";

import { ThemeProvider } from "@/components/theme-provider";
import { getSiteUrl, isIndexable, siteConfig } from "@/config/site";

import "./globals.css";

// Font của thiết kế NM Tracking, có đủ dấu tiếng Việt.
const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "vietnamese"],
});

/**
 * Metadata mặc định cho toàn site. Mỗi page chỉ cần export `metadata` riêng
 * (title, description, alternates.canonical) — phần còn lại được kế thừa từ đây.
 */
export const metadata: Metadata = {
  // Mọi URL tương đối trong metadata (canonical, og:image, ...) được ghép với domain này.
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: [...siteConfig.keywords],
  applicationName: siteConfig.name,
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    title: siteConfig.name,
    description: siteConfig.description,
    locale: siteConfig.locale,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.name,
    description: siteConfig.description,
  },
  robots: isIndexable()
    ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } }
    : { index: false, follow: false },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  // Trùng màu thanh điều hướng navy.
  themeColor: "#0f2a4a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: next-themes gắn class "light" vào <html> trước khi React hydrate.
    <html
      lang={siteConfig.lang}
      className={`${beVietnam.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
