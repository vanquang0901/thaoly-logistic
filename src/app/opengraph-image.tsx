import { ImageResponse } from "next/og";

import { siteConfig } from "@/config/site";

/**
 * Ảnh xem trước khi chia sẻ link (Open Graph / Twitter) — sinh sẵn lúc build.
 * Thay bằng file tĩnh `opengraph-image.png` (1200x630) cùng thư mục nếu đã có ảnh thiết kế.
 */
export const alt = `${siteConfig.name} — ${siteConfig.description}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 96,
        background: "#0a0a0a",
        color: "#ffffff",
      }}
    >
      <div style={{ width: 96, height: 8, background: "#ffffff", marginBottom: 48 }} />
      <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -3 }}>{siteConfig.name}</div>
      <div style={{ fontSize: 40, marginTop: 24, color: "#a1a1a1" }}>{siteConfig.description}</div>
    </div>,
    size,
  );
}
