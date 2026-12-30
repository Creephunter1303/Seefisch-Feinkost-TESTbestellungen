// Einstellungen: Anzeige (pro Tablet), Verbindung, Standard-Ansicht des Tablets (Admin-PIN), Prototyp-Schalter.

import { h, toast } from '../ui.js';
import { icon } from '../icons.js';
import { demoStreifen, unterKopf } from '../komponenten.js';
import { geraeteId, allesLoeschen } from '../speicher.js';
import { echtHeuteIso, plusTage, datumKurz, heuteIso, istSimuliert, zeitpunktText } from '../datum.js';
import { ansichtName } from '../logik.js';
import { demoEinstellungen, demoEinstellungenSpeichern, demoDatenZuruecksetzen } from '../daten/demo.js';
import { verbindungTrennen } from '../daten/index.js';
import { APP_VERSION } from '../version.js';
import { TEST } from '../umgebung.js';
import { linkEinfuegen } from './link-einfuegen.js';
import { messungen, messungenLoeschen } from '../messung.js';

function abschnitt(titel, ...inhalt) {
  return h('section', { class: 'karte' }, h('h2', null, titel), inhalt);
}

/** Schalter-Zeile mit Kippschalter (Vorlage F6 v3); Wort „An"/„Aus" und Schalter sind ein Knopf (≥ 56 px). */
function schalter(titel, erklaerung, an, beiWechsel, { pin = false } = {}) {
  const texte = Array.isArray(erklaerung) ? erklaerung : [erklaerung];
  // pin: Einschalten nur mit Admin-PIN → ausgeschaltet ausgegraut mit Schloss, damit klar ist: nicht selbst änderbar.
  const zu = pin && !an;
  return h('div', { class: 'schalter-zeile' + (zu ? ' gesperrt' : '') },
    h('div', { class: 'schalter-text' },
      h('strong', null, titel, pin && h('span', { class: 'pin-marke' }, icon('schloss', { groesse: 14, strich: 2.4 }), 'Admin-PIN')),
      texte.filter(Boolean).map((t) => h('span', null, t))),
    h('button', {
      type: 'button', class: 'kipp-knopf', 'aria-pressed': an ? 'true' : 'false',
      'aria-label': titel + (zu ? ' – einschalten mit Admin-PIN' : ''),
      onclick: beiWechsel,
    }, h('span', { class: 'kipp-wort' }, an ? 'An' : 'Aus'),
      h('span', { class: 'kipp' + (an ? ' an' : '') + (zu ? ' zu' : '') }, zu && icon('schloss', { groesse: 18, strich: 2.4 }))));
}

/**
 * Verbindung zur Tabelle lösen – nur mit Admin-PIN, damit niemand am Markt versehentlich abmeldet.
 * Ausnahme: Ist das Tablet gesperrt (Schlüssel ungültig), kann der Server die PIN nicht prüfen –
 * dann genügen zwei Tipps (es geht ohnehin nichts mehr).
 */
function abmeldenKnopf(app) {
  if (!app.zustand.gesperrt) {
    return h('button', { type: 'button', class: 'knopf breit', onclick: () => app.overlayOeffnen('pin', { ziel: 'abmelden' }) },
      icon('schloss', { groesse: 22 }), 'Tablet abmelden (Admin-PIN)');
  }
  let scharf = false;
  const k = h('button', { type: 'button', class: 'knopf breit' }, 'Tablet abmelden');
  k.addEventListener('click', () => {
    if (scharf) {
      verbindungTrennen();
      location.reload();
      return;
    }
    scharf = true;
    k.textContent = 'Wirklich abmelden? Nochmal tippen';
    setTimeout(() => { scharf = false; k.textContent = 'Tablet abmelden'; }, 4000);
  });
  return k;
}

function diagnoseZeile(app) {
  const d = app.warteschlange.diagnose();
  if (!d) return null;
  return h('p', { class: 'hinweis-text' },
    'Letzter Sendeversuch fehlgeschlagen (' + d.versuche + '×): ' + (d.fehler || 'unbekannt') +
    ' – nächster Versuch ' + (d.inSekunden ? 'in ' + d.inSekunden + ' s' : 'jetzt') + '. „Jetzt aktualisieren" sendet sofort, sobald das Netz da ist.');
}

