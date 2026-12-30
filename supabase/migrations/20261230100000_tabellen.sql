-- Tabellen der Bestell-App (entspricht den Blättern der Google-Tabelle).
-- Zugriff nur über die Function „bestellungen" und das Supabase-Dashboard: RLS an, keine Regeln, keine Rechte für anon.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.fahrzeuge (
  name text primary key check (name = btrim(name) and name <> ''),
  notiz text not null default ''
);
comment on table public.fahrzeuge is 'Fahrzeuge. Ohne Markt = Reservefahrzeug (z. B. Anhänger), nur über Sondertermine im Einsatz.';

create table public.maerkte (
  name text primary key check (name = btrim(name) and name <> ''),
  tage text not null check (tage ~ '^(So|Mo|Di|Mi|Do|Fr|Sa)( *, *(So|Mo|Di|Mi|Do|Fr|Sa))*$'),
  fahrzeug text references public.fahrzeuge (name) on update cascade,
  reihenfolge integer not null default 100,
  aktiv boolean not null default true
);
comment on column public.maerkte.tage is 'Markttage mit Komma, z. B. „Mi, Sa"';

create table public.mitarbeiter (
  name text primary key check (name = btrim(name) and name <> ''),
  reihenfolge integer not null default 100,
  aktiv boolean not null default true
);

create table public.sondertermine (
  id bigint generated always as identity primary key,
  markt text not null references public.maerkte (name) on update cascade on delete cascade,
  faellt_aus_am date,
  findet_statt_am date,
  fahrzeug text references public.fahrzeuge (name) on update cascade,
  notiz text not null default '',
  check (faellt_aus_am is not null or findet_statt_am is not null)
);
comment on column public.sondertermine.fahrzeug is 'leer = wie üblich';

create table public.einstellungen (
  id boolean primary key default true check (id),
  paketnummern boolean not null default false,
  paketnummern_nur_mit_pin boolean not null default true,
  app_adresse text not null default 'https://creephunter1303.github.io/Seefisch-Feinkost-TESTbestellungen/',
  function_adresse text not null default '',
  admin_pin_hash text
);
comment on table public.einstellungen is 'Genau eine Zeile. Die PIN nur mit admin_pin_setzen() ändern.';
insert into public.einstellungen default values;

create table public.tablets (
  id bigint generated always as identity primary key,
  name text not null unique check (name = btrim(name) and name <> ''),
  schluessel_hash text not null unique,
  aktiv boolean not null default true,
  zuletzt_gesehen timestamptz,
  falsche_pins integer not null default 0,
  pin_gesperrt_bis timestamptz,
  notiz text not null default ''
);
comment on table public.tablets is 'aktiv = false sperrt das Tablet sofort. Neuer Link: select tablet_link(''Name'');';

create table public.bestellungen (
  id text primary key check (id ~ '^B-[A-Z0-9]{8}$'),
  nr bigint generated always as identity,
  datum date not null,
  markt text not null,
  kunde text not null,
  bestellung text not null,
  kontakt text not null default '',
  kommentar text not null default '',
  status text not null default 'offen' check (status in ('offen', 'abgeholt', 'storniert')),
  erfasst_von text not null,
  erfasst_am timestamptz not null default now(),
  erfasst_ueber text not null default '',
  geaendert_von text not null default '',
  geaendert_am timestamptz,
  abgeholt_am timestamptz,
  abgeholt_ueber text not null default '',
  storniert_von text not null default '',
  storniert_am timestamptz,
  paket integer check (paket between 1 and 999),
  paket_von text not null default '',
  dauer boolean not null default false,
  folge text not null default '',
  sonder boolean not null default false,
  geraet text not null default ''
);
comment on column public.bestellungen.markt is 'Name des Markts; bei sonder = true der frei getippte Ort';
create index bestellungen_datum on public.bestellungen (datum);

create table public.protokoll (
  id bigint generated always as identity primary key,
  zeit timestamptz not null default now(),
  bestell_id text not null,
  aktion text not null,
  mitarbeiter text not null default '',
  details text not null default '',
  geraet text not null default '',
  tablet text not null default ''
);
comment on table public.protokoll is 'Ohne Kundennamen, Kontakte und frei getippte Orte – nur Bestell-ID, Markt und Datum.';

do $$
declare t text;
begin
  -- Diese Rollen gibt es bei Supabase immer; im lokalen Test legt sie der Test an.
  foreach t in array array['fahrzeuge','maerkte','mitarbeiter','sondertermine','einstellungen','tablets','bestellungen','protokoll'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;
revoke all on all sequences in schema public from public, anon, authenticated;
-- Auch künftige Tabellen und Funktionen sind von außen zu.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;
