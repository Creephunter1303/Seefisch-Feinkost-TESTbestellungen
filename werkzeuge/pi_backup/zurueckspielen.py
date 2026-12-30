#!/usr/bin/env python3
"""Backup öffnen und zurückspielen. Läuft auf dem Mac, nie auf dem Pi (dort fehlt mit Absicht der private Schlüssel).

  zurueckspielen.py schluessel                       neues Schlüsselpaar erzeugen
  zurueckspielen.py pruefen DATEI                    entschlüsseln und Anzahl je Tabelle zeigen, ändert nichts
  zurueckspielen.py einspielen DATEI test|live       in die Datenbank aus RESTORE_DB schreiben

Der Bereich muss dort schon angelegt sein (supabase/migrations). Enthält er Bestellungen, Tablets, Mitarbeiter oder ein Protokoll,
bricht „einspielen" ab. Mit dem Zusatz --ersetzen wird der Inhalt des Bereichs nach Rückfrage durch das Backup ersetzt.
Alles oder nichts: Bei einem Fehler bleibt die Datenbank, wie sie war.
"""
import getpass
import gzip
import json
import os
import sys
from pathlib import Path

from backup import BEREICHE, TABELLEN, tabelle

MIT_NUMMER = {"sondertermine": "id", "tablets": "id", "bestellungen": "nr", "protokoll": "id"}


def oeffnen(datei):
    import pyrage
    geheim = os.environ.get("BACKUP_PRIVAT") or getpass.getpass("Privater Schlüssel (AGE-SECRET-KEY-…, wird nicht angezeigt): ")
    klar = gzip.decompress(pyrage.decrypt(Path(datei).read_bytes(), [pyrage.x25519.Identity.from_str(geheim.strip())]))
    zeilen = klar.decode().split("\n")
    kopf, ende = json.loads(zeilen[0]), json.loads(zeilen[-1])
    if kopf.get("format") != 1 or "ende" not in ende:
        raise RuntimeError("Das Backup ist unvollständig oder hat ein unbekanntes Format.")
    daten = {f"{b}.{t}": [] for b in BEREICHE for t in TABELLEN}
    for z in zeilen[1:-1]:
        o = json.loads(z)
        daten[f"{o['b']}.{o['t']}"].append(o["z"])
    if {k: len(v) for k, v in daten.items()} != ende["ende"]:
        raise RuntimeError("Die Anzahl der Zeilen passt nicht zum Backup.")
    return kopf, daten


def einspielen(daten, bereich, ersetzen):
    import psycopg
    with psycopg.connect(os.environ["RESTORE_DB"], connect_timeout=20, prepare_threshold=None) as conn, conn.cursor() as c:
        belegt = []
        for t in ("bestellungen", "tablets", "mitarbeiter", "protokoll"):
            c.execute(f"select exists (select 1 from {tabelle(bereich, t)})")
            if c.fetchone()[0]:
                belegt.append(t)
        if belegt and not ersetzen:
            raise RuntimeError(f"Im Bereich {bereich} steht schon etwas ({', '.join(belegt)}). Nichts geändert.")
        for t in reversed(TABELLEN):
            c.execute(f"delete from {tabelle(bereich, t)}")
        for t in TABELLEN:
            for z in daten[f"{bereich}.{t}"]:
                # Nur Spalten aus dem Backup setzen: Später dazugekommene behalten ihren Standardwert.
                spalten = ", ".join('"' + s.replace('"', '') + '"' for s in z)
                c.execute(f"insert into {tabelle(bereich, t)} ({spalten}) overriding system value "
                          f"select {spalten} from jsonb_populate_record(null::{tabelle(bereich, t)}, %s::jsonb)", [json.dumps(z)])
        for t, s in MIT_NUMMER.items():
            c.execute(f"select setval(pg_get_serial_sequence(%s, %s), greatest((select max({s}) from {tabelle(bereich, t)}), 1), "
                      f"exists (select 1 from {tabelle(bereich, t)}))", [tabelle(bereich, t), s])
            c.fetchone()


def main(a):
    if a == ["schluessel"]:
        import pyrage
        k = pyrage.x25519.Identity.generate()
        print("PRIVAT, nur in den Passwortmanager:", str(k), "", "ÖFFENTLICH, kommt auf den Pi:", str(k.to_public()), sep="\n")
        return 0
    if len(a) == 2 and a[0] == "pruefen":
        kopf, daten = oeffnen(a[1])
        print("Erstellt:", kopf["erstellt"])
        for k, v in daten.items():
            print(f"  {k}: {len(v)}")
        return 0
    ersetzen = "--ersetzen" in a
    a = [x for x in a if x != "--ersetzen"]
    if len(a) == 3 and a[0] == "einspielen" and a[2] in BEREICHE:
        _, daten = oeffnen(a[1])
        if ersetzen and input(f"Der Inhalt von „{a[2]}“ wird ersetzt. Zum Bestätigen {a[2]} eintippen: ").strip() != a[2]:
            print("Abgebrochen, nichts geändert.")
            return 1
        einspielen(daten, a[2], ersetzen)
        print("Zurückgespielt:", a[2], {t: len(daten[f"{a[2]}.{t}"]) for t in TABELLEN})
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Exception as e:
        text = str(e) if type(e) in (RuntimeError, KeyError, FileNotFoundError) else getattr(e, "sqlstate", "") or ""
        print(f"⚠ Fehlgeschlagen, nichts geändert: {type(e).__name__} {text}", file=sys.stderr)
        sys.exit(1)
