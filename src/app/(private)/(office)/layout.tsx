import Link from "next/link";
import { Suspense } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Avatar, Brand, onNavyButton } from "@/components/layout/brand";
import { NavLinks, type NavItem } from "@/components/layout/nav-links";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/config/routes";
import { homePathFor, requireUser } from "@/lib/auth/dal";
import { ROLE_LABELS, can } from "@/lib/auth/roles";

const sidebarInner = "flex flex-wrap items-center gap-x-4 gap-y-3 p-4 lg:h-full lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-y-5 lg:px-4 lg:py-6";

/** Giao diện văn phòng: menu navy bên trái (màn hình hẹp thì nằm trên cùng), nội dung bên phải. */
export default function OfficeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <aside className="bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0">
        {/* Phần đọc phiên đăng nhập được stream riêng để khung trang hiển thị ngay. */}
        <Suspense fallback={<SidebarShell />}>
          <Sidebar />
        </Suspense>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 lg:px-8 lg:py-7">
        <div className="mx-auto w-full max-w-7xl">{children}</div>
      </main>
    </div>
  );
}

function SidebarShell() {
  return (
    <div className={sidebarInner}>
      <Brand />
      <Skeleton className="h-10 w-full bg-sidebar-accent" />
    </div>
  );
}

async function Sidebar() {
  const user = await requireUser();
  // Menu theo vai trò. Ẩn menu chỉ để gọn giao diện; quyền thật được kiểm tra ở từng trang và từng action.
  const items: NavItem[] = [];
  if (can(user.role, "trips.view")) items.push({ href: ROUTES.dashboard, label: "Tổng quan", icon: "dashboard" });
  if (can(user.role, "trips.create")) items.push({ href: ROUTES.tripNew, label: "Tạo chuyến", icon: "tripNew" });
  if (can(user.role, "reports.view")) items.push({ href: ROUTES.reports, label: "Báo cáo nhà xe", icon: "reports" });
  if (can(user.role, "trips.view")) items.push({ href: ROUTES.rules, label: "Quy tắc vận hành", icon: "rules" });
  if (can(user.role, "users.manage")) items.push({ href: ROUTES.users, label: "Tài khoản", icon: "users" });

  return (
    <div className={sidebarInner}>
      <Link href={homePathFor(user.role)} className="order-1 rounded-lg focus-visible:ring-3 focus-visible:ring-sidebar-ring/60 focus-visible:outline-none lg:px-2">
        <Brand />
      </Link>
      <NavLinks items={items} className="order-3 flex w-full gap-1.5 overflow-x-auto lg:order-2 lg:flex-col lg:overflow-visible" />
      <div className="order-2 ml-auto flex items-center gap-2.5 lg:order-3 lg:mt-auto lg:ml-0 lg:flex-col lg:items-stretch lg:gap-3 lg:rounded-[10px] lg:bg-sidebar-accent lg:p-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={user.displayName} />
          <div className="hidden min-w-0 flex-col leading-tight sm:flex">
            <span className="truncate text-[13px] font-semibold text-white">{user.displayName}</span>
            <span className="truncate text-xs text-[#9db4d3]">{user.role ? ROLE_LABELS[user.role] : "Chưa được cấp quyền"}</span>
          </div>
        </div>
        <LogoutButton className={`${onNavyButton} lg:w-full`} />
      </div>
    </div>
  );
}
