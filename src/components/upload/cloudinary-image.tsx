"use client";

import Image, { type ImageProps } from "next/image";

import { cloudinaryLoader } from "@/lib/cloudinary/image";

/**
 * Hiển thị ảnh lưu trên Cloudinary qua `next/image` (lazy-load, srcset theo kích thước màn hình).
 * `src` là `publicId` của ảnh.
 *
 *   <CloudinaryImage src={file.publicId} alt="Ảnh hàng hoá" width={640} height={480} />
 */
export function CloudinaryImage({ src, alt, ...props }: Omit<ImageProps, "src" | "loader"> & { src: string }) {
  return <Image loader={cloudinaryLoader} src={src} alt={alt} {...props} />;
}
