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
import { ROUTES, tripLinkPath } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { requirePermission } from "@/lib/auth/dal";
import { ROLE_LABELS, can, isRole } from "@/lib/auth/roles";
import { requestNow } from "@/lib/time";
import { getTripDetail, openIncidentOf, type TripEventWithActor } from "@/lib/trips/queries";
import {
  DOCUMENT_LABELS,
  STEPS,
  defaultTareKg,
  driverMessage,
  fmtDateTime,
  fmtKg,
  fmtPhone,
  fmtRemaining,
  fmtTime,
} from "@/lib/trips/shared";
import { computeTripStatus, leaveWarehouseDeadline } from "@/lib/trips/status";
import { cn } from "@/lib/utils";

import {
  CancelTripButton,
  FieldDataActions,
  MilestoneOnBehalf,
  NoteForm,
  ResolveIncidentForm,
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

  const { trip, events, notes, documents } = detail;
  const now = await requestNow();
  const incident = openIncidentOf(trip);
  const status = computeTripStatus(trip, incident, now);
  const active = trip.status === "assigned" || trip.status === "accepted";
  const dataReady = !!(trip.container_no && trip.seal_no && trip.cargo_weight_kg);
  const confirmed = !!trip.data_confirmed_at;
  const tare = trip.tare_weight_kg ?? defaultTareKg(trip.container_type);
  const vgm = trip.cargo_weight_kg && tare ? Number(trip.cargo_weight_kg) + Number(tare) : null;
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
    `Lô hàng ${trip.job_code}`,
    `Số container: ${trip.container_no ?? ""}`,
    `Số seal: ${trip.seal_no ?? ""}`,
    `Trọng lượng hàng: ${fmtKg(trip.cargo_weight_kg)}`,
    `Trọng lượng vỏ container: ${fmtKg(tare)}`,
    `VGM: ${fmtKg(vgm)}`,
  ].join("\n");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <nav aria-label="Đường dẫn" className="text-sm text-muted-foreground">
          <Link href={ROUTES.dashboard} className="underline underline-offset-4">
            Tổng quan
          </Link>{" "}
          / Lô hàng {trip.job_code}
        </nav>
        <h1 className="text-2xl font-semibold tracking-tight">Lô hàng {trip.job_code}</h1>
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
          <AlertTitle>Đã tạo chuyến {trip.job_code}</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <p>
              Sao chép tin nhắn dưới đây và gửi cho tài xế {driverName} ({fmtPhone(driverPhone)}) qua Zalo hoặc SMS. Tài xế đăng nhập bằng số điện thoại này để mở chuyến.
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
              ? "Tài xế đã bấm không chạy chuyến này. Hủy chuyến rồi tạo lại với tài xế khác."
              : status.alert === "not_accepted"
                ? "Đã quá giờ lấy rỗng dự kiến mà tài xế chưa nhận chuyến. Gọi tài xế và gửi lại link."
                : "Bộ phận giao nhận cần gọi tài xế để biết lý do, rồi ghi chú cách xử lý cho các bộ phận khác."}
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
                                  <a
                                    key={photo.publicId}
                                    href={photo.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-md border px-2 py-1 text-xs underline-offset-4 hover:underline"
                                  >
                                    Ảnh {index + 1} của mốc {step}
                                  </a>
                                ))}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="text-muted-foreground">Chưa cập nhật</span>
                            {step === 4 && active && (
                              <span className="text-muted-foreground">
                                Cần có trước {fmtDateTime(leaveWarehouseDeadline(trip))}. Quá giờ này hệ thống sẽ cảnh báo trễ mốc.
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
                      <span>
                        <span className="font-medium">{note.author?.full_name ?? "Người dùng"}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {isRole(note.author?.role) ? ROLE_LABELS[note.author.role] : ""} · {fmtDateTime(note.created_at)}
                        </span>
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
                  ["Trọng lượng vỏ container", fmtKg(tare)],
                  ["VGM (hệ thống tự tính)", fmtKg(vgm)],
                ]}
              />
              {confirmed ? (
                <p className="text-muted-foreground">
                  {trip.confirmer?.full_name ?? "Văn phòng"} xác nhận lúc {fmtDateTime(trip.data_confirmed_at!)}. Dữ liệu đã khóa, mọi thay đổi sau đó được lưu trong nhật ký.
                </p>
              ) : dataReady ? (
                <p className="text-muted-foreground">
                  Hãy so với ảnh container ở mốc 1 và ảnh seal ở mốc 3 trước khi xác nhận.
                </p>
              ) : (
                <p className="text-muted-foreground">Tài xế nhập số container ở mốc 1, số seal và trọng lượng ở mốc 3.</p>
              )}
              {can(user.role, "trips.confirmData") && (
                <FieldDataActions key={String(confirmed)} tripId={trip.id} confirmed={confirmed} ready={dataReady} defaultTareKg={tare} copyText={copyText} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Hạn chót của lô hàng</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <Rows
                rows={[
                  ["Gửi SI", trip.si_deadline_at ? `${fmtDateTime(trip.si_deadline_at)} · ${active ? fmtRemaining(trip.si_deadline_at, now) : ""}` : "Chưa đặt"],
                  ["Khai VGM", trip.vgm_deadline_at ? `${fmtDateTime(trip.vgm_deadline_at)} · ${active ? fmtRemaining(trip.vgm_deadline_at, now) : ""}` : "Chưa đặt"],
                  [`Cắt máng tại ${trip.port}`, `${fmtDateTime(trip.cutoff_at)} · ${active ? fmtRemaining(trip.cutoff_at, now) : ""}`],
                ]}
              />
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
                  ["Tài xế", `${driverName} · ${fmtPhone(driverPhone)}`],
                  ["Đầu kéo / Rơ moóc", `${trip.truck_plate} / ${trip.trailer_plate ?? "–"}`],
                  ["Link chuyến", active ? "Đang hoạt động" : trip.status === "completed" ? "Đã hoàn tất" : "Đã ngừng"],
                ]}
              />
              {driverPhone && (
                <Button asChild variant="outline" className="w-fit">
                  <a href={`tel:${driverPhone}`}>Gọi tài xế</a>
                </Button>
              )}
              {active && can(user.role, "trips.create") && (
                <div className="flex flex-col gap-2">
                  <p className="text-muted-foreground">Gửi lại link cho tài xế qua Zalo hoặc SMS:</p>
                  <p className="rounded-md bg-muted p-2 break-all">{link}</p>
                  <TripLinkActions message={driverMessage(trip, driverName, link, siteConfig.companyName)} link={link} />
                </div>
              )}
              {active && can(user.role, "trips.create") && <CancelTripButton tripId={trip.id} />}
            </CardContent>
          </Card>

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
