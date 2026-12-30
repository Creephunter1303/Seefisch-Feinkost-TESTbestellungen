#!/usr/bin/env python3
"""Nächtliches Backup der Bestell-App (Supabase) auf dem Raspberry Pi. Anleitung: docs/pi-backup-einrichten.md

  backup.py sichern   beide Bereiche (test, live) holen, verschlüsseln, neue Datei anlegen, sehr alte löschen
  backup.py wach      eine kleine echte Abfrage, damit Supabase das Gratis-Projekt nicht pausiert
  backup.py status    letzte Backups anzeigen

Einstellungen kommen aus Umgebungsvariablen (auf dem Pi: /etc/bestell-backup/konfig):
  BACKUP_DB        Verbindung des nur lesenden Zugangs „bestellungen_backup"
  BACKUP_EMPFAENGER öffentlicher age-Schlüssel (age1…). Der private liegt nur im Passwortmanager, nie auf dem Pi.
  BACKUP_ORDNER    Zielordner

Unverschlüsselte Daten stehen nur im Arbeitsspeicher. Vorhandene Dateien werden nie überschrieben.
"""
import datetime as dt
import gzip
import hashlib
import json
import os
import re
import sys
from pathlib import Path

TABELLEN = ["fahrzeuge", "maerkte", "mitarbeiter", "sondertermine", "einstellungen", "tablets", "bestellungen", "protokoll"]
BEREICHE = {"test": "TEST_", "live": ""}
AUFHEBEN_TAGE = 30
MINDESTENS_NEUER = 3      # erst löschen, wenn so viele jüngere, gültige Backups da sind …
JUENGSTES_MAX_TAGE = 2    # … und das jüngste davon frisch ist
MUSTER = re.compile(r"^bestellungen_(\d{4}-\d{2}-\d{2})_\d{6}\.age$")


def tabelle(bereich, name):
    return f'{bereich}."{BEREICHE[bereich]}{name}"'


def verbinden():
    import psycopg
    return psycopg.connect(os.environ["BACKUP_DB"], connect_timeout=20, prepare_threshold=None, application_name="bestell-backup")


def lesen(conn):
    """Alle Tabellen in einem einheitlichen Stand. Zeile = JSON-Text, wie ihn die Datenbank liefert (nichts geht durch Umrechnen verloren)."""
    zeilen = [json.dumps({"format": 1, "erstellt": dt.datetime.now(dt.timezone.utc).isoformat()})]
    zahlen = {}
    with conn.cursor() as c:
        c.execute("begin transaction isolation level repeatable read read only")
        for b in BEREICHE:
            for t in TABELLEN:
                c.execute(f"select to_jsonb(x)::text from {tabelle(b, t)} x")
                daten = [z[0] for z in c.fetchall()]
                zahlen[f"{b}.{t}"] = len(daten)
                zeilen += [f'{{"b":"{b}","t":"{t}","z":{d}}}' for d in daten]
        c.execute("rollback")
    if not zahlen["test.maerkte"] and not zahlen["live.maerkte"]:
        raise RuntimeError("Beide Bereiche sind leer – das kann nicht stimmen, kein Backup angelegt.")
    zeilen.append(json.dumps({"ende": zahlen}))
    return "\n".join(zeilen).encode(), zahlen


def pruefsumme(pfad):
    return hashlib.sha256(pfad.read_bytes()).hexdigest()


def gueltig(pfad):
    """Vollständig geschrieben und seitdem unverändert?"""
    try:
        return pfad.with_suffix(".sha256").read_text().strip() == pruefsumme(pfad)
    except OSError:
        return False


def backups(ordner):
    gefunden = []
    for p in sorted(ordner.iterdir()):
        m = MUSTER.match(p.name)
        if m:
            gefunden.append((dt.date.fromisoformat(m[1]), p))
    return gefunden


def aufraeumen(ordner, heute):
    """Löscht nur Backups, die älter als 30 Tage sind, und nur, wenn genügend neuere gültige da sind."""
    alle = backups(ordner)
    grenze = heute - dt.timedelta(days=AUFHEBEN_TAGE)
    jung = [d for d, p in alle if grenze <= d <= heute and gueltig(p)]
    if len(jung) < MINDESTENS_NEUER or max(jung) < heute - dt.timedelta(days=JUENGSTES_MAX_TAGE):
        return []
    weg = [p for d, p in alle if d < grenze]
    for p in weg:
        p.unlink()
        p.with_suffix(".sha256").unlink(missing_ok=True)
    return [p.name for p in weg]


def neu_schreiben(pfad, inhalt):
    """Erst unter anderem Namen ganz schreiben, dann umbenennen. So sieht eine halbe Datei nie wie ein Backup aus."""
    teil = pfad.with_name(pfad.name + ".teil")
    teil.unlink(missing_ok=True)
    fd = os.open(teil, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(inhalt)
        f.flush()
        os.fsync(f.fileno())
    os.link(teil, pfad)  # schlägt fehl, wenn es die Datei schon gibt – nie überschreiben
    teil.unlink()


def sichern(ordner, jetzt=None):
    import pyrage
    jetzt = jetzt or dt.datetime.now()
    empfaenger = pyrage.x25519.Recipient.from_str(os.environ["BACKUP_EMPFAENGER"].strip())
    with verbinden() as conn:
        klar, zahlen = lesen(conn)
    geheim = pyrage.encrypt(gzip.compress(klar), [empfaenger])
    ziel = ordner / f"bestellungen_{jetzt:%Y-%m-%d_%H%M%S}.age"
    neu_schreiben(ziel, geheim)
    if ziel.read_bytes() != geheim:
        raise RuntimeError("Die Datei ließ sich nicht richtig zurücklesen (Speicherkarte prüfen).")
    neu_schreiben(ziel.with_suffix(".sha256"), hashlib.sha256(geheim).hexdigest().encode())
    print(f"Backup {ziel.name}: {len(geheim)} Bytes, Bestellungen live {zahlen['live.bestellungen']}, test {zahlen['test.bestellungen']}")
    for name in aufraeumen(ordner, jetzt.date()):
        print("Älter als 30 Tage, gelöscht:", name)


def wach():
    with verbinden() as conn, conn.cursor() as c:
        c.execute(f"select count(*) from {tabelle('live', 'maerkte')}")
        print("Supabase antwortet, Märkte in live:", c.fetchone()[0])


def status(ordner):
    alle = backups(ordner)
    for _, p in alle[-10:]:
        print(p.name, p.stat().st_size, "Bytes", "ok" if gueltig(p) else "UNGÜLTIG")
    gute = [d for d, p in alle if gueltig(p)]
    if not gute or max(gute) < dt.date.today() - dt.timedelta(days=JUENGSTES_MAX_TAGE):
        print("⚠ Kein aktuelles Backup!")
        return 1
    print(len(alle), "Backups, neuestes vom", max(gute).strftime("%d.%m.%Y"))
    return 0


def main():
    befehl = sys.argv[1] if len(sys.argv) == 2 else ""
    if befehl == "wach":
        return wach()
    if befehl not in ("sichern", "status"):
        print(__doc__)
        return 2
    ordner = Path(os.environ["BACKUP_ORDNER"])
    return sichern(ordner) if befehl == "sichern" else status(ordner)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # Meldungen der Datenbank können Verbindungsdaten enthalten → nur Art und Code
        text = str(e) if type(e) in (RuntimeError, KeyError, FileExistsError) else getattr(e, "sqlstate", "") or ""
        print(f"⚠ Fehlgeschlagen: {type(e).__name__} {text}", file=sys.stderr)
        sys.exit(1)
