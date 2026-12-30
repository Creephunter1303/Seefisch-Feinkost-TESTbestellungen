-- Hilfsfunktionen: Admin-PIN, Tablet-Links, Dauerbestellungen.

/* Admin-PIN setzen (4 Ziffern). Gespeichert wird nur ein Hash. */
create function public.admin_pin_setzen(pin text) returns text
language plpgsql set search_path = '' as $$
begin
  if pin is null or pin !~ '^[0-9]{4}$' then raise exception 'Bitte genau 4 Ziffern.'; end if;
  update public.einstellungen set admin_pin_hash = extensions.crypt(pin, extensions.gen_salt('bf', 10));
  update public.tablets set falsche_pins = 0, pin_gesperrt_bis = null;
  return 'Admin-PIN gespeichert.';
end $$;

/* Prüft die PIN für ein Tablet: 'richtig', 'falsch', 'gesperrt' oder 'fehlt'. 5 falsche → 15 Minuten Pause (je Tablet). */
create function public.pin_pruefen(p_tablet bigint, p_pin text) returns text
language plpgsql set search_path = '' as $$
declare t public.tablets; h text;
begin
  select admin_pin_hash into h from public.einstellungen;
  if h is null then return 'fehlt'; end if;
  select * into t from public.tablets where id = p_tablet for update; -- gleichzeitige Versuche nacheinander
  if not found then return 'falsch'; end if;
  if t.pin_gesperrt_bis > now() then return 'gesperrt'; end if;
  if extensions.crypt(coalesce(p_pin, ''), h) = h then
    update public.tablets set falsche_pins = 0, pin_gesperrt_bis = null where id = p_tablet;
    return 'richtig';
  end if;
  if t.falsche_pins >= 4 then
    update public.tablets set falsche_pins = 0, pin_gesperrt_bis = now() + interval '15 minutes' where id = p_tablet;
    return 'gesperrt';
  end if;
  update public.tablets set falsche_pins = falsche_pins + 1 where id = p_tablet;
  return 'falsch';
end $$;

/* Einrichtungs-Link für ein Tablet. Gibt es das Tablet schon, bekommt es einen neuen Schlüssel (der alte gilt nicht mehr).
   Der Link erscheint nur dieses eine Mal – gespeichert wird nur der Hash des Schlüssels. */
create function public.tablet_link(p_name text) returns text
language plpgsql set search_path = '' as $$
declare s text := encode(extensions.gen_random_bytes(24), 'hex'); e public.einstellungen;
begin
  select * into e from public.einstellungen;
  if e.function_adresse !~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/bestellungen$' then
    raise exception 'In „einstellungen" fehlt die richtige function_adresse.';
  end if;
  insert into public.tablets (name, schluessel_hash)
  values (btrim(p_name), encode(sha256(convert_to(s, 'UTF8')), 'hex'))
  on conflict (name) do update set schluessel_hash = excluded.schluessel_hash, falsche_pins = 0, pin_gesperrt_bis = null;
  return e.app_adresse || '#api=' || replace(replace(e.function_adresse, ':', '%3A'), '/', '%2F') || '&k=' || s;
end $$;

/* Findet der Markt an diesem Tag statt? Zusatztermin schlägt Ausfall, sonst gilt der Wochentag. */
create function public.markt_findet_statt(p_markt text, p_tag date) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.sondertermine s where s.markt = p_markt and s.findet_statt_am = p_tag)
    or (exists (select 1 from public.maerkte m where m.name = p_markt and m.aktiv
          and m.tage like '%' || (array['So','Mo','Di','Mi','Do','Fr','Sa'])[extract(dow from p_tag)::int + 1] || '%')
        and not exists (select 1 from public.sondertermine s where s.markt = p_markt and s.faellt_aus_am = p_tag))
$$;

/* Nachts: Jede Dauerbestellung, deren Abholtag heute oder früher ist und die noch keine Folgebestellung hat, wird für eine
   Woche später kopiert – egal ob abgeholt, offen oder storniert. „folge" verhindert doppelte Kopien. */
create function public.dauer_nachziehen(p_heute date default (now() at time zone 'Europe/Berlin')::date) returns integer
language plpgsql set search_path = '' as $$
declare
  b public.bestellungen; t date; neu text; n integer := 0; i integer; bytes bytea;
  zeichen constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  for b in select * from public.bestellungen
           where dauer and folge = '' and not sonder and datum <= p_heute order by nr for update loop
    t := b.datum + 7;
    while t < p_heute loop t := t + 7; end loop;
    -- Fällt der Markt an seinem üblichen Wochentag aus: eine Woche weiter.
    i := 0;
    while i < 8 and not public.markt_findet_statt(b.markt, t) and exists (
        select 1 from public.sondertermine s join public.maerkte m on m.name = s.markt
        where s.markt = b.markt and m.aktiv and s.faellt_aus_am = t
          and m.tage like '%' || (array['So','Mo','Di','Mi','Do','Fr','Sa'])[extract(dow from t)::int + 1] || '%') loop
      t := t + 7; i := i + 1;
    end loop;
    loop
      bytes := extensions.gen_random_bytes(8);
      neu := 'B-';
      for k in 0..7 loop neu := neu || substr(zeichen, get_byte(bytes, k) % 32 + 1, 1); end loop;
      exit when not exists (select 1 from public.bestellungen where id = neu);
    end loop;
    insert into public.bestellungen (id, datum, markt, kunde, bestellung, kontakt, kommentar, erfasst_von, erfasst_ueber, dauer)
    values (neu, t, b.markt, b.kunde, b.bestellung, b.kontakt, b.kommentar, 'Dauerbestellung', 'Dauerbestellung', true);
    update public.bestellungen set folge = neu where id = b.id;
    insert into public.protokoll (bestell_id, aktion, mitarbeiter, details)
    values (neu, 'Dauerbestellung angelegt', 'Dauerbestellung', b.markt || ' – ' || to_char(t, 'DD.MM.YYYY') || ' (aus ' || b.id || ')');
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on all functions in schema public from public, anon, authenticated;
