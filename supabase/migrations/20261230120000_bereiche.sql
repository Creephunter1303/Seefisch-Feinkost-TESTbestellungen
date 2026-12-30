-- Zwei getrennte Bereiche (Schemas) im selben Projekt: „test" (bisherige Tabellen samt Inhalt) und „live" (gleich aufgebaut, leer).
-- Beide entstehen hier aus derselben Quelle; auch künftige Änderungen immer für beide in einer Migration.
-- „live" hat noch kein Tablet und keine PIN. Rückweg: werkzeuge/supabase_zurueck.sql
create schema test;
create schema live;
comment on schema test is 'Testversion der Bestell-App – nur erfundene Kunden';
comment on schema live is 'Vorbereitet für die echte Bestell-App – noch nicht in Benutzung';

do $$
declare
  t text; f record; d text;
  tabellen constant text[] := array['fahrzeuge','maerkte','mitarbeiter','sondertermine','einstellungen','tablets','bestellungen','protokoll'];
begin
  foreach t in array tabellen loop
    execute format('alter table public.%I set schema test', t);
    execute format('create table live.%I (like test.%I including all)', t, t);
    execute format('alter table live.%I enable row level security', t);
    execute format('comment on table live.%I is %L', t, obj_description(format('test.%I', t)::regclass, 'pg_class'));
  end loop;
  for f in select oid, oid::regprocedure::text as name from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('admin_pin_setzen','pin_pruefen','tablet_link','markt_findet_statt','dauer_nachziehen') loop
    execute format('alter function %s set schema test', f.oid::regprocedure);
    d := replace(pg_get_functiondef(f.oid), 'public.', 'test.');
    execute replace(d, '/bestellungen$', '/bestellungen-test$');  -- tablet_link: jeder Bereich hat seine eigene Adresse
    execute replace(d, 'test.', 'live.');
  end loop;
end $$;

-- „like" übernimmt keine Verweise zwischen Tabellen.
alter table live.maerkte add foreign key (fahrzeug) references live.fahrzeuge (name) on update cascade;
alter table live.sondertermine add foreign key (markt) references live.maerkte (name) on update cascade on delete cascade;
alter table live.sondertermine add foreign key (fahrzeug) references live.fahrzeuge (name) on update cascade;

alter table live.einstellungen alter column app_adresse set default 'https://creephunter1303.github.io/Seefisch-Feinkost-bestellungen/';
insert into live.einstellungen default values;
update test.einstellungen set function_adresse = function_adresse || '-test' where function_adresse like '%/bestellungen';

-- Von außen bleibt alles zu.
revoke all on schema test, live from public, anon, authenticated;
revoke all on all tables in schema test, live from public, anon, authenticated;
revoke all on all sequences in schema test, live from public, anon, authenticated;
revoke all on all functions in schema test, live from public, anon, authenticated;

-- Je Bereich ein eigener Datenbank-Zugang mit so wenig Rechten wie möglich: kein Löschen, kein Blick auf den PIN-Hash.
-- Anmelden geht erst, wenn beim Einrichten ein Passwort gesetzt wird (nie hier im Repo).
do $$
declare s text; r text; t text;
begin
  foreach s in array array['test','live'] loop
    r := 'bestellungen_' || s;
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I login noinherit', r); end if;
    execute format('grant usage on schema %I to %I', s, r);
    foreach t in array array['fahrzeuge','maerkte','mitarbeiter','sondertermine','einstellungen','tablets','bestellungen','protokoll'] loop
      execute format('create policy schnittstelle on %I.%I to %I using (true) with check (true)', s, t, r);
    end loop;
    execute format('grant select on %1$I.fahrzeuge, %1$I.maerkte, %1$I.mitarbeiter, %1$I.sondertermine, %1$I.bestellungen to %2$I', s, r);
    execute format('grant insert on %1$I.sondertermine, %1$I.bestellungen, %1$I.protokoll to %2$I', s, r);
    execute format('grant update on %I.bestellungen to %I', s, r);
    execute format('grant select (paketnummern, paketnummern_nur_mit_pin) on %I.einstellungen to %I', s, r);
    execute format('grant select (id, name, schluessel_hash, aktiv, zuletzt_gesehen), update (zuletzt_gesehen) on %I.tablets to %I', s, r);
    -- Die PIN prüft die Datenbank selbst; der Zugang bekommt nur das Ergebnis.
    execute format('alter function %I.pin_pruefen(bigint, text) security definer', s);
    execute format('grant execute on function %I.pin_pruefen(bigint, text) to %I', s, r);
  end loop;
end $$;
