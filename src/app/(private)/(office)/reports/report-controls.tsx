"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { nativeSelectClass } from "@/components/ui/native-select";
import { ROUTES } from "@/config/routes";
import { cn } from "@/lib/utils";
import { downloadXlsx, type Cell } from "@/lib/xlsx";

type Props = {
  periods: { key: string; label: string }[];
  current: string;
  /** Bảng số liệu để xuất ra Excel: dòng đầu là tiêu đề cột. */
  rows: Cell[][];
  fileName: string;
  sheetName: string;
};

/** Chọn kỳ báo cáo (tháng hoặc quý) và xuất bảng so sánh ra file Excel. */
export function ReportControls({ periods, current, rows, fileName, sheetName }: Props) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <label htmlFor="period" className="text-sm text-muted-foreground">
        Kỳ báo cáo
      </label>
      <select
        id="period"
        value={current}
        onChange={(event) => router.push(`${ROUTES.reports}?ky=${encodeURIComponent(event.target.value)}`)}
        className={cn(nativeSelectClass, "h-10 w-auto")}
      >
        {periods.map((period) => (
          <option key={period.key} value={period.key}>
            {period.label}
          </option>
        ))}
      </select>
      <Button
        type="button"
        variant="outline"
        className="h-10"
        disabled={rows.length <= 1}
        onClick={() => downloadXlsx(fileName, sheetName, rows, [26, 12, 20, 22, 20, 26, 12, 22, 22])}
      >
        Xuất Excel
      </Button>
    </div>
  );
}
