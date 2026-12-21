import { BUFFER_HOURS, fmtDuration, fmtTime, stepInfo, type Trip, type TripIncident } from "./shared";

export type StatusTone = "bad" | "warn" | "info" | "idle" | "ok";
/** Nhóm lọc trên Tổng quan: cần xử lý / đang vận chuyển / đã hạ bãi. */
export type StatusGroup = "warn" | "run" | "done";

export type TripStatus = {
  group: StatusGroup;
  tone: StatusTone;
  /** Vd. "Sự cố: kẹt xe", "Trễ mốc: chưa rời kho", "Đóng hàng xong". */
  label: string;
  /** Dòng giải thích ngắn, vd. "Mốc 3/5 · chờ xác nhận seal, trọng lượng". */
  note: string;
  /** Loại cảnh báo cần Bộ phận giao nhận xử lý (nếu có). */
  alert: "incident" | "late" | "stale" | "declined" | "not_accepted" | null;
};

/** Dữ liệu mốc 3 đã có nhưng văn phòng chưa xác nhận (lọc "Chờ chứng từ xác nhận" trên Tổng quan). */
export function awaitsDataConfirmation(trip: Pick<Trip, "status" | "current_step" | "data_confirmed_at">): boolean {
  return trip.current_step >= 3 && !trip.data_confirmed_at && trip.status !== "cancelled" && trip.status !== "declined";
}

/** Số giờ chạy dự kiến từ kho ra cảng đang dùng cho chuyến (phần còn lại của mức cảnh báo là giờ dự phòng). */
export function travelHoursOf(trip: Pick<Trip, "alert_cutoff_hours">): number {
  return Math.max(Number(trip.alert_cutoff_hours) - BUFFER_HOURS, 0);
}

const HOUR = 60 * 60 * 1000;

/** Thời điểm muộn nhất phải có mốc "Đã rời kho" trước khi hệ thống cảnh báo trễ mốc. */
export function leaveWarehouseDeadline(trip: Pick<Trip, "cutoff_at" | "alert_cutoff_hours">): number {
  return new Date(trip.cutoff_at).getTime() - Number(trip.alert_cutoff_hours) * HOUR;
}

const STEP_LABELS = [
  "Tài xế đã nhận chuyến",
  "Đã lấy container rỗng",
  "Đã đến kho khách hàng",
  "Đóng hàng xong",
  "Đã rời kho, đang đến cảng",
  "Đã hạ bãi",
];

/**
 * Trạng thái hiển thị của một chuyến tại thời điểm `now`.
 * Cảnh báo được tính khi đọc (không cần tác vụ nền): sự cố chưa xử lý, trễ mốc so với giờ cắt máng,
 * tài xế lâu không cập nhật, tài xế từ chối hoặc chưa nhận chuyến.
 */
export function computeTripStatus(trip: Trip, openIncident: TripIncident | null, now: number): TripStatus {
  const step = trip.current_step;
  const stepNote = `Mốc ${step}/5`;

  if (trip.status === "cancelled") {
    return { group: "done", tone: "idle", label: "Đã hủy chuyến", note: stepNote, alert: null };
  }
  if (trip.status === "completed") {
    return { group: "done", tone: "ok", label: "Đã hạ bãi", note: "Mốc 5/5", alert: null };
  }
  if (trip.status === "declined") {
    return { group: "warn", tone: "bad", label: "Tài xế từ chối chuyến", note: "Cần đổi tài xế hoặc hủy chuyến", alert: "declined" };
  }
  if (openIncident) {
    return {
      group: "warn",
      tone: "bad",
      label: `Sự cố: ${openIncident.reason.toLowerCase()}`,
      note: `${stepNote} · tài xế báo lúc ${fmtTime(openIncident.reported_at)}`,
      alert: "incident",
    };
  }

  const cutoff = new Date(trip.cutoff_at).getTime();
  if (step < 4 && now >= leaveWarehouseDeadline(trip)) {
    const label = now >= cutoff ? "Trễ mốc: đã quá giờ cắt máng" : "Trễ mốc: chưa rời kho";
    return { group: "warn", tone: "warn", label, note: `${stepNote} · ${STEP_LABELS[step].toLowerCase()}`, alert: "late" };
  }
  if (step === 4 && now >= cutoff) {
    return { group: "warn", tone: "bad", label: "Trễ mốc: chưa hạ bãi", note: "Mốc 4/5 · đã quá giờ cắt máng", alert: "late" };
  }

  // Chưa có mốc nào: chờ tài xế nhận chuyến. (Sau khi đổi tài xế giữa chuyến, các mốc cũ vẫn giữ nguyên
  // nên chuyến đi tiếp các kiểm tra bên dưới.)
  if (trip.status === "assigned" && step === 0) {
    if (now >= new Date(trip.pickup_at).getTime()) {
      return { group: "warn", tone: "warn", label: "Tài xế chưa nhận chuyến", note: "Đã quá giờ lấy rỗng dự kiến", alert: "not_accepted" };
    }
    return { group: "run", tone: "idle", label: "Chờ tài xế nhận chuyến", note: `Mốc 0/5 · lấy rỗng lúc ${fmtTime(trip.pickup_at)}`, alert: null };
  }

  const lastUpdate = trip.last_event_at ? new Date(trip.last_event_at).getTime() : null;
  if (step >= 1 && lastUpdate !== null && now - lastUpdate >= Number(trip.alert_stale_hours) * HOUR) {
    return {
      group: "warn",
      tone: "warn",
      label: trip.status === "assigned" ? "Tài xế mới chưa nhận chuyến" : "Trễ mốc: tài xế chưa cập nhật",
      note: `${stepNote} · mốc gần nhất cách đây ${fmtDuration(now - lastUpdate)}`,
      alert: "stale",
    };
  }

  if (trip.status === "assigned") {
    return { group: "run", tone: "idle", label: "Chờ tài xế mới nhận chuyến", note: `${stepNote} · đã đổi tài xế`, alert: null };
  }

  let note = stepNote;
  let label = STEP_LABELS[step];
  if (step === 0) note = `Mốc 0/5 · lấy rỗng lúc ${fmtTime(trip.pickup_at)}`;
  if (awaitsDataConfirmation(trip)) {
    note = `${stepNote} · chờ chứng từ xác nhận seal, trọng lượng`;
    if (step === 3) label = "Đóng hàng xong · chờ chứng từ";
  }

  return { group: "run", tone: step === 0 ? "idle" : "info", label, note, alert: null };
}

/** Tên mốc tiếp theo tài xế cần cập nhật, hoặc `null` nếu chuyến đã xong. */
export function nextStepName(trip: Pick<Trip, "current_step">): string | null {
  return trip.current_step >= 5 ? null : stepInfo(trip.current_step + 1).name;
}
