"use client";

import { BarChart3, ClipboardList, LayoutDashboard, PlusCircle, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ROUTES } from "@/config/routes";
import { cn } from "@/lib/utils";

const ICONS = { dashboard: LayoutDashboard, tripNew: PlusCircle, reports: BarChart3, rules: ShieldCheck, users: Users, driver: ClipboardList };

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS };

/** Mục menu nào đang mở, tính theo đường dẫn hiện tại. */
function isActive(href: string, pathname: string): boolean {
  // Chi tiết lô hàng (/trips/<id>) mở từ Tổng quan nên thuộc mục Tổng quan; /trips/new là mục Tạo chuyến.
  if (href === ROUTES.dashboard) {
    return pathname === href || (pathname.startsWith(`${ROUTES.trips}/`) && pathname !== ROUTES.tripNew);
  }
  // Link chuyến của tài xế (/c/<mã>) thuộc mục Chuyến của tôi.
  if (href === ROUTES.driver) {
    return pathname === href || pathname.startsWith(`${ROUTES.tripLink}/`);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Menu trên nền navy, tô nổi mục ứng với trang đang mở.
 * Phải nằm trong <Suspense>: usePathname chưa có giá trị khi prerender các trang có tham số động.
 */
export function NavLinks({ items, className }: { items: NavItem[]; className?: string }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Điều hướng chính" className={className}>
      {items.map((item) => {
        const active = isActive(item.href, pathname);
        const Icon = ICONS[item.icon];
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:ring-3 focus-visible:ring-sidebar-ring/60 focus-visible:outline-none",
              active ? "bg-sidebar-primary font-semibold text-white" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-white",
            )}
          >
            <Icon className="size-[18px] shrink-0" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
