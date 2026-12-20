"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Bật dark mode theo class `.dark` trên <html> (cách shadcn/ui dùng).
 * Mặc định theo cài đặt của hệ điều hành; dùng `useTheme()` từ "next-themes" để làm nút đổi giao diện.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}
