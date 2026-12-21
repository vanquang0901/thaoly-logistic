"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uploadFile } from "@/lib/cloudinary/upload";
import { validateFile } from "@/lib/cloudinary/upload-kinds";
import { clearIncident, reportIncident, respondToTrip, submitMilestone, undoMilestone, type ActionResult } from "@/lib/trips/actions";
import { deleteQueuedMilestone, loadQueuedMilestone, saveQueuedMilestone, type QueuedMilestone } from "@/lib/trips/offline-queue";
import {
  DOCUMENT_LABELS,
  INCIDENT_REASONS,
  STEPS,
  fmtTime,
  normalizeContainerNo,
  stepInfo,
  type Photo,
  type TripDocument,
} from "@/lib/trips/shared";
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
  /** Mốc vừa ghi nhận do chính tài xế này cập nhật (không phải tài xế trước hay văn phòng cập nhật thay). */
  lastStepIsMine: boolean;
  /** Văn phòng đã xác nhận dữ liệu: tài xế không tự sửa mốc 1 và 3 được nữa. */
  locked: boolean;
  /** Giờ văn phòng xác nhận dữ liệu, ví dụ "10:52". */
  lockedAt: string | null;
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

/** Ảnh hiện trường phải vừa chụp bằng camera: ảnh có sẵn trong máy (cũ hơn mức này) bị từ chối. */
const PHOTO_MAX_AGE_MS = 5 * 60_000;

/**
 * Gửi về văn phòng một mốc đã lưu tạm trên máy: tải ảnh lên trước (nếu lúc bấm chưa tải được), rồi ghi mốc
 * với giờ tài xế đã bấm. Ném lỗi khi chưa có sóng.
 */
async function sendQueued(item: QueuedMilestone): Promise<ActionResult> {
  let photo = item.photo;
  if (!photo && item.photoFile) {
    const uploaded = await uploadFile(item.photoFile, "image");
    photo = { url: uploaded.url, publicId: uploaded.publicId, takenAt: item.photoTakenAt };
    // Ghi nhớ ảnh đã tải xong, để lần thử sau không phải tải lại.
    await saveQueuedMilestone({ ...item, photo, photoFile: null }).catch(() => undefined);
  }
  return submitMilestone(item.tripId, {
    step: item.step,
    containerNo: item.containerNo,
    sealNo: item.sealNo,
    cargoWeightKg: item.cargoWeightKg,
    photos: photo ? [photo] : [],
    lat: item.lat,
    lng: item.lng,
    occurredAt: item.occurredAt,
  });
}

type QueueState = { item: QueuedMilestone | null; sending: boolean; sent: boolean; error: string | null };
const EMPTY_QUEUE: QueueState = { item: null, sending: false, sent: false, error: null };

