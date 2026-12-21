import Image from "next/image";

import { siteConfig } from "@/config/site";

/** Logo NM (trên ô nền trắng) và hai dòng tên hệ thống trên nền navy. */
export function Brand() {
  return (
    <span className="flex items-center gap-3">
      <span className="flex h-9 w-[52px] shrink-0 items-center justify-center rounded-lg bg-white lg:h-11 lg:w-16">
        <Image src="/logo-nm.png" alt="Logo NM Shipping" width={578} height={313} sizes="54px" className="h-auto w-11 lg:w-[54px]" />
      </span>
      <span className="flex flex-col leading-tight whitespace-nowrap">
        <span className="text-[17px] font-bold text-white">{siteConfig.brandName}</span>
        <span className="text-xs text-[#9db4d3]">{siteConfig.brandOwner}</span>
      </span>
    </span>
  );
}

/** Hai chữ cái đầu của tên và tên đệm cuối, ví dụ "Nguyễn Minh Anh" → "MA". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length >= 2 ? words.slice(-2) : words;
  return picked.map((word) => word[0]?.toUpperCase() ?? "").join("") || "?";
}

/** Vòng tròn chữ cái đầu của người đang đăng nhập. */
export function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sky text-[13px] font-bold text-navy">
      {initialsOf(name)}
    </span>
  );
}

/** Kiểu nút viền sáng dùng trên nền navy. */
export const onNavyButton = "border-sidebar-border bg-transparent text-white hover:bg-sidebar-accent hover:text-white";
