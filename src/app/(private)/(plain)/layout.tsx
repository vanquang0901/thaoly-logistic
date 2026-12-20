import Link from "next/link";
import { Suspense } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Brand, onNavyButton } from "@/components/layout/brand";
import { NavLinks, type NavItem } from "@/components/layout/nav-links";
import { ROUTES } from "@/config/routes";
import { homePathFor, requireUser } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";

const barInner = "mx-auto flex min-h-14 w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2";

/** Giao diện tài xế (dùng trên điện thoại) và trang "chưa được cấp quyền": chỉ có thanh navy trên cùng. */
export default function PlainLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="bg-sidebar text-sidebar-foreground">
        <Suspense
          fallback={
            <div className={barInner}>
              <Brand />
            </div>
          }
        >
          <TopBar />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">{children}</main>
    </div>
  );
}

async function TopBar() {
  const user = await requireUser();
  const items: NavItem[] = can(user.role, "driver.ownTrips") ? [{ href: ROUTES.driver, label: "Chuyến của tôi", icon: "driver" }] : [];

  return (
    <div className={barInner}>
      <Link href={homePathFor(user.role)} className="order-1 rounded-lg focus-visible:ring-3 focus-visible:ring-sidebar-ring/60 focus-visible:outline-none">
        <Brand />
      </Link>
      <div className="order-2 ml-auto flex items-center gap-3 sm:order-3">
        <span className="hidden max-w-40 truncate text-[13px] font-semibold text-white sm:block">{user.displayName}</span>
        <LogoutButton className={onNavyButton} />
      </div>
      {items.length > 0 && <NavLinks items={items} className="order-3 flex w-full gap-1.5 sm:order-2 sm:ml-4 sm:w-auto" />}
    </div>
  );
}