/** Mốc đang lưu tạm trên máy của chuyến này: tự gửi khi mở lại trang hoặc khi có sóng trở lại. */
function useQueuedMilestone(tripId: string, nextStep: number) {
  const router = useRouter();
  const [state, setState] = useState<QueueState>(EMPTY_QUEUE);
  const busy = useRef(false);

  const attempt = useCallback(
    async (item: QueuedMilestone) => {
      if (busy.current) return;
      busy.current = true;
      setState({ item, sending: true, sent: false, error: null });
      try {
        const result = await sendQueued(item);
        if (result.error) {
          setState({ item, sending: false, sent: false, error: result.error });
        } else {
          await deleteQueuedMilestone(item.tripId);
          setState({ item, sending: false, sent: true, error: null });
        }
        // Tải lại trạng thái chuyến: nếu mốc đã được ghi nhận, màn hình chuyển sang mốc kế tiếp.
        router.refresh();
      } catch {
        setState({
          item,
          sending: false,
          sent: false,
          error: navigator.onLine ? "Chưa gửi được về văn phòng. Máy sẽ thử lại, hoặc anh bấm Gửi lại ngay." : null,
        });
      } finally {
        busy.current = false;
      }
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    void loadQueuedMilestone(tripId).then((item) => {
      if (!active || !item) return;
      // Mốc lưu tạm đã được ghi nhận từ trước (hoặc chuyến đã đổi): bỏ bản lưu.
      if (item.step !== nextStep) return void deleteQueuedMilestone(tripId);
      if (navigator.onLine) void attempt(item);
      else setState({ item, sending: false, sent: false, error: null });
    });
    return () => {
      active = false;
    };
  }, [tripId, nextStep, attempt]);

  const waiting = state.sent ? null : state.item;
  useEffect(() => {
    if (!waiting) return;
    const onOnline = () => void attempt(waiting);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [waiting, attempt]);

  async function enqueue(item: QueuedMilestone): Promise<ActionResult> {
    try {
      await saveQueuedMilestone(item);
    } catch {
      return { error: "Máy không lưu tạm được mốc này. Anh giữ nguyên màn hình và bấm xác nhận lại khi có sóng." };
    }
    if (navigator.onLine) void attempt(item);
    else setState({ item, sending: false, sent: false, error: null });
    return { ok: true };
  }

  async function discard() {
    await deleteQueuedMilestone(tripId);
    setState(EMPTY_QUEUE);
  }

  return { ...state, enqueue, discard, retry: () => (state.item ? void attempt(state.item) : undefined) };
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
      {trip.step > 0 && (
        <p className="rounded-xl bg-muted p-3 text-sm">
          Chuyến này anh nhận lại từ tài xế khác. Đã có {trip.step}/5 mốc được cập nhật, anh làm tiếp từ mốc {trip.step + 1}: {stepInfo(trip.step + 1).name}.
        </p>
      )}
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
  /** Ảnh đã chụp nhưng chưa tải lên được vì mất sóng: giữ trên máy, gửi cùng lúc với mốc. */
  const [photoFile, setPhotoFile] = useState<{ file: File; takenAt: string } | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { pending, error, run, clearError } = useAction();
  const queue = useQueuedMilestone(trip.id, next);

  const needsPhoto = uploadsEnabled && !!info.photoLabel;
  const lockedStep = trip.locked && (trip.step === 1 || trip.step === 3);
  const canUndo = trip.step >= 1 && !lockedStep && trip.lastStepIsMine;
  const hasPhoto = photos.length > 0 || photoFile !== null;

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    const invalid = validateFile(file, "image");
    if (invalid) return setLocalError(invalid);
    // Ảnh phải vừa chụp bằng camera, không lấy ảnh có sẵn trong máy.
    if (Date.now() - file.lastModified > PHOTO_MAX_AGE_MS) {
      return setLocalError("Ảnh này có sẵn trong máy, không dùng được. Anh chụp trực tiếp bằng camera.");
    }
    const takenAt = new Date().toISOString();
    setLocalError(null);
    setPhotos([]);
    setPhotoFile(null);
    if (!navigator.onLine) return setPhotoFile({ file, takenAt });

    setUploadPercent(0);
    try {
      const uploaded = await uploadFile(file, "image", { onProgress: setUploadPercent });
      setPhotos([{ url: uploaded.url, publicId: uploaded.publicId, takenAt }]);
    } catch (uploadError) {
      // Mất sóng giữa chừng: giữ ảnh trên máy. Lỗi khác thì báo để tài xế chụp lại.
      if (!navigator.onLine) setPhotoFile({ file, takenAt });
      else setLocalError(uploadError instanceof Error ? uploadError.message : "Không tải được ảnh. Anh thử chụp lại.");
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
    if (needsPhoto && !hasPhoto) return setLocalError("Anh cần chụp ảnh trước khi xác nhận.");
    setLocalError(null);

    // Giờ ghi nhận của mốc là giờ anh bấm nút, kể cả khi máy gửi sau.
    const occurredAt = new Date().toISOString();
    run(async () => {
      const position = await getPosition();
      const fields = {
        step: next,
        containerNo,
        sealNo,
        cargoWeightKg: weight ? Number(weight) : undefined,
        lat: position?.lat,
        lng: position?.lng,
      };
      const queued: QueuedMilestone = {
        tripId: trip.id,
        ...fields,
        photo: photos[0] ?? null,
        photoFile: photoFile?.file ?? null,
        photoTakenAt: photoFile?.takenAt,
        occurredAt,
      };
      // Mất sóng, hoặc ảnh còn nằm trên máy: lưu tạm, máy tự gửi khi có sóng.
      if (!navigator.onLine || photoFile) return queue.enqueue(queued);
      try {
        return await submitMilestone(trip.id, { ...fields, photos });
      } catch {
        return queue.enqueue(queued);
      }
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
          {canUndo && !queue.item && (
            <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => run(() => undoMilestone(trip.id))}>
              Sửa lại
            </Button>
          )}
          {lockedStep && <span className="shrink-0 rounded-full border bg-background px-3 py-1 text-xs font-medium">Đã khóa</span>}
        </div>
      )}
      {lockedStep && (
        <p className="text-sm text-muted-foreground">
          Văn phòng đã xác nhận {trip.step === 1 ? "số container" : "số seal và trọng lượng"}
          {trip.lockedAt ? ` lúc ${trip.lockedAt}` : ""}. Cần sửa, anh bấm Gọi văn phòng.
        </p>
      )}

      {queue.item ? (
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-warning bg-warning-soft p-4" role="status" aria-labelledby="queued-title">
          <div>
            <p className="text-xs font-medium tracking-wide text-warning">ĐÃ LƯU TRÊN MÁY · BƯỚC {queue.item.step}/5</p>
            <h2 id="queued-title" className="text-lg font-semibold">
              {stepInfo(queue.item.step).name}
            </h2>
          </div>
          <p className="text-sm">
            Anh đã bấm xác nhận lúc {fmtTime(queue.item.occurredAt)}.{" "}
            {queue.sent
              ? "Đã gửi về văn phòng."
              : queue.sending
                ? "Đang gửi về văn phòng…"
                : "Đang mất sóng nên chưa gửi được. Máy tự gửi khi có sóng, giờ ghi nhận vẫn là giờ anh bấm."}
          </p>
          {!queue.sent && <p className="text-xs text-warning">Anh đừng đăng xuất hoặc xóa dữ liệu trình duyệt trước khi mốc được gửi.</p>}
          <ErrorText error={queue.error} />
          {!queue.sent && !queue.sending && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-11" onClick={queue.retry}>
                Gửi lại ngay
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => {
                  if (window.confirm("Bỏ mốc đã lưu trên máy để nhập lại?")) void queue.discard();
                }}
              >
                Bỏ và nhập lại
              </Button>
            </div>
          )}
        </section>
      ) : (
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
              className={cn("h-12", hasPhoto ? "border-success bg-success-soft text-success hover:bg-success-soft" : "border-dashed border-[#5b6b80] bg-background text-primary")}
              disabled={uploadPercent !== null}
              onClick={() => fileInput.current?.click()}
            >
              {uploadPercent !== null
                ? `Đang tải ảnh… ${uploadPercent}%`
                : hasPhoto
                  ? "Đã chụp 1 ảnh · Bấm để chụp lại"
                  : info.photoLabel}
            </Button>
            <p className="text-xs text-muted-foreground">
              {next === 1 && "Chụp cả cửa container để thấy số container, TARE và MAX GROSS. "}
              Chụp trực tiếp bằng camera, thấy rõ chữ số và đủ sáng. Ứng dụng không cho chọn ảnh có sẵn trong máy.
              {photoFile && " Ảnh đang giữ trên máy vì mất sóng, sẽ gửi cùng lúc với mốc."}
            </p>
          </>
        )}

        <ErrorText error={localError ?? error} />

        <Button type="button" size="lg" className="h-12 text-base" disabled={pending || uploadPercent !== null} onClick={confirm}>
          {pending ? "Đang gửi…" : `Xác nhận: ${info.name}`}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Giờ và vị trí được tự ghi lại khi anh bấm xác nhận. Mất sóng vẫn bấm được, máy tự gửi khi có sóng.
        </p>
      </section>
      )}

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
