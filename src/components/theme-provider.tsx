"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Hệ thống chỉ dùng giao diện sáng theo thiết kế NM Tracking, không đổi theo cài đặt dark mode của máy.
 * Muốn mở lại dark mode: bỏ `forcedTheme`, bật `enableSystem` và chỉnh bảng màu `.dark` trong globals.css.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="light" forcedTheme="light" enableSystem={false} disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}
