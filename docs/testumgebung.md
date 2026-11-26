# Testumgebung: ausprobieren, ohne die echten Tablets anzufassen

Neben der echten App gibt es eine komplett getrennte **Testversion**: eigenes GitHub-Repo, eigene
Google-Tabelle, eigenes Skript. Neue Funktionen landen zuerst dort. Erst wenn du sagst „passt",
gehen sie an die echten Tablets.

| | Echt | Test |
|---|---|---|
| App-Adresse | https://creephunter1303.github.io/Seefisch-Feinkost-bestellungen/ | https://creephunter1303.github.io/Seefisch-Feinkost-TESTbestellungen/ |
| Repo | Seefisch-Feinkost-bestellungen | Seefisch-Feinkost-TESTbestellungen |
| Tabelle | Fisch-Bestellungen | Kopie, z. B. „Fisch-Bestellungen TEST" |
| Erkennbar an | – | violetter Rahmen + Schild „TESTVERSION", Einstellungen → „Über diese App" |

Die Testversion erkennt sich selbst am „TEST" im Repo-Namen (Groß/klein egal). Sie hat einen eigenen Speicher auf dem
Gerät – ein Tablet kann also beide Apps haben, ohne dass sie sich die Verbindung zur Tabelle teilen.

## Einmalig einrichten

### 1. Test-Repo auf GitHub anlegen
1. Auf github.com oben rechts **+** → **New repository**.
2. Repository name: **`Seefisch-Feinkost-TESTbestellungen`** (wichtig: „test" muss im Namen vorkommen, der echte Name darf es nie enthalten).
3. **Public** auswählen (GitHub Pages ist nur für öffentliche Repos kostenlos). Kein README, keine
   .gitignore, keine Lizenz anhaken → **Create repository**.
4. Mir Bescheid geben – ich lade den Code hoch.
5. Danach im neuen Repo: **Settings** → **Pages** → Source **„GitHub Actions"**. Unter **Actions** einen
   roten Lauf ggf. mit **„Re-run all jobs"** neu starten.

### 2. Test-Tabelle anlegen
1. Die echte Tabelle öffnen → **Datei → Kopie erstellen** → Name „Fisch-Bestellungen TEST" → OK.
   Das Skript wird mitkopiert.
2. In der **Kopie**, Blatt **„Einstellungen"**:
   - **Kalender-Spiegelung** → **Nein** (sonst landen Testbestellungen im echten Kalender)
   - **App-Adresse** → `https://creephunter1303.github.io/Seefisch-Feinkost-TESTbestellungen/`
   - **Web-App-Adresse** → Inhalt löschen (kommt gleich neu)
3. Blatt **„Bestell-Mails"**: in jeder Zeile **Aktiv** → **Nein** (oder die Empfänger löschen).
4. **Erweiterungen → Apps Script** (öffnet das Skript der Kopie) → **Bereitstellen → Neue Bereitstellung**
   → Typ **Web-App** → Ausführen als **Ich**, Zugriff **Jeder** → **Bereitstellen** → Adresse (endet auf
   `/exec`) kopieren.
5. Zurück in der Kopie: Adresse bei **Web-App-Adresse** einfügen → Tabelle neu laden →
   **Bestell-App → Einrichten / prüfen** (legt auch die Auslöser der Kopie an).
6. Blatt **„Tablets"**, Spalte D: Diese Links führen jetzt zur **Testversion** mit der **Test-Tabelle**.
   Einen davon auf dem Test-Gerät öffnen.

## So läuft eine Änderung ab

1. Ich baue die Änderung und lade sie **nur ins Test-Repo**. Geändertes Skript fügst du **nur in die
   Test-Tabelle** ein (Apps Script → einfügen → speichern → Bereitstellungen verwalten → Neue Version).
2. Du probierst es mit der Testversion aus.
3. Du sagst „passt" / „live schalten": Ich lade denselben Stand ins echte Repo, du fügst das Skript in die
   echte Tabelle ein (wie bisher).

Wichtig: Auch in der **echten** Tabelle wirkt eingefügter Code sofort nach dem Speichern für Kalender,
Mails, Archiv und Menü – nur die Tablets warten auf „Neue Version". Deshalb Skript-Änderungen immer
zuerst in der Test-Tabelle.
