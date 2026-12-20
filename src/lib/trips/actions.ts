"use server";

import { randomInt } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { tripPath } from "@/config/routes";
import { getCurrentUser, type AuthUser } from "@/lib/auth/dal";
import { can, type Permission } from "@/lib/auth/roles";
import { isCloudinaryConfigured } from "@/lib/cloudinary/server";
import { createAdminDb } from "@/lib/supabase/admin";

import {
  CONTAINER_TYPES,
  INCIDENT_REASONS,
  defaultTareKg,
  normalizeContainerNo,
  parseDatetimeLocal,
  stepInfo,
  type Trip,
} from "./shared";

/**
 * Mọi thao tác GHI của NM Tracking.
 *
 * Database không cho người dùng ghi trực tiếp (RLS chỉ có policy đọc), nên mỗi action ở đây:
 *   1. xác định người gọi và vai trò (getCurrentUser),
 *   2. kiểm tra quyền và trạng thái của chuyến,
 *   3. rồi mới ghi bằng client admin.
 */

export type ActionResult = { ok?: true; error?: string };

const DENIED: ActionResult = { error: "Bạn không có quyền thực hiện thao tác này." };
const NOT_FOUND: ActionResult = { error: "Không tìm thấy chuyến." };
const STALE: ActionResult = { error: "Chuyến vừa được cập nhật ở nơi khác. Tải lại trang để xem trạng thái mới nhất." };

const uuid = z.uuid();

async function staff(permission: Permission): Promise<AuthUser | null> {
  const user = await getCurrentUser();
  return user && can(user.role, permission) ? user : null;
}

async function loadTrip(db: SupabaseClient, tripId: unknown): Promise<Trip | null> {
  const id = uuid.safeParse(tripId);
  if (!id.success) return null;
  const { data } = await db.from("trips").select("*").eq("id", id.data).maybeSingle();
  return (data as Trip | null) ?? null;
}

type EventExtra = { step?: number; payload?: Record<string, unknown>; lat?: number | null; lng?: number | null };

async function logEvent(db: SupabaseClient, tripId: string, kind: string, actorId: string, extra: EventExtra = {}) {
  const { error } = await db.from("trip_events").insert({
    trip_id: tripId,
    kind,
    actor_id: actorId,
    step: extra.step ?? null,
    payload: extra.payload ?? {},
    lat: extra.lat ?? null,
    lng: extra.lng ?? null,
  });
  if (error) console.error("[trips] Không ghi được nhật ký:", kind, error.message);
}

// File chỉ được nhận nếu nằm trên Cloudinary (URL do trình duyệt gửi lên nên phải kiểm tra lại).
const cloudinaryUrl = z.url().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}, "File không hợp lệ.");

const coordinate = (limit: number) => z.number().min(-limit).max(limit).nullish();

// --- Tạo chuyến -------------------------------------------------------------

const text = (max = 200) => z.string().trim().min(1, "Bắt buộc nhập.").max(max);
const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);
const dateTime = z.string().transform((value, ctx) => {
  const date = parseDatetimeLocal(value);
  if (!date) {
    ctx.addIssue({ code: "custom", message: "Chọn ngày và giờ." });
    return z.NEVER;
  }
  return date.toISOString();
});
const optionalDateTime = z.string().transform((value) => parseDatetimeLocal(value)?.toISOString() ?? null);

const uploadedDocument = z.object({
  publicId: z.string().min(1).max(300),
  resourceType: z.enum(["image", "raw", "video"]),
  url: cloudinaryUrl,
  originalFilename: z.string().max(300),
  bytes: z.number().int().nonnegative(),
});

const tripSchema = z.object({
  job_code: text(40).transform((value) => value.toUpperCase()),
  customer: text(),
  booking_no: optionalText(80),
  hbl_no: optionalText(80),
  shipping_line: optionalText(80),
  container_type: z.enum(CONTAINER_TYPES.map((type) => type.value) as [string, ...string[]]),
  port: text(120),
  cutoff_at: dateTime,
  si_deadline_at: optionalDateTime,
  vgm_deadline_at: optionalDateTime,
  driver_id: z.uuid("Chọn tài xế."),
  carrier: text(120),
  truck_plate: text(20),
  trailer_plate: optionalText(20),
  pickup_place: text(),
  pickup_at: dateTime,
  warehouse: text(),
  driver_note: optionalText(500),
  alert_cutoff_hours: z.coerce.number("Nhập số giờ.").min(0).max(72),
  alert_stale_hours: z.coerce.number("Nhập số giờ.").min(0.5, "Tối thiểu 0,5 giờ.").max(72),
});

