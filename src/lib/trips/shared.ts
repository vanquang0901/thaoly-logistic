/**
 * Hằng số, kiểu dữ liệu và hàm định dạng của chuyến điều xe — dùng được ở cả server lẫn client.
 */

/** 5 mốc tài xế cập nhật trong một chuyến. */
export const STEPS = [
  { step: 1, name: "Đã lấy container rỗng", short: "Lấy rỗng", task: "Lấy container rỗng: số container, ảnh", photoLabel: "Chụp ảnh cửa container" },
  { step: 2, name: "Đã đến kho khách hàng", short: "Đến kho", task: "Đến kho khách hàng: bấm xác nhận", photoLabel: null },
  { step: 3, name: "Đóng hàng xong", short: "Đóng hàng", task: "Đóng hàng xong: số seal, trọng lượng, ảnh seal", photoLabel: "Chụp ảnh seal" },
  { step: 4, name: "Đã rời kho", short: "Rời kho", task: "Rời kho: bấm xác nhận", photoLabel: null },
  { step: 5, name: "Đã hạ bãi tại cảng", short: "Hạ bãi", task: "Hạ bãi tại cảng: ảnh phiếu giao nhận container", photoLabel: "Chụp ảnh phiếu giao nhận" },
] as const;

export const TOTAL_STEPS = STEPS.length;

export function stepInfo(step: number) {
  return STEPS[Math.min(Math.max(step, 1), TOTAL_STEPS) - 1];
}

export const INCIDENT_REASONS = ["Kẹt xe", "Chờ đóng hàng lâu", "Xe hỏng", "Depot hoặc cảng ùn tắc", "Lý do khác"] as const;

/** Loại container và trọng lượng vỏ mặc định (kg) để tính VGM; chứng từ có thể sửa khi xác nhận. */
export const CONTAINER_TYPES = [
  { value: "20'DC", tareKg: 2200 },
  { value: "40'DC", tareKg: 3700 },
  { value: "40'HC", tareKg: 3900 },
  { value: "45'HC", tareKg: 4800 },
] as const;

export function defaultTareKg(containerType: string): number | null {
  return CONTAINER_TYPES.find((type) => type.value === containerType)?.tareKg ?? null;
}

/**
 * Giờ rời kho chậm nhất = giờ cắt máng − thời gian chạy từ kho ra cảng − thời gian dự phòng.
 * Thời gian chạy lấy theo các chuyến trước trên cùng tuyến; chưa có dữ liệu thì dùng mức mặc định.
 */
export const BUFFER_HOURS = 2;
export const DEFAULT_TRAVEL_HOURS = 2;
export const DEFAULT_ALERT_CUTOFF_HOURS = DEFAULT_TRAVEL_HOURS + BUFFER_HOURS;
export const DEFAULT_ALERT_STALE_HOURS = 2;

/** Loại ghi chú nội bộ. */
export const NOTE_KINDS = [
  { value: "info", label: "Thông tin" },
  { value: "urgent", label: "Cần xử lý gấp" },
  { value: "customer_informed", label: "Đã báo khách" },
] as const;
export type NoteKind = (typeof NOTE_KINDS)[number]["value"];

export function noteKindLabel(kind: string): string {
  return NOTE_KINDS.find((item) => item.value === kind)?.label ?? "Thông tin";
}

/** Số chuyến hiển thị trên mỗi trang của Tổng quan. */
export const TRIPS_PER_PAGE = 20;

export type TripStatusValue = "assigned" | "accepted" | "declined" | "completed" | "cancelled";

export type Person = { id: string; full_name: string; phone?: string | null };

export type Trip = {
  id: string;
  code: string;
  job_code: string;
  /** Thứ tự container trong lô (1, 2, ...): mỗi container của một Job là một chuyến riêng. */
  container_seq: number;
  customer: string;
  booking_no: string | null;
  hbl_no: string | null;
  shipping_line: string | null;
  container_type: string;
  port: string;
  cutoff_at: string;
  si_deadline_at: string | null;
  vgm_deadline_at: string | null;
  carrier: string;
  driver_id: string;
  truck_plate: string;
  trailer_plate: string | null;
  pickup_place: string;
  pickup_at: string;
  warehouse: string;
  driver_note: string | null;
  alert_cutoff_hours: number;
  alert_stale_hours: number;
  owner_id: string;
  status: TripStatusValue;
  current_step: number;
  last_event_at: string | null;
  completed_at: string | null;
  container_no: string | null;
  seal_no: string | null;
  cargo_weight_kg: number | null;
  tare_weight_kg: number | null;
  max_gross_kg: number | null;
  data_confirmed_at: string | null;
  data_confirmed_by: string | null;
  /** Văn phòng đã thu hồi link: tài xế không mở được cho tới khi được cấp link mới. */
  link_revoked_at: string | null;
  created_at: string;
};

/** Ảnh hiện trường; `takenAt` là giờ chụp do máy tài xế ghi. */
export type Photo = { url: string; publicId: string; takenAt?: string };

/** Một phiên bản dữ liệu hiện trường đã bị thay thế (lưu khi mở khóa dữ liệu đã xác nhận). */
export type TripDataRevision = {
  id: string;
  reason: string;
  container_no: string | null;
  seal_no: string | null;
  cargo_weight_kg: number | null;
  tare_weight_kg: number | null;
  max_gross_kg: number | null;
  confirmed_at: string | null;
  created_at: string;
  confirmer: { full_name: string } | null;
  unlocker: { full_name: string } | null;
};

