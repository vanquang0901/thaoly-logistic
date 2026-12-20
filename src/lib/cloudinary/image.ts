import type { ImageLoaderProps } from "next/image";

const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;

type ImageUrlOptions = {
  width?: number;
  height?: number;
  /** 1–100; mặc định để Cloudinary tự chọn ("auto"). */
  quality?: number;
  /** Cách cắt/thu ảnh. "limit": chỉ thu nhỏ, không phóng to. "fill": cắt cho vừa khung. */
  crop?: "limit" | "fill" | "fit";
};

/**
 * Tạo URL ảnh Cloudinary đã tối ưu (tự chọn định dạng WebP/AVIF, chất lượng, kích thước).
 * `source` là `publicId` (khuyên dùng) hoặc URL Cloudinary đầy đủ.
 */
export function cloudinaryImageUrl(source: string, options: ImageUrlOptions = {}): string {
  const transformation = [
    "f_auto",
    `q_${options.quality ?? "auto"}`,
    options.width ? `w_${Math.round(options.width)}` : null,
    options.height ? `h_${Math.round(options.height)}` : null,
    `c_${options.crop ?? "limit"}`,
  ]
    .filter(Boolean)
    .join(",");

  // URL đầy đủ: chèn phần biến đổi ngay sau "/upload/".
  if (/^https?:\/\//.test(source)) {
    return source.replace("/upload/", `/upload/${transformation}/`);
  }

  const path = source.split("/").map(encodeURIComponent).join("/");
  return `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/${transformation}/${path}`;
}

/** Loader cho `next/image`: để Cloudinary (thay vì Vercel) resize và tối ưu ảnh. */
export function cloudinaryLoader({ src, width, quality }: ImageLoaderProps): string {
  return cloudinaryImageUrl(src, { width, quality });
}