export type CreateTripState = {
  error?: string;
  fieldErrors?: Partial<Record<keyof z.infer<typeof tripSchema> | "booking", string[]>>;
};

/** Mã trong link gửi tài xế: 8 ký tự, bỏ các ký tự dễ nhầm (0/O, 1/I/L). */
function newTripCode(): string {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  return Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
}

function parseDocument(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = uploadedDocument.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function createTrip(_prev: CreateTripState, formData: FormData): Promise<CreateTripState> {
  const user = await staff("trips.create");
  if (!user) return DENIED;

  const parsed = tripSchema.safeParse(Object.fromEntries([...formData].filter(([, value]) => typeof value === "string")));
  if (!parsed.success) {
    return { error: "Vui lòng kiểm tra lại các ô được đánh dấu.", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }
  const input = parsed.data;
  if (new Date(input.pickup_at) >= new Date(input.cutoff_at)) {
    return { error: "Giờ lấy rỗng phải trước giờ cắt máng.", fieldErrors: { pickup_at: ["Phải trước giờ cắt máng."] } };
  }

  const booking = parseDocument(formData.get("booking_file"));
  const releaseOrder = parseDocument(formData.get("release_order_file"));
  if (isCloudinaryConfigured() && !booking) {
    return { error: "Cần đính kèm Booking Confirmation.", fieldErrors: { booking: ["Bắt buộc đính kèm."] } };
  }

  const db = createAdminDb();
  const { data: driver } = await db
    .from("profiles")
    .select("id")
    .eq("id", input.driver_id)
    .eq("role", "driver")
    .eq("is_active", true)
    .maybeSingle();
  if (!driver) return { error: "Tài xế không tồn tại hoặc đã bị khoá.", fieldErrors: { driver_id: ["Chọn tài xế khác."] } };

  let tripId: string | null = null;
  for (let attempt = 0; attempt < 5 && !tripId; attempt += 1) {
    const { data, error } = await db
      .from("trips")
      .insert({ ...input, code: newTripCode(), owner_id: user.id })
      .select("id")
      .single();
    if (data) tripId = data.id as string;
    else if (error?.code === "23505" && error.message.includes("job_code")) {
      return { error: `Mã Job ${input.job_code} đã có chuyến.`, fieldErrors: { job_code: ["Mã Job đã tồn tại."] } };
    } else if (error?.code !== "23505") {
      console.error("[trips] Tạo chuyến thất bại:", error?.message);
      return { error: "Không tạo được chuyến. Vui lòng thử lại." };
    }
  }
  if (!tripId) return { error: "Không tạo được mã chuyến. Vui lòng thử lại." };

  const documents = [
    booking && { kind: "booking", file: booking },
    releaseOrder && { kind: "release_order", file: releaseOrder },
  ].filter((item) => !!item);
  if (documents.length > 0) {
    await db.from("trip_documents").insert(
      documents.map(({ kind, file }) => ({
        trip_id: tripId,
        kind,
        name: file.originalFilename || kind,
        url: file.url,
        public_id: file.publicId,
        resource_type: file.resourceType,
        bytes: file.bytes,
        uploaded_by: user.id,
      })),
    );
  }
  await logEvent(db, tripId, "created", user.id);

  redirect(`${tripPath(tripId)}?created=1`);
}

export async function cancelTrip(tripId: string): Promise<ActionResult> {
  const user = await staff("trips.create");
  if (!user) return DENIED;
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (trip.status === "completed" || trip.status === "cancelled") return { error: "Chuyến đã kết thúc, không hủy được." };

  await db.from("trips").update({ status: "cancelled" }).eq("id", trip.id);
  await logEvent(db, trip.id, "cancelled", user.id);
  refresh();
  return { ok: true };
}

// --- Tài xế nhận / từ chối chuyến ------------------------------------------------

async function ownTrip(tripId: unknown): Promise<{ user: AuthUser; trip: Trip; db: SupabaseClient } | null> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "driver.ownTrips")) return null;
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  // Tài xế chỉ được động vào chuyến giao cho chính mình.
  if (!trip || trip.driver_id !== user.id) return null;
  return { user, trip, db };
}

