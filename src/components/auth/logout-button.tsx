"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ROUTES } from "@/config/routes";
import { logout, signOut } from "@/lib/auth/actions";

/**
 * Nút đăng xuất. Sau khi xoá phiên, tải lại hẳn trang đăng nhập thay vì chuyển trang phía client,
 * để không còn dữ liệu của người vừa đăng xuất trong bộ nhớ trình duyệt (quan trọng khi dùng chung máy).
 */
export function LogoutButton({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);

  return (
    <form
      action={logout}
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        try {
          await signOut();
        } finally {
          window.location.replace(ROUTES.login);
        }
      }}
    >
      <Button type="submit" variant="outline" size="sm" disabled={pending} className={className}>
        Đăng xuất
      </Button>
    </form>
  );
}
