import type { ApiResponse } from "@/lib/api/response";

import { UPLOAD_KINDS, validateFile, type SignedUpload, type UploadKind, type UploadedFile } from "./upload-kinds";

/**
 * Hàm upload dùng ở client (trình duyệt).
 *
 *   const file = await uploadFile(input.files[0], "image", { onProgress: setPercent });
 *   // lưu file.publicId vào database
 */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

type UploadOptions = {
  /** Tiến độ gửi file, 0–100. */
  onProgress?: (percent: number) => void;
  /** Huỷ upload đang chạy. */
  signal?: AbortSignal;
};

export async function uploadFile(file: File, kind: UploadKind, options: UploadOptions = {}): Promise<UploadedFile> {
  const invalid = validateFile(file, kind);
  if (invalid) throw new UploadError(invalid);

  // 1. Xin chữ ký từ server của mình (cần đăng nhập).
  const signed = await callApi<SignedUpload>("/apis/uploads/signature", {
    method: "POST",
    body: JSON.stringify({ kind }),
    signal: options.signal,
  });

  // 2. Gửi file thẳng lên Cloudinary kèm các field đã ký.
  const formData = new FormData();
  Object.entries(signed.fields).forEach(([key, value]) => formData.append(key, value));
  formData.append("file", file);

  const result = await postWithProgress(signed.uploadUrl, formData, options);

  return {
    publicId: String(result.public_id),
    resourceType: UPLOAD_KINDS[kind].resourceType,
    url: String(result.secure_url),
    originalFilename: file.name,
    bytes: typeof result.bytes === "number" ? result.bytes : file.size,
    format: typeof result.format === "string" ? result.format : null,
    width: typeof result.width === "number" ? result.width : null,
    height: typeof result.height === "number" ? result.height : null,
  };
}

/** Xoá vĩnh viễn một file đã upload (chỉ người upload xoá được). */
export async function deleteUploadedFile(file: Pick<UploadedFile, "publicId" | "resourceType">): Promise<void> {
  await callApi("/apis/uploads", {
    method: "DELETE",
    body: JSON.stringify({ publicId: file.publicId, resourceType: file.resourceType }),
  });
}

async function callApi<T>(url: string, init: RequestInit): Promise<T> {
  let payload: ApiResponse<T>;
  try {
    const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
    payload = await response.json();
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw new UploadError("Đã huỷ.");
    throw new UploadError("Không kết nối được tới máy chủ. Vui lòng thử lại.");
  }
  if (!payload.success) throw new UploadError(payload.error.message);
  return payload.data;
}

/** Dùng XMLHttpRequest vì `fetch` chưa báo được tiến độ gửi dữ liệu. */
function postWithProgress(url: string, body: FormData, options: UploadOptions): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.responseType = "json";

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(Math.round((event.loaded / event.total) * 100));
    };

    xhr.onload = () => {
      const response = xhr.response as { error?: { message?: string } } | null;
      if (xhr.status >= 200 && xhr.status < 300 && response) {
        resolve(response as Record<string, unknown>);
      } else {
        reject(new UploadError(response?.error?.message ?? `Upload thất bại (mã ${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new UploadError("Mất kết nối khi đang upload. Vui lòng thử lại."));
    xhr.onabort = () => reject(new UploadError("Đã huỷ."));

    options.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    if (options.signal?.aborted) {
      reject(new UploadError("Đã huỷ."));
      return;
    }

    xhr.send(body);
  });
}