export async function respondToTrip(tripId: string, accept: boolean): Promise<ActionResult> {
  const ctx = await ownTrip(tripId);
  if (!ctx) return DENIED;
  const { user, trip, db } = ctx;
  if (trip.status !== "assigned") return STALE;

  const now = new Date().toISOString();
  const { data } = await db
    .from("trips")
    .update({ status: accept ? "accepted" : "declined", last_event_at: now })
    .eq("id", trip.id)
    .eq("status", "assigned")
    .select("id");
  if (!data?.length) return STALE;

  await logEvent(db, trip.id, accept ? "accepted" : "declined", user.id);
  refresh();
  return { ok: true };
}

// --- Cập nhật mốc (tài xế, hoặc văn phòng thay tài xế) --------------------------------

const milestoneSchema = z.object({
  step: z.number().int().min(1).max(5),
  containerNo: z.string().max(40).optional(),
  sealNo: z.string().trim().max(40).optional(),
  cargoWeightKg: z.number().positive().max(100000).optional(),
  photos: z.array(z.object({ url: cloudinaryUrl, publicId: z.string().min(1).max(300) })).max(6).default([]),
  lat: coordinate(90),
  lng: coordinate(180),
});

export type MilestoneInput = z.input<typeof milestoneSchema>;

export async function submitMilestone(tripId: string, raw: MilestoneInput): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user?.role) return DENIED;
  const parsed = milestoneSchema.safeParse(raw);
  if (!parsed.success) return { error: "Dữ liệu gửi lên không hợp lệ." };
  const input = parsed.data;

  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;

  const asDriver = user.role === "driver" && trip.driver_id === user.id;
  const onBehalf = can(user.role, "trips.updateMilestone");
  if (!asDriver && !onBehalf) return DENIED;

  const allowedStatus = asDriver ? ["accepted"] : ["assigned", "accepted"];
  if (!allowedStatus.includes(trip.status)) {
    return { error: asDriver ? "Anh cần nhận chuyến trước khi cập nhật mốc." : "Chuyến đã kết thúc hoặc đã hủy." };
  }
  if (input.step !== trip.current_step + 1) return STALE;

  const update: Record<string, unknown> = {};
  const payload: Record<string, unknown> = { photos: input.photos, on_behalf: !asDriver };

  if (input.step === 1) {
    const containerNo = normalizeContainerNo(input.containerNo ?? "");
    if (!containerNo) {
      return { error: "Số container chưa đủ: cần 4 chữ cái và 7 chữ số. Anh xem lại số in trên cửa container." };
    }
    update.container_no = containerNo;
    payload.container_no = containerNo;
  }
  if (input.step === 3) {
    if (!input.sealNo || input.sealNo.length < 3) return { error: "Anh nhập số in trên seal." };
    if (!input.cargoWeightKg) return { error: "Anh nhập trọng lượng hàng (kg), ví dụ 18450." };
    update.seal_no = input.sealNo.toUpperCase();
    update.cargo_weight_kg = input.cargoWeightKg;
    payload.seal_no = update.seal_no;
    payload.cargo_weight_kg = input.cargoWeightKg;
  }
  // Tài xế phải chụp ảnh ở các mốc có ảnh; văn phòng nhập thay thì không bắt buộc.
  if (asDriver && stepInfo(input.step).photoLabel && input.photos.length === 0 && isCloudinaryConfigured()) {
    return { error: "Anh cần chụp ảnh trước khi xác nhận." };
  }

  const now = new Date().toISOString();
  const done = input.step === 5;
  const { data } = await db
    .from("trips")
    .update({
      ...update,
      current_step: input.step,
      last_event_at: now,
      status: done ? "completed" : "accepted",
      completed_at: done ? now : null,
    })
    .eq("id", trip.id)
    .eq("current_step", input.step - 1) // chặn bấm hai lần hoặc hai người cùng cập nhật
    .select("id");
  if (!data?.length) return STALE;

  await logEvent(db, trip.id, "milestone", user.id, { step: input.step, payload, lat: input.lat, lng: input.lng });
  refresh();
  return { ok: true };
}

