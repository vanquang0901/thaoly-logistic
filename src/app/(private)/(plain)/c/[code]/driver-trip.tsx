"use client";

import { useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uploadFile } from "@/lib/cloudinary/upload";
import { clearIncident, reportIncident, respondToTrip, submitMilestone, undoMilestone } from "@/lib/trips/actions";
import { DOCUMENT_LABELS, INCIDENT_REASONS, STEPS, normalizeContainerNo, stepInfo, type Photo, type TripDocument } from "@/lib/trips/shared";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

export type DriverTripData = {
  id: string;
  job: string;
  subtitle: string;
  status: string;
  /** Số mốc đã ghi nhận (0–5). */
  step: number;
  pickupPlace: string;
  pickupAt: string;
  warehouse: string;
  port: string;
  cutoffAt: string;
  vehicle: string;
  note: string | null;
  bookingNo: string | null;
  shippingLine: string | null;
  containerType: string;
  /** Văn phòng đã xác nhận dữ liệu: tài xế không tự sửa mốc 1 và 3 được nữa. */
  locked: boolean;
  /** Giờ ghi nhận của từng mốc, `null` nếu chưa có. */
  times: (string | null)[];
  incident: { reason: string; at: string } | null;
  documents: Pick<TripDocument, "id" | "kind" | "url">[];
};

type Props = { trip: DriverTripData; uploadsEnabled: boolean; officePhone: string };

/** Lấy vị trí xe lúc bấm xác nhận. Không có quyền hoặc quá 6 giây thì bỏ qua, không chặn tài xế. */
function getPosition(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 60000 },
    );
  });
}

export function DriverTrip({ trip, uploadsEnabled, officePhone }: Props) {
  const [showDocs, setShowDocs] = useState(false);
  const completed = trip.status === "completed";

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Chuyến {trip.job}</h1>
          <p className="text-sm text-muted-foreground">{trip.subtitle}</p>
        </div>
        <Button type="button" variant="outline" className="h-11" aria-expanded={showDocs} onClick={() => setShowDocs(!showDocs)}>
          {showDocs ? "Quay lại chuyến" : "Giấy tờ"}
        </Button>
      </header>

      {showDocs ? (
        <Documents trip={trip} />
      ) : trip.status === "assigned" ? (
        <AcceptTrip trip={trip} onShowDocs={() => setShowDocs(true)} />
      ) : completed ? (
        <Completed trip={trip} />
      ) : (
        <ActiveTrip key={`${trip.step}-${trip.incident?.at ?? ""}`} trip={trip} uploadsEnabled={uploadsEnabled} />
      )}

      {officePhone && (
        <Button asChild variant="outline" size="lg" className="h-12">
          <a href={`tel:${officePhone}`}>Gọi văn phòng</a>
        </Button>
      )}
    </div>
  );
}

function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

