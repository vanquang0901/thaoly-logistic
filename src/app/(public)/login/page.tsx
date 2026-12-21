import { Briefcase, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Brand } from "@/components/layout/brand";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROUTES } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { STEPS } from "@/lib/trips/shared";

import { LoginForm } from "./login-form";
import { PhoneLoginForm } from "./phone-login-form";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description: `Đăng nhập hệ thống theo dõi vận chuyển nội địa. ${siteConfig.name} — ${siteConfig.description}.`,
  alternates: { canonical: ROUTES.login },
  // Trang đăng nhập không cần xuất hiện trên kết quả tìm kiếm.
  robots: { index: false, follow: false },
};

const focusOnNavy = "rounded-lg focus-visible:ring-3 focus-visible:ring-sidebar-ring/60 focus-visible:outline-none";

export default function LoginPage() {
  return (
    <main className="flex flex-1 flex-col lg:flex-row">
      {/* Khung giới thiệu: màn hình hẹp chỉ còn logo và một câu, thẻ đăng nhập đè lên mép dưới. */}
      <section
        aria-label="Giới thiệu"
        className="relative overflow-hidden bg-navy bg-[radial-gradient(120%_90%_at_0%_0%,#1f4e8c_0%,#0f2a4a_60%)] px-6 pt-7 pb-24 text-white lg:flex lg:w-[44%] lg:max-w-2xl lg:flex-col lg:justify-between lg:gap-8 lg:p-10"
      >
        {/* Hoạ tiết gân container, chỉ để trang trí. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-[repeating-linear-gradient(90deg,rgb(255_255_255/0.05)_0_2px,transparent_2px_28px)] mask-[linear-gradient(to_top,black,transparent)]"
        />

        <Link href={ROUTES.home} className={`relative w-fit ${focusOnNavy}`}>
          <Brand />
        </Link>

        <div className="relative mt-6 flex flex-col gap-6 lg:mt-0">
          <div className="flex flex-col gap-3">
            <p className="max-w-md text-xl leading-snug font-bold text-balance lg:text-[1.75rem] lg:leading-tight">
              Theo dõi từng container, từ lúc lấy rỗng đến khi hạ bãi.
            </p>
            <p className="hidden max-w-md text-[15px] leading-relaxed text-sidebar-foreground sm:block">
              Văn phòng tạo chuyến và theo dõi giờ cắt máng. Tài xế cập nhật từng mốc ngay trên điện thoại.
            </p>
          </div>

          <div className="hidden max-w-md rounded-2xl border border-white/10 bg-white/5 p-5 lg:block">
            <p className="text-xs font-semibold tracking-wide text-sky uppercase">5 mốc của mỗi chuyến</p>
            <ol className="mt-4 flex flex-col">
              {STEPS.map(({ step, task }, index) => {
                const [title, detail] = task.split(": ");
                return (
                  <li key={step} className="relative flex gap-3 pb-3 last:pb-0">
                    {index < STEPS.length - 1 && <span aria-hidden="true" className="absolute top-7 bottom-0 left-[13px] w-px bg-white/15" />}
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-sky/60 text-xs font-bold text-sky">{step}</span>
                    <span className="flex flex-col pt-0.5 text-sm leading-snug">
                      <span className="font-semibold text-white">{title}</span>
                      <span className="text-[13px] text-[#9db4d3] first-letter:uppercase">{detail}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <p className="relative hidden text-xs text-[#9db4d3] lg:block">Hệ thống nội bộ. Chỉ dành cho tài khoản đã được cấp.</p>
      </section>

      <section className="relative -mt-16 flex flex-1 items-start justify-center px-4 pb-10 lg:mt-0 lg:items-center lg:p-10">
        <div className="flex w-full max-w-md flex-col gap-5">
          <div className="rounded-2xl border bg-card p-6 shadow-[0_8px_30px_rgb(15_42_74/0.08)] sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight">Đăng nhập</h1>
            <p className="mt-1.5 mb-6 text-sm text-muted-foreground">Chọn loại tài khoản của bạn để đăng nhập.</p>

            <Tabs defaultValue="phone" className="gap-5">
              <TabsList className="w-full group-data-horizontal/tabs:h-11">
                <TabsTrigger value="phone">
                  <Truck aria-hidden="true" />
                  Tài xế
                </TabsTrigger>
                <TabsTrigger value="email">
                  <Briefcase aria-hidden="true" />
                  Giao nhận
                </TabsTrigger>
              </TabsList>

              {/* Hai form đọc ?next= từ URL (useSearchParams) nên cần Suspense để phần còn lại được prerender. */}
              <TabsContent value="phone" className="flex flex-col gap-4">
                <p className="text-sm text-muted-foreground">Tài xế đăng nhập bằng số điện thoại. Mã xác nhận được gửi qua SMS.</p>
                <Suspense fallback={<Skeleton className="h-36" />}>
                  <PhoneLoginForm />
                </Suspense>
              </TabsContent>
              <TabsContent value="email" className="flex flex-col gap-4">
                <p className="text-sm text-muted-foreground">Bộ phận giao nhận và quản trị viên đăng nhập bằng email.</p>
                <Suspense fallback={<Skeleton className="h-56" />}>
                  <LoginForm />
                </Suspense>
              </TabsContent>
            </Tabs>
          </div>

          <p className="px-2 text-center text-sm text-muted-foreground">
            Chưa có tài khoản hoặc không đăng nhập được? Liên hệ quản trị viên
            {siteConfig.officePhone ? (
              <>
                {" "}
                hoặc{" "}
                {/* Chỉ để link bấm gọi, không hiện số văn phòng trên trang công khai. */}
                <a href={`tel:${siteConfig.officePhone}`} className="font-semibold whitespace-nowrap text-primary underline underline-offset-4">
                  gọi văn phòng
                </a>
                .
              </>
            ) : (
              "."
            )}
          </p>
        </div>
      </section>
    </main>
  );
}
