import type { Metadata } from "next";
import { Suspense } from "react";

import { StatusBadge } from "@/components/trips/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth/dal";
import { requestNow } from "@/lib/time";
import { listReportTrips } from "@/lib/trips/queries";
import {
  CARRIER_GROUP_LABELS,
  MAIN_CARRIER_BEFORE_CUTOFF,
  MAIN_CARRIER_FULL_UPDATES,
  MIN_TRIPS_FOR_GROUPING,
  buildReport,
  pickPeriod,
  reportPeriods,
  type CarrierReport,
} from "@/lib/trips/report";
import { cn } from "@/lib/utils";
import type { Cell } from "@/lib/xlsx";

import { ReportControls } from "./report-controls";

export const metadata: Metadata = { title: "Báo cáo nhà xe" };

/** Màu của từng nhà xe trên bảng và biểu đồ (theo thứ tự số chuyến giảm dần). */
const SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#8e5bd9", "#d9a400", "#d6457f"];
/** Biểu đồ chỉ vẽ các nhà xe nhiều chuyến nhất; bảng liệt kê đủ. */
const CHART_CARRIERS = SERIES_COLORS.length;

export default function ReportsPage({ searchParams }: { searchParams: Promise<{ ky?: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem]" />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

const pct = (value: number | null) => (value === null ? "–" : `${value}%`);
const minutes = (value: number | null) => (value === null ? "Không trễ" : `${value} phút`);

async function Reports({ searchParams }: { searchParams: Promise<{ ky?: string }> }) {
  await requirePermission("reports.view");
  const now = await requestNow();
  const periods = reportPeriods(now);
  const period = pickPeriod(periods, (await searchParams).ky);
  const report = buildReport(await listReportTrips(period.from, period.to), now);
  const { carriers, total } = report;
  const running = total.trips - total.ended;

  // Kết quả tốt nhất của mỗi chỉ số (chỉ tô khi có từ 2 nhà xe trở lên để so sánh).
  const compare = carriers.filter((row) => row.ended > 0);
  const best = {
    fullRate: Math.max(...compare.map((row) => row.fullRate ?? -1)),
    leftOnTimeRate: Math.max(...compare.map((row) => row.leftOnTimeRate ?? -1)),
    beforeCutoffRate: Math.max(...compare.map((row) => row.beforeCutoffRate ?? -1)),
    incidents: Math.min(...carriers.map((row) => row.incidents)),
    avgLateMinutes: Math.min(...compare.map((row) => row.avgLateMinutes ?? 0)),
  };
  const highlight = compare.length >= 2;
  const good = (isBest: boolean) => (highlight && isBest ? "font-bold text-success" : undefined);

  const sheet: Cell[][] = [
    [
      "Nhà xe",
      "Số chuyến",
      "Chuyến đã kết thúc",
      "Cập nhật đủ 5 mốc (%)",
      "Rời kho đúng hạn (%)",
      "Hạ bãi trước giờ cắt máng (%)",
      "Số sự cố",
      "Trễ trung bình (phút)",
      "Gợi ý phân nhóm",
    ],
    ...carriers.map((row): Cell[] => [
      row.carrier,
      row.trips,
      row.ended,
      row.fullRate,
      row.leftOnTimeRate,
      row.beforeCutoffRate,
      row.incidents,
      row.avgLateMinutes ?? 0,
      CARRIER_GROUP_LABELS[row.group],
    ]),
    ["Tất cả nhà xe", total.trips, total.ended, total.fullRate, total.leftOnTimeRate, total.beforeCutoffRate, total.incidents, total.avgLateMinutes ?? 0, null],
  ];

  const charted = carriers.slice(0, CHART_CARRIERS);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Báo cáo nhà xe</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Tổng hợp tự động từ thời gian của 5 mốc trên từng chuyến · tính theo giờ cắt máng trong kỳ</p>
        </div>
        <ReportControls
          periods={periods.map(({ key, label }) => ({ key, label }))}
          current={period.key}
          rows={carriers.length ? sheet : []}
          fileName={`bao-cao-nha-xe-${period.key}.xlsx`}
          sheetName={period.label}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Tổng số chuyến" value={String(total.trips)} note={`của ${carriers.length} nhà xe${running > 0 ? ` · ${running} chuyến đang chạy` : ""}`} />
        <Tile label="Cập nhật đủ 5 mốc" value={pct(total.fullRate)} note={`${total.full} trên ${total.ended} chuyến đã kết thúc`} />
        <Tile
          label="Hạ bãi trước giờ cắt máng"
          value={pct(total.beforeCutoffRate)}
          note={`${total.beforeCutoff} trên ${total.ended} chuyến đã kết thúc`}
          valueClass="text-success"
        />
        <Tile
          label="Sự cố tài xế báo"
          value={String(total.incidents)}
          note={report.topIncident ? `nhiều nhất: ${report.topIncident.reason.toLocaleLowerCase("vi")} (${report.topIncident.count})` : "không có sự cố trong kỳ"}
          valueClass={total.incidents > 0 ? "text-destructive" : undefined}
        />
      </div>

      {carriers.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Không có chuyến nào có giờ cắt máng trong {period.label.toLocaleLowerCase("vi")}. Chọn kỳ khác để xem báo cáo.
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Bảng so sánh chỉ số theo nhà xe</h2>
              </CardTitle>
              <CardDescription>
                {period.label}
                {highlight && " · số in đậm màu xanh là kết quả tốt nhất của mỗi chỉ số"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table className="min-w-[60rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Nhà xe</TableHead>
                    <TableHead className="text-right">Số chuyến</TableHead>
                    <TableHead className="text-right">Cập nhật đủ 5 mốc</TableHead>
                    <TableHead className="text-right">Rời kho đúng hạn</TableHead>
                    <TableHead className="text-right">Hạ bãi trước giờ cắt máng</TableHead>
                    <TableHead className="text-right">Số sự cố</TableHead>
                    <TableHead className="text-right">Trễ trung bình</TableHead>
                    <TableHead>Gợi ý phân nhóm</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {carriers.map((row, index) => (
                    <TableRow key={row.carrier}>
                      <TableHead scope="row" className="font-medium text-foreground">
                        <span className="flex items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-[3px]"
                            style={{ background: index < CHART_CARRIERS ? SERIES_COLORS[index] : "#98a2b3" }}
                            aria-hidden="true"
                          />
                          {row.carrier}
                        </span>
                      </TableHead>
                      <TableCell className="text-right tabular-nums">{row.trips}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", good(row.fullRate === best.fullRate))}>{pct(row.fullRate)}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", good(row.leftOnTimeRate === best.leftOnTimeRate))}>{pct(row.leftOnTimeRate)}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", good(row.beforeCutoffRate === best.beforeCutoffRate))}>
                        {pct(row.beforeCutoffRate)}
                      </TableCell>
                      <TableCell className={cn("text-right tabular-nums", good(row.incidents === best.incidents))}>{row.incidents}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", good(row.ended > 0 && (row.avgLateMinutes ?? 0) === best.avgLateMinutes))}>
                        {row.ended > 0 ? minutes(row.avgLateMinutes) : "–"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={row.group === "main" ? "ok" : row.group === "backup" ? "warn" : "idle"}>{CARRIER_GROUP_LABELS[row.group]}</StatusBadge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="mt-4 text-xs text-muted-foreground">
                Các tỷ lệ tính trên chuyến đã kết thúc (đã hạ bãi hoặc đã qua giờ cắt máng), không tính chuyến đã hủy. Cập nhật đủ 5 mốc: tài xế tự cập nhật cả 5
                mốc, không tính mốc văn phòng cập nhật thay. Trễ trung bình: số phút rời kho sau giờ rời kho chậm nhất, tính trên các chuyến rời kho trễ. Gợi ý Nhà
                xe chính khi có từ {MIN_TRIPS_FOR_GROUPING} chuyến đã kết thúc, hạ bãi trước giờ cắt máng từ {MAIN_CARRIER_BEFORE_CUTOFF}% và cập nhật đủ 5 mốc từ{" "}
                {MAIN_CARRIER_FULL_UPDATES}%.
              </p>
            </CardContent>
          </Card>

          <div className="grid items-start gap-4 xl:grid-cols-[3fr_2fr]">
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>So sánh mức độ đúng tiến độ</h2>
                </CardTitle>
                <CardDescription>
                  Ba tỷ lệ chính của từng nhà xe · đơn vị: %
                  {carriers.length > charted.length && ` · ${charted.length} nhà xe nhiều chuyến nhất`}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Legend carriers={charted} />
                <RateChart carriers={charted} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Sự cố và thời gian trễ</h2>
                </CardTitle>
                <CardDescription>Số càng thấp càng tốt</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <Bars title="Số sự cố tài xế báo trong kỳ (lần)" carriers={charted} value={(row) => row.incidents} format={(value) => `${value} lần`} />
                <Bars
                  title="Thời gian trễ trung bình khi rời kho sau hạn (phút)"
                  carriers={charted}
                  value={(row) => row.avgLateMinutes ?? 0}
                  format={(value) => `${value} phút`}
                />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, note, valueClass }: { label: string; value: string; note: string; valueClass?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-3xl font-bold tabular-nums", valueClass)}>{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function Legend({ carriers }: { carriers: CarrierReport[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-[#344054]">
      {carriers.map((row, index) => (
        <li key={row.carrier} className="flex items-center gap-1.5">
          <span className="size-3 rounded-[3px]" style={{ background: SERIES_COLORS[index] }} aria-hidden="true" />
          {row.carrier}
        </li>
      ))}
    </ul>
  );
}

const RATES: { key: "fullRate" | "leftOnTimeRate" | "beforeCutoffRate"; label: string }[] = [
  { key: "fullRate", label: "Cập nhật đủ 5 mốc" },
  { key: "leftOnTimeRate", label: "Rời kho đúng hạn" },
  { key: "beforeCutoffRate", label: "Hạ bãi trước giờ cắt máng" },
];

/** Biểu đồ cột nhóm: mỗi nhóm là một tỷ lệ, mỗi cột là một nhà xe. */
function RateChart({ carriers }: { carriers: CarrierReport[] }) {
  const width = 760;
  const left = 52;
  const right = 744;
  const top = 28;
  const bottom = 196;
  const groupWidth = (right - left) / RATES.length;
  const gap = 4;
  const barWidth = Math.min(46, (groupWidth - 48) / carriers.length - gap);
  const groupBars = carriers.length * (barWidth + gap) - gap;
  const y = (value: number) => bottom - ((bottom - top) * value) / 100;

  return (
    <svg viewBox={`0 0 ${width} 228`} width="100%" role="img" aria-label={`Biểu đồ cột so sánh ba tỷ lệ tiến độ của ${carriers.map((row) => row.carrier).join(", ")}`} className="block">
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          <line x1={left} y1={y(tick)} x2={right} y2={y(tick)} stroke={tick === 0 ? "#98A2B3" : "#E3E8EF"} strokeWidth="1" />
          <text x={left - 8} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#5B6472">
            {tick}
          </text>
        </g>
      ))}
      {RATES.map((rate, groupIndex) => {
        const start = left + groupWidth * groupIndex + (groupWidth - groupBars) / 2;
        return (
          <g key={rate.key}>
            {carriers.map((row, index) => {
              const value = row[rate.key];
              const x = start + index * (barWidth + gap);
              if (value === null) {
                return (
                  <text key={row.carrier} x={x + barWidth / 2} y={bottom - 6} textAnchor="middle" fontSize="12" fill="#5B6472">
                    –
                  </text>
                );
              }
              const barTop = y(value);
              const radius = Math.min(4, (bottom - barTop) / 2);
              return (
                <g key={row.carrier}>
                  <path
                    d={`M${x},${bottom} V${barTop + radius} Q${x},${barTop} ${x + radius},${barTop} H${x + barWidth - radius} Q${x + barWidth},${barTop} ${x + barWidth},${barTop + radius} V${bottom} Z`}
                    fill={SERIES_COLORS[index]}
                  >
                    <title>{`${row.carrier} · ${rate.label}: ${value}%`}</title>
                  </path>
                  <text x={x + barWidth / 2} y={barTop - 6} textAnchor="middle" fontSize="12.5" fontWeight="600" fill="#1B2430">
                    {value}
                  </text>
                </g>
              );
            })}
            <text x={left + groupWidth * (groupIndex + 0.5)} y={220} textAnchor="middle" fontSize="13" fill="#344054">
              {rate.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

type BarsProps = { title: string; carriers: CarrierReport[]; value: (row: CarrierReport) => number; format: (value: number) => string };

/** Thanh ngang so sánh một chỉ số giữa các nhà xe. */
function Bars({ title, carriers, value, format }: BarsProps) {
  const max = Math.max(...carriers.map(value), 1);
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-[#344054]">{title}</h3>
      {carriers.map((row, index) => (
        <div key={row.carrier} className="grid grid-cols-[minmax(4.5rem,7rem)_minmax(0,1fr)_4.5rem] items-center gap-2.5 text-sm">
          <span className="truncate text-[#344054]" title={row.carrier}>
            {row.carrier}
          </span>
          <div className="h-4 rounded bg-[#F1F4F8]" title={`${row.carrier}: ${format(value(row))}`}>
            <div className="h-full rounded-r" style={{ width: `${(value(row) / max) * 100}%`, background: SERIES_COLORS[index] }} />
          </div>
          <b className="text-right tabular-nums">{format(value(row))}</b>
        </div>
      ))}
    </div>
  );
}
