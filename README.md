# Thaoly Logistic

Ứng dụng Next.js 16 (App Router, thư mục `src/`) dùng Supabase làm database + xác thực, Cloudinary để lưu file/hình ảnh, giao diện bằng shadcn/ui + Tailwind CSS, deploy trên Vercel.

## Bắt đầu

```bash
npm install
cp .env.example .env.local   # rồi điền thông tin Supabase
npm run dev                  # http://localhost:3000
```

Yêu cầu Node.js 24 (xem `.nvmrc`).

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Chạy local |
| `npm run build` / `npm start` | Build và chạy bản production |
| `npm run lint` | ESLint |
| `npm run typecheck` | Sinh route types + kiểm tra TypeScript |
| `npm run user:create -- 0901234567` | Tạo tài khoản đăng nhập bằng số điện thoại (cần `SUPABASE_SECRET_KEY`) |
| `npm run db:types` | Sinh `src/lib/supabase/database.types.ts` từ schema Supabase (cần `SUPABASE_PROJECT_ID`, đã `npx supabase login`) |

## Cấu trúc

```
src/
├─ proxy.ts                  # Proxy (tên mới của Middleware): làm mới phiên + chặn route private
├─ config/
│  ├─ site.ts                # Tên, mô tả, URL site (SEO)
│  └─ routes.ts              # Khai báo route public / private / auth
├─ app/
│  ├─ layout.tsx             # Metadata mặc định toàn site
│  ├─ robots.ts              # -> /robots.txt
│  ├─ sitemap.ts             # -> /sitemap.xml
│  ├─ opengraph-image.tsx    # Ảnh chia sẻ link
│  ├─ (public)/              # Route PUBLIC: "/" và "/login"
│  ├─ (private)/             # Route PRIVATE (sau đăng nhập): "/dashboard"
│  └─ apis/                  # API, tiền tố /apis/...
├─ components/
│  ├─ ui/                    # Component shadcn/ui (button, input, card, ...)
│  ├─ upload/                # FileUploader, CloudinaryImage
│  └─ theme-provider.tsx     # Dark mode (next-themes)
└─ lib/
   ├─ supabase/              # client (browser) · server · proxy · admin · database.types
   ├─ auth/                  # dal.ts (getCurrentUser, requireUser) · actions.ts (login, logout)
   ├─ api/                   # route(), authRoute(), ok(), fail(), ApiError
   └─ cloudinary/            # upload-kinds · server (ký, xoá) · upload (client) · image (URL ảnh)
```

## Biến môi trường

Xem `.env.example`. Tối thiểu cần `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
Thiếu hai biến này app vẫn chạy, nhưng mọi route private đều bị chuyển về `/login` và không đăng nhập được.
Chức năng upload cần thêm `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` và `CLOUDINARY_API_SECRET`.

## Xác thực: route public và private

- Đăng nhập bằng **số điện thoại + mã OTP qua SMS** hoặc email + mật khẩu (Supabase Auth). Không có trang đăng ký: tài khoản do quản trị viên tạo (xem mục dưới).
- **Proxy** (`src/proxy.ts`) chạy ở mỗi request: làm mới phiên, chuyển khách chưa đăng nhập từ route private về `/login?next=...`, và chuyển người đã đăng nhập khỏi `/login`.
- **DAL** (`src/lib/auth/dal.ts`) là lớp kiểm tra thật sự: mỗi page private, Server Action và API private đều phải gọi `requireUser()` / `authRoute()`.

### Đăng nhập bằng số điện thoại (Supabase Phone Auth)

Cấu hình một lần trên Supabase Dashboard:

1. **Authentication → Sign In / Providers → Phone**: bật provider và điền thông tin nhà cung cấp SMS (Twilio, Twilio Verify, MessageBird, Vonage hoặc TextLocal).
2. Muốn dùng nhà cung cấp trong nước (SMS brandname, Zalo ZNS): tạo **Send SMS Hook** trong Authentication → Hooks. Supabase gọi hook với số điện thoại ở `user.phone` và mã ở `sms.otp`; hook gọi API của nhà cung cấp rồi trả về HTTP 200.
3. Tắt **Allow new users to sign up** (hệ thống nội bộ, không cho tự đăng ký).
4. Xem lại **Authentication → Rate Limits** (mặc định 30 SMS/giờ cho cả project, mỗi số 60 giây mới gửi lại được) và bật CAPTCHA nếu sau này mở đăng ký công khai.

Tạo tài khoản cho một số điện thoại:

```bash
npm run user:create -- 0901234567
```

Thử không tốn SMS: trong cấu hình Phone provider có mục số điện thoại thử nghiệm với mã cố định (vd. `84901234567=123456`). Provider vẫn phải được bật, nhưng điền thông tin giả cũng được.

Ghi chú về code:

- Số nhập vào được chuẩn hoá về dạng `+84...` (`src/lib/auth/phone.ts`); chỉ nhận số di động Việt Nam.
- Số chưa có tài khoản vẫn được chuyển sang bước nhập mã (nhưng không có SMS nào được gửi), để không lộ số nào đã đăng ký.
- Muốn bỏ đăng nhập bằng email: xoá tab Email trong `src/app/(public)/login/page.tsx` và tắt Email provider trên Supabase.

Thêm một trang private mới, ví dụ `/orders`:

1. Thêm `"/orders"` vào `PRIVATE_ROUTE_PREFIXES` trong `src/config/routes.ts`.
2. Tạo `src/app/(private)/orders/page.tsx` theo mẫu `dashboard/page.tsx`: phần tĩnh render ngay, phần đọc dữ liệu nằm trong `<Suspense>` và gọi `await requireUser()`.

Thêm một trang public mới: tạo trong `src/app/(public)/`, export `metadata` (title, description, `alternates.canonical`) và thêm đường dẫn vào `SITEMAP_ROUTES`.

## API (`/apis/...`)

Mọi phản hồi dùng chung một định dạng:

```jsonc
{ "success": true, "data": { } }
{ "success": false, "error": { "code": "UNAUTHORIZED", "message": "..." } }
```

```ts
// src/app/apis/orders/route.ts
import { z } from "zod";
import { authRoute, parseJsonBody } from "@/lib/api/handler";
import { created, ok } from "@/lib/api/response";

