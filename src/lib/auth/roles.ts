/**
 * Vai trò và quyền của NM Tracking — nguồn duy nhất cho mọi kiểm tra quyền ở server và ẩn/hiện ở giao diện.
 *
 * Vai trò lưu trong bảng `profiles.role`. Muốn thêm bộ phận mới (chứng từ, kế toán...):
 * thêm giá trị vào enum `user_role` trong database, vào ROLES bên dưới, rồi gán quyền trong PERMISSIONS.
 */
export const ROLES = ["admin", "forwarder", "driver"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Quản trị viên",
  forwarder: "Bộ phận giao nhận",
  driver: "Tài xế nhà xe",
};

/** Vai trò làm việc ở văn phòng (dùng màn hình quản lý trên máy tính). */
export const STAFF_ROLES: readonly Role[] = ["admin", "forwarder"];

export const PERMISSIONS = {
  /** Xem Tổng quan, tìm và xem chi tiết mọi lô hàng (gồm ảnh hiện trường). */
  "trips.view": ["admin", "forwarder"],
  /** Thêm ghi chú nội bộ. */
  "trips.note": ["admin", "forwarder"],
  /** Tạo chuyến, gửi lại hoặc thu hồi link, đổi tài xế, đổi booking, hủy chuyến. */
  "trips.create": ["admin", "forwarder"],
  /** Cập nhật mốc thay tài xế khi cần. */
  "trips.updateMilestone": ["admin", "forwarder"],
  /** Xác nhận số container, số seal, trọng lượng. */
  "trips.confirmData": ["admin", "forwarder"],
  /** Mở khóa dữ liệu đã xác nhận (phải ghi lý do, hệ thống lưu phiên bản cũ). */
  "trips.unlockData": ["admin", "forwarder"],
  /** Tải ảnh hiện trường về máy (mọi nhân viên đều xem được ảnh trên hệ thống). */
  "trips.downloadPhotos": ["admin", "forwarder"],
  /** Nhận cảnh báo và ghi nhận đã xử lý sự cố. */
  "trips.handleAlerts": ["admin", "forwarder"],
  /** Xem báo cáo nhà xe. */
  "reports.view": ["admin", "forwarder"],
  /** Tạo, khoá, mở khoá tài khoản. */
  "users.manage": ["admin"],
  /** Nhận chuyến và cập nhật mốc cho chuyến của chính mình. */
  "driver.ownTrips": ["driver"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export const PERMISSION_LABELS: Record<Permission, string> = {
  "trips.view": "Xem Tổng quan và chi tiết lô hàng",
  "trips.note": "Thêm ghi chú nội bộ",
  "trips.create": "Tạo chuyến, gửi lại hoặc thu hồi link, đổi tài xế",
  "trips.updateMilestone": "Cập nhật mốc thay tài xế",
  "trips.confirmData": "Xác nhận dữ liệu hiện trường",
  "trips.unlockData": "Mở khóa dữ liệu đã xác nhận",
  "trips.downloadPhotos": "Tải ảnh hiện trường về máy",
  "trips.handleAlerts": "Nhận và xử lý cảnh báo",
  "reports.view": "Xem báo cáo nhà xe",
  "users.manage": "Quản lý tài khoản",
  "driver.ownTrips": "Cập nhật mốc chuyến của mình",
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function isStaff(role: Role | null | undefined): boolean {
  return !!role && STAFF_ROLES.includes(role);
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
