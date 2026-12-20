import { z } from "zod";

import { authRoute, parseJsonBody } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { createSignedUpload } from "@/lib/cloudinary/server";
import { UPLOAD_KIND_NAMES } from "@/lib/cloudinary/upload-kinds";

const bodySchema = z.object({
  kind: z.enum(UPLOAD_KIND_NAMES),
});

/**
 * POST /apis/uploads/signature — cấp chữ ký để trình duyệt upload thẳng lên Cloudinary (private).
 * Body: { "kind": "image" | "document" }
 */
export const POST = authRoute(async (request, { user }) => {
  const { kind } = await parseJsonBody(request, bodySchema);
  return ok(createSignedUpload(kind, user.id));
});
