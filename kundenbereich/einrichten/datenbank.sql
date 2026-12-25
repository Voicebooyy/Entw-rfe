-- Datenbank für den Kundenbereich von Polywerk. Einmal komplett in Supabase unter „SQL Editor“ ausführen.
-- Grundsatz: Der Browser darf nichts entscheiden. Jede Regel (wer sieht was, ist bezahlt, wie lange gilt die Anmeldung) steht hier.

create table public.chefs (email text primary key check (email = lower(email)));
create table public.kunden (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  email text not null unique check (email = lower(email)),
  bezahlt_bis date,                                             -- Prepaid: danach ist der Bereich zu
  erstellt timestamptz not null default now()
);
create table public.websites (
  id uuid primary key default gen_random_uuid(),
  kunde uuid not null references public.kunden on delete cascade,
  name text not null check (length(name) between 1 and 200),
  adresse text not null check (adresse ~ '^https://'),
  html text check (length(html) <= 2000000)                     -- aktuelle index.html, damit das Werkzeug sie öffnen kann
);
create table public.wuensche (
  id uuid primary key default gen_random_uuid(),
  website uuid not null references public.websites on delete cascade,
  art text not null check (art in ('wunsch', 'bearbeitet')),
  text text not null default '' check (length(text) <= 5000),
  html text check (length(html) <= 2000000),
  fotos text[] not null default '{}' check (cardinality(fotos) <= 10),
  status text not null default 'offen' check (status in ('offen', 'erledigt')),
  erstellt timestamptz not null default now(),
  check (art = 'wunsch' and length(text) > 0 and html is null or art = 'bearbeitet' and html is not null)
);
create index on public.websites (kunde);
create index on public.wuensche (website);

create schema privat;
-- Angemeldet heißt: gültiger Ausweis UND die Anmeldung ist höchstens 30 Tage alt. Danach braucht es einen neuen Code.
create function privat.email() returns text language sql stable security definer set search_path = '' as $$
  select lower(auth.jwt() ->> 'email') from auth.sessions s
  where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid() and s.created_at > now() - interval '30 days' $$;
create function privat.chef() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chefs where email = privat.email()) $$;
-- Kunde mit bezahltem Zeitraum, nach deutschem Datum
create function privat.zahlender_kunde() returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.kunden where email = privat.email() and bezahlt_bis >= (now() at time zone 'Europe/Berlin')::date $$;
create function privat.meine_website(w uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.websites where id = w and kunde = privat.zahlender_kunde()) $$;
create function privat.offene_wuensche(w uuid) returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.wuensche where website = w and status = 'offen' $$;
revoke all on all functions in schema privat from public;
grant usage on schema privat to authenticated;
grant execute on all functions in schema privat to authenticated;

alter table public.chefs enable row level security;
alter table public.kunden enable row level security;
alter table public.websites enable row level security;
alter table public.wuensche enable row level security;
revoke all on public.chefs, public.kunden, public.websites, public.wuensche from anon, authenticated;
grant select on public.chefs to authenticated;
grant select, insert, update, delete on public.kunden, public.websites, public.wuensche to authenticated;

create policy chef_selbst on public.chefs for select to authenticated using (email = (select privat.email()));
create policy chef_kunden on public.kunden for all to authenticated using ((select privat.chef())) with check ((select privat.chef()));
create policy chef_websites on public.websites for all to authenticated using ((select privat.chef())) with check ((select privat.chef()));
create policy chef_wuensche on public.wuensche for all to authenticated using ((select privat.chef())) with check ((select privat.chef()));
-- Den eigenen Eintrag sieht ein Kunde immer, damit er weiß, dass sein Paket abgelaufen ist. Alles andere nur, solange bezahlt ist.
create policy kunde_selbst on public.kunden for select to authenticated using (email = (select privat.email()));
create policy kunde_websites on public.websites for select to authenticated using (kunde = (select privat.zahlender_kunde()));
create policy kunde_wuensche_sehen on public.wuensche for select to authenticated using (privat.meine_website(website));
create policy kunde_wuensche_senden on public.wuensche for insert to authenticated
  with check (privat.meine_website(website) and status = 'offen' and erstellt = now() and privat.offene_wuensche(website) < 20);

-- Fotos zu Wünschen: Ordner = Nummer der Website, höchstens 10 MB je Bild, nicht öffentlich
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('fotos', 'fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
create policy fotos_kunde on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' then privat.meine_website(((storage.foldername(name))[1])::uuid) else false end);
create policy fotos_chef on storage.objects for all to authenticated using (bucket_id = 'fotos' and (select privat.chef())) with check (bucket_id = 'fotos' and (select privat.chef()));

-- Nur eingetragene Adressen bekommen einen Code. In Supabase unter Authentication → Hooks → „Before User Created“ diese Funktion auswählen.
create function public.nur_eingetragene(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mail text := lower(event -> 'user' ->> 'email');
begin
  if exists (select 1 from public.kunden where email = mail) or exists (select 1 from public.chefs where email = mail) then return '{}'::jsonb; end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'nicht eingetragen'));
end $$;
revoke execute on function public.nur_eingetragene from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.nur_eingetragene to supabase_auth_admin;
