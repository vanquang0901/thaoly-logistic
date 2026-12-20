import "server-only";

import { v2 as cloudinary } from "cloudinary";

import { ApiError } from "@/lib/api/errors";

import { UPLOAD_KINDS, type SignedUpload, type UploadKind, type UploadResourceType } from "./upload-kinds";

const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
const API_KEY = process.env.CLOUDINARY_API_KEY;
const API_SECRET = process.env.CLOUDINARY_API_SECRET;

/** Thư mục gốc chứa mọi file của dự án trên Cloudinary. */
const ROOT_FOLDER = (process.env.CLOUDINARY_UPLOAD_FOLDER || "thaoly-logistic").replace(/^\/+|\/+$/g, "");

/** Khoá metadata (context) ghi lại ai đã upload file — dùng để kiểm tra quyền khi xoá. */
const OWNER_CONTEXT_KEY = "uploaded_by";

export function isCloudinaryConfigured(): boolean {
  return Boolean(CLOUD_NAME && API_KEY && API_SECRET);
}

function getCloudinary() {
  if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
    throw new ApiError(
      503,
      "UPLOAD_NOT_CONFIGURED",
      "Chức năng upload chưa được cấu hình (thiếu biến môi trường Cloudinary).",
    );
  }

  cloudinary.config({
    cloud_name: CLOUD_NAME,
    api_key: API_KEY,
    api_secret: API_SECRET,
    secure: true,
    // Chỉ cần khi tài khoản Cloudinary đặt ở vùng riêng (vd. https://api-ap.cloudinary.com).
    ...(process.env.CLOUDINARY_UPLOAD_PREFIX ? { upload_prefix: process.env.CLOUDINARY_UPLOAD_PREFIX } : {}),
  });

  return { cloudinary, apiKey: API_KEY, apiSecret: API_SECRET };
}

/**
 * Tạo chữ ký cho một lần upload trực tiếp từ trình duyệt lên Cloudinary.
 *
 * File không đi qua server của mình (tránh giới hạn 4.5 MB body của Vercel Functions),
 * còn API secret không bao giờ rời server. Những gì được ký — thư mục, định dạng cho phép,
 * người upload — client không thể thay đổi. Chữ ký có hiệu lực 1 giờ.
 */
export function createSignedUpload(kind: UploadKind, userId: string): SignedUpload {
  const { cloudinary, apiKey, apiSecret } = getCloudinary();
  const config = UPLOAD_KINDS[kind];

  const params: Record<string, string> = {
    timestamp: String(Math.round(Date.now() / 1000)),
    folder: `${ROOT_FOLDER}/${config.folder}`,
    context: `${OWNER_CONTEXT_KEY}=${userId}`,
  };

  if (config.resourceType === "image") {
    // Cloudinary kiểm tra nội dung file và từ chối định dạng ngoài danh sách.
    params.allowed_formats = config.formats.join(",");
  } else {
    // File "raw" không được Cloudinary kiểm tra định dạng: danh sách đuôi file chỉ được
    // kiểm tra ở client. Giữ tên file gốc (kèm hậu tố ngẫu nhiên) để dễ nhận biết khi tải về.
    params.use_filename = "true";
    params.unique_filename = "true";
  }

  const signature = cloudinary.utils.api_sign_request(params, apiSecret);

  return {
    uploadUrl: cloudinary.utils.api_url("upload", { resource_type: config.resourceType }),
    fields: { ...params, api_key: apiKey, signature },
  };
}

/**
 * Xoá vĩnh viễn một file trên Cloudinary. Chỉ người đã upload file đó mới xoá được,
 * và chỉ trong thư mục của dự án.
 */
export async function deleteUpload(publicId: string, resourceType: UploadResourceType, userId: string): Promise<void> {
  const { cloudinary } = getCloudinary();

  if (!publicId.startsWith(`${ROOT_FOLDER}/`)) throw ApiError.forbidden();

  let resource: { context?: { custom?: Record<string, string> } };
  try {
    resource = await cloudinary.api.resource(publicId, { resource_type: resourceType, context: true });
  } catch (error) {
    if (getHttpCode(error) === 404) throw ApiError.notFound("Không tìm thấy file.");
    throw error;
  }

  if (resource.context?.custom?.[OWNER_CONTEXT_KEY] !== userId) {
    throw ApiError.forbidden("Bạn chỉ có thể xoá file do chính mình tải lên.");
  }

  await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
}

/** SDK Cloudinary reject với dạng `{ error: { http_code } }` hoặc `{ http_code }`. */
function getHttpCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const value = error as { http_code?: number; error?: { http_code?: number } };
  return value.error?.http_code ?? value.http_code;
}
