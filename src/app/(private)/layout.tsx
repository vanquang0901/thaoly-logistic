import type { Metadata } from "next";

/**
 * Khu vực PRIVATE (sau đăng nhập), chia hai nhóm giao diện:
 *   (office)  văn phòng: thanh menu navy bên trái — Tổng quan, Tạo chuyến, Tài khoản.
 *   (plain)   tài xế và trang "chưa được cấp quyền": chỉ có thanh trên cùng.
 *
 * Layout không render lại khi chuyển trang phía client, nên KHÔNG coi đây là lớp bảo vệ:
 * mỗi page private tự kiểm tra quyền (requirePermission / requireDriver).
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
