import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StatusBadge } from "@/components/trips/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES, tripLinkPath, tripPath } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { requirePermission } from "@/lib/auth/dal";
import { ROLE_LABELS, can, isRole } from "@/lib/auth/roles";
import { requestNow } from "@/lib/time";
import { getTripDetail, listActiveDrivers, openIncidentOf, type TripEventWithActor } from "@/lib/trips/queries";
import {
  BUFFER_HOURS,
  DOCUMENT_LABELS,
  STEPS,
  defaultTareKg,
  downloadUrl,
  driverMessage,
  fmtDateTime,
  fmtKg,
  fmtPhone,
  fmtRemaining,
  fmtTime,
  jobLabel,
  noteKindLabel,
  toDatetimeLocal,
} from "@/lib/trips/shared";
import { computeTripStatus, leaveWarehouseDeadline, travelHoursOf } from "@/lib/trips/status";
import { cn } from "@/lib/utils";

import {
  CancelTripButton,
  ChangeDriverForm,
  FieldDataActions,
  LinkAccessButton,
  MilestoneOnBehalf,
  NoteForm,
  ResolveIncidentForm,
  ScheduleForm,
  TripLinkActions,
} from "./trip-panels";

export const metadata: Metadata = { title: "Chi tiết lô hàng" };

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> };

