"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { nativeSelectClass } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  addNote,
  cancelTrip,
  changeDriver,
  confirmFieldData,
  reissueLink,
  reportDiscrepancy,
  resolveIncident,
  revokeLink,
  submitMilestone,
  undoMilestone,
  unlockFieldData,
  updateSchedule,
} from "@/lib/trips/actions";
import type { DriverOption } from "@/lib/trips/queries";
import { NOTE_KINDS, fmtPhone, stepInfo, type NoteKind } from "@/lib/trips/shared";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

/** Nút sao chép: đổi nhãn trong 2 giây để báo đã sao chép. */
function CopyButton({ text, label, variant = "outline" }: { text: string; label: string; variant?: "outline" | "default" }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Đã sao chép" : label}
    </Button>
  );
}

export function NoteForm({ tripId }: { tripId: string }) {
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<NoteKind>("info");
  const { pending, error, run } = useAction();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => addNote(tripId, body, kind), () => {
          setBody("");
          setKind("info");
        });
      }}
    >
      <Label htmlFor="note">Thêm ghi chú</Label>
      <div className="flex flex-wrap gap-2">
        <label htmlFor="note-kind" className="sr-only">
          Loại ghi chú
        </label>
        <select id="note-kind" value={kind} onChange={(event) => setKind(event.target.value as NoteKind)} className={cn(nativeSelectClass, "w-auto shrink-0")}>
          {NOTE_KINDS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <Input
          id="note"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Thêm ghi chú cho các bộ phận khác"
          maxLength={2000}
          className="min-w-48 flex-1"
        />
        <Button type="submit" disabled={pending || !body.trim()}>
          Gửi ghi chú
        </Button>
      </div>
      <ErrorText error={error} />
    </form>
  );
}

type FieldDataProps = {
  tripId: string;
  confirmed: boolean;
  ready: boolean;
  defaultTareKg: number | null;
  defaultMaxGrossKg: number | null;
  copyText: string;
  /** Người xem được xác nhận / báo sai lệch. */
  canConfirm: boolean;
  /** Người xem được mở khóa dữ liệu đã xác nhận. */
  canUnlock: boolean;
};

/** Xác nhận, mở khóa để sửa, báo sai lệch dữ liệu tài xế nhập từ hiện trường. */
export function FieldDataActions({ tripId, confirmed, ready, defaultTareKg, defaultMaxGrossKg, copyText, canConfirm, canUnlock }: FieldDataProps) {
  const [tare, setTare] = useState(defaultTareKg ? String(defaultTareKg) : "");
  const [maxGross, setMaxGross] = useState(defaultMaxGrossKg ? String(defaultMaxGrossKg) : "");
  const [reporting, setReporting] = useState(false);
  const [detail, setDetail] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();

  if (confirmed) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <CopyButton text={copyText} label="Sao chép để lập SI, VGM" variant="default" />
          {canUnlock && (
            <Button type="button" variant="outline" aria-expanded={unlocking} onClick={() => setUnlocking(!unlocking)}>
              Mở khóa để sửa
            </Button>
          )}
        </div>
        {unlocking && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => unlockFieldData(tripId, reason));
            }}
          >
            <Label htmlFor="unlock-reason">Lý do mở khóa</Label>
            <Textarea
              id="unlock-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="VD: đổi seal do niêm phong lại tại kho"
              maxLength={1000}
            />
            <p className="text-xs text-muted-foreground">Hệ thống lưu lại phiên bản đang xác nhận, người mở khóa và thời điểm mở khóa.</p>
            <Button type="submit" variant="outline" disabled={pending || !reason.trim()} className="w-fit">
              Mở khóa
            </Button>
          </form>
        )}
        <ErrorText error={error} />
      </div>
    );
  }
  if (!ready || !canConfirm) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="tare">Trọng lượng vỏ (TARE, kg)</Label>
          <Input id="tare" inputMode="numeric" value={tare} onChange={(event) => setTare(event.target.value.replace(/\D/g, ""))} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="max-gross">MAX GROSS (kg)</Label>
          <Input id="max-gross" inputMode="numeric" value={maxGross} onChange={(event) => setMaxGross(event.target.value.replace(/\D/g, ""))} placeholder="VD: 32500" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Đọc TARE và MAX GROSS trên ảnh cửa container ở mốc 1. VGM phải nằm trong MAX GROSS.</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={pending}
          onClick={() => run(() => confirmFieldData(tripId, tare ? Number(tare) : null, maxGross ? Number(maxGross) : null))}
        >
          Xác nhận dữ liệu đúng
        </Button>
        <Button type="button" variant="outline" onClick={() => setReporting(!reporting)} aria-expanded={reporting}>
          Báo sai lệch
        </Button>
      </div>
      {reporting && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => reportDiscrepancy(tripId, detail), () => {
              setDetail("");
              setReporting(false);
            });
          }}
        >
          <Label htmlFor="discrepancy">Điểm sai lệch so với ảnh</Label>
          <Textarea id="discrepancy" value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="VD: số seal trên ảnh là 4821758" />
          <Button type="submit" variant="outline" disabled={pending || !detail.trim()} className="w-fit">
            Gửi báo sai lệch
          </Button>
        </form>
      )}
      <ErrorText error={error} />
    </div>
  );
}

