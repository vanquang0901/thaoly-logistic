import type { Metadata } from "next";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { isCloudinaryConfigured } from "@/lib/cloudinary/server";
import { listActiveDrivers } from "@/lib/trips/queries";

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
      <div className="w-full max-w-[1080px]">
        <Suspense fallback={<Skeleton className="h-[40rem]" />}>
          <Form />
        </Suspense>
      </div>
    </div>
  );
}

async function Form() {
  await requirePermission("trips.create");
  const drivers = await listActiveDrivers();
  return <TripForm drivers={drivers} uploadsEnabled={isCloudinaryConfigured()} />;
}
