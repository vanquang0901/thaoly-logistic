-- NM Tracking: tài khoản theo vai trò, chuyến điều xe, mốc hành trình, sự cố, ghi chú, giấy tờ.
--
-- Nguyên tắc bảo mật:
--   * RLS bật trên mọi bảng. Người dùng đăng nhập chỉ có quyền ĐỌC, theo vai trò.
--   * Mọi thao tác GHI đi qua Server Action của ứng dụng (đã kiểm tra quyền) bằng secret key,
--     nên không có policy insert/update/delete cho `authenticated`: gọi thẳng Data API để ghi sẽ bị từ chối.

create schema if not exists private;

create type public.user_role as enum ('admin', 'forwarder', 'driver');

-- ---------------------------------------------------------------------------
-- Hồ sơ người dùng: vai trò là nguồn sự thật cho phân quyền (không dùng user_metadata).
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null,
  full_name text not null,
  email text,
  phone text,                -- dạng +84..., chỉ có với tài xế
  carrier text,              -- nhà xe của tài xế
  truck_plate text,          -- biển số đầu kéo thường dùng
  trailer_plate text,        -- biển số rơ moóc thường dùng
  is_active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Vai trò của người đang đăng nhập (null nếu chưa có hồ sơ hoặc đã bị khoá).
-- SECURITY DEFINER để policy của chính bảng profiles không tự gọi lại nó; đặt trong schema
-- `private` (không lộ qua Data API) và chỉ trả về vai trò của auth.uid().
create function private.app_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid()) and p.is_active
$$;

create function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.app_role()) in ('admin', 'forwarder'), false)
$$;

revoke all on function private.app_role() from public;
revoke all on function private.is_staff() from public;
grant usage on schema private to authenticated;
grant execute on function private.app_role() to authenticated;
grant execute on function private.is_staff() to authenticated;

-- ---------------------------------------------------------------------------
-- Chuyến điều xe
-- ---------------------------------------------------------------------------
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                 -- mã trong link gửi tài xế: /c/<code>
  -- 1. Lô hàng
  job_code text not null unique,
  customer text not null,
  booking_no text,
  hbl_no text,
  shipping_line text,
  container_type text not null,
  port text not null,
  cutoff_at timestamptz not null,
  si_deadline_at timestamptz,
  vgm_deadline_at timestamptz,
  -- 2. Nhà xe và tài xế
  carrier text not null,
  driver_id uuid not null references public.profiles (id),
  truck_plate text not null,
  trailer_plate text,
  -- 3. Kế hoạch vận chuyển
  pickup_place text not null,
  pickup_at timestamptz not null,
  warehouse text not null,
  driver_note text,
  -- Cảnh báo tự động (giờ)
  alert_cutoff_hours numeric not null default 4 check (alert_cutoff_hours >= 0),
  alert_stale_hours numeric not null default 2 check (alert_stale_hours > 0),
  -- Trạng thái
  owner_id uuid not null references public.profiles (id),  -- người phụ trách lô hàng
  status text not null default 'assigned'
    check (status in ('assigned', 'accepted', 'declined', 'completed', 'cancelled')),
  current_step smallint not null default 0 check (current_step between 0 and 5),
  last_event_at timestamptz,
  completed_at timestamptz,
  -- Dữ liệu từ hiện trường
  container_no text,
  seal_no text,
  cargo_weight_kg numeric check (cargo_weight_kg > 0),
  tare_weight_kg numeric check (tare_weight_kg > 0),
  data_confirmed_at timestamptz,
  data_confirmed_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index trips_driver_id_idx on public.trips (driver_id);
create index trips_owner_id_idx on public.trips (owner_id);
create index trips_cutoff_at_idx on public.trips (cutoff_at);

