import "server-only";

import { createClient } from "@/lib/supabase/server";

import {
  startOfVnDay,
  type Person,
  type Trip,
  type TripDataRevision,
  type TripDocument,
  type TripEvent,
  type TripIncident,
} from "./shared";

/**
 * Truy vấn đọc của NM Tracking. Tất cả chạy bằng phiên của người dùng nên Row Level Security quyết định
 * ai thấy gì: nhân viên văn phòng thấy mọi chuyến, tài xế chỉ thấy chuyến của mình.
 * Nơi gọi vẫn phải kiểm tra vai trò trước (requirePermission / requireDriver).
 */

export type TripWithPeople = Trip & {
  driver: Person | null;
  owner: Person | null;
  incidents: TripIncident[];
};

export type TripEventWithActor = TripEvent & { actor: { full_name: string; role: string } | null };
export type TripNote = {
  id: string;
  kind: string;
  body: string;
  created_at: string;
  author: { full_name: string; role: string } | null;
};
/** Chuyến khác của cùng mã Job (lô có nhiều container). */
export type SiblingTrip = Pick<Trip, "id" | "job_code" | "container_seq" | "container_no" | "status" | "current_step"> & {
  driver: { full_name: string } | null;
};
export type FeedEvent = TripEvent & {
  trip: { id: string; job_code: string; port: string } | null;
  actor: { full_name: string } | null;
};

const TRIP_SELECT =
  "*, driver:profiles!trips_driver_id_fkey(id, full_name, phone), owner:profiles!trips_owner_id_fkey(id, full_name), incidents:trip_incidents(*)";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sự cố đang mở: văn phòng chưa ghi nhận xử lý và tài xế chưa báo đã hết. */
export function openIncidentOf(trip: { incidents: TripIncident[] }): TripIncident | null {
  return (
    trip.incidents
      .filter((incident) => !incident.resolved_at && !incident.driver_cleared_at)
      .sort((a, b) => b.reported_at.localeCompare(a.reported_at))[0] ?? null
  );
}

/** Chuyến hiển thị trên Tổng quan: đang chạy, hoặc có giờ cắt máng / hạ bãi từ hôm nay trở đi. */
export async function listDashboardTrips(now: number): Promise<TripWithPeople[]> {
  const supabase = await createClient();
  const today = startOfVnDay(now).toISOString();
  const { data, error } = await supabase
    .from("trips")
    .select(TRIP_SELECT)
    .neq("status", "cancelled")
    .or(`status.in.(assigned,accepted,declined),completed_at.gte.${today},cutoff_at.gte.${today}`)
    .order("cutoff_at", { ascending: true })
    .limit(300);
  if (error) throw new Error(`Không tải được danh sách chuyến: ${error.message}`);
  return (data ?? []) as TripWithPeople[];
}