function Summary({ trip, full = false }: { trip: DriverTripData; full?: boolean }) {
  const rows: [string, string, string?][] = [
    ["Lấy rỗng", trip.pickupPlace, full ? trip.pickupAt : undefined],
    ["Đóng hàng", trip.warehouse],
    ["Hạ bãi", `Cảng ${trip.port}`],
    ["Cắt máng", trip.cutoffAt],
  ];
  if (full) {
    rows.push(["Xe", trip.vehicle]);
    if (trip.note) rows.push(["Ghi chú", trip.note]);
  }
  return (
    <dl className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
      {rows.map(([label, value, extra]) => (
        <div key={label} className="flex gap-3">
          <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
          <dd className="font-medium">
            {value}
            {extra && <span className="block font-normal text-muted-foreground">{extra}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-5 gap-1 text-center text-xs" aria-label={`Đã xong ${step} trên 5 mốc`}>
      {STEPS.map((item) => {
        const done = item.step <= step;
        const current = item.step === step + 1;
        return (
          <li key={item.step} className="flex flex-col items-center gap-1" aria-current={current ? "step" : undefined}>
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-full font-semibold",
                done ? "bg-success text-white" : current ? "bg-primary text-white" : "border-2 border-[#8a97a8] text-[#475467]",
              )}
            >
              {done ? "✓" : item.step}
            </span>
            <span className={cn(current ? "font-medium" : "text-muted-foreground")}>{item.short}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** TX02: xem thông tin chuyến mới rồi nhận hoặc từ chối. */
function AcceptTrip({ trip, onShowDocs }: { trip: DriverTripData; onShowDocs: () => void }) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-medium">Chuyến mới của bạn</h2>
      <Summary trip={trip} full />
      {trip.documents.length > 0 && (
        <Button type="button" variant="outline" className="h-11" onClick={onShowDocs}>
          Xem {trip.documents.length} file giấy tờ
        </Button>
      )}
      <ErrorText error={error} />
      <Button type="button" size="lg" className="h-12" disabled={pending} onClick={() => run(() => respondToTrip(trip.id, true))}>
        Nhận chuyến
      </Button>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-12"
        disabled={pending}
        onClick={() => {
          if (window.confirm("Anh chắc chắn không chạy chuyến này? Văn phòng sẽ giao cho tài xế khác.")) run(() => respondToTrip(trip.id, false));
        }}
      >
        Tôi không chạy chuyến này
      </Button>
      <div className="rounded-xl border p-4 text-sm">
        <h3 className="font-medium">Trong chuyến, anh sẽ cập nhật 5 mốc</h3>
        <ol className="mt-2 flex flex-col gap-1 text-muted-foreground">
          {STEPS.map((item) => (
            <li key={item.step}>
              {item.step}. {item.task}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** TX02b: giấy tờ trình cho nhân viên depot. */
function Documents({ trip }: { trip: DriverTripData }) {
  const rows = [
    ["Số booking", trip.bookingNo ?? "–"],
    ["Hãng tàu", trip.shippingLine ?? "–"],
    ["Container", `1 x ${trip.containerType}`],
    ["Lấy rỗng", trip.pickupPlace],
  ];
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-medium">Giấy tờ lấy rỗng · trình cho nhân viên depot</h2>
      <dl className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
            <dd className="text-base font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="text-sm font-medium">File văn phòng gửi kèm ({trip.documents.length})</h3>
      {trip.documents.length === 0 && <p className="text-sm text-muted-foreground">Chuyến này không có file đính kèm.</p>}
      {trip.documents.map((document) => (
        <div key={document.id} className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
          <span className="font-medium">{DOCUMENT_LABELS[document.kind]}</span>
          <Button asChild variant="outline" className="h-11">
            <a href={document.url} target="_blank" rel="noreferrer">
              Mở
            </a>
          </Button>
        </div>
      ))}
      <p className="text-sm text-muted-foreground">Nếu depot yêu cầu bản giấy hoặc giấy tờ khác, anh gọi văn phòng để được hỗ trợ.</p>
    </div>
  );
}

/** TX03–TX08, TX10, TX11: cập nhật từng mốc, sửa mốc vừa ghi và báo sự cố. */
function ActiveTrip({ trip, uploadsEnabled }: { trip: DriverTripData; uploadsEnabled: boolean }) {
  const next = trip.step + 1;
  const info = stepInfo(next);
  const [containerNo, setContainerNo] = useState("");
  const [sealNo, setSealNo] = useState("");
  const [weight, setWeight] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { pending, error, run, clearError } = useAction();

  const needsPhoto = uploadsEnabled && !!info.photoLabel;
  const canUndo = trip.step >= 1 && !(trip.locked && (trip.step === 1 || trip.step === 3));

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setLocalError(null);
    setUploadPercent(0);
    try {
      const uploaded = await uploadFile(file, "image", { onProgress: setUploadPercent });
      setPhotos([{ url: uploaded.url, publicId: uploaded.publicId }]);
    } catch (uploadError) {
      setLocalError(uploadError instanceof Error ? uploadError.message : "Không tải được ảnh. Anh thử chụp lại.");
    } finally {
      setUploadPercent(null);
    }
  }

  function confirm() {
    clearError();
    // Báo lỗi nhập ngay trên máy, trước khi gửi lên văn phòng.
    if (next === 1 && !normalizeContainerNo(containerNo)) {
      return setLocalError("Số container chưa đủ: cần 4 chữ cái và 7 chữ số. Anh xem lại số in trên cửa container.");
    }
    if (next === 3 && sealNo.trim().length < 3) return setLocalError("Anh nhập số in trên seal.");
    if (next === 3 && !(Number(weight) > 0)) return setLocalError("Anh nhập trọng lượng hàng (kg), ví dụ 18450.");
    if (needsPhoto && photos.length === 0) return setLocalError("Anh cần chụp ảnh trước khi xác nhận.");
    setLocalError(null);

    run(async () => {
      const position = await getPosition();
      return submitMilestone(trip.id, {
        step: next,
        containerNo,
        sealNo,
        cargoWeightKg: weight ? Number(weight) : undefined,
        photos,
        lat: position?.lat,
        lng: position?.lng,
      });
    });
  }

  function pickIssue(reason: (typeof INCIDENT_REASONS)[number]) {
    setIssueOpen(false);
    run(async () => {
      const position = await getPosition();
      return reportIncident(trip.id, { reason, lat: position?.lat, lng: position?.lng });
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {trip.incident && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col gap-3">
            <p>
              <span className="font-medium">Đã báo sự cố: {trip.incident.reason}</span> lúc {trip.incident.at}. Văn phòng đã nhận và sẽ gọi lại cho anh.
            </p>
            <Button type="button" variant="outline" className="h-11 w-fit" disabled={pending} onClick={() => run(() => clearIncident(trip.id))}>
              Sự cố đã hết, tiếp tục chuyến
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Summary trip={trip} />
      <Stepper step={trip.step} />

      {trip.step >= 1 && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-muted p-3 text-sm">
          <span>
            Vừa ghi nhận: <span className="font-medium">{stepInfo(trip.step).short}</span> · {trip.times[trip.step - 1]}
          </span>
          {canUndo && (
            <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => run(() => undoMilestone(trip.id))}>
              Sửa lại
            </Button>
          )}
        </div>
      )}

      <section className="flex flex-col gap-4 rounded-2xl border-2 border-primary bg-card p-4" aria-labelledby="task-title">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground">VIỆC CẦN LÀM · BƯỚC {next}/5</p>
          <h2 id="task-title" className="text-lg font-semibold">
            {info.name}
          </h2>
        </div>

        {next === 1 && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="container-no">Số container</Label>
            <Input
              id="container-no"
              value={containerNo}
              onChange={(event) => setContainerNo(event.target.value.toUpperCase())}
              placeholder="VD: MSKU 7723190"
              autoCapitalize="characters"
              autoComplete="off"
              aria-describedby="container-hint"
              className="h-12 text-base"
            />
            <p id="container-hint" className="text-xs text-muted-foreground">
              Gồm 4 chữ cái và 7 chữ số, in trên cửa container
            </p>
          </div>
        )}
        {next === 2 && (
          <p className="text-sm text-muted-foreground">
            Khi xe đã vào kho khách hàng và chờ đóng hàng, anh bấm nút xác nhận bên dưới. Không cần nhập gì thêm.
          </p>
        )}
        {next === 3 && (
          <>
            <div className="flex flex-col gap-2">
              <Label htmlFor="seal-no">Số seal</Label>
              <Input id="seal-no" value={sealNo} onChange={(event) => setSealNo(event.target.value)} placeholder="Nhập số in trên seal" autoComplete="off" className="h-12 text-base" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="weight">Trọng lượng hàng (kg)</Label>
              <Input
                id="weight"
                inputMode="numeric"
                value={weight}
                onChange={(event) => setWeight(event.target.value.replace(/\D/g, ""))}
                placeholder="VD: 18450"
                autoComplete="off"
                className="h-12 text-base"
              />
            </div>
          </>
        )}
        {next === 4 && (
          <p className="text-sm text-muted-foreground">
            Khi xe đã rời kho và bắt đầu chạy ra cảng, anh bấm nút xác nhận bên dưới. Không cần nhập gì thêm.
          </p>
        )}
        {next === 5 && (
          <p className="text-sm text-muted-foreground">Sau khi hạ container tại cảng, anh chụp phiếu giao nhận container rồi bấm xác nhận.</p>
        )}

        {needsPhoto && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                void onPhoto(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="outline"
              className={cn("h-12", photos.length > 0 ? "border-success bg-success-soft text-success hover:bg-success-soft" : "border-dashed border-[#5b6b80] bg-background text-primary")}
              disabled={uploadPercent !== null}
              onClick={() => fileInput.current?.click()}
            >
              {uploadPercent !== null
                ? `Đang tải ảnh… ${uploadPercent}%`
                : photos.length > 0
                  ? "Đã chụp 1 ảnh · Bấm để chụp lại"
                  : info.photoLabel}
            </Button>
          </>
        )}

        <ErrorText error={localError ?? error} />

        <Button type="button" size="lg" className="h-12 text-base" disabled={pending || uploadPercent !== null} onClick={confirm}>
          {pending ? "Đang gửi…" : `Xác nhận: ${info.name}`}
        </Button>
        <p className="text-center text-xs text-muted-foreground">Giờ và vị trí xe được tự ghi lại khi anh bấm xác nhận</p>
      </section>

      {issueOpen && (
        <div className="flex flex-col gap-2 rounded-xl border p-4">
          <h2 className="font-medium">Anh đang gặp sự cố gì?</h2>
          {INCIDENT_REASONS.map((reason) => (
            <Button key={reason} type="button" variant="outline" className="h-12 justify-start" disabled={pending} onClick={() => pickIssue(reason)}>
              {reason}
            </Button>
          ))}
        </div>
      )}
      {!trip.incident && (
        <Button type="button" variant="outline" size="lg" className="h-12" aria-expanded={issueOpen} onClick={() => setIssueOpen(!issueOpen)}>
          {issueOpen ? "Đóng" : "Báo sự cố"}
        </Button>
      )}
    </div>
  );
}

/** TX09: chuyến đã hoàn tất. */
function Completed({ trip }: { trip: DriverTripData }) {
  return (
    <div className="flex flex-col gap-4">
      <Stepper step={5} />
      <div className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Chuyến đã hoàn tất</h2>
        <p className="text-sm text-muted-foreground">Cả 5 mốc đã được ghi nhận. Cảm ơn anh.</p>
        <ol className="mt-3 flex flex-col gap-2 text-sm">
          {STEPS.map((item, index) => (
            <li key={item.step} className="flex justify-between gap-3">
              <span>{item.name}</span>
              <span className="text-muted-foreground tabular-nums">{trip.times[index]}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-sm text-muted-foreground">Link này sẽ tự hết hạn. Nếu cần sửa thông tin, anh gọi văn phòng.</p>
    </div>
  );
}
