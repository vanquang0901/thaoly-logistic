import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROUTES } from "@/config/routes";
import { siteConfig } from "@/config/site";

import { LoginForm } from "./login-form";
import { PhoneLoginForm } from "./phone-login-form";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description: `Đăng nhập vào hệ thống ${siteConfig.name}.`,
  alternates: { canonical: ROUTES.login },
  // Trang đăng nhập không cần xuất hiện trên kết quả tìm kiếm.
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <Link href={ROUTES.home} className="text-sm font-semibold tracking-tight">
          {siteConfig.name}
        </Link>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Đăng nhập</h1>
        <p className="mt-2 mb-8 text-sm text-muted-foreground">Chọn cách đăng nhập vào hệ thống quản lý.</p>

        <Tabs defaultValue="phone" className="gap-6">
          <TabsList className="w-full">
            <TabsTrigger value="phone">Số điện thoại</TabsTrigger>
            <TabsTrigger value="email">Email</TabsTrigger>
          </TabsList>

          {/* Hai form đọc ?next= từ URL (useSearchParams) nên cần Suspense để phần còn lại được prerender. */}
          <TabsContent value="phone">
            <Suspense fallback={<Skeleton className="h-40" />}>
              <PhoneLoginForm />
            </Suspense>
          </TabsContent>
          <TabsContent value="email">
            <Suspense fallback={<Skeleton className="h-64" />}>
              <LoginForm />
            </Suspense>
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}
