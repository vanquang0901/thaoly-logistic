-- NM Tracking, đợt 2: loại ghi chú, MAX GROSS, lô nhiều container, thu hồi link / đổi tài xế,
-- mở khóa dữ liệu có lý do và lưu phiên bản cũ.
--
-- Vẫn giữ nguyên tắc của đợt 1: RLS chỉ có policy ĐỌC, mọi thao tác ghi đi qua Server Action.

-- ---------------------------------------------------------------------------
-- Ghi chú nội bộ có loại: thông tin / cần xử lý gấp / đã báo khách
-- ---------------------------------------------------------------------------
alter table public.trip_notes
  add column kind text not null default 'info'
    check (kind in ('info', 'urgent', 'customer_informed'));

-- ---------------------------------------------------------------------------
-- Chuyến điều xe
-- ---------------------------------------------------------------------------
alter table public.trips
  -- MAX GROSS in trên cửa container (đọc từ ảnh ở mốc 1); VGM không được vượt số này.
  add column max_gross_kg numeric check (max_gross_kg > 0),
  -- Lô có nhiều container: mỗi container là một chuyến riêng, cùng mã Job.
  add column container_seq smallint not null default 1 check (container_seq between 1 and 99),
  -- Văn phòng thu hồi link: tài xế không mở và không cập nhật được cho tới khi được cấp link mới.
  add column link_revoked_at timestamptz;

-- Trước đây mỗi mã Job chỉ có một chuyến; nay là một chuyến cho mỗi container của Job.
alter table public.trips drop constraint trips_job_code_key;
alter table public.trips add constraint trips_job_container_key unique (job_code, container_seq);

-- Nhật ký có thêm: đổi tài xế, thu hồi / cấp lại link, đổi booking hoặc giờ cắt máng.
alter table public.trip_events drop constraint trip_events_kind_check;
alter table public.trip_events add constraint trip_events_kind_check check (kind in (
  'created', 'accepted', 'declined', 'milestone', 'milestone_undone',
  'data_confirmed', 'data_unconfirmed', 'discrepancy',
  'incident', 'incident_cleared', 'incident_resolved', 'cancelled',
  'driver_changed', 'link_revoked', 'link_reissued', 'schedule_changed'
));

-- ---------------------------------------------------------------------------
-- Phiên bản dữ liệu hiện trường đã bị thay thế: lưu lại mỗi lần mở khóa dữ liệu đã xác nhận.
-- ---------------------------------------------------------------------------
create table public.trip_data_revisions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 1000),
  container_no text,
  seal_no text,
  cargo_weight_kg numeric,
  tare_weight_kg numeric,
  max_gross_kg numeric,
  confirmed_at timestamptz,                               -- lần xác nhận bị mở khóa
  confirmed_by uuid references public.profiles (id),
  unlocked_by uuid references public.profiles (id),
  created_at timestamptz not null default now()           -- thời điểm mở khóa
);

create index trip_data_revisions_trip_id_idx on public.trip_data_revisions (trip_id, created_at);
create index trip_data_revisions_confirmed_by_idx on public.trip_data_revisions (confirmed_by);
create index trip_data_revisions_unlocked_by_idx on public.trip_data_revisions (unlocked_by);

alter table public.trip_data_revisions enable row level security;

-- Chỉ nhân viên văn phòng xem được lịch sử phiên bản.
create policy "trip_data_revisions: staff only" on public.trip_data_revisions
  for select to authenticated
  using ((select private.is_staff()));

revoke all on public.trip_data_revisions from anon, authenticated;
grant select on public.trip_data_revisions to authenticated;
grant all on public.trip_data_revisions to service_role;
