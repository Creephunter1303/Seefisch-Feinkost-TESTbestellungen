// Desktop-Ansicht (Entwurf C3 „Ruhige Tage", design-vorlage/desktop/entwuerfe.html): nur am Computer –
// breites Fenster (≥ 1400 px) UND Maus/Trackpad als Hauptzeiger (app.istDesktop() in main.js).
// Tablets und Handys haben einen Touch-Hauptzeiger und sehen diese Ansicht nie.
//
// Links die Woche (jeder Tag eine Karte, nur der gewählte Tag zeigt seine Märkte; ganz unten die Karte
// „Ganze Woche"), in der Mitte der gewählte Tag bzw. die ganze Woche mit allen Zetteln, rechts die
// angeklickte Bestellung. Tasten: ← → Tag (in der Wochenübersicht: Woche), Esc schließt das Detail bzw.
// ein Fenster, leert die Suche, ⌘F / Strg+F sucht.

import { h } from '../ui.js';
import { icon } from '../icons.js';
import { demoStreifen, syncAnzeige } from '../komponenten.js';
import { heuteIso, ausIso, wochentag, kalenderwoche, tagMonat, monatKurz, datumLang, plusTage, TAGE_LANG } from '../datum.js';
import { ansichtName, fuerAnsicht, maerkteAmTag, sortieren } from '../logik.js';
import {
  anzeigeWoche, wochenTage, wochenGrenzen, waehlbar, tageMitBestellung, tagAnpassen, wocheWechseln,
  tagWechseln, hinweisband, andereWoche, inhaltBauen, listenInhaltErneuern,
} from './liste.js';
import { detailPanel } from './detail.js';

export function desktopZeichnen(app) {
  const z = app.zustand;
  if (z.zeitraum !== 'woche') z.zeitraum = 'tag';   // Mitte: ein Tag oder (Karte unten links) die ganze Woche
  tagAnpassen(app);
  return h('div', { class: 'bs bs-desktop' },
    app.istDemo && demoStreifen(),
    h('header', { class: 'kopf d-kopf' },
      kopfZeile(app),
      (app.istVoruebergehend() || andereWoche(app)) && bandNahe(app)),
    h('div', { class: 'd-bereiche' },
      h('nav', { class: 'd-woche', 'data-scroll': 'woche', 'aria-label': 'Woche' }, wochenSpalte(app)),
      h('main', { class: 'd-mitte', id: 'listen-inhalt', 'data-scroll': 'mitte' }, inhaltBauen(app)),
      h('aside', { class: 'd-detail-rand' },
        h('div', { class: 'd-detail', 'data-scroll': 'detail:' + (z.detailId || '') }, detailPanel(app)))));
}

// ---------- Kopf ----------

/** Gelbes Hinweisband wie am Tablet, aber der Knopf „Zurück zu …" steht direkt hinter dem Text (nicht ganz rechts). */
function bandNahe(app) {
  const band = hinweisband(app);
  band.classList.add('d-band');
  band.querySelector('.platzhalter')?.remove();
  return band;
}

function kopfZeile(app) {
  const z = app.zustand;
  const symbol = z.ansicht.typ === 'alle' ? 'karte' : z.ansicht.typ === 'markt' ? 'ort' : 'lkw';
  const woche = anzeigeWoche(z.tag);
  const g = wochenGrenzen();
  const pfeil = (name, richtung, geht, text) => h('button', {
    type: 'button', class: 'd-pfeil', disabled: !geht, 'aria-label': text,
    onclick: () => wocheWechseln(app, richtung),
  }, icon(name, { groesse: 22, strich: 2.6 }));
  return h('div', { class: 'kopf-zeile' },
    h('button', {
      type: 'button', class: 'fahrzeug', 'aria-label': 'Ansicht wählen: ' + ansichtName(z.ansicht),
      onclick: () => app.overlayOeffnen('ansicht'),
    }, icon(symbol), h('span', { class: 'fahrzeug-name' }, ansichtName(z.ansicht)), icon('pfeilRunter', { groesse: 20, strich: 2.5 })),
    h('div', { class: 'd-kw' },
      pfeil('pfeilLinks', -1, woche > g.erste, 'Vorige Woche'),
      h('span', { class: 'd-kw-text' }, 'KW ' + kalenderwoche(woche)),
      pfeil('pfeilRechts', 1, woche < g.letzte, 'Nächste Woche')),
    h('div', { class: 'platzhalter' }),
    syncAnzeige(app),
    suchFeld(app),
    h('button', { type: 'button', class: 'icon-knopf', 'aria-label': 'Einstellungen', onclick: () => app.navigieren('einstellungen') },
      icon('zahnrad', { groesse: 26 })),
    h('button', { type: 'button', class: 'd-neu', onclick: () => app.neueBestellung() },
      icon('plus', { groesse: 24, strich: 3 }), 'Neue Bestellung'));
}

