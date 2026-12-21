# Lê Nguyễn Thảo Ly — MSSV: 23132064

Ứng dụng Next.js 16 (App Router, thư mục `src/`) dùng Supabase làm database + xác thực, Cloudinary để lưu file/hình ảnh, giao diện bằng shadcn/ui + Tailwind CSS, deploy trên Vercel.

## Bắt đầu

```bash
pnpm install
cp .env.example .env.local   # rồi điền thông tin Supabase
npm run dev                  # http://localhost:3000
```

Yêu cầu Node.js 24 (xem `.nvmrc`). Dự án dùng pnpm (`pnpm-lock.yaml`); đừng chạy `npm install` để không sinh lại `package-lock.json`, vì Vercel chọn trình quản lý gói theo lockfile có trong repo. Các lệnh `npm run ...` bên dưới vẫn dùng được.

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Chạy local |
| `npm run build` / `npm start` | Build và chạy bản production |
| `npm run lint` | ESLint |
| `npm run typecheck` | Sinh route types + kiểm tra TypeScript |
| `ADMIN_PASSWORD='...' npm run admin:create -- admin@congty.vn "Họ Tên"` | Tạo quản trị viên đầu tiên (cần `SUPABASE_SECRET_KEY`, đã chạy migration) |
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
│  ├─ (private)/             # Route PRIVATE (sau đăng nhập): (office)/ có menu navy bên trái, (plain)/ cho tài xế
│  └─ apis/                  # API, tiền tố /apis/...
├─ components/
│  ├─ ui/                    # Component shadcn/ui (button, input, card, ...)
│  ├─ upload/                # FileUploader, CloudinaryImage
│  └─ theme-provider.tsx     # Luôn dùng giao diện sáng (next-themes, forcedTheme)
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

Tài khoản tài xế (đăng nhập bằng số điện thoại) do quản trị viên tạo trong màn hình **Tài khoản**, xem mục "Theo dõi vận chuyển nội địa" bên dưới.

Thử không tốn SMS: trong cấu hình Phone provider có mục số điện thoại thử nghiệm với mã cố định (vd. `84901XXXXXX=123456`). Provider vẫn phải được bật, nhưng điền thông tin giả cũng được.

Ghi chú về code:

- Số nhập vào được chuẩn hoá về dạng `+84...` (`src/lib/auth/phone.ts`); chỉ nhận số di động Việt Nam.
- Số chưa có tài khoản vẫn được chuyển sang bước nhập mã (nhưng không có SMS nào được gửi), để không lộ số nào đã đăng ký.
- Muốn bỏ đăng nhập bằng email: xoá tab Email trong `src/app/(public)/login/page.tsx` và tắt Email provider trên Supabase.

Thêm một trang private mới, ví dụ `/orders`:

1. Thêm `"/orders"` vào `PRIVATE_ROUTE_PREFIXES` trong `src/config/routes.ts`.
2. Tạo `src/app/(private)/(office)/orders/page.tsx` theo mẫu `dashboard/page.tsx`: phần tĩnh render ngay, phần đọc dữ liệu nằm trong `<Suspense>` và gọi `await requirePermission(...)`. Thêm mục menu trong `(office)/layout.tsx`; mục nào đang mở được tính trong `src/components/layout/nav-links.tsx`.

Thêm một trang public mới: tạo trong `src/app/(public)/`, export `metadata` (title, description, `alternates.canonical`) và thêm đường dẫn vào `SITEMAP_ROUTES`.

## Theo dõi vận chuyển nội địa (NM Tracking)

Văn phòng tạo chuyến điều xe, tài xế cập nhật 5 mốc (lấy rỗng → đến kho → đóng hàng xong → rời kho → hạ bãi) trên điện thoại, văn phòng theo dõi và xác nhận dữ liệu để lập SI, VGM.

### Vai trò và quyền

| Vai trò | Đăng nhập | Được làm |
| --- | --- | --- |
| Quản trị viên (`admin`) | Email + mật khẩu | Mọi quyền của Bộ phận giao nhận, cộng thêm tạo / khoá tài khoản |
| Bộ phận giao nhận (`forwarder`) | Email + mật khẩu | Xem Tổng quan và chi tiết lô hàng, tạo chuyến và gửi link, ghi chú nội bộ, cập nhật mốc thay tài xế, xác nhận dữ liệu hiện trường, xử lý sự cố |
| Tài xế (`driver`) | Số điện thoại + mã SMS | Chỉ thấy chuyến được giao cho mình: nhận / từ chối, cập nhật 5 mốc, sửa mốc vừa ghi, báo sự cố |