export function einstellungenZeichnen(app) {
  const z = app.zustand;
  const n = app.warteschlange.anzahl();
  return h('div', { class: 'bs' },
    app.istDemo && demoStreifen(),
    unterKopf(app, 'Einstellungen'),
    h('div', { class: 'inhalt schmal' },
      abschnitt('Anzeige',
        schalter('Erledigte Bestellungen einklappen', [
          'An: Abgeholte und stornierte Zettel stehen als eine Zeile „… anzeigen“ unter dem Markt. Aus: Sie bleiben als grüne und rote Zettel sichtbar.',
          'Gilt nur für dieses Gerät und bleibt gespeichert.',
        ], app.erledigteEinklappen(), () => mitPin(app, 'einklappen', app.erledigteEinklappen(), app.erledigteEinklappenSetzen), { pin: true }),
        // Nur am Computer sichtbar (breites Fenster + Maus) – Tablets bekommen die Desktop-Ansicht nie.
        app.desktopMoeglich() && schalter('Computer-Ansicht (Woche · Tag · Detail)', [
          'An: Links die Woche, in der Mitte der gewählte Tag, rechts die angeklickte Bestellung. Aus: dieselbe Ansicht wie auf dem Tablet.',
          'Erscheint nur am Computer mit breitem Fenster. Gilt nur für dieses Gerät.',
        ], app.desktopErlaubt(), () => mitPin(app, 'desktop', app.desktopErlaubt(), app.desktopErlaubtSetzen), { pin: true })),

      abschnitt('Verbindung',
        h('p', null, z.fehler ? '⚠ Letzte Aktualisierung fehlgeschlagen: ' + z.fehler : 'Verbindung in Ordnung.'),
        z.stand && h('p', null, 'Stand der Daten: ' + zeitpunktText(z.stand)),
        h('p', null, n ? '⏳ ' + n + (n === 1 ? ' Änderung wartet' : ' Änderungen warten') + ' auf das Senden.' : 'Alle Änderungen sind gesendet.'),
        diagnoseZeile(app),
        h('p', { class: 'hinweis-text' }, 'Die Übersicht aktualisiert sich alle 3 Minuten von selbst.'),
        h('button', { type: 'button', class: 'knopf breit', onclick: () => app.aktualisieren() }, icon('zurueckDrehen', { groesse: 22 }), 'Jetzt aktualisieren')),

      abschnitt('Dieses Tablet',
        app.istDemo
          ? [h('p', null, 'Modus: ', h('strong', null, 'Prototyp mit Beispieldaten'), ' – zum echten Betrieb den Einrichtungs-Link aus der Tabelle (Blatt „Tablets") öffnen oder hier einfügen.'),
            linkEinfuegen()]
          : h('p', null, 'Verbunden mit ' + (app.istSupabase ? 'Supabase' : 'der Google-Tabelle') + ' als Tablet ', h('strong', null, '„' + app.tabletName() + '"'), '.'),
        h('p', null, 'Standard-Ansicht beim Öffnen: ', h('strong', null, ansichtName(z.standard))),
        h('p', { class: 'hinweis-text' }, 'Vorübergehend umschalten geht jederzeit oben links. Am nächsten Tag zeigt das Tablet automatisch wieder seine Standard-Ansicht.'),
        h('button', { type: 'button', class: 'knopf breit', onclick: () => app.overlayOeffnen('pin') }, icon('schloss', { groesse: 22 }), 'Standard ändern (Admin-PIN)'),
        !app.istDemo && z.gesperrt && linkEinfuegen(),   // neuer Schlüssel → neuen Link einfügen
        !app.istDemo && abmeldenKnopf(app)),

      paketAbschnitt(app),

      geschwindigkeit(app),

      app.istDemo && demoAbschnitt(app),

      abschnitt('Über diese App',
        h('p', null, 'Seefisch-Feinkost · Bestellungen · Version ' + APP_VERSION + (app.istDemo ? ' (Prototyp)' : '') + (TEST ? ' · TESTVERSION' : '')),
        h('p', { class: 'hinweis-text' }, 'Geräte-Kennung: ' + geraeteId()))));
}

/** Schalter, die nur mit Admin-PIN eingeschaltet werden dürfen: Ausschalten sofort, Einschalten über die PIN-Abfrage. */
function mitPin(app, ziel, istAn, setzen) {
  if (istAn) { setzen(false); app.render(); return; }
  app.overlayOeffnen('pin', { ziel });
}