/** "Sửa lại": bỏ mốc vừa ghi nhận để nhập lại. */
export async function undoMilestone(tripId: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user?.role) return DENIED;
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;

  const asDriver = user.role === "driver" && trip.driver_id === user.id;
  const onBehalf = can(user.role, "trips.updateMilestone");
  if (!asDriver && !onBehalf) return DENIED;

  const step = trip.current_step;
  if (step < 1 || trip.status === "cancelled") return STALE;
  // Tài xế chỉ sửa được khi chuyến còn đang chạy; sau khi hạ bãi phải nhờ văn phòng.
  if (asDriver && trip.status !== "accepted") return { error: "Chuyến đã hoàn tất. Anh gọi văn phòng nếu cần sửa." };
  if (trip.data_confirmed_at && (step === 1 || step === 3)) {
    return { error: "Dữ liệu của mốc này đã được văn phòng xác nhận. Cần hủy xác nhận trước khi sửa." };
  }

  const cleared: Record<string, unknown> = {};
  if (step === 1) cleared.container_no = null;
  if (step === 3) Object.assign(cleared, { seal_no: null, cargo_weight_kg: null });

  const now = new Date().toISOString();
  const { data } = await db
    .from("trips")
    .update({ ...cleared, current_step: step - 1, status: "accepted", completed_at: null, last_event_at: now })
    .eq("id", trip.id)
    .eq("current_step", step)
    .select("id");
  if (!data?.length) return STALE;

  await db
    .from("trip_events")
    .update({ voided_at: now })
    .eq("trip_id", trip.id)
    .eq("kind", "milestone")
    .eq("step", step)
    .is("voided_at", null);
  await logEvent(db, trip.id, "milestone_undone", user.id, { step, payload: { on_behalf: !asDriver } });
  refresh();
  return { ok: true };
}

// --- Sự cố ------------------------------------------------------------------

const incidentSchema = z.object({
  reason: z.enum(INCIDENT_REASONS),
  lat: coordinate(90),
  lng: coordinate(180),
});

export async function reportIncident(tripId: string, raw: z.input<typeof incidentSchema>): Promise<ActionResult> {
  const ctx = await ownTrip(tripId);
  if (!ctx) return DENIED;
  const { user, trip, db } = ctx;
  const parsed = incidentSchema.safeParse(raw);
  if (!parsed.success) return { error: "Anh chọn một loại sự cố." };
  if (trip.status !== "accepted") return { error: "Chỉ báo sự cố được khi chuyến đang chạy." };

  const { data: open } = await db
    .from("trip_incidents")
    .select("id")
    .eq("trip_id", trip.id)
    .is("resolved_at", null)
    .is("driver_cleared_at", null)
    .limit(1);
  if (open?.length) return { error: "Anh đã báo một sự cố, văn phòng đang xử lý." };

  const { error } = await db.from("trip_incidents").insert({
    trip_id: trip.id,
    reason: parsed.data.reason,
    step: Math.min(trip.current_step + 1, 5),
    lat: parsed.data.lat ?? null,
    lng: parsed.data.lng ?? null,
    reported_by: user.id,
  });
  if (error) return { error: "Không gửi được báo sự cố. Anh thử lại hoặc gọi văn phòng." };

  await logEvent(db, trip.id, "incident", user.id, { payload: { reason: parsed.data.reason }, lat: parsed.data.lat, lng: parsed.data.lng });
  refresh();
  return { ok: true };
}

/** Tài xế bấm "Sự cố đã hết, tiếp tục chuyến". */
export async function clearIncident(tripId: string): Promise<ActionResult> {
  const ctx = await ownTrip(tripId);
  if (!ctx) return DENIED;
  const { user, trip, db } = ctx;
  const { data } = await db
    .from("trip_incidents")
    .update({ driver_cleared_at: new Date().toISOString() })
    .eq("trip_id", trip.id)
    .is("resolved_at", null)
    .is("driver_cleared_at", null)
    .select("id");
  if (data?.length) await logEvent(db, trip.id, "incident_cleared", user.id);
  refresh();
  return { ok: true };
}

