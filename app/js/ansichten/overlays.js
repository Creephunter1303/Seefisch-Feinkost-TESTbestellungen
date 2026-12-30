// Einblendungen von unten: Ansicht wählen, Admin-PIN, Standard-Ansicht, Paketnummer.

import { h, vibrieren, toast } from '../ui.js';
import { icon } from '../icons.js';
import { auswahlKnopf, namensGitter } from '../komponenten.js';
import { heuteIso, datumKurz } from '../datum.js';
import { ansichtGleich, ansichtName, maerkteAmTag, tageText, maerkteNachFahrzeug, fahrzeugeZurAuswahl, reserveText, SONDER_FAHRZEUG, sonderText } from '../logik.js';
import { verbindungTrennen } from '../daten/index.js';

export function overlayZeichnen(app) {
  const o = app.zustand.overlay;
  const baue = { ansicht: ansichtBlatt, pin: pinBlatt, standard: standardBlatt, paket: paketBlatt, dauer: dauerBlatt }[o.name];
  const blatt = h('div', { class: 'blatt', role: 'dialog', 'aria-modal': 'true' }, baue ? baue(app) : null);
  const hintergrund = h('div', { class: 'overlay-hintergrund' }, blatt);
  hintergrund.addEventListener('click', (e) => { if (e.target === hintergrund) app.overlaySchliessen(); });
  return hintergrund;
}

function blattKopf(app, titel) {
  return h('div', { class: 'blatt-kopf' },
    h('h2', null, titel),
    h('button', { type: 'button', class: 'knopf', onclick: () => app.overlaySchliessen() }, icon('kreuz', { groesse: 20, strich: 2.5 }), 'Schließen'));
}

// ---------- Ansicht wählen ----------

function ansichtBlatt(app) {
  const z = app.zustand;
  const k = z.konfig;
  const heute = heuteIso();
  const waehlen = (a) => { app.ansichtSetzen(a); app.overlaySchliessen(); };
  const heuteText = (f) => {
    const m = maerkteAmTag(k, { typ: 'fahrzeug', wert: f }, heute);
    return m.length ? 'heute: ' + m.map((x) => x.name).join(', ') : 'heute kein Markt';
  };
  const standardMarke = (a) => (ansichtGleich(a, z.standard) ? ' · Standard' : '');

  return [
    blattKopf(app, 'Welche Bestellungen anzeigen?'),
    // Gelb wie das Hinweisband auf der Startseite, mit kleinem weißen Knopf.
    app.istVoruebergehend() && h('div', { class: 'hinweisband blatt-hinweis' },
      h('span', { class: 'hinweis-text-band' }, 'Du siehst gerade ', h('b', null, ansichtName(z.ansicht))),
      h('div', { class: 'platzhalter' }),
      h('button', { type: 'button', onclick: () => waehlen(z.standard) }, 'Zurück zu ' + ansichtName(z.standard))),
    h('h3', { class: 'blatt-titel' }, 'Fahrzeug'),
    h('div', { class: 'auswahl-gitter gross' },
      fahrzeugeZurAuswahl(k, heute, app.bestellungen()).map((f) => {
        const a = { typ: 'fahrzeug', wert: f };
        // Reservefahrzeug (z. B. Anhänger): nur an seinen Sonderterminen, daher die Tage statt „heute kein Markt".
        // Sonderabholung (freier Ort, freies Datum): ebenfalls nur die Tage, an denen eine ansteht.
        const text = f === SONDER_FAHRZEUG ? sonderText(app.bestellungen(), heute)
          : k.fahrzeuge.includes(f) ? heuteText(f) : (maerkteAmTag(k, a, heute).length ? heuteText(f) + ' · ' : '') + reserveText(k, f, heute);
        return auswahlKnopf(f, text + standardMarke(a), ansichtGleich(a, z.ansicht), () => waehlen(a), f === SONDER_FAHRZEUG ? 'ort' : 'lkw');
      }),
      auswahlKnopf('Alle Märkte', 'alle Fahrzeuge' + standardMarke({ typ: 'alle' }), z.ansicht.typ === 'alle', () => waehlen({ typ: 'alle' }), 'karte')),
    // Einzelne Märkte braucht man selten – bewusst kleiner und zurückhaltender.
    h('h3', { class: 'blatt-titel dezent' }, 'Oder einen einzelnen Markt'),
    maerkteNachFahrzeug(k).map(([fahrzeug, maerkte]) => [
      h('div', { class: 'gruppe-titel klein' }, fahrzeug),
      h('div', { class: 'auswahl-gitter dezent' },
        maerkte.map((m) => {
          const a = { typ: 'markt', wert: m.name };
          return auswahlKnopf(m.name, tageText(m), ansichtGleich(a, z.ansicht), () => waehlen(a));
        })),
    ]),
  ];
}