/** Nur sichtbar, wenn der Schalter „Paketnummern" in der Tabelle an ist. Freischalten mit Admin-PIN, Ausschalten ohne. */
function paketAbschnitt(app) {
  if (!app.paketAn()) return null;
  const darf = app.paketEintragen();
  if (app.paketOhnePin()) return abschnitt('Paketnummern',
    h('p', null, 'Paketnummern sind in der Tabelle eingeschaltet und stehen auf allen Tablets neben der Bestellung.'),
    h('p', null, 'Eintragen: ', h('strong', null, 'an allen Tablets ohne PIN')),
    h('p', { class: 'hinweis-text' }, 'Auf dem Zettel „PAKET +“ antippen, um beim Packen die Nummer einzutragen oder zu ändern. '
      + 'Nur mit PIN: in der Tabelle „Paketnummern nur mit PIN“ auf Ja stellen.'));
  return abschnitt('Paketnummern',
    h('p', null, 'Paketnummern sind in der Tabelle eingeschaltet und stehen auf allen Tablets neben der Bestellung.'),
    h('p', null, 'Eintragen an diesem Tablet: ', h('strong', null, darf ? 'freigeschaltet' : 'nicht freigeschaltet')),
    h('p', { class: 'hinweis-text' }, darf
      ? 'Auf dem Zettel „📦 Nr.“ antippen, um beim Packen die Nummer einzutragen oder zu ändern.'
      : 'Nur an Tablets, an denen gepackt wird. Freischalten mit der Admin-PIN.'),
    darf
      ? h('button', { type: 'button', class: 'knopf breit', onclick: () => { app.paketEintragenSetzen(false); app.render(); toast('Paketnummern eintragen ist auf diesem Tablet aus.'); } },
        'Eintragen an diesem Tablet ausschalten')
      : h('button', { type: 'button', class: 'knopf breit', onclick: () => app.overlayOeffnen('pin', { ziel: 'paket' }) },
        icon('schloss', { groesse: 22 }), 'Eintragen freischalten (Admin-PIN)'));
}

const AKTIONEN = [
  ['neu', 'Neue Bestellung speichern'],
  ['aendern', 'Änderung speichern'],
  ['stornieren', 'Stornieren'],
  ['status', 'Abgeholt / Rückgängig'],
  ['paket', 'Paketnummer'],
  ['laden', 'Übersicht laden'],
];
const SCHRITTE = {
  start: 'Tabelle öffnen', tablet: 'Tablet prüfen', konfig: 'Märkte und Mitarbeiter', suchen: 'Bestellung suchen',
  schreiben: 'Schreiben', protokoll: 'Protokoll', lesen: 'Bestellungen lesen',
};
const sek = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';

let messwerteOffen = false;

/** Wie lange das Tablet zuletzt auf Google gewartet hat – Grundlage fürs Schnellermachen. */
function geschwindigkeit(app) {
  const alle = messungen().filter((m) => m.ok);
  if (app.istDemo && !alle.length) return null;
  const zeilen = AKTIONEN.map(([aktion, titel]) => {
    const liste = alle.filter((m) => m.aktion === aktion).slice(-10);
    if (!liste.length) return null;
    const letzte = liste[liste.length - 1];
    const schnitt = liste.reduce((s, m) => s + m.gesamt, 0) / liste.length;
    const schritte = letzte.schritte
      ? Object.keys(letzte.schritte).map((k) => (SCHRITTE[k] || k) + ' ' + sek(letzte.schritte[k])).join(' · ')
      : '';
    return h('div', { class: 'messung' },
      h('strong', null, titel),
      h('span', null, 'zuletzt ' + sek(letzte.gesamt) + (liste.length > 1 ? ' · Schnitt ' + sek(schnitt) + ' (' + liste.length + '×)' : '')),
      letzte.server !== null && letzte.server !== undefined && h('span', { class: 'hinweis-text' },
        (app.istSupabase ? 'Davon auf dem Server ' : 'Davon im Google-Skript ') + sek(letzte.server) + (schritte ? ' (' + schritte + ')' : '') +
        (app.istSupabase ? ' · Netz und Start ' : ' · Netz und Start bei Google ') + sek(Math.max(0, letzte.gesamt - letzte.server))));
  }).filter(Boolean);
  if (!zeilen.length) {
    return abschnitt('Geschwindigkeit',
      h('p', { class: 'hinweis-text' }, 'Noch keine Messwerte – sie entstehen beim nächsten Laden oder Speichern.'));
  }
  // Eingeklappt, damit die Liste die Einstellungen nicht füllt; bleibt offen bis zum Neuladen.
  return abschnitt('Geschwindigkeit',
    h('p', { class: 'hinweis-text' }, 'So lange hat dieses Tablet zuletzt auf ' + (app.istSupabase ? 'Supabase' : 'die Google-Tabelle') + ' gewartet. Die Werte bleiben nur auf diesem Tablet.'),
    h('button', {
      type: 'button', class: 'mehr-knopf', 'aria-expanded': messwerteOffen ? 'true' : 'false',
      onclick: () => { messwerteOffen = !messwerteOffen; app.render(); },
    }, messwerteOffen ? '▴ Messwerte ausblenden' : '▾ Messwerte anzeigen (' + zeilen.length + ')'),
    messwerteOffen && zeilen,
    messwerteOffen && h('button', {
      type: 'button', class: 'knopf breit',
      onclick: () => { messungenLoeschen(); messwerteOffen = false; app.render(); toast('Messwerte gelöscht.'); },
    }, 'Messwerte löschen'));
}

