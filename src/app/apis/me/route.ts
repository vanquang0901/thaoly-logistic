import { authRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";

/** GET /apis/me — thông tin người dùng hiện tại (private, cần đăng nhập). */
export const GET = authRoute(async (_request, { user }) => {
  return ok({ user });
});
