import "server-only";

import { io } from "next/cache";

/**
 * Thời điểm hiện tại của request đang xử lý (mili giây).
 *
 * Dùng thay cho Date.now() trong Server Component: `io()` bảo đảm giá trị được đọc ở request thật,
 * không bị đóng băng trong bản prerender.
 */
export async function requestNow(): Promise<number> {
  await io();
  return Date.now();
}
