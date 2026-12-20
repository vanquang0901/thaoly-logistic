/**
 * Lỗi có chủ đích của API. Ném trong handler, `route()` sẽ chuyển thành JSON đúng định dạng.
 *
 *   throw ApiError.notFound("Không tìm thấy đơn hàng.");
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  static badRequest(message = "Yêu cầu không hợp lệ.", details?: unknown) {
    return new ApiError(400, "BAD_REQUEST", message, details);
  }

  static unauthorized(message = "Bạn cần đăng nhập để thực hiện thao tác này.") {
    return new ApiError(401, "UNAUTHORIZED", message);
  }

  static forbidden(message = "Bạn không có quyền thực hiện thao tác này.") {
    return new ApiError(403, "FORBIDDEN", message);
  }

  static notFound(message = "Không tìm thấy tài nguyên.") {
    return new ApiError(404, "NOT_FOUND", message);
  }

  static conflict(message = "Dữ liệu bị xung đột.", details?: unknown) {
    return new ApiError(409, "CONFLICT", message, details);
  }

  static validation(details: unknown, message = "Dữ liệu không hợp lệ.") {
    return new ApiError(422, "VALIDATION_ERROR", message, details);
  }
}
