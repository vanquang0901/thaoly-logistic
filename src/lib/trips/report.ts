import type { ReportTrip } from "./queries";

/**
 * Báo cáo nhà xe: tổng hợp từ thời gian của 5 mốc trên từng chuyến.
 *
 * Các tỷ lệ chỉ tính trên chuyến đã kết thúc (đã hạ bãi, hoặc đã qua giờ cắt máng), để chuyến đang chạy
 * không bị tính là trễ.
 */

const VN_OFFSET_MS = 7 * 3600_000;
const MINUTE = 60_000;

/** Số chuyến đã kết thúc tối thiểu để gợi ý phân nhóm nhà xe. */
export const MIN_TRIPS_FOR_GROUPING = 5;
/** Ngưỡng để gợi ý "Nhà xe chính" (%). */
export const MAIN_CARRIER_BEFORE_CUTOFF = 93;
export const MAIN_CARRIER_FULL_UPDATES = 90;

export type ReportPeriod = {
  /** "2026-12" hoặc "2026-Q4". */
  key: string;
  /** "Tháng 12/2026" hoặc "Quý IV/2026". */
  label: string;
  /** Khoảng [from, to) theo giờ Việt Nam, dạng ISO. */
  from: string;
  to: string;
};

const ROMAN = ["I", "II", "III", "IV"];

function monthPeriod(year: number, month: number): ReportPeriod {
  return {
    key: `${year}-${String(month).padStart(2, "0")}`,
    label: `Tháng ${month}/${year}`,
    from: new Date(Date.UTC(year, month - 1, 1) - VN_OFFSET_MS).toISOString(),
    to: new Date(Date.UTC(year, month, 1) - VN_OFFSET_MS).toISOString(),
  };
}

function quarterPeriod(year: number, quarter: number): ReportPeriod {
  return {
    key: `${year}-Q${quarter}`,
    label: `Quý ${ROMAN[quarter - 1]}/${year}`,
    from: new Date(Date.UTC(year, (quarter - 1) * 3, 1) - VN_OFFSET_MS).toISOString(),
    to: new Date(Date.UTC(year, quarter * 3, 1) - VN_OFFSET_MS).toISOString(),
  };
}

/** Các kỳ chọn được: 6 tháng gần nhất rồi 4 quý gần nhất, mới nhất trước. */
export function reportPeriods(now: number): ReportPeriod[] {
  const today = new Date(now + VN_OFFSET_MS);
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth() + 1;
  const quarter = Math.ceil(month / 3);

  const periods: ReportPeriod[] = [];
  for (let back = 0; back < 6; back += 1) {
    const index = year * 12 + (month - 1) - back;
    periods.push(monthPeriod(Math.floor(index / 12), (index % 12) + 1));
  }
  for (let back = 0; back < 4; back += 1) {
    const index = year * 4 + (quarter - 1) - back;
    periods.push(quarterPeriod(Math.floor(index / 4), (index % 4) + 1));
  }
  return periods;
}

/** Kỳ ứng với tham số trên URL; không hợp lệ thì lấy tháng hiện tại. */
export function pickPeriod(periods: ReportPeriod[], key: string | undefined): ReportPeriod {
  return periods.find((period) => period.key === key) ?? periods[0];
}

export type CarrierGroup = "main" | "backup" | "unknown";

export const CARRIER_GROUP_LABELS: Record<CarrierGroup, string> = {
  main: "Nhà xe chính",
  backup: "Nhà xe dự phòng",
  unknown: "Chưa đủ dữ liệu",
};

export type CarrierReport = {
  carrier: string;
  /** Tổng số chuyến trong kỳ (không tính chuyến đã hủy hoặc tài xế từ chối). */
  trips: number;
  /** Số chuyến đã kết thúc: mẫu số của các tỷ lệ. */
  ended: number;
  /** Tài xế tự cập nhật đủ cả 5 mốc. */
  full: number;
  /** Rời kho trước giờ rời kho chậm nhất. */
  leftOnTime: number;
  /** Hạ bãi trước giờ cắt máng. */
  beforeCutoff: number;
  incidents: number;
  /** Tỷ lệ (%), `null` khi chưa có chuyến nào kết thúc. */
  fullRate: number | null;
  leftOnTimeRate: number | null;
  beforeCutoffRate: number | null;
  /** Số phút trễ trung bình của các chuyến rời kho sau hạn, `null` khi không có chuyến nào trễ. */
  avgLateMinutes: number | null;
  group: CarrierGroup;
};

