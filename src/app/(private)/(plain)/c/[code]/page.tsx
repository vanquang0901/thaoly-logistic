import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES, tripPath } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { requireUser } from "@/lib/auth/dal";
import { isStaff } from "@/lib/auth/roles";
import { isCloudinaryConfigured } from "@/lib/cloudinary/server";
import { requestNow } from "@/lib/time";
import { getTripByCode, openIncidentOf } from "@/lib/trips/queries";
import { STEPS, fmtDateTime, fmtDateTimeToday, fmtTime, jobLabel } from "@/lib/trips/shared";

import { DriverTrip, type DriverTripData } from "./driver-trip";

export const metadata: Metadata = { title: "Cập nhật chuyến xe" };

/** Link chuyến hết hạn sau khi container đã hạ bãi được chừng này giờ. */
const LINK_EXPIRES_AFTER_HOURS = 12;

export default function TripLinkPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <div className="mx-auto w-full max-w-md">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <TripLink params={params} />
      </Suspense>
    </div>
  );
}

async function TripLink({ params }: { params: Promise<{ code: string }> }) {
  const user = await requireUser();
  const { code } = await params;
  const detail = await getTripByCode(code);

  // Nhân viên văn phòng mở link của tài xế thì xem màn hình chi tiết lô hàng.
  if (isStaff(user.role)) {
    if (!detail) notFound();
    redirect(tripPath(detail.trip.id));
  }
  if (user.role !== "driver") redirect(ROUTES.noAccess);

  // Không tồn tại, hoặc chuyến của tài xế khác (RLS không trả về): cùng một thông báo, không lộ thông tin.
  if (!detail) {
    return (
      <Notice title="Không mở được chuyến này">
        Link không đúng, hoặc chuyến được giao cho số điện thoại khác. Nếu anh được giao chuyến này, hãy gọi văn phòng để được gửi lại link.
      </Notice>
    );
  }

  const { trip, events, documents } = detail;
  const job = jobLabel(trip);
  const now = await requestNow();
  if (trip.status === "cancelled" || trip.status === "declined") {
    return (
      <Notice title="Chuyến này đã dừng">
        {trip.status === "declined" ? "Anh đã báo không chạy chuyến" : "Văn phòng đã hủy chuyến"} {job}, nên link không còn dùng được. Nếu cần, anh gọi văn phòng để được gửi link mới.
      </Notice>
    );
  }
  if (trip.link_revoked_at) {
    return (
      <Notice title="Link này đã bị thu hồi">
        Văn phòng đã thu hồi link của chuyến {job} lúc {fmtDateTime(trip.link_revoked_at)}, nên anh chưa cập nhật được. Anh gọi văn phòng để được gửi link mới.
      </Notice>
    );
  }
  if (trip.completed_at && now - new Date(trip.completed_at).getTime() > LINK_EXPIRES_AFTER_HOURS * 3600_000) {
    return (
      <Notice title="Link này đã hết hạn">
        Chuyến {job} đã hoàn tất lúc {fmtDateTime(trip.completed_at)}, nên link không còn dùng được. Nếu anh cần sửa thông tin của chuyến này hoặc đang chạy một chuyến khác, hãy gọi văn phòng để được gửi link mới.
      </Notice>
    );
  }

  const done = new Map<number, string>();
  let lastStepActor: string | null = null;
  for (const event of events) {
    if (event.kind !== "milestone" || !event.step || event.voided_at) continue;
    done.set(event.step, fmtTime(event.created_at));
    if (event.step === trip.current_step) lastStepActor = event.actor_id;
  }
  const incident = openIncidentOf(trip);

  const data: DriverTripData = {
    id: trip.id,
    job,
    subtitle: [`1 x ${trip.container_type}`, trip.booking_no && `Booking ${trip.booking_no}`].filter(Boolean).join(" · "),
    status: trip.status,
    step: trip.current_step,
    pickupPlace: trip.pickup_place,
    pickupAt: fmtDateTimeToday(trip.pickup_at, now),
    warehouse: trip.warehouse,
    port: trip.port,
    cutoffAt: fmtDateTimeToday(trip.cutoff_at, now),
    vehicle: [trip.truck_plate, trip.trailer_plate].filter(Boolean).join(" / "),
    note: trip.driver_note,
    bookingNo: trip.booking_no,
    shippingLine: trip.shipping_line,
    containerType: trip.container_type,
    lastStepIsMine: lastStepActor === user.id,
    locked: !!trip.data_confirmed_at,
    lockedAt: trip.data_confirmed_at ? fmtTime(trip.data_confirmed_at) : null,
    times: STEPS.map(({ step }) => done.get(step) ?? null),
    incident: incident ? { reason: incident.reason, at: fmtTime(incident.reported_at) } : null,
    documents: documents.map((document) => ({ id: document.id, kind: document.kind, url: document.url })),
  };

  return <DriverTrip trip={data} uploadsEnabled={isCloudinaryConfigured()} officePhone={siteConfig.officePhone} />;
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{children}</p>
      {siteConfig.officePhone && (
        <Button asChild size="lg" className="h-12">
          <a href={`tel:${siteConfig.officePhone}`}>Gọi văn phòng</a>
        </Button>
      )}
    </div>
  );
}
