import type { Metadata } from "next";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { BUFFER_HOURS, DEFAULT_ALERT_STALE_HOURS, DEFAULT_TRAVEL_HOURS } from "@/lib/trips/shared";

export const metadata: Metadata = { title: "Quy tắc vận hành" };

/** Quy tắc dữ liệu và cách xử lý ngoại lệ. Mỗi quy tắc mô tả đúng cách hệ thống đang hoạt động. */
const RULES: { title: string; body: string }[] = [
  {
    title: "Khóa dữ liệu và lưu phiên bản",
    body: "Tài xế chỉ sửa được mốc vừa cập nhật và chỉ khi văn phòng chưa xác nhận. Sau khi Bộ phận giao nhận xác nhận số container, số seal và trọng lượng, dữ liệu bị khóa. Muốn thay đổi, người có quyền bấm Mở khóa để sửa và ghi lý do; hệ thống giữ phiên bản cũ, phiên bản mới, người mở khóa và thời điểm mở khóa.",
  },
  {
    title: "Đổi tài xế hoặc đổi xe giữa chuyến",
    body: "Khi xe hỏng hoặc đổi ca, Bộ phận giao nhận bấm Đổi tài xế trên trang chi tiết lô hàng. Link cũ mất hiệu lực ngay, tài xế mới nhận link mới và đăng nhập bằng số điện thoại của mình. Các mốc đã cập nhật được giữ nguyên, mốc tiếp theo do tài xế mới thực hiện.",
  },
  {
    title: "Rớt tàu hoặc đổi booking",
    body: "Khi hãng tàu chuyển chuyến, Bộ phận giao nhận cập nhật booking và giờ cắt máng mới ở mục Hạn chót trên trang chi tiết lô hàng, kèm lý do. Hệ thống tính lại giờ rời kho chậm nhất theo giờ cắt máng mới. Các mốc đã có không bị xóa; lý do chuyển chuyến được ghi vào ghi chú nội bộ.",
  },
  {
    title: "Đổi container hoặc seal",
    body: "Nếu phải đổi container hỏng hoặc niêm phong lại, mốc tương ứng được cập nhật lại kèm ảnh mới. Nếu dữ liệu đã xác nhận thì phải mở khóa trước: dữ liệu cũ chuyển thành phiên bản đã thay thế, và Bộ phận giao nhận xác nhận lại trước khi lập SI và VGM.",
  },
  {
    title: "Lô có nhiều container",
    body: "Mỗi container là một chuyến riêng, có tài xế và link riêng, nhưng cùng thuộc một mã Job. Trang chi tiết lô hàng hiển thị tiến độ của từng container.",
  },
  {
    title: "Mất sóng hoặc hết pin",
    body: "Ở depot hoặc cảng mất sóng, tài xế vẫn bấm xác nhận được. Máy lưu tạm và tự gửi khi có sóng; giờ ghi nhận là giờ tài xế bấm. Nếu điện thoại hết pin, tài xế gọi văn phòng và Bộ phận giao nhận cập nhật thay, hệ thống ghi rõ người cập nhật.",
  },
  {
    title: "Cách tính giờ cảnh báo",
    body: `Giờ rời kho chậm nhất bằng giờ cắt máng trừ thời gian chạy dự kiến từ kho ra cảng và thời gian dự phòng (${BUFFER_HOURS} giờ). Thời gian chạy lấy theo tuyến từ dữ liệu các chuyến trước; tuyến chưa có chuyến nào thì tính ${DEFAULT_TRAVEL_HOURS} giờ. Ngoài ra, hệ thống cảnh báo khi tài xế không cập nhật quá ${DEFAULT_ALERT_STALE_HOURS} giờ hoặc khi tài xế báo sự cố.`,
  },
  {
    title: "Ảnh hiện trường",
    body: "Ảnh phải chụp trực tiếp bằng camera trong link chuyến; ảnh có sẵn trong máy bị từ chối. Mỗi ảnh gắn giờ chụp, vị trí được ghi lúc tài xế bấm xác nhận. Bộ phận giao nhận đối chiếu ảnh seal và ảnh cửa container trước khi xác nhận. Mọi nhân viên xem được ảnh trên hệ thống; tải ảnh về máy theo bảng phân quyền.",
  },
  {
    title: "Dữ liệu cá nhân và vị trí",
    body: "Hệ thống chỉ ghi vị trí tại thời điểm tài xế bấm xác nhận, không theo dõi liên tục. Link chuyến là chuỗi ngẫu nhiên, chỉ mở được sau khi tài xế đăng nhập bằng đúng số điện thoại được giao chuyến. Số điện thoại, vị trí và ảnh được lưu theo thời hạn lưu hồ sơ của Công ty.",
  },
  {
    title: "Đối chiếu với FMS",
    body: "Thông tin lô hàng (mã Job, booking, hãng tàu, cảng hạ, giờ cắt máng) được nhập theo Booking Confirmation, dùng đúng mã Job trên FMS để đối chiếu. Mỗi mã Job chỉ tạo được một chuyến cho mỗi container để tránh trùng. Dữ liệu đã xác nhận được nhân viên dùng khi lập chứng từ trên FMS, ECUS5 và hệ thống hãng tàu.",
  },
];

export default function RulesPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Quy tắc dữ liệu và xử lý ngoại lệ</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Áp dụng cho mọi chuyến xe trên hệ thống</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[40rem]" />}>
        <Rules />
      </Suspense>
    </div>
  );
}

async function Rules() {
  await requirePermission("trips.view");
  return (
    <ol className="grid gap-4 xl:grid-cols-2">
      {RULES.map((rule, index) => (
        <li key={rule.title} className="flex flex-col gap-2 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">
            {index + 1}. {rule.title}
          </h2>
          <p className="text-sm leading-relaxed text-[#344054]">{rule.body}</p>
        </li>
      ))}
    </ol>
  );
}
