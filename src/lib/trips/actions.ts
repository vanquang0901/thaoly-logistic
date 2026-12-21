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
  BUFFER_HOURS,
  CONTAINER_TYPES,
  DEFAULT_ALERT_STALE_HOURS,
  DEFAULT_TRAVEL_HOURS,
  INCIDENT_REASONS,
  NOTE_KINDS,
  defaultTareKg,
  fmtDateTime,
  fmtKg,
  jobLabel,
  normalizeContainerNo,
  parseDatetimeLocal,
  stepInfo,
  type NoteKind,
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
const REVOKED: ActionResult = { error: "Văn phòng đã thu hồi link của chuyến này. Anh gọi văn phòng để được gửi link mới." };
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

type EventExtra = {
  step?: number;
  payload?: Record<string, unknown>;
  lat?: number | null;
  lng?: number | null;
  /** Giờ ghi nhận khác giờ máy chủ nhận được (mốc tài xế bấm lúc mất sóng). */
  at?: string;
};

async function logEvent(db: SupabaseClient, tripId: string, kind: string, actorId: string, extra: EventExtra = {}) {
  const { error } = await db.from("trip_events").insert({
    trip_id: tripId,
    kind,
    actor_id: actorId,
    step: extra.step ?? null,
    payload: extra.payload ?? {},
    lat: extra.lat ?? null,
    lng: extra.lng ?? null,
    ...(extra.at ? { created_at: extra.at } : {}),
  });
  if (error) console.error("[trips] Không ghi được nhật ký:", kind, error.message);
}

/** Ghi chú nội bộ do hệ thống tự thêm khi có thay đổi quan trọng, để mọi bộ phận cùng thấy. */
async function systemNote(db: SupabaseClient, tripId: string, authorId: string, body: string, kind: NoteKind = "info") {
  const { error } = await db.from("trip_notes").insert({ trip_id: tripId, author_id: authorId, body: body.slice(0, 2000), kind });
  if (error) console.error("[trips] Không lưu được ghi chú:", error.message);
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
  container_seq: z.coerce.number("Nhập số thứ tự.").int("Nhập số nguyên.").min(1, "Từ 1 trở lên.").max(99),
  booking_no: text(80),
  hbl_no: optionalText(80),
  shipping_line: text(80),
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

/** Một mã mới chưa dùng cho link chuyến, hoặc `null` nếu không tìm được sau vài lần thử. */
async function freshTripCode(db: SupabaseClient): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = newTripCode();
    const { data } = await db.from("trips").select("id").eq("code", code).maybeSingle();
    if (!data) return code;
  }
  return null;
}

/**
 * Thời gian chạy dự kiến từ kho ra cảng (giờ): trung bình khoảng cách giữa mốc "Rời kho" và "Hạ bãi"
 * của các chuyến đã hoàn tất trên cùng tuyến. Chưa có chuyến nào thì dùng mức mặc định.
 */
