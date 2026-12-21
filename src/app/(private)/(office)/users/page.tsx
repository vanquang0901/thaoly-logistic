import type { Metadata } from "next";
import { Suspense } from "react";

import { StatusBadge } from "@/components/trips/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth/dal";
import { PERMISSIONS, PERMISSION_LABELS, ROLES, ROLE_LABELS, isRole, type Permission } from "@/lib/auth/roles";
import { listAccounts } from "@/lib/trips/queries";
import { fmtDay, fmtPhone } from "@/lib/trips/shared";

import { AccountToggle, CreateAccountForms } from "./account-forms";

export const metadata: Metadata = { title: "Tài khoản" };

export default function UsersPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tài khoản và phân quyền</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Bộ phận giao nhận đăng nhập bằng email và mật khẩu. Tài xế đăng nhập bằng số điện thoại và mã gửi qua SMS.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Users />
      </Suspense>
      <PermissionMatrix />
    </div>
  );
}

async function Users() {
  const me = await requirePermission("users.manage");
  const accounts = await listAccounts();

  return (
    <div className="grid gap-6 xl:grid-cols-[24rem_minmax(0,1fr)]">
      <CreateAccountForms />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Danh sách tài khoản ({accounts.length})</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Họ tên</TableHead>
                <TableHead>Vai trò</TableHead>
                <TableHead>Đăng nhập bằng</TableHead>
                <TableHead>Ngày tạo</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>
                  <span className="sr-only">Thao tác</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((account) => (
                <TableRow key={account.id}>
                  <TableCell className="font-medium">
                    {account.full_name}
                    {account.carrier && <span className="block text-xs font-normal text-muted-foreground">{account.carrier}</span>}
                  </TableCell>
                  <TableCell>{isRole(account.role) ? ROLE_LABELS[account.role] : account.role}</TableCell>
                  <TableCell>{account.email ?? fmtPhone(account.phone)}</TableCell>
                  <TableCell>{fmtDay(account.created_at)}</TableCell>
                  <TableCell>
                    <StatusBadge tone={account.is_active ? "ok" : "idle"}>{account.is_active ? "Đang hoạt động" : "Đã khoá"}</StatusBadge>
                  </TableCell>
                  <TableCell className="text-right">
                    {account.id !== me.id && <AccountToggle userId={account.id} name={account.full_name} active={account.is_active} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

/** Bảng "ai được làm gì", sinh trực tiếp từ PERMISSIONS nên luôn khớp với quyền thật của hệ thống. */
function PermissionMatrix() {
  const permissions = Object.keys(PERMISSIONS) as Permission[];
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Ai được làm gì</h2>
        </CardTitle>
        <CardDescription>
          Tài xế là người ngoài Công ty: chỉ thấy và cập nhật chuyến được giao cho mình, sửa được mốc vừa cập nhật khi văn phòng chưa xác nhận. Mọi nhân viên
          đều xem được ảnh hiện trường; tải ảnh về máy theo bảng dưới.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Quyền</TableHead>
              {ROLES.map((role) => (
                <TableHead key={role}>{ROLE_LABELS[role]}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {permissions.map((permission) => (
              <TableRow key={permission}>
                <TableCell className="font-medium">{PERMISSION_LABELS[permission]}</TableCell>
                {ROLES.map((role) => {
                  const allowed = (PERMISSIONS[permission] as readonly string[]).includes(role);
                  return (
                    <TableCell key={role} className={allowed ? "font-medium text-success" : "text-muted-foreground"}>
                      {allowed ? "✓ Có" : "– Không"}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
