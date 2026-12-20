import { io } from "next/cache";

import { route } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";

/** GET /apis/health — kiểm tra dịch vụ còn hoạt động (public). */
export const GET = route(async () => {
  // Luôn chạy ở thời điểm request, không prerender lúc build.
  await io();
  return ok({ status: "ok", timestamp: new Date().toISOString() });
});