// ---------- Admin-PIN ----------
// o.ziel: 'standard' (Standard-Ansicht ändern, Vorgabe), 'abmelden' (Tablet von der Tabelle trennen)
// oder eine Freischaltung pro Gerät aus FREISCHALTEN (Paketnummern eintragen, Computer-Ansicht, Erledigte einklappen)

const FREISCHALTEN = {
  paket: {
    titel: 'Paketnummern freischalten',
    hinweis: 'Admin-PIN eingeben, damit an diesem Tablet Paketnummern eingetragen werden können.',
    setzen: (app) => app.paketEintragenSetzen(true),
    meldung: '📦 Paketnummern eintragen ist auf diesem Tablet freigeschaltet.',
  },
  desktop: {
    titel: 'Computer-Ansicht einschalten',
    hinweis: 'Admin-PIN eingeben, um an diesem Computer die Ansicht „Woche · Tag · Detail" einzuschalten.',
    setzen: (app) => app.desktopErlaubtSetzen(true),
    meldung: 'Computer-Ansicht ist an diesem Gerät eingeschaltet.',
  },
  einklappen: {
    titel: 'Erledigte einklappen',
    hinweis: 'Admin-PIN eingeben, um an diesem Gerät abgeholte und stornierte Bestellungen einzuklappen.',
    setzen: (app) => app.erledigteEinklappenSetzen(true),
    meldung: 'Erledigte Bestellungen werden an diesem Gerät eingeklappt.',
  },
};

function pinBlatt(app) {
  const o = app.zustand.overlay;
  const abmelden = o.ziel === 'abmelden';
  const frei = FREISCHALTEN[o.ziel];
  if (o.pin === undefined) o.pin = '';
  const neu = () => app.overlayNeuZeichnen();
  const tippen = (ziffer) => {
    if (o.prueft || o.pin.length >= 4) return;
    o.pin += ziffer;
    o.fehler = null;
    vibrieren(15);
    if (o.pin.length === 4) {
      o.prueft = true;
      app.pinPruefen(o.pin)
        .then((ok) => {
          o.prueft = false;
          if (ok && abmelden) { verbindungTrennen(); location.reload(); return; }
          // Dauerbestellung: PIN geht mit, das Backend prüft sie beim Speichern noch einmal selbst.
          if (ok && o.ziel === 'dauer') { app.overlayOeffnen('dauer', { id: o.id, pin: o.pin }, { ersetzen: true }); return; }
          if (ok && frei) {
            frei.setzen(app);
            app.overlaySchliessen();
            app.render();
            toast(frei.meldung);
            return;
          }
          if (ok) { app.overlayOeffnen('standard', {}, { ersetzen: true }); return; }
          o.pin = '';
          o.fehler = 'Falsche PIN. Bitte erneut versuchen.';
          vibrieren([80, 60, 80]);
          neu();
        })
        .catch((e) => {
          o.prueft = false;
          o.pin = '';
          o.fehler = 'PIN konnte nicht geprüft werden: ' + e.message;
          neu();
        });
    }
    neu();
  };
  const ziffer = (zf) => h('button', { type: 'button', class: 'pin-taste', onclick: () => tippen(zf) }, zf);
  return [
    blattKopf(app, abmelden ? 'Tablet abmelden' : frei ? frei.titel : o.ziel === 'dauer' ? 'Dauerbestellung' : 'Admin-PIN eingeben'),
    abmelden ? abmeldenHinweis(app)
      : h('p', { class: 'hinweis-text' }, frei ? frei.hinweis
        : o.ziel === 'dauer' ? 'Admin-PIN eingeben, um diese Bestellung als Dauerbestellung einzurichten oder zu beenden.'
          : 'Nur für die Grundeinstellung des Tablets.'),
    h('div', { class: 'pin-punkte', 'aria-label': o.pin.length + ' von 4 Ziffern' },
      [0, 1, 2, 3].map((i) => h('span', { class: 'pin-punkt' + (i < o.pin.length ? ' voll' : '') }))),
    o.prueft && h('p', { class: 'pin-status' }, 'Wird geprüft …'),
    o.fehler && h('div', { class: 'meldung fehler', role: 'alert' }, o.fehler),
    h('div', { class: 'pin-feld' },
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(ziffer),
      h('button', { type: 'button', class: 'pin-taste klein', onclick: () => { o.pin = ''; o.fehler = null; neu(); } }, 'Löschen'),
      ziffer('0'),
      h('button', { type: 'button', class: 'pin-taste klein', onclick: () => { o.pin = o.pin.slice(0, -1); neu(); } }, '⌫')),
  ];
}

