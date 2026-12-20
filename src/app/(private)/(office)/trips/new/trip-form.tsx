"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileUploader } from "@/components/upload/file-uploader";
import { ROUTES } from "@/config/routes";
import type { UploadedFile } from "@/lib/cloudinary/upload-kinds";
import { createTrip, type CreateTripState } from "@/lib/trips/actions";
import type { DriverOption } from "@/lib/trips/queries";
import { CONTAINER_TYPES, DEFAULT_ALERT_CUTOFF_HOURS, DEFAULT_ALERT_STALE_HOURS, fmtPhone } from "@/lib/trips/shared";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

const initialState: CreateTripState = {};

export function TripForm({ drivers, uploadsEnabled }: { drivers: DriverOption[]; uploadsEnabled: boolean }) {
  const [state, formAction, pending] = useActionState(createTrip, initialState);
  const [driverId, setDriverId] = useState("");
  const [vehicle, setVehicle] = useState({ carrier: "", truck_plate: "", trailer_plate: "" });
  const [booking, setBooking] = useState<UploadedFile | null>(null);
  const [releaseOrder, setReleaseOrder] = useState<UploadedFile | null>(null);
  const errors = state.fieldErrors ?? {};

  function pickDriver(id: string) {
    setDriverId(id);
    const driver = drivers.find((item) => item.id === id);
    // Điền sẵn nhà xe và biển số thường dùng của tài xế; vẫn sửa được cho riêng chuyến này.
    if (driver) {
      setVehicle({ carrier: driver.carrier ?? "", truck_plate: driver.truck_plate ?? "", trailer_plate: driver.trailer_plate ?? "" });
    }
  }

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      // Gọi action thủ công để form không bị xoá trắng khi server trả về lỗi.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <Section number={1} title="Lô hàng">
        <Field name="job_code" label="Mã Job *" errors={errors.job_code} placeholder="VD: NME26120045" />
        <Field name="customer" label="Khách hàng *" errors={errors.customer} />
        <Field name="booking_no" label="Số booking" errors={errors.booking_no} />
        <Field name="hbl_no" label="Số HBL" errors={errors.hbl_no} />
        <Field name="shipping_line" label="Hãng tàu" errors={errors.shipping_line} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="container_type">Loại container *</Label>
          <select id="container_type" name="container_type" defaultValue="40'HC" className={selectClass}>
            {CONTAINER_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                1 x {type.value}
              </option>
            ))}
          </select>
        </div>
        <Field name="port" label="Cảng hạ *" errors={errors.port} placeholder="VD: Cát Lái" />
        <Field name="cutoff_at" label="Giờ cắt máng *" type="datetime-local" errors={errors.cutoff_at} />
        <Field name="si_deadline_at" label="Hạn gửi SI" type="datetime-local" errors={errors.si_deadline_at} />
        <Field name="vgm_deadline_at" label="Hạn khai VGM" type="datetime-local" errors={errors.vgm_deadline_at} />
      </Section>

      <Section number={2} title="Nhà xe và tài xế">
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="driver_id">Tài xế *</Label>
          <select
            id="driver_id"
            name="driver_id"
            value={driverId}
            onChange={(event) => pickDriver(event.target.value)}
            aria-invalid={errors.driver_id ? true : undefined}
            aria-describedby="driver_id-hint"
            className={selectClass}
          >
            <option value="">Chọn tài xế</option>
            {drivers.map((driver) => (
              <option key={driver.id} value={driver.id}>
                {driver.full_name} · {fmtPhone(driver.phone)}
                {driver.carrier ? ` · ${driver.carrier}` : ""}
              </option>
            ))}
          </select>
          <p id="driver_id-hint" className="text-xs text-muted-foreground">
            {drivers.length === 0
              ? "Chưa có tài khoản tài xế nào. Nhờ quản trị viên tạo tài khoản tài xế (bằng số điện thoại) ở mục Tài khoản."
              : "Tài xế đăng nhập bằng số điện thoại này để mở link chuyến. Chưa có trong danh sách thì nhờ quản trị viên tạo tài khoản."}
          </p>
          <FieldError errors={errors.driver_id} />
        </div>
        <Field
          name="carrier"
          label="Nhà xe *"
          errors={errors.carrier}
          value={vehicle.carrier}
          onChange={(value) => setVehicle({ ...vehicle, carrier: value })}
        />
        <Field
          name="truck_plate"
          label="Biển số đầu kéo *"
          errors={errors.truck_plate}
          value={vehicle.truck_plate}
          onChange={(value) => setVehicle({ ...vehicle, truck_plate: value })}
        />
        <Field
          name="trailer_plate"
          label="Biển số rơ moóc"
          errors={errors.trailer_plate}
          value={vehicle.trailer_plate}
          onChange={(value) => setVehicle({ ...vehicle, trailer_plate: value })}
        />
      </Section>

      <Section number={3} title="Kế hoạch vận chuyển">
        <Field name="pickup_place" label="Nơi lấy container rỗng *" errors={errors.pickup_place} placeholder="VD: Depot Phước Long, TP. Thủ Đức" />
        <Field name="pickup_at" label="Giờ lấy rỗng dự kiến *" type="datetime-local" errors={errors.pickup_at} />
        <Field name="warehouse" label="Kho đóng hàng *" errors={errors.warehouse} />
        <Field name="driver_note" label="Ghi chú cho tài xế" errors={errors.driver_note} placeholder="VD: liên hệ thủ kho trước khi vào cổng" />
      </Section>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>4. Giấy tờ lấy rỗng</h2>
          </CardTitle>
          <CardDescription>
            Tài xế mở link là xem được các file này để trình tại depot, không cần gửi riêng qua Zalo.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {uploadsEnabled ? (
            <>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">Booking Confirmation *</span>
                <FileUploader kind="document" onChange={(files) => setBooking(files[0] ?? null)} />
                <FieldError errors={errors.booking} />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">Lệnh cấp container rỗng</span>
                <FileUploader kind="document" onChange={(files) => setReleaseOrder(files[0] ?? null)} />
                <p className="text-xs text-muted-foreground">Bỏ trống nếu hãng tàu chỉ yêu cầu số booking</p>
              </div>
              <input type="hidden" name="booking_file" value={booking ? JSON.stringify(booking) : ""} />
              <input type="hidden" name="release_order_file" value={releaseOrder ? JSON.stringify(releaseOrder) : ""} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Chưa cấu hình nơi lưu file (Cloudinary) nên chưa đính kèm được giấy tờ. Chuyến vẫn tạo được; giấy tờ cần gửi riêng cho tài xế.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Cảnh báo tự động</h2>
          </CardTitle>
          <CardDescription>Đang dùng mức mặc định của Công ty, có thể chỉnh riêng cho chuyến này.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field
            name="alert_cutoff_hours"
            label="Báo khi chưa rời kho mà giờ cắt máng chỉ còn (giờ)"
            type="number"
            defaultValue={String(DEFAULT_ALERT_CUTOFF_HOURS)}
            errors={errors.alert_cutoff_hours}
          />
          <Field
            name="alert_stale_hours"
            label="Báo khi tài xế không cập nhật quá (giờ)"
            type="number"
            defaultValue={String(DEFAULT_ALERT_STALE_HOURS)}
            errors={errors.alert_stale_hours}
          />
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Cảnh báo hiện ở mục Cần xử lý trên Tổng quan, cho người phụ trách lô hàng và Bộ phận giao nhận.
          </p>
        </CardContent>
      </Card>

      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end gap-2">
        <Button asChild variant="outline">
          <Link href={ROUTES.dashboard}>Hủy</Link>
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Đang tạo chuyến…" : "Tạo chuyến và tạo link"}
        </Button>
      </div>
    </form>
  );
}

function Section({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>
            {number}. {title}
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">{children}</CardContent>
    </Card>
  );
}

type FieldProps = {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  errors?: string[];
};

function Field({ name, label, type = "text", placeholder, defaultValue, value, onChange, errors }: FieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        type={type}
        step={type === "number" ? "0.5" : undefined}
        min={type === "number" ? 0 : undefined}
        placeholder={placeholder}
        defaultValue={onChange ? undefined : defaultValue}
        value={onChange ? value : undefined}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        aria-invalid={errors ? true : undefined}
        aria-describedby={errors ? `${name}-error` : undefined}
      />
      <FieldError id={`${name}-error`} errors={errors} />
    </div>
  );
}

function FieldError({ id, errors }: { id?: string; errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {errors[0]}
    </p>
  );
}
