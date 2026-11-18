-- FotoControl Eventos · esquema completo
-- Ejecutar en el SQL Editor de un proyecto Supabase nuevo.

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text,
  created_at timestamptz not null default now()
);
create unique index if not exists admins_username_key on public.admins (lower(username));

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  academy text not null check (char_length(btrim(academy)) between 2 and 120),
  event_date date not null,
  event_time time,
  timezone text not null default 'America/Mazatlan',
  registration_deadline timestamptz not null,
  status text not null default 'draft' check (status in ('draft','open','closed','in_progress','finished')),
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

-- Accesos privados de maestras: un enlace = un espacio de trabajo independiente
create table public.teacher_accesses (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  token text not null unique check (char_length(token) >= 32),
  label text check (label is null or char_length(btrim(label)) <= 60),
  status text not null default 'active' check (status in ('active','revoked')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index teacher_accesses_event on public.teacher_accesses(event_id);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  access_id uuid references public.teacher_accesses(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  folio text not null unique,
  position int not null default 0,
  submission_key uuid,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index groups_access_key on public.groups(access_id, submission_key) where submission_key is not null;
create index groups_event_pos on public.groups(event_id, position);
create index groups_access on public.groups(access_id);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  position int not null default 0,
  attendance text not null default 'present' check (attendance in ('present','absent')),
  created_at timestamptz not null default now()
);
create unique index students_group_name on public.students(group_id, lower(full_name));
create index students_group_pos on public.students(group_id, position);

create table public.student_photos (
  student_id uuid not null references public.students(id) on delete cascade,
  pose smallint not null check (pose between 1 and 3),
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (student_id, pose)
);

create table public.group_photos (
  group_id uuid not null references public.groups(id) on delete cascade,
  shot smallint not null check (shot between 1 and 2),
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (group_id, shot)
);

create table public.session_log (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  action text not null,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  bucket text primary key,
  window_start timestamptz not null,
  hits int not null
);

-- ===== RLS: solo el administrador toca las tablas directamente =====
alter table public.admins enable row level security;
alter table public.events enable row level security;
alter table public.teacher_accesses enable row level security;
alter table public.groups enable row level security;
alter table public.students enable row level security;
alter table public.student_photos enable row level security;
alter table public.group_photos enable row level security;
alter table public.session_log enable row level security;
alter table public.rate_limits enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = (select auth.uid())) $$;
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

drop policy if exists admins_self on public.admins;
create policy admins_self on public.admins for select to authenticated using (user_id = (select auth.uid()));
create policy events_admin on public.events for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy accesses_admin on public.teacher_accesses for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy groups_admin on public.groups for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy students_admin on public.students for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy sphotos_admin on public.student_photos for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy gphotos_admin on public.group_photos for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy slog_admin on public.session_log for select to authenticated using (public.is_admin());

-- ===== Utilidades internas =====
create or replace function public.make_folio() returns text
language plpgsql set search_path = ''
as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text := ''; i int;
begin
  for i in 1..6 loop s := s || substr(alphabet, 1 + floor(random()*32)::int, 1); end loop;
  return 'GR-' || s;
end $$;

create or replace function public.new_token() returns text
language sql volatile set search_path = ''
as $$ select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') $$;

create or replace function public.check_rate(p_key text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = ''
as $$
declare h int;
begin
  insert into public.rate_limits(bucket, window_start, hits) values (p_key, now(), 1)
  on conflict (bucket) do update set
    hits = case when public.rate_limits.window_start < now() - p_window then 1 else public.rate_limits.hits + 1 end,
    window_start = case when public.rate_limits.window_start < now() - p_window then now() else public.rate_limits.window_start end
  returning hits into h;
  if h > p_max then raise exception 'Demasiados intentos. Espera un momento e inténtalo de nuevo.'; end if;
end $$;

create or replace function public.client_ip() returns text
language sql stable set search_path = ''
as $$ select split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', 'unknown'), ',', 1) $$;

create or replace function public.require_admin() returns void
language plpgsql stable security definer set search_path = ''
as $$ begin if not public.is_admin() then raise exception 'No autorizado'; end if; end $$;

-- Resuelve un token de maestra. Errores: ENLACE_INVALIDO / ACCESO_REVOCADO
create or replace function public.resolve_access(p_token text) returns public.teacher_accesses
language plpgsql security definer set search_path = ''
as $$
declare a public.teacher_accesses;
begin
  perform public.check_rate('teacher:' || public.client_ip(), 1200, interval '1 hour');
  select * into a from public.teacher_accesses where token = coalesce(p_token, '');
  if not found then raise exception 'ENLACE_INVALIDO: Este enlace no es válido.'; end if;
  if a.status <> 'active' then raise exception 'ACCESO_REVOCADO: Este enlace fue revocado. Pide uno nuevo al fotógrafo.'; end if;
  return a;
end $$;

create or replace function public.event_is_open(e public.events) returns boolean
language sql stable set search_path = ''
as $$ select e.status = 'open' and now() < e.registration_deadline $$;

revoke all on function public.make_folio(), public.new_token(), public.check_rate(text,int,interval), public.client_ip(),
  public.require_admin(), public.resolve_access(text), public.event_is_open(public.events) from public, anon, authenticated;

-- ===== API de maestras (anon + token) =====
create or replace function public.teacher_get_workspace(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare a public.teacher_accesses; e public.events; v_groups jsonb;
begin
  a := public.resolve_access(p_token);
  select * into e from public.events where id = a.event_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'folio', g.folio, 'created_at', g.created_at,
      'students', (select count(*) from public.students s where s.group_id = g.id)) order by g.created_at), '[]'::jsonb)
    into v_groups from public.groups g where g.access_id = a.id;
  return jsonb_build_object('event_name', e.name, 'academy', e.academy, 'event_date', e.event_date, 'event_time', e.event_time,
    'deadline', e.registration_deadline, 'is_open', public.event_is_open(e), 'groups', v_groups);