// Private: chưa đăng nhập -> 401 JSON. `supabase` mang phiên người dùng nên chịu ràng buộc RLS.
export const GET = authRoute(async (_request, { supabase }) => {
  const { data, error } = await supabase.from("orders").select("*");
  if (error) throw error;
  return ok(data);
});

export const POST = authRoute(async (request, { supabase, user }) => {
  const body = await parseJsonBody(request, z.object({ code: z.string().min(1) })); // sai -> 422
  // ...
  return created({ id: "..." });
});
```

- API public dùng `route()` thay cho `authRoute()`.
- Lỗi có chủ đích: `throw ApiError.notFound("...")`, `ApiError.forbidden()`, ...
- Có sẵn: `GET /apis/health` (public), `GET /apis/me` (private). Đường dẫn chưa định nghĩa trả 404 JSON.

## Giao diện: shadcn/ui + Tailwind CSS v4

- Cấu hình shadcn ở `components.json` (style `radix-nova`, màu nền `neutral`, icon `lucide`). Component nằm trong `src/components/ui/` và là mã nguồn của dự án — sửa trực tiếp được.
- Thêm component: `npx shadcn@latest add dialog table select` (xem danh sách: `npx shadcn@latest search`).
- Màu sắc, bo góc, font là biến CSS trong `src/app/globals.css` (`:root` cho giao diện sáng, `.dark` cho giao diện tối). Dùng qua class Tailwind: `bg-background`, `text-muted-foreground`, `border-border`, `bg-primary`, ...
- Dark mode theo cài đặt hệ điều hành (next-themes, class `.dark`). Muốn có nút đổi giao diện: gọi `useTheme()` từ `next-themes` trong một Client Component.

## Upload file / hình ảnh (Cloudinary)

File được trình duyệt gửi **thẳng lên Cloudinary**, không đi qua server của mình (tránh giới hạn 4.5 MB của Vercel Functions):

1. Client gọi `POST /apis/uploads/signature` (cần đăng nhập) để lấy chữ ký. API secret không rời server.
2. Client gửi file kèm chữ ký lên Cloudinary. Thư mục lưu, định dạng ảnh cho phép và người upload đã được ký nên client không sửa được.
3. Lưu `publicId` (và `resourceType`) trả về vào database để dùng lại.

```tsx
"use client";
import { FileUploader } from "@/components/upload/file-uploader";
import { CloudinaryImage } from "@/components/upload/cloudinary-image";

// Ô kéo-thả có thanh tiến độ; onChange trả về danh sách file đã upload xong.
<FileUploader kind="image" multiple onChange={(files) => setImages(files)} />

// Hiển thị ảnh: Cloudinary tự chọn định dạng (WebP/AVIF), chất lượng và kích thước.
<CloudinaryImage src={image.publicId} alt="Ảnh hàng hoá" width={640} height={480} />
```

- Loại file được nhận (`image`, `document`), định dạng và dung lượng tối đa khai báo ở `src/lib/cloudinary/upload-kinds.ts`.
- Tự viết giao diện upload: dùng `uploadFile(file, kind, { onProgress })` từ `src/lib/cloudinary/upload.ts`.
- `DELETE /apis/uploads` xoá vĩnh viễn một file; chỉ người đã upload file đó mới xoá được.
- File được lưu trong `thaoly-logistic/images` và `thaoly-logistic/documents` trên Cloudinary (đổi thư mục gốc bằng `CLOUDINARY_UPLOAD_FOLDER`).
- Định dạng **tài liệu** chỉ được kiểm tra ở trình duyệt (Cloudinary không kiểm tra nội dung file "raw"); định dạng **ảnh** được Cloudinary kiểm tra.
- Nếu link PDF trả về lỗi trên tài khoản Cloudinary miễn phí: bật "Allow delivery of PDF and ZIP files" trong Settings → Security.

## SEO

- Sửa tên, mô tả, từ khoá ở `src/config/site.ts`.
- `robots.txt` chặn `/apis/`, `/login` và các route private; trang private và trang login có thẻ `noindex`.
- Bản preview trên Vercel tự động bị chặn index hoàn toàn; chỉ bản production được index.
- Thay `src/app/favicon.ico` và (tuỳ chọn) đặt `src/app/opengraph-image.png` 1200×630 để dùng ảnh thiết kế riêng.

## Deploy lên Vercel

1. Đẩy code lên GitHub, vào Vercel → **Add New Project** → chọn repo (Vercel tự nhận Next.js, không cần chỉnh lệnh build).
2. Khai báo biến môi trường trong **Project Settings → Environment Variables** theo `.env.example`. Đặt `NEXT_PUBLIC_SITE_URL` = domain chính thức cho môi trường Production.
3. Trong Supabase → **Authentication → URL Configuration**, đặt **Site URL** là domain production.
4. Deploy. Kiểm tra `/robots.txt`, `/sitemap.xml` và `/apis/health` trên domain thật.

`vercel.json` đặt vùng chạy function là `sin1` (Singapore). Nên chọn project Supabase cùng vùng để giảm độ trễ; nếu Supabase ở vùng khác, đổi `regions` cho khớp.
