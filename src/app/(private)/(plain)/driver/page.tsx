import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { StatusBadge } from "@/components/trips/status";
import { Skeleton } from "@/components/ui/skeleton";
import { tripLinkPath } from "@/config/routes";
import { requireDriver } from "@/lib/auth/dal";
import { requestNow } from "@/lib/time";
import { listMyTrips, openIncidentOf } from "@/lib/trips/queries";
import { fmtDateTime, fmtDateTimeToday, jobLabel } from "@/lib/trips/shared";
import { computeTripStatus } from "@/lib/trips/status";

export const metadata: Metadata = { title: "Chuyến của tôi" };

export default function DriverHomePage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <h1 className="text-xl font-semibold tracking-tight">Chuyến của tôi</h1>
      <Suspense fallback={<Skeleton className="h-40" />}>
        <MyTrips />
      </Suspense>
    </div>
  );
}

async function MyTrips() {
  await requireDriver();
  const now = await requestNow();
  const trips = await listMyTrips();
  const current = trips.filter((trip) => trip.status === "assigned" || trip.status === "accepted");
  const past = trips.filter((trip) => trip.status === "completed");

  if (trips.length === 0) {
    return <p className="text-sm text-muted-foreground">Anh chưa có chuyến nào. Khi văn phòng giao chuyến, chuyến sẽ hiện ở đây.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3" aria-labelledby="current-trips">
        <h2 id="current-trips" className="text-sm font-medium text-muted-foreground">
          Đang chạy và chờ nhận ({current.length})
        </h2>
        {current.length === 0 && <p className="text-sm text-muted-foreground">Không có chuyến nào đang chạy.</p>}
        {current.map((trip) => {
          const status = computeTripStatus(trip, openIncidentOf(trip), now);
          return (
            <Link
              key={trip.id}
              href={tripLinkPath(trip.code)}
              className="flex min-h-11 flex-col gap-2 rounded-xl border bg-card p-4 hover:bg-muted/50"
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Chuyến {jobLabel(trip)}</span>
                <StatusBadge tone={trip.link_revoked_at ? "idle" : trip.status === "assigned" ? "warn" : status.tone}>
                  {trip.link_revoked_at ? "Link đã bị thu hồi" : trip.status === "assigned" ? "Chờ anh nhận chuyến" : `Mốc ${trip.current_step}/5`}
                </StatusBadge>
              </span>
              <span className="text-sm text-muted-foreground">
                Lấy rỗng: {trip.pickup_place} · {fmtDateTimeToday(trip.pickup_at, now)}
              </span>
              <span className="text-sm text-muted-foreground">
                Hạ bãi: {trip.port} · cắt máng {fmtDateTimeToday(trip.cutoff_at, now)}
              </span>
            </Link>
          );
        })}
      </section>

      {past.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="past-trips">
          <h2 id="past-trips" className="text-sm font-medium text-muted-foreground">
            Đã hoàn tất
          </h2>
          <ul className="flex flex-col divide-y rounded-xl border text-sm">
            {past.map((trip) => (
              <li key={trip.id} className="flex justify-between gap-3 p-3">
                <span className="font-medium">{jobLabel(trip)}</span>
                <span className="text-muted-foreground">hạ bãi {trip.completed_at ? fmtDateTime(trip.completed_at) : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
