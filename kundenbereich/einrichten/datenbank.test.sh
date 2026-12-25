#!/bin/bash
# Prüft die Regeln aus datenbank.sql in einem eigenen Wegwerf-Postgres. Braucht Postgres 15+. Aufruf: bash datenbank.test.sh
set -euo pipefail
hier=$(cd "$(dirname "$0")" && pwd); bin=$(ls -d /usr/lib/postgresql/*/bin | tail -1); d=$(mktemp -d); chmod 777 "$d"
als=(); [ "$(id -u)" = 0 ] && als=(runuser -u postgres --)
trap '"${als[@]}" "$bin/pg_ctl" -D "$d/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$d"' EXIT
"${als[@]}" "$bin/initdb" -D "$d/db" -A trust -U postgres >/dev/null
"${als[@]}" "$bin/pg_ctl" -D "$d/db" -o "-k $d -c listen_addresses=''" -l "$d/log" -w start >/dev/null
cat "$hier/datenbank.sql" > "$d/datenbank.sql"; chmod 644 "$d/datenbank.sql"
psql -h "$d" -U postgres -v ON_ERROR_STOP=1 -q -v datei="$d/datenbank.sql" <<'SQL'
-- Nachbau dessen, was Supabase mitbringt
create role anon; create role authenticated; create role supabase_auth_admin; create schema auth; create schema storage; grant usage on schema auth, storage to anon, authenticated;
create table auth.sessions (id uuid primary key, user_id uuid, created_at timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security; grant all on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
\i :datei
insert into public.chefs values ('chef@x.de');
insert into public.kunden (id, name, email, bezahlt_bis) values ('11111111-1111-1111-1111-111111111111', 'Anna', 'anna@x.de', (now() at time zone 'Europe/Berlin')::date), ('22222222-2222-2222-2222-222222222222', 'Bert', 'bert@x.de', (now() at time zone 'Europe/Berlin')::date - 1), ('33333333-3333-3333-3333-333333333333', 'Cem', 'cem@x.de', null);
insert into public.websites (id, kunde, name, adresse) values ('aaaaaaaa-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Anna', 'https://a.de'), ('bbbbbbbb-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'Bert', 'https://b.de');
insert into auth.sessions select ('00000000-0000-0000-0000-00000000000' || n)::uuid, ('00000000-0000-0000-0000-00000000000' || n)::uuid, now() - case when n = 5 then interval '31 days' else interval '29 days' end from generate_series(1, 5) n;
create function pg_temp.als(mail text, n int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', mail, 'sub', '00000000-0000-0000-0000-00000000000' || n, 'session_id', '00000000-0000-0000-0000-00000000000' || n)::text, false) $$;
create function pg_temp.gleich(was text, ist bigint, soll bigint) returns void language plpgsql as $$ begin if ist is distinct from soll then raise exception 'FEHLER %: ist %, soll %', was, ist, soll; end if; end $$;
create function pg_temp.verboten(was text, befehl text) returns void language plpgsql as $$ begin begin execute befehl; exception when insufficient_privilege or check_violation then return; end; raise exception 'FEHLER erlaubt, aber sollte verboten sein: %', was; end $$;
grant execute on all functions in schema pg_temp to public;
set role authenticated;
select pg_temp.als('anna@x.de', 1); -- zahlt, letzter Tag zählt noch
select pg_temp.gleich('Anna sieht nur sich', (select count(*) from public.kunden), 1);
select pg_temp.gleich('Anna sieht nur ihre Website', (select count(*) from public.websites where id = 'aaaaaaaa-1111-1111-1111-111111111111'), 1); select pg_temp.gleich('nichts von Bert', (select count(*) from public.websites), 1);
insert into public.wuensche (website, art, text) values ('aaaaaaaa-1111-1111-1111-111111111111', 'wunsch', 'Neue Preise'); select pg_temp.gleich('eigener Wunsch sichtbar', (select count(*) from public.wuensche), 1);
select pg_temp.verboten('Wunsch für fremde Website', $$insert into public.wuensche (website, art, text) values ('bbbbbbbb-1111-1111-1111-111111111111', 'wunsch', 'x')$$);
select pg_temp.verboten('Wunsch schon erledigt anlegen', $$insert into public.wuensche (website, art, text, status) values ('aaaaaaaa-1111-1111-1111-111111111111', 'wunsch', 'x', 'erledigt')$$);
select pg_temp.verboten('leerer Wunsch', $$insert into public.wuensche (website, art) values ('aaaaaaaa-1111-1111-1111-111111111111', 'wunsch')$$);
select pg_temp.verboten('sich selbst als Chef eintragen', $$insert into public.chefs values ('anna@x.de')$$); select pg_temp.verboten('Kunden anlegen', $$insert into public.kunden (name, email) values ('X', 'x@x.de')$$);
update public.kunden set bezahlt_bis = '2099-01-01'; update public.wuensche set status = 'erledigt'; delete from public.wuensche; delete from public.websites; -- ohne Recht: ändert nichts
insert into storage.objects (bucket_id, name) values ('fotos', 'aaaaaaaa-1111-1111-1111-111111111111/a.jpg');
select pg_temp.verboten('Foto bei Bert', $$insert into storage.objects (bucket_id, name) values ('fotos', 'bbbbbbbb-1111-1111-1111-111111111111/a.jpg')$$); select pg_temp.verboten('Foto ohne Ordner', $$insert into storage.objects (bucket_id, name) values ('fotos', 'a.jpg')$$); select pg_temp.gleich('Fotos nicht lesbar', (select count(*) from storage.objects), 0);
insert into public.wuensche (website, art, text) select 'aaaaaaaa-1111-1111-1111-111111111111', 'wunsch', 'n' from generate_series(1, 19); select pg_temp.verboten('mehr als 20 offene', $$insert into public.wuensche (website, art, text) values ('aaaaaaaa-1111-1111-1111-111111111111', 'wunsch', 'x')$$);
select pg_temp.als('bert@x.de', 2); -- seit gestern abgelaufen
select pg_temp.gleich('Bert sieht seinen Stand', (select count(*) from public.kunden), 1); select pg_temp.gleich('Bert ohne Website', (select count(*) from public.websites), 0); select pg_temp.verboten('Bert schickt Wunsch', $$insert into public.wuensche (website, art, text) values ('bbbbbbbb-1111-1111-1111-111111111111', 'wunsch', 'x')$$);
select pg_temp.als('cem@x.de', 3); select pg_temp.gleich('Cem nie bezahlt', (select count(*) from public.websites), 0);
select pg_temp.als('anna@x.de', 5); select pg_temp.gleich('Anmeldung nach 30 Tagen abgelaufen', (select count(*) from public.kunden), 0);
select pg_temp.als('chef@x.de', 1); select pg_temp.gleich('Chef sieht alle', (select count(*) from public.kunden), 3); select pg_temp.gleich('nichts wurde geändert', (select count(*) from public.kunden where bezahlt_bis > current_date + 5), 0); select pg_temp.gleich('alle Wünsche noch offen', (select count(*) from public.wuensche where status = 'offen'), 20); select pg_temp.gleich('Websites noch da', (select count(*) from public.websites), 2);
update public.kunden set bezahlt_bis = current_date + 30 where name = 'Bert'; select pg_temp.als('bert@x.de', 2); select pg_temp.gleich('nach Zahlung wieder offen', (select count(*) from public.websites), 1);
select set_config('request.jwt.claims', '', false); select pg_temp.gleich('ohne Anmeldung nichts', (select count(*) from public.kunden), 0);
select pg_temp.verboten('Prüfung selbst aufrufen', $$select public.nur_eingetragene('{}')$$);
reset role; set role supabase_auth_admin; select pg_temp.gleich('Kunde und Chef dürfen', (select count(*) from unnest(array['Anna@x.de', 'chef@x.de']) m where public.nur_eingetragene(jsonb_build_object('user', jsonb_build_object('email', m))) = '{}'), 2); select pg_temp.gleich('Fremde nicht', (select count(*) from (select 1) x where public.nur_eingetragene('{"user":{"email":"fremd@x.de"}}') #>> '{error,http_code}' = '403'), 1);
reset role; set role anon; select pg_temp.verboten('anonym', 'select * from public.kunden');
SQL
echo "alles ok"