end $$;

create or replace function public.teacher_create_group(p_token text, p_key uuid, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare a public.teacher_accesses; e public.events; g public.groups; v_id uuid; v_folio text; tries int := 0;
begin
  a := public.resolve_access(p_token);
  if p_key is null then raise exception 'Solicitud no válida'; end if;
  select * into e from public.events where id = a.event_id for share;
  select * into g from public.groups where access_id = a.id and submission_key = p_key;
  if found then return g.id; end if;
  if not public.event_is_open(e) then raise exception 'CERRADO: El registro está cerrado.'; end if;
  p_name := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  if char_length(p_name) not between 1 and 80 then raise exception 'Escribe el nombre del grupo.'; end if;
  if (select count(*) from public.groups where access_id = a.id) >= 100 then raise exception 'Se alcanzó el máximo de grupos para este acceso.'; end if;
  loop
    tries := tries + 1; v_folio := public.make_folio();
    begin
      insert into public.groups(event_id, access_id, name, folio, position, submission_key)
      values (e.id, a.id, p_name, v_folio, coalesce((select max(position) + 1 from public.groups where event_id = e.id), 0), p_key)
      returning id into v_id;
      exit;
    exception when unique_violation then
      select * into g from public.groups where access_id = a.id and submission_key = p_key;
      if found then return g.id; end if;
      if tries > 10 then raise; end if;
    end;
  end loop;
  return v_id;
end $$;

create or replace function public.teacher_get_group(p_token text, p_group uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare a public.teacher_accesses; e public.events; g public.groups; v_students jsonb;
begin
  a := public.resolve_access(p_token);
  select * into e from public.events where id = a.event_id;
  select * into g from public.groups where id = p_group and access_id = a.id;
  if not found then raise exception 'GRUPO_NO_ENCONTRADO: El grupo no existe en este acceso.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.full_name) order by s.position), '[]'::jsonb)
    into v_students from public.students s where s.group_id = g.id;
  return jsonb_build_object('event_name', e.name, 'academy', e.academy, 'deadline', e.registration_deadline,
    'is_open', public.event_is_open(e), 'id', g.id, 'name', g.name, 'folio', g.folio, 'students', v_students);
end $$;

create or replace function public.teacher_save_group(p_token text, p_group uuid, p_name text, p_students jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  a public.teacher_accesses; e public.events; g public.groups; it jsonb; s text; k text; v_id uuid; i int := 0;
  v_keys text[] := '{}'; v_ids uuid[] := '{}';
begin
  a := public.resolve_access(p_token);
  select * into e from public.events where id = a.event_id for share;
  select * into g from public.groups where id = p_group and access_id = a.id for update;
  if not found then raise exception 'GRUPO_NO_ENCONTRADO: El grupo no existe en este acceso.'; end if;
  if not public.event_is_open(e) then raise exception 'CERRADO: El registro está cerrado.'; end if;
  p_name := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  if char_length(p_name) not between 1 and 80 then raise exception 'Escribe el nombre del grupo.'; end if;
  if jsonb_typeof(p_students) <> 'array' then raise exception 'Solicitud no válida'; end if;

  for it in select * from jsonb_array_elements(p_students) loop
    s := regexp_replace(btrim(coalesce(it ->> 'name', '')), '\s+', ' ', 'g');
    if s = '' then continue; end if;
    if char_length(s) not between 2 and 120 then raise exception 'Nombre de alumna no válido: %', s; end if;
    k := lower(s);
    if k = any(v_keys) then raise exception 'Nombre repetido: %', s; end if;
    v_keys := v_keys || k;
  end loop;
  if coalesce(array_length(v_keys, 1), 0) < 1 then raise exception 'Agrega al menos una alumna.'; end if;
  if array_length(v_keys, 1) > 500 then raise exception 'Demasiadas alumnas en un grupo.'; end if;

  for it in select * from jsonb_array_elements(p_students) loop
    if coalesce(btrim(it ->> 'name'), '') <> '' and it ->> 'id' is not null then
      begin v_id := (it ->> 'id')::uuid; exception when others then v_id := null; end;
      if v_id is not null and exists (select 1 from public.students where id = v_id and group_id = g.id) then v_ids := v_ids || v_id; end if;
    end if;
  end loop;

  delete from public.students where group_id = g.id and not (id = any(v_ids));
  update public.students set full_name = 'tmp-' || id::text where group_id = g.id;
  for it in select * from jsonb_array_elements(p_students) loop
    s := regexp_replace(btrim(coalesce(it ->> 'name', '')), '\s+', ' ', 'g');
    if s = '' then continue; end if;
    v_id := null;
    if it ->> 'id' is not null then begin v_id := (it ->> 'id')::uuid; exception when others then v_id := null; end; end if;
    if v_id is not null and v_id = any(v_ids) then
      update public.students set full_name = s, position = i where id = v_id;
    else
      insert into public.students(group_id, full_name, position) values (g.id, s, i);
    end if;
    i := i + 1;
  end loop;
  update public.groups set name = p_name where id = g.id;
end $$;

create or replace function public.teacher_delete_group(p_token text, p_group uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.teacher_accesses; e public.events;
begin
  a := public.resolve_access(p_token);
  select * into e from public.events where id = a.event_id for share;
  if not exists (select 1 from public.groups where id = p_group and access_id = a.id) then raise exception 'GRUPO_NO_ENCONTRADO: El grupo no existe en este acceso.'; end if;
  if not public.event_is_open(e) then raise exception 'CERRADO: El registro está cerrado.'; end if;
  delete from public.groups where id = p_group and access_id = a.id;
end $$;

revoke all on function public.teacher_get_workspace(text), public.teacher_create_group(text,uuid,text), public.teacher_get_group(text,uuid),
  public.teacher_save_group(text,uuid,text,jsonb), public.teacher_delete_group(text,uuid) from public, anon, authenticated;
grant execute on function public.teacher_get_workspace(text), public.teacher_create_group(text,uuid,text), public.teacher_get_group(text,uuid),
  public.teacher_save_group(text,uuid,text,jsonb), public.teacher_delete_group(text,uuid) to anon, authenticated;

-- ===== API de administración =====
create or replace function public.admin_login_email(p_username text) returns text
language plpgsql security definer set search_path = ''
as $$
declare v text;
begin
  perform public.check_rate('login:' || public.client_ip(), 30, interval '1 hour');
  select u.email into v from public.admins a join auth.users u on u.id = a.user_id where lower(a.username) = lower(btrim(coalesce(p_username, '')));
  return v;
end $$;

create or replace function public.admin_create_event(p_name text, p_academy text, p_date date, p_time time, p_deadline timestamptz, p_status text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  perform public.require_admin();
  if p_status not in ('draft','open') then raise exception 'Estado inicial no válido'; end if;
  if p_status = 'open' and p_deadline <= now() then raise exception 'La fecha límite ya pasó.'; end if;
  insert into public.events(name, academy, event_date, event_time, registration_deadline, status)
  values (btrim(p_name), btrim(p_academy), p_date, p_time, p_deadline, p_status) returning id into v_id;
  return v_id;
end $$;

create or replace function public.admin_set_event_status(p_event uuid, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
declare pend int; total int; e public.events;
begin
  perform public.require_admin();
  select * into e from public.events where id = p_event;
  if not found then raise exception 'Evento no encontrado'; end if;
  if p_status not in ('draft','open','closed','in_progress','finished') then raise exception 'Estado no válido'; end if;
  if p_status = 'open' and e.registration_deadline <= now() then raise exception 'La fecha límite ya pasó. Amplíala para reabrir los registros.'; end if;
  if p_status = 'finished' then
    select count(*), count(*) filter (where finished_at is null) into total, pend from public.groups where event_id = p_event;
    if total = 0 then raise exception 'El evento no tiene grupos.'; end if;
    if pend > 0 then raise exception 'Faltan % grupo(s) por finalizar.', pend; end if;
    update public.events set status = 'finished', finished_at = now() where id = p_event;
    insert into public.session_log(event_id, action) values (p_event, 'event_finished');
  else
    update public.events set status = p_status, finished_at = null where id = p_event;
    if p_status = 'in_progress' then insert into public.session_log(event_id, action) values (p_event, 'session_started'); end if;
  end if;
end $$;

create or replace function public.admin_create_access(p_event uuid, p_label text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_token text := public.new_token(); n int;
begin
  perform public.require_admin();
  if not exists (select 1 from public.events where id = p_event) then raise exception 'Evento no encontrado'; end if;
  select count(*) + 1 into n from public.teacher_accesses where event_id = p_event;
  insert into public.teacher_accesses(event_id, token, label)
  values (p_event, v_token, coalesce(nullif(btrim(p_label), ''), 'Acceso ' || n)) returning id into v_id;
  return jsonb_build_object('id', v_id, 'token', v_token);
end $$;

create or replace function public.admin_regenerate_access(p_access uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_token text := public.new_token();
begin
  perform public.require_admin();
  update public.teacher_accesses set token = v_token, status = 'active', revoked_at = null where id = p_access;
  if not found then raise exception 'Acceso no encontrado'; end if;
  return v_token;
end $$;

create or replace function public.admin_revoke_access(p_access uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_admin();
  update public.teacher_accesses set status = 'revoked', revoked_at = now() where id = p_access;
  if not found then raise exception 'Acceso no encontrado'; end if;
end $$;

create or replace function public.admin_add_group(p_event uuid, p_name text, p_students text[]) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_folio text; tries int := 0; s text; i int := 0; v_keys text[] := '{}';
begin
  perform public.require_admin();
  loop
    tries := tries + 1; v_folio := public.make_folio();
    begin
      insert into public.groups(event_id, name, folio, position)
      values (p_event, regexp_replace(btrim(p_name), '\s+', ' ', 'g'), v_folio, coalesce((select max(position) + 1 from public.groups where event_id = p_event), 0))
      returning id into v_id;
      exit;
    exception when unique_violation then if tries > 10 then raise; end if;
    end;
  end loop;
  foreach s in array coalesce(p_students, '{}') loop
    s := regexp_replace(btrim(coalesce(s, '')), '\s+', ' ', 'g');
    if s = '' or lower(s) = any(v_keys) then continue; end if;
    v_keys := v_keys || lower(s);
    insert into public.students(group_id, full_name, position) values (v_id, s, i);
    i := i + 1;
  end loop;
  return v_id;
end $$;

create or replace function public.admin_add_student(p_group uuid, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  perform public.require_admin();
  insert into public.students(group_id, full_name, position)
  values (p_group, regexp_replace(btrim(p_name), '\s+', ' ', 'g'), coalesce((select max(position) + 1 from public.students where group_id = p_group), 0))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.admin_reorder_groups(p_event uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_admin();
  update public.groups g set position = x.ord - 1 from unnest(p_ids) with ordinality as x(id, ord) where g.id = x.id and g.event_id = p_event;
end $$;

create or replace function public.admin_reorder_students(p_group uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_admin();
  update public.students s set position = x.ord - 1 from unnest(p_ids) with ordinality as x(id, ord) where s.id = x.id and s.group_id = p_group;
end $$;

-- ===== Sesión fotográfica: escrituras idempotentes (valores absolutos) =====
create or replace function public.set_student_photo(p_student uuid, p_pose smallint, p_done boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare gf timestamptz; att text;
begin
  perform public.require_admin();
  if p_pose not between 1 and 3 then raise exception 'Pose no válida'; end if;
  select g.finished_at, s.attendance into gf, att from public.students s join public.groups g on g.id = s.group_id where s.id = p_student;
  if not found then raise exception 'Alumna no encontrada'; end if;
  if gf is not null then raise exception 'El grupo está finalizado. Reábrelo para corregir.'; end if;
  if att = 'absent' then raise exception 'La alumna está marcada como ausente.'; end if;
  insert into public.student_photos(student_id, pose, done, updated_at) values (p_student, p_pose, p_done, now())
  on conflict (student_id, pose) do update set done = excluded.done, updated_at = now();
end $$;

create or replace function public.set_group_photo(p_group uuid, p_shot smallint, p_done boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare gf timestamptz;
begin
  perform public.require_admin();
  if p_shot not between 1 and 2 then raise exception 'Fotografía no válida'; end if;
  select finished_at into gf from public.groups where id = p_group;
  if not found then raise exception 'Grupo no encontrado'; end if;
  if gf is not null then raise exception 'El grupo está finalizado. Reábrelo para corregir.'; end if;
  insert into public.group_photos(group_id, shot, done, updated_at) values (p_group, p_shot, p_done, now())
  on conflict (group_id, shot) do update set done = excluded.done, updated_at = now();
end $$;

create or replace function public.set_attendance(p_student uuid, p_absent boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare gf timestamptz;
begin
  perform public.require_admin();
  select g.finished_at into gf from public.students s join public.groups g on g.id = s.group_id where s.id = p_student;
  if not found then raise exception 'Alumna no encontrada'; end if;
  if gf is not null then raise exception 'El grupo está finalizado. Reábrelo para corregir.'; end if;
  update public.students set attendance = case when p_absent then 'absent' else 'present' end where id = p_student;
end $$;

create or replace function public.finish_group(p_group uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare pend_s int; pend_g int; n_present int;
begin
  perform public.require_admin();
  perform 1 from public.groups where id = p_group for update;
  if not found then raise exception 'Grupo no encontrado'; end if;
  select count(*) into n_present from public.students where group_id = p_group and attendance = 'present';
  if n_present = 0 then raise exception 'El grupo no tiene alumnas presentes.'; end if;
  select count(*) into pend_s from public.students s
   where s.group_id = p_group and s.attendance = 'present'
     and (select count(*) from public.student_photos sp where sp.student_id = s.id and sp.done) < 3;
  select 2 - count(*) filter (where done) into pend_g from public.group_photos where group_id = p_group;
  if pend_s > 0 then raise exception 'Faltan fotografías individuales de % alumna(s).', pend_s; end if;
  if coalesce(pend_g, 2) > 0 then raise exception 'Faltan fotografías grupales.'; end if;
  update public.groups set finished_at = now() where id = p_group;
  insert into public.session_log(event_id, group_id, action) select event_id, id, 'group_finished' from public.groups where id = p_group;
end $$;

create or replace function public.reopen_group(p_group uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_admin();
  update public.groups set finished_at = null where id = p_group;
  insert into public.session_log(event_id, group_id, action) select event_id, id, 'group_reopened' from public.groups where id = p_group;
end $$;

revoke all on function public.admin_login_email(text), public.admin_create_event(text,text,date,time,timestamptz,text),
  public.admin_set_event_status(uuid,text), public.admin_create_access(uuid,text), public.admin_regenerate_access(uuid),
  public.admin_revoke_access(uuid), public.admin_add_group(uuid,text,text[]), public.admin_add_student(uuid,text),
  public.admin_reorder_groups(uuid,uuid[]), public.admin_reorder_students(uuid,uuid[]),
  public.set_student_photo(uuid,smallint,boolean), public.set_group_photo(uuid,smallint,boolean), public.set_attendance(uuid,boolean),
  public.finish_group(uuid), public.reopen_group(uuid) from public, anon, authenticated;
grant execute on function public.admin_login_email(text) to anon, authenticated;
grant execute on function public.admin_create_event(text,text,date,time,timestamptz,text),
  public.admin_set_event_status(uuid,text), public.admin_create_access(uuid,text), public.admin_regenerate_access(uuid),
  public.admin_revoke_access(uuid), public.admin_add_group(uuid,text,text[]), public.admin_add_student(uuid,text),
  public.admin_reorder_groups(uuid,uuid[]), public.admin_reorder_students(uuid,uuid[]),
  public.set_student_photo(uuid,smallint,boolean), public.set_group_photo(uuid,smallint,boolean), public.set_attendance(uuid,boolean),
  public.finish_group(uuid), public.reopen_group(uuid) to authenticated;

alter publication supabase_realtime add table public.events, public.teacher_accesses, public.groups, public.students, public.student_photos, public.group_photos;

-- ===== Cierre automático de registros (aunque nadie tenga la app abierta) =====
-- Requiere la extensión pg_cron (Database → Extensions). La validación del servidor ya impide editar
-- pasada la fecha límite; esta tarea solo mantiene el estado del evento sincronizado.
-- create extension if not exists pg_cron;
-- select cron.schedule('cerrar-registros', '* * * * *', $$update public.events set status = 'closed' where status = 'open' and registration_deadline <= now()$$);
