"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  addNote,
  cancelTrip,
  confirmFieldData,
  reportDiscrepancy,
  resolveIncident,
  submitMilestone,
  undoMilestone,
  unconfirmFieldData,
} from "@/lib/trips/actions";
import { stepInfo } from "@/lib/trips/shared";
import { useAction } from "@/lib/use-action";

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
  const { pending, error, run } = useAction();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => addNote(tripId, body), () => setBody(""));
      }}
    >
      <Label htmlFor="note">Thêm ghi chú</Label>
      <div className="flex gap-2">
        <Input id="note" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Thêm ghi chú cho các bộ phận khác" maxLength={2000} />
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
  copyText: string;
};

/** Xác nhận / hủy xác nhận / báo sai lệch dữ liệu tài xế nhập từ hiện trường. */
export function FieldDataActions({ tripId, confirmed, ready, defaultTareKg, copyText }: FieldDataProps) {
  const [tare, setTare] = useState(defaultTareKg ? String(defaultTareKg) : "");
  const [reporting, setReporting] = useState(false);
  const [detail, setDetail] = useState("");
  const { pending, error, run } = useAction();

  if (confirmed) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <CopyButton text={copyText} label="Sao chép để lập SI, VGM" variant="default" />
          <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => unconfirmFieldData(tripId))}>
            Hủy xác nhận
          </Button>
        </div>
        <ErrorText error={error} />
      </div>
    );
  }
  if (!ready) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="tare">Trọng lượng vỏ container (kg)</Label>
        <Input id="tare" inputMode="numeric" value={tare} onChange={(event) => setTare(event.target.value.replace(/\D/g, ""))} className="max-w-40" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => run(() => confirmFieldData(tripId, tare ? Number(tare) : null))}>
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
