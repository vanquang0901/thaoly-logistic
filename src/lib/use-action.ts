"use client";

import { useState, useTransition } from "react";

type Result = { ok?: true; error?: string };

/** Chạy một Server Action từ nút bấm: giữ trạng thái đang chạy và thông báo lỗi server trả về. */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<Result>, onSuccess?: () => void) {
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) {
          setError(result.error);
        } else {
          setError(null);
          onSuccess?.();
        }
      } catch {
        setError("Không kết nối được máy chủ. Vui lòng thử lại.");
      }
    });
  }

  return { pending, error, run, clearError: () => setError(null) };
}