/** Văn phòng ghi nhận đã xử lý sự cố, kèm cách xử lý (lưu thành ghi chú nội bộ). */
export async function resolveIncident(incidentId: string, resolution: string): Promise<ActionResult> {
  const user = await staff("trips.handleAlerts");
  if (!user) return DENIED;
  const id = uuid.safeParse(incidentId);
  const note = resolution.trim().slice(0, 1000);
  if (!id.success) return NOT_FOUND;
  if (!note) return { error: "Ghi lại cách xử lý để các bộ phận khác nắm được." };

  const db = createAdminDb();
  const { data } = await db
    .from("trip_incidents")
    .update({ resolved_at: new Date().toISOString(), resolved_by: user.id, resolution: note })
    .eq("id", id.data)
    .is("resolved_at", null)
    .select("trip_id, reason");
  const incident = data?.[0];
  if (!incident) return STALE;

  await db.from("trip_notes").insert({
    trip_id: incident.trip_id,
    author_id: user.id,
    body: `Đã xử lý sự cố "${incident.reason}": ${note}`,
  });
  await logEvent(db, incident.trip_id, "incident_resolved", user.id, { payload: { reason: incident.reason, note } });
  refresh();
  return { ok: true };
}

// --- Ghi chú nội bộ và xác nhận dữ liệu hiện trường -----------------------------------

export async function addNote(tripId: string, body: string): Promise<ActionResult> {
  const user = await staff("trips.note");
  if (!user) return DENIED;
  const note = body.trim().slice(0, 2000);
  if (!note) return { error: "Nhập nội dung ghi chú." };
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;

  const { error } = await db.from("trip_notes").insert({ trip_id: trip.id, author_id: user.id, body: note });
  if (error) return { error: "Không lưu được ghi chú. Vui lòng thử lại." };
  refresh();
  return { ok: true };
}

export async function confirmFieldData(tripId: string, tareWeightKg: number | null): Promise<ActionResult> {
  const user = await staff("trips.confirmData");
  if (!user) return DENIED;
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (trip.data_confirmed_at) return STALE;
  if (!trip.container_no || !trip.seal_no || !trip.cargo_weight_kg) {
    return { error: "Chưa đủ số container, số seal và trọng lượng để xác nhận." };
  }
  const tare = tareWeightKg ?? trip.tare_weight_kg ?? defaultTareKg(trip.container_type);
  if (!tare || tare <= 0 || tare > 10000) return { error: "Nhập trọng lượng vỏ container (kg) để tính VGM." };

  await db
    .from("trips")
    .update({ tare_weight_kg: tare, data_confirmed_at: new Date().toISOString(), data_confirmed_by: user.id })
    .eq("id", trip.id);
  await logEvent(db, trip.id, "data_confirmed", user.id, {
    payload: { container_no: trip.container_no, seal_no: trip.seal_no, cargo_weight_kg: trip.cargo_weight_kg, tare_weight_kg: tare },
  });
  refresh();
  return { ok: true };
}

export async function unconfirmFieldData(tripId: string): Promise<ActionResult> {
  const user = await staff("trips.confirmData");
  if (!user) return DENIED;
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (!trip.data_confirmed_at) return STALE;

  await db.from("trips").update({ data_confirmed_at: null, data_confirmed_by: null }).eq("id", trip.id);
  await logEvent(db, trip.id, "data_unconfirmed", user.id);
  refresh();
  return { ok: true };
}

/** "Báo sai lệch": ghi lại điểm không khớp giữa số tài xế nhập và ảnh, để giao nhận sửa lại mốc. */
export async function reportDiscrepancy(tripId: string, detail: string): Promise<ActionResult> {
  const user = await staff("trips.confirmData");
  if (!user) return DENIED;
  const note = detail.trim().slice(0, 1000);
  if (!note) return { error: "Mô tả điểm sai lệch (ví dụ: số seal trên ảnh là 4821758)." };
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;

  await db.from("trip_notes").insert({ trip_id: trip.id, author_id: user.id, body: `Báo sai lệch dữ liệu hiện trường: ${note}` });
  await logEvent(db, trip.id, "discrepancy", user.id, { payload: { note } });
  refresh();
  return { ok: true };
}
