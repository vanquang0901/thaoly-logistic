/**
 * Các loại upload mà hệ thống cho phép — dùng chung cho client (kiểm tra trước khi gửi)
 * và server (ký yêu cầu upload). Muốn thêm loại mới (vd. video), khai báo thêm ở đây.
 */
const MB = 1024 * 1024;

export const UPLOAD_KINDS = {
  image: {
    label: "Hình ảnh",
    /** Thư mục con trong thư mục gốc của dự án trên Cloudinary. */
    folder: "images",
    resourceType: "image",
    maxBytes: 10 * MB,
    // Không nhận SVG: file SVG có thể chứa script.
    formats: ["jpg", "jpeg", "png", "webp", "avif", "gif"],
    accept: "image/jpeg,image/png,image/webp,image/avif,image/gif",
  },
  document: {
    label: "Tài liệu",
    folder: "documents",
    // "raw": Cloudinary lưu nguyên file, không xử lý.
    resourceType: "raw",
    maxBytes: 10 * MB,
    formats: ["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt"],
    accept: ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt",
  },
} as const;

export type UploadKind = keyof typeof UPLOAD_KINDS;
export type UploadResourceType = (typeof UPLOAD_KINDS)[UploadKind]["resourceType"];

export const UPLOAD_KIND_NAMES = Object.keys(UPLOAD_KINDS) as [UploadKind, ...UploadKind[]];

/** Thông tin một file đã upload — lưu `publicId` (và `resourceType`) vào database để dùng lại. */
export type UploadedFile = {
  publicId: string;
  resourceType: UploadResourceType;
  /** URL https gốc của file trên Cloudinary. */
  url: string;
  originalFilename: string;
  bytes: number;
  format: string | null;
  width: number | null;
  height: number | null;
};

/** Kết quả của POST /apis/uploads/signature. */
export type SignedUpload = {
  /** Trình duyệt gửi file thẳng tới URL này (multipart/form-data). */
  uploadUrl: string;
  /** Các field phải gửi kèm file, đúng nguyên giá trị — đã được ký nên không sửa được ở client. */
  fields: Record<string, string>;
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** Trả về thông báo lỗi nếu file không hợp lệ, hoặc `null` nếu hợp lệ. */
export function validateFile(file: File, kind: UploadKind): string | null {
  const config = UPLOAD_KINDS[kind];
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (!(config.formats as readonly string[]).includes(extension)) {
    return `Định dạng không được hỗ trợ. Chỉ nhận: ${config.formats.join(", ")}.`;
  }
  if (file.size > config.maxBytes) {
    return `File quá lớn (${formatBytes(file.size)}). Tối đa ${formatBytes(config.maxBytes)}.`;
  }
  if (file.size === 0) return "File rỗng.";
  return null;
}
