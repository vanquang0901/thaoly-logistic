"use client";

import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Phone } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { requestPhoneOtp, verifyPhoneOtp, type PhoneOtpRequestState, type PhoneOtpVerifyState } from "@/lib/auth/actions";
import { maskPhone } from "@/lib/auth/phone";

/** Supabase chỉ cho gửi lại mã tới cùng một số sau 60 giây (mặc định). */
const RESEND_SECONDS = 60;
const OTP_LENGTH = 6;

const initialRequestState: PhoneOtpRequestState = {};
const initialVerifyState: PhoneOtpVerifyState = {};

/** Đăng nhập 2 bước: nhập số điện thoại -> nhập mã OTP 6 số nhận qua SMS. */
export function PhoneLoginForm() {
  const [state, requestAction, isRequesting] = useActionState(requestPhoneOtp, initialRequestState);
  // Lần gửi mã mà người dùng đã bấm "Đổi số điện thoại" để quay lại bước 1.
  const [dismissedRequestId, setDismissedRequestId] = useState<string | null>(null);
  const next = useSearchParams().get("next") ?? "";

  if (state.phone && state.requestId && state.requestId !== dismissedRequestId) {
    const requestId = state.requestId;
    return (
      <OtpStep
        // Mỗi lần gửi mã là một bước nhập mã mới: xoá mã cũ, đếm ngược lại từ đầu.
        key={requestId}
        phone={state.phone}
        next={next}
        resendAction={requestAction}
        isResending={isRequesting}
        onChangePhone={() => setDismissedRequestId(requestId)}
      />
    );
  }

  return (
    <form action={requestAction} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">Số điện thoại</Label>
        <div className="relative">
          <Phone aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" />
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0901 XXX XXX"
            required
            defaultValue={state.phoneInput ?? toLocalPhone(state.phone)}
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "phone-error" : undefined}
            className="pl-10"
          />
        </div>
      </div>

      {state.error && (
        <Alert variant="destructive" id="phone-error">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" size="lg" disabled={isRequesting} className="mt-1">
        {isRequesting ? "Đang gửi mã…" : "Gửi mã xác nhận"}
      </Button>
    </form>
  );
}

type OtpStepProps = {
  phone: string;
  next: string;
  resendAction: (formData: FormData) => void;
  isResending: boolean;
  onChangePhone: () => void;
};

function OtpStep({ phone, next, resendAction, isResending, onChangePhone }: OtpStepProps) {
  const [state, verifyAction, isVerifying] = useActionState(verifyPhoneOtp, initialVerifyState);
  // Mã đang nhập gắn với lần thử hiện tại: khi server báo sai (attemptId mới), ô nhập tự trống lại.
  const [draft, setDraft] = useState<{ attemptId?: string; code: string }>({ code: "" });
  const code = draft.attemptId === state.attemptId ? draft.code : "";
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setSecondsLeft((seconds) => Math.max(seconds - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <form ref={formRef} action={verifyAction} className="flex flex-col gap-4">
        <input type="hidden" name="phone" value={phone} />
        <input type="hidden" name="next" value={next} />

        <div className="flex flex-col gap-2">
          <Label htmlFor="token">Mã xác nhận</Label>
          <p id="token-hint" className="text-sm text-muted-foreground">
            Nếu số {maskPhone(phone)} đã được cấp tài khoản, mã gồm {OTP_LENGTH} chữ số sẽ được gửi qua SMS.
          </p>
          <InputOTP
            id="token"
            name="token"
            maxLength={OTP_LENGTH}
            pattern={REGEXP_ONLY_DIGITS}
            // Cho phép điện thoại gợi ý mã từ tin nhắn SMS vừa nhận.
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(value) => setDraft({ attemptId: state.attemptId, code: value })}
            // Nhập đủ 6 số thì tự gửi, không cần bấm nút.
            onComplete={() => formRef.current?.requestSubmit()}
            aria-describedby="token-hint"
            aria-invalid={state.error ? true : undefined}
            containerClassName="mt-1 w-full"
          >
            {/* Sáu ô rời, chia đều chiều ngang để vừa cả màn hình điện thoại hẹp. */}
            <InputOTPGroup className="w-full gap-2">
              {Array.from({ length: OTP_LENGTH }, (_, index) => (
                <InputOTPSlot key={index} index={index} className="h-12 w-auto min-w-0 flex-1 rounded-lg border bg-card text-lg font-semibold first:rounded-lg last:rounded-lg" />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>

        {state.error && (
          <Alert variant="destructive">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}

        <Button type="submit" size="lg" disabled={isVerifying || code.length < OTP_LENGTH}>
          {isVerifying ? "Đang xác nhận…" : "Xác nhận"}
        </Button>
      </form>

      <div className="flex items-center justify-between gap-2 text-sm">
        <form action={resendAction}>
          <input type="hidden" name="phone" value={phone} />
          <Button type="submit" variant="link" disabled={secondsLeft > 0 || isResending} className="h-auto p-0">
            {isResending ? "Đang gửi lại…" : secondsLeft > 0 ? `Gửi lại mã sau ${secondsLeft}s` : "Gửi lại mã"}
          </Button>
        </form>
        <Button type="button" variant="link" onClick={onChangePhone} className="h-auto p-0">
          Đổi số điện thoại
        </Button>
      </div>
    </div>
  );
}

/** "+84901XXXXXX" -> "0901XXXXXX" để điền lại vào ô nhập khi người dùng muốn đổi số. */
function toLocalPhone(e164: string | undefined): string | undefined {
  return e164?.replace(/^\+84/, "0");
}