export function ResolveIncidentForm({ incidentId }: { incidentId: string }) {
  const [resolution, setResolution] = useState("");
  const { pending, error, run } = useAction();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => resolveIncident(incidentId, resolution));
      }}
    >
      <Label htmlFor="resolution">Cách xử lý</Label>
      <Textarea
        id="resolution"
        value={resolution}
        onChange={(event) => setResolution(event.target.value)}
        placeholder="VD: đã gọi tài xế, dự kiến đến cảng lúc 15:30"
        className="bg-background"
      />
      <Button type="submit" disabled={pending || !resolution.trim()} className="w-fit">
        Ghi nhận đã xử lý
      </Button>
      <ErrorText error={error} />
    </form>
  );
}

type OnBehalfProps = { tripId: string; currentStep: number; open: boolean };

/** Bộ phận giao nhận cập nhật mốc thay tài xế khi tài xế không tự cập nhật được. */
export function MilestoneOnBehalf({ tripId, currentStep, open }: OnBehalfProps) {
  const next = currentStep + 1;
  const [containerNo, setContainerNo] = useState("");
  const [sealNo, setSealNo] = useState("");
  const [weight, setWeight] = useState("");
  const { pending, error, run } = useAction();

  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">Cập nhật mốc thay tài xế</summary>
      <div className="mt-3 flex flex-col gap-3">
        {open && next <= 5 ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              run(() =>
                submitMilestone(tripId, {
                  step: next,
                  containerNo,
                  sealNo,
                  cargoWeightKg: weight ? Number(weight) : undefined,
                }),
              );
            }}
          >
            <p className="text-muted-foreground">
              Mốc tiếp theo: {next}. {stepInfo(next).name}. Giờ ghi nhận là lúc bấm xác nhận.
            </p>
            {next === 1 && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="behalf-container">Số container</Label>
                <Input id="behalf-container" value={containerNo} onChange={(event) => setContainerNo(event.target.value)} placeholder="VD: MSKU 7723190" className="max-w-56" />
              </div>
            )}
            {next === 3 && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="behalf-seal">Số seal</Label>
                  <Input id="behalf-seal" value={sealNo} onChange={(event) => setSealNo(event.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="behalf-weight">Trọng lượng hàng (kg)</Label>
                  <Input id="behalf-weight" inputMode="numeric" value={weight} onChange={(event) => setWeight(event.target.value.replace(/\D/g, ""))} />
                </div>
              </div>
            )}
            <Button type="submit" disabled={pending} className="w-fit">
              Xác nhận: {stepInfo(next).name}
            </Button>
          </form>
        ) : (
          <p className="text-muted-foreground">Không còn mốc nào để cập nhật.</p>
        )}
        {currentStep >= 1 && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => undoMilestone(tripId))} className="w-fit">
            Bỏ mốc {currentStep}. {stepInfo(currentStep).name} để nhập lại
          </Button>
        )}
        <ErrorText error={error} />
      </div>
    </details>
  );
}

/** Tin nhắn và link gửi cho tài xế qua Zalo hoặc SMS. */
export function TripLinkActions({ message, link }: { message: string; link: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <CopyButton text={message} label="Sao chép tin nhắn" variant="default" />
      <CopyButton text={link} label="Chỉ sao chép link" />
    </div>
  );
}

export function CancelTripButton({ tripId }: { tripId: string }) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        className="w-fit"
        onClick={() => {
          if (window.confirm("Hủy chuyến này? Link của tài xế sẽ ngừng hoạt động.")) run(() => cancelTrip(tripId));
        }}
      >
        Hủy chuyến
      </Button>
      <ErrorText error={error} />
    </div>
  );
}

type ChangeDriverProps = {
  tripId: string;
  drivers: DriverOption[];
  current: { driverId: string; carrier: string; truckPlate: string; trailerPlate: string };
};