async function routeTravelHours(db: SupabaseClient, warehouse: string, port: string): Promise<number> {
  const { data } = await db
    .from("trips")
    .select("id, events:trip_events(kind, step, created_at, voided_at)")
    .eq("status", "completed")
    .ilike("warehouse", warehouse.replace(/[%_\\]/g, "\\$&"))
    .ilike("port", port.replace(/[%_\\]/g, "\\$&"))
    .order("completed_at", { ascending: false })
    .limit(20);

  const hours: number[] = [];
  for (const trip of data ?? []) {
    const events = (trip.events ?? []) as { kind: string; step: number | null; created_at: string; voided_at: string | null }[];
    const at = (step: number) => events.find((event) => event.kind === "milestone" && event.step === step && !event.voided_at)?.created_at;
    const left = at(4);
    const arrived = at(5);
    if (left && arrived) {
      const value = (new Date(arrived).getTime() - new Date(left).getTime()) / 3600_000;
      if (value > 0 && value <= 24) hours.push(value);
    }
  }
  if (hours.length === 0) return DEFAULT_TRAVEL_HOURS;
  const average = hours.reduce((sum, value) => sum + value, 0) / hours.length;
  // Làm tròn lên nửa giờ để mức cảnh báo không sát quá.
  return Math.min(Math.max(Math.ceil(average * 2) / 2, 0.5), 12);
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

  const alertCutoffHours = (await routeTravelHours(db, input.warehouse, input.port)) + BUFFER_HOURS;

  let tripId: string | null = null;
  for (let attempt = 0; attempt < 5 && !tripId; attempt += 1) {
    const { data, error } = await db
      .from("trips")
      .insert({
        ...input,
        code: newTripCode(),
        owner_id: user.id,
        alert_cutoff_hours: alertCutoffHours,
        alert_stale_hours: DEFAULT_ALERT_STALE_HOURS,
      })
      .select("id")
      .single();
    if (data) tripId = data.id as string;
    else if (error?.code === "23505" && error.message.includes("trips_job_container_key")) {
      // Mỗi mã Job chỉ có một chuyến cho mỗi container, để không tạo trùng.
      return {
        error: `Mã Job ${input.job_code} đã có chuyến cho container thứ ${input.container_seq}. Lô có nhiều container thì tăng số thứ tự container.`,
        fieldErrors: { job_code: ["Đã có chuyến cho container này."], container_seq: ["Chọn số thứ tự khác."] },
      };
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
  // Tài xế chỉ được động vào chuyến giao cho chính mình, và chỉ khi link chưa bị thu hồi.
  if (!trip || trip.driver_id !== user.id || trip.link_revoked_at) return null;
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
  photos: z
    .array(z.object({ url: cloudinaryUrl, publicId: z.string().min(1).max(300), takenAt: z.iso.datetime().optional() }))
    .max(6)
    .default([]),
  lat: coordinate(90),
  lng: coordinate(180),
  /** Giờ tài xế bấm xác nhận, khi mốc được lưu tạm lúc mất sóng rồi gửi sau. */
  occurredAt: z.iso.datetime().optional(),
});

/** Mốc gửi sau khi mất sóng chỉ được nhận nếu bấm trong khoảng thời gian này. */
const OFFLINE_WINDOW_MS = 24 * 3600_000;

/**
 * Giờ ghi nhận của mốc. Bình thường là giờ máy chủ nhận được; với mốc bấm lúc mất sóng thì dùng giờ tài xế bấm,
 * miễn là giờ đó không ở tương lai, không quá cũ và không trước mốc liền trước.
 */
function milestoneTime(occurredAt: string | undefined, trip: Trip): { at: string; offline: boolean } {
  const now = Date.now();
  if (!occurredAt) return { at: new Date(now).toISOString(), offline: false };
  const clicked = new Date(occurredAt).getTime();
  const earliest = Math.max(now - OFFLINE_WINDOW_MS, trip.last_event_at ? new Date(trip.last_event_at).getTime() + 1000 : 0);
  if (clicked > now + 60_000 || clicked < earliest) return { at: new Date(now).toISOString(), offline: false };
  return { at: new Date(Math.min(clicked, now)).toISOString(), offline: true };
}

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
  if (asDriver && trip.link_revoked_at) return REVOKED;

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

  const { at: now, offline } = milestoneTime(asDriver ? input.occurredAt : undefined, trip);
  if (offline) payload.offline = true;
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

  await logEvent(db, trip.id, "milestone", user.id, { step: input.step, payload, lat: input.lat, lng: input.lng, at: now });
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

  if (asDriver && trip.link_revoked_at) return REVOKED;

  const step = trip.current_step;
  if (step < 1 || trip.status === "cancelled") return STALE;
  // Tài xế chỉ sửa được khi chuyến còn đang chạy; sau khi hạ bãi phải nhờ văn phòng.
  if (asDriver && trip.status !== "accepted") return { error: "Chuyến đã hoàn tất. Anh gọi văn phòng nếu cần sửa." };
  if (trip.data_confirmed_at && (step === 1 || step === 3)) {
    return {
      error: asDriver
        ? "Văn phòng đã xác nhận và khóa dữ liệu của mốc này. Cần sửa, anh gọi văn phòng."
        : "Dữ liệu của mốc này đã được xác nhận và khóa. Cần mở khóa (ghi lý do) trước khi sửa.",
    };
  }

  if (asDriver) {
    // Tài xế chỉ sửa mốc do chính mình cập nhật: mốc của tài xế trước (sau khi đổi tài xế) hoặc mốc văn phòng
    // cập nhật thay thì phải nhờ văn phòng.
    const { data: recorded } = await db
      .from("trip_events")
      .select("actor_id")
      .eq("trip_id", trip.id)
      .eq("kind", "milestone")
      .eq("step", step)
      .is("voided_at", null)
      .maybeSingle();
    if (recorded?.actor_id !== user.id) return { error: "Mốc này do người khác cập nhật. Cần sửa, anh gọi văn phòng." };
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

const noteKind = z.enum(NOTE_KINDS.map((item) => item.value) as [NoteKind, ...NoteKind[]]);

export async function addNote(tripId: string, body: string, kind: string = "info"): Promise<ActionResult> {
  const user = await staff("trips.note");
  if (!user) return DENIED;
  const note = body.trim().slice(0, 2000);
  if (!note) return { error: "Nhập nội dung ghi chú." };
  const parsedKind = noteKind.safeParse(kind);
  if (!parsedKind.success) return { error: "Chọn loại ghi chú." };
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;

  const { error } = await db.from("trip_notes").insert({ trip_id: trip.id, author_id: user.id, body: note, kind: parsedKind.data });
  if (error) return { error: "Không lưu được ghi chú. Vui lòng thử lại." };
  refresh();
  return { ok: true };
}

export async function confirmFieldData(tripId: string, tareWeightKg: number | null, maxGrossKg: number | null = null): Promise<ActionResult> {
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
  if (!tare || tare <= 0 || tare > 10000) return { error: "Nhập trọng lượng vỏ (TARE, kg) in trên cửa container để tính VGM." };

  const maxGross = maxGrossKg ?? trip.max_gross_kg;
  if (maxGross != null && (!(maxGross > 0) || maxGross > 100000)) return { error: "MAX GROSS (kg) không hợp lệ." };
  const vgm = Number(trip.cargo_weight_kg) + tare;
  if (maxGross != null && vgm > maxGross) {
    return { error: `VGM ${fmtKg(vgm)} vượt MAX GROSS ${fmtKg(maxGross)} của container. Kiểm tra lại trọng lượng hàng với tài xế và kho.` };
  }

  const { data } = await db
    .from("trips")
    .update({ tare_weight_kg: tare, max_gross_kg: maxGross ?? null, data_confirmed_at: new Date().toISOString(), data_confirmed_by: user.id })
    .eq("id", trip.id)
    .is("data_confirmed_at", null)
    .select("id");
  if (!data?.length) return STALE;
  await logEvent(db, trip.id, "data_confirmed", user.id, {
    payload: {
      container_no: trip.container_no,
      seal_no: trip.seal_no,
      cargo_weight_kg: trip.cargo_weight_kg,
      tare_weight_kg: tare,
      max_gross_kg: maxGross ?? null,
    },
  });
  refresh();
  return { ok: true };
}

/**
 * "Mở khóa để sửa": bỏ xác nhận dữ liệu hiện trường. Bắt buộc ghi lý do; các giá trị đang được xác nhận
 * được lưu lại thành một phiên bản đã thay thế.
 */
export async function unlockFieldData(tripId: string, reason: string): Promise<ActionResult> {
  const user = await staff("trips.unlockData");
  if (!user) return DENIED;
  const why = reason.trim().slice(0, 1000);
  if (!why) return { error: "Ghi lý do mở khóa (ví dụ: đổi seal do niêm phong lại)." };
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (!trip.data_confirmed_at) return STALE;

  const { error } = await db.from("trip_data_revisions").insert({
    trip_id: trip.id,
    reason: why,
    container_no: trip.container_no,
    seal_no: trip.seal_no,
    cargo_weight_kg: trip.cargo_weight_kg,
    tare_weight_kg: trip.tare_weight_kg,
    max_gross_kg: trip.max_gross_kg,
    confirmed_at: trip.data_confirmed_at,
    confirmed_by: trip.data_confirmed_by,
    unlocked_by: user.id,
  });
  if (error) {
    console.error("[trips] Không lưu được phiên bản cũ:", error.message);
    return { error: "Không lưu được phiên bản cũ nên chưa mở khóa. Vui lòng thử lại." };
  }

  await db.from("trips").update({ data_confirmed_at: null, data_confirmed_by: null }).eq("id", trip.id);
  await logEvent(db, trip.id, "data_unconfirmed", user.id, { payload: { reason: why } });
  await systemNote(db, trip.id, user.id, `Mở khóa dữ liệu hiện trường để sửa. Lý do: ${why}`);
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

  await systemNote(db, trip.id, user.id, `Báo sai lệch dữ liệu hiện trường: ${note}`, "urgent");
  await logEvent(db, trip.id, "discrepancy", user.id, { payload: { note } });
  refresh();
  return { ok: true };
}

// --- Đổi tài xế, thu hồi và cấp lại link -----------------------------------------------

const changeDriverSchema = z.object({
  driverId: z.uuid(),
  carrier: z.string().trim().min(1).max(120),
  truckPlate: z.string().trim().min(1).max(20),
  trailerPlate: z.string().trim().max(20),
  reason: z.string().trim().max(500),
});

export type ChangeDriverInput = z.input<typeof changeDriverSchema>;

/**
 * Đổi tài xế hoặc đổi xe giữa chuyến. Link cũ mất hiệu lực ngay (chuyến nhận mã mới), các mốc đã cập nhật
 * được giữ nguyên, tài xế mới phải nhận chuyến rồi làm tiếp từ mốc kế tiếp.
 */
export async function changeDriver(tripId: string, raw: ChangeDriverInput): Promise<ActionResult> {
  const user = await staff("trips.create");
  if (!user) return DENIED;
  const parsed = changeDriverSchema.safeParse(raw);
  if (!parsed.success) return { error: "Chọn tài xế mới và nhập nhà xe, biển số đầu kéo." };
  const input = parsed.data;

  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (trip.status === "completed" || trip.status === "cancelled") return { error: "Chuyến đã kết thúc, không đổi tài xế được." };

  const { data: people } = await db.from("profiles").select("id, full_name, role, is_active").in("id", [input.driverId, trip.driver_id]);
  const next = people?.find((person) => person.id === input.driverId);
  const previous = people?.find((person) => person.id === trip.driver_id);
  if (!next || next.role !== "driver" || !next.is_active) return { error: "Tài xế không tồn tại hoặc đã bị khoá." };

  const sameDriver = input.driverId === trip.driver_id;
  const trailer = input.trailerPlate || null;
  if (sameDriver && input.truckPlate === trip.truck_plate && trailer === trip.trailer_plate && input.carrier === trip.carrier) {
    return { error: "Tài xế và xe chưa thay đổi. Chọn tài xế khác hoặc sửa biển số." };
  }

  const code = await freshTripCode(db);
  if (!code) return { error: "Không tạo được link mới. Vui lòng thử lại." };

  const now = new Date().toISOString();
  const { data } = await db
    .from("trips")
    .update({
      driver_id: input.driverId,
      carrier: input.carrier,
      truck_plate: input.truckPlate,
      trailer_plate: trailer,
      code,
      link_revoked_at: null,
      // Tài xế mới phải bấm nhận chuyến; cùng tài xế chỉ đổi xe thì giữ nguyên trạng thái.
      status: sameDriver && trip.status === "accepted" ? "accepted" : "assigned",
      last_event_at: now,
    })
    .eq("id", trip.id)
    .eq("code", trip.code)
    .in("status", ["assigned", "accepted", "declined"])
    .select("id");
  if (!data?.length) return STALE;

  const summary = sameDriver
    ? `Đổi xe: ${trip.truck_plate} → ${input.truckPlate} (tài xế ${next.full_name}).`
    : `Đổi tài xế: ${previous?.full_name ?? "tài xế cũ"} → ${next.full_name} (${input.carrier}, xe ${input.truckPlate}).`;
  await logEvent(db, trip.id, "driver_changed", user.id, {
    payload: { from: previous?.full_name ?? null, to: next.full_name, reason: input.reason || null },
  });
  await systemNote(
    db,
    trip.id,
    user.id,
    `${summary} Link cũ đã mất hiệu lực, các mốc đã cập nhật được giữ nguyên.${input.reason ? ` Lý do: ${input.reason}` : ""}`,
  );
  refresh();
  return { ok: true };
}

/** "Thu hồi link": tài xế không mở và không cập nhật được chuyến cho tới khi văn phòng cấp link mới. */
export async function revokeLink(tripId: string): Promise<ActionResult> {
  const user = await staff("trips.create");
  if (!user) return DENIED;
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (trip.status !== "assigned" && trip.status !== "accepted") return { error: "Chuyến đã kết thúc, link không còn hoạt động." };
  if (trip.link_revoked_at) return STALE;

  await db.from("trips").update({ link_revoked_at: new Date().toISOString() }).eq("id", trip.id);
  await logEvent(db, trip.id, "link_revoked", user.id);
  await systemNote(db, trip.id, user.id, "Đã thu hồi link của tài xế. Tài xế không cập nhật được cho tới khi được cấp link mới.");
  refresh();
  return { ok: true };
}

/** Cấp link mới sau khi thu hồi: chuyến nhận mã mới, link cũ không dùng lại được. */
export async function reissueLink(tripId: string): Promise<ActionResult> {
  const user = await staff("trips.create");
  if (!user) return DENIED;
  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (trip.status !== "assigned" && trip.status !== "accepted") return { error: "Chuyến đã kết thúc, không cấp link mới được." };
  if (!trip.link_revoked_at) return STALE;

  const code = await freshTripCode(db);
  if (!code) return { error: "Không tạo được link mới. Vui lòng thử lại." };
  await db.from("trips").update({ code, link_revoked_at: null }).eq("id", trip.id);
  await logEvent(db, trip.id, "link_reissued", user.id);
  await systemNote(db, trip.id, user.id, "Đã cấp link mới cho tài xế.");
  refresh();
  return { ok: true };
}

// --- Rớt tàu hoặc đổi booking ----------------------------------------------------------

const scheduleSchema = z.object({
  bookingNo: z.string().trim().min(1).max(80),
  shippingLine: z.string().trim().min(1).max(80),
  cutoffAt: z.string(),
  siDeadlineAt: z.string(),
  vgmDeadlineAt: z.string(),
  reason: z.string().trim().min(1).max(500),
});

export type ScheduleInput = z.input<typeof scheduleSchema>;

/**
 * Hãng tàu chuyển chuyến hoặc đổi booking: cập nhật booking và các hạn chót. Giờ rời kho chậm nhất được tính lại
 * theo giờ cắt máng mới; các mốc đã có không bị xoá.
 */
export async function updateSchedule(tripId: string, raw: ScheduleInput): Promise<ActionResult> {
  const user = await staff("trips.create");
  if (!user) return DENIED;
  const parsed = scheduleSchema.safeParse(raw);
  if (!parsed.success) return { error: "Nhập số booking, hãng tàu, giờ cắt máng và lý do thay đổi." };
  const input = parsed.data;
  const cutoff = parseDatetimeLocal(input.cutoffAt);
  if (!cutoff) return { error: "Chọn ngày và giờ cắt máng mới." };

  const db = createAdminDb();
  const trip = await loadTrip(db, tripId);
  if (!trip) return NOT_FOUND;
  if (trip.status === "completed" || trip.status === "cancelled") return { error: "Chuyến đã kết thúc, không đổi booking được." };
  if (cutoff.getTime() <= new Date(trip.pickup_at).getTime()) return { error: "Giờ cắt máng phải sau giờ lấy rỗng." };

  const next = {
    booking_no: input.bookingNo,
    shipping_line: input.shippingLine,
    cutoff_at: cutoff.toISOString(),
    si_deadline_at: parseDatetimeLocal(input.siDeadlineAt)?.toISOString() ?? null,
    vgm_deadline_at: parseDatetimeLocal(input.vgmDeadlineAt)?.toISOString() ?? null,
  };
  const { error } = await db.from("trips").update(next).eq("id", trip.id);
  if (error) return { error: "Không lưu được thay đổi. Vui lòng thử lại." };

  const changes = [
    next.booking_no !== trip.booking_no && `booking ${trip.booking_no ?? "–"} → ${next.booking_no}`,
    next.shipping_line !== trip.shipping_line && `hãng tàu ${trip.shipping_line ?? "–"} → ${next.shipping_line}`,
    new Date(next.cutoff_at).getTime() !== new Date(trip.cutoff_at).getTime() &&
      `giờ cắt máng ${fmtDateTime(trip.cutoff_at)} → ${fmtDateTime(next.cutoff_at)}`,
  ].filter(Boolean);
  await logEvent(db, trip.id, "schedule_changed", user.id, {
    payload: { reason: input.reason, from: { booking_no: trip.booking_no, cutoff_at: trip.cutoff_at }, to: { booking_no: next.booking_no, cutoff_at: next.cutoff_at } },
  });
  await systemNote(
    db,
    trip.id,
    user.id,
    `Đổi booking hoặc hạn chót của ${jobLabel(trip)}${changes.length ? `: ${changes.join(", ")}` : ""}. Lý do: ${input.reason}`,
  );
  refresh();
  return { ok: true };
}
