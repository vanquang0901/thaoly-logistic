import { cn } from "@/lib/utils";
import type { StatusTone } from "@/lib/trips/status";

const TONE_CLASSES: Record<StatusTone, string> = {
  bad: "bg-danger-soft text-destructive",
  warn: "bg-warning-soft text-warning",
  info: "bg-info-soft text-primary",
  ok: "bg-success-soft text-success",
  idle: "bg-muted text-[#475467]",
};

/** Nhãn trạng thái của chuyến, màu theo mức độ cần chú ý. */
export function StatusBadge({ tone, children, className }: { tone: StatusTone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", TONE_CLASSES[tone], className)}>
      {children}
    </span>
  );
}

/** Thanh tiến độ 5 mốc: lấy rỗng, đến kho, đóng hàng xong, rời kho, hạ bãi. */
export function StepBar({ step, tone = "info" }: { step: number; tone?: StatusTone }) {
  const fill = tone === "bad" ? "bg-destructive" : tone === "warn" ? "bg-warning" : tone === "ok" ? "bg-success" : "bg-primary";
  return (
    <div className="flex w-28 gap-1" role="img" aria-label={`Đã qua ${step} trên 5 mốc`}>
      {[1, 2, 3, 4, 5].map((index) => (
        <span key={index} className={cn("h-1.5 flex-1 rounded-full", index <= step ? fill : "bg-[#dde3ec]")} />
      ))}
    </div>
  );
}
