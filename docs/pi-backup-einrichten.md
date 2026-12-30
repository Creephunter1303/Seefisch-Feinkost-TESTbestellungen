# Backup der Bestellungen auf dem Raspberry Pi

Jede Nacht um 4:32 Uhr holt der Pi beide Bereiche (`test` und `live`) und legt eine verschlüsselte Datei unter `/var/lib/bestell-backup` ab.
Nach 30 Tagen wird sie gelöscht, aber nur, wenn genug neuere da sind. Dreimal am Tag stellt er eine kleine Anfrage, damit Supabase nicht pausiert.

Es ist ein eigenes Programm mit eigenem Benutzer. Die Temperaturerfassung wird nicht angefasst und hat Vorrang.

## 1. Schlüssel erzeugen (Mac, einmal, macht Max selbst)

Im Projektordner:

    lokal/venv/bin/python werkzeuge/pi_backup/zurueckspielen.py schluessel

- **PRIVAT** (`AGE-SECRET-KEY-…`): sofort in den Passwortmanager. Nie auf den Pi, nie in einen Chat. **Ohne ihn lässt sich kein Backup öffnen.**
- **ÖFFENTLICH** (`age1…`): kommt auf den Pi, ist nicht geheim.

Danach das Terminalfenster schließen.

## 2. Auf dem Pi einrichten

1. Für den Zugang `bestellungen_backup` ein Passwort setzen (macht Claude). Er kann nur lesen.
2. Ordner `werkzeuge/pi_backup` auf den Pi kopieren, dort `sudo bash einrichten.sh`. Es fragt nach dem öffentlichen Schlüssel und der Verbindung:
   `postgresql://bestellungen_backup.<Kennung>:<Passwort>@aws-1-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require`
3. Es macht sofort ein erstes Backup. Klappt das nicht, bleibt der Zeitplan aus.
4. Diese Datei auf den Mac holen und öffnen: `lokal/venv/bin/python werkzeuge/pi_backup/zurueckspielen.py pruefen DATEI`

## Nachsehen

    sudo bash -c 'BACKUP_ORDNER=/var/lib/bestell-backup /opt/bestell-backup/venv/bin/python /opt/bestell-backup/backup.py status'

Der Pi meldet sich nicht von selbst, wenn ein Backup fehlt. Bis es eine Anzeige gibt, ab und zu nachsehen.

## Zurückspielen (Mac)

`zurueckspielen.py einspielen DATEI live` schreibt in die Datenbank aus der Umgebungsvariable `RESTORE_DB` (Verbindung des Datenbank-Besitzers).
Steht dort schon etwas, bricht es ab. `--ersetzen` tauscht den Inhalt nach Rückfrage aus. Ist das Projekt ganz weg: neues anlegen, Migrationen
einspielen (`docs/supabase-einrichten.md`), dann zurückspielen.

## Restlos entfernen

`sudo bash entfernen.sh` entfernt Programm, Zeitplan und Zugangsdaten, die Backups bleiben. Mit `--auch-backups` nach Rückfrage auch diese.