export type TripEvent = {
  id: string;
  trip_id: string;
  kind: string;
  step: number | null;
  payload: {
    container_no?: string;
    seal_no?: string;
    cargo_weight_kg?: number;
    photos?: Photo[];
    reason?: string;
    note?: string;
    on_behalf?: boolean;
    /** Mốc bấm lúc mất sóng, máy tài xế gửi lên sau khi có sóng lại. */
    offline?: boolean;
  };
  lat: number | null;
  lng: number | null;
  actor_id: string | null;
  voided_at: string | null;
  created_at: string;
};

export type TripIncident = {
  id: string;
  trip_id: string;
  reason: string;
  step: number;
  lat: number | null;
  lng: number | null;
  reported_at: string;
  driver_cleared_at: string | null;
  resolved_at: string | null;
  resolution: string | null;
};

export type TripDocument = {
  id: string;
  kind: "booking" | "release_order";
  name: string;
  url: string;
  bytes: number | null;
  created_at: string;
};

export const DOCUMENT_LABELS: Record<TripDocument["kind"], string> = {
  booking: "Booking Confirmation",
  release_order: "Lệnh cấp container rỗng",
};

// --- Số container -----------------------------------------------------------

/** Chuẩn hoá về dạng "MSKU 7723190"; trả về `null` nếu không đủ 4 chữ cái + 7 chữ số. */
export function normalizeContainerNo(input: string): string | null {
  const compact = input.toUpperCase().replace(/[\s.\-]/g, "");
  return /^[A-Z]{4}\d{7}$/.test(compact) ? `${compact.slice(0, 4)} ${compact.slice(4)}` : null;
}

// --- Thời gian: luôn hiển thị theo giờ Việt Nam (UTC+7, không đổi giờ mùa) ------------------

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const pad = (value: number) => String(value).padStart(2, "0");

function vnDate(value: string | number | Date): Date {
  return new Date(new Date(value).getTime() + VN_OFFSET_MS);
}

/** "10:42" */
export function fmtTime(value: string | number | Date): string {
  const date = vnDate(value);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** "21/12" */
export function fmtDay(value: string | number | Date): string {
  const date = vnDate(value);
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}`;
}

/** "10:42 · 21/12" */
export function fmtDateTime(value: string | number | Date): string {
  return `${fmtTime(value)} · ${fmtDay(value)}`;
}

/** "17:00 · 21/12 (hôm nay)": thêm chữ "hôm nay" khi cùng ngày theo giờ Việt Nam. */
export function fmtDateTimeToday(value: string | number | Date, now: number): string {
  return fmtDay(value) === fmtDay(now) && Math.abs(new Date(value).getTime() - now) < 36 * 3600_000
    ? `${fmtDateTime(value)} (hôm nay)`
    : fmtDateTime(value);
}

/** Mốc 00:00 hôm nay theo giờ Việt Nam. */
export function startOfVnDay(now: number): Date {
  const date = vnDate(now);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - VN_OFFSET_MS);
}

/** Giá trị cho <input type="datetime-local"> theo giờ Việt Nam. */
export function toDatetimeLocal(value: string | number | Date): string {
  const date = vnDate(value);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${fmtTime(value)}`;
}

/** Đọc giá trị của <input type="datetime-local"> như giờ Việt Nam. */
export function parseDatetimeLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const date = new Date(`${value.slice(0, 16)}:00+07:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "6 giờ 15 phút", "47 phút", "2 ngày 3 giờ" */
export function fmtDuration(ms: number): string {
  const minutes = Math.max(Math.round(Math.abs(ms) / 60000), 0);
  if (minutes < 1) return "dưới 1 phút";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days > 0) return hours > 0 ? `${days} ngày ${hours} giờ` : `${days} ngày`;
  if (hours > 0) return rest > 0 ? `${hours} giờ ${rest} phút` : `${hours} giờ`;
  return `${rest} phút`;
}

/** "còn 6 giờ 15 phút" hoặc "quá 20 phút" so với một hạn chót. */
export function fmtRemaining(deadline: string, now: number): string {
  const diff = new Date(deadline).getTime() - now;
  return diff >= 0 ? `còn ${fmtDuration(diff)}` : `quá ${fmtDuration(diff)}`;
}

/** "18.450 kg" */
export function fmtKg(value: number | null | undefined): string {
  if (value == null) return "Chưa có";
  return `${Math.round(value).toLocaleString("vi-VN").replace(/,/g, ".")} kg`;
}

/** "NME26120045", hoặc "NME26120045 · container 2" với container thứ hai trở đi của lô. */
export function jobLabel(trip: Pick<Trip, "job_code" | "container_seq">): string {
  return trip.container_seq > 1 ? `${trip.job_code} · container ${trip.container_seq}` : trip.job_code;
}

/** Link tải ảnh Cloudinary về máy (thay vì mở trong trình duyệt). */
export function downloadUrl(url: string): string {
  return url.replace("/upload/", "/upload/fl_attachment/");
}

/** "+84901XXXXXX" -> "0901 XXX XXX" */
export function fmtPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const local = phone.replace(/^\+?84/, "0");
  return local.length === 10 ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : local;
}

/** Tin nhắn gửi tài xế kèm link chuyến (văn phòng sao chép và gửi qua Zalo hoặc SMS). */
export function driverMessage(trip: Trip, driverName: string, link: string, companyName: string): string {
  return (
    `${companyName} gửi anh ${driverName} chuyến ${jobLabel(trip)}: lấy container rỗng tại ${trip.pickup_place} ` +
    `lúc ${fmtTime(trip.pickup_at)} ngày ${fmtDay(trip.pickup_at)}, đóng hàng tại ${trip.warehouse}, ` +
    `hạ ${trip.port} trước ${fmtTime(trip.cutoff_at)} ngày ${fmtDay(trip.cutoff_at)}. ` +
    `Anh bấm vào link để nhận chuyến và cập nhật từng mốc: ${link}`
  );
}