export type Report = {
  carriers: CarrierReport[];
  total: Omit<CarrierReport, "carrier" | "group">;
  /** Lý do sự cố được báo nhiều nhất trong kỳ. */
  topIncident: { reason: string; count: number } | null;
};

const rate = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

type Tally = { carrier: string; trips: number; ended: number; full: number; leftOnTime: number; beforeCutoff: number; incidents: number; late: number[] };

const emptyTally = (carrier: string): Tally => ({ carrier, trips: 0, ended: 0, full: 0, leftOnTime: 0, beforeCutoff: 0, incidents: 0, late: [] });

function finish(tally: Tally): Omit<CarrierReport, "group"> {
  const { late, ...counts } = tally;
  return {
    ...counts,
    fullRate: rate(tally.full, tally.ended),
    leftOnTimeRate: rate(tally.leftOnTime, tally.ended),
    beforeCutoffRate: rate(tally.beforeCutoff, tally.ended),
    avgLateMinutes: late.length ? Math.round(late.reduce((sum, value) => sum + value, 0) / late.length) : null,
  };
}

function groupOf(row: Omit<CarrierReport, "group">): CarrierGroup {
  if (row.ended < MIN_TRIPS_FOR_GROUPING || row.beforeCutoffRate === null || row.fullRate === null) return "unknown";
  return row.beforeCutoffRate >= MAIN_CARRIER_BEFORE_CUTOFF && row.fullRate >= MAIN_CARRIER_FULL_UPDATES ? "main" : "backup";
}

export function buildReport(trips: ReportTrip[], now: number): Report {
  const byCarrier = new Map<string, Tally>();
  const all = emptyTally("");
  const reasons = new Map<string, number>();

  for (const trip of trips) {
    if (trip.status === "cancelled" || trip.status === "declined") continue;
    const name = trip.carrier.trim() || "Chưa ghi nhà xe";
    const key = name.toLocaleLowerCase("vi");
    const tally = byCarrier.get(key) ?? emptyTally(name);
    byCarrier.set(key, tally);

    const cutoff = new Date(trip.cutoff_at).getTime();
    const ended = trip.status === "completed" || cutoff <= now;
    const milestones = trip.events.filter((event) => event.kind === "milestone" && event.step && !event.voided_at);
    const timeOf = (step: number) => {
      const event = milestones.find((item) => item.step === step);
      return event ? new Date(event.created_at).getTime() : null;
    };
    const byDriver = new Set(milestones.filter((event) => !event.payload?.on_behalf).map((event) => event.step));
    const leftAt = timeOf(4);
    const arrivedAt = timeOf(5);
    const leaveDeadline = cutoff - Number(trip.alert_cutoff_hours) * 3600_000;

    for (const target of [tally, all]) {
      target.trips += 1;
      target.incidents += trip.incidents.length;
      if (!ended) continue;
      target.ended += 1;
      if (byDriver.size === 5) target.full += 1;
      if (leftAt !== null && leftAt <= leaveDeadline) target.leftOnTime += 1;
      if (leftAt !== null && leftAt > leaveDeadline) target.late.push((leftAt - leaveDeadline) / MINUTE);
      if (arrivedAt !== null && arrivedAt <= cutoff) target.beforeCutoff += 1;
    }
    for (const incident of trip.incidents) reasons.set(incident.reason, (reasons.get(incident.reason) ?? 0) + 1);
  }

  const carriers = [...byCarrier.values()]
    .map(finish)
    .map((row) => ({ ...row, group: groupOf(row) }))
    .sort((a, b) => b.trips - a.trips || a.carrier.localeCompare(b.carrier, "vi"));

  const top = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0];
  const { carrier: _carrier, ...total } = finish(all);
  void _carrier;
  return { carriers, total, topIncident: top ? { reason: top[0], count: top[1] } : null };
}
