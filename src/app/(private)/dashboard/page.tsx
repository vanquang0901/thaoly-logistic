import type { Metadata } from "next";
import { Suspense } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FileUploader } from "@/components/upload/file-uploader";
import { requireUser } from "@/lib/auth/dal";

export const metadata: Metadata = {
  title: "Bảng điều khiển",
};

/**
 * Mẫu cho mọi page private:
 * - Phần tĩnh (tiêu đề, khung) render ngay.
 * - Phần cần phiên đăng nhập / dữ liệu nằm trong <Suspense> và tự gọi `requireUser()`.
 */
export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Bảng điều khiển</h1>

      <Suspense fallback={<Skeleton className="h-20" />}>
        <Account />
      </Suspense>

      {/* Ví dụ dùng FileUploader — thay bằng form thật (vd. ảnh hàng hoá, chứng từ vận đơn). */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tải hình ảnh lên</CardTitle>
            <CardDescription>Ảnh được lưu và tối ưu trên Cloudinary.</CardDescription>
          </CardHeader>
          <CardContent>
            <FileUploader kind="image" multiple />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tải tài liệu lên</CardTitle>
            <CardDescription>Chứng từ, bảng kê, hợp đồng.</CardDescription>
          </CardHeader>
          <CardContent>
            <FileUploader kind="document" multiple />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

async function Account() {
  // Mỗi page private tự kiểm tra đăng nhập — không dựa vào layout hay proxy.
  const user = await requireUser();

  return (
    <Card>
      <CardContent>
        <p className="text-muted-foreground">
          Đăng nhập với tài khoản <span className="font-medium text-foreground">{user.displayName}</span>.
        </p>
      </CardContent>
    </Card>
  );
}
