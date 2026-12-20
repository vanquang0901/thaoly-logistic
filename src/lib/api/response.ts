import { NextResponse } from "next/server";

/**
 * Định dạng phản hồi thống nhất cho mọi API dưới /apis:
 *
 *   Thành công: { "success": true,  "data": ... }
 *   Thất bại:   { "success": false, "error": { "code": "...", "message": "...", "details"?: ... } }
 */
export type ApiSuccess<T> = { success: true; data: T };

export type ApiFailure = {
  success: false;
  error: { code: string; message: string; details?: unknown };
};

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ success: true, data }, init);
}

export function created<T>(data: T): NextResponse<ApiSuccess<T>> {
  return ok(data, { status: 201 });
}

export function fail(status: number, code: string, message: string, details?: unknown): NextResponse<ApiFailure> {
  return NextResponse.json(
    { success: false, error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status },
  );
}
