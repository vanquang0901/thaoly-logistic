import { route } from "@/lib/api/handler";
import { ApiError } from "@/lib/api/errors";

/**
 * Bắt mọi đường dẫn /apis/... chưa được định nghĩa và trả 404 dạng JSON
 * (thay vì trang 404 HTML) để client của API luôn nhận cùng một định dạng.
 */
const notFound = route<{ path?: string[] }>(async () => {
  throw ApiError.notFound("API không tồn tại.");
});

export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE };
