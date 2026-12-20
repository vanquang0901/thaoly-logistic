import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { homePathFor, requireUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Chưa được cấp quyền" };

export default function NoAccessPage() {
  return (
    <Suspense fallback={<Skeleton className="h-24 max-w-xl" />}>
      <NoAccess />
    </Suspense>
  );
}

async function NoAccess() {
  const user = await requireUser();
  // Tài khoản đã có vai trò thì không ở lại trang này.
  if (user.role) redirect(homePathFor(user.role));

  return (
    <Alert className="max-w-xl">
      <AlertTitle>Tài khoản chưa được cấp quyền</AlertTitle>
      <AlertDescription>
        Tài khoản {user.displayName} chưa được gán vai trò hoặc đã bị khoá. Liên hệ quản trị viên để được cấp quyền, rồi đăng nhập lại.
      </AlertDescription>
    </Alert>
  );
}