Bảng quyền nằm ở `src/lib/auth/roles.ts` (`PERMISSIONS`); màn hình Tài khoản hiển thị đúng bảng này.

Phân quyền được kiểm tra ở ba lớp:

1. **Trang**: mỗi trang private gọi `requirePermission(...)` hoặc `requireDriver()` (`src/lib/auth/dal.ts`). Vai trò đọc từ bảng `profiles` ở mỗi request, nên khoá tài khoản có hiệu lực ngay.
2. **Server Action**: mọi thao tác ghi đi qua `src/lib/trips/actions.ts` và `src/lib/users/actions.ts`; mỗi action tự kiểm tra vai trò và trạng thái chuyến rồi mới ghi bằng khoá bí mật ở server.
3. **Database (RLS)**: người dùng chỉ có quyền `select`. Văn phòng đọc được mọi chuyến; tài xế chỉ đọc được chuyến của mình và không đọc được ghi chú nội bộ. Không ai ghi thẳng vào bảng qua Data API được.

### Màn hình

| Đường dẫn | Ai dùng | Nội dung |
| --- | --- | --- |
| `/dashboard` | Văn phòng | Tổng quan: 4 ô lọc (Cần xử lý, Đang vận chuyển, Đã hạ bãi, Tất cả), danh sách chuyến, thông báo gần đây, giờ cắt máng hôm nay |
| `/trips/new` | Văn phòng | Tạo chuyến điều xe, đính kèm giấy tờ lấy rỗng, tạo link cho tài xế |
| `/trips/[id]` | Văn phòng | Chi tiết lô hàng: hành trình 5 mốc, sự cố, ghi chú nội bộ, dữ liệu hiện trường và VGM, hạn chót, nhà xe và tài xế |
| `/users` | Quản trị viên | Thêm tài khoản văn phòng (email + mật khẩu) hoặc tài xế (số điện thoại), khoá / mở khoá, bảng "Ai được làm gì" |
| `/driver` | Tài xế | Danh sách chuyến của tôi |
| `/c/[code]` | Tài xế | Link chuyến gửi qua Zalo / SMS: nhận chuyến, giấy tờ, cập nhật từng mốc, báo sự cố |

Cảnh báo (trễ mốc, tài xế không cập nhật, quá giờ chưa nhận chuyến, sự cố) được tính lúc mở trang từ giờ cắt máng và hai ngưỡng đặt khi tạo chuyến (`src/lib/trips/status.ts`); hệ thống chưa tự gửi thông báo ra ngoài.

Ảnh ở mốc 1, 3, 5 và file Booking Confirmation chỉ bắt buộc khi đã cấu hình Cloudinary.

### Cài đặt lần đầu

1. Tạo bảng và phân quyền: mở `supabase/migrations/20261221000000_nm_tracking.sql`, dán vào **SQL Editor** của project Supabase rồi chạy (hoặc `npx supabase link` + `npx supabase db push`).
2. Tạo quản trị viên đầu tiên:

   ```bash
   ADMIN_PASSWORD='mat-khau-it-nhat-8-ky-tu' npm run admin:create -- admin@congty.vn "Họ Tên"
   ```

3. Đăng nhập bằng email đó, vào **Tài khoản** để thêm Bộ phận giao nhận và tài xế.
4. (Tuỳ chọn) đặt `NEXT_PUBLIC_OFFICE_PHONE` để hiện nút "Gọi văn phòng" trên màn hình tài xế.

### Chạy thử với Supabase trên máy

Cần Docker. `supabase/config.jsonc` đã bật đăng nhập bằng số điện thoại với số thử `0901234567`, mã `123456`.

```bash
SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN=placeholder npx supabase start
```

Lệnh in ra URL và khoá của stack cục bộ; đặt chúng vào `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` khi chạy app. Dừng bằng `npx supabase stop`.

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
- Giao diện sáng theo thiết kế NM Tracking: bảng màu ở `:root` trong `src/app/globals.css` (navy `#0f2a4a`, xanh chính `#1f4e8c`, nền `#f5f7fa`), font Be Vietnam Pro. Dark mode đang tắt (`forcedTheme="light"` trong `src/components/theme-provider.tsx`).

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
