import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { logout } from "@/lib/auth/actions";
import { requireUser } from "@/lib/auth/dal";

/**
 * Layout cho toàn bộ khu vực PRIVATE (sau đăng nhập).
 *
 * Lưu ý: layout không render lại khi chuyển trang phía client, nên KHÔNG coi đây là
 * lớp bảo vệ duy nhất. Mỗi page private phải tự gọi `requireUser()`; proxy chặn sớm ở mỗi request.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4">
          <Link href={ROUTES.dashboard} className="font-semibold tracking-tight">
            {siteConfig.name}
          </Link>
          {/* Phần đọc phiên đăng nhập được stream riêng để khung trang hiển thị ngay. */}
          <Suspense fallback={<Skeleton className="h-8 w-40" />}>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}

async function UserMenu() {
  const user = await requireUser();

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="max-w-48 truncate text-muted-foreground">{user.displayName}</span>
      <form action={logout}>
        <Button type="submit" variant="outline">
          Đăng xuất
        </Button>
      </form>
    </div>
  );
}