function abmeldenHinweis(app) {
  const n = app.warteschlange.anzahl();
  return [
    h('p', { class: 'hinweis-text' },
      'Admin-PIN eingeben, um dieses Tablet von ' + (app.istSupabase ? 'Supabase' : 'der Google-Tabelle') + ' zu trennen. Danach zeigt es nur noch ' +
      'Beispieldaten, bis es mit dem Einrichtungs-Link neu eingerichtet wird.'),
    n > 0 && h('div', { class: 'meldung fehler' },
      '⚠ ' + n + (n === 1 ? ' Änderung ist' : ' Änderungen sind') + ' noch nicht gesendet und ginge' + (n === 1 ? '' : 'n') + ' verloren.'),
  ];
}

// ---------- Dauerbestellung (nach richtiger PIN) ----------

function dauerBlatt(app) {
  const o = app.zustand.overlay;
  const b = app.bestellungFinden(o.id);
  if (!b) return [blattKopf(app, 'Dauerbestellung'), h('p', { class: 'hinweis-text' }, 'Diese Bestellung ist nicht mehr in der Übersicht.')];
  const an = !b.dauer;
  const speichern = async () => {
    o.sendet = true;
    o.fehler = null;
    app.overlayNeuZeichnen();
    try {
      await app.dauerSetzen(b.id, an, o.pin);
      app.overlaySchliessen();
      toast(an ? 'Dauerbestellung eingerichtet: ' + b.kunde + ' – jede Woche' : 'Dauerbestellung beendet: ' + b.kunde);
    } catch (e) {
      o.sendet = false;
      o.fehler = '⚠ Nicht gespeichert: ' + e.message;
      app.overlayNeuZeichnen();
    }
  };
  return [
    blattKopf(app, 'Dauerbestellung'),
    h('p', { class: 'dauer-wer' }, b.kunde + ' · ' + b.markt, h('br'), h('b', null, b.bestellung)),
    h('p', { class: 'hinweis-text' }, an
      ? 'Jede Woche am Abholtag wird nachts automatisch die Bestellung für die Woche darauf angelegt – egal ob abgeholt oder nicht.'
      : 'Es werden keine weiteren Wochen mehr angelegt. Schon angelegte Bestellungen bleiben stehen und lassen sich bei Bedarf stornieren.'),
    o.fehler && h('div', { class: 'meldung fehler', role: 'alert' }, o.fehler),
    h('button', { type: 'button', class: 'knopf breit ' + (an ? 'dauer-knopf' : 'rot-umriss'), disabled: !!o.sendet, onclick: speichern },
      an && h('span', { class: 'dauer-marke-inline' }, icon('wiederholen', { groesse: 24, strich: 2.8 })),
      o.sendet ? 'Wird gespeichert …' : an ? 'Jede Woche wiederholen' : 'Dauerbestellung beenden'),
  ];
}

// ---------- Standard-Ansicht festlegen (nach richtiger PIN) ----------

function standardBlatt(app) {
  const z = app.zustand;
  const waehlen = (a) => {
    app.standardSetzen(a);
    app.overlaySchliessen();
    toast('Standard-Ansicht dieses Tablets: ' + ansichtName(a));
  };
  return [
    blattKopf(app, 'Standard-Ansicht festlegen'),
    h('p', { class: 'hinweis-text' }, 'Diese Ansicht zeigt das Tablet beim Öffnen und jeden Morgen.'),
    h('div', { class: 'auswahl-gitter gross' },
      z.konfig.fahrzeuge.map((f) => {
        const a = { typ: 'fahrzeug', wert: f };
        return auswahlKnopf(f, null, ansichtGleich(a, z.standard), () => waehlen(a), 'lkw');
      }),
      auswahlKnopf('Firma', 'alle Märkte', z.standard && z.standard.typ === 'alle', () => waehlen({ typ: 'alle' }), 'firma')),
  ];
}

