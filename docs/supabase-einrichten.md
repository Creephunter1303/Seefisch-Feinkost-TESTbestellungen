# Bestell-App mit Supabase statt Google-Tabelle

Im selben Supabase-Projekt gibt es zwei getrennte Bereiche mit den gleichen Tabellen:

| | `test` | `live` |
|---|---|---|
| Wofür | Testversion (violetter Rahmen) | echte App, **vorbereitet, noch nicht in Benutzung** |
| Tabellen heißen | **`TEST_`**`bestellungen`, **`TEST_`**`tablets` … | `bestellungen`, `tablets` … |
| Inhalt | erfundene Bestellungen | nur Fahrzeuge und Märkte, sonst leer |
| Schnittstelle | `bestellungen-test` | `bestellungen` |

**Bereich wechseln:** Table Editor → links über der Tabellenliste das Auswahlfeld **schema** → `test` oder `live`.
Steht `TEST_` vor dem Namen, bist du im Testbereich, sonst im echten. Unten in der Anleitung stehen die Namen ohne `TEST_`.
Eigene Abfragen im SQL Editor brauchen bei `TEST_` Anführungszeichen: `select * from test."TEST_bestellungen";` `public` ist leer und wird nicht gebraucht.

Die echte App auf den Tablets läuft weiter mit der Google-Tabelle und nimmt Supabase-Links gar nicht an.
Bitte nur **erfundene Kunden** eintragen, bis Backups und das automatische Löschen von Namen und Nummern fertig sind.

## 1. Einmal einrichten

1. supabase.com → **New project**: Name `bestellungen-test`, Region **Frankfurt (eu-central-1)**, Tarif **Free**.
   Datenbank-Passwort in den Passwortmanager. GitHub-Feld leer lassen.
