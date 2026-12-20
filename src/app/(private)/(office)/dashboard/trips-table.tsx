"use client";

import Link from "next/link";
import { useState } from "react";

import { StatusBadge, StepBar } from "@/components/trips/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { tripPath } from "@/config/routes";
import type { StatusGroup, StatusTone } from "@/lib/trips/status";
import { cn } from "@/lib/utils";

export type TripRow = {
  id: string;
  job: string;
  line: string;
  customer: string;
  container: string;
  size: string;
  carrier: string;
  driver: string;
  tone: StatusTone;
  status: string;
  note: string;
  group: StatusGroup;
  step: number;
  updated: string;
  ago: string;
  cutoff: string;
  left: string;
  leftTone: "ok" | "warn" | "bad" | "";
  owner: string;
  mine: boolean;
  search: string;
  cutoffAt: number;
};

type Filter = "all" | "warn" | "run" | "done";
type Stats = Record<Filter, { count: number; hint: string }>;

const FILTERS: { key: Filter; title: string; label: string }[] = [
  { key: "warn", title: "Cần xử lý", label: "cần xử lý" },
  { key: "run", title: "Đang vận chuyển", label: "đang vận chuyển" },
  { key: "done", title: "Đã hạ bãi", label: "đã hạ bãi" },
  { key: "all", title: "Tất cả chuyến", label: "tất cả" },
];

const LEFT_TONE = { ok: "text-success", warn: "font-semibold text-warning", bad: "font-semibold text-destructive", "": "text-muted-foreground" };

/** Bốn ô thống kê (bấm để lọc) và danh sách chuyến có tìm kiếm. */
export function TripsTable({ rows, stats }: { rows: TripRow[]; stats: Stats }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState(false);

  const keyword = query.trim().toLowerCase();
  const shown = rows.filter((row) => {
    if (filter === "warn" && row.group !== "warn") return false;
    if (filter === "run" && row.group === "done") return false;
    if (filter === "done" && row.group !== "done") return false;
    if (mine && !row.mine) return false;
    return !keyword || row.search.includes(keyword);
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FILTERS.map(({ key, title }) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                "flex flex-col gap-1 rounded-xl border bg-card px-5 py-4 text-left transition-colors hover:border-[#9db8e3] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                filter === key && "border-navy shadow-[inset_0_0_0_1px_var(--navy)] hover:border-navy",
              )}
            >
              <span className="text-sm text-muted-foreground">{title}</span>
              <span
                className={cn(
                  "text-3xl font-bold tabular-nums",
                  key === "warn" && stats.warn.count > 0 && "text-destructive",
                  key === "done" && stats.done.count > 0 && "text-success",
                )}
              >
                {stats[key].count}
              </span>
              <span className="text-xs text-muted-foreground">{stats[key].hint}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Bấm vào một ô để lọc danh sách bên dưới.</p>
      </div>

      <Card>
        <CardHeader className="gap-3">
          <CardTitle>
            <h2>Danh sách chuyến: {FILTERS.find((item) => item.key === filter)?.label}</h2>
          </CardTitle>
          <p className="text-sm text-muted-foreground">Hiển thị {shown.length} chuyến · lô cần xử lý luôn xếp trên cùng</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              aria-label="Tìm kiếm"
              placeholder="Tìm mã Job, số HBL, số container"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="max-w-xs"
            />
            <Button type="button" variant={mine ? "default" : "outline"} aria-pressed={mine} onClick={() => setMine(!mine)}>
              Chỉ lô tôi phụ trách
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã Job</TableHead>
                <TableHead>Khách hàng</TableHead>
                <TableHead>Container</TableHead>
                <TableHead>Nhà xe / Tài xế</TableHead>
                <TableHead>Tiến độ (5 mốc)</TableHead>
                <TableHead>Cập nhật gần nhất</TableHead>
                <TableHead>Giờ cắt máng</TableHead>
                <TableHead>Phụ trách</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((row) => (
                <TableRow key={row.id} className={cn(row.group === "warn" && "bg-[#fffbf0]")}>
                  <TableCell>
                    <Link href={tripPath(row.id)} className="font-semibold text-primary underline underline-offset-4">
                      {row.job}
                    </Link>
                    <Sub>{row.line}</Sub>
                  </TableCell>
                  <TableCell>{row.customer}</TableCell>
                  <TableCell>
                    {row.container}
                    <Sub>{row.size}</Sub>
                  </TableCell>
                  <TableCell>
                    {row.carrier}
                    <Sub>{row.driver}</Sub>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1.5">
                      <StepBar step={row.step} tone={row.tone} />
                      <StatusBadge tone={row.tone}>{row.status}</StatusBadge>
                      <span className="text-xs whitespace-normal text-muted-foreground">{row.note}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {row.updated}
                    <Sub>{row.ago}</Sub>
                  </TableCell>
                  <TableCell>
                    {row.cutoff}
                    <span className={cn("block text-xs", LEFT_TONE[row.leftTone])}>{row.left}</span>
                  </TableCell>
                  <TableCell>{row.owner}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {shown.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {rows.length === 0
                ? "Chưa có chuyến nào. Bấm Tạo chuyến để bắt đầu."
                : "Không có chuyến nào khớp với bộ lọc. Thử bỏ bớt điều kiện lọc hoặc từ khóa tìm kiếm."}
            </p>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            Thanh tiến độ gồm 5 mốc: lấy rỗng, đến kho, đóng hàng xong, rời kho, hạ bãi · Bấm vào mã Job để xem chi tiết lô hàng
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return <span className="block text-xs text-muted-foreground">{children}</span>;
}