/** Hoạt động mới nhất của mọi chuyến, cho mục "Thông báo gần đây". */
export async function listRecentEvents(limit = 8): Promise<FeedEvent[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trip_events")
    .select("*, trip:trips(id, job_code, port), actor:profiles(full_name)")
    .in("kind", ["accepted", "declined", "milestone", "incident", "incident_resolved", "data_confirmed", "discrepancy"])
    .is("voided_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Không tải được thông báo: ${error.message}`);
  return (data ?? []) as FeedEvent[];
}

export type TripDetail = {
  trip: TripWithPeople & { confirmer: Person | null };
  events: TripEventWithActor[];
  notes: TripNote[];
  documents: TripDocument[];
  /** Các phiên bản dữ liệu hiện trường đã bị thay thế, cũ nhất trước. */
  revisions: TripDataRevision[];
  /** Mọi container của cùng mã Job (gồm cả chuyến đang xem), theo thứ tự container. */
  siblings: SiblingTrip[];
};

async function loadTripParts(tripId: string) {
  const supabase = await createClient();
  const [events, notes, documents] = await Promise.all([
    supabase
      .from("trip_events")
      .select("*, actor:profiles(full_name, role)")
      .eq("trip_id", tripId)
      .order("created_at", { ascending: true }),
    supabase
      .from("trip_notes")
      .select("id, kind, body, created_at, author:profiles(full_name, role)")
      .eq("trip_id", tripId)
      .order("created_at", { ascending: true }),
    supabase
      .from("trip_documents")
      .select("id, kind, name, url, bytes, created_at")
      .eq("trip_id", tripId)
      .order("created_at", { ascending: true }),
  ]);
  return {
    events: (events.data ?? []) as TripEventWithActor[],
    notes: (notes.data ?? []) as unknown as TripNote[],
    documents: (documents.data ?? []) as TripDocument[],
  };
}

/** Chi tiết một lô hàng cho màn hình văn phòng. `null` nếu không tồn tại hoặc không được xem. */
export async function getTripDetail(id: string): Promise<TripDetail | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("trips")
    .select(`${TRIP_SELECT}, confirmer:profiles!trips_data_confirmed_by_fkey(id, full_name)`)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const [parts, revisions, siblings] = await Promise.all([
    loadTripParts(id),
    supabase
      .from("trip_data_revisions")
      .select(
        "id, reason, container_no, seal_no, cargo_weight_kg, tare_weight_kg, max_gross_kg, confirmed_at, created_at, confirmer:profiles!trip_data_revisions_confirmed_by_fkey(full_name), unlocker:profiles!trip_data_revisions_unlocked_by_fkey(full_name)",
      )
      .eq("trip_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("trips")
      .select("id, job_code, container_seq, container_no, status, current_step, driver:profiles!trips_driver_id_fkey(full_name)")
      .eq("job_code", data.job_code)
      .order("container_seq", { ascending: true }),
  ]);
  return {
    trip: data as TripDetail["trip"],
    ...parts,
    revisions: (revisions.data ?? []) as unknown as TripDataRevision[],
    siblings: (siblings.data ?? []) as unknown as SiblingTrip[],
  };
}

/** Chuyến theo mã trong link gửi tài xế. RLS bảo đảm tài xế chỉ mở được chuyến của mình. */
export async function getTripByCode(code: string): Promise<Pick<TripDetail, "trip" | "events" | "documents"> | null> {
  if (!/^[A-Z0-9]{4,12}$/i.test(code)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("trips")
    .select(`${TRIP_SELECT}, confirmer:profiles!trips_data_confirmed_by_fkey(id, full_name)`)
    .eq("code", code.toUpperCase())
    .maybeSingle();
  if (!data) return null;
  const { events, documents } = await loadTripParts(data.id);
  return { trip: data as TripDetail["trip"], events, documents };
}

/** Các chuyến của tài xế đang đăng nhập (RLS tự lọc), mới nhất trước. */
export async function listMyTrips(): Promise<TripWithPeople[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trips")
    .select(TRIP_SELECT)
    .order("pickup_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(`Không tải được chuyến: ${error.message}`);
  return (data ?? []) as TripWithPeople[];
}

/** Dữ liệu một chuyến cho Báo cáo nhà xe. */
export type ReportTrip = Pick<Trip, "id" | "carrier" | "status" | "current_step" | "cutoff_at" | "completed_at" | "alert_cutoff_hours"> & {
  incidents: { reason: string }[];
  events: { kind: string; step: number | null; created_at: string; voided_at: string | null; payload: { on_behalf?: boolean } | null }[];
};

/** Các chuyến (không tính chuyến đã hủy) có giờ cắt máng trong khoảng [from, to). */
export async function listReportTrips(from: string, to: string): Promise<ReportTrip[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trips")
    .select(
      "id, carrier, status, current_step, cutoff_at, completed_at, alert_cutoff_hours, incidents:trip_incidents(reason), events:trip_events(kind, step, created_at, voided_at, payload)",
    )
    .neq("status", "cancelled")
    .gte("cutoff_at", from)
    .lt("cutoff_at", to)
    .order("cutoff_at", { ascending: true })
    .limit(2000);
  if (error) throw new Error(`Không tải được dữ liệu báo cáo: ${error.message}`);
  return (data ?? []) as unknown as ReportTrip[];
}

export type DriverOption = {
  id: string;
  full_name: string;
  phone: string | null;
  carrier: string | null;
  truck_plate: string | null;
  trailer_plate: string | null;
};

/** Tài xế đang hoạt động, để chọn khi tạo chuyến. */
export async function listActiveDrivers(): Promise<DriverOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, phone, carrier, truck_plate, trailer_plate")
    .eq("role", "driver")
    .eq("is_active", true)
    .order("full_name");
  if (error) throw new Error(`Không tải được danh sách tài xế: ${error.message}`);
  return (data ?? []) as DriverOption[];
}

export type Account = {
  id: string;
  role: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  carrier: string | null;
  is_active: boolean;
  created_at: string;
};

/** Mọi tài khoản, cho màn hình quản lý tài khoản của quản trị viên. */
export async function listAccounts(): Promise<Account[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role, full_name, email, phone, carrier, is_active, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Không tải được danh sách tài khoản: ${error.message}`);
  return (data ?? []) as Account[];
}