export default function TripPage({ params, searchParams }: PageProps) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem]" />}>
      <TripDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function TripDetail({ params, searchParams }: PageProps) {
  const user = await requirePermission("trips.view");
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  const detail = await getTripDetail(id);
  if (!detail) notFound();

  const { trip, events, notes, documents, revisions, siblings } = detail;
  const now = await requestNow();
  const canManage = can(user.role, "trips.create");
  const canDownload = can(user.role, "trips.downloadPhotos");
  const drivers = canManage ? await listActiveDrivers() : [];
  const job = jobLabel(trip);
  const revoked = !!trip.link_revoked_at;
  const travelHours = travelHoursOf(trip);
  const incident = openIncidentOf(trip);
  const status = computeTripStatus(trip, incident, now);
  const active = trip.status === "assigned" || trip.status === "accepted";
  const dataReady = !!(trip.container_no && trip.seal_no && trip.cargo_weight_kg);
  const confirmed = !!trip.data_confirmed_at;
  const tare = trip.tare_weight_kg ?? defaultTareKg(trip.container_type);
  const vgm = trip.cargo_weight_kg && tare ? Number(trip.cargo_weight_kg) + Number(tare) : null;
  const maxGross = trip.max_gross_kg != null ? Number(trip.max_gross_kg) : null;
  const driverName = trip.driver?.full_name ?? "tài xế";
  const driverPhone = trip.driver?.phone ?? null;

  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host") ?? "localhost:3000";
  const protocol = headerList.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const link = `${protocol}://${host}${tripLinkPath(trip.code)}`;

  // Mốc đang có hiệu lực của từng bước (bỏ qua các mốc đã bị "Sửa lại").
  const milestones = new Map<number, TripEventWithActor>();
  for (const event of events) {
    if (event.kind === "milestone" && event.step && !event.voided_at) milestones.set(event.step, event);
  }
  const incidents = [...trip.incidents].sort((a, b) => a.reported_at.localeCompare(b.reported_at));

  const copyText = [
    `Lô hàng ${job}`,
    `Số container: ${trip.container_no ?? ""}`,
    `Số seal: ${trip.seal_no ?? ""}`,
    `Trọng lượng hàng: ${fmtKg(trip.cargo_weight_kg)}`,
    `Trọng lượng vỏ (TARE): ${fmtKg(tare)}`,
    `VGM: ${fmtKg(vgm)}`,
  ].join("\n");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <nav aria-label="Đường dẫn" className="text-sm text-muted-foreground">
          <Link href={ROUTES.dashboard} className="underline underline-offset-4">
            Tổng quan
          </Link>{" "}
          / Lô hàng {job}
        </nav>
        <h1 className="text-2xl font-semibold tracking-tight">Lô hàng {job}</h1>
        <p className="text-sm text-muted-foreground">
          {[trip.customer, `1 x ${trip.container_type}`, trip.shipping_line, trip.booking_no && `Booking ${trip.booking_no}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusBadge tone={status.tone} className="px-2.5 py-1 text-sm">
            {status.label} · mốc {trip.current_step}/5
          </StatusBadge>
          {active && <span className="text-muted-foreground">{fmtRemaining(trip.cutoff_at, now)} đến giờ cắt máng</span>}
        </div>
      </div>

      {created && (
        <Alert>
          <AlertTitle>Đã tạo chuyến {job}</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <p>
              Sao chép tin nhắn dưới đây và gửi cho tài xế {driverName}
              {driverPhone ? ` (${fmtPhone(driverPhone)})` : ""} qua Zalo hoặc SMS. Tài xế đăng nhập bằng số điện thoại này để mở chuyến.
            </p>
            <p className="rounded-md bg-muted p-3 text-foreground">{driverMessage(trip, driverName, link, siteConfig.companyName)}</p>
            <TripLinkActions message={driverMessage(trip, driverName, link, siteConfig.companyName)} link={link} />
          </AlertDescription>
        </Alert>
      )}

      {incident && (
        <Alert variant="destructive">
          <AlertTitle>
            Sự cố: tài xế báo {incident.reason.toLowerCase()} lúc {fmtTime(incident.reported_at)}
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <p>Bộ phận giao nhận cần gọi tài xế, ước tính giờ đến cảng và ghi chú cách xử lý.</p>
            {driverPhone && (
              <Button asChild variant="outline" className="w-fit">
                <a href={`tel:${driverPhone}`}>Gọi tài xế</a>
              </Button>
            )}
            {can(user.role, "trips.handleAlerts") && <ResolveIncidentForm incidentId={incident.id} />}
          </AlertDescription>
        </Alert>
      )}
      {!incident && status.alert && (
        <Alert variant="destructive">
          <AlertTitle>{status.label}</AlertTitle>
          <AlertDescription>
            {status.alert === "declined"
              ? "Tài xế đã bấm không chạy chuyến này. Bấm Đổi tài xế ở mục Nhà xe và tài xế để giao cho tài xế khác, hoặc hủy chuyến."
              : status.alert === "not_accepted"
                ? "Đã quá giờ lấy rỗng dự kiến mà tài xế chưa nhận chuyến. Gọi tài xế và gửi lại link."
                : "Bộ phận giao nhận cần gọi tài xế để biết lý do, rồi ghi chú cách xử lý cho các bộ phận khác. Nếu không kịp giờ cắt máng, báo khách hàng và hãng tàu để đổi booking."}
          </AlertDescription>
        </Alert>
      )}
      {dataReady && !confirmed && trip.status !== "cancelled" && trip.status !== "declined" && (
        <Alert>
          <AlertTitle>Việc cần làm</AlertTitle>
          <AlertDescription>
            Đối chiếu số container, số seal, trọng lượng với ảnh rồi xác nhận
            {trip.si_deadline_at ? `, trước hạn gửi SI lúc ${fmtTime(trip.si_deadline_at)} (${fmtRemaining(trip.si_deadline_at, now)}).` : "."}{" "}
            <a href="#hien-truong" className="underline underline-offset-4">
              Đến phần dữ liệu hiện trường
            </a>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Hành trình container</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {trip.status === "assigned" && <p className="text-sm text-muted-foreground">Tài xế chưa nhận chuyến.</p>}
              <ol className="flex flex-col gap-5">
                {STEPS.map(({ step, name }) => {
                  const event = milestones.get(step);
                  const isNext = step === trip.current_step + 1 && active;
                  const title = step === 5 ? `Đã hạ bãi tại ${trip.port}` : name;
                  return (
                    <li key={step} className="flex gap-3">
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                          event ? "bg-success text-white" : "border-2 border-[#8a97a8] text-[#475467]",
                        )}
                        aria-hidden="true"
                      >
                        {event ? "✓" : step}
                      </span>
                      <div className="flex min-w-0 flex-col gap-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {step}. {title}
                          </span>
                          {event && step === trip.current_step && <StatusBadge tone="info">Mốc mới nhất</StatusBadge>}
                          {isNext && <StatusBadge tone={status.alert === "late" ? "warn" : "idle"}>{status.alert === "late" ? "Trễ mốc" : "Mốc tiếp theo"}</StatusBadge>}
                        </div>
                        {event ? (
                          <>
                            <span className="text-muted-foreground">{fmtDateTime(event.created_at)}</span>
                            <span>
                              {step === 1 && `${trip.pickup_place} · Số container ${event.payload.container_no ?? ""}`}
                              {step === 2 && trip.warehouse}
                              {step === 3 &&
                                `${trip.warehouse} · Số seal ${event.payload.seal_no ?? ""} · Trọng lượng hàng ${fmtKg(event.payload.cargo_weight_kg)}`}
                              {step === 4 && `Rời ${trip.warehouse}, đang chạy ra cảng ${trip.port}`}
                              {step === 5 && `Cảng ${trip.port}`}
                            </span>
                            <span className="text-muted-foreground">
                              {event.payload.on_behalf
                                ? `${event.actor?.full_name ?? "Văn phòng"} cập nhật thay tài xế`
                                : `Tài xế ${event.actor?.full_name ?? ""} cập nhật`}
                              {event.payload.offline && " · bấm lúc mất sóng, máy gửi sau"}
                              {event.lat != null && event.lng != null && (
                                <>
                                  {" · "}
                                  <a
                                    href={`https://www.google.com/maps?q=${event.lat},${event.lng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="underline underline-offset-4"
                                  >
                                    Vị trí ghi nhận
                                  </a>
                                </>
                              )}
                            </span>
                            {(event.payload.photos?.length ?? 0) > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {event.payload.photos!.map((photo, index) => (
                                  <span key={photo.publicId} className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs">
                                    <a href={photo.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                                      Ảnh {index + 1} của mốc {step}
                                    </a>
                                    {photo.takenAt && <span className="text-muted-foreground">chụp lúc {fmtTime(photo.takenAt)}</span>}
                                    {canDownload && (
                                      <a href={downloadUrl(photo.url)} className="font-medium text-primary underline underline-offset-4">
                                        Tải về
                                      </a>
                                    )}
                                  </span>
                                ))}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="text-muted-foreground">Chưa cập nhật</span>
                            {step === 4 && active && (
                              <span className="text-muted-foreground">
                                Cần có trước {fmtDateTime(leaveWarehouseDeadline(trip))}, tức giờ cắt máng {fmtTime(trip.cutoff_at)} trừ{" "}
                                {travelHours.toLocaleString("vi-VN")} giờ chạy ra {trip.port} và {BUFFER_HOURS} giờ dự phòng. Quá giờ này hệ thống cảnh báo trễ mốc.
                              </span>
                            )}
                            {step === 5 && active && (
                              <span className="text-muted-foreground">
                                Cần có trước giờ cắt máng {fmtDateTime(trip.cutoff_at)}. Tài xế tải ảnh phiếu giao nhận container khi hạ bãi.
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>

              {incidents.length > 0 && (
                <ul className="flex flex-col gap-3 border-t pt-4 text-sm">
                  {incidents.map((item) => (
                    <li key={item.id} className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">Tài xế báo sự cố: {item.reason.toLowerCase()}</span>
                        <StatusBadge tone={item.resolved_at ? "ok" : item.driver_cleared_at ? "idle" : "bad"}>
                          {item.resolved_at ? "Đã xử lý" : item.driver_cleared_at ? "Tài xế báo đã hết" : "Chưa xử lý"}
                        </StatusBadge>
                      </div>
                      <span className="text-muted-foreground">
                        {fmtDateTime(item.reported_at)} · khi đang thực hiện mốc {item.step}/5
                        {item.lat != null && item.lng != null && (
                          <>
                            {" · "}
                            <a href={`https://www.google.com/maps?q=${item.lat},${item.lng}`} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                              Vị trí ghi nhận
                            </a>
                          </>
                        )}
                      </span>
                      {item.resolution && <span>Cách xử lý: {item.resolution}</span>}
                    </li>
                  ))}
                </ul>
              )}

              {can(user.role, "trips.updateMilestone") && trip.status !== "cancelled" && trip.status !== "declined" && (
                <MilestoneOnBehalf key={trip.current_step} tripId={trip.id} currentStep={trip.current_step} open={active} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Ghi chú nội bộ</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {notes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa có ghi chú nào.</p>
              ) : (
                <ul className="flex flex-col gap-3 text-sm">
                  {notes.map((note) => (
                    <li key={note.id} className="flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        <span className="font-medium">{note.author?.full_name ?? "Người dùng"}</span>
                        <span className="text-muted-foreground">
                          · {isRole(note.author?.role) ? ROLE_LABELS[note.author.role] : ""} · {fmtDateTime(note.created_at)}
                        </span>
                        {note.kind !== "info" && (
                          <StatusBadge tone={note.kind === "urgent" ? "bad" : "ok"} className="px-2 py-px text-[11px]">
                            {noteKindLabel(note.kind)}
                          </StatusBadge>
                        )}
                      </span>
                      <span className="whitespace-pre-wrap">{note.body}</span>
                    </li>
                  ))}
                </ul>
              )}
              {can(user.role, "trips.note") && <NoteForm tripId={trip.id} />}
            </CardContent>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card id="hien-truong">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                <h2>Dữ liệu từ hiện trường</h2>
                {dataReady && <StatusBadge tone={confirmed ? "ok" : "warn"}>{confirmed ? "Đã xác nhận" : "Chờ xác nhận"}</StatusBadge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <Rows
                rows={[
                  ["Số container", trip.container_no ?? "Chưa có"],
                  ["Số seal", trip.seal_no ?? "Chưa có"],
                  ["Trọng lượng hàng", fmtKg(trip.cargo_weight_kg)],
                  ["Trọng lượng vỏ (TARE)", fmtKg(tare)],
                  ["VGM (hệ thống tự tính)", fmtKg(vgm)],
                ]}
              />
              {maxGross != null && (
                <p className="text-muted-foreground">
                  TARE và MAX GROSS ({fmtKg(maxGross)}) đọc từ ảnh cửa container ở mốc 1.{" "}
                  {vgm != null && (vgm <= maxGross ? "VGM nằm trong giới hạn MAX GROSS." : "VGM đang vượt MAX GROSS, cần kiểm tra lại trọng lượng hàng.")}
                </p>
              )}
              {confirmed ? (
                <p className="text-muted-foreground">
                  {trip.confirmer?.full_name ?? "Văn phòng"} xác nhận lúc {fmtDateTime(trip.data_confirmed_at!)}. Dữ liệu đã khóa, tài xế không sửa được nữa. Khi cần thay đổi, bấm Mở khóa để sửa và ghi lý do; hệ thống lưu cả phiên bản cũ và mới.
                </p>
              ) : dataReady ? (
                <p className="text-muted-foreground">
                  Hãy so với ảnh cửa container ở mốc 1 và ảnh seal ở mốc 3 trước khi xác nhận.
                </p>
              ) : (
                <p className="text-muted-foreground">Tài xế nhập số container ở mốc 1, số seal và trọng lượng ở mốc 3.</p>
              )}
              <FieldDataActions
                key={String(confirmed)}
                tripId={trip.id}
                confirmed={confirmed}
                ready={dataReady}
                defaultTareKg={tare}
                defaultMaxGrossKg={maxGross}
                copyText={copyText}
                canConfirm={can(user.role, "trips.confirmData")}
                canUnlock={can(user.role, "trips.unlockData")}
              />
              {revisions.length > 0 && (
                <div className="flex flex-col gap-3 border-t pt-4">
                  <h3 className="font-medium">Phiên bản đã thay thế ({revisions.length})</h3>
                  <ul className="flex flex-col gap-3">
                    {revisions.map((revision) => (
                      <li key={revision.id} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
                        <span className="font-medium">
                          {revision.unlocker?.full_name ?? "Văn phòng"} mở khóa lúc {fmtDateTime(revision.created_at)}
                        </span>
                        <span>Lý do: {revision.reason}</span>
                        <span className="text-muted-foreground">
                          Số container {revision.container_no ?? "–"} · Số seal {revision.seal_no ?? "–"} · Hàng {fmtKg(revision.cargo_weight_kg)} · TARE{" "}
                          {fmtKg(revision.tare_weight_kg)}
                          {revision.max_gross_kg != null && ` · MAX GROSS ${fmtKg(revision.max_gross_kg)}`}
                        </span>
                        {revision.confirmed_at && (
                          <span className="text-muted-foreground">
                            Đã được {revision.confirmer?.full_name ?? "văn phòng"} xác nhận lúc {fmtDateTime(revision.confirmed_at)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Hạn chót của lô hàng</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <Rows
                rows={[
                  ["Gửi SI", trip.si_deadline_at ? `${fmtDateTime(trip.si_deadline_at)} · ${active ? fmtRemaining(trip.si_deadline_at, now) : ""}` : "Chưa đặt"],
                  ["Khai VGM", trip.vgm_deadline_at ? `${fmtDateTime(trip.vgm_deadline_at)} · ${active ? fmtRemaining(trip.vgm_deadline_at, now) : ""}` : "Chưa đặt"],
                  [`Cắt máng tại ${trip.port}`, `${fmtDateTime(trip.cutoff_at)} · ${active ? fmtRemaining(trip.cutoff_at, now) : ""}`],
                ]}
              />
              {canManage && trip.status !== "completed" && trip.status !== "cancelled" && (
                <ScheduleForm
                  key={`${trip.booking_no}-${trip.cutoff_at}-${trip.si_deadline_at}-${trip.vgm_deadline_at}`}
                  tripId={trip.id}
                  current={{
                    bookingNo: trip.booking_no ?? "",
                    shippingLine: trip.shipping_line ?? "",
                    cutoffAt: toDatetimeLocal(trip.cutoff_at),
                    siDeadlineAt: trip.si_deadline_at ? toDatetimeLocal(trip.si_deadline_at) : "",
                    vgmDeadlineAt: trip.vgm_deadline_at ? toDatetimeLocal(trip.vgm_deadline_at) : "",
                  }}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Nhà xe và tài xế</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <Rows
                rows={[
                  ["Nhà xe", trip.carrier],
                  ["Tài xế", [driverName, fmtPhone(driverPhone)].filter(Boolean).join(" · ")],
                  ["Đầu kéo / Rơ moóc", `${trip.truck_plate} / ${trip.trailer_plate ?? "–"}`],
                  ["Link chuyến", !active ? (trip.status === "completed" ? "Đã hoàn tất" : "Đã ngừng") : revoked ? "Đã thu hồi" : "Đang hoạt động"],
                ]}
              />
              {driverPhone && (
                <Button asChild variant="outline" className="w-fit">
                  <a href={`tel:${driverPhone}`}>Gọi tài xế</a>
                </Button>
              )}
              {active && canManage && revoked && (
                <p className="rounded-md bg-warning-soft p-3 text-warning">
                  Link đã bị thu hồi lúc {fmtDateTime(trip.link_revoked_at!)}. Tài xế không mở và không cập nhật được chuyến cho tới khi được cấp link mới.
                </p>
              )}
              {active && canManage && !revoked && (
                <div className="flex flex-col gap-2">
                  <p className="text-muted-foreground">Gửi lại link cho tài xế qua Zalo hoặc SMS:</p>
                  <p className="rounded-md bg-muted p-2 break-all">{link}</p>
                  <TripLinkActions message={driverMessage(trip, driverName, link, siteConfig.companyName)} link={link} />
                </div>
              )}
              {canManage && (active || trip.status === "declined") && (
                <div className="flex flex-col gap-3 border-t pt-4">
                  <ChangeDriverForm
                    key={`${trip.driver_id}-${trip.truck_plate}-${trip.code}`}
                    tripId={trip.id}
                    drivers={drivers}
                    current={{ driverId: trip.driver_id, carrier: trip.carrier, truckPlate: trip.truck_plate, trailerPlate: trip.trailer_plate ?? "" }}
                  />
                  {active && <LinkAccessButton tripId={trip.id} revoked={revoked} />}
                  <p className="text-muted-foreground">
                    Khi đổi tài xế hoặc thu hồi, link cũ mất hiệu lực ngay. Tài xế mới nhận link mới, các mốc đã cập nhật được giữ nguyên.
                  </p>
                </div>
              )}
              {active && canManage && <CancelTripButton tripId={trip.id} />}
            </CardContent>
          </Card>

          {siblings.length > 1 && (
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Các container của lô {trip.job_code}</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 text-sm">
                {siblings.map((sibling) => (
                  <div key={sibling.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {sibling.id === trip.id ? (
                        <span className="font-medium">Container {sibling.container_seq} (đang xem)</span>
                      ) : (
                        <Link href={tripPath(sibling.id)} className="font-medium text-primary underline underline-offset-4">
                          Container {sibling.container_seq}
                        </Link>
                      )}
                      <span className="block text-muted-foreground">
                        {sibling.container_no ?? "Chưa có số container"} · {sibling.driver?.full_name ?? ""}
                      </span>
                    </span>
                    <StatusBadge tone={sibling.status === "completed" ? "ok" : sibling.status === "cancelled" || sibling.status === "declined" ? "idle" : "info"}>
                      {sibling.status === "cancelled" ? "Đã hủy" : sibling.status === "declined" ? "Tài xế từ chối" : `Mốc ${sibling.current_step}/5`}
                    </StatusBadge>
                  </div>
                ))}
                <p className="text-muted-foreground">Mỗi container là một chuyến riêng, có tài xế và link riêng.</p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Giấy tờ lấy rỗng</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              {documents.length === 0 ? (
                <p className="text-muted-foreground">Chưa đính kèm giấy tờ.</p>
              ) : (
                documents.map((document) => (
                  <div key={document.id} className="flex items-center justify-between gap-3">
                    <span>{DOCUMENT_LABELS[document.kind]}</span>
                    <Button asChild variant="outline" size="sm">
                      <a href={document.url} target="_blank" rel="noreferrer">
                        Xem file
                      </a>
                    </Button>
                  </div>
                ))
              )}
              <p className="text-muted-foreground">Tài xế xem được các file này trong link chuyến.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Thông tin lô hàng</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <Rows
                rows={[
                  ["Khách hàng", trip.customer],
                  ["Số booking", trip.booking_no ?? "–"],
                  ["Số HBL", trip.hbl_no ?? "–"],
                  ["Hãng tàu", trip.shipping_line ?? "–"],
                  ["Container", `1 x ${trip.container_type}`],
                  ["Lấy rỗng", `${trip.pickup_place} · ${fmtDateTime(trip.pickup_at)}`],
                  ["Kho đóng hàng", trip.warehouse],
                  ["Cảng hạ", trip.port],
                  ["Phụ trách", trip.owner?.full_name ?? "–"],
                ]}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="flex flex-col gap-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="text-right font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