2. Am Mac im Terminal `supabase login` ausführen und im Browser bestätigen.
3. Claude lädt Datenbank und Schnittstelle hoch (Befehle unten, „Für Claude").

## 2. Admin-PIN setzen

Supabase → Projekt `bestellungen-test` → links **SQL Editor** → eintippen, eigene 4 Ziffern einsetzen → **Run**:

    select test.admin_pin_setzen('0000');

Danach die Abfrage im SQL Editor **löschen** (links in der Liste → drei Punkte → Delete), sonst steht die PIN dort lesbar.
In der Datenbank liegt sie nur verschlüsselt (Hash). Nach 5 falschen PINs macht das Tablet 15 Minuten Pause.

## 3. Tablet verbinden

1. SQL Editor → `select test.tablet_link('Seico');` → **Run**. Der Name ist frei wählbar.
2. Auf dem Gerät zuerst die Testversion öffnen und oben die Versionsnummer prüfen (mindestens 0.10.3). Dann den ganzen Link
   kopieren und im selben Browser öffnen. Ist die Testversion als App auf dem Home-Bildschirm: dort
   **Einstellungen → Tablet abmelden** (Admin-PIN der bisherigen Verbindung), dann erscheint das Feld **Einrichtungs-Link einfügen**.
3. Unten erscheint „✓ Verbunden mit Supabase".

Der Link erscheint **nur dieses eine Mal**. Er ist wie ein Schlüssel: nicht weiterschicken. Verloren? Einfach noch einmal ausführen,
dann gilt der alte Link nicht mehr.

**Tablet sperren:** Table Editor → `tablets` → `aktiv` auf **false**. Wirkt sofort. Entsperren: wieder **true**.

## 4. Mitarbeiter, Märkte, Sondertermine pflegen

Alles unter **Table Editor**, zuerst oben den Bereich (**schema**) wählen. Änderungen sind auf den Tablets nach spätestens 3 Minuten da (oder oben auf „Aktuell" tippen).

| Was | Tabelle | So geht's |
|---|---|---|
| Neuer Mitarbeiter | `mitarbeiter` | **Insert row** → `name`. `reihenfolge`: kleine Zahl steht vorne |
| Mitarbeiter weg | `mitarbeiter` | `aktiv` auf false (nicht löschen) |
| Neuer Markt | `maerkte` | `name`, `tage` genau so: `Mi, Sa`, dazu `fahrzeug` und `reihenfolge` |
| Neues Fahrzeug | `fahrzeuge` | `name`. Ohne Markt ist es ein Reservefahrzeug (z. B. Anhänger) |
| Markt fällt aus | `sondertermine` | `markt` + `faellt_aus_am` |
| Markt an anderem Tag | `sondertermine` | `markt` + `findet_statt_am`, `fahrzeug` nur wenn anders als üblich |
| Paketnummern an/aus | `einstellungen` | `paketnummern` |

`bestellungen` und `protokoll` nur ansehen. Dauerbestellungen legt die Datenbank nachts selbst an (3 Uhr, im Sommer 4 Uhr).

## 5. Zurück zur Google-Testtabelle

1. In der App prüfen: Einstellungen → „Alle Änderungen sind gesendet". Wartende Änderungen gingen sonst verloren.
2. Den alten Einrichtungs-Link aus der Test-Tabelle öffnen (Blatt „Tablets", Spalte D). Fertig.

Bestellungen aus Supabase wandern nicht in die Google-Tabelle.

## Wenn etwas hakt

| Problem | Lösung |
|---|---|
| Tabellen sind weg | Im Table Editor steht das Auswahlfeld **schema** auf `public` → `test` oder `live` wählen |
| „function tablet_link does not exist" | Bereich davor schreiben: `test.tablet_link(...)` |
| Es kommen weiter die Bestellungen aus Google | Der Link wurde nicht übernommen (Einstellungen → „Dieses Tablet" nennt die Verbindung). Link noch einmal öffnen |
| „Dieses Tablet ist gesperrt" | `tablets` → `aktiv` prüfen, sonst neuen Link erzeugen (Punkt 3) |
| „Keine Verbindung", obwohl Internet da ist | Gratis-Projekte pausieren nach etwa 1 Woche ohne Nutzung: Supabase → Projekt → **Restore** |
| Speichern von `tage` geht nicht | Nur `So Mo Di Mi Do Fr Sa`, mit Komma getrennt |
| „Zu viele falsche PINs" | 15 Minuten warten oder die PIN neu setzen (hebt die Pause auf) |

## Für Claude

- Tests ohne Supabase: `deno test -A werkzeuge/supabase_test/`. Lokal ausprobieren: `werkzeuge/supabase_lokal.ts`.
- Vor jedem Hochladen die Projekt-Kennung prüfen – nur `bestellungen-test`, nie Temperaturen oder `waagen-export`.
  Immer `--remote=<Kennung>` angeben. Kennung und Links nie ins Repo.
- Datenbank: `supabase db push --remote=<Kennung> --include-seed` (vorher mit `--dry-run`).
  Functions: `supabase functions deploy bestellungen-test --remote=<Kennung> --use-api --no-verify-jwt --yes`, `bestellungen` (live) nur nach
  „live schalten" von Max. Gemeinsamer Code: `supabase/functions/_shared/`.
- Jede Function hat einen eigenen Datenbank-Zugang (`bestellungen_test`, `bestellungen_live`), der nur seinen Bereich darf. Passwörter liegen als
  Function-Secret `DB_PASSWORT_TEST` / `DB_PASSWORT_LIVE`. Neu setzen: `alter role … password` und `supabase secrets set` mit demselben Wert.
- Änderungen an Tabellen oder Funktionen immer in einer Migration für beide Bereiche; der Test vergleicht den Aufbau.
  Im Code steht `bereich.tabelle`, den Vorsatz `TEST_` setzt `imBereich()`.
- `live.einstellungen.function_adresse` ist absichtlich leer: Solange gibt es keine Links für die echte App.
- Zurück zum Stand vor der Trennung: `werkzeuge/supabase_zurueck.sql` (Schritte stehen oben in der Datei).
- Schon hochgeladene Migrationen nie ändern, immer eine neue Datei anlegen.
- Nachtlauf abschalten: `select cron.unschedule('dauerbestellungen-test');` (bzw. `-live`).
