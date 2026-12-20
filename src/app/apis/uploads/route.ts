import { z } from "zod";

import { authRoute, parseJsonBody } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { deleteUpload } from "@/lib/cloudinary/server";

const bodySchema = z.object({
  publicId: z.string().min(1).max(500),
  resourceType: z.enum(["image", "raw"]),
});

/**
 * DELETE /apis/uploads — xoá vĩnh viễn một file đã upload (private, chỉ người upload xoá được).
 * Body: { "publicId": "...", "resourceType": "image" | "raw" }
 */
export const DELETE = authRoute(async (request, { user }) => {
  const { publicId, resourceType } = await parseJsonBody(request, bodySchema);
  await deleteUpload(publicId, resourceType, user.id);
  return ok({ deleted: true });
});
