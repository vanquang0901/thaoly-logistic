"use client";

import { startTransition, useActionState, useRef } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createDriverAccount, createStaffAccount, setAccountActive, type AccountFormState } from "@/lib/users/actions";
import { useAction } from "@/lib/use-action";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function CreateAccountForms() {
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>
          <h2>Thêm tài khoản</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="staff" className="gap-4">
          <TabsList className="w-full">
            <TabsTrigger value="staff">Văn phòng</TabsTrigger>
            <TabsTrigger value="driver">Tài xế</TabsTrigger>
          </TabsList>
          <TabsContent value="staff">
            <AccountForm action={createStaffAccount} submitLabel="Tạo tài khoản văn phòng">
              {(errors) => (
                <>
                  <Field name="full_name" label="Họ tên" errors={errors.full_name} autoComplete="off" />
                  <Field name="email" label="Email đăng nhập" type="email" errors={errors.email} autoComplete="off" />
                  <Field
                    name="password"
                    label="Mật khẩu"
                    type="password"
                    errors={errors.password}
                    autoComplete="new-password"
                    hint="Ít nhất 8 ký tự. Gửi cho người dùng qua kênh riêng."
                  />
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="role">Vai trò</Label>
                    <select id="role" name="role" defaultValue="forwarder" className={selectClass}>
                      <option value="forwarder">Bộ phận giao nhận</option>
                      <option value="admin">Quản trị viên</option>
                    </select>
                  </div>
                </>
              )}
            </AccountForm>
          </TabsContent>
          <TabsContent value="driver">
            <AccountForm action={createDriverAccount} submitLabel="Tạo tài khoản tài xế">
              {(errors) => (
                <>
                  <Field name="full_name" label="Họ tên tài xế" errors={errors.full_name} autoComplete="off" />
                  <Field
                    name="phone"
                    label="Số điện thoại"
                    type="tel"
                    errors={errors.phone}
                    placeholder="0901 234 567"
                    autoComplete="off"
                    hint="Tài xế đăng nhập bằng số này và mã gửi qua SMS."
                  />
                  <Field name="carrier" label="Nhà xe" errors={errors.carrier} autoComplete="off" />
                  <Field name="truck_plate" label="Biển số đầu kéo" errors={errors.truck_plate} autoComplete="off" />
                  <Field name="trailer_plate" label="Biển số rơ moóc" errors={errors.trailer_plate} autoComplete="off" />
                </>
              )}
            </AccountForm>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

type FormProps = {
  action: (state: AccountFormState, formData: FormData) => Promise<AccountFormState>;
  submitLabel: string;
  children: (errors: Record<string, string[] | undefined>) => React.ReactNode;
};

const initialState: AccountFormState = {};

function AccountForm({ action, submitLabel, children }: FormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(async (previous: AccountFormState, formData: FormData) => {
    const result = await action(previous, formData);
    // Chỉ xoá trắng form khi tạo thành công; có lỗi thì giữ nguyên để sửa.
    if (result.ok) formRef.current?.reset();
    return result;
  }, initialState);

  return (
    <form
      ref={formRef}
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      {children(state.fieldErrors ?? {})}
      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      {state.ok && state.message && (
        <Alert>
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Đang tạo…" : submitLabel}
      </Button>
    </form>
  );
}

type FieldProps = {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  hint?: string;
  errors?: string[];
};

function Field({ name, label, type = "text", placeholder, autoComplete, hint, errors }: FieldProps) {
  const id = `account-${name}-${type}`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={errors ? true : undefined}
        aria-describedby={errors ? `${id}-error` : hint ? `${id}-hint` : undefined}
      />
      {errors?.length ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {errors[0]}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function AccountToggle({ userId, name, active }: { userId: string; name: string; active: boolean }) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        aria-label={`${active ? "Khoá" : "Mở khoá"} tài khoản ${name}`}
        onClick={() => {
          if (!active || window.confirm(`Khoá tài khoản ${name}? Người này sẽ không đăng nhập được nữa.`)) {
            run(() => setAccountActive(userId, !active));
          }
        }}
      >
        {active ? "Khoá" : "Mở khoá"}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
