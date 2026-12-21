import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { StatusBadge } from "@/components/trips/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES, tripPath } from "@/config/routes";
import { requirePermission } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { requestNow } from "@/lib/time";
import { listDashboardTrips, listRecentEvents, openIncidentOf, type FeedEvent } from "@/lib/trips/queries";
import { fmtDateTime, fmtDay, fmtDuration, fmtRemaining, fmtTime, jobLabel, startOfVnDay, stepInfo } from "@/lib/trips/shared";
import { awaitsDataConfirmation, computeTripStatus } from "@/lib/trips/status";

import { TripsTable, type TripRow } from "./trips-table";

export const metadata: Metadata = { title: "Tổng quan" };

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Tổng quan vận chuyển nội địa</h1>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Dashboard />
      </Suspense>
    </div>
  );
}

async function Dashboard() {
  const user = await requirePermission("trips.view");
  const now = await requestNow();
  const [trips, feed] = await Promise.all([listDashboardTrips(now), listRecentEvents()]);

  const rows: TripRow[] = trips
    .map((trip) => {
      const status = computeTripStatus(trip, openIncidentOf(trip), now);
      const updatedAt = trip.last_event_at ?? trip.created_at;
      const cutoff = new Date(trip.cutoff_at).getTime();
      const done = trip.status === "completed" && trip.completed_at;
      return {
        id: trip.id,
        job: jobLabel(trip),
        line: [trip.shipping_line, trip.port].filter(Boolean).join(" · "),
        port: trip.port,
        // Tình trạng cần chú ý, cho bộ lọc trên danh sách.
        late: status.alert === "late" || status.alert === "stale",
        incident: status.alert === "incident",
        awaitingData: awaitsDataConfirmation(trip),
        customer: trip.customer,
        container: trip.container_no ?? "Chưa có",
        size: `1 x ${trip.container_type}`,
        carrier: trip.carrier,
        driver: trip.driver?.full_name ?? "",
        tone: status.tone,
        status: status.label,
        note: status.note,
        group: status.group,
        step: trip.current_step,
        updated: fmtTime(updatedAt),
        ago: done ? "hoàn tất" : `${fmtDuration(now - new Date(updatedAt).getTime())} trước`,
        cutoff: fmtDateTime(trip.cutoff_at),
        left: done
          ? `${new Date(trip.completed_at!).getTime() <= cutoff ? "sớm" : "trễ"} ${fmtDuration(cutoff - new Date(trip.completed_at!).getTime())}`
          : fmtRemaining(trip.cutoff_at, now),
        leftTone: done ? "ok" : cutoff - now < 4 * 3600_000 ? "bad" : cutoff - now < 6 * 3600_000 ? "warn" : "",
        owner: trip.owner?.full_name ?? "",
        mine: trip.owner_id === user.id,
        search: [trip.job_code, trip.hbl_no, trip.booking_no, trip.container_no, trip.driver?.full_name, trip.carrier, trip.customer]
          .filter(Boolean)
          .join(" ")
          .toLowerCase(),
        cutoffAt: cutoff,
      } satisfies TripRow;
    })
    // Lô cần xử lý luôn xếp trên cùng, sau đó theo giờ cắt máng gần nhất.
    .sort((a, b) => Number(b.group === "warn") - Number(a.group === "warn") || a.cutoffAt - b.cutoffAt);

  const incidents = rows.filter((row) => row.tone === "bad" && row.group === "warn").length;
  const warn = rows.filter((row) => row.group === "warn").length;
  const stats = {
    warn: { count: warn, hint: warn ? `${incidents} sự cố hoặc từ chối, ${warn - incidents} trễ mốc` : "không có lô nào" },
    run: { count: rows.filter((row) => row.group !== "done").length, hint: "chưa hạ bãi, gồm cả lô cần xử lý" },
    done: { count: rows.filter((row) => row.group === "done").length, hint: "đã có ảnh phiếu giao nhận" },
    all: { count: rows.length, hint: `của ${new Set(rows.map((row) => row.carrier)).size} nhà xe` },
  };

  const dayStart = startOfVnDay(now).getTime();
  const today = rows.filter((row) => row.cutoffAt >= dayStart && row.cutoffAt < dayStart + 24 * 3600_000);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Ngày {fmtDay(now)} · Cập nhật lúc {fmtTime(now)}
        </p>
        {can(user.role, "trips.create") && (
          <Button asChild>
            <Link href={ROUTES.tripNew}>Tạo chuyến</Link>
          </Button>
        )}
      </div>

      <TripsTable rows={rows} stats={stats} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Thông báo gần đây</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {feed.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có hoạt động nào.</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {feed.map((event) => (
                  <li key={event.id} className="flex gap-3">
                    <span className="w-24 shrink-0 text-muted-foreground tabular-nums">{fmtDateTime(event.created_at)}</span>
                    <FeedText event={event} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Giờ cắt máng hôm nay</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {today.length === 0 ? (
              <p className="text-sm text-muted-foreground">Hôm nay không có lô nào đến giờ cắt máng.</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {today.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="w-12 font-medium tabular-nums">{row.cutoff.slice(0, 5)}</span>
                    <Link href={tripPath(row.id)} className="underline-offset-4 hover:underline">
                      {row.job}
                    </Link>
                    <StatusBadge tone={row.tone}>{row.status}</StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function FeedText({ event }: { event: FeedEvent }) {
  const job = event.trip ? (
    <Link href={tripPath(event.trip.id)} className="font-medium underline-offset-4 hover:underline">
      {event.trip.job_code}
    </Link>
  ) : null;
  const actor = event.actor?.full_name ?? "Người dùng";
  const reason = event.payload.reason?.toLowerCase();

  switch (event.kind) {
    case "milestone":
      return (
        <p>
          {event.payload.on_behalf ? `${actor} cập nhật thay tài xế` : `Tài xế ${actor} cập nhật`}{" "}
          <span className="font-medium">{stepInfo(event.step ?? 1).name}</span> cho {job}.
        </p>
      );
    case "incident":
      return (
        <p>
          <span className="font-medium text-destructive">Sự cố:</span> tài xế {actor} báo {reason} ({job}).
        </p>
      );
    case "incident_resolved":
      return <p>{actor} đã ghi nhận xử lý sự cố {reason} của {job}.</p>;
    case "accepted":
      return <p>Tài xế {actor} đã nhận chuyến {job}.</p>;
    case "declined":
      return (
        <p>
          <span className="font-medium text-destructive">Từ chối:</span> tài xế {actor} không chạy chuyến {job}.
        </p>
      );
    case "data_confirmed":
      return <p>{actor} đã xác nhận dữ liệu hiện trường của {job}.</p>;
    default:
      return <p>{actor} báo sai lệch dữ liệu hiện trường của {job}.</p>;
  }
}