function demoAbschnitt(app) {
  const e = demoEinstellungen();
  const aendern = (neu, text) => {
    demoEinstellungenSpeichern({ ...e, ...neu });
    if ('tag' in neu) app.heuteNeuSetzen(neu.tag);
    app.aktualisieren();
    app.render();
    if (text) toast(text);
  };
  const echt = echtHeuteIso();
  const tage = [];
  for (let i = 0; i < 7; i++) tage.push(plusTage(echt, i));

  return abschnitt('Nur im Prototyp',
    h('p', { class: 'hinweis-text' }, 'Admin-PIN im Prototyp: 1234'),
    schalter('Verbindung unterbrechen', 'Zum Testen der Fehlermeldungen (wie Funkloch).', e.offline,
      () => aendern({ offline: !e.offline }, e.offline ? 'Verbindung wieder da.' : 'Verbindung unterbrochen (Test).')),
    schalter('Paketnummern (Schalter der Tabelle)', 'Wie „Paketnummern = Ja“ im Blatt „Einstellungen“ – für alle Tablets.', e.paketnummern,
      () => aendern({ paketnummern: !e.paketnummern }, e.paketnummern ? 'Paketnummern aus.' : 'Paketnummern an.')),
    e.paketnummern && schalter('Paketnummern ohne PIN', 'Wie „Paketnummern nur mit PIN = Nein“ – alle Tablets dürfen eintragen.', e.paketOhnePin,
      () => aendern({ paketOhnePin: !e.paketOhnePin }, e.paketOhnePin ? 'Eintragen wieder nur mit PIN.' : 'Eintragen an allen Tablets ohne PIN.')),
    schalter('Weihnachtsmenge', 'Ca. 60 Bestellungen pro Woche statt ca. 10.', e.weihnachten,
      () => aendern({ weihnachten: !e.weihnachten }, 'Beispieldaten werden neu erzeugt …')),
    h('div', { class: 'feld-titel' }, 'Tag simulieren'),
    h('p', { class: 'hinweis-text' }, 'So tun, als wäre heute ein anderer Tag (z. B. Samstag, wenn alle Wagen auf dem Markt sind).'),
    h('div', { class: 'auswahl-gitter termine' },
      tage.map((t) => {
        const gewaehlt = t === echt ? !istSimuliert() : heuteIso() === t && istSimuliert();
        return h('button', {
          type: 'button', class: 'auswahl' + (gewaehlt ? ' gewaehlt' : ''),
          onclick: () => aendern({ tag: t === echt ? null : t }, 'Heute ist jetzt: ' + datumKurz(t)),
        }, h('span', { class: 'auswahl-titel' }, (gewaehlt ? '✓ ' : '') + datumKurz(t)), h('small', null, t === echt ? 'echtes Datum' : 'simuliert'));
      })),
    h('div', { class: 'knopf-spalte' },
      h('button', {
        type: 'button', class: 'knopf breit',
        onclick: () => { demoDatenZuruecksetzen(); app.aktualisieren(); toast('Beispieldaten neu erzeugt.'); },
      }, '↻ Beispieldaten neu erzeugen'),
      h('button', {
        type: 'button', class: 'knopf breit',
        onclick: () => { allesLoeschen(); location.reload(); },
      }, '⟲ Prototyp zurücksetzen (wie neu installiert)')));
}