-- Nhật ký của chuyến: nhận chuyến, từng mốc, sửa mốc, xác nhận dữ liệu, sự cố...
create table public.trip_events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind text not null check (kind in (
    'created', 'accepted', 'declined', 'milestone', 'milestone_undone',
    'data_confirmed', 'data_unconfirmed', 'discrepancy',
    'incident', 'incident_cleared', 'incident_resolved', 'cancelled'
  )),
  step smallint check (step between 1 and 5),
  payload jsonb not null default '{}'::jsonb,  -- số container, seal, trọng lượng, ảnh, lý do...
  lat double precision,
  lng double precision,
  actor_id uuid references public.profiles (id),
  voided_at timestamptz,                       -- mốc đã bị "Sửa lại"
  created_at timestamptz not null default now()
);

create index trip_events_trip_id_idx on public.trip_events (trip_id, created_at);
create index trip_events_created_at_idx on public.trip_events (created_at desc);

create table public.trip_incidents (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  reason text not null,
  step smallint not null,                      -- mốc đang thực hiện khi báo
  lat double precision,
  lng double precision,
  reported_by uuid references public.profiles (id),
  reported_at timestamptz not null default now(),
  driver_cleared_at timestamptz,               -- tài xế bấm "Sự cố đã hết"
  resolved_at timestamptz,                     -- văn phòng ghi nhận đã xử lý
  resolved_by uuid references public.profiles (id),
  resolution text
);

create index trip_incidents_trip_id_idx on public.trip_incidents (trip_id);
create index trip_incidents_open_idx on public.trip_incidents (trip_id) where resolved_at is null;

create table public.trip_notes (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index trip_notes_trip_id_idx on public.trip_notes (trip_id, created_at);

create table public.trip_documents (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind text not null check (kind in ('booking', 'release_order')),
  name text not null,
  url text not null,
  public_id text not null,
  resource_type text not null,
  bytes integer,
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index trip_documents_trip_id_idx on public.trip_documents (trip_id);

-- ---------------------------------------------------------------------------
-- Row Level Security: chỉ có policy ĐỌC.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_events enable row level security;
alter table public.trip_incidents enable row level security;
alter table public.trip_notes enable row level security;
alter table public.trip_documents enable row level security;

-- Hồ sơ: mỗi người đọc hồ sơ của mình; nhân viên văn phòng đọc mọi hồ sơ.
create policy "profiles: own or staff" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_staff()));

-- Chuyến: nhân viên đọc mọi chuyến; tài xế chỉ đọc chuyến của mình.
create policy "trips: staff or assigned driver" on public.trips
  for select to authenticated
  using (
    (select private.is_staff())
    or (driver_id = (select auth.uid()) and (select private.app_role()) = 'driver')
  );

create policy "trip_events: staff or assigned driver" on public.trip_events
  for select to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1 from public.trips t
      where t.id = trip_id and t.driver_id = (select auth.uid()) and (select private.app_role()) = 'driver'
    )
  );

create policy "trip_incidents: staff or assigned driver" on public.trip_incidents
  for select to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1 from public.trips t
      where t.id = trip_id and t.driver_id = (select auth.uid()) and (select private.app_role()) = 'driver'
    )
  );

create policy "trip_documents: staff or assigned driver" on public.trip_documents
  for select to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1 from public.trips t
      where t.id = trip_id and t.driver_id = (select auth.uid()) and (select private.app_role()) = 'driver'
    )
  );

-- Ghi chú nội bộ: chỉ nhân viên văn phòng.
create policy "trip_notes: staff only" on public.trip_notes
  for select to authenticated
  using ((select private.is_staff()));

-- Quyền ở mức bảng: người đăng nhập chỉ được SELECT; khách (anon) không có quyền gì.
revoke all on public.profiles, public.trips, public.trip_events, public.trip_incidents,
  public.trip_notes, public.trip_documents from anon, authenticated;
grant select on public.profiles, public.trips, public.trip_events, public.trip_incidents,
  public.trip_notes, public.trip_documents to authenticated;
grant all on public.profiles, public.trips, public.trip_events, public.trip_incidents,
  public.trip_notes, public.trip_documents to service_role;