/** Suchfeld immer sichtbar; Tippen tauscht nur die Mitte aus (Fokus bleibt im Feld). */
function suchFeld(app) {
  const z = app.zustand;
  const feld = h('input', {
    id: 'suchfeld', class: 'd-suche-feld', type: 'search', value: z.suche, autocomplete: 'off',
    placeholder: app.paketAn() ? 'Kunde, Ware oder Paket-Nr.' : 'Kunde oder Ware suchen', 'aria-label': 'Suche',
  });
  feld.addEventListener('input', () => {
    z.suche = feld.value;
    z.sucheOffen = feld.value.trim() !== '';
    listenInhaltErneuern(app);
  });
  feld.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    feld.value = '';
    z.suche = '';
    z.sucheOffen = false;
    feld.blur();
    listenInhaltErneuern(app);
  });
  return h('label', { class: 'd-suche' }, icon('suche', { groesse: 20, strich: 2.4 }), feld,
    h('kbd', null, /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ F' : 'Strg F'));
}

// ---------- Woche links ----------

function wochenSpalte(app) {
  const z = app.zustand;
  const woche = anzeigeWoche(z.tag);
  const erste = wochenGrenzen().erste;
  const titel = woche === erste ? 'Diese Woche' : woche === plusTage(erste, 7) ? 'Nächste Woche' : 'KW ' + kalenderwoche(woche);
  const mitBestellung = tageMitBestellung(app);
  const inAnsicht = fuerAnsicht(app.bestellungen(), z.konfig, z.ansicht);
  return [
    h('div', { class: 'd-woche-titel' }, titel + ' · ' + tagMonat(plusTage(woche, 1)) + ' – ' + tagMonat(plusTage(woche, 5))),
    ...wochenTage(app, woche).map((t) => tagKarte(app, t, inAnsicht.filter((b) => b.datum === t), mitBestellung)),
    wochenKarte(app, woche, inAnsicht),
  ];
}

/** Ganz unten in der Leiste: ganze Woche – in der Mitte alle Tage mit ihren Märkten untereinander. */
function wochenKarte(app, woche, inAnsicht) {
  const z = app.zustand;
  const aktiv = z.zeitraum === 'woche';
  const heute = heuteIso();
  const kw = String(kalenderwoche(woche));
  const offen = inAnsicht.filter((b) => b.status === 'offen' && b.datum >= heute && anzeigeWoche(b.datum) === woche).length;
  return h('div', { class: 'd-tag d-wochenkarte' + (aktiv ? ' aktiv' : '') },
    h('button', {
      type: 'button', class: 'd-tag-kopf', 'aria-pressed': aktiv ? 'true' : 'false',
      'aria-label': 'Ganze Woche anzeigen, KW ' + kw + ', ' + offen + ' offen',
      onclick: () => app.zeitraumSetzen('woche'),
    },
      h('span', { class: 'd-datum' }, h('span', { class: 'mon' }, 'KW'), h('span', { class: 'nr' }, kw)),
      h('span', { class: 'd-name' }, h('b', null, 'Ganze Woche'), h('span', null, 'Di ' + tagMonat(plusTage(woche, 1)) + ' – Sa ' + tagMonat(plusTage(woche, 5)))),
      h('span', { class: 'd-zahl' + (offen ? '' : ' null') }, h('b', null, offen ? String(offen) : '–'), h('span', null, offen ? 'offen' : 'keine'))));
}

function tagKarte(app, t, amTag, mitBestellung) {
  const z = app.zustand;
  const heute = heuteIso();
  const vorbei = t < heute;
  const geht = !vorbei && waehlbar(app, t, mitBestellung);
  const aktiv = geht && z.zeitraum === 'tag' && z.tag === t;
  const namen = maerkteAmTag(z.konfig, z.ansicht, t).map((m) => m.name);
  for (const b of sortieren(amTag, z.konfig)) if (!namen.includes(b.markt)) namen.push(b.markt);
  const offen = amTag.filter((b) => b.status === 'offen').length;
  const unter = vorbei ? 'vorbei' : !namen.length ? 'kein Markt' : namen.length + (namen.length === 1 ? ' Markt' : ' Märkte');

  const kopf = [
    t === heute && h('span', { class: 'd-faehnchen' }, 'HEUTE'),
    h('span', { class: 'd-datum' }, h('span', { class: 'nr' }, String(ausIso(t).getDate())), h('span', { class: 'mon' }, monatKurz(t).toUpperCase())),
    h('span', { class: 'd-name' }, h('b', null, TAGE_LANG[wochentag(t)]), h('span', null, unter)),
    geht && h('span', { class: 'd-zahl' + (offen ? '' : ' null') }, h('b', null, offen ? String(offen) : '–'), h('span', null, offen ? 'offen' : 'keine')),
  ];
  if (!geht) {
    return h('div', { class: 'd-tag aus', 'aria-label': datumLang(t) + ', ' + unter }, h('div', { class: 'd-tag-kopf' }, kopf));
  }
  return h('div', { class: 'd-tag' + (aktiv ? ' aktiv' : '') },
    h('button', {
      type: 'button', class: 'd-tag-kopf', 'aria-pressed': aktiv ? 'true' : 'false',
      'aria-label': (t === heute ? 'Heute, ' : '') + datumLang(t) + ', ' + offen + ' offen',
      onclick: () => { app.zeitraumSetzen('tag'); app.tagSetzen(t); },
    }, kopf),
    // Links alle Märkte des Tages (ohne Bestellung mit „–“); die Mitte zeigt nur Märkte mit Bestellungen.
    aktiv && h('ul', { class: 'd-maerkte' }, namen.map((name) => {
      const n = amTag.filter((b) => b.markt === name && b.status === 'offen').length;
      return h('li', null, h('button', {
        type: 'button', class: n ? 'offen' : '', onclick: () => zumMarkt(name),
      }, h('span', null, name), h('span', null, n ? n + ' offen' : '–')));
    })));
}

/** Markt in der Mitte nach oben holen. */
function zumMarkt(name) {
  const kopf = [...document.querySelectorAll('#listen-inhalt .markt-v3')].find((el) => el.querySelector('h2')?.textContent === name);
  if (kopf) kopf.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Tastatur ----------

export function desktopTastenEinrichten(app) {
  document.addEventListener('keydown', (e) => {
    const z = app.zustand;
    if (!app.istDesktop()) return;
    if (z.overlay) { if (e.key === 'Escape') { e.preventDefault(); app.overlaySchliessen(); } return; }
    if (z.bildschirm !== 'liste') return;
    const imFeld = e.target.closest && e.target.closest('input, textarea, select');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      const feld = document.getElementById('suchfeld');
      if (feld) { e.preventDefault(); feld.focus(); feld.select(); }
      return;
    }
    if (imFeld || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const richtung = e.key === 'ArrowRight' ? 1 : -1;
      if (z.zeitraum === 'woche') wocheWechseln(app, richtung); else tagWechseln(app, richtung);
    } else if (e.key === 'Escape' && z.detailId) {
      app.detailSchliessen();
    }
  });
}
