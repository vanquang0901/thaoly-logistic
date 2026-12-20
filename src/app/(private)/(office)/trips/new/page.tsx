import type { Metadata } from "next";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { isCloudinaryConfigured } from "@/lib/cloudinary/server";
import { listActiveDrivers } from "@/lib/trips/queries";
import { STEPS } from "@/lib/trips/shared";

import { TripForm } from "./trip-form";

export const metadata: Metadata = { title: "Tạo chuyến" };

export default function NewTripPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tạo chuyến điều xe</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Điền 4 phần bên dưới, hệ thống sẽ tạo link riêng để gửi cho tài xế · Ô có dấu * là bắt buộc
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Suspense fallback={<Skeleton className="h-[40rem]" />}>
          <Form />
        </Suspense>
        <aside className="h-fit rounded-xl border bg-card p-4 text-sm">
          <h2 className="font-medium">5 mốc tài xế sẽ cập nhật</h2>
          <ol className="mt-3 flex flex-col gap-2 text-muted-foreground">
            {STEPS.map((item) => (
              <li key={item.step} className="flex gap-2">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">
                  {item.step}
                </span>
                {item.task}
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}

async function Form() {
  await requirePermission("trips.create");
  const drivers = await listActiveDrivers();
  return <TripForm drivers={drivers} uploadsEnabled={isCloudinaryConfigured()} />;
}