// ---------- Paketnummer eintragen (nur freigeschaltete Tablets) ----------
// Große Zifferntasten wie bei der PIN, darunter Pflicht: wer trägt ein / ändert / entfernt (steht in der Tabelle).
// Gespeichert wird über die Warteschlange (auch offline).

const PAKET_STELLEN = 3;

function paketBlatt(app) {
  const o = app.zustand.overlay;
  const b = app.bestellungFinden(o.id);
  if (!b || !app.paketEintragen()) return [blattKopf(app, 'Paketnummer'), h('p', { class: 'hinweis-text' }, 'Nicht verfügbar.')];
  const bisher = b.paket === '' || b.paket === undefined || b.paket === null ? '' : String(b.paket);
  if (o.eingabe === undefined) o.eingabe = bisher;
  const neu = () => app.overlayNeuZeichnen();
  const nr = o.eingabe === '' ? '' : Number(o.eingabe);
  const doppelt = app.paketDoppelt(b, nr);
  const tippen = (z) => {
    if (o.eingabe.length >= PAKET_STELLEN) return;
    if (o.eingabe === '' && z === '0') return; // keine führende 0
    o.eingabe += z;
    vibrieren(15);
    neu();
  };
  const name = o.mitarbeiter || '';
  const speichern = (wert) => {
    if (!name) { o.fehler = 'Bitte unten antippen, wer ' + (wert === '' ? 'die Nummer entfernt.' : bisher ? 'die Nummer ändert.' : 'die Nummer einträgt.'); neu(); return; }
    app.overlaySchliessen();
    app.paketSetzen(b.id, wert, name);
  };
  const ziffer = (z) => h('button', { type: 'button', class: 'pin-taste', onclick: () => tippen(z) }, z);

  return [
    blattKopf(app, 'Paketnummer'),
    h('div', { class: 'paket-fuer' },
      h('strong', null, b.kunde),
      h('span', null, b.markt + ' · ' + datumKurz(b.datum)),
      h('span', { class: 'paket-ware' }, b.bestellung)),
    h('div', { class: 'paket-anzeige' + (o.eingabe ? '' : ' ohne-nr'), 'aria-live': 'polite' },
      icon('paket', { groesse: 34, strich: 2 }), o.eingabe || '–'),
    doppelt.length > 0 && h('div', { class: 'meldung hinweis paket-doppelt', role: 'status' },
      '⚠ Nr. ' + nr + ' ist am ' + datumKurz(b.datum) + ' schon vergeben: ' + doppelt.map((x) => x.kunde + ' (' + x.markt + ')').join(', ') + '. Speichern geht trotzdem.'),
    h('div', { class: 'pin-feld' },
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(ziffer),
      h('button', { type: 'button', class: 'pin-taste klein', onclick: () => { o.eingabe = ''; neu(); } }, 'Löschen'),
      ziffer('0'),
      h('button', { type: 'button', class: 'pin-taste klein', onclick: () => { o.eingabe = o.eingabe.slice(0, -1); neu(); } }, '⌫')),
    h('div', { class: 'paket-wer' },
      h('div', { class: 'feld-titel' }, bisher ? 'Wer ändert die Nummer?' : 'Wer trägt die Nummer ein?'),
      b.paketVon && h('p', { class: 'hinweis-text' }, 'Bisher eingetragen von ' + b.paketVon + '.'),
      namensGitter(app.zustand.konfig.mitarbeiter, name, (n) => { o.mitarbeiter = n; o.fehler = null; neu(); })),
    o.fehler && h('div', { class: 'meldung fehler paket-doppelt', role: 'alert' }, '⚠ ' + o.fehler),
    h('div', { class: 'knopf-reihe paket-knoepfe' },
      bisher !== '' && h('button', { type: 'button', class: 'knopf', onclick: () => speichern('') }, 'Nummer entfernen'),
      h('button', {
        type: 'button', class: 'knopf betont', disabled: o.eingabe === '' || o.eingabe === bisher || !name,
        onclick: () => speichern(nr),
      }, o.eingabe === '' ? 'Nummer tippen' : !name ? 'Erst Namen antippen' : 'Paket ' + o.eingabe + ' speichern')),
  ];
}
