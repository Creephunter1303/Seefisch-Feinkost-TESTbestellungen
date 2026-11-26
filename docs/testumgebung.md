# Testumgebung: erst ausprobieren, dann live schalten

Es gibt die App zweimal – komplett getrennt. Neue Funktionen landen **immer zuerst in der Testversion**.
Erst wenn Max „passt" bzw. „live schalten" sagt, gehen sie an die echten Tablets.

**Stand:** eingerichtet und getestet am 26.11.2026.

| | Echt (live) | Test |
|---|---|---|
| App-Adresse | https://creephunter1303.github.io/Seefisch-Feinkost-bestellungen/ | https://creephunter1303.github.io/Seefisch-Feinkost-TESTbestellungen/ |
| GitHub-Repo | `Seefisch-Feinkost-bestellungen` (Git-Remote `origin`) | `Seefisch-Feinkost-TESTbestellungen` (Git-Remote `test`) |
| Google-Tabelle | „Fisch-Bestellungen" | Kopie davon (eigene Datei) |
| Apps Script | an „Fisch-Bestellungen" gebunden, eigene `/exec`-Adresse | an die Kopie gebunden, eigene `/exec`-Adresse |
| Kalender | Spiegelung an | Spiegelung **aus** |
| Bestell-Mails | aktiv | **aus** (Aktiv = Nein) |
| Erkennbar an | – | violetter Rahmen + Schild „TESTVERSION", Titel „TEST · …", Home-Bildschirm „TEST Bestellungen", Einstellungen → „Über diese App" |

Die Links zu den Tabellen stehen bewusst **nicht** hier (das Repo ist öffentlich). Max hat sie; Claude hat sie
in seinen eigenen Notizen.

## Wie funktioniert die Trennung?

- Beide Repos enthalten **denselben Code**. Die App erkennt sich selbst als Testversion, wenn der erste Teil
  ihrer Adresse „test" enthält (Groß/klein egal) – also am Repo-Namen. **Der Name des echten Repos darf
  daher nie „test" enthalten.**
- Beide Apps liegen unter derselben Internetadresse (`creephunter1303.github.io`). Damit sie sich nichts
  teilen, nutzt die Testversion einen eigenen Speicher auf dem Gerät (`sf_test_…` statt `sf_…`) und einen
  eigenen Zwischenspeicher. Ein Gerät kann also beide Apps haben; jede bleibt mit ihrer Tabelle verbunden.
- Welche Tabelle eine App benutzt, entscheidet allein der Einrichtungs-Link (Blatt „Tablets", Spalte D).
  Die Links entstehen aus **App-Adresse** + **Web-App-Adresse** im Blatt „Einstellungen" der jeweiligen
  Tabelle. In der Test-Tabelle muss die App-Adresse deshalb immer die **Test**-Adresse sein.

## Ablauf bei jeder Änderung

1. **Bauen & in die Testversion laden** – Claude lädt die Änderung nur ins Test-Repo
   (`git push test main`). Nach 1–2 Minuten ist sie unter der Test-Adresse.
2. **Skript geändert?** Dann fügt Max den neuen `Code.gs` **nur in die Test-Tabelle** ein:
   Test-Tabelle → Erweiterungen → Apps Script → alles ersetzen → Speichern → Tabelle neu laden →
   Bestell-App → Einrichten / prüfen → Bereitstellen → Bereitstellungen verwalten → Stift → **Neue Version**.
3. **Testen** – mit der Testversion (violetter Rahmen) und der Test-Tabelle.
4. **Live schalten** – erst auf Max' ausdrückliches „passt" / „live schalten":
   - Claude lädt denselben Stand ins echte Repo (`git push origin main`). Die Tablets holen sich die neue
     Version beim nächsten Öffnen.
   - Bei Skript-Änderungen fügt Max denselben `Code.gs` in die **echte** Tabelle ein (gleiche Schritte wie
     in Punkt 2).

**Warum Skript-Änderungen immer zuerst in die Test-Tabelle:** In einer Tabelle wirkt eingefügter Code
schon beim **Speichern** sofort für Kalender, Bestell-Mails, Archiv und Menü – nur die Tablets warten auf
„Neue Version".

Ausnahme: Etwas ist live kaputt und muss sofort repariert werden. Dann darf Claude nach Rücksprache direkt
live laden – und lädt denselben Stand auch ins Test-Repo.

## Wenn etwas hakt

| Problem | Lösung |
|---|---|
| Test-Adresse zeigt „404 / nicht gefunden" | GitHub → Repo `Seefisch-Feinkost-TESTbestellungen` → **Actions**: Lauf rot? Dann Settings → Pages → Source „GitHub Actions" prüfen und Claude bitten, die Veröffentlichung neu anzustoßen (oder Actions → „App veröffentlichen" → **Run workflow**). |
| Testversion hat keinen violetten Rahmen | Falsche Adresse geöffnet (echte App) – Link muss `…TESTbestellungen/` enthalten. |
| Testbestellung taucht in der echten Tabelle auf | In der Test-Tabelle steht bei **App-Adresse** oder **Web-App-Adresse** etwas Falsches. Beide prüfen, Einrichten / prüfen, Gerät mit neuem Link (Spalte D) neu einrichten. |
| Echtes Tablet hängt plötzlich an der Test-Tabelle | Es hat einen Link aus der Test-Tabelle geöffnet, der noch die echte App-Adresse hatte. Tablet mit dem Link aus der **echten** Tabelle neu einrichten. |
| Neue Version kommt nicht an | Einstellungen → „Über diese App" → Versionsnummer vergleichen; App einmal schließen und neu öffnen. |

## Neu einrichten (nur falls die Testumgebung je neu gebaut werden muss)

1. **Repo:** github.com → **+** → **New repository** → Name mit „test" (z. B. `Seefisch-Feinkost-TESTbestellungen`),
   **Public**, ohne README → Create. Claude lädt den Code hoch (`git remote` `test` ggf. anpassen).
   Danach Settings → **Pages** → Source **„GitHub Actions"** und die Veröffentlichung einmal neu anstoßen.
2. **Tabelle:** Echte Tabelle → **Datei → Kopie erstellen** (Skript kommt mit). In der Kopie:
   - Einstellungen: **Kalender-Spiegelung = Nein**, **App-Adresse = Test-Adresse**, **Web-App-Adresse** leeren
   - Bestell-Mails: überall **Aktiv = Nein**
3. **Skript der Kopie:** Erweiterungen → Apps Script → Bereitstellen → **Neue Bereitstellung** → Web-App,
   Ausführen als **Ich**, Zugriff **Jeder** → `/exec`-Adresse in der Kopie bei **Web-App-Adresse** eintragen →
   Tabelle neu laden → **Bestell-App → Einrichten / prüfen**.
4. Links aus Spalte D der Kopie beginnen jetzt mit der Test-Adresse.