/** "Đổi tài xế": khi xe hỏng, đổi ca hoặc tài xế từ chối chuyến. */
export function ChangeDriverForm({ tripId, drivers, current }: ChangeDriverProps) {
  const [open, setOpen] = useState(false);
  const [driverId, setDriverId] = useState("");
  const [vehicle, setVehicle] = useState({ carrier: current.carrier, truckPlate: current.truckPlate, trailerPlate: current.trailerPlate });
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();

  function pick(id: string) {
    setDriverId(id);
    const driver = drivers.find((item) => item.id === id);
    if (driver && id !== current.driverId) {
      setVehicle({ carrier: driver.carrier ?? "", truckPlate: driver.truck_plate ?? "", trailerPlate: driver.trailer_plate ?? "" });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button type="button" variant="outline" className="w-fit" aria-expanded={open} onClick={() => setOpen(!open)}>
        Đổi tài xế
      </Button>
      {open && (
        <form
          className="flex flex-col gap-3 rounded-lg border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () => changeDriver(tripId, { driverId, carrier: vehicle.carrier, truckPlate: vehicle.truckPlate, trailerPlate: vehicle.trailerPlate, reason }),
              () => setOpen(false),
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-driver">Tài xế mới</Label>
            <select id="new-driver" value={driverId} onChange={(event) => pick(event.target.value)} className={nativeSelectClass}>
              <option value="">Chọn tài xế</option>
              {drivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.full_name}
                  {driver.phone ? ` · ${fmtPhone(driver.phone)}` : ""}
                  {driver.carrier ? ` · ${driver.carrier}` : ""}
                  {driver.id === current.driverId ? " (tài xế hiện tại, chỉ đổi xe)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-carrier">Nhà xe</Label>
            <Input id="new-carrier" value={vehicle.carrier} onChange={(event) => setVehicle({ ...vehicle, carrier: event.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-truck">Biển số đầu kéo</Label>
              <Input id="new-truck" value={vehicle.truckPlate} onChange={(event) => setVehicle({ ...vehicle, truckPlate: event.target.value })} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-trailer">Biển số rơ moóc</Label>
              <Input id="new-trailer" value={vehicle.trailerPlate} onChange={(event) => setVehicle({ ...vehicle, trailerPlate: event.target.value })} />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="change-reason">Lý do (không bắt buộc)</Label>
            <Input id="change-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="VD: xe hỏng trên đường ra cảng" maxLength={500} />
          </div>
          <Button type="submit" disabled={pending || !driverId || !vehicle.carrier.trim() || !vehicle.truckPlate.trim()} className="w-fit">
            Xác nhận đổi tài xế
          </Button>
        </form>
      )}
      <ErrorText error={error} />
    </div>
  );
}

/** "Thu hồi link" khi link đang hoạt động, hoặc "Cấp link mới" sau khi đã thu hồi. */
export function LinkAccessButton({ tripId, revoked }: { tripId: string; revoked: boolean }) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      {revoked ? (
        <Button type="button" disabled={pending} className="w-fit" onClick={() => run(() => reissueLink(tripId))}>
          Cấp link mới
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          className="w-fit"
          onClick={() => {
            if (window.confirm("Thu hồi link? Tài xế sẽ không mở và không cập nhật được chuyến cho tới khi được cấp link mới.")) {
              run(() => revokeLink(tripId));
            }
          }}
        >
          Thu hồi link
        </Button>
      )}
      <ErrorText error={error} />
    </div>
  );
}

type ScheduleProps = {
  tripId: string;
  current: { bookingNo: string; shippingLine: string; cutoffAt: string; siDeadlineAt: string; vgmDeadlineAt: string };
};

/** Rớt tàu hoặc đổi booking: cập nhật booking và các hạn chót, kèm lý do. */
export function ScheduleForm({ tripId, current }: ScheduleProps) {
  const [values, setValues] = useState({ ...current, reason: "" });
  const { pending, error, run } = useAction();
  const set = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [key]: event.target.value });

  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">Đổi booking hoặc giờ cắt máng</summary>
      <form
        className="mt-3 flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => updateSchedule(tripId, values), () => setValues((previous) => ({ ...previous, reason: "" })));
        }}
      >
        <p className="text-muted-foreground">Dùng khi hãng tàu chuyển chuyến (rớt tàu) hoặc đổi booking. Các mốc đã cập nhật được giữ nguyên.</p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sch-booking">Số booking</Label>
          <Input id="sch-booking" value={values.bookingNo} onChange={set("bookingNo")} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sch-line">Hãng tàu</Label>
          <Input id="sch-line" value={values.shippingLine} onChange={set("shippingLine")} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sch-cutoff">Giờ cắt máng</Label>
          <Input id="sch-cutoff" type="datetime-local" value={values.cutoffAt} onChange={set("cutoffAt")} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sch-si">Hạn gửi SI</Label>
          <Input id="sch-si" type="datetime-local" value={values.siDeadlineAt} onChange={set("siDeadlineAt")} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sch-vgm">Hạn khai VGM</Label>
          <Input id="sch-vgm" type="datetime-local" value={values.vgmDeadlineAt} onChange={set("vgmDeadlineAt")} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sch-reason">Lý do thay đổi</Label>
          <Input id="sch-reason" value={values.reason} onChange={set("reason")} placeholder="VD: hãng tàu chuyển sang chuyến sau" maxLength={500} />
        </div>
        <Button type="submit" disabled={pending || !values.reason.trim() || !values.cutoffAt} className="w-fit">
          Lưu thay đổi
        </Button>
        <ErrorText error={error} />
      </form>
    </details>
  );
}
