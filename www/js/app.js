// Oberfläche der Finanz-App: Monat, Jahr, Verlauf und die Bearbeiten-Seiten.
// Plus/Minus gibt es bewusst nur im Widget auf dem Homescreen.
import * as R from './rechnen.js';
import * as D from './daten.js';
import * as E from './einfuehrung.js';
import * as DRK from './drk.js';
import * as DI from './dienste.js';
import * as AB from './abrechnung.js';
import * as K from './kontostand.js';
import * as C from './csv.js';
import * as P from './policen.js';
import * as AW from './auswertung.js';

export const APP_VERSION = 'finanz-v58';
const NEU_IN_VERSION = [
  '„Meine Regel“ jetzt auch vom Vermögen: Auswertung → Jahr und Monat → Meine Regel → „vom Vermögen“. Zeigt, wie dein Geld auf allen Konten auf die Töpfe verteilt ist, wie viel zum Ziel fehlt oder zu viel ist, und an welchen Monatsenden es passt.',
  'Konten mit Sockel und Töpfen (z. B. Notgroschen und Wohnung auf dem Anlagekonto) zählen getrennt. Zuordnung unter „Regel einstellen“.'
];

const z = { daten: null, ansicht: 'monat', monat: null, ebenen: [], toast: null, mehrOffen: false, tab: 'heute', aw: { zwei: false, offset: 0, tag: null, kat: null } };
const $app = () => document.getElementById('app');
const $ebene = () => document.getElementById('ebene');

// ---------- Hilfen ----------
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Geld-Farben (v23): alles, was rausgeht, rot mit „−“; was reinkommt, grün mit „+“. Im Satz rot ohne Vorzeichen.
const rausZ = (betrag, rund = false, vor = '') => `<span class="minus-zahl">${vor}− ${rund ? R.euroRund(betrag) : R.euro(betrag)}</span>`;
const rausSatz = (betrag, rund = false) => `<span class="minus-zahl">${rund ? R.euroRund(betrag) : R.euro(betrag)}</span>`;
const reinZ = (betrag, rund = false, vor = '') => `<span class="plus-zahl">${vor}+ ${rund ? R.euroRund(betrag) : R.euro(betrag)}</span>`;

// ---------- Offene Beträge (v25): Betrag unbekannt → Schätzung von–bis, „Mitrechnen“ oder „Nicht mitrechnen“ ----------
const offenMarke = (o) => `<small class="offen-marke ${o.zaehlt ? 'an' : ''}">${o.zaehlt ? 'zählt mit' : 'zählt nicht'}</small>`;
const offenZahl = (x, kosten = true) => `<span class="offen-zahl ${x.offen.zaehlt ? (kosten ? 'minus-zahl' : 'plus-zahl') : ''}">? ${esc(R.offenText(x.offen))}</span>`;
// Betrag eines Eintrags für Listen: normal, oder „? 60–90 €“ mit Marke
const betragHtml = (x, normal, kosten = true) => (x && x.offen ? offenZahl(x, kosten) + offenMarke(x.offen) : normal);
function offenEntwurf(x) {
  const o = x && x.offen; const sp = R.offenSpanne(o);
  return { unbekannt: !!o, vonText: sp.hat ? R.euro(sp.von, false) : '', bisText: sp.hat && sp.bis !== sp.von ? R.euro(sp.bis, false) : '', zaehlt: o ? !!o.zaehlt : true };
}
// Entwurf → { offen, betrag } oder { fehler }
function offenAus(e, kosten = true) {
  const lies = (t) => (String(t == null ? '' : t).trim() === '' ? null : zahl(t));
  const von = lies(e.vonText), bis = lies(e.bisText);
  if ((von !== null && (isNaN(von) || von < 0)) || (bis !== null && (isNaN(bis) || bis < 0))) return { fehler: 'Die Schätzung ist keine Zahl.' };
  const offen = { zaehlt: !!e.zaehlt };
  if (von !== null || bis !== null) { offen.von = Math.min(von ?? bis, bis ?? von); offen.bis = Math.max(von ?? bis, bis ?? von); }
  if (offen.zaehlt && offen.von == null) return { fehler: 'Zum Mitrechnen bitte ungefähr einen Wert eintragen – oder „Nicht mitrechnen“ wählen.' };
  return { offen, betrag: R.offenBetrag(offen, kosten) };
}
function offenHinweis(e, kosten = true) {
  const o = offenAus(Object.assign({}, e, { zaehlt: false }), kosten);
  const sp = o.offen ? R.offenSpanne(o.offen) : { hat: false };
  if (!e.zaehlt) return 'Zählt nicht zu „Bleibt übrig“. Der Eintrag bleibt in der Liste und steht unter „Offene Beträge“.' + (sp.hat ? ' „Mit den offenen Beträgen“ zeigt, was er ausmachen würde.' : '');
  if (!sp.hat) return 'Zum Mitrechnen fehlt noch ein ungefährer Wert.';
  return kosten ? `„Bleibt übrig“ rechnet vorsichtig mit dem oberen Wert: ${R.euro(sp.bis)}.` : `„Bleibt übrig“ rechnet vorsichtig mit dem unteren Wert: ${R.euro(sp.von)}.`;
}
function offenKasten(e, kosten = true) {
  return `<div class="offen-kasten">
    <div class="offen-kopf"><b>? Betrag unbekannt</b><button class="knopf klein leise akzent" data-a="of-an">Betrag eintragen</button></div>
    <div class="zwei"><div class="feld"><label for="of-von">Ungefähr von (€)</label><input id="of-von" class="eingabe" inputmode="decimal" data-feld="vonText" data-offen="${kosten ? 1 : 0}" value="${esc(e.vonText || '')}" placeholder="leer = keine Ahnung"></div>
      <div class="feld"><label for="of-bis">bis (€)</label><input id="of-bis" class="eingabe" inputmode="decimal" data-feld="bisText" data-offen="${kosten ? 1 : 0}" value="${esc(e.bisText || '')}" placeholder="optional"></div></div>
    <div class="wahl zwei-sp">${wahlKnopf('of-zaehlt', '1', 'Mitrechnen', !!e.zaehlt)}${wahlKnopf('of-zaehlt', '0', 'Nicht mitrechnen', !e.zaehlt)}</div>
    <p class="hinweistext" id="of-hinweis">${esc(offenHinweis(e, kosten))}</p>
  </div>`;
}
// Einnahme mit offenem Betrag: Spanne als betrag, „fest“ = zählt mit, „geplant“ = zählt nicht
function offeneEinnahmeWerte(offen) {
  const sp = R.offenSpanne(offen);
  return { betrag: !sp.hat ? 0 : sp.von === sp.bis ? sp.von : { von: sp.von, bis: sp.bis }, sicher: false, status: offen.zaehlt ? 'fest' : 'geplant', offen };
}
const OFFEN_LINK = '<button class="knopf klein leise offen-link" data-a="of-an">? Betrag unbekannt</button>';
const offenFeldAus = '<div class="eingabe offen-feld-aus" aria-hidden="true">?</div>';
const heute = () => R.datumText(new Date());
const heuteYm = () => R.periode(heute()); // v43: Monat der App (ggf. von Gehalt zu Gehalt)
const monatEnde = (s) => R.zeitraum(s).bis;
const monatsName = (s) => R.MONATE_LANG[R.ymTeile(s).monat - 1];
function zahl(text) {
  if (text == null) return NaN;
  const t = String(text).replace(/[€\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return t === '' ? NaN : Number(t);
}
const fixKats = () => z.daten.kategorien.filter((k) => k.art === 'fix');
const budgetKats = () => z.daten.kategorien.filter((k) => k.art === 'budget');
const gehalt = () => R.gehaltVon(z.daten);

const ICON = {
  stift: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7fd6c8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  pfeil: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8fb3d9" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h12M13 7l5 5-5 5"/></svg>',
  zurueck: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  links: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  rechts: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  plus: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7fd6c8" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  runter: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7fd6c8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  hoch: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7fd6c8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
  x: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b7c1be" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};
// matte Farben für Kategorien (kein Lila, keine Neonfarben)
const FARBEN = ['#7fd6c8', '#4f9a8e', '#c9d27a', '#5d7d99', '#8fb3d9', '#d9a77f', '#e0c07a', '#e39a8a', '#9fb7a0', '#b9a68f', '#a3b1ad', '#6f8f7a'];
const EMOJIS = ['🏠', '💡', '📱', '📺', '🛡️', '🚗', '⛽', '🛒', '🍕', '🎉', '🎁', '💪', '🐶', '🎓', '💊', '✈️', '👕', '🧾'];

// ---------- Start ----------
export async function start() {
  try {
    z.daten = await D.laden();
  } catch (e) { z.daten = null; }
  if (z.daten) R.monatsBeginn(z.daten);
  z.monat = heuteYm();
  bindeEreignisse();
  if (!z.daten) { z.daten = D.leereDaten(); z.ebenen.push({ art: 'start' }); }
  else {
    zeigeNeuigkeiten(); if (DI.schaetzWerteSetzen(z.daten, heuteYm())) D.speichern(z.daten);
    // v33: Erste Einrichtung zwischengespeichert → gleich dort weitermachen
    // v34: Kachel „Versicherungen“ einmal anbieten, wenn es Versicherungen gibt
    if (!z.daten.einstellungen.kachelV34) {
      z.daten.einstellungen.kachelV34 = true;
      const l = Array.isArray(z.daten.einstellungen.kacheln) ? z.daten.einstellungen.kacheln : STANDARD_KACHELN.map((k) => Object.assign({}, k));
      if (!l.some((k) => k.id === 'versicherungen') && z.daten.fixkosten.some(istVersicherung)) { l.push({ id: 'versicherungen', breit: true }); z.daten.einstellungen.kacheln = l; }
      D.speichern(z.daten);
    }
    const ent = z.daten.einstellungen.einrichtungEntwurf;
    if (ent && ent.erstStart) z.ebenen = [efAusEntwurf(ent)];
  }
  render();
  document.addEventListener('visibilitychange', () => { if (document.hidden && z.ebenen.length && oben().art === 'einfuehrung') efMerken(oben(), false); });
  await pruefeAuftrag();
  pruefeMonatsende();
  D.beiAuftrag(() => pruefeAuftrag());
  D.beiRueckkehr(async () => {
    const neu = await D.laden();
    if (neu) { z.daten = neu; if (z.monat < z.daten.einstellungen.startMonat) z.monat = heuteYm(); render(); await ladeVorschlaege(); if (z.erkennung) { const vorher = z.erkennung.erlaubt; z.erkennung = await D.erkennungStatus(); if (!vorher && z.erkennung.erlaubt) zeigeToast('Zugriff erlaubt – Zahlungen werden jetzt erkannt'); renderEbenen(); } pruefeMonatsende(); }
  });
  window.__finanz = z; // für Tests
}

// Widget-Betrag oder Kurzbefehl am App-Symbol: direkt „Ausgabe eintragen“ öffnen
async function pruefeAuftrag() {
  const a = await D.auftragHolen();
  await ladeVorschlaege();
  if (a && a.art === 'vorschlaege' && z.daten && z.vorschlaege.length) {
    z.ebenen = z.ebenen.filter((e) => e.art === 'start' || e.art === 'einfuehrung');
    if (z.ebenen.length) return;
    z.ansicht = 'monat'; z.monat = heuteYm(); z.monatsendeGefragt = true; render();
    AKTION.vorschlaege();
    return;
  }
  if (!a || a.art !== 'ausgabe' || !z.daten) return;
  z.ebenen = z.ebenen.filter((e) => e.art === 'start' || e.art === 'einfuehrung');
  if (z.ebenen.length) return;
  z.ansicht = 'monat'; z.monat = heuteYm(); z.bearbeiten = false;
  z.monatsendeGefragt = true; // jetzt nicht dazwischenfragen
  render();
  AKTION.eintragen({ dataset: { wert: 'ausgabe', kat: a.kategorie || '' } });
  setTimeout(() => { const f = document.getElementById('et-betrag'); if (f) { f.focus(); D.tastaturZeigen(); } }, 250);
}
// BETA: erkannte Zahlungen laden (Liste liegt im Android-Teil)
async function ladeVorschlaege() {
  const alt = (z.vorschlaege || []).length;
  let liste = await D.vorschlaegeHolen();
  // v51: schon gebuchte Zahlungen (gleiche Zeit, gleicher Betrag) still aussortieren – sonst wurden sie doppelt gebucht
  if (z.daten && liste.length) {
    const doppelt = liste.filter((v) => R.schonGebucht(z.daten, v)).map((v) => v.id);
    if (doppelt.length) { await D.vorschlaegeEntfernen(doppelt); liste = liste.filter((v) => !doppelt.includes(v.id)); }
  }
  z.vorschlaege = liste;
  if (z.vorschlaege.length !== alt) render();
}
// Neuer Monat: einmal pro App-Start nach dem Rest des Vormonats fragen (nur wenn nichts anderes offen ist)
function pruefeMonatsende() {
  if (z.monatsendeGefragt || z.ebenen.length || !z.daten) return;
  const vm = R.ymPlus(heuteYm(), -1);
  if (vm < z.daten.einstellungen.startMonat || R.monatAbgeschlossen(z.daten, vm)) return;
  if (R.uebrigIm(z.daten, vm).uebrig < 5) return;
  z.monatsendeGefragt = true;
  // v48 (Wunsch Jan): Ist der Kontostand vom Girokonto schon von nach dem Monatsende (z. B. aus dem CSV-Kontoauszug),
  // steckt der Rest darin: Monat selbst abschließen statt fragen. Alles andere stünde als Umsatz im Auszug.
  if (restImKontostand(vm)) {
    const ek = z.daten.eingangskonto;
    aendern((d) => { d.einstellungen.abgeschlossen = (d.einstellungen.abgeschlossen || []).concat([vm]); d.einstellungen.autoAbgeschlossen = (d.einstellungen.autoAbgeschlossen || []).concat([vm]); },
      { text: `${monatsName(vm)} abgeschlossen: Rest liegt laut Kontostand vom ${Number(ek.standDatum.slice(8))}.${Number(ek.standDatum.slice(5, 7))}. auf dem Girokonto`, haptik: false,
        rueckgaengig: (d) => { d.einstellungen.abgeschlossen = (d.einstellungen.abgeschlossen || []).filter((x) => x !== vm); d.einstellungen.autoAbgeschlossen = (d.einstellungen.autoAbgeschlossen || []).filter((x) => x !== vm); } });
    return;
  }
  AKTION.monatsende({ dataset: { wert: vm } });
}
function restImKontostand(s) {
  const ek = z.daten.eingangskonto;
  return !!(ek && ek.standDatum && ek.standDatum > monatEnde(s));
}
const letzterTag = (s) => (s === heuteYm() ? heute() : monatEnde(s));

function zeigeNeuigkeiten() {
  const gesehen = z.daten.einstellungen.gesehenVersion;
  if (gesehen && gesehen !== APP_VERSION) z.ebenen.push({ art: 'neu' });
  if (gesehen !== APP_VERSION) { z.daten.einstellungen.gesehenVersion = APP_VERSION; D.speichern(z.daten); }
}

// Jede Änderung wird sofort gespeichert und bestätigt (Wunsch Jan: immer sehen, dass es geklappt hat).
// toast: { text, rueckgaengig } · ohne Angabe „Gespeichert“ · false = keine Meldung (reine Ansicht)
async function aendern(fn, toast) {
  try {
    fn(z.daten);
    DI.schaetzWerteSetzen(z.daten, heuteYm());
    await D.speichern(z.daten);
  } catch (e) {
    zeigeToast('Nicht gespeichert: ' + (e && e.message ? e.message : 'unbekannter Fehler') + '. Bitte nochmal versuchen.', null, 'fehler');
    haptik('fehler'); render(); return false;
  }
  // Vibration nur bei wichtigen Speicherungen (Text angegeben); toast.haptik: false = still, 'tick' = leicht
  if (toast !== false) { zeigeToast(toast ? toast.text : 'Gespeichert', toast && toast.rueckgaengig); if (toast && toast.haptik !== false) haptik(toast.haptik || 'bestaetigt'); }
  render();
  return true;
}

// ---------- Darstellung ----------
function render() {
  const a = $app();
  if (!a) return;
  if (z.daten) R.monatsBeginn(z.daten); // v43: Monat von Gehalt zu Gehalt
  const tab = z.tab || 'heute';
  let inhalt;
  if (tab === 'geld') inhalt = tabKopf('Ein- und Ausgaben') + geldTab();
  else if (tab === 'auswertung') inhalt = tabKopf('Auswertung') + auswertungTab();
  else if (tab === 'versicherung') inhalt = tabKopf('Versicherungen') + versicherungTab();
  else if (tab === 'konten') inhalt = tabKopf('Konten') + kontenTab();
  else inhalt = kopf() + (z.ansicht === 'monat' ? (gfAn() && !z.bearbeiten ? startSeite() : monatAnsicht()) : z.ansicht === 'jahr' ? jahrAnsicht() : verlaufAnsicht());
  // v54: Leiste unten statt ＋ rechts (Wunsch Jan: „unten ein paar Icons … alles auf der Startseite ist zu viel“)
  a.dataset.bereich = BEREICH_FARBE[tab] ? tab : 'heute'; // v55: Farbe des Bereichs
  a.innerHTML = inhalt + (z.bearbeiten ? '' : navLeiste());
  renderEbenen();
}

function kopf() {
  const titel = z.ansicht === 'monat' ? monatsName(z.monat) : z.ansicht === 'jahr' ? '12 Monate' : 'Verlauf';
  const k = (id, t) => `<button data-a="ansicht" data-wert="${id}" aria-pressed="${z.ansicht === id}">${t}</button>`;
  return `<header class="kopf"><nav class="umschalter breit" aria-label="Ansicht">${k('monat', 'Monat')}${k('jahr', 'Jahr')}${k('verlauf', 'Verlauf')}</nav><button class="knopf rund leise" data-a="bereich" data-wert="einstellungen" aria-label="Einstellungen und Sicherung">${KACHEL_ICON.zahnrad}</button></header>${z.ansicht === 'monat' ? '' : `<h1 class="seitentitel">${esc(titel)}</h1>`}`;
}

function monatTeile(s = z.monat) {
  const vorbei = s < heuteYm();
  const r = R.monatsRechnung(z.daten, s, { vorbei });
  const g = gehalt();
  const gehaltWert = r.gehaltWert;
  const istHeute = s === heuteYm();
  const nav = `<div class="monatswahl">
    <button class="knopf rund" data-a="monat" data-wert="-1" aria-label="Vorheriger Monat">${ICON.links}</button>
    <h1 class="monatstitel">${esc(monatsName(s))} <span>${R.ymTeile(s).jahr}</span></h1>
    <button class="knopf rund" data-a="monat" data-wert="1" aria-label="Nächster Monat">${ICON.rechts}</button>
  </div>${istHeute ? '' : `<div class="heute-zeile"><button class="knopf klein akzent" data-a="heute">zurück zu ${esc(monatsName(heuteYm()))}</button></div>`}`;

  const pruefung = R.wunschPruefung(z.daten, heuteYm());
  const geplant = s >= heuteYm() ? R.geplantAusFrei(z.daten, s, pruefung) : 0;
  // Balken: jede Kategorie ein Stück, dann Rücklage, Sparkonto, Rest = Frei
  const basis = Math.max(r.einkommen, r.ausgaben + r.zuruecklegen + r.sparen + r.extern + r.konsum, 1);
  const pct = (x) => (Math.max(0, x) / basis * 100).toFixed(2);
  const stuecke = r.gruppen.filter((gr) => gr.summe > 0).map((gr) => `<span style="width:${pct(gr.summe)}%;background:${gr.farbe}" title="${esc(gr.name)}"></span>`).join('')
    + (r.zuruecklegen > 0 ? `<span class="streifen" style="width:${pct(r.zuruecklegen)}%"></span>` : '')
    + (r.sparen > 0 ? `<span style="width:${pct(r.sparen)}%;background:var(--spar)"></span>` : '')
    + (r.extern > 0 ? `<span style="width:${pct(r.extern)}%;background:var(--extern)"></span>` : '')
    + (r.konsum > 0 ? `<span style="width:${pct(r.konsum)}%;background:var(--konsum)" title="Konsumkonto"></span>` : '')
    + (r.frei > 0 ? '<span class="rest"></span>' : '');
  const ungefaehr = r.geschaetzt ? '≈ ' : '';
  const freiText = (r.frei < 0 ? '− ' : ungefaehr) + R.euroRund(Math.abs(r.frei));
  const aria = `Gehalt ${R.euroRund(r.einkommen)}: ${R.euroRund(r.ausgaben)} Ausgaben, ${r.mitRuecklage ? R.euroRund(r.zuruecklegen) + ' aufs Rücklagenkonto, ' : ''}${R.euroRund(r.sparen)} aufs Sparen, ${r.extern > 0 ? R.euroRund(r.extern) + ' an andere Konten, ' : ''}${r.konsum > 0 ? R.euroRund(r.konsum) + ' aufs Konsumkonto, ' : ''}${freiText} frei`;
  const brocken = !r.mitRuecklage ? R.naechsterBrockenMonat(z.daten, s) : null;
  const zusatz = [];
  // Monatsende: Was ist mit dem Rest passiert? (vergangene Monate, und in den letzten 3 Tagen des aktuellen Monats)
  const endeNah = s === heuteYm() && R.periode(nachTagen(heute(), 3)) !== s;
  // v26: Monate vor dem Start mit der App sind nicht erfasst – das sagen, statt „übrig“ vorzurechnen
  if (s < z.daten.einstellungen.startMonat) zusatz.push(`<div class="frei-hinweis">Vor deinem Start mit der App (${esc(monatsName(z.daten.einstellungen.startMonat))}). Für diesen Monat ist nichts erfasst, die Zahl ist nur hochgerechnet.</div>`);
  if (s >= z.daten.einstellungen.startMonat && (vorbei || endeNah)) {
    if (R.monatAbgeschlossen(z.daten, s)) zusatz.push('<div class="frei-hinweis">✓ Monat abgeschlossen</div>');
    else {
      const u = R.uebrigIm(z.daten, s).uebrig;
      if (u >= 5) zusatz.push(`<button class="knopf akzent" data-a="monatsende" data-wert="${s}">${vorbei ? `Was ist mit den ≈ ${R.euroRund(u)} passiert?` : `Monat abschließen: ≈ ${R.euroRund(u)} übrig`}</button>`);
    }
  }
  const geplantRein = s >= heuteYm() ? r.geplantRein : 0;
  let mitGeplantem = '';
  if (geplant > 0 || geplantRein > 0) {
    const mit = r.frei - geplant + geplantRein;
    const teile = [geplant > 0 ? `<span class="minus-zahl">− ${R.euroRund(geplant)}</span> geplante Ausgaben` : '', geplantRein > 0 ? `<span class="plus-zahl">+ ${R.euroRund(geplantRein)}</span> geplante Einnahmen` : ''].filter(Boolean).join(' · ');
    const wenn = geplant > 0 && geplantRein > 0 ? 'Wenn die geplanten Einnahmen und Ausgaben kommen' : geplantRein > 0 ? 'Wenn die geplanten Einnahmen kommen' : 'Nach den geplanten Ausgaben';
    mitGeplantem = `<div class="mit-geplantem" title="${esc(teile.replace(/<[^>]+>/g, ''))}">${wenn}: <b class="${mit < 0 ? 'minus-zahl' : ''}">${mit < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(mit))}</b></div>`;
  }
  // Offene Beträge (v25): Spanne für „Frei“, wenn alle offenen Beträge einträfen
  const mo = R.mitOffenem(z.daten, s, { vorbei });
  let mitOffenem = '';
  if (mo) {
    const spanne = (a, b) => (Math.round(a) === Math.round(b) ? `${a < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(a))}` : `≈ ${a < 0 ? '− ' : ''}${Math.abs(Math.round(a)).toLocaleString('de-DE')} bis ${b < 0 ? '− ' : ''}${R.euroRund(Math.abs(b))}`);
    const zahlText = `${mo.anzahl === 1 ? '1 Betrag offen' : mo.anzahl + ' Beträge offen'}${mo.ohne ? ` · ${mo.ohne} ohne Schätzung` : ''}`;
    mitOffenem = `<button class="mit-offenem" data-a="offene" aria-label="Offene Beträge ansehen">${mo.betrifft ? `<span class="mo-zeile">Mit den offenen Beträgen: <b class="${mo.min < 0 ? 'minus-zahl' : ''}">${spanne(mo.min, mo.max)}</b></span>` : ''}<small>? ${zahlText}${mo.betrifft ? '' : ` · ändern „Bleibt übrig“ im ${esc(monatsName(s))} nicht`} · ansehen ›</small></button>`;
  }
  // v27: engster Monat der nächsten 12 (ohne Rücklagenkonto) – abschaltbar unter „Hinweise und Warnungen“
  const eng = hinweisAn('eng') && !r.mitRuecklage && istHeute ? R.engsterMonat(z.daten, s) : null;
  if (eng) {
    const en = R.MONATE_LANG[R.ymTeile(eng.monat).monat - 1] + (R.ymTeile(eng.monat).jahr !== R.ymTeile(s).jahr ? ' ' + R.ymTeile(eng.monat).jahr : '');
    // v40: in ganzen Sätzen, mit Grund und was zu tun ist
    const dann = eng.frei < 0 ? `Dann fehlen dir ≈ ${R.euroRund(-eng.frei)}.` : `Dann bleiben nur ≈ ${R.euroRund(eng.frei)} übrig, ≈ ${R.euroRund(eng.weniger)} weniger als sonst.`;
    const rat = eng.frei < 0 && eng.inMonaten > 0 ? ` Leg dafür ab jetzt jeden Monat ≈ ${R.euroRund(Math.ceil(-eng.frei / eng.inMonaten / 5) * 5)} zur Seite – oder richte ein Rücklagenkonto ein.` : '';
    zusatz.push(`<div class="frei-hinweis ${eng.frei < 0 ? 'warn' : ''}" data-hinweis="eng">${eng.frei < 0 ? '⚠ ' : ''}Im ${esc(en)} wird ${esc(postenText(eng.posten))} abgebucht (${R.euroRund(eng.summe)}). ${dann}${rat}</div>`);
  }
  if (brocken && hinweisAn('eng') && (!eng || (eng.monat !== brocken.monat && brocken.monat === R.ymPlus(s, 1)))) zusatz.push(`<div class="frei-hinweis">Im ${esc(R.MONATE_LANG[R.ymTeile(brocken.monat).monat - 1])} wird zusätzlich ${esc(postenText(brocken.posten))} abgebucht (${R.euroRund(brocken.summe)}). Übrig bleiben dann ${brocken.frei < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(brocken.frei))}.</div>`);
  const gehaltAm = g ? R.gehaltDatum(g, s) : '';
  const gehaltTag = g ? Number(gehaltAm.slice(8)) + '.' + Number(gehaltAm.slice(5, 7)) + '.' : '';

  // Frei-Karte: große Zahl, darunter rein (grün) und raus (rot); die Zahl „Frei“ steht nur einmal
  const zeile = (punkt, text, betrag, art) => `<div class="auf-zeile"><span class="l">${punkt}${text}</span><span class="r ${art}">${betrag}</span></div>`;
  const ohnePunkt = '<i class="punkt-platz"></i>';
  const gehaltZeile = `<button class="auf-zeile auf-knopf" data-a="gehalt" aria-label="Gehalt im ${esc(monatsName(s))} ändern"><span class="l">${ohnePunkt}${g ? esc(g.name) : 'Gehalt'}<small>${g ? (gehaltAm > heute() ? 'kommt am ' : 'am ') + gehaltTag : ''}${gehaltWert && gehaltWert.geschaetzt ? (gehaltWert.ausDiensten ? ' · aus Diensten geschätzt' : ' · geschätzt') : ''} ${ICON.stift}</small></span><span class="r plus-zahl">+ ${R.euroRund(gehaltWert ? gehaltWert.betrag : 0)}</span></button>`;
  // v42: weitere Einnahmen einzeln mit Datum („kam am 13. Nov“), statt nur als Summe – bis 3 Stück
  const weitereListe = r.einnahmen.filter((e) => (!g || e.einnahme !== g) && e.betrag > 0);
  const einnahmeWann = (e) => {
    const ist = (e.einnahme.istWerte || []).find((w) => (e.einnahme.wieOft === 'monatlich' ? R.gehaltMonat(w.datum) : R.periode(w.datum)) === s);
    if (ist) return (ist.datum <= heute() ? 'kam am ' : 'kommt am ') + kurzDatum(ist.datum);
    return e.einnahme.wieOft === 'monatlich' ? 'jeden Monat' : (vorbei ? '' : 'noch nicht da');
  };
  const weitereZeilen = !weitereListe.length ? '' : weitereListe.length <= 3
    ? weitereListe.map((e) => `<button class="auf-zeile auf-knopf" data-a="einnahme" data-id="${esc(e.einnahme.id)}" aria-label="${esc(e.einnahme.name)} öffnen"><span class="l">${ohnePunkt}${esc(e.einnahme.name)}<small>${esc(einnahmeWann(e))}</small></span><span class="r plus-zahl">+ ${R.euroRund(e.betrag)}</span></button>`).join('')
    : zeile(ohnePunkt, 'Weitere Einnahmen', '+ ' + R.euroRund(r.weitere), 'plus-zahl');
  const freiKarte = `<section class="karte ring frei-karte">
    <div class="label">${vorbei ? 'Übrig im' : 'Bleibt im'} ${esc(monatsName(s))}${vorbei ? '' : ' übrig'}</div>
    <div class="grosszahl frei-zahl ${r.frei < 0 ? 'minus' : ''}" aria-label="${esc(aria)}">${freiText}</div>
    <div class="frei-erklaer">${R.beginnTag() ? `${esc(zeitraumText(s))}: ` : ''}Einnahmen minus alles, was vom ${esc(K.kontoName(z.daten))} weggeht</div>
    ${mitGeplantem}
    ${mitOffenem}
    <div class="aufstellung">
      ${gehaltZeile}
      ${weitereZeilen}
      <div class="auf-trenner"></div>
      ${zeile('<i class="punkt ausgaben"></i>', 'Fixkosten und Ausgaben', '− ' + R.euroRund(r.ausgaben), 'minus-zahl')}
      ${kontoZeilen(r)}
    </div>
    ${zusatz.join('')}
    ${g && !g.betrag && !gehaltWert.betrag ? '<button class="knopf haupt" data-a="gehalt">Gehalt eintragen</button>' : ''}
  </section>`;

  const stichtag = s === heuteYm() ? heute() : monatEnde(s);
  const rk = R.ruecklage(z.daten);
  const hatJaehrliche = z.daten.fixkosten.some((f) => f.wieOft !== 'monatlich');
  let ruecklageKarte = '';
  if (rk) {
    const luecke = hinweisAn('ruecklage') ? R.ruecklageLuecke(z.daten, heute()) : null;
    ruecklageKarte = `<button class="karte spar ruecklage" data-a="ruecklage">
      <span class="symbol">${ICON.pfeil}</span>
      <span class="mitte"><span style="font-size:var(--t-text);font-weight:600">Aufs Rücklagenkonto · ${rausZ(rk.betrag)}</span><span class="klein">am ${rk.tag || 1}. · bezahlt alle jährlichen und vierteljährlichen Kosten</span>
        ${luecke ? `<span class="warn-text">Am ${esc(Number(luecke.datum.slice(8)) + '. ' + R.MONATE_LANG[R.ymTeile(R.ymAus(luecke.datum)).monat - 1])} fehlen auf dem Rücklagenkonto ≈ ${R.euroRund(luecke.fehlt)} für ${esc(luecke.fixkosten.name)}</span>` : ''}</span>
      <span class="stand"><span class="klein" style="font-size:var(--t-mini)">Stand</span><span style="font-size:var(--t-titel-karte);font-weight:500">${R.euroRund(R.ruecklageStand(z.daten, stichtag))}</span></span>
    </button>`;
  } else if (hatJaehrliche && !z.daten.einstellungen.ruecklageHinweisAus && hinweisAn('ruecklage')) {
    ruecklageKarte = `<section class="karte hinweis-karte"><div class="hinweis-kopf"><b>Jährliche Kosten glätten?</b><button class="knopf klein leise rund" style="width:36px" data-a="ruecklage-hinweis-weg" aria-label="Hinweis schließen">${ICON.x}</button></div>
      <p class="hinweistext">Mit einem eigenen Rücklagenkonto (z. B. Unterkonto oder Tagesgeld) und einem Dauerauftrag von ≈ ${R.euroRund(R.empfohleneRuecklage(z.daten, s))} im Monat ist jeden Monat gleich viel frei. Versicherungen und Co. zahlt dann die Rücklage.</p>
      <button class="knopf akzent" data-a="ruecklage">Rücklagenkonto einrichten</button></section>`;
  }
  const kk = R.konsumKonto(z.daten);
  const konsumKarte = kk ? `<button class="karte spar konsum" data-a="bereich" data-wert="konsum">
      <span class="symbol">${ICON.pfeil}</span>
      <span class="mitte"><span style="font-size:var(--t-text);font-weight:600">${Number(kk.betrag) > 0 ? `Aufs ${esc(kk.name)} · ${rausZ(kk.betrag)}` : esc(kk.name)}</span><span class="klein">${Number(kk.betrag) > 0 ? `am ${kk.tag || 1}. · ` : ''}${esc(konsumNamen() || 'noch keine Kategorie')}</span></span>
      <span class="stand"><span class="klein" style="font-size:var(--t-mini)">Stand</span><span style="font-size:var(--t-titel-karte);font-weight:500">${R.euroRund(R.konsumStand(z.daten, stichtag))}</span></span>
    </button>` : '';
  const normale = R.sparratenNormal(z.daten).concat(R.sparratenExtern(z.daten));
  const sparKarten = normale.length ? normale.map((sp) => {
    const extern = R.kontoArt(sp) === 'extern';
    const extra = R.uebertraegeIm(z.daten, s, sp.id).reduce((a, u) => a + (Number(u.betrag) || 0), 0);
    const rate = Number(sp.betrag) || 0;
    const titel = sp.offen ? `Aufs ${esc(sp.name)} · ${offenZahl(sp)} ${offenMarke(sp.offen)}` : rate > 0 ? `Aufs ${esc(sp.name)} · ${rausZ(rate)}` : esc(sp.name);
    const unter = (rate > 0 || sp.offen ? `am ${sp.tag || 1}. · ` : 'kein fester Übertrag · ') + (extern ? 'das Geld wird dort ausgegeben' : 'keine Ausgabe, das Geld bleibt deins') + (extra > 0 ? ` · im ${monatsName(s)} + ${R.euroRund(extra)} extra` : '');
    const zi = extern ? null : R.sparziel(sp, stichtag, z.daten);
    const zielHtml = zi ? `<span class="ziel-zeile"><span class="mini ziel-mini"><span style="width:${(zi.anteil * 100).toFixed(1)}%"></span></span><span class="klein ${zi.zielBis && !zi.erreicht && !zi.reicht && hinweisAn('sparziel') ? 'warn-text' : ''}">${zi.erreicht ? '✓ Ziel erreicht' : `Ziel ${R.euroRund(zi.ziel)} · ${Math.floor(zi.anteil * 100)} %${zi.zielBis && !zi.reicht && hinweisAn('sparziel') ? ` · Rate reicht nicht bis ${R.MONATE_KURZ[R.ymTeile(zi.zielBis).monat - 1]} ${R.ymTeile(zi.zielBis).jahr}` : zi.zielBis ? ` · bis ${R.MONATE_KURZ[R.ymTeile(zi.zielBis).monat - 1]} ${R.ymTeile(zi.zielBis).jahr}` : ''}`}</span></span>` : '';
    return `<button class="karte spar ${extern ? 'extern' : ''}" data-a="sparkonto" data-id="${esc(sp.id)}">
      <span class="symbol">${ICON.pfeil}</span>
      <span class="mitte"><span style="font-size:var(--t-text);font-weight:600">${titel}</span><span class="klein">${unter}</span>${zielHtml}</span>
      ${extern ? '' : `<span class="stand"><span class="klein" style="font-size:var(--t-mini)">Stand</span><span style="font-size:var(--t-titel-karte);font-weight:500">${R.euroRund(R.sparStand(sp, stichtag, z.daten))}</span></span>`}
    </button>`;
  }).join('') : `<button class="karte spar" data-a="sparkonto"><span class="symbol">${ICON.pfeil}</span><span class="mitte"><span style="font-size:var(--t-text);font-weight:600">Sparkonto anlegen</span><span class="klein">Sparen ist keine Ausgabe, das Geld bleibt deins</span></span></button>`;

  const liste = ausgabenHtml(r, s);
  const geplantKarte = s >= heuteYm() ? geplantHtml(s, pruefung) : '';
  const einnahmenKarte = einnahmenHtml(s);

  // v48 (Wunsch Jan): Einstellungen in Gruppen statt einer langen Seite
  const ezeile = (aktion, name, unter = '', wert = '') => `<button class="posten" data-a="${aktion}"${wert ? ` data-wert="${wert}"` : ''}><span class="t"><span class="n">${name}</span>${unter ? `<small>${unter}</small>` : ''}</span>${PFEIL}</button>`;
  const gruppe = (titel, inhalt) => `<section class="karte e-gruppe"><div class="label">${titel}</div>${inhalt}</section>`;
  const anzOffen = R.offeneListe(z.daten).length, hAus = (z.daten.einstellungen.hinweiseAus || []).length;
  const sicherung = gruppe('Einlesen',
      ezeile('csv', 'Kontoauszug (CSV)', 'Buchungen aus der Bank übernehmen')
      + ezeile('kontostand', 'Kontostand', 'Stand vom Girokonto eintragen')
      + ezeile('ds-abr', 'Abrechnung (PDF)', 'Gehalt prüfen und eintragen')
      + ezeile('ds-pdf', 'Monatsübersicht (PDF)', 'Stunden und Zuschläge'))
    + gruppe('Rechnen und Planen',
      ezeile('gehaltsrechner', 'DRK-Gehaltsrechner', 'Netto schätzen')
      + ezeile('dienste', 'Dienste und Gehalt', DI.schaetzenAn(z.daten) ? 'Gehalt aus Diensten schätzen · an' : 'Gehalt aus dem Dienstplan schätzen')
      + ezeile('zinseszins', 'Zinseszins-Rechner')
      + ezeile('auswertung', 'Auswertung der Ausgaben'))
    + gruppe('Verträge und Schulden',
      ezeile('bereich', 'Fixkosten', 'wann und wie viel abgebucht wird', 'fixkosten')
      + ezeile('bereich', 'Versicherungen', 'mit Leistungen und Kündigungsfrist', 'versicherungen')
      + ezeile('bereich', 'Abos', '', 'abos')
      + ezeile('bereich', 'Schulden', '', 'schulden')
      + ezeile('offene', 'Offene Beträge', anzOffen ? anzOffen + ' offen' : ''))
    + gruppe('Sicherung',
      `<p class="hinweistext">Alle Daten liegen nur auf diesem Handy. Exportiere ab und zu eine Sicherung, z. B. vor dem Löschen der App.${z.daten.einstellungen.letzteSicherung ? ' Zuletzt: ' + esc(z.daten.einstellungen.letzteSicherung) + '.' : ''}</p>
      <div class="zwei"><button class="knopf" data-a="export">Exportieren</button><button class="knopf" data-a="import">Importieren</button></div>`
      + ezeile('hinweise', 'Hinweise und Warnungen', hAus ? hAus + ' aus' : 'alle an')
      + ezeile('einfuehrung-erneut', 'Einführung erneut durchgehen')
      + (z.daten.beispiel ? '<button class="knopf leise" data-a="beispiel-weg">Beispieldaten entfernen</button>' : ''))
    + gruppe('Anzeige und Eintragen', `
    ${gehaltsmonatSchalter()}
    <button class="schalter" role="switch" aria-checked="${!z.daten.einstellungen.budgetLeisteAus}" data-a="budgetleiste"><span class="t">Budgets auf der Startseite zeigen<br><span class="klein">Antippen einer Zeile zeigt die Buchungen, dort auch eintragen</span></span><span class="spur"></span></button>
    <button class="schalter" role="switch" aria-checked="${!!z.daten.einstellungen.widgetPfeile}" data-a="widgetpfeile"><span class="t">Kategorie im Widget wechseln<br><span class="klein">‹ › neben dem Namen im Budget-Widget</span></span><span class="spur"></span></button>
    <button class="schalter" role="switch" aria-checked="${!z.daten.einstellungen.teilenAus}" data-a="teilenaus"><span class="t">„Geteilt mit jemandem“ beim Eintragen zeigen<br><span class="klein">Aus = nur „Auf zwei Kategorien aufteilen“ und Tags</span></span><span class="spur"></span></button>
    <button class="schalter" role="switch" aria-checked="${!z.daten.einstellungen.auSchnellAus}" data-a="auschnellaus"><span class="t">Aufteil-Vorschlag beim Eintragen<br><span class="klein">z. B. „✂ Tabak dabei?“, wenn du eine Kategorie schon einmal aufgeteilt hast</span></span><span class="spur"></span></button>
    <button class="schalter" role="switch" aria-checked="${z.daten.einstellungen.startAnsicht === 'kacheln'}" data-a="startansicht" data-wert="${z.daten.einstellungen.startAnsicht === 'kacheln' ? 'neu' : 'kacheln'}"><span class="t">Alte Startseite mit Kacheln<br><span class="klein">aus = neue Startseite (Konsum, Spielraum, Abbuchungen)</span></span><span class="spur"></span></button>
    <div class="klein" style="font-size:var(--t-mini);padding:8px 0">${APP_VERSION}</div>`);

  return { s, r, pruefung, rk, hatJaehrliche, nav, freiKarte, konten: ruecklageKarte + konsumKarte + sparKarten, liste, geplantKarte, einnahmenKarte, sicherung };
}

// ---------- Übersicht: Frei-Karte und vier Kacheln, ohne Scrollen ----------
const KACHEL_ICON = {
  ausgaben: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.4 11h11.2L21 7H6.2"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>',
  konten: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6M5 10v8M19 10v8M9.5 10v8M14.5 10v8M3 20h18"/></svg>',
  einnahmen: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  geplant: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4M9 15h6"/></svg>',
  konsum: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l-1 12H7z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>',
  versicherungen: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  schulden: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eef2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/></svg>',
  zahnrad: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#b7c1be" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
};

// Kacheln der Übersicht: frei anordnen (lang drücken und ziehen), hinzufügen, entfernen, breit/aufklappbar
const STANDARD_KACHELN = [{ id: 'ausgaben' }, { id: 'konten' }, { id: 'einnahmen' }, { id: 'geplant' }, { id: 'abos', breit: true }];
function kachelListe() {
  const l = z.daten.einstellungen.kacheln;
  return (Array.isArray(l) ? l : STANDARD_KACHELN).filter((k) => kachelArt(k.id));
}
function kachelArt(id) {
  if (id === 'konsum' && !R.konsumKonto(z.daten)) return null;
  if (id.startsWith('budget:')) { const k = R.kategorie(z.daten, id.slice(7)); return k ? { titel: (k.emoji ? k.emoji + ' ' : '') + k.name, beschreibung: 'Budget mit Balken' } : null; }
  return KACHEL_KATALOG[id] || null;
}
const AUFKLAPPBAR = new Set(['ausgaben', 'geplant', 'abos', 'naechste', 'versicherungen', 'schulden']);
const KACHEL_KATALOG = {
  konsum: { titel: 'Konsum', beschreibung: 'Was noch auf dem Konsumkonto ist, pro Tag bis zum nächsten Übertrag', breit: true },
  ausgaben: { titel: 'Ausgaben', beschreibung: 'Summe des Monats, aufklappbar: zuletzt gebucht' },
  konten: { titel: 'Konten', beschreibung: 'Rücklagenkonto und Sparkonto' },
  einnahmen: { titel: 'Einnahmen', beschreibung: 'Gehalt und weitere Einnahmen' },
  geplant: { titel: 'Geplante Ausgaben', beschreibung: 'Potenzielle Ausgaben mit Warnung, aufklappbar' },
  abos: { titel: 'Abos', beschreibung: 'Alle Abos, pro Monat und Jahr, aufklappbar', breit: true },
  versicherungen: { titel: 'Versicherungen', beschreibung: 'Alle Versicherungen, pro Monat und Jahr, aufklappbar', breit: true },
  schulden: { titel: 'Schulden', beschreibung: 'Was du wem schuldest – getrennt von „Bleibt übrig“', breit: true },
  naechste: { titel: 'Nächste Abbuchungen', beschreibung: 'Die nächsten Fixkosten, aufklappbar', breit: true }
};

// Erfolgsmoment (v21): Nach dem Buchen leuchtet der betroffene Betrag kurz auf
function leuchtet(katId) { const l = z.leuchten; return !!(l && Date.now() < l.bis && (!katId || l.kat === katId)); }
// v43: Schalter „Monat von Gehalt zu Gehalt“ – braucht einen festen Gehaltstag
function gehaltsmonatSchalter() {
  const g = gehalt();
  const tag = g && /^\d+$/.test(String(g.ankunftTag || '')) && g.kommtAn === 'Tag' ? Number(g.ankunftTag) : 0;
  const an = !!z.daten.einstellungen.gehaltsmonat;
  const text = tag > 1 ? `Der Monat beginnt am ${tag}., wenn das Gehalt kommt. Das Gehalt vom ${tag}. November zählt dann zum Dezember – auch Budgets und Widgets.`
    : 'Geht, sobald beim Gehalt ein fester Tag eingetragen ist (Gehalt antippen → „an einem Tag“).';
  return `<button class="schalter" role="switch" aria-checked="${an}" data-a="gehaltsmonat" ${tag > 1 || an ? '' : 'disabled'}><span class="t">Monat von Gehalt zu Gehalt<br><span class="klein">${esc(text)}</span></span><span class="spur"></span></button>`;
}
// v48: Farbe je Budget, damit ein Übergang („weiter aus Puffer“) in der Farbe des anderen Budgets weiterläuft
// v55: acht klar unterscheidbare Farben (auch bei Farbschwäche geprüft), vorher sahen sich mehrere ähnlich
const BUDGET_FARBEN = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767', '#d6dc6a', '#a0aba8'];
function budgetFarbe(k) {
  if (k.farbe) return k.farbe;
  if (R.istPufferKat(z.daten, k)) return '#c3a6e0';
  const i = budgetKats().findIndex((x) => x.id === k.id);
  return BUDGET_FARBEN[(i < 0 ? 0 : i) % BUDGET_FARBEN.length];
}
const PUFFER_WARNUNG = 10;
function budgetZeile(k, x, s, opt = {}) {
  const { aus, b } = x;
  const breite = (v) => (b ? Math.min(100, v / b * 100) : 0);
  const geliehen = x.geliehen.reduce((a, g) => a + g.betrag, 0);
  let balken, rest, warn = false;
  const verteilt = x.verteilt || 0;
  if (geliehen > 0 || x.drueber > 0 || verteilt > 0) {
    // voll: eigenes Budget, dann der Teil aus dem anderen Budget in dessen Farbe, dann (v52) aus den anderen verteilt (lila), dann rot
    const ges = Math.max(aus, 0.01);
    balken = `<span style="width:${(x.eigen / ges * 100).toFixed(1)}%;background:${budgetFarbe(k)}"></span>${x.geliehen.map((g) => `<span style="width:${(g.betrag / ges * 100).toFixed(1)}%;background:${budgetFarbe(g.kategorie)}"></span>`).join('')}${verteilt > 0 ? `<span style="width:${(verteilt / ges * 100).toFixed(1)}%;background:var(--konsum)"></span>` : ''}${x.drueber > 0 ? `<span style="width:${(x.drueber / ges * 100).toFixed(1)}%;background:var(--fehler)"></span>` : ''}`;
    const g = x.geliehen[x.geliehen.length - 1];
    rest = x.drueber > 0 || verteilt > 0 ? `${R.euroRund(x.drueber + verteilt)} drüber` : `→ ${esc(g.kategorie.name)}`;
    warn = x.drueber > 0 || verteilt > 0;
  } else {
    balken = `<span style="width:${breite(x.eigen).toFixed(1)}%;background:${budgetFarbe(k)}"></span>${x.fremd > 0 ? `<span class="fremd" style="width:${breite(x.fremd).toFixed(1)}%;background:${budgetFarbe(x.fremdVon[0].kategorie)}"></span>` : ''}${x.weg > 0 ? `<span class="blass" style="width:${Math.min(100 - breite(x.eigen), breite(x.weg)).toFixed(1)}%"></span>` : ''}`;
    rest = b ? (x.cap - (x.weg || 0) > 0.004 ? 'noch ' + R.euroRund(x.cap - (x.weg || 0)) : 'aufgebraucht') : rausZ(aus, true);
    warn = !b && aus > 0;
  }
  const unter = x.fremd > 0 ? `<small class="bl-weg">− ${R.euroRund(x.fremd)} für ${esc([...new Set(x.fremdVon.map((f) => f.kategorie.name))].join(', '))}</small>`
    : x.weg >= 0.5 ? `<small class="bl-weg">− ${R.euroRund(x.weg)} für ${esc(x.fuer)}</small>`
    : verteilt > 0 ? `<small class="bl-weg">${R.euroRund(verteilt)} auf andere verteilt</small>`
    : geliehen > 0 ? `<small class="bl-weg">${R.euroRund(geliehen)} aus ${esc(x.geliehen.map((g) => g.kategorie.name).join(', '))}</small>` : '';
  const restFarbe = geliehen > 0 && !warn ? ` style="color:${budgetFarbe(x.geliehen[x.geliehen.length - 1].kategorie)}"` : '';
  return `<button class="bl-zeile" data-a="budget-blick" data-kat="${esc(k.id)}" data-monat="${esc(s)}" aria-label="${esc(k.name)}: Buchungen ansehen"><span class="bl-name"><i class="bl-punkt" style="background:${budgetFarbe(k)}"></i>${esc(mitEmoji(k) + k.name)}</span>
      <span class="mini mini-teile">${balken}</span>
      <span class="bl-rest ${warn ? 'warn' : ''}"><span${restFarbe}>${rest}</span>${unter}</span></button>`;
}
function pufferWarnung(info) {
  const leer = [...info.values()].filter((x) => R.istPufferKat(z.daten, x.kategorie) && x.b > 0 && x.cap - (x.weg || 0) < PUFFER_WARNUNG);
  return leer.length && hinweisAn('puffer') ? `<p class="warn-text bl-warn">⚠ ${esc(leer[0].kategorie.name)} fast leer: noch ${R.euroRund(Math.max(0, leer[0].cap))}. Danach wird es rot.</p>` : '';
}
function budgetLeiste(s, opt = {}) {
  const ks = budgetKats().filter((k) => (opt.nurKonsum === undefined || R.istKonsum(z.daten, k) === opt.nurKonsum) && (Number(k.budget) > 0 || R.ausgegebenIm(z.daten, s, k.id) > 0));
  if (!ks.length || s !== heuteYm() || (z.daten.einstellungen.budgetLeisteAus && !opt.immer)) return '';
  const info = budgetAusgleich(s, ks);
  const zeilen = ks.map((k) => budgetZeile(k, info.get(k.id), s)).join('');
  if (opt.nurZeilen) return zeilen + pufferWarnung(info);
  return `<section class="karte budget-leiste"><div class="bl-kopf"><span class="label">Budgets im ${esc(monatsName(s))}</span><span class="klein">antippen = Details</span></div>${zeilen}${pufferWarnung(info)}</section>`;
}
// v42 (Wunsch Jan): Was in einem Budget zu viel ausgegeben wurde, fehlt auf demselben Konto in den anderen Budgets.
// v48: zuerst übernimmt das eingestellte Budget („weiter mit“, Standard: Puffer). Nur was danach ohne Ziel übrig ist
// (keine Einstellung und kein Puffer) wird wie bisher auf die anderen verteilt, nach dem, was dort noch übrig ist.
function budgetAusgleich(s, ks) {
  const ue = R.budgetUebergang(z.daten, s);
  const info = new Map();
  for (const k of ks) { const x = ue.get(k.id); x.weg = 0; x.fuer = ''; x.rest = x.cap; info.set(k.id, x); }
  // v52: das Verteilen steckt jetzt in R.budgetUebergang (gleich in App, Widgets, Kontostand und „Bleibt übrig“)
  return info;
}
// v48: „Wenn leer, weiter mit …“ im Budget-Blick
function weiterHtml(k, s) {
  const x = R.budgetUebergang(z.daten, s).get(k.id);
  const andere = budgetKats().filter((o) => o.id !== k.id && R.istKonsum(z.daten, o) === R.istKonsum(z.daten, k) && Number(o.budget) > 0);
  const auto = R.weiterZiel(z.daten, Object.assign({}, k, { weiterMit: undefined }));
  const wahl = k.weiterMit || '';
  const chips = [['', auto ? `Automatisch (${auto.name})` : 'Automatisch (verteilen)']].concat(andere.map((o) => [o.id, o.name]), [['kein', 'Nichts (dann rot)']])
    .map(([id, t]) => `<button class="chip" data-a="bb-weiter" data-kat="${esc(k.id)}" data-wert="${esc(id)}" aria-pressed="${wahl === id}">${esc(t)}</button>`).join('');
  const info = [x.geliehen.length ? `Weiter aus ${x.geliehen.map((g) => `${g.kategorie.name}: ${R.euroRund(g.betrag)}`).join(', ')}` : '',
    x.fremd > 0 ? `${R.euroRund(x.fremd)} davon für ${[...new Set(x.fremdVon.map((f) => f.kategorie.name))].join(', ')}` : '',
    x.verteilt > 0 ? `${R.euroRund(x.verteilt)} drüber, auf die anderen Budgets verteilt` : '',
    x.drueber > 0 ? `${R.euroRund(x.drueber)} drüber, kein Budget mehr frei` : ''].filter(Boolean).join(' · ');
  const istP = R.istPufferKat(z.daten, k), festP = z.daten.einstellungen.pufferKat === k.id;
  const pufferKnopf = `<button class="schalter" role="switch" aria-checked="${festP}" data-a="bb-puffer" data-kat="${esc(k.id)}"><span class="t">Als Puffer für alle Budgets nutzen<br><span class="klein">${festP ? 'Ist ein anderes Budget leer, geht es hier weiter.' : istP ? 'Ist schon der Puffer (wegen des Namens).' : 'Dann geht es hier weiter, wenn ein anderes Budget leer ist.'}</span></span><span class="spur"></span></button>`;
  return `${istP ? '' : `<div class="label">Wenn leer, weiter mit</div><div class="chips">${chips}</div>`}${info ? `<p class="hinweistext">${esc(info)}</p>` : ''}${pufferKnopf}`;
}
function monatAnsicht() {
  const t = monatTeile(z.monat);
  const { s, r, pruefung, rk, hatJaehrliche } = t;
  const stichtag = s === heuteYm() ? heute() : monatEnde(s);
  const kachel = (typ, titel, wert, unter, unterArt = '', aktion = 'bereich') => `<button class="kachel" data-a="${aktion}" data-wert="${typ}" aria-label="${esc(titel)} öffnen">
      <span class="kachel-kopf">${KACHEL_ICON[typ] || ''}<span>${esc(titel)}</span></span>
      <span class="kachel-wert ${typ === 'ausgaben' && s === heuteYm() && leuchtet() ? 'leuchtet' : ''}">${wert}</span>
      <span class="kachel-unter ${unterArt}">${unter}</span></button>`;
  const klappKnopf = (k) => `<button class="aufklapp klein-auf" data-a="kachel-auf" data-wert="${esc(k.id)}" aria-expanded="false" aria-label="Aufklappen">${ICON.runter}</button>`;
  const tagText = (zeit) => { const d = zeit.slice(0, 10); return d === heute() ? 'heute ' + zeit.slice(11, 16) : Number(d.slice(8)) + '. ' + R.MONATE_KURZ[Number(d.slice(5, 7)) - 1]; };
  const bauer = {
    konsum: () => {
      const u = R.konsumUebersicht(z.daten, heute());
      const naechster = Number(u.naechster.slice(8)) + '. ' + R.MONATE_KURZ[Number(u.naechster.slice(5, 7)) - 1];
      const verfuegbar = u.ausgegeben + Math.max(0, u.stand);
      const pct = verfuegbar > 0 ? Math.min(100, u.ausgegeben / verfuegbar * 100) : 0;
      const wert = u.stand < 0 ? `<span class="minus-zahl">− ${R.euroRund(-u.stand)}</span>` : `noch ${R.euroRund(u.stand)}`;
      const unter = u.stand < 0 ? 'überzogen' : u.stand > 0 ? `≈ ${R.euroRund(u.proTag)} pro Tag bis ${naechster}` : `leer bis ${naechster}`;
      return `<button class="kachel konsum-kachel" data-a="bereich" data-wert="konsum" aria-label="Konsum öffnen">
        <span class="kachel-kopf">${KACHEL_ICON.konsum}<span>Konsum</span><span class="kk-aus">${esc(monatsName(heuteYm()))}: − ${R.euroRund(u.ausgegeben)}</span></span>
        <span class="kachel-wert ${leuchtet() && u.kategorien.some((k) => leuchtet(k.id)) ? 'leuchtet' : ''}">${wert}</span>
        <span class="mini kachel-mini konsum-mini"><span style="width:${pct.toFixed(1)}%"></span></span>
        <span class="kachel-unter ${u.stand < 0 ? 'warn' : ''}">${unter}</span></button>`;
    },
    ausgaben: (k) => {
      const budgets = r.gruppen.filter((g) => g.art === 'budget').flatMap((g) => g.posten);
      const ueber = budgets.filter((p) => p.budget > 0 && p.ausgegeben > p.budget);
      const ausgegeben = budgets.reduce((a, p) => a + p.ausgegeben, 0);
      const unter = ueber.length ? `${esc(ueber.map((p) => p.kategorie.name).join(', '))}: mehr als geplant` : `${rausSatz(ausgegeben, true)} von den Budgets ausgegeben`;
      if (k.offen) {
        const letzte = R.verlaufMitStand(z.daten).slice(0, 5).map((b) => {
          const kat = R.kategorie(z.daten, b.kategorieId);
          return `<button class="mini-zeile" data-a="buchung" data-id="${esc(b.id)}"><span>${esc(tagText(b.zeit))} · ${esc((kat && kat.emoji ? kat.emoji + ' ' : '') + (b.ort || (kat ? kat.name : '')))}</span>${b.offen ? offenZahl(b) : `<span class="minus-zahl">− ${R.euro(b.betrag)}</span>`}</button>`;
        }).join('');
        return breiteKachel('ausgaben', 'Ausgaben', `<span class="minus-zahl">− ${R.euroRund(r.ausgaben)}</span>`, unter, k, '<div class="mini-titel">Zuletzt gebucht</div>' + (letzte || '<div class="mini-leer">Noch keine Buchungen.</div>'));
      }
      return kachel('ausgaben', 'Ausgaben', `<span class="minus-zahl">− ${R.euroRund(r.ausgaben)}</span>`, unter, ueber.length ? 'warn' : '') + klappKnopf(k);
    },
    konten: () => {
      const sp = R.sparratenNormal(z.daten);
      const luecke = rk && hinweisAn('ruecklage') ? R.ruecklageLuecke(z.daten, heute()) : null;
      const wert = rk || sp.length
        ? [rk ? `Rücklage ${R.euroRund(R.ruecklageStand(z.daten, stichtag))}` : '', sp.length ? `Sparen ${R.euroRund(sp.reduce((a, x) => a + R.sparStand(x, stichtag, z.daten), 0))}` : ''].filter(Boolean).join('<br>')
        : '–';
      const summe = (rk ? R.ruecklageStand(z.daten, stichtag) : 0) + sp.reduce((a, x) => a + R.sparStand(x, stichtag, z.daten), 0);
      return kachel('konten', 'Konten', rk || sp.length ? R.euroRund(summe) : '–',
        luecke ? `Rücklage reicht im ${R.MONATE_LANG[R.ymTeile(R.ymAus(luecke.datum)).monat - 1]} nicht` : !rk && hatJaehrliche ? 'Rücklagenkonto einrichten?' : rk ? 'Rücklage reicht' : 'Sparen einrichten', luecke ? 'warn' : !rk && hatJaehrliche ? 'hinweis' : 'gut');
    },
    einnahmen: () => {
      const rein = weitereEinnahmen().filter((e) => R.einnahmeAktivIm(e, s));
      const fest = rein.reduce((a, e) => { const w = R.einnahmeIm(e, s); return a + (w.zaehlt ? w.betrag : 0); }, 0);
      const geplantRein = rein.reduce((a, e) => { const w = R.einnahmeIm(e, s); return a + (w.zaehlt ? 0 : w.betrag); }, 0);
      return kachel('einnahmen', 'Einnahmen', `<span class="plus-zahl">+ ${R.euroRund((r.gehaltWert ? r.gehaltWert.betrag : 0) + fest)}</span>`,
        geplantRein ? `+ ${R.euroRund(geplantRein)} geplant` : rein.length ? `davon weitere + ${R.euroRund(fest)}` : 'Gehalt und weitere', geplantRein ? 'plus' : '');
    },
    geplant: (k) => {
      const ws = s >= heuteYm() ? R.offeneWuensche(z.daten).filter((w) => w.monat === s || (s === heuteYm() && (!w.monat || w.monat < s))) : [];
      const probleme = hinweisAn('geplant') ? ws.filter((w) => pruefung[w.id] && pruefung[w.id].fehlt > 0) : [];
      const wert = ws.length ? `<span class="minus-zahl">− ${R.euroRund(ws.reduce((a, w) => a + R.preisBis(w), 0))}</span>` : '<span>–</span>';
      const unter = probleme.length ? `${probleme.length} reicht nicht` : ws.length ? `${ws.length} ${ws.length === 1 ? 'Sache' : 'Sachen'} · Geld reicht` : 'nichts geplant';
      if (k.offen) {
        const zeilen = ws.map((w) => { const st = wunschStatus(w, pruefung[w.id], s); return `<button class="mini-zeile" data-a="wunsch" data-id="${esc(w.id)}"><span>${esc(w.name)}<small class="status ${st.art}">${esc(st.text)}</small></span><span class="minus-zahl">− ${esc(R.preisText(w))}</span></button>`; }).join('');
        return breiteKachel('geplant', 'Geplante Ausgaben', wert, unter, k, zeilen || '<div class="mini-leer">Nichts geplant.</div>');
      }
      return kachel('geplant', 'Geplante Ausgaben', wert, unter, probleme.length ? 'warn' : ws.length ? 'gut' : '') + klappKnopf(k);
    },
    versicherungen: (k) => {
      const l = versListe(s).filter((x) => x.laeuft);
      const monat = l.reduce((a, x) => a + x.proMonat, 0);
      const zeilen = l.slice(0, 8).map((x) => `<button class="mini-zeile" data-a="fixkosten" data-id="${esc(x.f.id)}"><span>${esc(x.f.name)}</span>${x.f.offen ? offenZahl(x.f) : `<span class="minus-zahl">− ${R.euro(Math.round(x.proMonat * 100) / 100)}</span>`}</button>`).join('');
      return breiteKachel('versicherungen', 'Versicherungen', `<span class="minus-zahl">− ${R.euroRund(monat)}</span><small> pro Monat</small>`, `${l.length === 1 ? '1 Vertrag' : l.length + ' Verträge'} · ${rausSatz(monat * 12, true)} im Jahr`, k, zeilen || '<div class="mini-leer">Noch keine Versicherungen.</div>');
    },
    schulden: (k) => {
      const l = (z.daten.schulden || []).filter((x) => R.schuldOffen(x) > 0.004);
      const summe = R.schuldenOffen(z.daten);
      const zeilen = l.map((x) => `<button class="mini-zeile" data-a="schuld" data-id="${esc(x.id)}"><span>${esc(x.name)}</span><span class="minus-zahl">− ${R.euro(R.schuldOffen(x))}</span></button>`).join('');
      return breiteKachel('schulden', 'Schulden', l.length ? `<span class="minus-zahl">− ${R.euroRund(summe)}</span><small> offen</small>` : '<span>–</span>', l.length ? `bei ${l.length === 1 ? '1 Person' : l.length + ' Personen'} · zählt nicht in „Bleibt übrig“` : 'keine offenen Schulden', k, zeilen || '<div class="mini-leer">Keine offenen Schulden.</div>');
    },
    abos: (k) => {
      const abos = aboListe(s).filter((x) => x.laeuft && !(x.pause && x.pause.jetzt));
      const monat = abos.reduce((a, x) => a + x.proMonat, 0);
      const zeilen = abos.slice(0, 8).map((x) => `<button class="mini-zeile" data-a="fixkosten" data-id="${esc(x.f.id)}"><span>${esc(x.f.name)}</span>${x.f.offen ? offenZahl(x.f) : `<span class="minus-zahl">− ${R.euro(Math.round(x.proMonat * 100) / 100)}</span>`}</button>`).join('');
      return breiteKachel('abos', 'Abos', `<span class="minus-zahl">− ${R.euroRund(monat)}</span><small> pro Monat</small>`, `${abos.length === 1 ? '1 Abo' : abos.length + ' Abos'} · ${rausSatz(monat * 12, true)} im Jahr`, k, zeilen || '<div class="mini-leer">Noch keine Abos.</div>');
    },
    naechste: (k) => {
      const liste = R.naechsteAbbuchungen(z.daten, heute()).slice(0, 6);
      const zeilen = liste.map((x) => `<button class="mini-zeile" data-a="fixkosten" data-id="${esc(x.fixkosten.id)}"><span>${esc(Number(x.datum.slice(8)) + '. ' + R.MONATE_KURZ[R.ymTeile(R.ymAus(x.datum)).monat - 1])} · ${esc(x.fixkosten.name)}</span><span class="minus-zahl">− ${R.euro(x.betrag)}</span></button>`).join('');
      const erste = liste[0];
      return breiteKachel('naechste', 'Nächste Abbuchungen', erste ? `<span class="kachel-klein">${esc(erste.fixkosten.name)} · ${esc(Number(erste.datum.slice(8)) + '. ' + R.MONATE_KURZ[R.ymTeile(R.ymAus(erste.datum)).monat - 1])}</span>` : '–', erste ? `<span class="minus-zahl">− ${R.euro(erste.betrag)}</span>` : 'keine Fixkosten', k, zeilen || '<div class="mini-leer">Keine.</div>', 'ausgaben');
    }
  };
  const budgetKachel = (k) => {
    const kat = R.kategorie(z.daten, k.id.slice(7));
    const aus = R.ausgegebenIm(z.daten, s, kat.id);
    const b = Number(kat.budget) || 0;
    const pct = b > 0 ? Math.min(100, aus / b * 100) : 0;
    const ueber = b > 0 && aus > b;
    // v27: Antippen = Ausgabe eintragen (das Budget selbst ändert man unter Ausgaben)
    return `<button class="kachel" data-a="eintragen" data-kat="${esc(kat.id)}" aria-label="${esc(kat.name)}: Ausgabe eintragen">
      <span class="kachel-kopf"><span>${esc((kat.emoji ? kat.emoji + ' ' : '') + kat.name)}</span></span>
      <span class="kachel-wert ${leuchtet(kat.id) ? 'leuchtet' : ''}"><span class="minus-zahl">− ${R.euroRund(aus)}</span></span>
      ${b > 0 ? `<span class="mini kachel-mini"><span style="width:${pct.toFixed(1)}%${ueber ? ';background:var(--fehler)' : ''}"></span></span>` : ''}
      <span class="kachel-unter ${ueber ? 'warn' : ''}">${b > 0 ? (ueber ? `${R.euroRund(aus - b)} mehr als geplant` : `noch ${R.euroRund(b - aus)} von ${R.euroRund(b)}`) : 'ohne Budget'}</span><span class="kachel-tipp-klein">antippen = eintragen</span></button>`;
  };
  const bearbeiten = !!z.bearbeiten;
  const kacheln = kachelListe().map((k) => {
    const html = k.id.startsWith('budget:') ? budgetKachel(k) : bauer[k.id](k);
    const breit = k.breit || k.offen || (KACHEL_KATALOG[k.id] && KACHEL_KATALOG[k.id].breit && k.breit !== false);
    const gewaehlt = bearbeiten && z.gewaehlt === k.id;
    const steuer = bearbeiten ? `<span class="kachel-steuer"><button class="steuer-knopf weg" data-a="kachel-x" data-wert="${esc(k.id)}" aria-label="Kachel entfernen">${ICON.x}</button></span>` : '';
    const griffe = gewaehlt ? `<span class="groessen-griff" data-seite="l" aria-hidden="true"></span><span class="groessen-griff" data-seite="r" aria-hidden="true"></span>${AUFKLAPPBAR.has(k.id) ? '<span class="groessen-griff" data-seite="o" aria-hidden="true"></span><span class="groessen-griff" data-seite="u" aria-hidden="true"></span>' : ''}` : '';
    return `<div class="kachel-platz ${breit ? 'breit' : ''} ${bearbeiten && !gewaehlt ? 'wackeln' : ''} ${gewaehlt ? 'gewaehlt' : ''}" data-kachel="${esc(k.id)}">${html}${steuer}${griffe}</div>`;
  }).join('');
  const leiste = `<div class="kachel-leiste"><span class="label">Übersicht</span>${bearbeiten
    ? '<button class="knopf klein haupt" data-a="bearbeiten-aus">Fertig</button>'
    : `<button class="knopf klein rund leise" style="width:36px" data-a="bearbeiten-an" aria-label="Übersicht bearbeiten">${ICON.stift}</button>`}</div>`;
  const dazu = bearbeiten ? `<button class="kachel kachel-neu" data-a="kachel-katalog" aria-label="Kachel hinzufügen">${ICON.plus}<span>Kachel hinzufügen</span></button>` : '';
  const vk = (z.vorschlaege || []).length && !bearbeiten && z.monat === heuteYm() ? `<button class="karte vorschlag-karte" data-a="vorschlaege"><span class="vk-glocke">🔔</span><span class="mitte"><b>${z.vorschlaege.length === 1 ? '1 Zahlung erkannt' : z.vorschlaege.length + ' Zahlungen erkannt'} <span class="beta">BETA</span></b><span class="klein">Antippen zum Prüfen und Buchen</span></span>${ICON.rechts}</button>` : '';
  const gf = (!bearbeiten && z.monat === heuteYm() && hinweisAn('gehalt') ? gehaltFrageKarte() : '') + (!bearbeiten && z.monat === heuteYm() ? konsumRestKarte() + wochenendKarte() + efFortsetzenKarte() : '');
  const sk = !bearbeiten && z.monat === heuteYm() ? sicherungKarte() : '';
  return t.nav + (s === heuteYm() && !bearbeiten ? kontenJetzt() : '') + t.freiKarte + gf + vk + sk + budgetLeiste(s) + leiste + `<div class="kacheln ${bearbeiten ? 'im-bearbeiten' : ''}" id="kacheln">${kacheln}${dazu}</div>
    ${bearbeiten ? `<p class="kachel-tipp">${z.gewaehlt ? 'An den Punkten ziehen: links/rechts = breit oder schmal' + (AUFKLAPPBAR.has(z.gewaehlt) ? ', oben/unten = auf- oder zuklappen' : '') + '.' : 'Kachel antippen, um die Größe zu ändern.'} Lang drücken und ziehen verschiebt · ✕ entfernt</p>` : ''}
    <button class="knopf leise einstellungen-knopf" data-a="bereich" data-wert="einstellungen">${KACHEL_ICON.zahnrad} Einstellungen und Sicherung</button>
    <div class="fab-platz"></div>`;
}

// ---------- v47: Geldfluss-Startseite (Wunsch Jan 06.12.2026: „das möchte ich als Standard-Ansicht“) ----------
const GF_FARBEN = ['#7fd6c8', '#c9d27a', '#4f9a8e', '#e7b28a', '#e6a3c4', '#8fb0d6', '#d6a07f', '#a0aba8'];
const gfAn = () => !(z.daten.einstellungen && z.daten.einstellungen.startAnsicht === 'kacheln');
function gfDaten(s) {
  const vorbei = s < heuteYm();
  const r = R.monatsRechnung(z.daten, s, { vorbei });
  const stichtag = s === heuteYm() ? heute() : monatEnde(s);
  const mit = (k) => (k && k.emoji ? k.emoji + ' ' : '');
  const fix = [];
  r.gruppen.filter((g) => g.art === 'fix').forEach((g, i) => {
    const faellig = g.posten.filter((p) => p.zaehlt);
    fix.push({ name: mit(g.kategorie) + g.name, b: g.summe, farbe: g.farbe || GF_FARBEN[i % GF_FARBEN.length], unter: faellig.map((p) => p.fixkosten.name).slice(0, 4).join(' · ') || 'in diesem Monat nichts fällig', aktion: `data-a="gf-teil" data-wert="${esc(g.kategorie.id)}"` });
  });
  r.gruppen.filter((g) => g.art === 'budget' && !g.konsum).forEach((g) => g.posten.forEach((p) => {
    fix.push({ name: mit(p.kategorie) + p.kategorie.name, b: p.betrag, farbe: p.kategorie.farbe || '#8fb0d6', unter: p.budget ? `${R.euroRund(p.ausgegeben)} von ${R.euroRund(p.budget)} ausgegeben` : `${R.euroRund(p.ausgegeben)} ausgegeben`, aktion: `data-a="budget-blick" data-kat="${esc(p.kategorie.id)}" data-monat="${esc(s)}"` });
  }));
  r.konten.filter((k) => k.art === 'extern').forEach((k) => fix.push({ name: k.konto.name, b: k.betrag, farbe: '#d8bc8c', unter: 'Übertrag aufs andere Konto', aktion: `data-a="sparkonto" data-id="${esc(k.konto.id)}"` }));
  const kg = r.gruppen.find((g) => g.konsum);
  const konsum = kg ? kg.posten.map((p) => ({ name: mit(p.kategorie) + p.kategorie.name, b: p.budget || p.ausgegeben, farbe: '#c3a6e0', unter: p.budget ? `${R.euroRund(p.ausgegeben)} von ${R.euroRund(p.budget)} ausgegeben` : `${R.euroRund(p.ausgegeben)} ausgegeben · ohne Budget`, rest: p.budget - p.ausgegeben, aktion: `data-a="budget-blick" data-kat="${esc(p.kategorie.id)}" data-monat="${esc(s)}"` })) : [];
  const verm = r.konten.filter((k) => k.art === 'ruecklage' || k.art === 'sparen').map((k) => {
    const rk = k.art === 'ruecklage';
    const stand = rk ? R.ruecklageStand(z.daten, stichtag) : R.sparStand(k.konto, stichtag, z.daten);
    return { name: (rk ? '🗂️ ' : '') + (k.konto.name || 'Rücklagenkonto'), b: k.betrag, farbe: '#8bb8e8', unter: `Stand ${R.euroRund(stand)}${k.extra ? ` · davon ${R.euroRund(k.extra)} zusätzlich` : ''}`, aktion: rk ? 'data-a="ruecklage"' : `data-a="sparkonto" data-id="${esc(k.konto.id)}"` };
  });
  const gehaltB = r.gehaltWert ? r.gehaltWert.betrag : 0;
  return { r, s, fix, konsum, verm, gehaltB, weitere: Math.max(0, r.einkommen - gehaltB), geschaetzt: !!(r.gehaltWert && r.gehaltWert.geschaetzt),
    summen: { fix: r.ausgaben + r.extern, konsum: r.konsum, verm: r.zuruecklegen + r.sparen, uebrig: r.frei } };
}
function geldflussHtml(s) {
  const g = gfDaten(s), auf = z.gfAuf || null;
  const k = 0.02, breite = (b) => (b > 0 ? Math.max(3, b * k) : 0), pc = (x) => (x / 390 * 100).toFixed(3) + '%', f1 = (v) => v.toFixed(1);
  const flows = [];
  const fl = (d, w, farbe, aktiv) => { if (w) flows.push(`<path d="${d}" stroke="${farbe}" stroke-width="${f1(w)}" stroke-opacity="${aktiv ? (auf ? 0.85 : 0.55) : 0.1}"/>` + (aktiv ? `<path class="gf-lauf" d="${d}" stroke-width="${f1(Math.max(1.2, w * 0.18))}"/>` : '')); };
  const CX = 195, DT = 96, DB = 208;
  const rein = [{ id: 'gehalt', name: g.geschaetzt ? 'Gehalt ≈' : 'Gehalt', b: g.gehaltB, x: 105, aktion: `data-a="gehalt" data-monat="${esc(s)}"` }, { id: 'weitere', name: 'Weitere', b: g.weitere, x: 285, aktion: 'data-a="bereich" data-wert="einnahmen"' }];
  let sum = rein.reduce((a, n) => a + breite(n.b), 0), x = CX - sum / 2;
  rein.forEach((n) => { const w = breite(n.b); fl(`M${n.x} 60 C${n.x} 80 ${f1(x + w / 2)} 80 ${f1(x + w / 2)} ${DT + 6}`, w, '#8fd6a0', !auf); x += w; });
  const u = g.summen.uebrig;
  const gross = [
    { id: 'fix', name: 'Fixkosten', b: g.summen.fix, farbe: '#ef9a8f', teile: g.fix },
    { id: 'konsum', name: 'Konsum', b: g.summen.konsum, farbe: '#c3a6e0', teile: g.konsum },
    { id: 'verm', name: 'Vermögen', b: g.summen.verm, farbe: '#8bb8e8', teile: g.verm },
    { id: 'uebrig', name: u >= 0 ? 'Übrig' : 'Fehlt', b: Math.abs(u), farbe: u >= 0 ? '#cfd8d5' : '#ef9a8f' }];
  gross.forEach((n, i) => { n.x = 15 + i * 92 + 42; n.w = n.id === 'uebrig' && u < 0 ? 0 : breite(n.b); });
  sum = gross.reduce((a, n) => a + n.w, 0); x = CX - sum / 2;
  gross.forEach((n) => { fl(`M${f1(x + n.w / 2)} ${DB - 6} C${f1(x + n.w / 2)} 245 ${f1(n.x)} 245 ${f1(n.x)} 280`, n.w, n.farbe, !auf || auf === n.id); x += n.w; });
  const quelle = gross.find((n) => n.id === auf && n.teile);
  const teile = quelle ? quelle.teile : [];
  const RH = 54, RG = 6, Y0 = 370;
  teile.forEach((t, i) => { t.cy = Y0 + i * (RH + RG) + RH / 2; t.w = breite(t.b); });
  const tw = teile.reduce((a, t) => a + t.w, 0), rowL = 14 + tw + 10;
  let cum = 0; teile.slice().reverse().forEach((t) => { t.lx = 14 + cum + t.w / 2; cum += t.w; });
  if (quelle) { x = quelle.x - tw / 2; teile.slice().reverse().forEach((t) => { t.sx = x + t.w / 2; x += t.w; });
    teile.forEach((t) => fl(`M${f1(t.sx)} 336 C${f1(t.sx)} 352 ${f1(t.lx)} 346 ${f1(t.lx)} 362 L${f1(t.lx)} ${t.cy - 10} Q${f1(t.lx)} ${t.cy} ${f1(t.lx + 10)} ${t.cy} L${f1(rowL)} ${t.cy}`, t.w, t.farbe, true)); }
  const hoehe = quelle ? Y0 + teile.length * (RH + RG) + 4 : 360;
  const reinHtml = rein.map((n) => `<button class="gf-rein ${n.b > 0 ? '' : 'leer'}" ${n.aktion} style="left:${pc(n.x - 58)};width:${pc(116)}" aria-label="${esc(n.name)} ${n.b > 0 ? R.euroRund(n.b) : 'noch nichts'}"><small>${esc(n.name)}</small><b>${n.b > 0 ? '+ ' + R.euroRund(n.b) : 'nichts'}</b></button>`).join('');
  const grossHtml = gross.map((n) => `<button class="gf-knoten ${auf && auf !== n.id ? 'blass' : ''} ${auf === n.id ? 'auf' : ''}" data-a="${n.id === 'uebrig' ? 'gf-mitte' : 'gf-auf'}" data-wert="${n.id}" style="left:${pc(n.x - 42)};width:${pc(84)};--f:${n.farbe}" aria-expanded="${n.id === 'uebrig' ? 'false' : auf === n.id}" aria-label="${esc(n.name)} ${R.euroRund(n.b)}"><span class="n"><i></i>${esc(n.name)}</span><b class="${n.id === 'uebrig' && u < 0 ? 'minus-zahl' : ''}">${R.euroRund(n.b)}</b><small>${g.r.einkommen > 0 ? Math.round(n.b / g.r.einkommen * 100) + ' %' : ''}</small></button>`).join('');
  const teilHtml = teile.map((t) => `<button class="gf-teil ${t.b > 0 ? '' : 'leer'}" ${t.aktion} style="left:${pc(rowL)};width:calc(${pc(376 - rowL)});top:${t.cy - RH / 2}px"><span class="l"><b>${esc(t.name)}</b><small>${esc(t.unter)}</small></span><span class="r ${t.b <= 0 ? 'grau-zahl' : quelle.id === 'verm' ? 'spar-zahl' : quelle.id === 'konsum' ? '' : 'minus-zahl'}">${quelle.id === 'konsum' ? (t.rest >= 0 ? 'noch ' + R.euroRund(t.rest) : `<span class="minus-zahl">${R.euroRund(-t.rest)} drüber</span>`) : (t.b > 0 ? (quelle.id === 'verm' ? '+ ' : '− ') + R.euroRund(t.b) : '0 €')}</span></button>`).join('');
  const leer = quelle && !teile.length ? `<p class="gf-hinweis" style="top:380px">${quelle.id === 'konsum' ? 'Noch kein Konsumkonto eingerichtet (Konten → Konto → „Konsum“).' : 'Hier ist in diesem Monat nichts.'}</p>` : '';
  return `<section class="gf" style="height:${hoehe}px" aria-label="Geldfluss im ${esc(monatsName(s))}">
    <svg class="gf-svg" viewBox="0 0 390 ${hoehe}" preserveAspectRatio="none" aria-hidden="true">${flows.join('')}</svg>
    ${reinHtml}
    <button class="gf-mitte" data-a="gf-mitte" style="left:${pc(CX - 56)};width:${pc(112)}" aria-label="Rechnung des Monats"><small>REIN</small><b>${R.euroRund(g.r.einkommen)}</b><small>${s < heuteYm() ? 'vorbei' : s > heuteYm() ? 'Plan' : 'diesen Monat'}</small></button>
    ${grossHtml}
    ${quelle ? teilHtml + leer : '<p class="gf-hinweis">Tippe auf Fixkosten, Konsum oder Vermögen, um die einzelnen Teile zu sehen.</p>'}
  </section>`;
}
// ---------- v48: neue Startseite (Wunsch Jan: „ich öffne die App und erkenne nichts direkt“) ----------
// Reihenfolge nach Alltag: 1. Konsum (noch, pro Tag, Budgets), 2. Spielraum für Extras mit „Was wäre, wenn“,
// 3. Geld gesamt, 4. Einnahmen/Ausgaben/Geldfluss, 5. nächste Abbuchungen bis zum Gehalt.
const kurzTag = (d) => Number(d.slice(8)) + '.' + Number(d.slice(5, 7)) + '.';
function spielraum() {
  const h = heute(), s = heuteYm();
  const v = K.vorschau(z.daten, h);
  const pruefung = R.wunschPruefung(z.daten, s);
  const ue = R.budgetUebergang(z.daten, s);
  const puffer = [...ue.values()].filter((x) => R.istPufferKat(z.daten, x.kategorie) && x.b > 0).reduce((a, x) => a + Math.max(0, x.cap), 0);
  const geplant = R.geplantAusFrei(z.daten, s, pruefung);
  if (v) {
    const ziel = v.gehalt && v.vorGehalt ? v.vorGehalt : v.tiefster;
    const giro = Math.min(v.heute, ziel.stand);
    return { wert: giro + puffer, giro, puffer, geplant, mitKonto: true, gehalt: v.gehalt, name: v.name,
      text: `${giro < 0 ? `Auf dem ${esc(v.name)} fehlen ${R.euroRund(-giro)}` : `${R.euroRund(giro)} bleiben auf dem ${esc(v.name)}`}${v.gehalt ? ` bis zum Gehalt am ${kurzTag(v.gehalt.datum).slice(0, -1)}` : ''}${puffer > 0 ? `, dazu ${R.euroRund(puffer)} im Puffer` : ''}.${geplant > 0 ? ` Geplantes (${R.euroRund(geplant)}) ist schon abgezogen.` : ''}` };
  }
  const r = R.monatsRechnung(z.daten, s);
  const wert = r.frei - geplant + puffer;
  return { wert, giro: r.frei - geplant, puffer, geplant, mitKonto: false,
    text: `So viel bleibt im ${esc(monatsName(s))} übrig (gerechnet)${geplant > 0 ? `, Geplantes (${R.euroRund(geplant)}) schon abgezogen` : ''}${puffer > 0 ? `, dazu ${R.euroRund(puffer)} im Puffer` : ''}. Mit dem Kontostand wird es genauer.` };
}
function normalerSpielraum(m) {
  const pruefung = R.wunschPruefung(z.daten, heuteYm());
  return R.monatsRechnung(z.daten, m).frei - R.geplantAusFrei(z.daten, m, pruefung);
}
function wasWennHtml() {
  const ww = z.wasWenn || { betrag: 0, modus: 'einmal' };
  const nm = R.ymPlus(heuteYm(), 1), normal = normalerSpielraum(nm);
  const chips = [200, 100, -100, -300].map((b) => `<button class="chip" data-a="ww-betrag" data-wert="${b}" aria-pressed="${ww.betrag === b}">${b > 0 ? '+ ' : '− '}${Math.abs(b)} €</button>`).join('');
  let ergebnis = '<small>Tippe einen Betrag an: mehr Gehalt (+) oder eine größere Ausgabe (−).</small>';
  if (ww.betrag) {
    const neu = normal + ww.betrag;
    ergebnis = ww.modus === 'monat'
      ? `Jeden Monat ≈ <b class="${neu < 0 ? 'minus-zahl' : ''}">${vzRund(neu)}</b> statt ${vzRund(normal)}<small>Auf 12 Monate: ${ww.betrag > 0 ? '+ ' : '− '}${R.euroRund(Math.abs(ww.betrag) * 12)}</small>`
      : `Im ${esc(monatsName(nm))} ≈ <b class="${neu < 0 ? 'minus-zahl' : ''}">${vzRund(neu)}</b> statt ${vzRund(normal)}<small>Danach wieder ≈ ${vzRund(normal)} im Monat.</small>`;
  }
  return `<div class="ww"><div class="ww-titel">Was wäre, wenn …</div><div class="chips">${chips}</div>
    <div class="umschalter breit zwei-r ww-modus"><button data-a="ww-modus" data-wert="einmal" aria-pressed="${ww.modus !== 'monat'}">einmalig</button><button data-a="ww-modus" data-wert="monat" aria-pressed="${ww.modus === 'monat'}">jeden Monat</button></div>
    <div class="ww-ergebnis">${ergebnis}</div></div>`;
}
function gesamtGeld() {
  const h = heute(), teile = [];
  const v = K.vorschau(z.daten, h);
  if (v) teile.push({ name: v.name, b: v.heute, farbe: '#e8eeec', aktion: 'data-a="kontostand"' });
  const u = R.konsumKonto(z.daten) ? R.konsumUebersicht(z.daten, h) : null;
  if (u) teile.push({ name: u.konto.name, b: u.stand, farbe: '#c3a6e0', aktion: 'data-a="bereich" data-wert="konsum"' });
  const rk = R.ruecklage(z.daten);
  if (rk) teile.push({ name: rk.name || 'Rücklage', b: R.ruecklageStand(z.daten, h), farbe: '#8d9895', aktion: 'data-a="ruecklage"' });
  R.sparratenNormal(z.daten).filter((sp) => R.kontoArt(sp) === 'sparen').forEach((sp) => teile.push({ name: sp.name, b: R.sparStand(sp, h, z.daten), farbe: '#7fb3e8', aktion: `data-a="sparkonto" data-id="${esc(sp.id)}"` }));
  return teile;
}
function gesamtKarte() {
  const t = gesamtGeld();
  if (!t.length) return '';
  const summe = t.reduce((a, x) => a + x.b, 0), plus = t.reduce((a, x) => a + Math.max(0, x.b), 0) || 1;
  const auf = !!z.gesamtAuf;
  return `<section class="karte gesamt-karte"><button class="gesamt-kopf" data-a="gesamt-auf" aria-expanded="${auf}"><span class="label">Dein Geld gesamt</span><b>${vzRund(summe)}</b>${auf ? ICON.hoch : ICON.runter}</button>
    <div class="gesamt-balken">${t.filter((x) => x.b > 0).map((x) => `<span style="flex:${(x.b / plus * 100).toFixed(2)};background:${x.farbe}"></span>`).join('')}</div>
    ${auf ? `<div class="gesamt-liste">${t.map((x) => `<button class="gesamt-zeile" ${x.aktion}><i style="background:${x.farbe}"></i><span>${esc(x.name)}</span><b class="${x.b < 0 ? 'minus-zahl' : ''}">${vzRund(x.b)}</b></button>`).join('')}</div>` : ''}</section>`;
}
function abbuchungenKarte() {
  const h = heute(), v = K.vorschau(z.daten, h);
  const bis = v && v.gehalt ? v.gehalt.datum : null;
  const alle = R.naechsteAbbuchungen(z.daten, h).filter((n) => n.betrag > 0);
  const vorGehalt = bis ? alle.filter((n) => n.datum < bis) : [];
  const liste = (vorGehalt.length >= 3 ? vorGehalt : alle).slice(0, Math.max(4, Math.min(6, vorGehalt.length)));
  const summe = vorGehalt.reduce((a, n) => a + n.betrag, 0);
  const rk = R.ruecklage(z.daten);
  const zeile = (n) => `<button class="ab-zeile" data-a="fixkosten" data-id="${esc(n.fixkosten.id)}"><span class="ab-tag">${kurzTag(n.datum)}<small>${WT[new Date(n.datum + 'T12:00:00').getDay()]}</small></span><span class="ab-n">${esc(n.fixkosten.name)}<small>${esc([n.fixkosten.wieOft === 'monatlich' ? '' : (R.RHYTHMUS_TEXT[n.fixkosten.wieOft] || '') + (rk ? ' · zahlt die Rücklage' : ''), n.verschoben ? `fällig ${kurzTag(n.faellig)}` : ''].filter(Boolean).join(' · '))}</small></span><span class="ab-b minus-zahl">− ${R.euro(n.betrag)}</span></button>`;
  return `<section class="karte ab-karte"><div class="ab-kopf"><span class="label">Nächste Abbuchungen</span>${bis ? `<span class="klein">bis Gehalt: ${R.euroRund(summe)}</span>` : ''}</div>
    ${liste.length ? liste.map(zeile).join('') : '<p class="hinweistext">Keine Fixkosten eingetragen.</p>'}
    <div class="zwei"><button class="knopf" data-a="bereich" data-wert="fixkosten">Alle Fixkosten</button><button class="knopf" data-a="tab" data-wert="versicherung">Versicherungen</button></div></section>`;
}
function konsumKarte() {
  const h = heute(), s = heuteYm();
  const u = R.konsumKonto(z.daten) ? R.konsumUebersicht(z.daten, h) : null;
  const zeilen = budgetLeiste(s, { nurKonsum: u ? true : undefined, nurZeilen: true, immer: true });
  if (!u && !zeilen) return '';
  let gross, klein;
  if (u) {
    gross = u.stand < 0 ? `<span class="minus-zahl">${R.euroRund(-u.stand)} überzogen</span>` : `noch ${R.euroRund(u.stand)}`;
    klein = u.stand > 0 ? `≈ ${R.euroRund(u.proTag)} pro Tag · bis ${kurzTag(u.naechster)}` : `bis ${kurzTag(u.naechster)}`;
  } else {
    const ue = R.budgetUebergang(z.daten, s);
    const rest = [...ue.values()].filter((x) => x.b > 0).reduce((a, x) => a + x.cap - x.drueber, 0);
    gross = rest < 0 ? `<span class="minus-zahl">${R.euroRund(-rest)} drüber</span>` : `noch ${R.euroRund(rest)}`;
    klein = 'in deinen Budgets';
  }
  return `<section class="karte konsum-start"><div class="ks-kopf"><span class="label">${u ? 'Konsum' : 'Budgets'}</span><button class="link-knopf" data-a="bereich" data-wert="konsum">Alle Budgets ›</button></div>
    <div class="ks-zahl">${gross}<small>${klein}</small></div>
    <div class="budget-leiste ohne-rahmen">${zeilen}</div></section>`;
}
function startSeite() {
  const t = monatTeile(z.monat);
  const s = t.s;
  if (s !== heuteYm()) {
    // andere Monate: die Monatsrechnung wie bisher, dazu der Weg zu Einnahmen/Ausgaben/Geldfluss
    return t.nav + t.freiKarte + geldKnoepfe() + `<div class="fab-platz"></div>`;
  }
  const vk = (z.vorschlaege || []).length ? `<button class="karte vorschlag-karte" data-a="vorschlaege"><span class="vk-glocke">🔔</span><span class="mitte"><b>${z.vorschlaege.length === 1 ? '1 Zahlung erkannt' : z.vorschlaege.length + ' Zahlungen erkannt'} <span class="beta">BETA</span></b><span class="klein">Antippen zum Prüfen und Buchen</span></span>${ICON.rechts}</button>` : '';
  const gf = (hinweisAn('gehalt') ? gehaltFrageKarte() : '') + konsumRestKarte() + wochenendKarte() + efFortsetzenKarte();
  const sp = spielraum();
  const spKarte = `<section class="karte spielraum-karte"><div class="label">Spielraum für Extras</div>
    <div class="sp-zahl ${sp.wert < 0 ? 'minus-zahl' : ''}">${sp.wert < 0 ? '− ' : ''}${R.euroRund(Math.abs(sp.wert))}</div>
    <p class="hinweistext">${sp.text}</p>
    ${sp.mitKonto ? '' : '<button class="knopf klein akzent" data-a="kontostand">🏦 Kontostand eintragen</button>'}
    <button class="link-knopf" data-a="ausblick">Was wäre, wenn … und Ausblick ›</button></section>`;
  // v54: „Was wäre, wenn“ → Ausblick, „Dein Geld gesamt“ → Konten, Einnahmen/Ausgaben → Reiter „Geld“
  return t.nav + gf + vk + konsumKarte() + spKarte + abbuchungenKarte() + sicherungKarte() + `<div class="fab-platz"></div>`;
}
function geldKnoepfe() {
  return `<div class="geld-knoepfe"><button class="knopf" data-a="geld" data-wert="ein"><span class="plus-zahl">Einnahmen</span></button><button class="knopf" data-a="geld" data-wert="aus"><span class="minus-zahl">Ausgaben</span></button><button class="knopf" data-a="geld" data-wert="fluss">Geldfluss</button></div>`;
}
// ---------- v48: Seite „Einnahmen · Ausgaben · Geldfluss“ ----------
function geldSeite(ohneFab) {
  const tab = z.geldTab || 'aus', s = z.monat;
  const reiter = `<nav class="umschalter breit geld-reiter" aria-label="Ansicht">${[['ein', 'Einnahmen'], ['aus', 'Ausgaben'], ['fluss', 'Geldfluss']].map(([id, t]) => `<button data-a="geld-tab" data-wert="${id}" aria-pressed="${tab === id}">${t}</button>`).join('')}</nav>
    <p class="hinweistext">${esc(monatsName(s))} ${R.ymTeile(s).jahr}</p>`;
  let inhalt;
  if (tab === 'ein') inhalt = einnahmenTab(s);
  else if (tab === 'fluss') inhalt = geldflussHtml(s) + `<button class="knopf" data-a="gf-mitte">Rechnung des Monats</button>`;
  else inhalt = ausgabenTab(s);
  return reiter + inhalt + '<div class="fab-platz"></div>' + (ohneFab ? '' : fabHtml(tab === 'ein' ? 'einnahmen' : ''));
}
function einnahmenTab(s) {
  const r = R.monatsRechnung(z.daten, s, { vorbei: s < heuteYm() });
  const monate = [];
  for (let i = 5; i >= 0; i--) { const m = R.ymPlus(s, -i); if (m >= z.daten.einstellungen.startMonat) monate.push({ m, b: R.monatsRechnung(z.daten, m, { vorbei: m < heuteYm() }).einkommen }); }
  const max = Math.max(1, ...monate.map((x) => x.b)), schnitt = monate.length ? monate.reduce((a, x) => a + x.b, 0) / monate.length : 0;
  const verlauf = monate.length > 1 ? `<section class="karte"><div class="ab-kopf"><span class="label">Letzte ${monate.length} Monate</span><span class="klein">Ø ${R.euroRund(schnitt)}</span></div>
    <div class="ein-balken">${monate.map((x) => `<div><small>${(x.b / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })}k</small><span style="height:${Math.max(4, x.b / max * 80).toFixed(0)}px"></span><small>${R.MONATE_KURZ[R.ymTeile(x.m).monat - 1]}</small></div>`).join('')}</div></section>` : '';
  return `<section class="karte ring"><div class="label">Einnahmen im ${esc(monatsName(s))}</div><div class="grosszahl plus-zahl">+ ${R.euroRund(r.einkommen)}</div>${r.geplantRein > 0 ? `<p class="hinweistext">dazu + ${R.euroRund(r.geplantRein)} nur geplant</p>` : ''}</section>`
    + einnahmenHtml(s) + verlauf;
}
function ausgabenDaten(s) {
  const h = heute(), bisHeute = s < heuteYm() ? '9999' : h;
  const r = R.monatsRechnung(z.daten, s, { vorbei: s < heuteYm() });
  const zeilen = [];
  for (const b of R.buchungenIm(z.daten, s)) {
    const k = R.kategorie(z.daten, b.kategorieId);
    zeilen.push({ datum: b.zeit.slice(0, 10), zeit: b.zeit, art: 'buchung', b, k, betrag: Number(b.betrag) || 0, name: b.ort || (k ? k.name : 'Ausgabe') });
  }
  let kommt = 0;
  for (const g of r.gruppen.filter((x) => x.art === 'fix')) for (const p of g.posten.filter((x) => x.zaehlt && x.betrag > 0)) {
    const a = R.abbuchungIm(p.fixkosten, s);
    if (a.gebucht > bisHeute) { kommt += p.betrag; continue; }
    zeilen.push({ datum: a.gebucht, zeit: a.gebucht + 'T00:00:00', art: 'fix', f: p.fixkosten, k: g.kategorie, betrag: p.betrag, name: p.fixkosten.name });
  }
  zeilen.sort((a, b) => (a.zeit < b.zeit ? 1 : a.zeit > b.zeit ? -1 : 0));
  return { zeilen, kommt };
}
function ausgabenTab(s) {
  const unter = z.geldUnter || 'ausgegeben';
  const kopf = `<div class="umschalter breit zwei-r"><button data-a="geld-unter" data-wert="ausgegeben" aria-pressed="${unter === 'ausgegeben'}">Ausgegeben</button><button data-a="geld-unter" data-wert="geplant" aria-pressed="${unter === 'geplant'}">Geplant</button></div>`;
  if (unter === 'geplant') return kopf + geplantTab();
  const d = ausgabenDaten(s);
  const summe = d.zeilen.reduce((a, x) => a + x.betrag, 0);
  const jeKat = new Map();
  d.zeilen.forEach((x) => { const id = x.art === 'fix' ? '__fix' : x.k ? x.k.id : '?'; jeKat.set(id, (jeKat.get(id) || 0) + x.betrag); });
  const teile = [...jeKat.entries()].sort((a, b) => b[1] - a[1]).map(([id, b]) => { const k = id === '__fix' ? null : R.kategorie(z.daten, id); return { name: id === '__fix' ? 'Fixkosten' : k ? k.name : 'Unbekannt', b, farbe: id === '__fix' ? '#ef9a8f' : k ? budgetFarbe(k) : '#a0aba8' }; });
  const karte = `<section class="karte ring"><div class="label">Ausgegeben im ${esc(monatsName(s))}</div><div class="grosszahl minus-zahl">− ${R.euroRund(summe)}</div>
    ${d.kommt > 0 ? `<p class="hinweistext">${R.euroRund(d.kommt)} Fixkosten kommen noch</p>` : ''}
    <div class="gesamt-balken">${teile.map((t) => `<span style="flex:${t.b.toFixed(2)};background:${t.farbe}"></span>`).join('')}</div>
    <div class="aus-legende">${teile.slice(0, 8).map((t) => `<span><i style="background:${t.farbe}"></i>${esc(t.name)} ${R.euroRund(t.b)}</span>`).join('')}</div></section>`;
  const f = z.geldFilter || 'alle';
  const chips = [['alle', 'Alle'], ['konsum', 'Budgets'], ['fix', 'Fixkosten']].concat(tagListe().map((t) => ['#' + t, '#' + t]))
    .map(([id, t]) => `<button class="chip" data-a="geld-filter" data-wert="${esc(id)}" aria-pressed="${f === id}">${esc(t)}</button>`).join('');
  return kopf + karte + `<input id="geld-suche" class="eingabe" type="search" enterkeyhint="search" autocomplete="off" placeholder="Suchen: Ort, Notiz, #tag, Betrag" aria-label="Ausgaben durchsuchen" value="${esc(z.geldSuche || '')}">
    <div class="chips">${chips}</div><div id="geld-liste">${ausgabenListe(s)}</div>`;
}
function ausgabenListe(s) {
  const d = ausgabenDaten(s), f = z.geldFilter || 'alle', t = (z.geldSuche || '').trim().toLowerCase();
  const passt = (x) => {
    if (f === 'fix' && x.art !== 'fix') return false;
    if (f === 'konsum' && x.art !== 'buchung') return false;
    if (f.startsWith('#') && !(x.b && (x.b.tags || []).includes(f.slice(1)))) return false;
    if (!t) return true;
    const heu = [x.name, x.k ? x.k.name : '', x.b ? x.b.notiz || '' : '', x.b ? (x.b.tags || []).map((y) => '#' + y).join(' ') : '', String(x.betrag).replace('.', ',')].join(' ').toLowerCase();
    return t.split(',').map((w) => w.trim()).filter(Boolean).some((w) => heu.includes(w));
  };
  const tage = new Map();
  d.zeilen.filter(passt).forEach((x) => { if (!tage.has(x.datum)) tage.set(x.datum, []); tage.get(x.datum).push(x); });
  if (!tage.size) return '<p class="leerzustand">Nichts gefunden.</p>';
  return `<section class="karte liste aus-liste">${[...tage.entries()].map(([tag, l]) => `<div class="aus-tag"><span>${esc(tagMitWoche(tag))}</span><span>− ${R.euro(l.reduce((a, x) => a + x.betrag, 0))}</span></div>`
    + l.map((x) => x.art === 'fix'
      ? `<button class="posten" data-a="fixkosten" data-id="${esc(x.f.id)}"><i class="bl-punkt" style="background:#ef9a8f"></i><span class="t"><span class="n">${esc(x.name)}</span><small>Fixkosten · ${esc(x.k.name)}</small></span><span class="b minus-zahl">− ${R.euro(x.betrag)}</span></button>`
      : `<button class="posten" data-a="buchung" data-id="${esc(x.b.id)}"><i class="bl-punkt" style="background:${x.k ? budgetFarbe(x.k) : '#a0aba8'}"></i><span class="t"><span class="n">${esc(x.name)}</span><small>${esc([x.k ? x.k.name : '', x.b.gesamt ? 'geteilt' : ''].filter(Boolean).join(' · '))}${x.b.tags && x.b.tags.length ? ' · ' + esc(tagsText(x.b)) : ''}</small>${x.b.notiz ? `<small class="notiz">${esc(x.b.notiz)}</small>` : ''}</span><span class="b">${betragHtml(x.b, rausZ(x.betrag))}</span></button>`).join('')).join('')}</section>`;
}
function geplantTab() {
  const pruefung = R.wunschPruefung(z.daten, heuteYm());
  const liste = R.offeneWuensche(z.daten);
  const monate = [...new Set(liste.map((w) => (w.monat && w.monat < heuteYm() ? heuteYm() : w.monat || '')))].sort((a, b) => (!a ? 1 : !b ? -1 : a < b ? -1 : 1));
  const gruppen = monate.map((m) => {
    const ws = liste.filter((w) => (w.monat && w.monat < heuteYm() ? heuteYm() : w.monat || '') === m);
    let kopf;
    if (!m) kopf = '<div class="ab-kopf"><span class="label">Monat noch offen</span></div>';
    else {
      const danach = m === heuteYm() ? spielraum().wert : normalerSpielraum(m);
      kopf = `<div class="ab-kopf"><span class="label">${esc(monatsName(m))} ${R.ymTeile(m).jahr}</span><span class="klein ${danach < 0 ? 'warn-text' : ''}">Spielraum danach ≈ ${vzRund(danach)}</span></div>${danach < 0 && hinweisAn('geplant') ? `<p class="warn-text bl-warn">Es fehlen ≈ ${R.euroRund(-danach)}. Verschieben oder aus dem Sparen nehmen.</p>` : ''}`;
    }
    return `<section class="karte geplant-karte">${kopf}${ws.map((w) => wunschZeile(w, pruefung, m || heuteYm()) + (m ? `<button class="knopf klein leise spaeter-knopf" data-a="wunsch-spaeter" data-id="${esc(w.id)}">1 Monat später</button>` : '')).join('')}</section>`;
  }).join('');
  return (gruppen || '<p class="leerzustand">Nichts geplant.</p>') + `<button class="knopf akzent" data-a="wunsch-neu" data-monat="${heuteYm()}">${ICON.plus} Kauf planen</button>
    <p class="hinweistext">Geplantes geht vom Spielraum auf der Startseite ab. Mit einem Preisbereich (z. B. 250–300) rechnet die App mit dem oberen Wert.</p>`;
}
function geldflussAnsicht() {
  const t = monatTeile(z.monat);
  const s = t.s;
  const vk = (z.vorschlaege || []).length && s === heuteYm() ? `<button class="karte vorschlag-karte" data-a="vorschlaege"><span class="vk-glocke">🔔</span><span class="mitte"><b>${z.vorschlaege.length === 1 ? '1 Zahlung erkannt' : z.vorschlaege.length + ' Zahlungen erkannt'} <span class="beta">BETA</span></b><span class="klein">Antippen zum Prüfen und Buchen</span></span>${ICON.rechts}</button>` : '';
  const gf = s === heuteYm() ? (hinweisAn('gehalt') ? gehaltFrageKarte() : '') + konsumRestKarte() + wochenendKarte() + efFortsetzenKarte() : '';
  const sk = s === heuteYm() ? sicherungKarte() : '';
  return t.nav + geldflussHtml(s) + gf + vk + (s === heuteYm() ? kontenJetzt() : '') + sk
    + `<button class="knopf leise" data-a="startansicht" data-wert="kacheln">Zur Übersicht mit Kacheln</button>
    <button class="knopf leise einstellungen-knopf" data-a="bereich" data-wert="einstellungen">${KACHEL_ICON.zahnrad} Einstellungen und Sicherung</button>
    <div class="fab-platz"></div>`;
}
function gfRechnungHtml(s) {
  const g = gfDaten(s), r = g.r, u = g.summen.uebrig;
  const z1 = (a, b, c, cls, aktion) => `<${aktion ? 'button' : 'div'} class="posten" ${aktion || ''}><span class="t"><span class="n">${esc(a)}</span><small>${esc(b)}</small></span><span class="b ${cls}">${c}</span>${aktion ? PFEIL : ''}</${aktion ? 'button' : 'div'}>`;
  return `<div class="liste">
    ${z1('Rein', r.gehaltWert && r.gehaltWert.geschaetzt ? 'Gehalt geschätzt, dazu weitere Einnahmen' : 'Gehalt und weitere Einnahmen', '+ ' + R.euroRund(r.einkommen), 'plus-zahl', 'data-a="bereich" data-wert="einnahmen"')}
    ${z1('Fixkosten', 'Fixkosten, Budgets vom Girokonto, andere Konten', '− ' + R.euroRund(g.summen.fix), 'minus-zahl', 'data-a="bereich" data-wert="ausgaben"')}
    ${r.mitKonsum ? z1('Aufs Konsumkonto', 'Dauerauftrag und zusätzlich', '− ' + R.euroRund(g.summen.konsum), 'minus-zahl', 'data-a="bereich" data-wert="konsum"') : ''}
    ${z1('Vermögen', 'Rücklage und Sparkonten', '− ' + R.euroRund(g.summen.verm), 'minus-zahl', 'data-a="bereich" data-wert="konten"')}
    ${z1(u >= 0 ? 'Bleibt übrig' : 'Fehlt', 'auf dem Girokonto', `<b>${R.euroRund(Math.abs(u))}</b>`, u >= 0 ? '' : 'minus-zahl')}
  </div>
  ${s === heuteYm() ? '<button class="knopf akzent" data-a="kontostand">🏦 Kontostand und was noch abgeht</button>' : ''}
  <p class="hinweistext">So rechnet „Bleibt übrig“: alles, was reinkommt, minus alles, was vom Girokonto weggeht. Geld auf Spar- und Rücklagenkonten ist nicht weg, es bleibt dein Vermögen.</p>`;
}
function gfTeilHtml(katId, s) {
  const r = R.monatsRechnung(z.daten, s, { vorbei: s < heuteYm() });
  const g = r.gruppen.find((x) => x.art === 'fix' && x.kategorie.id === katId);
  if (!g) return '<p class="hinweistext">Nichts gefunden.</p>';
  const jahr = g.posten.reduce((a, p) => a + p.anteil * 12, 0);
  const zeilen = g.posten.map((p) => `<button class="posten ${p.zaehlt ? '' : 'grau'}" data-a="fixkosten" data-id="${esc(p.fixkosten.id)}" aria-label="${esc(p.fixkosten.name)} ändern"><span class="t"><span class="n">${esc(p.fixkosten.name)}</span><small>${esc(p.wann)}${p.zaehlt ? '' : ' · nicht in diesem Monat'}${p.ausRuecklage ? ' · aus der Rücklage' : ''}${bankText(p.fixkosten, s)}${planText(p.fixkosten, s)}</small></span><span class="b">${betragHtml(p.fixkosten, rausZ(p.betrag))}</span>${PFEIL}</button>`).join('');
  return `<section class="karte gf-summe"><div class="gf-summe-zahl"><b>${R.euroRund(g.summe)}</b><small>im ${esc(monatsName(s))} · ≈ ${R.euroRund(jahr)} im Jahr</small></div>
    <div class="gf-balken">${g.posten.filter((p) => p.zaehlt && p.betrag > 0).map((p, i) => `<span style="flex:${p.betrag};background:${g.farbe || '#ef9a8f'};opacity:${Math.max(0.35, 1 - i * 0.15)}"></span>`).join('')}</div></section>
    <div class="liste">${zeilen}</div>
    <p class="hinweistext">Antippen, um Betrag, Abbuchungstag oder „gilt ab“ zu ändern.</p>`;
}

function breiteKachel(typ, titel, wert, unter, k, zeilen, ziel) {
  const offen = !!k.offen;
  return `<div class="kachel breit-kachel ${offen ? 'offen' : ''}">
      <button class="breit-kopf" data-a="bereich" data-wert="${ziel || typ}" aria-label="${esc(titel)} öffnen">
        <span class="kachel-kopf">${KACHEL_ICON[typ] || ''}<span>${esc(titel)}</span></span>
        <span class="breit-wert"><span class="kachel-wert">${wert}</span><span class="kachel-unter">${unter}</span></span>
      </button>
      <button class="aufklapp" data-a="kachel-auf" data-wert="${esc(k.id)}" aria-expanded="${offen}" aria-label="${offen ? 'Zuklappen' : 'Aufklappen'}">${offen ? ICON.hoch : ICON.runter}</button>
      ${offen ? `<div class="mini-liste">${zeilen}</div>` : ''}
    </div>`;
}

// ---------- Schnell eintragen (＋ unten rechts) ----------
const FAB_ICON = '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
function fabHtml(art) {
  const ziel = { fixkosten: ['fixkosten-neu', 'Fixkosten hinzufügen'], versicherungen: ['vers-neu', 'Versicherung hinzufügen'], schulden: ['schuld-neu', 'Schulden eintragen'], abos: ['abo-neu', 'Abo hinzufügen'], einnahmen: ['eintragen', 'Einnahme eintragen', 'einnahme'], konten: ['eintragen', 'Übertrag eintragen', 'uebertrag'] }[art] || ['eintragen', 'Ausgabe, Einnahme, Übertrag oder Abo eintragen', ''];
  return `<button class="fab" data-a="${ziel[0]}" ${ziel[2] ? `data-wert="${ziel[2]}"` : ''} aria-label="${ziel[1]}">${FAB_ICON}</button>`;
}

// Frei-Karte: jedes Konto mit seinem Namen; ab 4 Konten (ohne Rücklage) nach Art zusammengefasst
const KONTO_PUNKT = { ruecklage: '<i class="punkt streifen"></i>', sparen: '<i class="punkt" style="background:var(--spar)"></i>', extern: '<i class="punkt" style="background:var(--extern)"></i>', konsum: '<i class="punkt" style="background:var(--konsum)"></i>' };
function kontoZeilen(r) {
  const knopf = (art, text, betrag, extra, zurueck = 0) => `<button class="auf-zeile auf-knopf" data-a="bereich" data-wert="${art === 'konsum' ? 'konsum' : 'konten'}" aria-label="${esc(text)}: ${art === 'konsum' ? 'Konsum' : 'Konten'} öffnen"><span class="l">${KONTO_PUNKT[art]}${esc(/\(\d+ Konten\)$/.test(text) ? text : art === 'konsum' ? 'Aufs Konsumkonto' : art === 'extern' ? 'An ' + text : 'Aufs ' + text)}${extra > 0 ? `<small>${R.euroRund(betrag - extra + zurueck)} Dauerauftrag + ${R.euroRund(extra)} zusätzlich</small>` : ''}${zurueck > 0 ? `<small>${R.euroRund(zurueck)} kam zurück</small>` : ''}</span><span class="r ${betrag < 0 ? 'plus-zahl' : 'minus-zahl'}">${betrag < 0 ? '+' : '−'} ${R.euroRund(Math.abs(betrag))}</span></button>`;
  const rk = r.konten.filter((k) => k.art === 'ruecklage');
  const ks = r.konten.filter((k) => k.art === 'konsum' && (k.betrag !== 0 || k.zurueck > 0));
  const andere = r.konten.filter((k) => k.art !== 'ruecklage' && k.art !== 'konsum' && k.betrag > 0);
  let html = rk.map((k) => knopf('ruecklage', k.konto.name || 'Rücklagenkonto', k.betrag, k.extra)).join('')
    + ks.map((k) => knopf('konsum', k.konto.name || 'Konsumkonto', k.betrag, k.extra, k.zurueck)).join('');
  if (andere.length <= 3) return html + andere.map((k) => knopf(k.art, k.konto.name, k.betrag, k.extra)).join('');
  for (const [art, titel] of [['sparen', 'Sparen'], ['extern', 'Andere Konten']]) {
    const l = andere.filter((k) => k.art === art);
    if (!l.length) continue;
    html += knopf(art, l.length === 1 ? l[0].konto.name : `${titel} (${l.length} Konten)`, l.reduce((a, k) => a + k.betrag, 0), l.reduce((a, k) => a + k.extra, 0));
  }
  return html;
}

// ---------- v34: Versicherungen ----------
// v48: Leistungen einer Versicherung: [{ text, ja }] – im Formular als Text, eine pro Zeile, „–“ = nicht dabei
function leistungenZuText(l) { return (l || []).map((x) => (x.ja === false ? '– ' : '') + x.text).join('\n'); }
function leistungenAusText(t) { return String(t || '').split('\n').map((z1) => z1.trim()).filter(Boolean).map((z1) => (/^[-–—]\s*/.test(z1) ? { text: z1.replace(/^[-–—]\s*/, ''), ja: false } : { text: z1.replace(/^[✓+]\s*/, ''), ja: true })).slice(0, 20); }
function istVersicherung(f) { const k = R.kategorie(z.daten, f.kategorieId); return f.kategorieId === 'versicherungen' || !!(k && /versicher/i.test(k.name)); }
function versListe(s) {
  return z.daten.fixkosten.filter(istVersicherung).map((f) => ({ f, laeuft: R.laeuftIm(f, s), proMonat: R.monatsAnteil(f, s) })).sort((a, b) => b.proMonat - a.proMonat);
}
// v48: Kündigen-bis = nächste Fälligkeit minus Kündigungsfrist (bei jährlichen Verträgen meist der Ablauf); nur ein Anhalt
const FRIST_TAGE = { '2w': 14, '1m': 30, '3m': 91 };
function kuendigenBis(f) {
  if (!f.kuendigungsfrist || !FRIST_TAGE[f.kuendigungsfrist] || f.endetAm) return null;
  const n = R.naechsteAbbuchungen({ fixkosten: [f] }, heute())[0]; if (!n) return null;
  const d = new Date(n.faellig + 'T12:00:00'); d.setDate(d.getDate() - FRIST_TAGE[f.kuendigungsfrist]);
  const bis = R.datumText ? R.datumText(d) : d.toISOString().slice(0, 10);
  const tage = Math.round((d - new Date(heute() + 'T12:00:00')) / 864e5);
  return tage < 0 ? null : { bis, tage };
}
const POLICE_H = { esc, euro: (x) => R.euro(x), kurz: (d) => (d ? `${Number(d.slice(8, 10))}. ${R.MONATE_KURZ[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '') };
function versicherungenHtml(s) {
  const alle = versListe(s);
  const laufend = alle.filter((x) => x.laeuft), vorbei = alle.filter((x) => !x.laeuft);
  const monat = laufend.reduce((a, x) => a + x.proMonat, 0);
  const monatlichAb = laufend.filter((x) => x.f.wieOft === 'monatlich').reduce((a, x) => a + x.proMonat, 0);
  const frist = { '2w': '2 Wochen', '1m': '1 Monat', '3m': '3 Monate' };
  const zeile = (x) => {
    const f = x.f;
    const n = R.naechsteAbbuchungen({ fixkosten: [f] }, heute())[0];
    const kb = x.laeuft ? kuendigenBis(f) : null;
    const info = [R.rhythmusBeschreibung(f), n ? `nächste ${WT[new Date(n.datum + 'T12:00:00').getDay()]} ${Number(n.datum.slice(8))}. ${R.MONATE_KURZ[Number(n.datum.slice(5, 7)) - 1]}${n.datum.slice(0, 4) !== heute().slice(0, 4) ? ' ' + n.datum.slice(0, 4) : ''}` : '', f.kuendigungsfrist && frist[f.kuendigungsfrist] ? 'Kündigungsfrist ' + frist[f.kuendigungsfrist] : ''].filter(Boolean).join(' · ');
    const einmal = f.wieOft !== 'monatlich' && n ? `<small class="pro">${rausSatz(n.betrag)} ${esc(R.RHYTHMUS_TEXT[f.wieOft] || '')}</small>` : `<small class="pro">pro Monat</small>`;
    const leist = (f.leistungen || []).length ? `<ul class="leist">${f.leistungen.map((l) => `<li class="${l.ja === false ? 'nein' : 'ja'}"><i>${l.ja === false ? '–' : '✓'}</i>${esc(l.text)}</li>`).join('')}</ul>`
      : x.laeuft ? `<button class="knopf klein leise leist-dazu" data-a="fixkosten" data-id="${esc(f.id)}">Leistungen eintragen</button>` : '';
    return `<div class="vers-block"><button class="posten ${x.laeuft ? '' : 'grau'}" data-a="fixkosten" data-id="${esc(f.id)}" aria-label="${esc(f.name)} bearbeiten"><span class="t"><span class="n">${esc(f.name)}</span><small>${esc(info)}${planText(f, s)}</small>${kb ? `<small class="${kb.tage <= 42 && hinweisAn('kuendigung') ? 'warn' : ''}">Kündigen bis ${esc(kurzTag(kb.bis))}${kb.tage <= 42 ? ` (in ${kb.tage} Tagen)` : ''}</small>` : ''}${geteiltHtml(f)}</span><span class="b">${f.offen ? betragHtml(f) : `<span class="minus-zahl">${f.wieOft === 'monatlich' ? '' : '≈ '}− ${R.euro(Math.round(x.proMonat * 100) / 100)}</span>${f.wieOft === 'monatlich' ? einmal : '<small class="pro">pro Monat</small>' + einmal}`}</span>${PFEIL}</button>${leist}</div>`;
  };
  return `${P.policenListeHtml(z.daten, heute(), POLICE_H)}<section class="karte ring abo-kopf">
      <div class="label">Versicherungen kosten dich pro Monat</div>
      <div class="grosszahl" style="font-size:var(--t-zahl-xl)"><span class="minus-zahl">≈ − ${R.euroRund(monat)}</span></div>
      <div class="hinweistext">${rausSatz(monat * 12, true)} im Jahr · ${laufend.length === 1 ? '1 Vertrag' : laufend.length + ' Verträge'}${monatlichAb > 0 ? ` · davon jeden Monat abgebucht: ${R.euroRund(monatlichAb)}` : ''}${R.ruecklage(z.daten) ? ' · jährliche zahlt das Rücklagenkonto' : ''}</div>
    </section>
    <section class="karte liste">${laufend.length ? laufend.map(zeile).join('') : '<div class="leer-zeile" style="border:0">Noch keine Versicherungen. Mit ＋ unten rechts eine anlegen.</div>'}
      ${vorbei.length ? `<div class="unterkopf">Beendet</div>${vorbei.map(zeile).join('')}` : ''}
    </section>
    <p class="hinweistext">Hier stehen alle Fixkosten der Kategorie „Versicherungen“. Antippen = ändern, Leistungen und Kündigungsfrist eintragen. „Kündigen bis“ ist ein Anhalt aus der nächsten Fälligkeit, maßgeblich ist dein Vertrag.</p>`;
}
// ---------- v48: Seite Fixkosten ----------
function fixkostenSeite() {
  const h = heute(), s = heuteYm();
  const laufend = z.daten.fixkosten.filter((f) => R.laeuftIm(f, s) && !R.pausiertIm?.(f, s));
  const proMonat = laufend.reduce((a, f) => a + R.monatsAnteil(f, s), 0);
  const fest = laufend.filter((f) => f.wieOft === 'monatlich').reduce((a, f) => a + R.monatsAnteil(f, s), 0);
  const anz = laufend.filter((f) => f.wieOft === 'monatlich').length;
  const monate = []; for (let i = 0; i < 12; i++) { const m = R.ymPlus(s, i); monate.push({ m, b: z.daten.fixkosten.filter((f) => R.laeuftIm(f, m) && R.wirdAbgebuchtIm(f, m)).reduce((a, f) => a + R.eigenerBetrag(f, m), 0) }); }
  const max = Math.max(1, ...monate.map((x) => x.b)), schnitt = monate.reduce((a, x) => a + x.b, 0) / 12;
  const teuer = monate.filter((x) => x.b > schnitt * 1.15).sort((a, b) => b.b - a.b).slice(0, 3);
  const kopf = `<section class="karte ring"><div class="label">Fixkosten kosten dich pro Monat</div>
    <div class="grosszahl minus-zahl">≈ − ${R.euroRund(proMonat)}</div>
    <div class="fk-teile"><span>Jeden Monat fest (${anz})</span><b>${R.euroRund(fest)}</b><span>Jährliche und vierteljährliche, auf den Monat umgerechnet (${laufend.length - anz})</span><b>${R.euroRund(proMonat - fest)}</b><span>Im Jahr</span><b>${R.euroRund(proMonat * 12)}</b></div>
    <div class="label" style="margin-top:10px">Was wirklich abgebucht wird</div>
    <div class="fk-monate">${monate.map((x) => `<div><span style="height:${Math.max(3, x.b / max * 64).toFixed(0)}px" class="${x.b > schnitt * 1.15 ? 'teuer' : ''}"></span><small>${R.MONATE_KURZ[R.ymTeile(x.m).monat - 1].slice(0, 1)}</small></div>`).join('')}</div>
    ${teuer.length ? `<p class="hinweistext">Teure Monate: ${teuer.map((x) => `${R.MONATE_LANG[R.ymTeile(x.m).monat - 1]} ${R.euroRund(x.b)}`).join(', ')}.${R.ruecklage(z.daten) ? ' Die Rücklage fängt die jährlichen Posten ab.' : ''}</p>` : ''}</section>`;
  const sort = z.fkSort || 'datum';
  const reiter = `<div class="umschalter breit zwei-r"><button data-a="fk-sort" data-wert="datum" aria-pressed="${sort === 'datum'}">Nach Datum</button><button data-a="fk-sort" data-wert="kosten" aria-pressed="${sort === 'kosten'}">Nach Kosten pro Monat</button></div>`;
  const posten = (f, datum, betrag, fertig, extra) => `<button class="posten ${fertig ? 'grau' : ''}" data-a="fixkosten" data-id="${esc(f.id)}"><span class="ab-tag">${kurzTag(datum)}<small>${WT[new Date(datum + 'T12:00:00').getDay()]}</small></span><span class="t"><span class="n">${esc(f.name)}</span><small>${esc(fertig ? 'abgebucht' : extra || R.rhythmusBeschreibung(f))}</small></span><span class="b"><span class="minus-zahl">− ${R.euro(betrag)}</span>${f.wieOft !== 'monatlich' ? `<small class="pro">≈ ${R.euro(Math.round(R.monatsAnteil(f, s) * 100) / 100)} / Monat</small>` : ''}</span></button>`;
  let liste = '';
  if (sort === 'datum') {
    const eintraege = [];
    for (let i = 0; i < 12; i++) {
      const m = R.ymPlus(s, i);
      for (const f of z.daten.fixkosten) {
        if (!R.laeuftIm(f, m) || !R.wirdAbgebuchtIm(f, m) || (i >= 2 && f.wieOft === 'monatlich')) continue;
        const a = R.abbuchungIm(f, m); const b = R.eigenerBetrag(f, m); if (!(b > 0)) continue;
        eintraege.push({ f, m, datum: a.gebucht, faellig: a.faellig, b, fertig: a.gebucht < h, gruppe: i === 0 ? monatsName(m) : i === 1 ? monatsName(m) : 'Später im Jahr' });
      }
    }
    eintraege.sort((x, y) => (x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : 0));
    const gruppen = [...new Set(eintraege.map((x) => x.gruppe))];
    liste = gruppen.map((g) => `<div class="aus-tag"><span>${esc(g)}</span><span>− ${R.euroRund(eintraege.filter((x) => x.gruppe === g).reduce((a, x) => a + x.b, 0))}</span></div>` + eintraege.filter((x) => x.gruppe === g).map((x) => posten(x.f, x.datum, x.b, x.fertig, x.datum !== x.faellig ? `${R.rhythmusBeschreibung(x.f)} · fällig ${kurzTag(x.faellig)}` : '')).join('')).join('');
  } else {
    const l = laufend.map((f) => ({ f, m: R.monatsAnteil(f, s) })).sort((a, b) => b.m - a.m), mx = Math.max(1, ...l.map((x) => x.m));
    liste = l.map((x) => `<button class="posten" data-a="fixkosten" data-id="${esc(x.f.id)}"><span class="t"><span class="n">${esc(x.f.name)}</span><small>${esc(R.rhythmusBeschreibung(x.f))}</small><span class="mini"><span style="width:${(x.m / mx * 100).toFixed(1)}%;background:var(--fehler)"></span></span></span><span class="b minus-zahl">${x.f.wieOft === 'monatlich' ? '' : '≈ '}− ${R.euro(Math.round(x.m * 100) / 100)}</span></button>`).join('');
  }
  return kopf + reiter + `<section class="karte liste">${liste || '<div class="leer-zeile" style="border:0">Noch keine Fixkosten.</div>'}</section>`;
}
function schuldenHtml() {
  const alle = z.daten.schulden || [];
  const offen = alle.filter((x) => R.schuldOffen(x) > 0.004), fertig = alle.filter((x) => R.schuldOffen(x) <= 0.004);
  const summe = R.schuldenOffen(z.daten);
  const r = R.monatsRechnung(z.daten, heuteYm());
  const zeile = (x) => {
    const o = R.schuldOffen(x), g = R.schuldGesamt(x);
    const anteil = g > 0 ? Math.min(1, Math.max(0, (g - o) / g)) : 1;
    const seit = x.datum ? 'seit ' + new Date(x.datum + 'T12:00:00').toLocaleDateString('de-DE', { month: 'short', year: 'numeric' }) : '';
    return `<button class="posten" data-a="schuld" data-id="${esc(x.id)}" aria-label="${esc(x.name)} öffnen"><span class="t"><span class="n">${esc(x.name)}</span><small>${esc([o > 0.004 ? `${R.euro(g - o)} von ${R.euro(g)} zurückgezahlt` : `alles zurückgezahlt (${R.euro(g)})`, seit, x.notiz || ''].filter(Boolean).join(' · '))}</small><span class="mini schuld-mini"><span style="width:${(anteil * 100).toFixed(1)}%"></span></span></span><span class="b">${o > 0.004 ? `<span class="minus-zahl">− ${R.euro(o)}</span><small class="pro">offen</small>` : '<small class="pro">✓ erledigt</small>'}</span>${PFEIL}</button>`;
  };
  return `<section class="karte ring abo-kopf">
      <div class="label">Schulden offen</div>
      <div class="grosszahl" style="font-size:var(--t-zahl-xl)">${summe > 0 ? `<span class="minus-zahl">− ${R.euroRund(summe)}</span>` : '0 €'}</div>
      <div class="hinweistext">${offen.length ? `bei ${offen.length === 1 ? '1 Person' : offen.length + ' Personen'} · ` : ''}Frei im ${esc(monatsName(heuteYm()))}: ${r.frei < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(r.frei))} – zur Orientierung, ob gerade Geld zum Zurückzahlen da ist</div>
    </section>
    <section class="karte liste">${offen.length ? offen.map(zeile).join('') : '<div class="leer-zeile" style="border:0">Keine offenen Schulden. Mit ＋ unten rechts eintragen.</div>'}
      ${fertig.length ? `<div class="unterkopf">Erledigt</div>${fertig.map(zeile).join('')}` : ''}
    </section>
    <p class="hinweistext">Schulden und Rückzahlungen stehen nur hier. Sie ändern „Bleibt übrig“, Budgets und Konten nicht.</p>`;
}

// ---------- Abos ----------
// Abo = Schalter „Ist ein Abo“ oder Kategorie „Handy und Abos“ (Wunsch Jan, v42)
const istAboPosten = (f) => !!f.abo || f.kategorieId === 'abos';
function aboListe(s) {
  return z.daten.fixkosten.filter(istAboPosten).map((f) => {
    const laeuft = R.laeuftIm(f, s);
    const kat = R.kategorie(z.daten, f.kategorieId);
    return { f, kat, laeuft, proMonat: R.monatsAnteil(f, s), endet: f.endetAm || null, pause: R.pauseInfo(f, s) };
  }).sort((a, b) => b.proMonat - a.proMonat);
}
function abosHtml(s) {
  const alle = aboListe(s);
  const laufend = alle.filter((x) => x.laeuft && !x.endet);
  const gekuendigt = alle.filter((x) => x.laeuft && x.endet);
  const vorbei = alle.filter((x) => !x.laeuft);
  const zaehlt = alle.filter((x) => x.laeuft && !(x.pause && x.pause.jetzt));
  const monat = zaehlt.reduce((a, x) => a + x.proMonat, 0);
  const zwecke = Object.entries(R.ABO_ZWECK).map(([k, t]) => ({ t, summe: zaehlt.filter((x) => x.f.zweck === k).reduce((a, x) => a + x.proMonat, 0) })).filter((x) => x.summe > 0);
  const ohne = zaehlt.filter((x) => !x.f.zweck).reduce((a, x) => a + x.proMonat, 0);
  const zweckZeile = zwecke.length ? `<div class="hinweistext">${zwecke.map((x) => esc(x.t) + ' − ' + R.euroRund(x.summe)).concat(ohne > 0 ? ['ohne Zuordnung − ' + R.euroRund(ohne)] : []).join(' · ')}</div>` : '';
  const frist = { '2w': '2 Wochen', '1m': '1 Monat', '3m': '3 Monate' };
  const zeile = (x) => {
    const f = x.f;
    const naechste = R.naechsteAbbuchungen({ fixkosten: [f] }, heute())[0];
    const info = [R.rhythmusBeschreibung(f).replace(/ · .*/, ''), naechste ? 'nächste am ' + Number(naechste.datum.slice(8)) + '. ' + R.MONATE_KURZ[R.ymTeile(R.ymAus(naechste.datum)).monat - 1] : '',
      x.pause ? (x.pause.jetzt ? 'pausiert bis ' : 'Pause ab ' + monatJahr(x.pause.von, true) + ' bis ') + monatJahr(x.pause.bis, true) : '', f.zweck && R.ABO_ZWECK[f.zweck] ? R.ABO_ZWECK[f.zweck] : '',
      x.endet ? 'endet ' + new Date(x.endet + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' }) : '', f.kuendigungsfrist && frist[f.kuendigungsfrist] ? 'Kündigungsfrist ' + frist[f.kuendigungsfrist] : ''].filter(Boolean).join(' · ');
    return `<button class="posten ${x.laeuft ? '' : 'grau'}" data-a="fixkosten" data-id="${esc(f.id)}" aria-label="${esc(f.name)} bearbeiten"><span class="t"><span class="n">${esc((x.kat && x.kat.emoji ? x.kat.emoji + ' ' : '') + f.name)}</span><small>${esc(info)}</small></span><span class="b">${f.offen ? betragHtml(f) : `<span class="minus-zahl">− ${R.euro(Math.round(x.proMonat * 100) / 100)}</span><small class="pro">${f.wieOft === 'monatlich' ? 'pro Monat' : '≈ pro Monat'}</small>`}</span>${PFEIL}</button>`;
  };
  return `<section class="karte ring abo-kopf">
      <div class="label">Abos zusammen</div>
      <div class="grosszahl" style="font-size:var(--t-zahl-xl)"><span class="minus-zahl">− ${R.euroRund(monat)}</span><small style="font-size:var(--t-text);color:var(--gedaempft)"> pro Monat</small></div>
      <div class="hinweistext">${rausSatz(monat * 12, true)} im Jahr · ${laufend.length} laufend${gekuendigt.length ? ` · ${gekuendigt.length} gekündigt` : ''}${alle.some((x) => x.pause && x.pause.jetzt) ? ' · pausierte zählen nicht mit' : ''}</div>
      ${zweckZeile}
    </section>
    <section class="karte liste">${laufend.length ? laufend.map(zeile).join('') : '<div class="leer-zeile" style="border:0">Noch keine Abos. Mit ＋ unten rechts eins anlegen.</div>'}
      ${gekuendigt.length ? `<div class="unterkopf">Gekündigt, läuft noch</div>${gekuendigt.map(zeile).join('')}` : ''}
      ${vorbei.length ? `<div class="unterkopf">Beendet</div>${vorbei.map(zeile).join('')}` : ''}
    </section>
    <p class="hinweistext">Neues Abo: ＋ unten rechts. Gekündigt? Abo antippen → „Mehr“ → „Endet am“ eintragen. Ab dann zählt es nicht mehr.</p>`;
}

const BEREICH_TITEL = { fixkosten: 'Fixkosten', versicherungen: 'Versicherungen', schulden: 'Schulden', konsum: 'Konsum', ausgaben: 'Ausgaben', konten: 'Konten', einnahmen: 'Einnahmen', geplant: 'Geplante Ausgaben', abos: 'Abos', einstellungen: 'Einstellungen' };
function bereichHtml(eb) {
  const t = monatTeile(z.monat);
  const kopf = `<p class="hinweistext">${esc(monatsName(z.monat))} ${R.ymTeile(z.monat).jahr}</p>`;
  let inhalt = '';
  if (eb.typ === 'konsum') return seite('Konsum', konsumSeite());
  if (eb.typ === 'ausgaben') inhalt = t.liste;
  else if (eb.typ === 'konten') inhalt = eingangKarte() + (t.konten || '<div class="leerzustand">Noch kein Konto eingerichtet.</div>');
  else if (eb.typ === 'einnahmen') inhalt = t.einnahmenKarte;
  else if (eb.typ === 'abos') inhalt = abosHtml(z.monat);
  else if (eb.typ === 'versicherungen') inhalt = versicherungenHtml(z.monat);
  else if (eb.typ === 'fixkosten') inhalt = fixkostenSeite();
  else if (eb.typ === 'schulden') inhalt = schuldenHtml();
  else if (eb.typ === 'geplant') inhalt = t.s >= heuteYm() ? t.geplantKarte : '<div class="leerzustand">Für vergangene Monate lässt sich nichts mehr planen.</div>';
  else inhalt = erkennungKarte() + t.sicherung;
  if (eb.typ === 'konten') {
    inhalt += `${t.rk || t.konten.includes('hinweis-karte') ? '' : '<button class="knopf akzent" data-a="ruecklage">' + ICON.plus + ' Rücklagenkonto einrichten</button>'}<button class="knopf akzent" data-a="sparkonto">${ICON.plus} Konto anlegen</button>`;
  }
  return seite(BEREICH_TITEL[eb.typ], kopf + inhalt + (eb.typ === 'einstellungen' ? '' : '<div class="fab-platz"></div>' + fabHtml(eb.typ)));
}

// ---------- Ausgabenliste ----------
const PFEIL = '<svg class="pfeil" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#b7c1be" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
const STIFT_KLEIN = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#b7c1be" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const mitEmoji = (k) => (k && k.emoji ? k.emoji + ' ' : '');

// v33: „· ab Jan: 395 €“, wenn eine Änderung nach dem Monat s geplant ist
// v33: Fällt der Termin aufs Wochenende oder einen Bank-Feiertag: „· gebucht Mo 3.“
const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
function bankText(f, s) {
  const a = R.abbuchungIm(f, s); if (a.gebucht === a.faellig) return '';
  return esc(` · Bank bucht erst ${WT[new Date(a.gebucht + 'T12:00:00').getDay()]} ${Number(a.gebucht.slice(8))}.${R.ymAus(a.gebucht) !== s ? ' ' + R.MONATE_KURZ[Number(a.gebucht.slice(5, 7)) - 1] : ''}`);
}
function planText(f, s) { const p = R.geplanteAenderung(f, s); return p ? esc(` · ab ${R.MONATE_KURZ[R.ymTeile(p.ab).monat - 1]}: ${R.euro(p.betrag)}`) : ''; }
function ausgabenHtml(r, s) {
  const kurz = R.MONATE_KURZ[R.ymTeile(s).monat - 1];
  const proMonat = !!z.daten.einstellungen.ansichtProMonat;
  const neu = `<div class="zwei"><button class="knopf akzent" data-a="fixkosten-neu">${ICON.plus} Fixkosten</button><button class="knopf akzent" data-a="budget-neu">${ICON.plus} Budget</button></div>
    <button class="knopf leise" data-a="kategorie-neu">${ICON.plus} Neue Kategorie für Fixkosten</button>`;
  const naechsteFaelligkeit = (f) => {
    const m = R.abbuchungsMonate(f).find((x) => x > R.ymTeile(s).monat) || R.abbuchungsMonate(f)[0];
    return R.MONATE_KURZ[m - 1];
  };
  const fixZeile = (p) => p.faellig
    ? `<button class="posten" data-a="fixkosten" data-id="${esc(p.fixkosten.id)}" aria-label="${esc(p.fixkosten.name)} bearbeiten"><span class="t"><span class="n">${esc(p.fixkosten.name)}</span><small>${esc(p.wann)}${bankText(p.fixkosten, s)}${planText(p.fixkosten, s)}</small>${geteiltHtml(p.fixkosten)}</span><span class="b">${betragHtml(p.fixkosten, rausZ(p.betrag))}</span>${PFEIL}</button>`
    : `<button class="posten grau" data-a="fixkosten" data-id="${esc(p.fixkosten.id)}" aria-label="${esc(p.fixkosten.name)} bearbeiten"><span class="t"><span class="n">${esc(p.fixkosten.name)}</span><small>im ${naechsteFaelligkeit(p.fixkosten)} · ${esc(R.RHYTHMUS_TEXT[p.fixkosten.wieOft] || '')}</small></span><span class="b">${betragHtml(p.fixkosten, rausZ(p.betrag))}</span>${PFEIL}</button>`;
  const rkZeile = (p) => `<button class="posten grau" data-a="fixkosten" data-id="${esc(p.fixkosten.id)}" aria-label="${esc(p.fixkosten.name)} bearbeiten"><span class="t"><span class="n">${esc(p.fixkosten.name)}</span><small>${p.faellig ? `diesen Monat am ${R.abbuchungsTag(p.fixkosten, s)}. · aus der Rücklage` : `im ${naechsteFaelligkeit(p.fixkosten)} · ${esc(R.RHYTHMUS_TEXT[p.fixkosten.wieOft] || '')}`}${p.faellig ? bankText(p.fixkosten, s) : ''}${planText(p.fixkosten, s)}</small></span><span class="b">${betragHtml(p.fixkosten, rausZ(p.betrag))}</span>${PFEIL}</button>`;
  const budgetZeile = (p) => {
    const pct = p.budget > 0 ? Math.min(100, p.ausgegeben / p.budget * 100) : 0;
    const ueber = p.budget > 0 && p.ausgegeben > p.budget;
    const unter = p.budget > 0 ? (ueber ? `${R.euro(p.ausgegeben - p.budget)} mehr als geplant` : `${rausSatz(p.ausgegeben)} ausgegeben · noch ${R.euro(p.budget - p.ausgegeben)}`) : `${rausSatz(p.ausgegeben)} ausgegeben · ohne Budget`;
    return `<button class="posten budget" data-a="budget" data-id="${esc(p.kategorie.id)}" aria-label="${esc(p.kategorie.name)} bearbeiten"><span class="t"><span class="n">${esc(mitEmoji(p.kategorie) + p.kategorie.name)}</span><small class="${ueber ? 'warn' : ''}">${unter}</small>${p.budget > 0 ? `<span class="mini"><span style="width:${pct.toFixed(1)}%${ueber ? ';background:var(--fehler)' : ''}"></span></span>` : ''}</span><span class="b">${betragHtml(p.fixkosten, rausZ(p.konsum ? p.ausgegeben : p.betrag))}</span>${PFEIL}</button>`;
  };

  // Ansicht „pro Monat gerechnet“: jede Fixkoste mit ihrem Monatsanteil, Jahresbetrag darunter
  const proMonatZeile = (p) => {
    const f = p.fixkosten;
    const jahr = p.anteil * 12;
    const monate = R.abbuchungsMonate(f).map((m) => R.MONATE_KURZ[m - 1]).join(', ');
    const info = f.wieOft === 'monatlich' ? esc(p.wann)
      : f.wieOft === 'jaehrlich' ? `${rausSatz(p.betrag)} einmal im Jahr · im ${monate}`
      : `${rausSatz(p.betrag)} ${esc(R.RHYTHMUS_TEXT[f.wieOft])} (${monate}) · ${rausSatz(Math.round(jahr))} im Jahr`;
    return `<button class="posten" data-a="fixkosten" data-id="${esc(f.id)}" aria-label="${esc(f.name)} bearbeiten"><span class="t"><span class="n">${esc(f.name)}</span><small>${info}</small>${geteiltHtml(f)}</span><span class="b">${betragHtml(f, rausZ(Math.round(p.anteil * 100) / 100, false, f.wieOft === 'monatlich' ? '' : '≈ '))}</span>${PFEIL}</button>`;
  };

  const karten = r.gruppen.map((gr) => {
    if (proMonat && gr.art !== 'budget') {
      const k = gr.kategorie;
      const monat = gr.posten.reduce((a, p) => a + p.anteil, 0);
      const zeichen = k && k.emoji ? `<span class="kat-zeichen" aria-hidden="true">${esc(k.emoji)}</span>` : '<i class="kat-farbe" aria-hidden="true"></i>';
      return `<section class="kat-karte" style="--kat:${gr.farbe}">
        <button class="kat-kopf" data-a="kategorie" data-id="${esc(k.id)}" aria-label="Kategorie ${esc(gr.name)} bearbeiten">${zeichen}<span class="kat-titel"><b>${esc(gr.name)} ${STIFT_KLEIN}</b><small>${rausSatz(monat * 12, true)} im Jahr</small></span><span class="kat-summe">${rausZ(monat, true, '≈ ')}</span></button>
        ${gr.posten.map(proMonatZeile).join('')}${!gr.posten.length ? '<div class="leer-zeile">Noch nichts eingetragen</div>' : ''}</section>`;
    }
    const faellig = gr.posten.filter((p) => p.zaehlt);
    const ausRk = gr.posten.filter((p) => p.ausRuecklage);
    const spaeter = gr.posten.filter((p) => !p.faellig && !p.ausRuecklage);
    if (gr.konsum) {
      return `<section class="kat-karte" style="--kat:${gr.farbe}">
        <button class="kat-kopf" data-a="bereich" data-wert="konsum" aria-label="Konsum öffnen"><i class="kat-farbe" aria-hidden="true"></i><span class="kat-titel"><b>Konsum</b><small>vom ${esc(gr.name)} · zählt nicht in „Bleibt übrig“</small></span><span class="kat-summe">${rausZ(gr.ausgegeben)}</span></button>
        ${gr.posten.map(budgetZeile).join('')}</section>`;
    }
    const zeilen = gr.art === 'budget' ? gr.posten.map(budgetZeile).join('') : faellig.map(fixZeile).join('');
    const spaeterHtml = (ausRk.length ? `<div class="unterkopf">Aus dem Rücklagenkonto bezahlt</div>${ausRk.map(rkZeile).join('')}` : '')
      + (spaeter.length ? `<div class="unterkopf">Nicht im ${kurz}</div>${spaeter.map(fixZeile).join('')}` : '');
    const leer = !gr.posten.length ? '<div class="leer-zeile">Noch nichts eingetragen</div>' : '';
    const unter = gr.art === 'budget' ? 'Ausgaben, die du einträgst' : (faellig.length ? `${faellig.length} Abbuchung${faellig.length > 1 ? 'en' : ''} im ${kurz}` : `keine Abbuchung im ${kurz}`);
    const k = gr.kategorie;
    const zeichen = k && k.emoji ? `<span class="kat-zeichen" aria-hidden="true">${esc(k.emoji)}</span>` : '<i class="kat-farbe" aria-hidden="true"></i>';
    const kopfAktion = gr.art === 'budget' ? 'data-a="budgets-farbe"' : `data-a="kategorie" data-id="${esc(k.id)}"`;
    return `<section class="kat-karte" style="--kat:${gr.farbe}">
      <button class="kat-kopf" ${kopfAktion} aria-label="Kategorie ${esc(gr.name)} bearbeiten">${zeichen}<span class="kat-titel"><b>${esc(gr.name)} ${STIFT_KLEIN}</b><small>${unter}</small></span><span class="kat-summe">${rausZ(gr.summe)}</span></button>
      ${zeilen}${spaeterHtml}${leer}</section>`;
  }).join('');

  const wahl = `<div class="ansicht-wahl" role="group" aria-label="Darstellung der Fixkosten">
    <button data-a="ansicht-pro-monat" data-wert="0" aria-pressed="${!proMonat}">Im ${kurz} abgebucht</button>
    <button data-a="ansicht-pro-monat" data-wert="1" aria-pressed="${proMonat}">Auf einen Monat umgerechnet</button></div>`;
  const fixMonat = r.gruppen.filter((g) => g.art !== 'budget').reduce((a, g) => a + g.posten.reduce((b, p) => b + p.anteil, 0), 0);
  const summe = proMonat ? `<div class="pro-monat-summe">Fixkosten zusammen <b>${rausZ(fixMonat, true, '≈ ')}</b> pro Monat · ${rausSatz(fixMonat * 12, true)} im Jahr</div>` : '';
  const titel = `<div class="abschnitt-kopf"><span class="label">Ausgaben${proMonat ? '' : ' im ' + esc(monatsName(s))}</span><span class="klein">Antippen zum Bearbeiten</span></div>`;
  const aw = `<button class="karte aw-start" data-a="auswertung"><span class="aw-symbol" aria-hidden="true">📊</span><span class="mitte"><b>Auswertung</b><span class="klein">Schnitt pro Monat, passt das Budget, wo geht das Geld hin</span></span>${PFEIL}</button>`;
  return `<div class="ausgaben">${aw}${titel}${wahl}${summe}${karten}${neu}</div>`;
}

function jahrAnsicht() {
  const ab = R.ymPlus(heuteYm(), 1);
  const monate = R.jahresUeberblick(z.daten, ab);
  const max = Math.max(1, ...monate.map((m) => m.summe));
  const zeilen = monate.map((m) => {
    const teile = m.teile.filter((t) => t.summe > 0).map((t) => `<span style="width:${(t.summe / max * 100).toFixed(1)}%;background:${t.kategorie.farbe}"></span>`).join('');
    const rk = !!R.ruecklage(z.daten);
    // Jahr kompakt (v21): pro Monat höchstens eine kurze Zeile mit Kennzeichen; Einzelheiten im Monat (antippen)
    const zus = m.zusaetzlich.reduce((a, x) => a + x.betrag, 0);
    const wuensche = R.offeneWuensche(z.daten).filter((w) => w.monat === m.monat);
    const rein = weitereEinnahmen().filter((e) => e.wieOft === 'einmalig' && R.einnahmeAktivIm(e, m.monat));
    const marken = [
      zus > 0 ? `<span class="marke ${rk ? '' : 'warn'}" title="${esc(m.zusaetzlich.map((x) => x.text).join(' · '))}">${rk ? '↺' : '!'} ${rk ? rausSatz(zus, true) : R.euroRund(zus)} ${rk ? 'aus Rücklage' : 'extra fällig'}</span>` : '',
      wuensche.length ? `<span class="marke geplant">● ${wuensche.length === 1 ? esc(wuensche[0].name) : wuensche.length + ' geplant'}</span>` : '',
      rein.length ? `<span class="marke rein">+ ${R.euroRund(rein.reduce((a, e) => a + (Number(e.betrag) || 0), 0))}</span>` : ''
    ].filter(Boolean).join('');
    const extra = marken ? `<span class="marken">${marken}</span>` : '';
    const jahr = R.ymTeile(m.monat).monat === 1 ? ` ${R.ymTeile(m.monat).jahr}` : '';
    return `<button class="jahr-zeile ${m.zusaetzlich.length ? 'gross' : ''}" data-a="zu-monat" data-wert="${m.monat}" aria-label="${esc(R.MONATE_LANG[R.ymTeile(m.monat).monat - 1] + jahr)}: ${R.euroRund(m.summe)}${m.zusaetzlich.length ? ', zusätzlich ' + esc(m.zusaetzlich.map((x) => x.text).join(', ')) : ''}">
      <span class="mon">${m.name}</span><span class="mitte"><span class="jahr-balken">${teile}</span>${extra}</span><span class="summe">${m.summe > 0 ? rausZ(m.summe, true) : R.euroRund(0)}</span></button>`;
  }).join('');
  const legende = fixKats().map((k) => `<span><i class="punkt" style="background:${k.farbe}"></i>${esc(k.name)}</span>`).join('');
  const leer = !z.daten.fixkosten.length ? '<div class="leerzustand">Noch keine Fixkosten. Trage sie in der Monatsansicht ein.</div>' : '';
  return `<p class="hinweistext">Fixkosten pro Monat, so wie sie wirklich abgebucht werden. Antippen zeigt den Monat mit allen Einzelheiten.</p>
    <section class="karte" style="padding:12px 14px;gap:6px">${leer || zeilen}</section><div class="legende-zeile">${legende}</div>`;
}

function verlaufAnsicht() {
  return `<p class="hinweistext">Jede Buchung zeigt den Stand vorher und nachher. Vertippt? Hier rückgängig machen oder ändern.</p>${vfKopf()}<div id="vf-liste">${verlaufListe()}</div>`;
}
function verlaufListe() {
  const alle = R.verlaufMitStand(z.daten);
  const filtert = vfAktiv();
  const eintraege = filtert ? R.verlaufFiltern(alle, z.daten, z.vf) : alle;
  const tage = new Map();
  for (const e of eintraege) { const t = e.zeit.slice(0, 10); if (!tage.has(t)) tage.set(t, []); tage.get(t).push(e); }
  const h = heute();
  const gestern = R.datumText(new Date(Date.now() - 864e5));
  const tagName = (t) => {
    if (t === h) return 'Heute';
    if (t === gestern) return 'Gestern';
    const d = new Date(t + 'T12:00:00');
    return d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  let teile = '';
  let anzahl = 0;
  const grenze = z.verlaufAlle || filtert ? Infinity : 60;
  for (const [t, liste] of tages(tage)) {
    if (anzahl >= grenze) break;
    anzahl += liste.length;
    teile += `<div class="tag-titel">${esc(tagName(t))}</div><section class="karte verlauf">${liste.map((e) => {
      const kat = R.kategorie(z.daten, e.kategorieId);
      // v26: heute geht beides – ändern (z. B. vertippt, Betrag nachtragen) und rückgängig
      const knopf = t === h
        ? `<span class="eintrag-knoepfe"><button class="knopf klein leise" data-a="buchung" data-id="${esc(e.id)}">Ändern</button><button class="knopf klein akzent" data-a="buchung-weg" data-id="${esc(e.id)}">Rückgängig</button></span>`
        : `<button class="knopf klein leise" data-a="buchung" data-id="${esc(e.id)}">Ändern</button>`;
      const geteilt = e.gesamt ? `<span class="geteilt">geteilt${e.teiltMit ? ' mit ' + esc(e.teiltMit) : ''} · gesamt ${R.euro(e.gesamt)} · ${e.zurueckErhalten ? '✓ zurückbekommen' : R.euro(Math.round((e.gesamt - e.betrag) * 100) / 100) + ' offen'}</span>` : '';
      const mk = e.tags && e.tags.length ? `<span class="mk">${esc(tagsText(e))}</span>` : '';
      return `<div class="eintrag"><div class="t"><b>${esc(kat ? kat.name : 'Unbekannt')} · ${betragHtml(e, rausZ(e.betrag))}</b><span>${esc(e.zeit.slice(11, 16))} · ${esc(e.ort || 'ohne Ort')} · ${R.euro(e.vorher, false)} → ${R.euro(e.nachher)}</span>${e.notiz ? `<span class="notiz">${esc(e.notiz)}</span>` : ''}${geteilt}${mk}</div>${knopf}</div>`;
    }).join('')}</section>`;
  }
  if (filtert) {
    const summe = eintraege.reduce((a, e) => a + (Number(e.betrag) || 0), 0);
    const kopf = `<div class="vf-ergebnis" role="status"><span>${eintraege.length === 1 ? '1 Buchung' : eintraege.length + ' Buchungen'} · ${rausZ(summe)}</span><button class="knopf klein leise" data-a="vf-leer">Filter löschen</button></div>${eintraege.length ? `<button class="knopf akzent vf-verschieben" data-a="vf-verschieben">⇄ ${eintraege.length === 1 ? 'Diese Buchung' : 'Alle ' + eintraege.length} in eine andere Kategorie</button>` : ''}`;
    return kopf + (eintraege.length ? teile : '<section class="karte"><div class="leerzustand">Keine Buchung passt zu deiner Suche.</div></section>');
  }
  if (!eintraege.length) teile = `<section class="karte"><div class="leerzustand">Noch keine Buchungen.<br>Tippe unten rechts auf ＋ oder buche über ein Widget auf dem Homescreen.</div><button class="knopf haupt" data-a="eintragen">${ICON.plus} Ausgabe eintragen</button></section>`;
  else if (!z.verlaufAlle && eintraege.length > anzahl) teile += '<button class="knopf leise" data-a="verlauf-alle">Ältere Buchungen anzeigen</button>';

  // Keine Ausgaben: Gehalt und Sparkonto der letzten Monate
  const keine = [];
  const g = gehalt();
  for (let i = 0; i < 3; i++) {
    const s = R.ymPlus(heuteYm(), -i);
    if (s < z.daten.einstellungen.startMonat) break;
    for (const sp of z.daten.sparraten) {
      const datum = R.datumIm(s, sp.tag || 1);
      const istRk = sp.art === 'ruecklage';
      const art = R.kontoArt(sp);
      // v26: vor dem Tag, an dem der Stand eingetragen wurde, kennt die App den Stand nicht
      const standDanach = (d2) => art === 'extern' || (sp.standDatum && d2 < sp.standDatum) ? '' : ` · Stand danach ${R.euroRund(istRk ? R.ruecklageStand(z.daten, d2) : art === 'konsum' ? R.konsumStand(z.daten, d2) : R.sparStand(sp, d2, z.daten))}`;
      const farbe = art === 'extern' ? 'var(--extern)' : art === 'ruecklage' ? 'var(--ruecklage)' : art === 'konsum' ? 'var(--konsum)' : 'var(--spar)';
      const vonName = (u) => { const v = u.vonKontoId && z.daten.sparraten.find((x) => x.id === u.vonKontoId); return v ? ` vom ${v.name}` : ''; };
      // v31: Rest vom Konsumkonto zurück aufs Eingangskonto
      for (const u of (z.daten.uebertraege || []).filter((x) => x.vonKontoId === sp.id && !x.kontoId && R.periode(x.datum) === s)) if (u.datum <= h) keine.push({ farbe, titel: `Vom ${sp.name} zurück aufs Eingangskonto`, wert: `<span class="plus-zahl">+ ${R.euro(u.betrag)}</span>`, text: `${kurzDatum(u.datum)}${standDanach(u.datum)}` });
      if (datum <= h && Number(sp.betrag) > 0) keine.push({ farbe, titel: `Aufs ${sp.name}`, wert: sp.offen ? offenZahl(sp) : rausZ(sp.betrag), text: `${kurzDatum(datum)}${standDanach(datum)}` });
      for (const u of R.uebertraegeIm(z.daten, s, sp.id)) if (u.datum <= h) keine.push({ farbe, titel: `Übertrag${vonName(u)} aufs ${sp.name}`, wert: rausZ(u.betrag) + ' extra', text: `${kurzDatum(u.datum)}${standDanach(u.datum)}` });
      if (istRk) {
        for (const f of z.daten.fixkosten.filter((x) => x.wieOft !== 'monatlich' && R.wirdAbgebuchtIm(x, s))) {
          const d2 = R.abbuchungIm(f, s).gebucht;
          if (d2 <= h) keine.push({ farbe: 'var(--spar)', titel: f.name, wert: rausZ(R.eigenerBetrag(f, s)) + ' aus der Rücklage', text: `${kurzDatum(d2)}${standDanach(d2)}` });
        }
      }
    }
    for (const e of weitereEinnahmen().filter((x) => R.einnahmeAktivIm(x, s))) {
      const w = R.einnahmeIm(e, s);
      if (w.zaehlt) keine.push({ farbe: 'var(--akzent)', titel: e.name, wert: e.offen && !w.angekommen ? offenZahl(e, false) : reinZ(w.betrag, true), text: w.angekommen ? 'angekommen' : e.offen ? 'Betrag offen · zählt vorsichtig mit' : 'fest eingeplant' });
    }
    if (g) {
      const w = R.einnahmeIm(g, s);
      keine.push({ farbe: 'var(--akzent)', titel: `${g.name} ${monatsName(s)}`, wert: reinZ(w.betrag, true, w.geschaetzt ? '≈ ' : ''), text: w.geschaetzt ? (R.gehaltDatum(g, s) > h ? `kommt am ${Number(R.gehaltDatum(g, s).slice(8))}.${Number(R.gehaltDatum(g, s).slice(5, 7))}. (geschätzt) · antippen zum Korrigieren` : 'automatisch eingetragen (geschätzt) · antippen zum Korrigieren') : (w.betrag !== w.schaetzung ? `erwartet ≈ ${R.euroRund(w.schaetzung)}, von dir korrigiert` : 'von dir bestätigt'), monat: s });
    }
  }
  const keineHtml = keine.length ? `<div class="tag-titel">Keine Ausgaben</div><section class="karte verlauf">${keine.map((k) => {
    const inhalt = `<i class="punkt" style="background:${k.farbe}"></i><span class="t"><b>${esc(k.titel)}${k.wert ? ' · ' + k.wert : ''}</b><span>${esc(k.text)}</span></span>`;
    return k.monat ? `<button class="eintrag zeile ${z.blinkGehalt === k.monat ? 'blinken' : ''}" style="padding-left:0" data-a="gehalt" data-monat="${k.monat}">${inhalt}</button>` : `<div class="eintrag">${inhalt}</div>`;
  }).join('')}</section>` : '';

  return `${teile}${keineHtml}`;
}
function tages(m) { return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)); }

// ---------- Potenzielle Ausgaben ----------
function wunschStatus(w, r, s) {
  if (!r) return { text: '', art: '' };
  const mon = (m) => R.MONATE_LANG[R.ymTeile(m).monat - 1];
  if (r.offen) {
    if (r.sofort) return { text: 'Kann jetzt gekauft werden', art: 'gut' };
    if (r.fruehestens) return { text: `ab ≈ ${mon(r.fruehestens)} leistbar`, art: '' };
    return { text: 'In den nächsten 2 Jahren nicht leistbar', art: 'warn' };
  }
  const teile = [];
  let art = 'gut';
  if (r.budgetUeber > 0) { teile.push(`Budget ${r.kategorie.name} reicht nicht, ≈ ${R.euroRund(r.budgetUeber)} gehen von dem ab, was übrig bleibt`); art = 'hinweis'; }
  if (r.fehlt > 0 && hinweisAn('geplant')) { teile.push(`Reicht im ${mon(r.monat)} nicht, es fehlen ≈ ${R.euroRund(r.fehlt)}` + (r.fruehestens ? ` · frühestens im ${mon(r.fruehestens)}` : '')); art = 'warn'; }
  if (!teile.length) teile.push(`Passt in den ${mon(r.monat)}`);
  return { text: teile.join(' · '), art };
}

function geplantHtml(s, pruefung) {
  const istHeute = s === heuteYm();
  const liste = R.offeneWuensche(z.daten).filter((w) => w.monat === s || (istHeute && (!w.monat || w.monat < s)));
  const zeilen = liste.map((w) => wunschZeile(w, pruefung, s)).join('');
  const alle = R.offeneWuensche(z.daten).length;
  return `<section class="karte geplant-karte">
    <div class="geplant-kopf"><span class="t"><b>Geplant</b><small>was du kaufen willst, noch nicht gekauft</small></span>${liste.length ? `<span class="kat-summe">${rausZ(liste.reduce((a, w) => a + R.preisBis(w), 0), true)}</span>` : ''}</div>
    ${zeilen}
    <button class="knopf akzent" data-a="wunsch-neu" data-monat="${s}">${ICON.plus} Kauf planen</button>
    ${alle ? `<button class="knopf leise" data-a="geplant-alle">Alle geplanten Ausgaben (${alle}) – auch spätere Monate</button>` : ''}
  </section>`;
}
function wunschZeile(w, pruefung, s) {
  const st = wunschStatus(w, pruefung[w.id], s);
  const k = w.kategorieId ? R.kategorie(z.daten, w.kategorieId) : null;
  const wann = w.monat ? (w.monat < s ? `geplant für ${R.MONATE_KURZ[R.ymTeile(w.monat).monat - 1]}` : '') : 'Monat noch offen';
  const quelle = k ? `aus Budget ${mitEmoji(k)}${k.name}` : 'aus dem, was übrig bleibt';
  return `<button class="posten" data-a="wunsch" data-id="${esc(w.id)}" aria-label="${esc(w.name)} bearbeiten"><span class="t"><span class="n">${esc((w.emoji ? w.emoji + ' ' : '') + w.name)}</span><small>${esc([wann, quelle].filter(Boolean).join(' · '))}</small>${st.text ? `<small class="status ${st.art}">${esc(st.text)}</small>` : ''}</span><span class="b"><span class="minus-zahl">− ${esc(R.preisText(w))}</span></span>${PFEIL}</button>`;
}

// ---------- Weitere Einnahmen ----------
const EINNAHME_VORSCHLAEGE = ['💼 Nebenjob', '🧑‍💼 Selbstständigkeit', '🎁 Geschenk', '🤝 Spende', '🏷️ Verkauf', '↩️ Rückerstattung', '⭐ Bonus'];
// v32: eigene Namen von Einnahmen merken (zuletzt benutzt zuerst, höchstens 8)
const eigeneEinnahmeNamen = () => z.daten.einstellungen.einnahmeNamen || [];
function einnahmeNameMerken(d, name) {
  if (!name || name === 'Einnahme' || EINNAHME_VORSCHLAEGE.includes(name)) return true;
  d.einstellungen.einnahmeNamen = [name].concat((d.einstellungen.einnahmeNamen || []).filter((x) => x !== name)).slice(0, 8);
  return true;
}
function weitereEinnahmen() { const g = gehalt(); return (z.daten.einnahmen || []).filter((e) => e !== g); }
function betragText(e) {
  const b = e.betrag;
  return b && typeof b === 'object' && Number(b.bis) > Number(b.von) ? R.euro(Number(b.von), false) + '–' + R.euro(Number(b.bis)) : R.euro(R.schaetzung(e));
}
function einnahmenHtml(s) {
  const g = gehalt();
  const gw = g ? R.einnahmeIm(g, s) : null;
  const gehaltKarte = g ? `<section class="karte geplant-karte einnahmen-karte"><button class="posten" style="border-top:0" data-a="gehalt" data-monat="${s}" aria-label="Gehalt ändern"><span class="t"><span class="n">${esc(g.name)}</span><small>jeden Monat · ${gw.geschaetzt ? 'geschätzt, antippen zum Korrigieren' : 'eingetragen'}</small></span><span class="b plus">+ ${R.euroRund(gw.betrag)}</span>${PFEIL}</button></section>` : '';
  return gehaltKarte + rueckzahlungenHtml() + weitereEinnahmenHtml(s);
}
function rueckzahlungenHtml() {
  // v27: pro Person zusammengefasst, mit „Alles bekommen“
  const personen = R.personenAbrechnung(z.daten);
  if (!personen.length) return '';
  const summe = personen.reduce((a, p) => a + p.summe, 0);
  const zeile = (b) => { const kat = R.kategorie(z.daten, b.kategorieId); return `<div class="posten rueck-zeile"><span class="t"><span class="n">${esc(b.ort || (kat ? kat.name : 'Ausgabe'))} · ${reinZ(Math.round((b.gesamt - b.betrag) * 100) / 100)}</span><small>${esc(Number(b.zeit.slice(8, 10)) + '.' + Number(b.zeit.slice(5, 7)) + '. · gesamt ' + R.euro(b.gesamt))}</small></span><button class="knopf klein leise" data-a="rueck-erhalten" data-id="${esc(b.id)}" aria-label="Diese Rückzahlung bekommen">✓</button></div>`; };
  return `<section class="karte geplant-karte einnahmen-karte">
    <div class="geplant-kopf"><span class="t"><b>Bekommst du noch zurück</b><small>aus geteilten Ausgaben · zählt nicht als Einnahme</small></span><span class="kat-summe plus-zahl">+ ${R.euro(Math.round(summe * 100) / 100)}</span></div>
    ${personen.map((p) => `<div class="person-kopf"><span class="t"><b>${esc(p.name)}</b><small>${p.buchungen.length === 1 ? '1 Ausgabe' : p.buchungen.length + ' Ausgaben'} · ${reinZ(p.summe)}</small></span><button class="knopf klein akzent" data-a="rueck-alle" data-name="${esc(p.name)}">✓ Alles bekommen</button></div>${p.buchungen.map(zeile).join('')}`).join('')}
  </section>`;
}
function weitereEinnahmenHtml(s) {
  const liste = weitereEinnahmen().filter((e) => R.einnahmeAktivIm(e, s));
  if (!liste.length) return `<button class="knopf leise einnahme-knopf" data-a="einnahme-neu" data-monat="${s}">${ICON.plus} Weitere Einnahme eintragen</button>`;
  const zeilen = liste.map((e) => {
    const w = R.einnahmeIm(e, s);
    const wie = e.wieOft === 'monatlich' ? 'jeden Monat' : 'einmalig';
    const status = w.angekommen ? 'angekommen' : w.zaehlt ? 'fest eingeplant' : 'nur geplant, zählt erst, wenn es da ist';
    return `<button class="posten ${w.zaehlt ? '' : 'grau'}" data-a="einnahme" data-id="${esc(e.id)}" data-monat="${s}" aria-label="${esc(e.name)} bearbeiten"><span class="t"><span class="n">${esc(e.name)}</span><small>${wie} · ${status}</small></span><span class="b plus">${e.offen && !w.angekommen ? betragHtml(e, '', false) : `+ ${w.angekommen ? R.euro(w.betrag) : esc(betragText(e))}`}</span>${PFEIL}</button>`;
  }).join('');
  const fest = liste.reduce((a, e) => { const w = R.einnahmeIm(e, s); return a + (w.zaehlt ? w.betrag : 0); }, 0);
  const geplantSumme = liste.reduce((a, e) => { const w = R.einnahmeIm(e, s); return a + (w.zaehlt ? 0 : w.betrag); }, 0);
  return `<section class="karte geplant-karte einnahmen-karte">
    <div class="geplant-kopf"><span class="t"><b>Weitere Einnahmen</b><small>${geplantSumme ? `dazu + ${R.euroRund(geplantSumme)} nur geplant` : 'neben dem Gehalt'}</small></span><span class="kat-summe plus">+ ${R.euroRund(fest)}</span></div>
    ${zeilen}
    <button class="knopf akzent" data-a="einnahme-neu" data-monat="${s}">${ICON.plus} Einnahme eintragen</button>
  </section>`;
}

function preisAusText(t) {
  const teile = String(t || '').split(/\s*[–-]\s*(?=\d)/).map((x) => zahl(x));
  if (teile.length === 2 && !isNaN(teile[0]) && !isNaN(teile[1]) && teile[1] > teile[0]) return { von: teile[0], bis: teile[1] };
  return teile.length === 1 ? teile[0] : NaN;
}

// ---------- Ebenen (Seiten und Sheets) ----------
let gezeichneteEbenen = [];
const rollFlaeche = (k) => (k && k.matches('.seite') ? k : k && k.querySelector('.sheet'));
function renderEbenen() {
  if (z.daten) R.monatsBeginn(z.daten);
  const e = $ebene();
  document.body.style.overflow = z.ebenen.length ? 'hidden' : '';
  // v25: Scroll-Stand merken – beim Neu-Zeichnen derselben Seite springt sie nicht mehr nach oben
  const stand = [...e.children].map((k) => { const r = rollFlaeche(k); return r ? r.scrollTop : 0; });
  e.innerHTML = z.ebenen.map((eb, i) => ebeneHtml(eb, i)).join('') + toastHtml();
  z.ebenen.forEach((eb, i) => { if (gezeichneteEbenen[i] === eb && stand[i]) { const r = rollFlaeche(e.children[i]); if (r) r.scrollTop = stand[i]; } });
  gezeichneteEbenen = z.ebenen.slice();
}

function ebeneHtml(eb, i) {
  const f = EBENEN[eb.art];
  if (!f) return '';
  // spätere Ebenen liegen immer über früheren
  return f(eb, i).replace(/class="(seite|schleier)"/, (m) => `${m} style="z-index:${20 + i * 2}"`);
}

// ---------- v54/v55: Leiste unten und Reiter ----------
// v55 (Wunsch Jan: „alles sieht gleich aus … keine Unterschiede farblich“): jeder Bereich hat eine eigene Farbe
const BEREICH_FARBE = { heute: '#7fd6c8', geld: '#f2a495', auswertung: '#b9a3f0', versicherung: '#e3c76a', konten: '#6fa8f0' };
const NAV_ICON = {
  heute: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>',
  geld: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  auswertung: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>',
  versicherung: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/></svg>',
  konten: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 15h2"/></svg>'
};
function navLeiste() {
  const tab = z.tab || 'heute';
  const t = (id, name) => `<button class="nav-tab" data-a="tab" data-wert="${id}" style="--f:${BEREICH_FARBE[id]}" aria-current="${tab === id ? 'page' : 'false'}"><span class="nav-blase">${NAV_ICON[id]}</span><span class="nav-name">${name}</span></button>`;
  return `<nav class="nav-leiste" aria-label="Bereiche">${t('heute', 'Heute')}${t('geld', 'Geld')}<button class="nav-plus" data-a="eintragen" aria-label="Ausgabe, Einnahme, Übertrag oder Abo eintragen">${FAB_ICON}</button>${t('auswertung', 'Auswertung')}${t('versicherung', 'Versicherung')}${t('konten', 'Konten')}</nav>`;
}
function tabKopf(titel, rechts = '') {
  return `<header class="kopf tab-kopf"><span class="bereich-strich" aria-hidden="true"></span><h1 class="seitentitel">${esc(titel)}</h1>${rechts}<button class="knopf rund leise" data-a="bereich" data-wert="einstellungen" aria-label="Einstellungen und Sicherung">${KACHEL_ICON.zahnrad}</button></header>`;
}
// Eine Zeile mit farbigem Symbol links, Name und Unterzeile in der Mitte, Wert rechts
function zlZeile({ attr = '', zeichen = '', farbe = 'var(--bereich)', name, unter = '', wert = '', wertUnter = '', wertKlasse = '', pfeil = false }) {
  const tag = attr ? 'button' : 'div';
  return `<${tag} class="zl" ${attr}><span class="zl-icon" style="--f:${farbe}" aria-hidden="true">${zeichen}</span><span class="zl-t"><span class="zl-n">${esc(name)}</span>${unter ? `<small>${unter}</small>` : ''}</span>${wert ? `<span class="zl-w"><b class="${wertKlasse}">${wert}</b>${wertUnter ? `<small>${esc(wertUnter)}</small>` : ''}</span>` : ''}${pfeil ? '<span class="zl-pfeil" aria-hidden="true">›</span>' : ''}</${tag}>`;
}
function linkListe(eintraege) {
  return `<section class="karte zl-liste">${eintraege.map(([attr, icon, name, unter, farbe]) => zlZeile({ attr, zeichen: icon, farbe: farbe || 'var(--bereich)', name, unter: unter ? esc(unter) : '', pfeil: true })).join('')}</section>`;
}
function geldTab() {
  return geldSeite(true) + linkListe([
    ['data-a="bereich" data-wert="fixkosten"', '📋', 'Fixkosten', 'alle Verträge und Abbuchungen', '#f2a495'],
    ['data-a="bereich" data-wert="abos"', '↻', 'Abos', '', '#e88fc0'],
    ['data-a="bereich" data-wert="geplant"', '🗓️', 'Geplante Ausgaben', '', '#e3c76a'],
    ['data-a="tab-verlauf"', '🧾', 'Verlauf', 'alle Buchungen mit Suche', '#6fa8f0']
  ]) + '<div class="fab-platz"></div>';
}

// ---------- v55: Konten (Wunsch Jan: „Wenn ich auf Konten gehe, bin ich ziemlich erschlagen“) ----------
const SPAR_FARBEN = ['#6fa8f0', '#5fd0bd', '#e3c76a', '#f0b27a', '#e88fc0', '#8fd6a0', '#b9a3f0'];
function kontoZeichen(name) {
  const n = String(name || '').toLowerCase();
  if (/depot|etf|aktie|fonds/.test(n)) return '📈';
  if (/gold|silber|edelmetall/.test(n)) return '🥇';
  if (/bauspar|wohn|haus/.test(n)) return '🏠';
  if (/rücklage|ruecklage/.test(n)) return '🗓️';
  return '💰';
}
function kontenDaten() {
  const h = heute(), ausgeben = [], gespart = [], andere = [];
  const v = K.vorschau(z.daten, h), e = eingangInfo(v);
  ausgeben.push({ name: K.kontoName(z.daten), farbe: '#e8eeec', zeichen: '🏦', attr: 'data-a="kontostand"', stand: v ? v.heute : null,
    unter: e ? e.klein : 'Stand eintragen, dann siehst du, was bis zum Gehalt bleibt',
    wert: e ? (e.warn ? '− ' + R.euroRund(-e.verfuegbar) : R.euroRund(e.verfuegbar)) : '', wertUnter: e ? (e.warn ? 'fehlen' : 'verfügbar') : '', wertKlasse: e && e.warn ? 'minus-zahl' : '' });
  const u = R.konsumKonto(z.daten) ? R.konsumUebersicht(z.daten, h) : null;
  if (u) ausgeben.push({ name: u.konto.name, farbe: '#c3a6e0', zeichen: '🛒', attr: 'data-a="bereich" data-wert="konsum"', stand: u.stand,
    unter: u.stand > 0 ? `≈ ${esc(R.euroRund(u.proTag))} pro Tag bis ${esc(kurzTag(u.naechster))}` : `bis ${esc(kurzTag(u.naechster))}`,
    wert: u.stand < 0 ? '− ' + R.euroRund(-u.stand) : R.euroRund(u.stand), wertUnter: u.stand < 0 ? 'überzogen' : 'noch', wertKlasse: u.stand < 0 ? 'minus-zahl' : '' });
  else if (budgetKats().length) ausgeben.push({ name: 'Budgets', farbe: '#c3a6e0', zeichen: '🛒', attr: 'data-a="bereich" data-wert="konsum"', stand: null, unter: 'was du in deinen Budgets noch hast', wert: '', wertUnter: '' });
  const rk = R.ruecklage(z.daten);
  if (rk) { const st = R.ruecklageStand(z.daten, h); gespart.push({ name: rk.name || 'Rücklagenkonto', farbe: '#8d9895', zeichen: '🗓️', attr: 'data-a="ruecklage"', stand: st, unter: `zahlt jährliche Kosten${Number(rk.betrag) > 0 ? ` · + ${esc(R.euroRund(rk.betrag))} am\u00a0${rk.tag || 1}.` : ''}`, wert: vzRund(st) }); }
  let i = 0;
  for (const sp of R.sparratenNormal(z.daten).concat(R.sparratenExtern(z.daten))) {
    const rate = Number(sp.betrag) || 0;
    const rateText = sp.offen ? 'Betrag offen' : rate > 0 ? `+ ${esc(R.euroRund(rate))} am\u00a0${sp.tag || 1}.` : '';
    if (R.kontoArt(sp) === 'extern') { andere.push({ name: sp.name, farbe: '#d8bc8c', zeichen: '➡️', attr: `data-a="sparkonto" data-id="${esc(sp.id)}"`, stand: null, unter: [rateText, 'Geld wird dort ausgegeben'].filter(Boolean).join(' · '), wert: rate > 0 ? R.euroRund(rate) : '', wertUnter: rate > 0 ? 'im Monat' : '' }); continue; }
    const farbe = sp.farbe || SPAR_FARBEN[i++ % SPAR_FARBEN.length];
    const st = R.sparStand(sp, h, z.daten);
    const auf = R.kontoAufteilung(z.daten, sp, h);
    const zi = R.sparziel(sp, h, z.daten);
    const teile = [];
    if (auf.aktiv) teile.push(`<span class="${auf.unterSockel ? 'warn-text' : ''}">davon frei ${esc(vzRund(auf.frei))}</span>${auf.toepfe.length ? ` · ${auf.toepfe.length === 1 ? '1 Topf' : auf.toepfe.length + ' Töpfe'}` : ''}`);
    if (zi) teile.push(zi.erreicht ? 'Ziel erreicht ✓' : `Ziel ${esc(R.euroRund(zi.ziel))} · ${Math.floor(zi.anteil * 100)} %`);
    if (rateText && teile.length < 2) teile.push(rateText);
    gespart.push({ name: sp.name, farbe, zeichen: kontoZeichen(sp.name), attr: `data-a="sparkonto" data-id="${esc(sp.id)}"`, stand: st, unter: teile.join(' · ') || 'kein fester Übertrag', wert: vzRund(st) });
  }
  return { ausgeben, gespart, andere };
}
function kontenTab() {
  const d = kontenDaten();
  const mitStand = d.ausgeben.concat(d.gespart).filter((x) => x.stand != null);
  const summe = mitStand.reduce((a, x) => a + x.stand, 0), plus = mitStand.reduce((a, x) => a + Math.max(0, x.stand), 0) || 1;
  const gesamt = mitStand.length ? `<section class="karte gesamt-neu"><div class="klein">Dein Geld gesamt</div><div class="gn-zahl">${vzRund(summe)}</div>
    <div class="gn-balken">${mitStand.filter((x) => x.stand > 0).map((x) => `<span style="flex:${(x.stand / plus * 100).toFixed(2)};background:${x.farbe}"></span>`).join('')}</div>
    <div class="gn-legende">${mitStand.map((x) => `<span><i style="background:${x.farbe}"></i>${esc(x.name)}</span>`).join('')}</div></section>` : '';
  const gruppe = (titel, l) => (l.length ? `<div class="gruppen-kopf">${titel}</div><section class="karte zl-liste">${l.map((x) => zlZeile(Object.assign({}, x, { pfeil: false }))).join('')}</section>` : '');
  const rk = R.ruecklage(z.daten);
  return gesamt + gruppe('Zum Ausgeben', d.ausgeben) + gruppe('Gespart', d.gespart) + gruppe('Andere Konten', d.andere)
    + `<div class="zwei"><button class="knopf rahmen" data-a="sparkonto">${ICON.plus} Konto anlegen</button><button class="knopf" data-a="bereich" data-wert="schulden">Schulden</button></div>`
    + (rk ? '' : '<button class="knopf leise" data-a="ruecklage">Rücklagenkonto einrichten</button>')
    + '<div class="fab-platz"></div>';
}

// ---------- v55: Versicherung als eigener Reiter (Wunsch Jan: „Versicherung soll unten ein eigener Punkt sein“) ----------
const VERS_FARBEN = ['#e3c76a', '#6fa8f0', '#5fd0bd', '#c3a6e0', '#f0b27a', '#e88fc0'];
function versicherungTab() {
  const h = heute(), s = heuteYm();
  const policen = z.daten.policen || [];
  const verknuepft = new Set(policen.flatMap((p) => p.fixkostenIds || []));
  const lose = versListe(s).filter((x) => x.laeuft && !verknuepft.has(x.f.id));
  const proMonat = policen.reduce((a, p) => a + P.beitrag(z.daten, p, s).monat, 0) + lose.reduce((a, x) => a + x.proMonat, 0);
  const alleFk = policen.flatMap((p) => P.beitrag(z.daten, p, s).fixkosten).concat(lose.map((x) => x.f));
  const naechste = alleFk.length ? R.naechsteAbbuchungen({ fixkosten: alleFk }, h).filter((n) => n.betrag > 0)[0] : null;
  const anzahl = policen.length + lose.length;
  if (!anzahl) return `<section class="karte"><p class="hinweistext">Noch keine Versicherung eingetragen.</p><button class="knopf rahmen" data-a="vers-neu">${ICON.plus} Versicherung hinzufügen</button></section><div class="fab-platz"></div>`;
  const kopf = `<section class="karte vs-zahlen"><div><b>${anzahl}</b><small>${anzahl === 1 ? 'Vertrag' : 'Verträge'}</small></div><div><b class="minus-zahl">${R.euroRund(proMonat)}</b><small>im Monat</small></div><div><b>${naechste ? esc(kurzTag(naechste.datum)) : '–'}</b><small>${naechste ? 'nächste Abbuchung' : 'keine Abbuchung'}</small></div></section>`;
  const schritte = P.naechsteSchritte(z.daten, h);
  const datiert = schritte.filter((x) => x.bis);
  const zeigen = (datiert.length ? datiert : schritte).slice(0, 2);
  const naechstes = zeigen.length ? `<section class="karte vs-naechstes"><div class="label">Als Nächstes</div>${zeigen.map((x) => `<button class="vs-schritt" data-a="police" data-id="${esc(x.policeId)}"><span><b>${esc(x.text)}</b><small>${esc(x.wo)}</small></span>${x.bis ? `<span class="vs-bis ${x.bis < h ? 'vorbei' : ''}">${x.bis < h ? 'war bis ' : 'bis '}${esc(kurzTag(x.bis))}</span>` : ''}</button>`).join('')}${schritte.length > zeigen.length ? `<small class="klein">${schritte.length - zeigen.length} ${schritte.length - zeigen.length === 1 ? 'weiterer Punkt' : 'weitere Punkte'} in den Verträgen</small>` : ''}</section>` : '';
  const zeilen = policen.map((p, i) => {
    const b = P.beitrag(z.daten, p, s);
    const monatlich = b.fixkosten.length && b.fixkosten.every((f) => f.wieOft === 'monatlich');
    const kb = P.kuendigenBis(p);
    const unter = [p.gesellschaft, p.kuendigung && p.kuendigung.fruehestens ? 'kündbar ab ' + R.MONATE_KURZ[Number(p.kuendigung.fruehestens.slice(5, 7)) - 1] + ' ' + p.kuendigung.fruehestens.slice(0, 4) : '', (p.todos || []).length ? ((p.todos.length === 1 ? '1 Punkt offen' : p.todos.length + ' Punkte offen')) : ''].filter(Boolean).map(esc).join(' · ');
    return zlZeile({ attr: `data-a="police" data-id="${esc(p.id)}"`, zeichen: esc(p.emoji || '🛡️'), farbe: VERS_FARBEN[i % VERS_FARBEN.length], name: p.name, unter: unter + (kb && kb >= h && kb <= R.datumText(new Date(Date.now() + 60 * 864e5)) ? ` · <span class="warn-text">Brief bis ${esc(kurzTag(kb))}</span>` : ''), wert: R.euroRund(monatlich ? b.monat : b.jahr), wertUnter: monatlich ? 'im Monat' : 'im Jahr', wertKlasse: 'minus-zahl', pfeil: false });
  }).concat(lose.map((x, i) => zlZeile({ attr: `data-a="fixkosten" data-id="${esc(x.f.id)}"`, zeichen: esc(x.f.emoji || '🛡️'), farbe: VERS_FARBEN[(policen.length + i) % VERS_FARBEN.length], name: x.f.name, unter: esc(R.rhythmusBeschreibung(x.f)) + ' · noch ohne Police', wert: R.euroRund(x.f.wieOft === 'monatlich' ? x.proMonat : x.proMonat * 12), wertUnter: x.f.wieOft === 'monatlich' ? 'im Monat' : 'im Jahr', wertKlasse: 'minus-zahl' }))).join('');
  return kopf + naechstes + `<div class="gruppen-kopf">Deine Verträge</div><section class="karte zl-liste">${zeilen}</section>`
    + `<div class="zwei"><button class="knopf rahmen" data-a="vers-neu">${ICON.plus} Hinzufügen</button><button class="knopf" data-a="bereich" data-wert="versicherungen">Alle Details</button></div>`
    + '<p class="hinweistext">Antippen zeigt alles zum Vertrag. Maßgeblich sind Police und Bedingungen. Keine Rechts- oder Finanzberatung.</p><div class="fab-platz"></div>';
}

// ---------- v54/v55: Auswertung Tag für Tag ----------
// v55: eine Karte statt zwei Blöcken (Wunsch Jan: „zwei einzelne Screens … sieht komisch aus“), Beträge in der Säule,
// Legende mit Summen, Tag als Liste mit aufklappbaren Buchungen
function awFarbe(k) {
  if (k && k.farbe) return k.farbe;
  if (k && k.art === 'budget') return budgetFarbe(k);
  const l = z.daten.kategorien.filter((x) => x.art !== 'fix' && x.art !== 'budget');
  const i = l.findIndex((x) => x.id === (k && k.id));
  return i < 0 ? '#a0aba8' : BUDGET_FARBEN[(budgetKats().length + i) % BUDGET_FARBEN.length];
}
function auswertungTab() {
  const h = heute(), aw = z.aw;
  const zr = AW.zeitraum(h, aw.zwei, aw.offset);
  const tage = AW.tageDaten(z.daten, zr.tage, h);
  const tag = aw.tag && zr.tage.includes(aw.tag) ? aw.tag : (zr.tage.includes(h) ? h : zr.tage[zr.tage.length - 1]);
  const td = tage.find((x) => x.datum === tag);
  const max = Math.max(30, ...tage.map((x) => x.summe));
  const WT2 = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], WTL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const streifen = (f) => `repeating-linear-gradient(135deg,${f} 0 5px,${f}b3 5px 9px)`;
  const HOEHE = 132;
  const saeulen = tage.map((x) => {
    const segs = x.proKat.map((g) => { const hh = g.summe / max * HOEHE, f = awFarbe(g.kategorie); return `<span style="height:${Math.max(4, hh).toFixed(1)}px;background:${g.offen ? streifen(f) : f}">${!aw.zwei && hh >= 17 ? Math.round(g.summe) : ''}</span>`; }).join('');
    const d = new Date(x.datum + 'T12:00:00');
    return `<button class="aw-tag ${x.datum === tag ? 'an' : ''} ${x.zukunft ? 'zukunft' : ''}" data-a="aw-tag" data-wert="${x.datum}" aria-label="${WTL[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.: ${esc(R.euro(x.summe))}" aria-pressed="${x.datum === tag}">${segs}${x.summe ? `<small>${Math.round(x.summe)}</small>` : ''}</button>`;
  }).join('');
  const labels = tage.map((x) => { const d = new Date(x.datum + 'T12:00:00'); return `<span class="${x.datum === tag ? 'an' : ''}">${aw.zwei ? d.getDate() : WT2[d.getDay()]}</span>`; }).join('');
  const ks = AW.kategorieSummen(z.daten, zr);
  const vgl = ks.vorher ? (Math.abs(ks.summe - ks.vorher) < 0.5 ? 'gleich wie davor' : (ks.summe > ks.vorher ? `${R.euroRund(ks.summe - ks.vorher)} mehr` : `${R.euroRund(ks.vorher - ks.summe)} weniger`) + ' als davor') : '';
  const sd = new Date(zr.start + 'T12:00:00'), ed = new Date(zr.ende + 'T12:00:00');
  const legende = ks.liste.filter((x) => x.summe > 0).map((x) => `<span><i style="background:${awFarbe(x.kategorie)}"></i>${esc(x.kategorie.name)} <b>${R.euroRund(x.summe)}</b></span>`).join('');
  const ST = { abgeglichen: '✓ abgeglichen', offen: 'noch nicht abgebucht', vermutlich: '' };
  const dt = new Date(tag + 'T12:00:00');
  const kats = td && td.proKat.length ? [...td.proKat].sort((a, b) => b.summe - a.summe).map((g) => {
    const auf = aw.kat === g.kategorie.id, f = awFarbe(g.kategorie);
    const bus = auf ? `<div class="aw-buchungen">${g.buchungen.map((x) => `<button class="aw-buchung" data-a="buchung" data-id="${esc(x.buchung.id)}"><span><span>${esc(x.buchung.ort || 'ohne Ort')}</span> <small>· ${esc((x.buchung.zeit || '').slice(11, 16))}${ST[x.status] ? ` · <span class="${x.status === 'offen' ? 'aw-offen' : ''}">${ST[x.status]}</span>` : ''}</small></span><b>${R.euro(x.buchung.betrag)}</b></button>`).join('')}</div>` : '';
    return `<div class="aw-kat-z"><button class="aw-kat-k" data-a="aw-kat" data-wert="${esc(g.kategorie.id)}" aria-expanded="${auf}"><i style="background:${f}"></i><span class="aw-kat-n"><span>${esc(g.kategorie.name)}</span><span class="aw-spur2"><span style="width:${(g.summe / Math.max(td.summe, 1) * 100).toFixed(0)}%;background:${f}"></span></span></span><b>${R.euro(g.summe)}</b><span class="aw-pfeil" aria-hidden="true">${auf ? ICON.hoch : ICON.runter}</span></button>${bus}</div>`;
  }).join('') : '<p class="hinweistext">An diesem Tag nichts ausgegeben.</p>';
  const kp = AW.konsumPrognose(z.daten, h);
  const sc = AW.steuerCheck(z.daten, Number(h.slice(0, 4)));
  return `<section class="karte aw-eine">
      <div class="aw-oben"><div class="aw-zeit"><button class="knopf rund klein-rund" data-a="aw-offset" data-wert="-1" aria-label="Früher">${ICON.links}</button><span>${sd.getDate()}.${sd.getMonth() + 1}. – ${ed.getDate()}.${ed.getMonth() + 1}.</span><button class="knopf rund klein-rund" data-a="aw-offset" data-wert="1" aria-label="Später" ${aw.offset >= 0 ? 'disabled' : ''}>${ICON.rechts}</button></div>
        <div class="umschalter klein-u" role="group" aria-label="Zeitraum"><button data-a="aw-zwei" data-wert="0" aria-pressed="${!aw.zwei}">7 Tage</button><button data-a="aw-zwei" data-wert="1" aria-pressed="${aw.zwei}">14 Tage</button></div></div>
      <div class="aw-summe-z">${ks.summe > 0 ? `<b class="minus-zahl">− ${R.euro(ks.summe)}</b>` : '<b class="gedaempft">nichts ausgegeben</b>'}${vgl ? `<small>${esc(vgl)}</small>` : ''}</div>
      <div class="aw-saeulen ${aw.zwei ? 'zwei' : ''}">${saeulen}</div><div class="aw-labels ${aw.zwei ? 'zwei' : ''}">${labels}</div>
      ${legende ? `<div class="aw-legende">${legende}</div>` : ''}
      <div class="aw-tagteil"><div class="aw-tagkopf"><b>${WTL[dt.getDay()]}, ${dt.getDate()}.${dt.getMonth() + 1}.</b><b class="minus-zahl">${td && td.summe ? '− ' + R.euro(td.summe) : ''}</b></div>${kats}</div>
      ${td && td.proKat.some((g) => g.offen) ? '<p class="hinweistext">Gestreift = noch nicht abgebucht. Kategorie antippen zeigt die Buchungen.</p>' : ''}
    </section>
    ${linkListe([
      ['data-a="jahrmonat"', '🥧', 'Jahr und Monat', 'Kreis, Balken und deine Regel', '#d55181'],
      ['data-a="ausblick"', '🔭', 'Ausblick und Was wäre, wenn', kp ? (kp.amEnde < 0 ? 'Konsum reicht nicht bis ' + kurzTag(kp.naechster) : 'am ' + kurzTag(kp.naechster) + ' bleiben ≈ ' + R.euroRund(kp.amEnde)) : 'Prognose, Ziele, Muster', '#b9a3f0'],
      ['data-a="geld" data-wert="fluss"', '🌊', 'Geldfluss', 'wohin das Gehalt fließt', '#6fa8f0'],
      ['data-a="steuer"', '🧾', 'Steuer-Check ' + h.slice(0, 4), sc.summe > 0 ? 'Werbungskosten ≈ ' + R.euroRund(sc.summe) : 'Werbungskosten gesammelt', '#e3c76a'],
      ['data-a="auswertung"', '📊', 'Monate vergleichen', 'Budgets, Orte, Vormonat', '#5fd0bd'],
      ['data-a="zinseszins"', '📈', 'Zinseszins-Rechner', '', '#8fd6a0']
    ])}<div class="fab-platz"></div>`;
}

// ---------- v57: Jahr und Monat auf einen Blick, „Meine Regel“ (Wunsch Jan 10.12.2026) ----------
// Jan: „so habe ich mich im Jahr verhalten und so habe ich mich im Monat verhalten“; Kreis einstellbar, Regel 30·30·30·10 vom Netto
const JM_FARBEN = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767', '#d6dc6a'];
const JM_ANDERE = '#8a9592';
const TOPF_FARBEN = ['#3987e5', '#c98500', '#199e70', '#9085e9', '#d55181', '#e66767', '#0ca30c'];
function jmZustand() {
  if (!z.jm) z.jm = { jahr: true, alltag: false, kreis: 'kat', monat: heuteYm() };
  return z.jm;
}
function jmRing(teile, groesse, innen) {
  const summe = teile.reduce((a, x) => a + Math.max(0, x.b), 0);
  if (!(summe > 0)) return `background:var(--flaeche-2)`;
  let a = 0;
  const st = teile.filter((x) => x.b > 0).map((x) => { const v = a; a += x.b / summe * 360; const ende = Math.max(v, a - (teile.length > 1 ? 0.8 : 0)); return `${x.f} ${v.toFixed(2)}deg ${ende.toFixed(2)}deg, var(--karte) ${ende.toFixed(2)}deg ${a.toFixed(2)}deg`; });
  return `background:conic-gradient(${st.join(',')})`;
}
function jmKreis(aussen, mitte, innen) {
  return `<div class="jm-kreis" style="${jmRing(aussen)}">${innen ? `<div class="jm-innen" style="${jmRing(innen)}"></div>` : ''}<div class="jm-mitte ${innen ? 'eng' : ''}">${mitte}</div></div>`;
}
function jmDaten(jm) {
  const h = heute();
  const jahr = Number(jm.monat.slice(0, 4));
  const monate = AW.jahresMonate(z.daten, jahr, h);
  const laufend = heuteYm();
  const proMonat = new Map(monate.map((s) => [s, AW.monatsAusgaben(z.daten, s, h).proKat]));
  const zaehlt = (x) => !jm.alltag || !x.fix;
  // Farbe je Kategorie fest fürs ganze Jahr (nach Höhe aller Ausgaben, auch bei „Alltag“ und im Monat gleich);
  // im Kreis die fünf größten des Zeitraums, der Rest ist „Andere“
  const alle = new Map(), jahrSumme = new Map();
  for (const m of proMonat.values()) for (const [id, x] of m) { alle.set(id, (alle.get(id) || 0) + x.betrag); if (zaehlt(x)) jahrSumme.set(id, (jahrSumme.get(id) || 0) + x.betrag); }
  const farbeVon = new Map([...alle.entries()].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, JM_FARBEN.length).map(([id], i) => [id, JM_FARBEN[i]]));
  const rang = [...jahrSumme.entries()].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const gross = rang.slice(0, 5).map(([id]) => ({ id, k: R.kategorie(z.daten, id) || { id, name: 'Ohne Kategorie' }, f: farbeVon.get(id) || JM_ANDERE }));
  const grossIds = new Set(gross.map((g) => g.id));
  const gruppen = gross.concat(rang.length > 5 ? [{ id: '__andere', k: { name: `Andere (${rang.length - 5})` }, f: JM_ANDERE }] : []);
  const gruppeVon = (id) => (grossIds.has(id) ? id : '__andere');
  const summen = (liste) => { const g = new Map(gruppen.map((x) => [x.id, 0])); const k = new Map();
    for (const s of liste) for (const [id, x] of proMonat.get(s) || []) if (zaehlt(x)) { g.set(gruppeVon(id), (g.get(gruppeVon(id)) || 0) + x.betrag); k.set(id, (k.get(id) || 0) + x.betrag); }
    return { g, k, summe: [...k.values()].reduce((a, b) => a + b, 0) }; };
  const ganze = monate.filter((s) => s < laufend);
  const schnitt = ganze.length ? summen(ganze).summe / ganze.length : null;
  const schnittKat = (id) => (ganze.length ? ganze.reduce((a, s) => { const x = (proMonat.get(s) || new Map()).get(id); return a + (x && zaehlt(x) ? x.betrag : 0); }, 0) / ganze.length : null);
  return { jahr, monate, laufend, proMonat, gruppen, summen, schnitt, schnittKat, ganze, farbeVon };
}
function jahrMonatHtml() {
  const jm = jmZustand();
  const d = jmDaten(jm);
  if (!d.monate.length) return seite('Jahr und Monat', '<p class="hinweistext">Für dieses Jahr gibt es noch keine Monate.</p>');
  if (!d.monate.includes(jm.monat)) jm.monat = d.monate[d.monate.length - 1];
  const knopf = (aktion, wert, text, an) => `<button data-a="${aktion}" data-wert="${wert}" aria-pressed="${an}">${text}</button>`;
  const schalter = `<div class="jm-schalter"><div class="umschalter breit">${knopf('jm-ansicht', 'jahr', 'Jahr', jm.jahr)}${knopf('jm-ansicht', 'monat', 'Monat', !jm.jahr)}</div>
    <div class="umschalter">${knopf('jm-was', 'alles', 'Alles', !jm.alltag)}${knopf('jm-was', 'alltag', 'Alltag', jm.alltag)}</div></div>
    <div class="umschalter breit">${knopf('jm-kreis', 'kat', 'Nach Kategorie', jm.kreis === 'kat')}${knopf('jm-kreis', 'regel', 'Meine Regel', jm.kreis === 'regel')}</div>`;
  const welche = jm.jahr ? d.monate : [jm.monat];
  const ersterStart = (z.daten.einstellungen || {}).startMonat || d.monate[0];
  const titel = jm.jahr ? String(d.jahr) : `${monatsName(jm.monat)} ${d.jahr}`;
  const unter = jm.jahr ? `${d.monate.length === 12 ? 'ganzes Jahr' : `${R.MONATE_KURZ[Number(d.monate[0].slice(5)) - 1]} bis ${R.MONATE_KURZ[Number(d.monate[d.monate.length - 1].slice(5)) - 1]}`}${d.monate.includes(d.laufend) ? ' · läuft noch' : ''}` : (jm.monat === d.laufend ? 'läuft noch' : 'ganzer Monat');
  const zurueck = jm.jahr ? `${d.jahr - 1}-12` >= ersterStart : R.ymPlus(jm.monat, -1) >= ersterStart;
  const vor = jm.jahr ? `${d.jahr + 1}-01` <= d.laufend : R.ymPlus(jm.monat, 1) <= d.laufend;
  const kopf = `<div class="jm-kopf"><button class="knopf rund klein-rund" data-a="jm-blatt" data-wert="-1" aria-label="Früher" ${zurueck ? '' : 'disabled'}>${ICON.links}</button><div><b>${esc(titel)}</b><small>${esc(unter)}${jm.kreis === 'kat' ? ' · ' + (jm.alltag ? 'nur Alltag' : 'mit Fixkosten') : ' · außen Ist, innen Ziel'}</small></div><button class="knopf rund klein-rund" data-a="jm-blatt" data-wert="1" aria-label="Später" ${vor ? '' : 'disabled'}>${ICON.rechts}</button></div>`;
  let karte, mehr = '', blick = [];
  const basisSchalter = jm.kreis === 'regel' ? `<div class="umschalter breit klein-u">${knopf('jm-basis', 'netto', 'vom Netto', jm.basis !== 'vermoegen')}${knopf('jm-basis', 'vermoegen', 'vom Vermögen', jm.basis === 'vermoegen')}</div>` : '';
  if (jm.kreis === 'regel' && jm.basis === 'vermoegen') {
    const h = heute();
    const stichtag = (m) => (m >= d.laufend ? h : monatEnde(m));
    const tag = jm.jahr ? stichtag(d.monate[d.monate.length - 1]) : stichtag(jm.monat);
    const ab = AW.vermoegenAb(z.daten);
    const toepfe = AW.regel(z.daten);
    const pz = (x) => `${Math.round(x)} %`;
    const kopfV = kopf.replace(/<small>[^<]*<\/small>/, `<small>Stand ${esc(tag === h ? 'heute' : kurzTag(tag) + tag.slice(0, 4))} · außen Ist, innen Ziel</small>`);
    if (ab && tag < ab) {
      karte = `<section class="karte jm-karte">${kopfV}<p class="hinweistext">Für diesen Tag kennt die App deine Kontostände noch nicht. Stände gibt es ab ${esc(kurzTag(ab) + ab.slice(0, 4))}.</p></section>`;
    } else {
      const p = AW.vermoegenPruefung(z.daten, tag, h, toepfe);
      const aussen = p.liste.map((x, i) => ({ b: x.betrag, f: TOPF_FARBEN[i % TOPF_FARBEN.length] })).concat([{ b: p.rest, f: JM_ANDERE }]);
      const innen = p.liste.map((x, i) => ({ b: x.topf.ziel || 0, f: TOPF_FARBEN[i % TOPF_FARBEN.length] }));
      const zeilen = p.liste.map((x, i) => `<div class="jm-leg"><i style="background:${TOPF_FARBEN[i % TOPF_FARBEN.length]}"></i><span>${esc(x.topf.name)}</span><b>${pz(x.anteil)}</b><small class="${x.passt === true ? 'plus-zahl' : x.passt === false ? 'minus-zahl' : 'gedaempft'}">${x.leer ? 'leer' : x.topf.ziel == null ? '–' : (x.passt ? '✓ ' : '✗ ') + x.topf.ziel}</small></div>`).join('')
        + (p.rest > 0 ? `<div class="jm-leg"><i style="background:${JM_ANDERE}"></i><span>Ohne Topf</span><b>${pz(p.restAnteil)}</b><small></small></div>` : '');
      karte = `<section class="karte jm-karte">${kopfV}<div class="jm-oben">${jmKreis(aussen, `<small>Vermögen</small><b>${R.euroRund(p.summe)}</b>`, innen)}<div class="jm-legende">${zeilen}</div></div></section>`;
      mehr += `<div class="gruppen-kopf">Was in den Töpfen liegt</div><section class="karte zl-liste">${p.liste.map((x, i) => `<div class="zl jm-kat"><span class="jm-punkt" style="background:${TOPF_FARBEN[i % TOPF_FARBEN.length]}"></span><span class="zl-t"><span class="zl-n">${esc(x.topf.name)}</span><small>${x.topf.ziel == null ? 'ohne Ziel' : `Ziel ${x.topf.ziel} % = ${R.euroRund(p.summe * x.topf.ziel / 100)}`}${x.topf.ziel != null && !x.leer ? ` · ${x.betrag >= p.summe * x.topf.ziel / 100 ? (Math.round(x.betrag - p.summe * x.topf.ziel / 100) >= 1 ? R.euroRund(x.betrag - p.summe * x.topf.ziel / 100) + ' mehr' : 'genau') : R.euroRund(p.summe * x.topf.ziel / 100 - x.betrag) + ' fehlen'}` : ''}</small></span><span class="zl-w"><b>${R.euroRund(x.betrag)}</b><small>${pz(x.anteil)}</small></span></div>`).join('')}</section>`;
      if (jm.jahr) {
        const monate = d.monate.filter((m) => !ab || stichtag(m) >= ab);
        const raster = p.liste.map((x, i) => ({ x, i })).filter((o) => o.x.topf.ziel != null && !o.x.leer).map(({ x, i }) => `<span class="jm-rname"><i style="background:${TOPF_FARBEN[i % TOPF_FARBEN.length]}"></i>${esc(x.topf.name)}</span>`
          + monate.map((m) => { const q = AW.vermoegenPruefung(z.daten, stichtag(m), h, [x.topf]).liste[0]; return `<span class="jm-zelle ${q.passt ? 'ja' : 'nein'}" title="${Math.round(q.anteil)} %">${q.passt ? '✓' : '✗'}</span>`; }).join('')).join('');
        mehr += raster && monate.length ? `<section class="karte"><b class="jm-titel">An welchen Monatsenden passt es?</b><div class="jm-raster" style="grid-template-columns:minmax(80px,1.4fr) repeat(${monate.length},minmax(0,1fr))"><span></span>${monate.map((m) => `<span class="jm-mkopf">${m === d.laufend ? 'heute' : R.MONATE_KURZ[Number(m.slice(5)) - 1].slice(0, 3)}</span>`).join('')}${raster}</div>
          <p class="hinweistext">✓ = höchstens ${AW.VERMOEGEN_SPIELRAUM} Prozentpunkte vom Ziel entfernt. Stand jeweils am Monatsende${ab ? `, ab ${esc(kurzTag(ab) + ab.slice(0, 4))}` : ''}.</p></section>` : '';
      }
      const daneben = p.liste.filter((x) => x.passt === false);
      blick = [`Dein Vermögen: ${R.euroRund(p.summe)}${p.mitGiro ? '' : ' (ohne Girokonto, das kennt die App nur für heute)'}.`]
        .concat(daneben.length ? daneben.slice(0, 3).map((x) => `${x.topf.name}: ${pz(x.anteil)} statt ${x.topf.ziel} % (${x.anteil > x.topf.ziel ? R.euroRund(x.betrag - p.summe * x.topf.ziel / 100) + ' zu viel' : R.euroRund(p.summe * x.topf.ziel / 100 - x.betrag) + ' zu wenig'}).`) : p.liste.some((x) => x.passt) ? ['Alle Töpfe mit Ziel passen ✓'] : [])
        .concat(p.liste.filter((x) => x.leer && x.topf.ziel != null).map((x) => `„${x.topf.name}“ ist noch leer: unter „Regel einstellen“ etwas zuordnen.`));
    }
    mehr += `<button class="knopf rahmen" data-a="regel">⚙ Regel einstellen</button>`;
  } else if (jm.kreis === 'regel') {
    const toepfe = AW.regel(z.daten);
    const p = AW.regelPruefung(z.daten, welche, heute(), toepfe);
    const pz = (x) => `${Math.round(x)} %`;
    const aussen = p.liste.map((x, i) => ({ b: x.betrag, f: TOPF_FARBEN[i % TOPF_FARBEN.length] })).concat([{ b: p.rest, f: JM_ANDERE }, { b: Math.max(0, p.uebrig), f: 'rgba(255,255,255,.14)' }]);
    const innen = p.liste.map((x, i) => ({ b: x.topf.ziel || 0, f: TOPF_FARBEN[i % TOPF_FARBEN.length] }));
    const zeilen = p.liste.map((x, i) => `<div class="jm-leg"><i style="background:${TOPF_FARBEN[i % TOPF_FARBEN.length]}"></i><span>${esc(x.topf.name)}</span><b>${pz(x.anteil)}</b><small class="${x.passt === true ? 'plus-zahl' : x.passt === false ? 'minus-zahl' : 'gedaempft'}">${x.leer ? 'leer' : x.topf.ziel == null ? '–' : (x.passt ? '✓ ' : '✗ ') + x.topf.ziel}</small></div>`).join('')
      + (p.rest > 0 ? `<div class="jm-leg"><i style="background:${JM_ANDERE}"></i><span>Ohne Topf</span><b>${pz(p.restAnteil)}</b><small></small></div>` : '')
      + `<div class="jm-leg"><i style="background:rgba(255,255,255,.25)"></i><span>${p.uebrig >= 0 ? 'Übrig' : 'Fehlt'}</span><b class="${p.uebrig < 0 ? 'minus-zahl' : ''}">${pz(Math.abs(p.uebrigAnteil))}</b><small></small></div>`;
    karte = `<section class="karte jm-karte">${kopf}<div class="jm-oben">${jmKreis(aussen, `<small>Netto</small><b>${R.euroRund(p.netto)}</b>`, innen)}<div class="jm-legende">${zeilen}</div></div></section>`;
    if (jm.jahr) {
      const raster = p.liste.map((x, i) => ({ x, i })).filter((o) => o.x.topf.ziel != null && !o.x.leer).map(({ x, i }) => `<span class="jm-rname"><i style="background:${TOPF_FARBEN[i % TOPF_FARBEN.length]}"></i>${esc(x.topf.name)}</span>`
        + d.monate.map((s) => { if (s === d.laufend) return '<span class="jm-zelle laeuft">·</span>'; const q = AW.regelPruefung(z.daten, [s], heute(), [x.topf]).liste[0]; return `<span class="jm-zelle ${q.passt ? 'ja' : 'nein'}" title="${Math.round(q.anteil)} %">${q.passt ? '✓' : '✗'}</span>`; }).join('')).join('');
      mehr += raster ? `<section class="karte"><b class="jm-titel">In welchen Monaten passt es?</b><div class="jm-raster" style="grid-template-columns:minmax(80px,1.4fr) repeat(${d.monate.length},minmax(0,1fr))"><span></span>${d.monate.map((s) => `<span class="jm-mkopf">${R.MONATE_KURZ[Number(s.slice(5)) - 1].slice(0, 3)}</span>`).join('')}${raster}</div>
        <p class="hinweistext">✓ passt, ✗ daneben, ± ${AW.SPIELRAUM} Prozentpunkte Spielraum. „Höchstens“-Töpfe dürfen nicht drüber, „mindestens“-Töpfe nicht drunter. Laufender Monat ohne Wertung.</p></section>` : '';
    }
    const daneben = p.liste.filter((x) => x.passt === false);
    blick = [`Vom Netto (${R.euroRund(p.netto)}) ${p.uebrig >= 0 ? `bleiben ${pz(p.uebrigAnteil)} übrig` : `fehlen ${R.euroRund(-p.uebrig)}`}.`]
      .concat(daneben.length ? daneben.slice(0, 3).map((x) => `${x.topf.name}: ${pz(x.anteil)} statt ${x.topf.art === 'min' ? 'mindestens' : 'höchstens'} ${x.topf.ziel} %.`) : p.liste.some((x) => x.passt) ? ['Alle Töpfe mit Ziel passen ✓'] : [])
      .concat(p.liste.filter((x) => x.leer).map((x) => `„${x.topf.name}“ ist noch leer: unter „Regel einstellen“ ein Konto oder eine Kategorie zuordnen.`));
    mehr += `<button class="knopf rahmen" data-a="regel">⚙ Regel einstellen</button>`;
  } else {
    const s = d.summen(welche);
    const teile = d.gruppen.map((g) => ({ g, b: s.g.get(g.id) || 0 })).filter((x) => x.b > 0).sort((a, b) => (a.g.id === '__andere') - (b.g.id === '__andere') || b.b - a.b);
    const ges = s.summe || 1;
    const mitte = `<small>${jm.jahr ? 'im Jahr' : 'im Monat'}</small><b class="minus-zahl">${R.euroRund(s.summe)}</b><small>${jm.jahr ? (d.schnitt != null ? 'Ø ' + R.euroRund(d.schnitt) + ' im Monat' : '') : d.schnitt != null ? (s.summe > d.schnitt ? '▲ ' : '▼ ') + R.euroRund(Math.abs(s.summe - d.schnitt)) + ' zum Ø' : ''}</small>`;
    const leg = teile.map((x) => `<div class="jm-leg"><i style="background:${x.g.f}"></i><span>${esc(x.g.k.name)}</span><b>${Math.round(x.b / ges * 100)} %</b></div>`).join('');
    karte = `<section class="karte jm-karte">${kopf}<div class="jm-oben">${jmKreis(teile.map((x) => ({ b: x.b, f: x.g.f })), mitte)}<div class="jm-legende">${leg || '<p class="hinweistext">Nichts ausgegeben.</p>'}</div></div></section>`;
    if (jm.jahr) {
      const max = Math.max(1, ...d.monate.map((m) => d.summen([m]).summe));
      const H = 150;
      const saeulen = d.monate.map((m) => { const q = d.summen([m]); return `<button class="jm-saeule ${m === d.laufend ? 'laeuft' : ''}" data-a="jm-monat" data-wert="${m}" aria-label="${esc(monatsName(m))}: ${esc(R.euroRund(q.summe))}">${[...d.gruppen].reverse().map((g) => { const b = q.g.get(g.id) || 0; return b > 0 ? `<span style="height:${Math.max(2, b / max * H).toFixed(1)}px;background:${g.f}"></span>` : ''; }).join('')}</button>`; }).join('');
      mehr += `<section class="karte"><div class="jm-zeile"><b class="jm-titel">Jeder Monat</b>${d.schnitt != null ? '<small class="klein">Strich = dein Schnitt</small>' : ''}</div>
        <div class="jm-balken">${d.schnitt != null ? `<div class="jm-schnitt" style="bottom:${(d.schnitt / max * H).toFixed(1)}px"></div>` : ''}${saeulen}</div>
        <div class="jm-mlabel">${d.monate.map((m) => `<span>${R.MONATE_KURZ[Number(m.slice(5)) - 1].slice(0, 1)}</span>`).join('')}</div>
        <p class="hinweistext">Monat antippen zeigt ihn als Kreis.${d.monate.includes(d.laufend) ? ' Blass = läuft noch.' : ''}</p></section>`;
    }
    const kats = [...s.k.entries()].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const farbe = (id) => d.farbeVon.get(id) || JM_ANDERE;
    mehr += `<div class="gruppen-kopf">${jm.jahr ? 'Nach Kategorie im Jahr' : 'Nach Kategorie · Vergleich mit deinem Schnitt'}</div><section class="karte zl-liste">${kats.map(([id, b]) => {
      const k = R.kategorie(z.daten, id) || { name: 'Ohne Kategorie' }, o = d.schnittKat(id);
      let vgl = '', kl = '';
      if (jm.jahr) vgl = o != null ? `Ø ${R.euroRund(o)} im Monat` : '';
      else if (o != null) { const df = b - o; vgl = Math.abs(df) < 5 ? 'wie sonst' : `${R.euroRund(Math.abs(df))} ${df > 0 ? 'mehr' : 'weniger'} als sonst`; kl = Math.abs(df) < 5 ? '' : df > 0 ? 'minus-zahl' : 'plus-zahl'; }
      return `<div class="zl jm-kat"><span class="jm-punkt" style="background:${farbe(id)}"></span><span class="zl-t"><span class="zl-n">${esc(k.name)}</span>${vgl ? `<small class="${kl}">${esc(vgl)}</small>` : ''}</span><span class="zl-w"><b>${R.euroRund(b)}</b><small>${Math.round(b / ges * 100)} %</small></span></div>`;
    }).join('') || '<p class="hinweistext" style="padding:12px 0">Nichts ausgegeben.</p>'}</section>`;
    const top = kats[0];
    if (jm.jahr) {
      const ganze = d.ganze.map((m) => ({ m, b: d.summen([m]).summe })).sort((a, b) => b.b - a.b);
      if (ganze.length) blick.push(`Am teuersten war der ${monatsName(ganze[0].m)}: ${R.euroRund(ganze[0].b)}.`);
      if (top) blick.push(`Am meisten geht für ${(R.kategorie(z.daten, top[0]) || { name: '?' }).name} weg: ${Math.round(top[1] / ges * 100)} % von allem.`);
    } else {
      if (d.schnitt != null) blick.push(`${monatsName(jm.monat)}: ${R.euroRund(s.summe)}, ${R.euroRund(Math.abs(s.summe - d.schnitt))} ${s.summe > d.schnitt ? 'mehr' : 'weniger'} als dein Schnitt${jm.monat === d.laufend ? ' (Monat läuft noch)' : ''}.`);
      const df = kats.map(([id, b]) => ({ id, df: b - (d.schnittKat(id) || 0) })).filter((x) => d.schnittKat(x.id) != null).sort((a, b) => b.df - a.df);
      if (df.length && df[0].df >= 5) blick.push(`Mehr als sonst: ${R.kategorie(z.daten, df[0].id).name} (+ ${R.euroRund(df[0].df)}).`);
    }
  }
  const blickHtml = blick.length ? `<section class="karte jm-blick"><div class="label">Auf einen Blick</div>${blick.map((x) => `<p>${esc(x)}</p>`).join('')}</section>` : '';
  return seite('Jahr und Monat', `<div class="jm" style="--bereich:#b9a3f0">${schalter}${basisSchalter}${karte}${blickHtml}${mehr}${jm.kreis === 'regel' && jm.basis === 'vermoegen' ? '<p class="hinweistext">Anteile von allem, was auf deinen Konten liegt (Girokonto nur heute). Konten mit Sockel und Töpfen zählen getrennt. Anhalt, keine Finanzberatung.</p>' : ''}${jm.kreis === 'regel' && jm.basis !== 'vermoegen' ? '<p class="hinweistext">Anteile vom Netto des Zeitraums. Ausgaben = Buchungen und abgebuchte Fixkosten, Sparen = Überträge auf die zugeordneten Konten. Anhalt, keine Finanzberatung.</p>' : ''}</div>`);
}

// Fenster „Regel einstellen“
function regelHtml(eb) {
  const e = eb.entwurf;
  const kats = z.daten.kategorien.filter((k) => k.art === 'fix' || k.art === 'budget');
  const konten = (z.daten.sparraten || []).filter((sp) => R.kontoArt(sp) === 'sparen');
  const wo = (typ, id) => e.findIndex((t) => (typ === 'kat' ? t.kats : typ === 'teil' ? (t.teile || []) : t.konten).includes(id));
  const vm = eb.basis === 'vermoegen', teile = vm ? AW.vermoegenTeile(z.daten, heute(), heute()) : [];
  const summe = e.reduce((a, t) => a + (t.ziel || 0), 0);
  const toepfe = e.map((t, i) => {
    const auf = eb.offen === i;
    const chips = (typ, l) => l.map((x) => { const w = wo(typ, x.id); return `<button class="chip ${w >= 0 && w !== i ? 'woanders' : ''}" data-a="rg-zu" data-i="${i}" data-typ="${typ}" data-wert="${esc(x.id)}" aria-pressed="${w === i}">${esc(x.name)}${w >= 0 && w !== i ? ` <small>· ${esc(e[w].name)}</small>` : ''}</button>`; }).join('');
    return `<div class="rg-topf"><div class="rg-kopf"><i style="background:${TOPF_FARBEN[i % TOPF_FARBEN.length]}"></i><b>${esc(t.name)}</b>
        <button class="knopf rund klein-rund" data-a="rg-ziel" data-i="${i}" data-wert="-5" aria-label="weniger">−</button><span class="rg-wert">${t.ziel == null ? '–' : t.ziel + ' %'}</span><button class="knopf rund klein-rund" data-a="rg-ziel" data-i="${i}" data-wert="5" aria-label="mehr">+</button></div>
      <div class="rg-unter"><div class="umschalter klein-u">${['max', 'min'].map((a) => `<button data-a="rg-art" data-i="${i}" data-wert="${a}" aria-pressed="${t.art === a}">${a === 'max' ? 'höchstens' : 'mindestens'}</button>`).join('')}</div>
        <button class="link-knopf" data-a="rg-offen" data-i="${i}">${vm ? (t.teile || []).length : t.kats.length + t.konten.length} zugeordnet ${auf ? '▴' : '▾'}</button></div>
      ${auf && vm ? `<div class="rg-zu"><small class="klein">Konten und Töpfe</small><div class="chips">${chips('teil', teile)}</div></div>` : ''}${auf && !vm ? `<div class="rg-zu"><small class="klein">Kategorien</small><div class="chips">${chips('kat', kats)}</div>${konten.length ? `<small class="klein">Überträge auf Konten</small><div class="chips">${chips('konto', konten)}</div>` : ''}</div>` : ''}</div>`;
  }).join('');
  return sheet(`<h2>Regel einstellen</h2>
    <p class="hinweistext">${vm ? 'Zuordnung fürs Vermögen: welche Konten und Töpfe zu welchem Topf gehören. Die Ziele gelten für Netto und Vermögen gleich.' : 'Zuordnung fürs Netto: welche Ausgaben und Überträge zu welchem Topf gehören.'} „–“ = ohne Ziel, nur zum Ansehen. Was nirgends zugeordnet ist, steht als „Ohne Topf“ im Kreis.</p>
    <div class="chips"><button class="chip" data-a="rg-vorlage" data-wert="jan">30 · 30 · 30 · 10</button><button class="chip" data-a="rg-vorlage" data-wert="503020">50 · 30 · 20</button></div>
    ${toepfe}
    <p class="hinweistext ${summe === 100 ? '' : 'warn-text'}">Ziele zusammen: ${summe} %${summe === 100 ? ' ✓' : ' (gedacht sind 100 %)'}</p>
    <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="rg-speichern">Speichern</button></div>`, 'Regel einstellen');
}

// ---------- v54: Ausblick ----------
function ausblickHtml() {
  const h = heute();
  const kp = AW.konsumPrognose(z.daten, h);
  const zl = AW.ziele(z.daten, h);
  const vm = AW.vermoegen(z.daten, h);
  const mu = AW.muster(z.daten, h);
  const wg = z.weniger || { kat: null, betrag: 50 };
  const kats = z.daten.kategorien.filter((k) => k.art === 'budget').slice(0, 8);
  const monatText = (m) => { const d = new Date(h + 'T12:00:00'); d.setMonth(d.getMonth() + m); return monatsName(R.ymAus(R.datumText(d))) + ' ' + d.getFullYear(); };
  const konsum = kp ? `<section class="karte"><div class="label">Konsum bis zum nächsten Übertrag</div>
      <div class="sp-zahl ${kp.amEnde < 0 ? 'minus-zahl' : ''}">${kp.amEnde < 0 ? '− ' + R.euroRund(-kp.amEnde) : '≈ ' + R.euroRund(kp.amEnde)}</div>
      <p class="hinweistext">am ${esc(kurzTag(kp.naechster))}, wenn du weiter ≈ ${esc(R.euro(kp.tempo))} am Tag ausgibst (Schnitt der letzten 14 Tage). Heute: ${esc(R.euroRund(kp.stand))}.</p>
      ${kp.proKat.length ? `<div class="aus-liste">${kp.proKat.map((x) => `<div><span>${esc(mitEmoji(x.kategorie) + x.kategorie.name)}</span>${x.passt ? `<span class="plus-zahl">passt${x.restAmEnde > 0 ? ', ≈ ' + esc(R.euroRund(x.restAmEnde)) + ' Rest' : ''}</span>` : `<span class="minus-zahl">${x.reichtBis <= h ? 'schon aufgebraucht' : 'reicht bis ≈ ' + esc(kurzTag(x.reichtBis))}</span>`}</div>`).join('')}</div>` : ''}</section>` : '';
  const fv = (b, j) => R.zinseszins({ rate: b, zins: 6, jahre: j }).wert;
  const weniger = `<section class="karte"><div class="label">Was wäre, wenn ich weniger ausgebe …</div>
      <div class="chips">${kats.map((k) => `<button class="chip" data-a="wg-kat" data-wert="${esc(k.id)}" aria-pressed="${wg.kat === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('')}</div>
      <div class="chips">${[20, 50, 100, 150].map((b) => `<button class="chip" data-a="wg-betrag" data-wert="${b}" aria-pressed="${wg.betrag === b}">${b} € im Monat</button>`).join('')}</div>
      <div class="aus-raster">${[['In 1 Jahr', wg.betrag * 12, 'einfach gespart'], ['In 5 Jahren', fv(wg.betrag, 5), 'mit Zins · ohne: ' + R.euroRund(wg.betrag * 60)], ['In 10 Jahren', fv(wg.betrag, 10), 'mit Zins · ohne: ' + R.euroRund(wg.betrag * 120)], ['In 30 Jahren', fv(wg.betrag, 30), 'mit Zins · ohne: ' + R.euroRund(wg.betrag * 360)]].map(([t, w, u]) => `<div><small>${t}</small><b class="plus-zahl">${R.euroRund(w)}</b><small>${esc(u)}</small></div>`).join('')}</div>
      <p class="hinweistext">Mit Zins: angelegt mit 6 % im Jahr, nicht garantiert, vor Steuern. Keine Finanzberatung.</p></section>`;
  const zielKarte = zl.length ? `<section class="karte"><div class="label">Deine Ziele</div><div class="aus-ziele">${zl.map((x) => `<div><div><span>${esc(x.name)}</span><span>${x.stand >= x.ziel ? '<span class="plus-zahl">erreicht ✓</span>' : esc(R.euroRund(x.stand)) + ' von ' + esc(R.euroRund(x.ziel))}</span></div>
      <span class="aus-fortschritt"><span style="width:${Math.max(0, Math.min(100, x.stand / x.ziel * 100)).toFixed(1)}%;background:var(--akzent)"></span></span>
      ${x.stand < x.ziel ? `<small>${x.monate ? `mit ${esc(R.euroRund(x.rate))} im Monat erreicht im ${esc(monatText(x.monate))}` : 'ohne feste Rate – Rate festlegen, dann rechnet die App das Datum aus'}</small>` : ''}</div>`).join('')}</div></section>` : '';
  const vmKarte = `<section class="karte"><div class="label">Vermögen in 12 Monaten</div><div class="sp-zahl">≈ ${R.euroRund(vm.in12)}</div>
      <p class="hinweistext">heute ${esc(R.euroRund(vm.jetzt))} · nur Stände und feste Sparraten (${esc(R.euroRund(vm.rate))} im Monat), ohne Kursgewinne</p>
      <div class="aus-saeulen">${vm.monate.map((w) => `<span style="height:${Math.max(4, w / Math.max(vm.in12, 1) * 78).toFixed(0)}px"></span>`).join('')}</div></section>`;
  const muKarte = mu.genug ? `<section class="karte"><div class="label">Muster in deinen Ausgaben</div><div class="aus-muster">
      ${mu.top && mu.top.schnitt > 0 ? `<p>📅 <b>${esc(mu.top.tag)}s</b> gibst du am meisten aus: im Schnitt ${esc(R.euro(mu.top.schnitt))} (andere Tage: ${esc(R.euro(mu.rest))}).</p>` : ''}
      <p>✨ <b>${mu.ohne} ${mu.ohne === 1 ? 'Tag' : 'Tage'} ohne Ausgaben</b> diese Woche – in der Woche davor waren es ${mu.ohneVor}.</p>
      ${mu.ort ? `<p>📍 Am häufigsten: <b>${esc(mu.ort.ort)}</b>, ${mu.ort.anzahl}-mal in 30 Tagen für ${esc(R.euro(mu.ort.summe))} – aufs Jahr ≈ ${esc(R.euroRund(mu.ort.jahr))}.</p>` : ''}
      <p class="hinweistext">Aus den letzten 90 Tagen.</p></div></section>` : '';
  return seite('Ausblick', konsum + `<section class="karte spielraum-karte">${wasWennHtml()}</section>` + weniger + zielKarte + vmKarte + muKarte + '<div class="fab-platz"></div>');
}

// ---------- v54: Steuer-Check ----------
function steuerHtml() {
  const jahr = Number(heute().slice(0, 4));
  const sc = AW.steuerCheck(z.daten, jahr);
  const anteil = Math.min(100, sc.pauschbetrag / Math.max(sc.summe, sc.pauschbetrag) * 100);
  const posten = sc.posten.map((p) => `<div class="st-posten"><div><b>${esc(p.name)}</b><small>${esc(p.woher)}</small></div><span class="${p.fehlt ? 'gedaempft' : ''}">${p.fehlt ? '–' : esc(R.euroRund(p.betrag))}</span></div>`).join('');
  const bildOhneNotiz = z.daten.buchungen.filter((b) => b.zeit.slice(0, 4) === String(jahr) && (z.daten.kategorien.find((k) => k.id === b.kategorieId) || {}).id === 'bildung' && !b.notiz).length;
  const vergessen = [
    sc.km ? '' : '🚗 Trag deinen Arbeitsweg ein, dann rechnet die App die Fahrtkosten aus deinen Diensten.',
    bildOhneNotiz ? `📚 ${bildOhneNotiz} ${bildOhneNotiz === 1 ? 'Buchung' : 'Buchungen'} in „Bildung“ ohne Notiz – beruflich oder privat?` : '',
    '🏷️ Markiere Ausgaben für den Beruf mit dem Tag #steuer, dann stehen sie hier.'
  ].filter(Boolean);
  return seite('Steuer-Check ' + jahr, `<p class="hinweistext">Für die Steuererklärung ${jahr} (Abgabe ${jahr + 1}). Die App sammelt, was sie aus deinen Buchungen, Diensten und Verträgen kennt.</p>
    <section class="karte"><div class="label">Werbungskosten</div>
      <div class="st-zahl"><b>${R.euroRund(sc.summe)}</b><span class="${sc.ueber > 0 ? 'plus-zahl' : 'gedaempft'}">${sc.ueber > 0 ? R.euroRund(sc.ueber) + ' über der Pauschale' : R.euroRund(-sc.ueber) + ' unter der Pauschale'}</span></div>
      <div class="st-balken"><span style="width:${(sc.summe / Math.max(sc.summe, sc.pauschbetrag) * 100).toFixed(1)}%"></span><i style="left:${anteil.toFixed(1)}%"></i></div>
      <small class="hinweistext">Strich = Arbeitnehmer-Pauschbetrag ${R.euroRund(sc.pauschbetrag)}. Nur was darüber liegt, senkt die Steuer.</small>
      <div class="st-liste">${posten}</div>
      <button class="knopf klein" data-a="steuer-weg">✎ Arbeitsweg und Arbeitstage</button>
      <p class="hinweistext">Fahrtkosten: seit 2026 38 Cent je Kilometer des einfachen Wegs, ab dem ersten Kilometer.</p></section>
    <section class="karte"><div class="label">Weitere Posten</div><div class="st-liste">
      <div class="st-posten"><div><b>Riester-Beiträge</b><small>Anlage AV – Beiträge und Zulage bis zum Höchstbetrag</small></div><span>${sc.riester ? esc(R.euroRund(sc.riester)) : '–'}</span></div>
      <div class="st-posten"><div><b>Honorare als Dozent</b><small>Bis ${R.euroRund(AW.STEUER.uebungsleiter)} im Jahr steuerfrei, wenn die Voraussetzungen der Übungsleiterpauschale erfüllt sind</small></div><span class="st-marke">prüfen</span></div>
      <div class="st-posten"><div><b>Haftpflicht, Unfall</b><small>Vorsorgeaufwendungen – wirken oft nicht mehr, wenn Kranken- und Pflegebeiträge den Höchstbetrag schon füllen</small></div><span class="st-marke">prüfen</span></div>
      <div class="st-posten"><div><b>Handwerker, Umzugsfirma</b><small>Steuerermäßigung auf den Anteil der Arbeitskosten – Rechnung aufheben</small></div><span class="st-marke">prüfen</span></div>
    </div></section>
    <section class="karte"><div class="label">Vielleicht vergessen?</div><div class="aus-muster">${vergessen.map((x) => `<p>${esc(x)}</p>`).join('')}</div>
      <button class="knopf" data-a="steuer-verlauf">Alle #steuer im Verlauf</button></section>
    <p class="hinweistext">Anhalt, keine Steuerberatung. Was zählt, entscheidet das Finanzamt; Belege aufheben.</p><div class="fab-platz"></div>`);
}

// ---------- v53: Töpfe auf einem Sparkonto ----------
function toepfeHtml(id) {
  const sp = z.daten.sparraten.find((x) => x.id === id);
  if (!sp) return '';
  const h = heute();
  const a = R.kontoAufteilung(z.daten, sp, h);
  const offen = R.offeneAusgleiche(z.daten, sp);
  const ausgaben = R.topfAusgabenVon(z.daten, sp.id).slice(0, 6);
  const topfName = (tid) => { const t = (sp.toepfe || []).find((x) => x.id === tid); return t ? t.name : 'freier Teil'; };
  const zeileT = (t, st) => `<button class="posten" data-a="topf" data-id="${esc(t.id)}" data-konto="${esc(sp.id)}"><span class="t"><span class="n">${esc(t.name)}</span><small>${Number(t.rate) > 0 ? `jeden ${sp.tag || 1}. + ${esc(R.euro(t.rate))}` : 'ohne feste Rate'}${Number(t.ziel) > 0 ? ` · Ziel ${esc(R.euroRund(t.ziel))}` : ''}${st < 0 ? (Number(t.rate) > 0 ? ' · im Minus, füllt sich mit den Raten' : ' · im Minus: Rate festlegen oder Stand anpassen') : ''}</small>${Number(t.ziel) > 0 ? `<span class="mini"><span style="width:${Math.max(0, Math.min(100, st / t.ziel * 100)).toFixed(1)}%"></span></span>` : ''}</span><span class="b ${st < 0 ? 'minus-zahl' : ''}">${R.euro(st)}</span>${PFEIL}</button>`;
  return `<section class="karte liste toepfe">
      <div class="label">Aufteilung</div>
      <div class="posten statisch"><span class="t"><span class="n">Stand gesamt</span></span><span class="b">${R.euro(a.stand)}</span></div>
      <button class="posten" data-a="sockel" data-konto="${esc(sp.id)}"><span class="t"><span class="n">🔒 Rücklage (fester Sockel)</span><small>${a.sockel > 0 ? 'soll immer bleiben' : 'noch nicht festgelegt – antippen'}</small></span><span class="b">${R.euro(a.sockel)}</span>${PFEIL}</button>
      ${a.toepfe.map((x) => zeileT(x.topf, x.stand)).join('')}
      ${a.offen > 0 ? `<div class="posten statisch"><span class="t"><span class="n">Noch zurückzuholen</span><small>vom Girokonto bezahlt, kommt von hier</small></span><span class="b">${R.euro(a.offen)}</span></div>` : ''}
      <div class="posten statisch summe"><span class="t"><span class="n">${a.unterSockel ? 'Fehlt' : 'Frei'}</span><small>${a.unterSockel ? 'Das Konto liegt unter Rücklage und Töpfen' : 'was nicht verplant ist'}</small></span><span class="b ${a.unterSockel ? 'minus-zahl' : 'plus-zahl'}">${R.euro(Math.abs(a.frei))}</span></div>
      <div class="zwei"><button class="knopf klein akzent" data-a="topf" data-konto="${esc(sp.id)}">${ICON.plus} Topf</button><button class="knopf klein" data-a="topfausgabe" data-konto="${esc(sp.id)}">− Ausgabe aus diesem Konto</button></div>
      ${offen.map((x) => `<div class="hinweis-karte ausgleich"><span>${esc(R.euro(x.betrag))} für „${esc(x.name || 'Ausgabe')}“ (${esc(topfName(x.topfId))}) hast du vom Girokonto bezahlt. Überweise sie dir von ${esc(sp.name)} zurück.</span><button class="knopf klein haupt" data-a="ausgleich" data-id="${esc(x.id)}">Zurückgeholt</button></div>`).join('')}
      ${ausgaben.length ? `<div class="unterkopf">Ausgaben aus diesem Konto</div>${ausgaben.map((x) => `<button class="posten" data-a="topfausgabe" data-id="${esc(x.id)}" data-konto="${esc(sp.id)}"><span class="t"><span class="n">${esc(x.name || 'Ausgabe')}</span><small>${esc(kurzDatum(x.datum))} ${x.datum.slice(0, 4)} · ${esc(topfName(x.topfId))}${x.bezahltVon === 'eingang' ? ' · vom Girokonto' + (x.erledigt ? ', zurückgeholt' : '') : ''}</small></span><span class="b">${rausZ(x.betrag)}</span>${PFEIL}</button>`).join('')}` : ''}
      <p class="hinweistext">Töpfe sind Teile dieses Kontos, zum Beispiel für Arzt oder Urlaub. Jeder Topf wächst jeden Monat um seine Rate. Ausgaben aus einem Topf zählen nicht in deine Budgets.</p>
    </section>`;
}
// nach einer Änderung: Stand im offenen Konto-Blatt neu setzen
function kontoBlattAuffrischen(kontoId) {
  const eb = z.ebenen.find((x) => x.art === 'sparkonto' && x.id === kontoId);
  const sp = z.daten.sparraten.find((x) => x.id === kontoId);
  if (eb && sp && eb.entwurf) eb.entwurf.standText = R.euro(R.sparStand(sp, heute(), z.daten), false);
}

function sheet(inhalt, titel) {
  return `<div class="schleier" data-a="schliessen-schleier"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(titel)}"><div class="griff"></div>${inhalt}</div></div>`;
}
function seite(titel, inhalt) {
  return `<div class="seite" role="dialog" aria-modal="true" aria-label="${esc(titel)}"><div class="seite-innen">
    <div class="seite-kopf"><button class="knopf rund" data-a="schliessen" aria-label="Zurück">${ICON.zurueck}</button><h2>${esc(titel)}</h2></div>${inhalt}</div></div>`;
}
// ---------- Eintragen: Umschalter und Übertrag ----------
function eintragenWahl(art) {
  return `<div class="ansicht-wahl vier">${[['ausgabe', '− Ausgabe'], ['einnahme', '+ Einnahme'], ['uebertrag', '⇄ Übertrag'], ['abo', '↻ Abo']].map(([w, t]) => `<button data-a="et-art" data-wert="${w}" aria-pressed="${art === w}">${t}</button>`).join('')}</div>`;
}
function alleKonten() { return [R.ruecklage(z.daten), R.konsumKonto(z.daten)].concat(R.sparratenNormal(z.daten), R.sparratenExtern(z.daten)).filter(Boolean); }
// ---------- v33: Einrichtung zwischenspeichern ----------
const EF_FELDER = ['erstStart', 'schritt', 'gehalt', 'listen', 'einnahmen', 'ausgeblendet', 'kategorieWeg', 'ruecklage', 'sparen', 'budgets'];
function efEntwurf(eb) { const o = { gespeichert: new Date().toISOString(), mitBasis: !!eb.basis }; for (const k of EF_FELDER) o[k] = kopie(eb[k]); return o; }
function efAusEntwurf(ent) {
  const basis = ent.mitBasis ? D.leereDaten() : null;
  const eb = E.neueEinfuehrung(basis || z.daten, !!ent.erstStart);
  for (const k of EF_FELDER) if (ent[k] !== undefined) eb[k] = kopie(ent[k]);
  eb.schritt = Math.min(Math.max(0, Number(eb.schritt) || 0), E.SCHRITTE.length - 1);
  if (basis) eb.basis = basis;
  return eb;
}
async function efMerken(eb, laut) {
  const ent = efEntwurf(eb);
  if (laut) await aendern((d) => { d.einstellungen.einrichtungEntwurf = ent; }, { text: 'Zwischengespeichert · weiter über „Einrichtung fortsetzen“' });
  else { z.daten.einstellungen.einrichtungEntwurf = ent; try { await D.speichern(z.daten); } catch (e) { /* still: beim nächsten Schritt wieder */ } }
}
function efFortsetzenKarte() {
  const ent = z.daten.einstellungen.einrichtungEntwurf; if (!ent) return '';
  const wann = ent.gespeichert ? new Date(ent.gespeichert).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' }) + ' ' + new Date(ent.gespeichert).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
  return `<section class="karte gehalt-frage ef-fortsetzen"><div class="gf-kopf"><span class="gf-symbol" aria-hidden="true">🧭</span><span class="t"><b>Einrichtung angefangen</b><small>Schritt ${(Number(ent.schritt) || 0) + 1} von ${E.SCHRITTE.length - 1}${wann ? ' · gespeichert ' + esc(wann) : ''}</small></span></div>
    <div class="zwei"><button class="knopf haupt" data-a="ef-fortsetzen">Fortsetzen</button><button class="knopf" data-a="ef-verwerfen">Verwerfen</button></div></section>`;
}
function konsumNamen() { return R.konsumKategorien(z.daten).map((k) => mitEmoji(k) + k.name).join(', '); }
const kurzDatum = (d) => Number(d.slice(8, 10)) + '. ' + R.MONATE_KURZ[Number(d.slice(5, 7)) - 1];
// v43: Abrechnung für Lohnmonat m (Kalendermonat) → Monat der App, zu dem diese Auszahlung zählt
// v43: „28.10.–27.11.“
const zeitraumText = (s) => { const z2 = R.zeitraum(s); const k = (d) => Number(d.slice(8)) + '.' + Number(d.slice(5, 7)) + '.'; return k(z2.von) + '–' + k(z2.bis); };
const abrMonat = (g, m) => R.gehaltMonat(m + '-' + R.zweistellig(R.ankunftsTag(g, m)));
const nachTagen = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return R.datumText(x); };

// ---------- v40: „Was du gerade hast“ – pro Konto, was verfügbar ist ----------
function postenText(l) {
  const n = l.map((f) => f.name);
  return n.length <= 2 ? n.join(' und ') : `${n.slice(0, 2).join(', ')} und ${n.length - 2} weitere`;
}
function eingangInfo(v) {
  if (!v) return null;
  const kurz = (d) => Number(d.slice(8)) + '.' + Number(d.slice(5, 7)) + '.';
  const ziel = v.gehalt && v.vorGehalt ? v.vorGehalt : v.tiefster;
  const verfuegbar = Math.min(v.heute, ziel.stand);
  const ab = Math.round((v.heute - verfuegbar) * 100) / 100;
  const bis = v.gehalt ? 'bis zum Gehalt' : `bis ${kurz(v.bis)}`;
  return { verfuegbar, warn: verfuegbar < 0, gross: verfuegbar < 0 ? `Es fehlen ${R.euroRund(-verfuegbar)}` : `${R.euroRund(verfuegbar)} verfügbar`,
    klein: `${esc(v.heute < 0 ? '− ' + R.euroRund(-v.heute) : R.euroRund(v.heute))} auf dem Konto${ab > 0.5 ? `, ${bis} gehen noch ${esc(R.euroRund(ab))} ab` : ''}` };
}
function kontenJetzt() {
  const h = heute();
  const kurz = (d) => Number(d.slice(8)) + '.' + Number(d.slice(5, 7)) + '.';
  const zeile = (aktion, icon, name, unterName, gross, warn, klein) => `<button class="kj-zeile" ${aktion}><span class="kj-icon">${icon}</span><span class="kj-l"><b>${esc(name)}</b><small>${esc(unterName)}</small></span><span class="kj-r"><b class="${warn ? 'minus-zahl' : ''}">${gross}</b><small>${klein}</small></span></button>`;
  const z1 = [];
  const v = K.vorschau(z.daten, h);
  const e = eingangInfo(v);
  if (e && hinweisAn('kontostand')) z1.push(zeile('data-a="kontostand"', '🏦', v.name, 'Eingang', e.gross, e.warn, e.klein)); else if (hinweisAn('kontostand')) z1.push(`<button class="kj-zeile leer" data-a="kontostand"><span class="kj-icon">🏦</span><span class="kj-l"><b>Girokonto</b><small>Stand eintragen: dann siehst du, was bis zum Gehalt verfügbar ist</small></span><span class="kj-r">›</span></button>`);
  const u = R.konsumKonto(z.daten) ? R.konsumUebersicht(z.daten, h) : null;
  if (u) z1.push(zeile('data-a="bereich" data-wert="konsum"', '🛒', 'Konsum', u.konto.name, u.stand < 0 ? `${R.euroRund(-u.stand)} überzogen` : `${R.euroRund(u.stand)} verfügbar`, u.stand < 0, `bis ${kurz(u.naechster)}${u.stand > 0 ? ` · ${esc(R.euroRund(u.proTag))} pro Tag` : ''}`));
  const rk = R.ruecklage(z.daten);
  if (rk) z1.push(zeile('data-a="ruecklage"', '🗂️', rk.name || 'Rücklagenkonto', 'für jährliche Kosten', R.euroRund(R.ruecklageStand(z.daten, h)), false, `jeden ${rk.tag || 1}. kommen ${esc(R.euroRund(rk.betrag))} dazu`));
  for (const sp of R.sparratenNormal(z.daten)) {
    if (R.kontoArt(sp) !== 'sparen') continue;
    const auf = R.kontoAufteilung(z.daten, sp, h);
    const rate = Number(sp.betrag) > 0 ? `jeden ${sp.tag || 1}. kommen ${esc(R.euroRund(sp.betrag))} dazu` : 'kein Dauerauftrag';
    z1.push(zeile(`data-a="sparkonto" data-id="${esc(sp.id)}"`, '🐷', sp.name, 'Sparen', R.euroRund(auf.stand), auf.unterSockel, auf.aktiv ? `${auf.unterSockel ? `${esc(R.euroRund(-auf.frei))} unter Rücklage und Töpfen` : `davon frei ${esc(R.euroRund(auf.frei))}`} · ${rate}` : rate));
  }
  if (!z1.length) return '';
  return `<section class="karte konten-jetzt"><div class="label">Was du gerade hast</div>${z1.join('')}</section>`;
}

// ---------- v36: Kontostand des Eingangskontos ----------
const WOCHENTAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const tagMitWoche = (d) => WOCHENTAG[new Date(d + 'T12:00:00').getDay()] + ' ' + Number(d.slice(8, 10)) + '.' + Number(d.slice(5, 7)) + '.';
const vzRund = (x) => (x < 0 ? '− ' : '') + R.euroRund(Math.abs(x));
const standZahl = (x) => (x < 0 ? `<span class="minus-zahl">− ${R.euro(-x)}</span>` : R.euro(x));
function tiefsterSatz(v) {
  if (!v.zukunft.length) return '';
  const t = v.tiefster;
  if (t.stand < 0) return `<span class="warn-text">⚠ Am ${esc(tagMitWoche(t.datum))} fehlen ≈ ${R.euroRund(-t.stand)}</span>`;
  if (v.vorGehalt && v.gehalt) return `bis zum Gehalt (${esc(tagMitWoche(v.gehalt.datum))}) am tiefsten ≈ ${vzRund(v.vorGehalt.stand)}`;
  return `am tiefsten ≈ ${R.euroRund(t.stand)} am ${esc(tagMitWoche(t.datum))}`;
}
function kontostandZeile() {
  const v = K.vorschau(z.daten, heute());
  if (!v) return `<button class="konto-heute leer" data-a="kontostand"><span>🏦 Kontostand vom Girokonto eintragen</span><small>Dann siehst du, was bis zum Gehalt übrig bleibt ›</small></button>`;
  const alt = v.tageAlt >= 7 ? ` · Stand vom ${Number(v.standDatum.slice(8))}.${Number(v.standDatum.slice(5, 7))}.` : '';
  return `<button class="konto-heute ${v.tiefster.stand < 0 ? 'warn' : ''}" data-a="kontostand" aria-label="Kontostand ${esc(v.name)} ansehen"><span class="kh-zeile">🏦 Auf dem ${esc(v.name)} heute <b class="${v.heute < 0 ? 'minus-zahl' : ''}">${v.heute < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(v.heute))}</b></span><small>${tiefsterSatz(v)}${esc(alt)} ›</small></button>`;
}
function eingangKarte() {
  const v = K.vorschau(z.daten, heute());
  const e = eingangInfo(v);
  return `<button class="karte spar eingang" data-a="kontostand"><span class="symbol">🏦</span><span class="mitte"><span style="font-size:var(--t-text);font-weight:600">${esc(K.kontoName(z.daten))} · Eingangskonto</span><span class="klein">${e ? e.klein : 'Stand eintragen: dann siehst du, was bis zum Gehalt verfügbar ist'}</span></span>
    ${e ? `<span class="stand"><span style="font-size:var(--t-titel-karte);font-weight:500" class="${e.warn ? 'minus-zahl' : ''}">${e.gross}</span></span>` : ''}</button>`;
}
function ksZeile(x) {
  const zusatz = [x.art === 'geplant' ? 'geplant' : x.geschaetzt ? '≈ geschätzt' : '', x.tagOffen ? 'Tag offen' : '', x.art === 'buchung' && x.vorbei && x.bankBis && x.bankBis >= heute() ? 'noch nicht abgebucht' : '', x.eigentlich && x.eigentlich !== x.datum ? `fällig ${Number(x.eigentlich.slice(8))}.` : '', x.verschoben ? 'Bankarbeitstag' : ''].filter(Boolean).join(' · ');
  const ziel = x.fixkostenId ? `data-a="fixkosten" data-id="${esc(x.fixkostenId)}"` : x.wunschId ? `data-a="wunsch" data-id="${esc(x.wunschId)}"` : x.buchungId ? `data-a="buchung" data-id="${esc(x.buchungId)}"` : x.art === 'gehalt' ? 'data-a="gehalt"' : '';
  return `<${ziel ? 'button' : 'div'} class="ks-zeile" ${ziel}><span class="ks-l"><span>${esc(x.text)}</span>${zusatz ? `<small>${esc(zusatz)}</small>` : ''}</span><span class="ks-r">${x.betrag < 0 ? rausZ(-x.betrag) : reinZ(x.betrag)}<small class="${x.stand < 0 ? 'minus-zahl' : ''}">→ ${x.stand < 0 ? '− ' : ''}${R.euro(Math.abs(x.stand))}</small></span></${ziel ? 'button' : 'div'}>`;
}
function ksTage(l) {
  const tage = []; for (const x of l) { const t = tage[tage.length - 1]; if (t && t.datum === x.datum) t.l.push(x); else tage.push({ datum: x.datum, l: [x] }); }
  return tage.map((t) => `<div class="ks-tag">${esc(t.datum === heute() ? 'Heute · ' + tagMitWoche(t.datum) : tagMitWoche(t.datum))}</div>${t.l.map(ksZeile).join('')}`).join('');
}
function kontostandSeite() {
  const v = K.vorschau(z.daten, heute());
  const knoepfe = `<div class="zwei"><button class="knopf" data-a="ks-stand">✎ Neuer Stand</button><button class="knopf" data-a="csv">📥 CSV einlesen</button></div>`;
  if (!v) return `<section class="karte ring"><div class="label">Kontostand vom Girokonto</div>
    <p class="hinweistext">Trag ein, was heute auf dem Konto ist, auf dem dein Gehalt ankommt und von dem die Fixkosten abgehen. Die App rechnet dann Tag für Tag weiter: + Gehalt, − Fixkosten (am Bankarbeitstag), − Daueraufträge auf deine Konten, − Ausgaben, die nicht vom Konsumkonto bezahlt werden.</p>
    <p class="hinweistext">Oder lies einen Kontoauszug als CSV-Datei ein (Online-Banking → Umsätze → Export CSV). Dann übernimmt die App den Kontostand und die Ausgaben.</p>${knoepfe}</section>`;
  const ek = v.konto;
  const eingetragen = `${(Number(ek.stand) < 0 ? '− ' : '') + R.euro(Math.abs(Number(ek.stand)))} am ${Number(ek.standDatum.slice(8))}.${Number(ek.standDatum.slice(5, 7))}.${ek.standZeit && ek.standDatum === R.datumText(new Date(ek.standZeit)) && !/T23:59/.test(R.zeitText(new Date(ek.standZeit))) ? ' um ' + R.zeitText(new Date(ek.standZeit)).slice(11, 16) : ''}`;
  const g = v.gehalt;
  const warn = v.tiefster.stand < 0
    ? `<div class="frei-hinweis warn">⚠ Am ${esc(tagMitWoche(v.tiefster.datum))} fehlen ≈ ${R.euroRund(-v.tiefster.stand)}. Dann können Lastschriften zurückgehen – das kostet Gebühren. Vorher Geld aufs ${esc(v.name)} schieben oder eine Abbuchung verschieben.</div>`
    : v.zukunft.length && !(v.vorGehalt && v.vorGehalt.stand === v.tiefster.stand) ? `<div class="frei-hinweis neutral">Am tiefsten: ≈ ${R.euroRund(v.tiefster.stand)} am ${esc(tagMitWoche(v.tiefster.datum))}</div>` : '';
  const gehaltSatz = g ? `<div class="frei-hinweis neutral">${esc(g.name)} ${g.geschaetzt ? '≈ ' : ''}${R.euroRund(g.betrag)} am ${esc(tagMitWoche(g.datum))}${g.eigentlich && g.eigentlich !== g.datum ? ` (der ${Number(g.eigentlich.slice(8))}. ist kein Bankarbeitstag – vorsichtig gerechnet)` : ''}${v.vorGehalt ? ` · bis dahin am tiefsten ≈ ${vzRund(v.vorGehalt.stand)}` : ''}</div>` : '';
  const alt = v.tageAlt >= 7 ? `<div class="frei-hinweis">Dein Stand ist ${v.tageAlt} Tage alt. Je älter, desto ungenauer – trag ab und zu den echten Stand ein.</div>` : '';
  return `<section class="karte ring ks-kopf">
    <div class="label">Auf dem ${esc(v.name)} heute</div>
    <div class="grosszahl ${v.heute < 0 ? 'minus' : ''}" style="font-size:var(--t-zahl-xl)">${v.heute < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(v.heute))}</div>
    <p class="hinweistext">Eingetragen: ${esc(eingetragen)} · seitdem gerechnet</p>
    ${warn}${gehaltSatz}${alt}
    ${knoepfe}
  </section>
  <div class="abschnitt-kopf"><span class="label">Was noch kommt</span><span class="klein">bis ${esc(tagMitWoche(v.bis))}</span></div>
  <section class="karte liste ks-liste">${v.zukunft.length ? ksTage(v.zukunft) : '<div class="leer-zeile" style="border:0">Bis Monatsende kommt nichts mehr.</div>'}</section>
  ${v.vorbei.length ? `<div class="abschnitt-kopf"><span class="label">Seit deinem Stand</span><span class="klein">schon im „heute“ drin</span></div><section class="karte liste ks-liste">${ksTage(v.vorbei)}</section>` : ''}
  <p class="hinweistext">Gerechnet mit: Gehalt (geschätzt, bis es bestätigt ist; am Wochenende erst am nächsten Bankarbeitstag), weiteren festen Einnahmen, Fixkosten am Bankarbeitstag, Daueraufträgen auf deine Konten, Ausgaben aus Budgets, die nicht vom Konsumkonto bezahlt werden, – vorsichtig – dem noch offenen Rest dieser Budgets und geplanten Ausgaben mit Monat. Nicht drin: Schulden, Konsum-Ausgaben. Kartenzahlungen bucht die Bank oft erst 1–2 Bankarbeitstage später ab.</p>`;
}
function csvSeite(eb) {
  const kk = R.konsumKonto(z.daten);
  const l = eb.zeilen;
  const daten = eb.gelesen.buchungen.map((b) => b.datum).sort();
  const kurz = (d) => Number(d.slice(8)) + '.' + Number(d.slice(5, 7)) + '.';
  const kontoWahl = `<div class="wahl ${kk ? 'drei' : 'zwei-sp'}">${wahlKnopf('csv-konto', 'eingang', esc(K.kontoName(z.daten)), eb.konto === 'eingang')}${kk ? wahlKnopf('csv-konto', 'konsum', esc(kk.name), eb.konto === 'konsum') : ''}${wahlKnopf('csv-konto', 'anderes', 'Anderes Konto', eb.konto === 'anderes')}</div>`;
  const sa = eb.gelesen.saldo;
  const saldoHtml = eb.konto === 'anderes' ? '<p class="hinweistext">Bei „Anderes Konto“ übernimmt die App nur die Ausgaben, die du unten auswählst – keinen Kontostand.</p>'
    : sa ? `<button class="schalter" role="switch" aria-checked="${!!eb.saldoAn}" data-a="csv-saldo"><span class="t">Kontostand übernehmen: ${standZahl(sa.betrag)} am ${esc(kurz(sa.datum))}<br><span class="klein">${esc(eb.saldoHinweis || 'danach rechnet die App selbst weiter')}</span></span><span class="spur"></span></button>`
      : '<p class="hinweistext">In der Datei steht kein Kontostand. Den trägst du auf der Seite „Kontostand“ selbst ein.</p>';
  const erlaubt = C.erlaubteKategorien(z.daten, eb.konto === 'anderes' ? 'anderes' : eb.konto);
  const alleBudgets = budgetKats();
  const opt = (w, text, an) => `<option value="${esc(w)}" ${an ? 'selected' : ''}>${esc(text)}</option>`;
  const auswahl = (x) => {
    if (x.betrag > 0) return opt('', 'Nicht übernehmen', !x.wahl) + (gehalt() ? opt('gehalt', 'Als Gehalt eintragen', x.wahl === 'gehalt') : '') + opt('einnahme', 'Als Einnahme eintragen', x.wahl === 'einnahme');
    const andere = alleBudgets.filter((k) => !erlaubt.includes(k));
    return opt('', 'Nicht übernehmen', !x.wahl) + erlaubt.map((k) => opt(k.id, mitEmoji(k) + k.name, x.wahl === k.id)).join('')
      + (eb.konto === 'eingang' && kk && !erlaubt.length ? opt(C.NEU_EINGANG, '🏦 Neue Kategorie „Vom Eingangskonto“', x.wahl === C.NEU_EINGANG) : '')
      + (andere.length ? `<optgroup label="${esc(kk ? (eb.konto === 'konsum' ? 'Vom Eingangskonto bezahlt' : 'Vom ' + kk.name + ' bezahlt') : 'Weitere')}">${andere.map((k) => opt(k.id, mitEmoji(k) + k.name, x.wahl === k.id)).join('')}</optgroup>` : '');
  };
  const zeile = (x) => `<div class="csv-zeile ${x.wahl ? '' : 'aus'}"><div class="cz-kopf"><span class="cz-name">${esc(x.name)}</span>${x.betrag < 0 ? rausZ(-x.betrag) : reinZ(x.betrag)}</div>
    <div class="cz-unter"><span class="klein">${esc(kurz(x.datum))} · ${esc(x.grund)}</span><select class="eingabe cz-wahl" data-a-wechsel="csv-wahl" data-i="${x.i}" aria-label="${esc(x.name)}: übernehmen als">${auswahl(x)}</select></div></div>`;
  const rein = l.filter((x) => x.wahl); const raus = l.filter((x) => !x.wahl);
  const n = rein.length;
  return `<p class="hinweistext">${l.length === 1 ? '1 Umsatz' : l.length + ' Umsätze'} vom ${esc(kurz(daten[0]))} bis ${esc(kurz(daten[daten.length - 1]))}${eb.dateiName ? ' · ' + esc(eb.dateiName) : ''}</p>
    <section class="karte"><div class="label">Welches Konto ist das?</div>${kontoWahl}${saldoHtml}</section>
    <div class="abschnitt-kopf"><span class="label">Wird übernommen (${n})</span><span class="klein">als Ausgabe bzw. Einnahme</span></div>
    <section class="karte liste">${rein.map(zeile).join('') || '<div class="leer-zeile" style="border:0">Nichts ausgewählt.</div>'}</section>
    <div class="abschnitt-kopf"><span class="label">Nicht übernehmen (${raus.length})</span><span class="klein">Fixkosten, Überträge …</span></div>
    <section class="karte liste">${raus.map(zeile).join('') || '<div class="leer-zeile" style="border:0">–</div>'}</section>
    <p class="hinweistext">Gespeichert werden nur Datum, Betrag, Händler und Kategorie – keine IBAN und kein Verwendungszweck. Die Datei selbst behält die App nicht.</p>
    <div class="knopfreihe unten-fest"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="csv-los" ${n || (eb.saldoAn && eb.konto !== 'anderes') ? '' : 'disabled'}>${n ? (n === 1 ? '1 übernehmen' : n + ' übernehmen') : 'Nur Kontostand übernehmen'}</button></div>`;
}
function csvSaldoStandard(eb) {
  const sa = eb.gelesen.saldo; eb.saldoAn = false; eb.saldoHinweis = '';
  if (!sa || eb.konto === 'anderes') return;
  const alt = eb.konto === 'konsum' ? R.konsumKonto(z.daten) : K.eingangskonto(z.daten);
  if (alt && alt.standDatum && alt.standDatum > sa.datum) { eb.saldoHinweis = `Dein eingetragener Stand vom ${Number(alt.standDatum.slice(8))}.${Number(alt.standDatum.slice(5, 7))}. ist neuer`; return; }
  eb.saldoAn = true;
}

// ---------- Konsumkonto (v31) ----------
function konsumSeite() {
  const u = R.konsumUebersicht(z.daten, heute());
  if (!u) return `<div class="leerzustand">Noch kein Konsumkonto.</div><p class="hinweistext">Unter Konten ein Konto anlegen (oder dein Konto antippen) und „Konsum“ wählen.</p><button class="knopf akzent" data-a="sparkonto">${ICON.plus} Konto anlegen</button>`;
  const kk = u.konto; const s = heuteYm();
  const verfuegbar = u.ausgegeben + Math.max(0, u.stand);
  const pct = verfuegbar > 0 ? Math.min(100, u.ausgegeben / verfuegbar * 100) : 0;
  const zeile = (text, betrag, art) => `<div class="auf-zeile"><span class="l">${text}</span><span class="r ${art}">${betrag}</span></div>`;
  const kopf = `<section class="karte ring konsum-kopf">
    <div class="label">Noch auf dem ${esc(kk.name)}</div>
    <div class="grosszahl" style="font-size:var(--t-zahl-xl)">${u.stand < 0 ? `<span class="minus-zahl">− ${R.euroRund(-u.stand)}</span>` : R.euroRund(u.stand)}</div>
    <div class="mini konsum-mini gross" role="img" aria-label="${esc(`${R.euroRund(u.ausgegeben)} ausgegeben, ${R.euroRund(Math.max(0, u.stand))} übrig`)}"><span style="width:${pct.toFixed(1)}%"></span></div>
    <p class="hinweistext">${u.stand > 0 ? `≈ <b>${R.euroRund(u.proTag)} pro Tag</b> bis zum nächsten Übertrag am ${kurzDatum(u.naechster)} (${u.tage} ${u.tage === 1 ? 'Tag' : 'Tage'})` : u.stand < 0 ? 'Überzogen. Ausgleichen: ＋ → ⇄ Übertrag aufs ' + esc(kk.name) + '.' : 'Leer bis zum nächsten Übertrag am ' + kurzDatum(u.naechster) + '.'}</p>
    <div class="aufstellung">
      ${zeile(`Ausgegeben im ${esc(monatsName(s))}`, '− ' + R.euro(u.ausgegeben), 'minus-zahl')}
      ${u.rate > 0 ? zeile(`Übertrag jeden Monat am ${kk.tag || 1}.`, '+ ' + R.euroRund(u.rate), 'plus-zahl') : zeile('Kein fester Übertrag eingetragen', '–', '')}
    </div>
  </section>`;
  const katZeilen = u.proKategorie.map((p) => {
    const ueber = p.budget > 0 && p.ausgegeben > p.budget;
    const unter = p.budget > 0 ? (ueber ? `${R.euro(p.ausgegeben - p.budget)} mehr als geplant` : `noch ${R.euro(p.budget - p.ausgegeben)} von ${R.euroRund(p.budget)}`) : 'ohne eigenes Budget';
    return `<button class="posten budget" data-a="eintragen" data-kat="${esc(p.kategorie.id)}" aria-label="${esc(p.kategorie.name)}: Ausgabe eintragen"><span class="t"><span class="n">${esc(mitEmoji(p.kategorie) + p.kategorie.name)}</span><small class="${ueber ? 'warn' : ''}">${unter}</small>${p.budget > 0 ? `<span class="mini"><span style="width:${Math.min(100, p.ausgegeben / p.budget * 100).toFixed(1)}%${ueber ? ';background:var(--fehler)' : ''}"></span></span>` : ''}</span><span class="b">${rausZ(p.ausgegeben)}</span>${PFEIL}</button>`;
  }).join('');
  const ids = new Set(u.kategorien.map((k) => k.id));
  const letzte = R.verlaufMitStand(z.daten).filter((b) => ids.has(b.kategorieId)).slice(0, 8).map((b) => {
    const kat = R.kategorie(z.daten, b.kategorieId);
    return `<button class="mini-zeile" data-a="buchung" data-id="${esc(b.id)}"><span>${esc(kurzDatum(b.zeit) + ' · ' + mitEmoji(kat) + (b.ort || (kat ? kat.name : '')))}</span>${b.offen ? offenZahl(b) : `<span class="minus-zahl">− ${R.euro(b.betrag)}</span>`}</button>`;
  }).join('');
  const wahl = budgetKats().map((k) => `<button class="chip" data-a="konsum-kat" data-wert="${esc(k.id)}" aria-pressed="${R.istKonsum(z.daten, k, kk)}">${esc(mitEmoji(k) + k.name)}</button>`).join('');
  return kopf + `
    <div class="abschnitt-kopf"><span class="label">Kategorien</span><span class="klein">antippen = Ausgabe eintragen</span></div>
    <section class="karte liste">${katZeilen || '<div class="leer-zeile" style="border:0">Noch keine Kategorie. Unten auswählen.</div>'}</section>
    <section class="karte"><div class="label">Zuletzt gebucht</div><div class="mini-liste">${letzte || '<div class="mini-leer">Noch keine Konsum-Ausgaben.</div>'}</div></section>
    <section class="karte"><div class="label">Was zahlst du vom ${esc(kk.name)}?</div><div class="chips">${wahl || '<span class="klein">Noch keine Budget-Kategorie.</span>'}</div>
      <p class="hinweistext">Ausgaben aus diesen Kategorien bezahlt das ${esc(kk.name)}. Bei „Bleibt übrig“ zählt dafür nur der Dauerauftrag aufs ${esc(kk.name)}. Kategorien ohne Haken zahlst du vom Eingangskonto.</p></section>
    <button class="knopf" data-a="sparkonto" data-id="${esc(kk.id)}">Konto bearbeiten · Stand korrigieren</button>
    <div class="fab-platz"></div>${fabHtml('konsum')}`;
}
// v46: Kartenzahlungen vom Wochenende, die erst Mo/Di abgebucht werden
function wochenendKarte() {
  if (!hinweisAn('wochenende')) return '';
  const l = R.nochNichtAbgebucht(z.daten, heute()).filter((x) => x.wochenende);
  if (!l.length) return '';
  const summe = l.reduce((a, x) => a + x.betrag, 0);
  const bis = l.reduce((m, x) => (x.bis > m ? x.bis : m), l[0].bis);
  return `<button class="karte konsum-frage" data-a="bereich" data-wert="verlauf"><span class="gf-symbol" aria-hidden="true">🕒</span><span class="mitte"><b>Noch nicht abgebucht: ${R.euroRund(summe)}</b><small>${l.length === 1 ? '1 Zahlung' : l.length + ' Zahlungen'} vom Wochenende · kommt meist bis ${esc(tagMitWoche(bis))} aufs Konto, falls mit Karte bezahlt</small></span>${PFEIL}</button>`;
}
function konsumRestKarte() {
  const kr = R.konsumRest(z.daten, heute()); if (!kr) return '';
  const name = monatsName(kr.monat);
  return `<button class="karte konsum-frage" data-a="konsum-ende"><span class="gf-symbol" aria-hidden="true">🛒</span><span class="mitte"><b>${kr.rest > 0 ? `Konsum ${esc(name)}: ${R.euroRund(kr.rest)} übrig` : `Konsum ${esc(name)}: ${R.euroRund(-kr.rest)} überzogen`}</b><small>${kr.rest > 0 ? 'Bleibt es drauf, zurück aufs Eingangskonto oder aufs Sparkonto?' : 'Ausgleichen oder so lassen?'}</small></span>${PFEIL}</button>`;
}
const konsumAbschliessen = (d, m) => { d.einstellungen.konsumAbgeschlossen = (d.einstellungen.konsumAbgeschlossen || []).filter((x) => x !== m).concat([m]).slice(-24); };
const konsumWiederOffen = (d, m) => { d.einstellungen.konsumAbgeschlossen = (d.einstellungen.konsumAbgeschlossen || []).filter((x) => x !== m); };
async function konsumRestWeg(zielId) {
  const eb = oben(); const kr = R.konsumRest(z.daten, heute()); const kk = R.konsumKonto(z.daten);
  if (!kr || !kk) { z.ebenen.pop(); renderEbenen(); return; }
  const betrag = zahl(eb.entwurf.betragText);
  if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen.'; renderEbenen(); return; }
  if (betrag > kr.rest + 0.005) { eb.fehler = `Höchstens ${R.euro(kr.rest)} – mehr war nicht übrig.`; renderEbenen(); return; }
  const ziel = zielId ? z.daten.sparraten.find((x) => x.id === zielId) : null;
  z.ebenen.pop();
  const id = D.neueId('ue');
  await aendern((d) => {
    if (!Array.isArray(d.uebertraege)) d.uebertraege = [];
    d.uebertraege.push({ id, datum: heute(), betrag, vonKontoId: kk.id, kontoId: ziel ? ziel.id : null, angelegt: new Date().toISOString() });
    konsumAbschliessen(d, kr.monat);
  }, { text: `${R.euro(betrag)} vom ${kk.name} ${ziel ? 'aufs ' + ziel.name : 'zurück aufs Eingangskonto'}`, rueckgaengig: (d) => { d.uebertraege = d.uebertraege.filter((x) => x.id !== id); konsumWiederOffen(d, kr.monat); } });
}
function uebertragHtml(eb) {
  const e = eb.entwurf;
  const konten = alleKonten();
  const ziel = konten.find((k) => k.id === e.kontoId);
  const monatlich = e.oft === 'monatlich';
  const ziele = konten.map((k) => `<button class="chip" data-a="et-ziel" data-wert="${esc(k.id)}" aria-pressed="${e.kontoId === k.id}">${esc(k.name || 'Rücklagenkonto')}</button>`).join('')
    + `<button class="chip" data-a="et-konto-neu">${ICON.plus} Neues Konto</button>`;
  const art = ziel ? R.kontoArt(ziel) : null;
  const hinweis = !ziel ? '' : art === 'extern' ? `Das Geld geht aufs ${esc(ziel.name)} und wird dort ausgegeben. „Bleibt übrig“ sinkt.`
    : art === 'konsum' ? `Das Geld geht aufs ${esc(ziel.name)}: Dort ist mehr für Konsum da, „Bleibt übrig“ sinkt.`
    : art === 'ruecklage' ? 'Das Geld bleibt deins: Die Rücklage wächst, „Bleibt übrig“ sinkt.' : `Das Geld bleibt deins: Der Stand auf ${esc(ziel.name)} wächst, „Bleibt übrig“ sinkt.`;
  const ersetzt = monatlich && ziel && Number(ziel.betrag) > 0 ? `<p class="hinweistext">Ersetzt den bisherigen Übertrag von ${R.euro(ziel.betrag)} am ${ziel.tag || 1}.</p>` : '';
  return sheet(`${eintragenWahl('uebertrag')}
    <div class="betrag-gross"><span>→</span><input id="et-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}" placeholder="0" aria-label="Betrag in Euro"><span>€</span></div>
    <div class="label">Auf welches Konto?</div><div class="chips">${ziele}</div>
    ${hinweis ? `<p class="hinweistext">${hinweis}</p>` : ''}
    <div class="label">Wie oft?</div>
    <div class="wahl zwei-sp">${wahlKnopf('et-oft', 'einmalig', 'einmalig', !monatlich)}${wahlKnopf('et-oft', 'monatlich', 'jeden Monat', monatlich)}</div>
    ${monatlich ? `<div class="feld"><label for="et-tag">Am Tag</label><input id="et-tag" class="eingabe" inputmode="numeric" data-feld="tagText" value="${esc(e.tagText)}"></div>${ersetzt}`
      : `<div class="feld"><label for="et-datum">Datum</label><input id="et-datum" class="eingabe" type="date" data-feld="datum" value="${esc(e.datum)}"></div>`}
    ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
    <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="et-speichern">Übertrag eintragen</button></div>`, 'Eintragen');
}
async function uebertragSpeichern(eb, betrag) {
  const e = eb.entwurf;
  const konto = alleKonten().find((k) => k.id === e.kontoId);
  if (!konto) { eb.fehler = 'Bitte ein Konto wählen oder ein neues anlegen.'; renderEbenen(); return; }
  const name = konto.name || 'Rücklagenkonto';
  if (e.oft === 'monatlich') {
    const tag = zahl(e.tagText);
    if (isNaN(tag) || tag < 1 || tag > 31) { eb.fehler = 'Der Tag muss zwischen 1 und 31 liegen.'; renderEbenen(); return; }
    z.ebenen.pop();
    const alt = kopie(konto);
    await aendern((d) => {
      const k = d.sparraten.find((x) => x.id === konto.id);
      const art = R.kontoArt(k);
      // Stand bis heute festhalten, damit die neue Rate nicht rückwirkend zählt
      if (art === 'ruecklage') Object.assign(k, { stand: R.ruecklageStand(d, heute()), standDatum: heute(), standZeit: new Date().toISOString() });
      else if (art === 'sparen') Object.assign(k, { stand: R.sparStand(k, heute(), d), standDatum: heute(), standZeit: new Date().toISOString() });
      else if (art === 'konsum') Object.assign(k, { stand: R.konsumStand(d, heute()), standDatum: heute(), standZeit: new Date().toISOString() });
      Object.assign(k, { betrag, tag: Math.round(tag) }); delete k.offen;
    }, { text: `Jeden Monat ${R.euro(betrag)} aufs ${name}`, rueckgaengig: (d) => { const i = d.sparraten.findIndex((x) => x.id === alt.id); if (i >= 0) d.sparraten[i] = alt; } });
    return;
  }
  if (!e.datum) { eb.fehler = 'Bitte ein Datum wählen.'; renderEbenen(); return; }
  z.ebenen.pop();
  const id = D.neueId('ue');
  await aendern((d) => { if (!Array.isArray(d.uebertraege)) d.uebertraege = []; d.uebertraege.push({ id, datum: e.datum, betrag, kontoId: konto.id, angelegt: new Date().toISOString() }); },
    { text: `${R.euro(betrag)} aufs ${name} übertragen`, rueckgaengig: (d) => { d.uebertraege = d.uebertraege.filter((x) => x.id !== id); } });
}
// ---------- Gehalt bestätigen ----------
// Welcher Monat wartet auf „Gehalt da?“: erst der Vormonat, dann der laufende ab dem Ankunftstag
function offenesGehalt() {
  const g = gehalt();
  if (!g || !(R.schaetzung(g) > 0)) return null;
  const h = heuteYm(), vm = R.ymPlus(h, -1);
  if (vm >= z.daten.einstellungen.startMonat && !R.gehaltBestaetigt(g, vm)) return vm;
  if (heute() >= R.gehaltDatum(g, h) && !R.gehaltBestaetigt(g, h)) return h;
  return null;
}
function lernHinweis(g) {
  const st = R.gehaltStatistik(g, 3);
  if (DI.schaetzenAn(z.daten)) return null; // v27: mit Dienst-Schätzung rechnet die App jeden Monat einzeln
  if (st.anzahl < 3 || Math.abs(st.schnitt - R.schaetzung(g)) < 1) return null;
  return st;
}
function gehaltFrageKarte() {
  const s = offenesGehalt(); if (!s) return '';
  const g = gehalt(); const w = R.einnahmeIm(g, s);
  return `<section class="karte gehalt-frage"><div class="gf-kopf"><span class="gf-symbol">💶</span><span class="t"><b>${esc(g.name)} ${esc(monatsName(s))} da?</b><small>geschätzt ≈ ${R.euroRund(w.schaetzung)} · am ${Number(R.gehaltDatum(g, s).slice(8))}.${Number(R.gehaltDatum(g, s).slice(5, 7))}. · Netto schwankt, kurz bestätigen</small></span></div>
    <div class="zwei"><button class="knopf haupt" data-a="ge-stimmt" data-monat="${s}">✓ Stimmt</button><button class="knopf" data-a="ge-anders" data-monat="${s}">Anderer Betrag</button></div></section>`;
}

// ---------- Einzelne Buchung teilen ----------
// Gespeichert wird: betrag = dein Anteil (belastet Budget und „Frei“), gesamt = was du bezahlt hast,
// teiltMit = wer dir den Rest zurückzahlt, zurueckErhalten = ob das Geld schon da ist.
const ANTEILE = [['1/2', '½', .5], ['1/3', '⅓', 1 / 3], ['1/4', '¼', .25], ['eigen', 'Betrag', null]];
function teilRechnung(t) {
  const gesamt = zahl(t.betragText);
  if (!t.geteilt || isNaN(gesamt) || gesamt <= 0) return null;
  const a = ANTEILE.find((x) => x[0] === t.anteil) || ANTEILE[0];
  const mein = a[2] != null ? Math.round(gesamt * a[2] * 100) / 100 : zahl(t.meinText);
  if (isNaN(mein) || mein <= 0 || mein >= gesamt) return { gesamt, fehler: 'Dein Anteil muss kleiner als der Gesamtbetrag sein.' };
  return { gesamt, mein, rest: Math.round((gesamt - mein) * 100) / 100 };
}
function teilHinweis(t) {
  const r = teilRechnung(t);
  if (!r) return t.geteilt ? 'Trag oben den Gesamtbetrag ein, den du bezahlt hast.' : '';
  if (r.fehler) return r.fehler;
  return `Du zahlst ${R.euro(r.gesamt)}. Gerechnet wird nur mit deinem Anteil: ${R.euro(r.mein)}. ${(t.teiltMit || '').trim() || 'Die andere Person'} zahlt dir ${R.euro(r.rest)} zurück.`;
}
function teilenHtml(t) {
  if (t.aufteilen) return '';
  if (z.daten.einstellungen.teilenAus && !t.geteilt) return '';
  const an = !!t.geteilt;
  return `<div class="wahl zwei-sp">${wahlKnopf('tl-an', '0', 'Allein bezahlt', !an)}${wahlKnopf('tl-an', '1', 'Geteilt', an)}</div>
    ${an ? `<div class="teil-box ${Date.now() - (t.teilAuf || 0) < 500 ? 'oeffnet' : ''}"><div class="label">Dein Anteil</div>
      <div class="chips">${ANTEILE.map(([w, txt]) => `<button class="chip" data-a="tl-anteil" data-wert="${w}" aria-pressed="${(t.anteil || '1/2') === w}">${txt}</button>`).join('')}</div>
      ${t.anteil === 'eigen' ? `<div class="feld"><label for="tl-mein">Dein Anteil in €</label><input id="tl-mein" class="eingabe" inputmode="decimal" data-feld="meinText" data-teilen="1" value="${esc(t.meinText || '')}" placeholder="z. B. 15"></div>` : ''}
      <div class="feld"><label for="tl-wer">Wer zahlt dir den Rest zurück?</label><input id="tl-wer" class="eingabe" data-feld="teiltMit" data-teilen="1" value="${esc(t.teiltMit || '')}" placeholder="z. B. Anna"></div>
      <p class="hinweistext" id="tl-hinweis">${esc(teilHinweis(t))}</p></div>` : ''}`;
}
// Felder für eine bestehende Buchung vorbelegen
function teilEntwurf(b) {
  if (!b.gesamt) return { geteilt: false, anteil: '1/2', meinText: '', teiltMit: '' };
  const a = ANTEILE.find((x) => x[2] != null && Math.abs(Math.round(b.gesamt * x[2] * 100) / 100 - b.betrag) < 0.006);
  return { geteilt: true, anteil: a ? a[0] : 'eigen', meinText: a ? '' : R.euro(b.betrag, false), teiltMit: b.teiltMit || '' };
}
const offeneRueckzahlungen = () => z.daten.buchungen.filter((b) => b.gesamt && !b.zurueckErhalten);

// ---------- Auf zwei Kategorien aufteilen (v44) ----------
// Ein Bon, zwei Budgets (z. B. Brot = Lebensmittel Zuhause, Kaffee = unterwegs).
// Gespeichert werden zwei normale Buchungen mit gleicher Zeit und gleichem Ort – das Datenformat der Buchungen bleibt gleich.
// Gemerkt pro Hauptkategorie: einstellungen.aufteilen = { [kategorieId]: { ziel, betraege: [zuletzt benutzt, höchstens 3] } }
// „Geteilt“ (mit einer Person) und „Aufteilen“ schließen sich aus.
const AUFTEILEN_STANDARD = [2, 3, 5];
const zahlText = (n) => String(n).replace('.', ',');
function aufteilenGemerkt(haupt) { return ((z.daten.einstellungen.aufteilen || {})[haupt]) || null; }
function aufteilenRechnung(t, haupt, gesamtText) {
  if (!t.aufteilen || t.geteilt) return null;
  const gesamt = zahl(gesamtText);
  if (isNaN(gesamt) || gesamt <= 0) return { fehler: 'Trag oben zuerst den ganzen Betrag ein.' };
  if (!t.teilKat || !R.kategorie(z.daten, t.teilKat)) return { fehler: 'Wähl die zweite Kategorie.' };
  if (t.teilKat === haupt) return { fehler: 'Die zweite Kategorie muss eine andere sein als die erste.' };
  const teil = zahl(t.teilText);
  if (isNaN(teil) || teil <= 0 || teil >= gesamt) return { gesamt, fehler: `Der Teil muss mehr als 0 € und weniger als ${R.euro(gesamt)} sein.` };
  return { gesamt, teil, rest: Math.round((gesamt - teil) * 100) / 100 };
}
function aufteilenHinweis(t, haupt, gesamtText) {
  const r = aufteilenRechnung(t, haupt, gesamtText);
  if (!r) return '';
  if (r.fehler) return r.fehler;
  const k1 = R.kategorie(z.daten, haupt); const k2 = R.kategorie(z.daten, t.teilKat);
  return `${k1 ? k1.name : 'Erste Kategorie'}: − ${R.euro(r.rest)} · ${k2.name}: − ${R.euro(r.teil)}`;
}
function aufteilenHtml(t, haupt, gesamtText) {
  if (t.geteilt) return '';
  const an = !!t.aufteilen;
  const knopf = `<button class="knopf leise au-knopf" data-a="au-an" aria-pressed="${an}">✂ ${an ? 'Doch nicht aufteilen' : 'Auf zwei Kategorien aufteilen'}</button>`;
  if (!an) {
    // v45: schon einmal aufgeteilt → ein Tipp genügt („Tabak dabei? 8 €“)
    const g = z.daten.einstellungen.auSchnellAus ? null : aufteilenGemerkt(haupt);
    const ziel = g && g.ziel !== haupt ? R.kategorie(z.daten, g.ziel) : null;
    const b = g && g.betraege && g.betraege[0];
    return ziel && b ? `<div class="au-schnell-zeile"><button class="chip au-schnell" data-a="au-schnell">✂ ${esc(mitEmoji(ziel) + ziel.name)} dabei? ${R.euro(b)}</button></div>${knopf}` : knopf;
  }
  const kats = budgetKats().filter((k) => k.id !== haupt).map((k) => `<button class="chip" data-a="au-kat" data-wert="${esc(k.id)}" aria-pressed="${t.teilKat === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('');
  const m = aufteilenGemerkt(haupt);
  const betraege = m && m.betraege && m.betraege.length ? m.betraege : AUFTEILEN_STANDARD;
  const chips = betraege.map((b) => `<button class="chip" data-a="au-betrag" data-wert="${b}" aria-pressed="${zahl(t.teilText || '') === b}">${R.euro(b)}</button>`).join('');
  return `${knopf}<div class="teil-box au-box ${Date.now() - (t.aufteilenAuf || 0) < 500 ? 'oeffnet' : ''}">
    <div class="label">Ein Teil davon gehört zu</div><div class="chips">${kats || '<span class="klein">Es gibt nur ein Budget.</span>'}</div>
    <div class="label">Wie viel davon?</div><div class="chips">${chips}</div>
    <div class="feld"><label for="au-teil">Betrag für die zweite Kategorie in €</label><input id="au-teil" class="eingabe" inputmode="decimal" data-feld="teilText" data-aufteilen="1" value="${esc(t.teilText || '')}" placeholder="z. B. 2,90"></div>
    <p class="hinweistext" id="au-hinweis" aria-live="polite">${esc(aufteilenHinweis(t, haupt, gesamtText))}</p></div>`;
}
// Für die Fenster „eintragen“, „vorschlaege“ und „buchung“: wo stehen Entwurf, Hauptkategorie und Gesamtbetrag?
function aufteilenKontext(eb) {
  if (!eb) return null;
  if (eb.art === 'eintragen' || eb.art === 'vorschlaege') return { t: eb.entwurf, haupt: eb.entwurf.kategorieId, gesamtText: eb.entwurf.betragText };
  if (eb.art === 'buchung') { const b = z.daten.buchungen.find((x) => x.id === eb.id); return { t: eb, haupt: eb.kategorieId || (b && b.kategorieId), gesamtText: eb.betragText }; }
  return null;
}
// Zweite Buchung anlegen und Beträge merken (innerhalb von aendern)
function aufteilenMerken(d, haupt, ziel, teil) {
  const alle = Object.assign({}, d.einstellungen.aufteilen);
  const vorher = (alle[haupt] && alle[haupt].betraege) || [];
  alle[haupt] = { ziel, betraege: [teil].concat(vorher.filter((x) => x !== teil)).slice(0, 3) };
  d.einstellungen.aufteilen = alle;
}
// für Rückgängig: gemerkte Beträge wie vorher
const aufteilenVorher = () => JSON.parse(JSON.stringify(z.daten.einstellungen.aufteilen || {}));
function aufteilenText(haupt, au) {
  const k1 = R.kategorie(z.daten, haupt); const k2 = R.kategorie(z.daten, au.ziel);
  return `Aufgeteilt: ${k1 ? k1.name : 'Ausgabe'} − ${R.euro(au.rest)} · ${k2 ? k2.name : 'zweite Kategorie'} − ${R.euro(au.teil)}`;
}

// ---------- Tags (v45) ----------
// buchungen[].tags = ['unnötig', …] (optional). Liste der Tags: einstellungen.tags (Standard: „unnötig“).
// Gemerkt pro Händler: einstellungen.haendlerTags = { [haendlerSchluessel(ort)]: ['unnötig'] }.
// Beim Aufteilen gelten die Tags für den abgeteilten Teil (z. B. Kaffee zum Brot, Tabak beim Tanken).
const TAGS_STANDARD = ['unnötig'];
const tagListe = () => (Array.isArray(z.daten.einstellungen.tags) && z.daten.einstellungen.tags.length ? z.daten.einstellungen.tags : TAGS_STANDARD);
const tagsText = (b) => ((b && b.tags) || []).map((t) => '#' + t).join(' ');
function gemerkteTags(ort) { const k = ort ? haendlerSchluessel(ort) : ''; const m = (z.daten.einstellungen.haendlerTags || {})[k]; return Array.isArray(m) ? m.slice() : []; }
function tagsKontext(eb) {
  if (!eb) return null;
  if (eb.art === 'eintragen' || eb.art === 'vorschlaege') return eb.entwurf;
  if (eb.art === 'buchung') return eb;
  return null;
}
// Tags, die beim Speichern gelten: angetippt → genau die; sonst die gemerkten des Händlers
function aktiveTags(t) { return t.tagsBeruehrt ? (t.tags || []) : (t.aufteilen ? [] : (t.tags && t.tags.length ? t.tags : gemerkteTags(t.ort))); }
function tagsBeimSpeichern(t, ort) { return t.tagsBeruehrt ? (t.tags || []).slice() : (t.tags && t.tags.length ? t.tags.slice() : gemerkteTags(ort)); }
function tagsMerken(d, ort, tags) {
  if (!ort) return;
  const alle = Object.assign({}, d.einstellungen.haendlerTags); const k = haendlerSchluessel(ort);
  if (tags.length) alle[k] = tags.slice(); else delete alle[k];
  d.einstellungen.haendlerTags = alle;
}
function tagsHtml(t) {
  const aktiv = aktiveTags(t);
  const chips = tagListe().map((x) => `<button class="chip mk-chip" data-a="tag" data-wert="${esc(x)}" aria-pressed="${aktiv.includes(x)}">#${esc(x)}</button>`).join('');
  const neu = t.tagNeu ? `<div class="mk-neu"><input class="eingabe" data-feld="tagText" value="${esc(t.tagText || '')}" placeholder="z. B. Geschenk" aria-label="Neuer Tag"><button class="knopf klein" data-a="tag-neu">Anlegen</button></div>` : '';
  return `<div class="label">Tag${t.aufteilen ? ' für den abgeteilten Teil' : ''} <span class="klein">(optional)</span></div><div class="chips">${chips}<button class="chip leise" data-a="tag-plus" aria-expanded="${!!t.tagNeu}">＋ Tag</button></div>${neu}`;
}

// ---------- Geteilte Kosten ----------
// Zeile unter einer Fixkoste: Gesamtbetrag, wer den Rest zurückzahlt, von welchem Konto abgebucht wird
function geteiltText(f) {
  const anteil = f.meinAnteil == null ? 100 : Number(f.meinAnteil);
  const teile = [];
  if (anteil < 100) {
    const rest = (Number(f.betrag) || 0) - R.eigenerBetrag(f);
    teile.push(`gesamt ${R.euro(f.betrag)} · dein Anteil ${R.euro(Math.round(R.eigenerBetrag(f) * 100) / 100)} (${String(Math.round(anteil * 10) / 10).replace('.', ',')} %)`);
    if (f.teiltMit) teile.push(`↩ ${f.teiltMit} überweist dir ${R.euro(Math.round(rest * 100) / 100)}${f.erstattungTag ? ' am ' + f.erstattungTag + '.' : ''}`);
  }
  if (f.konto) teile.push(`Abbuchung: ${f.konto}`);
  return teile;
}
function fkAnteil(f) {
  // Anteil in % aus dem eingetragenen Euro-Betrag; leer = 100 %
  if (!String(f.meinText || '').trim()) return 100;
  return E.anteilAusEuro(zahl(f.betragText || String(f.betrag || '')), f.meinText, zahl);
}
function geteiltFelder(f) {
  const betrag = zahl(f.betragText || String(f.betrag || ''));
  const anteil = fkAnteil(f);
  if (!String(f.meinText || '').trim()) return '<p class="hinweistext">Teilst du das mit jemandem? Trag ein, wie viel du selbst zahlst, z. B. 525 €. Die Prozent rechnet die App aus, gerechnet wird nur mit deinem Teil.</p>';
  if (anteil === null) return `<p class="hinweistext fehlertext">Dein Teil muss mehr als 0 € und höchstens ${!isNaN(betrag) && betrag > 0 ? R.euro(betrag) : 'der Betrag'} sein.</p>`;
  if (anteil >= 100) return '<p class="hinweistext">Du zahlst alles selbst.</p>';
  const mein = zahl(f.meinText);
  return `<p class="hinweistext">= ${String(Math.round(anteil * 10) / 10).replace('.', ',')} % · gesamt ${R.euro(betrag)} · du zahlst ${R.euro(mein)} · zurück bekommst du ${R.euro(Math.round((betrag - mein) * 100) / 100)}. Gerechnet wird nur mit deinem Anteil.</p>
    <div class="zwei">
      <div class="feld"><label for="fk-teilt">Wer zahlt dir den Rest?</label><input id="fk-teilt" class="eingabe" data-feld="teiltMit" value="${esc(f.teiltMit || '')}" placeholder="z. B. Anna"></div>
      <div class="feld"><label for="fk-etag">Überweist am Tag</label><input id="fk-etag" class="eingabe" inputmode="numeric" data-feld="erstattungTag" value="${esc(f.erstattungTag || '')}" placeholder="z. B. 5"></div>
    </div>`;
}
const geteiltHtml = (f) => geteiltText(f).map((t) => `<span class="geteilt">${esc(t)}</span>`).join('');

// ---------- BETA: Zahlungen erkennen ----------
// v30: Android 13+ sperrt den Zugriff für Apps, die nicht aus einem App-Store kommen. Anleitung zum Freigeben.
function erSperreHtml(e) {
  const frei = e.freigegeben === true;
  const schritt = (n, titel, text, knopf, erledigt) => `<li class="er-schritt ${erledigt ? 'erledigt' : ''}"><span class="er-nr" aria-hidden="true">${erledigt ? '✓' : n}</span><span class="t"><b>${titel}</b><span>${text}</span>${knopf || ''}</span></li>`;
  return `<div class="er-sperre">
    <p class="hinweistext"><b>Android blockiert den Zugriff zuerst.</b> Die App kommt nicht aus dem Play Store, deshalb meldet Android „App wurde Zugriff verweigert“. So gibst du ihn frei:</p>
    <ol class="er-schritte">
      ${schritt(1, 'Einmal versuchen', 'In den Einstellungen „Finanzen“ einschalten. Kommt „App wurde Zugriff verweigert“: „Schließen“ tippen und zurückkommen. Erst danach bietet Android die Freigabe an.', '', frei)}
      ${schritt(2, 'Eingeschränkte Einstellungen zulassen', 'In den App-Infos oben rechts ⋮ tippen → „Eingeschränkte Einstellungen zulassen“ → mit PIN oder Fingerabdruck bestätigen.', frei ? '' : '<button class="knopf akzent" data-a="er-appinfo">App-Infos öffnen</button>', frei)}
      ${schritt(3, 'Zugriff einschalten', 'Nochmal in die Einstellungen, „Finanzen“ einschalten, „Zulassen“ und zurück in die App.', '<button class="knopf haupt" data-a="er-erlauben">Zugriff erlauben</button>', false)}
    </ol>
    ${frei ? '<p class="hinweistext er-ok">✓ Eingeschränkte Einstellungen sind zugelassen – jetzt nur noch Schritt 3.</p>'
      : '<p class="hinweistext">Kein ⋮ in den App-Infos? Dann zuerst Schritt 1 machen. Fehlt es danach immer noch: Android-Einstellungen → Apps → „Finanzen“ öffnen, dort ist es oben rechts.</p>'}
    <p class="hinweistext">Google rät, das nur bei Apps zu erlauben, deren Herkunft du kennst. Die Benachrichtigungen bleiben auf diesem Handy.</p>
  </div>`;
}
function erkennungKarte() {
  const e = z.erkennung;
  if (!e) { D.erkennungStatus().then((x) => { z.erkennung = x; renderEbenen(); }); return '<section class="karte"><div class="label">Zahlungen erkennen <span class="beta">BETA</span></div><p class="hinweistext">Lädt …</p></section>'; }
  const kopf = '<div class="label">Zahlungen automatisch erkennen <span class="beta">BETA</span></div>';
  const info = '<p class="hinweistext">Die App liest Benachrichtigungen von PayPal, Google Wallet oder deiner Banking-App mit und schlägt daraus Buchungen vor. Sie bucht nie selbst – du bestätigst jede Zahlung. Alles bleibt auf diesem Handy. <b>Beta:</b> Die Erkennung wird noch erprobt, nicht jede Zahlung wird gefunden.</p>';
  if (!e.verfuegbar) return `<section class="karte">${kopf}${info}<p class="hinweistext">Nur in der Android-App verfügbar.</p></section>`;
  const apps = (e.apps || []).map((a) => `<button class="chip" data-a="er-app" data-wert="${esc(a.paket)}" data-name="${esc(a.name)}" data-an="${a.an ? 1 : 0}" aria-pressed="${!!a.an}">${a.an ? '✓ ' : ''}${esc(a.name)}</button>`).join('');
  return `<section class="karte">${kopf}${info}
    <div class="wahl zwei-sp">${wahlKnopf('er-an', '1', 'Ein', !!e.an)}${wahlKnopf('er-an', '0', 'Aus', !e.an)}</div>
    ${e.an ? `<div class="er-status">${e.erlaubt ? '<span class="plus-zahl">✓</span> Zugriff auf Benachrichtigungen erlaubt' : '<span class="minus-zahl">!</span> Zugriff auf Benachrichtigungen fehlt noch'}</div>
      ${e.erlaubt ? '' : e.eingeschraenkt ? erSperreHtml(e) : '<button class="knopf haupt" data-a="er-erlauben">In den Einstellungen erlauben</button><p class="hinweistext">Dort „Finanzen“ einschalten und zurückkommen.</p>'}
      ${e.meldungen === false ? '<p class="hinweistext">Ohne Erlaubnis für Mitteilungen erscheinen erkannte Zahlungen nur hier in der App.</p>' : ''}
      <div class="label">Diese Apps mitlesen</div>
      <div class="chips">${apps || '<span class="klein">Noch keine Zahlungs-App gefunden. Sobald eine App einen Betrag meldet, erscheint sie hier.</span>'}</div>
      <p class="hinweistext">Andere Apps, die Beträge melden, erscheinen hier automatisch und sind aus, bis du sie einschaltest.</p>` : ''}
  </section>`;
}
function aehnlicheBuchung(v) {
  const t = Date.parse(v.zeit);
  return z.daten.buchungen.find((b) => Math.abs((Number(b.betrag) || 0) - v.betrag) < 0.005 && Math.abs(Date.parse(b.zeit) - t) < 36 * 3600 * 1000);
}
const haendlerSchluessel = (h) => (h || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
// Einmalige Überträge eines Kontos (im Konto-Fenster, mit Löschen)
function uebertragListe(kontoId) {
  if (!kontoId) return '';
  const l = (z.daten.uebertraege || []).filter((u) => u.kontoId === kontoId).sort((a, b) => (a.datum < b.datum ? 1 : -1)).slice(0, 12);
  if (!l.length) return '';
  return `<div class="label">Einmalige Überträge</div><div class="ue-liste">${l.map((u) => {
    const t = R.ymTeile(R.ymAus(u.datum));
    return `<div class="ue-zeile"><span>${Number(u.datum.slice(8))}. ${R.MONATE_KURZ[t.monat - 1]} ${t.jahr}</span><span class="r">${rausZ(u.betrag)}</span><button class="knopf klein rund leise" style="width:36px" data-a="ue-weg" data-wert="${esc(u.id)}" aria-label="Übertrag löschen">${ICON.x}</button></div>`;
  }).join('')}</div>`;
}
const KONTO_NAMEN = { sparen: ['Tagesgeld', 'Notgroschen', 'Urlaub', 'ETF-Sparplan', 'Bausparvertrag'], extern: ['Gemeinschaftskonto', 'Haushaltskonto'], konsum: ['Konsumkonto', 'Alltagskonto'] };

const wahlKnopf = (aktion, wert, text, an, extra = '') => `<button data-a="${aktion}" data-wert="${esc(wert)}" aria-pressed="${!!an}" ${extra}>${esc(text)}</button>`;

// ---------- DRK-Gehaltsrechner (v24) ----------
const grZahl = (t) => { const n = zahl(t); return isNaN(n) ? 0 : n; };
// Felder, die „unbekannt“ sein dürfen (v25) und die Umrechnung Text → Zahl liegen seit v27 in drk.js
const GR_OFFEN = DRK.OFFENE_FELDER;
const grOffene = (e) => Object.keys(GR_OFFEN).filter((f) => e[f + 'Offen']);
const grEingaben = (e, modus) => DRK.eingaben(e, modus);
function grErgebnisHtml(eb) {
  const rw = DRK.rechenweg(grEingaben(eb.entwurf), eb.monat);
  const r = rw.r;
  // v27: unter jeder Zeile steht, wo die Regel zu finden ist
  const fund = (name) => { const x = rw.zeilen.find((y) => y.name === name || y.name.startsWith(name)); return x && x.fund ? `<small class="gr-fund">${esc(x.fund)}</small>` : ''; };
  const zeile = (l, w, klasse = '', f = '') => `<div class="gr-zeile ${klasse}"><span>${l}${f}</span><b>${w}</b></div>`;
  const prozent = (x) => String(Math.round(x * 10000) / 100).replace('.', ',') + ' %';
  const ab = (b) => b > 0 ? rausZ(b) : R.euro(0);
  return `<div class="label">Ergebnis ${esc(monatsName(eb.monat))}</div>
    ${zeile(`Tabellenentgelt E ${esc(eb.entwurf.eg)} Stufe ${r.stufe}${grZahl(eb.entwurf.tz) && grZahl(eb.entwurf.tz) < 100 ? ` · ${esc(eb.entwurf.tz)} %` : ''}`, R.euro(r.tabellenentgelt), '', fund('Tabellenentgelt'))}
    ${r.zulagen.map(([n, b]) => zeile(esc(n), R.euro(b), '', fund(n))).join('')}
    ${r.zuschlaege.map((x) => zeile(`${esc(x.name)} · ${String(x.stunden).replace('.', ',')} Std.`, R.euro(x.betrag), '', fund(x.name))).join('')}
    ${zeile('Brutto', R.euro(r.brutto), 'summe')}
    ${r.steuerfrei > 0 ? `<p class="hinweistext gr-mini">Davon steuerfrei (§ 3b EStG): ${R.euro(r.steuerfrei)}${r.svfrei < r.steuerfrei ? ` · beitragsfrei nur ${R.euro(r.svfrei)}` : ' · auch beitragsfrei'}</p>` : ''}
    ${zeile('Lohnsteuer', ab(r.lohnsteuer), '', fund('Lohnsteuer'))}
    ${r.soli > 0 ? zeile('Solidaritätszuschlag', ab(r.soli), '', fund('Solidaritätszuschlag')) : ''}
    ${r.kirchensteuer > 0 ? zeile('Kirchensteuer', ab(r.kirchensteuer), '', fund('Kirchensteuer')) : ''}
    ${zeile(`Krankenversicherung · ${prozent(r.satz.kv)}`, ab(r.kv), '', fund('Krankenversicherung'))}
    ${zeile(`Pflegeversicherung · ${prozent(r.satz.pv)}${r.pvz ? ' (kinderlos)' : ''}`, ab(r.pv), '', fund('Pflegeversicherung'))}
    ${zeile('Rentenversicherung · 9,3 %', ab(r.rv), '', fund('Rentenversicherung'))}
    ${zeile('Arbeitslosenversicherung · 1,3 %', ab(r.av), '', fund('Arbeitslosenversicherung'))}
    ${r.zvHinzu > 0 ? `<p class="hinweistext gr-mini">Versicherungen gerechnet aus ${R.euro(r.svBrutto)}: ${R.euro(r.zvHinzu)} der Umlage zur Zusatzversorgung zählen mit (§ 1 Abs. 1 Satz 3 und 4 SvEV).</p>` : ''}
    ${r.zvkAn > 0 ? zeile('Zusatzversorgung: dein Eigenanteil', ab(r.zvkAn), '', fund('Zusatzversorgung: dein Eigenanteil')) : ''}
    ${r.abzug > 0 ? zeile('Weitere Abzüge', ab(r.abzug)) : ''}
    ${zeile('Netto', reinZ(r.netto, false, '≈ '), 'summe netto')}
    ${(() => {
      const offene = grOffene(eb.entwurf);
      if (!offene.length) return '';
      const a = DRK.gehaltRechnen(grEingaben(eb.entwurf, 'min'), eb.monat).netto, b = DRK.gehaltRechnen(grEingaben(eb.entwurf, 'max'), eb.monat).netto;
      const an = String(eb.entwurf.offenZaehlt) !== '0';
      return `<div class="gr-offen"><div class="gr-zeile"><span>Mit Offenem</span><b>≈ ${Math.round(a).toLocaleString('de-DE')} bis ${R.euroRund(b)}</b></div>
        <div class="wahl zwei-sp"><button data-a="gr-wahl" data-feld="offenZaehlt" data-wert="1" aria-pressed="${an}">Mitrechnen</button><button data-a="gr-wahl" data-feld="offenZaehlt" data-wert="0" aria-pressed="${!an}">Nicht mitrechnen</button></div>
        <p class="hinweistext gr-mini">Unbekannt: ${esc(offene.map((f) => GR_OFFEN[f][0]).join(', '))}. ${an ? 'Das Netto oben rechnet vorsichtig: wenig Zuschläge, hohe Abzüge.' : 'Das Netto oben lässt diese Werte weg.'}</p></div>`;
    })()}
    <button class="knopf klein akzent gr-quellen-knopf" data-a="quellen">Woher kommen die Zahlen? Rechenweg ansehen</button>
    <div class="gr-jsz"><span class="t"><b>November: Jahressonderzahlung</b><small>90 % vom Monatsentgelt (§ 23 Abs. 2 DRK-RTV) · ≈ ${R.euroRund(r.jsz)} brutto, netto ≈ <span class="plus-zahl">${R.euroRund(r.jszNetto)}</span></small></span>
      <button class="knopf klein akzent" data-a="gr-jsz" data-wert="${r.jszNetto}">Als Einnahme eintragen</button></div>`;
}
function grAktualisieren() {
  const eb = oben();
  const box = document.getElementById('gr-ergebnis');
  if (!eb || eb.art !== 'gehaltsrechner' || !box) return;
  box.innerHTML = grErgebnisHtml(eb);
  const r = DRK.gehaltRechnen(grEingaben(eb.entwurf), eb.monat);
  const k = document.getElementById('gr-uebernehmen');
  if (k) { k.textContent = `≈ ${R.euroRund(r.netto)} als Gehalt übernehmen`; k.dataset.wert = r.netto; }
  const h = document.getElementById('gr-saetze');
  if (h) h.innerHTML = grSaetze(eb, r);
}
function grSaetze(eb, r) {
  const basis = r.basisStunde;
  return `Nacht 5,50 € · Sonntag ${R.euro(Math.round(basis * 25) / 100)} · Feiertag ${R.euro(Math.round(basis * 35) / 100)} je Stunde. Grundlage: ${R.euro(basis)} je Stunde (niedrigste Stufe deiner Gruppe, § 14 Abs. 2). Ausgezahlt werden Zuschläge meist mit der nächsten Abrechnung (Nachberechnung), laut Tarif spätestens im zweiten Folgemonat (§ 29 Abs. 1 Satz 3).`;
}

// ---------- v27: Hinweise und Warnungen (einzeln abschaltbar) ----------
const HINWEISE = [
  ['sicherung', 'An die Sicherung erinnern', 'nach 30 Tagen ohne Export'],
  ['eng', 'Engster Monat und Zusatzkosten', 'ohne Rücklagenkonto: Monate, in denen jährliche Kosten abgebucht werden'],
  ['ruecklage', 'Rücklagenkonto', 'wenn die Rücklage nicht reicht, und der Tipp zum Einrichten'],
  ['geplant', 'Geplante Ausgaben', 'wenn das Geld für etwas Geplantes nicht reicht'],
  ['sparziel', 'Sparziel', 'wenn die Rate für ein Sparziel nicht reicht'],
  ['gehalt', 'Gehalt da?', 'Frage nach dem Gehalt am Ankunftstag'],
  ['kontostand', 'Girokonto in „Was du gerade hast“', 'Zeile mit dem verfügbaren Geld bzw. „Stand eintragen“'],
  ['wochenende', 'Noch nicht abgebucht', 'Kartenzahlungen vom Wochenende, die erst Montag oder Dienstag abgebucht werden'],
  ['puffer', 'Puffer fast leer', 'wenn im Puffer-Budget weniger als 10 € übrig sind'],
  ['kuendigung', 'Kündigen bis', 'Versicherungen mit Kündigungsfrist: 6 Wochen vorher hervorheben']
];
const hinweisAn = (id) => !((z.daten && z.daten.einstellungen.hinweiseAus) || []).includes(id);
const std = (x) => String(Math.round((Number(x) || 0) * 100) / 100).replace('.', ',');
const monatJahr = (s, kurz) => (kurz ? R.MONATE_KURZ : R.MONATE_LANG)[R.ymTeile(s).monat - 1] + ' ' + R.ymTeile(s).jahr;

function sicherungKarte() {
  if (!hinweisAn('sicherung')) return '';
  const sp = z.daten.einstellungen.sicherungSpaeter;
  if (sp && sp > heute()) return '';
  const f = R.sicherungFaellig(z.daten, new Date());
  if (!f) return '';
  return `<section class="karte hinweis-karte sicherung-karte"><div class="hinweis-kopf"><b>${f.nie ? 'Noch keine Sicherung gemacht' : `Letzte Sicherung vor ${f.tage} Tagen`}</b><button class="knopf klein leise rund" style="width:36px" data-a="sicherung-spaeter" aria-label="In 7 Tagen wieder erinnern">${ICON.x}</button></div>
    <p class="hinweistext">Deine Daten liegen nur auf diesem Handy. Geht es verloren oder kaputt, sind sie ohne Sicherung weg. Die Datei landet im Ordner „Downloads“.</p>
    <button class="knopf akzent" data-a="export">Jetzt sichern</button></section>`;
}

// ---------- v27: Verlauf durchsuchen ----------
const vfAktiv = () => !!(z.vf && (z.vf.text.trim() || z.vf.kategorieId || z.vf.monat || z.vf.ort));
function vfKopf() {
  if (!z.vf) z.vf = { text: '', kategorieId: '', monat: '', ort: '', auf: false };
  const f = z.vf;
  if (!z.daten.buchungen.length) return '';
  const anzahl = [f.kategorieId, f.monat, f.ort].filter(Boolean).length;
  let filter = '';
  if (f.auf) {
    const kats = budgetKats().filter((k) => z.daten.buchungen.some((b) => b.kategorieId === k.id));
    const monate = [...new Set(z.daten.buchungen.map((b) => R.periode(b.zeit)))].sort().reverse();
    const orte = new Map();
    for (const b of z.daten.buchungen) if (b.ort && (!f.kategorieId || b.kategorieId === f.kategorieId)) orte.set(b.ort, (orte.get(b.ort) || 0) + 1);
    const top = [...orte.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x[0]);
    if (f.ort && !top.includes(f.ort)) top.unshift(f.ort);
    const chip = (feld, wert, text, an) => `<button class="chip" data-a="vf-wahl" data-feld="${feld}" data-wert="${esc(wert)}" aria-pressed="${!!an}">${esc(text)}</button>`;
    filter = `<div class="vf-filter">
      <div class="label">Kategorie</div><div class="chips">${kats.map((k) => chip('kategorieId', k.id, mitEmoji(k) + k.name, f.kategorieId === k.id)).join('')}</div>
      <div class="label">Monat</div><div class="chips">${monate.slice(0, 12).map((m) => chip('monat', m, monatJahr(m, true), f.monat === m)).join('')}</div>
      ${top.length ? `<div class="label">Ort / Wofür</div><div class="chips">${top.map((o) => chip('ort', o, o, f.ort === o)).join('')}</div>` : ''}</div>`;
  }
  return `<div class="vf-kopf"><input id="vf-text" class="eingabe" type="search" enterkeyhint="search" autocomplete="off" placeholder="Suchen: Ort, Notiz, #tag, Betrag – mehrere mit Komma" aria-label="Verlauf durchsuchen" value="${esc(f.text)}"><button class="knopf ${anzahl ? 'akzent' : ''}" data-a="vf-auf" aria-expanded="${!!f.auf}">Filter${anzahl ? ' · ' + anzahl : ''}</button></div>${filter}`;
}

// ---------- v27: Fixkosten „gilt ab“ ----------
function giltAbMonat(f) {
  const h = heuteYm();
  if (f.giltAb === 'immer') return null;
  if (f.giltAb === 'naechster') return R.ymPlus(h, 1);
  if (f.giltAb === 'spaeter') return f.giltAbMonat && f.giltAbMonat > R.ymPlus(h, 1) ? f.giltAbMonat : R.ymPlus(h, 2);
  return h;
}
// v33: Betrag im Lauf der Zeit (früher, jetzt, geplant)
function betragVerlaufHtml(eb) {
  const gespeichert = eb.id && z.daten.fixkosten.find((x) => x.id === eb.id);
  const fk = gespeichert && Object.assign({}, gespeichert, Array.isArray(eb.entwurf.frueher) ? { frueher: eb.entwurf.frueher } : {});
  if (!fk || !(fk.frueher || []).length) return '';
  const h = heuteYm();
  const mj = (m) => monatJahr(m, true);
  const zeilen = R.betragVerlauf(fk, h).map((t) => {
    const wann = !t.von ? `bis ${mj(t.bis)}` : !t.bis ? `ab ${mj(t.von)}` : t.von === t.bis ? mj(t.von) : `${mj(t.von)} – ${mj(t.bis)}`;
    return `<div class="bv-zeile ${t.jetzt ? 'jetzt' : ''} ${t.geplant ? 'geplant' : ''}"><span>${esc(wann)}${t.jetzt ? ' <small>jetzt</small>' : t.geplant ? ' <small>geplant</small>' : ''}</span><b>${rausZ(t.betrag)}</b></div>`;
  }).join('');
  const plan = R.geplanteAenderung(fk, h);
  return `<div class="bv"><div class="label">Betrag im Lauf der Zeit</div>${zeilen}
    <div class="bv-knoepfe">${plan ? '<button class="knopf klein leise" data-a="fk-plan-weg">Geplante Änderung löschen</button>' : ''}<button class="knopf klein leise" data-a="fk-frueher-weg">Verlauf vergessen</button></div></div>`;
}
function giltAbHtml(eb) {
  const f = eb.entwurf;
  if (!eb.id || f.unbekannt || eb.warOffen) return '';
  const betrag = zahl(f.betragText); const anteil = fkAnteil(f);
  if (isNaN(betrag) || betrag <= 0 || anteil == null) return '';
  if (Math.abs(betrag - eb.altBetrag) <= 0.004 && Math.abs(anteil - eb.altAnteil) <= 0.004) return '';
  const h = heuteYm(), n = R.ymPlus(h, 1), w = f.giltAb || 'jetzt';
  const ab = giltAbMonat(f);
  // v33: alter Betrag = der, der im Monat vor „ab“ gilt (bei geplanter Änderung nicht der künftige)
  const fk = z.daten.fixkosten.find((x) => x.id === eb.id);
  const alt = R.euro(Math.round((fk && ab ? R.eigenerBetrag(fk, R.ymPlus(ab, -1)) : eb.altBetrag * eb.altAnteil / 100) * 100) / 100);
  const satz = w === 'immer' ? 'Auch vergangene Monate rechnen dann mit dem neuen Betrag.'
    : `Bis ${monatJahr(R.ymPlus(ab, -1), true)} bleibt es bei ${alt}.${w === 'spaeter' ? ' Bis dahin ändert sich nichts, die Erhöhung ist geplant.' : ' Vergangene Monate ändern sich nicht.'}`;
  const monate = Array.from({ length: 23 }, (_, i) => R.ymPlus(h, i + 2));
  return `<div class="giltab"><div class="label">Neuer Betrag gilt ab</div>
    <div class="wahl vier-gilt">${wahlKnopf('fk-giltab', 'jetzt', R.MONATE_KURZ[R.ymTeile(h).monat - 1] + ' (jetzt)', w === 'jetzt')}${wahlKnopf('fk-giltab', 'naechster', R.MONATE_KURZ[R.ymTeile(n).monat - 1], w === 'naechster')}${wahlKnopf('fk-giltab', 'spaeter', 'Später', w === 'spaeter')}${wahlKnopf('fk-giltab', 'immer', 'schon immer', w === 'immer')}</div>
    ${w === 'spaeter' ? `<div class="feld"><label for="fk-ab">Ab Monat</label><select id="fk-ab" class="eingabe" data-feld="giltAbMonat" data-neu-zeichnen="1">${monate.map((m) => `<option value="${m}" ${ab === m ? 'selected' : ''}>${esc(monatJahr(m))}</option>`).join('')}</select></div>` : ''}
    <p class="hinweistext">${esc(satz)}</p></div>`;
}

// ---------- v27: Sparziel ----------
function sparzielEntwurf(e) {
  const ziel = zahl(e.zielText);
  if (isNaN(ziel) || ziel <= 0) return null;
  const betrag = e.unbekannt ? 0 : zahl(e.betragText);
  return R.sparziel({ ziel, zielBis: e.zielBis || null, betrag: isNaN(betrag) ? 0 : betrag, tag: zahl(e.tagText) || 1, stand: zahl(e.standText) || 0, standDatum: heute() }, heute(), null);
}
function sparzielSatz(zi) {
  if (!zi) return 'Mit Ziel und Datum rechnet die App aus, wie viel du im Monat zurücklegen musst.';
  if (zi.erreicht) return `Ziel erreicht: ${R.euroRund(zi.stand)} von ${R.euroRund(zi.ziel)}.`;
  let t = `Es fehlen noch ${R.euroRund(zi.fehlt)}.`;
  if (zi.zielBis) {
    if (zi.vorbei) t += ` Der Zielmonat ${monatJahr(zi.zielBis)} ist vorbei.`;
    else if (zi.reicht) t += ` Mit ${R.euro(zi.rate)} im Monat schaffst du es bis ${monatJahr(zi.zielBis)}${zi.fertigIm && zi.fertigIm < zi.zielBis ? ` – schon im ${monatJahr(zi.fertigIm)}` : ''}.`;
    else t += ` Bis ${monatJahr(zi.zielBis)} sind ${R.euro(zi.noetig)} im Monat nötig${zi.rate > 0 ? ` – ${R.euro(Math.round((zi.noetig - zi.rate) * 100) / 100)} mehr als jetzt. Mit der jetzigen Rate bist du erst im ${monatJahr(zi.fertigIm)} am Ziel` : ''}.`;
  } else if (zi.fertigIm) t += ` Mit ${R.euro(zi.rate)} im Monat bist du im ${monatJahr(zi.fertigIm)} am Ziel.`;
  else t += ' Ohne festen Übertrag gibt es kein Datum.';
  return t;
}

// ---------- v27: Auswertung ----------
// v45: Summen je Tag im gewählten Monat, mit den häufigsten Orten
function tagsAuswertungHtml(monat) {
  const liste = R.tagSummen(z.daten, monat);
  if (!liste.length) return '';
  return `<section class="karte"><div class="label">Tags im ${esc(monatsName(monat))}</div>${liste.map((x) => `<div class="aw-ort"><div class="aw-ort-kopf"><span class="n">#${esc(x.tag)}</span><b>${rausZ(x.summe, true)}</b></div><small>${x.anzahl === 1 ? '1 Buchung' : x.anzahl + ' Buchungen'}${x.orte.length ? ' · ' + x.orte.slice(0, 3).map((o) => `${esc(o.ort)} ${R.euroRund(o.summe)}`).join(' · ') : ''}</small></div>`).join('')}
    <p class="hinweistext">Im Verlauf findest du sie mit der Suche „#${esc(liste[0].tag)}“.</p></section>`;
}
function auswertungHtml(eb) {
  const a = R.auswertung(z.daten, heute(), eb.n);
  const tag = Number(heute().slice(8));
  const hatMonate = a.monate.length > 0;
  // Balken: eine Reihe (Ausgaben aus den Budgets), Höhe = Summe; der laufende Monat ist schraffiert und heißt „bisher“
  const max = Math.max(1, ...a.verlauf.map((m) => m.summe));
  const gewaehlt = eb.monat && a.verlauf.some((m) => m.monat === eb.monat) ? eb.monat : a.verlauf[a.verlauf.length - 1].monat;
  const eng = a.verlauf.length > 7;
  const balken = a.verlauf.map((m) => `<button class="aw-balken ${m.laeuft ? 'laeuft' : ''}" data-a="aw-monat" data-wert="${m.monat}" aria-pressed="${gewaehlt === m.monat}" aria-label="${esc(monatJahr(m.monat))}: ${R.euroRund(m.summe)}${m.laeuft ? ' bisher' : ''}">
      <span class="aw-wert">${eng && gewaehlt !== m.monat ? '' : Math.round(m.summe).toLocaleString('de-DE')}</span>
      <span class="aw-saeule"><i style="height:${Math.max(m.summe > 0 ? 2 : 0, m.summe / max * 100).toFixed(1)}%"></i></span>
      <span class="aw-monat">${esc(m.name)}</span></button>`).join('');
  const gm = a.verlauf.find((m) => m.monat === gewaehlt);
  const teileGm = budgetKats().map((k) => ({ k, x: R.ausgegebenIm(z.daten, gewaehlt, k.id) })).filter((x) => x.x > 0).sort((p, q) => q.x - p.x);
  const detail = `<div class="aw-detail" aria-live="polite"><b>${esc(monatJahr(gewaehlt))}${gm.laeuft ? ' (bisher)' : ''}: ${rausZ(gm.summe)}</b>${teileGm.length ? `<span>${teileGm.map((x) => `${esc(mitEmoji(x.k) + x.k.name)} ${R.euroRund(x.x)}`).join(' · ')}</span>` : '<span>keine Buchungen</span>'}</div>`;
  // Vergleich mit dem Vormonat bis zum selben Tag
  let vergleich = '';
  if (a.summeVorBisTag != null) {
    const diff = a.summeJetzt - a.summeVorBisTag;
    const vmName = monatsName(a.vormonat);
    vergleich = `<section class="karte"><div class="label">${esc(monatsName(heuteYm()))} bis zum ${tag}.</div>
      <div class="gr-zeile"><span>Bisher ausgegeben</span><b>${rausZ(a.summeJetzt)}</b></div>
      <div class="gr-zeile"><span>${esc(vmName)} bis zum ${tag}.</span><b>${rausZ(a.summeVorBisTag)}</b></div>
      <p class="hinweistext">${Math.abs(diff) < 1 ? `Gleich viel wie im ${esc(vmName)}.` : diff > 0 ? `▲ ${R.euroRund(diff)} mehr als im ${esc(vmName)} zur selben Zeit.` : `▼ ${R.euroRund(-diff)} weniger als im ${esc(vmName)} zur selben Zeit.`}</p></section>`;
  }
  // Budgets: Schnitt gegen Budget
  const URTEIL = { knapp: ['▲', 'zu knapp', 'warn'], luft: ['▽', 'Luft', 'gut'], passt: ['✓', 'passt', 'gut'], ohne: ['–', 'ohne Budget', ''], neu: ['…', 'noch zu neu', ''] };
  const zeilen = a.kats.filter((k) => k.schnitt != null ? (k.schnitt > 0 || k.budget > 0) : (k.jetzt > 0 || k.budget > 0)).map((k) => {
    const [zeichen, wort, art] = URTEIL[k.urteil];
    const skala = Math.max(k.budget, k.schnitt || 0, k.max || 0, 1) * 1.08;
    const vorschlag = Math.ceil((k.schnitt || 0) / 10) * 10;
    const satz = k.urteil === 'knapp' ? `Im Schnitt ${R.euroRund(k.schnitt - k.budget)} drüber. Passender wären ≈ ${R.euroRund(vorschlag)}.`
      : k.urteil === 'luft' ? (k.schnitt < 0.5 ? 'In diesem Zeitraum nichts ausgegeben.' : `Im Schnitt bleiben ${R.euroRund(k.budget - k.schnitt)} übrig. ≈ ${R.euroRund(vorschlag)} würden reichen.`)
      : k.urteil === 'passt' ? 'Budget und Ausgaben liegen nah beieinander.'
      : k.urteil === 'neu' ? `Im ${esc(monatsName(heuteYm()))} bisher ${R.euroRund(k.jetzt)}. Ein Urteil gibt es nach dem ersten ganzen Monat.` : 'Kein Budget festgelegt.';
    return `<div class="aw-kat"><div class="aw-kat-kopf"><span class="n">${esc(mitEmoji(k.kategorie) + k.kategorie.name)}</span><span class="aw-urteil ${art}"><i aria-hidden="true">${zeichen}</i> ${wort}</span></div>
      ${k.schnitt != null ? `<div class="aw-spur" role="img" aria-label="Schnitt ${R.euroRund(k.schnitt)}${k.budget ? ', Budget ' + R.euroRund(k.budget) : ''}"><i class="aw-schnitt" style="width:${(k.schnitt / skala * 100).toFixed(1)}%"></i>${k.budget > 0 ? `<i class="aw-budget" style="left:${(k.budget / skala * 100).toFixed(1)}%"></i>` : ''}</div>
      <div class="aw-zahlen"><span>Ø <b>${R.euroRund(k.schnitt)}</b> im Monat${k.werte.length > 1 ? ` · ${R.euroRund(k.min)} bis ${R.euroRund(k.max)}` : ''}</span><span>${k.budget > 0 ? 'Budget ' + R.euroRund(k.budget) : ''}</span></div>` : ''}
      <p class="hinweistext">${satz}</p>
      ${k.urteil === 'knapp' || k.urteil === 'luft' ? `<button class="knopf klein" data-a="budget" data-id="${esc(k.kategorie.id)}">Budget ändern</button>` : ''}</div>`;
  }).join('');
  const orte = a.orte.slice(0, 8);
  const maxOrt = Math.max(1, ...orte.map((o) => o.summe));
  const orteHtml = orte.length ? `<section class="karte"><div class="label">Wo gibst du am meisten aus?</div>${orte.map((o) => `<div class="aw-ort"><div class="aw-ort-kopf"><span class="n">${esc(o.ort)}</span><b>${rausZ(o.summe, true)}</b></div><div class="aw-spur klein"><i class="aw-schnitt" style="width:${(o.summe / maxOrt * 100).toFixed(1)}%"></i></div><small>${o.anzahl === 1 ? '1 Buchung' : o.anzahl + ' Buchungen'} · Ø ${R.euro(Math.round(o.summe / o.anzahl * 100) / 100)}</small></div>`).join('')}
      <p class="hinweistext">Gezählt sind Buchungen mit Ort oder „Wofür“ ${hatMonate ? `seit ${esc(monatJahr(a.monate[0], true))}` : `im ${esc(monatsName(heuteYm()))}`}.</p></section>` : '';
  const zeitraum = hatMonate ? (a.monate.length === 1 ? `${monatJahr(a.monate[0], true)}` : `${monatJahr(a.monate[0], true)} bis ${monatJahr(a.monate[a.monate.length - 1], true)}`) : '';
  return seite('Auswertung', `
    <div class="ansicht-wahl drei" role="group" aria-label="Zeitraum">${[[3, '3 Monate'], [6, '6 Monate'], [12, '12 Monate']].map(([n, t]) => `<button data-a="aw-zeit" data-wert="${n}" aria-pressed="${eb.n === n}">${t}</button>`).join('')}</div>
    <p class="hinweistext">${hatMonate ? `Schnitt aus ${a.monate.length === 1 ? 'einem ganzen Monat' : a.monate.length + ' ganzen Monaten'} (${esc(zeitraum)})${a.monate.length < eb.n ? ` – mehr gibt es seit deinem Start mit der App noch nicht` : ''}. Gezählt sind die Ausgaben aus den Budgets, keine Fixkosten.` : 'Für einen Schnitt braucht die App mindestens einen ganzen Monat. Bis dahin siehst du den laufenden Monat.'}</p>
    <section class="karte"><div class="label">Ausgaben aus den Budgets pro Monat · in €</div>
      <div class="aw-diagramm" style="--n:${a.verlauf.length}">${balken}</div>${detail}
      <p class="hinweistext">Balken antippen zeigt den Monat. Schraffiert = läuft noch.</p></section>
    ${vergleich}
    ${zeilen ? `<section class="karte"><div class="label">Passt das Budget?</div>${zeilen}<p class="hinweistext">Balken = dein Schnitt, Strich = dein Budget. „Zu knapp“ heißt: im Schnitt mehr als 5 % drüber. „Luft“: mehr als ein Viertel bleibt übrig.</p></section>` : ''}
    ${tagsAuswertungHtml(gewaehlt)}
    ${orteHtml}
    ${!z.daten.buchungen.length ? '<section class="karte"><div class="leerzustand">Noch keine Buchungen. Trag Ausgaben über ＋ oder das Widget ein, dann füllt sich die Auswertung.</div></section>' : ''}`);
}

// ---------- v27: Dienste und Gehalt schätzen ----------
const schichtarten = () => z.daten.einstellungen.schichtarten || [];
// Schalter „Dienstpauschale“ im Schichtart-Fenster: solange nichts gewählt ist, entscheidet das Kürzel (R1T ja, FB nein)
const saPauschale = (eb) => (typeof eb.entwurf.pauschale === 'boolean' ? eb.entwurf.pauschale : DI.mitPauschale(String(eb.entwurf.k || '').trim(), []));
function diensteHtml(eb) {
  const s = eb.monat;
  const e = z.daten.einstellungen;
  const an = !!e.gehaltSchaetzen;
  const hatRechner = !!e.gehaltsrechner;
  const land = DI.land(z.daten), vz = DI.verzug(z.daten);
  const ft = Object.assign({}, DI.feiertage(R.ymTeile(s).jahr, land));
  const dienste = new Map((z.daten.dienste || []).filter((x) => x.d.slice(0, 7) === s).map((x) => [x.d, x]));
  // Kalender Mo–So
  const erster = new Date(s + '-01T12:00:00');
  const leer = (erster.getDay() + 6) % 7;
  let zellen = '<i></i>'.repeat(leer);
  for (let t = 1; t <= R.tageImMonat(s); t++) {
    const d = s + '-' + R.zweistellig(t);
    const x = dienste.get(d);
    const wt = new Date(d + 'T12:00:00').getDay();
    const nacht = x && !x.frei && x.von && x.bis && x.bis <= x.von;
    zellen += `<button class="ds-tag ${x ? (x.frei ? 'frei' : nacht ? 'nacht' : 'dienst') : ''} ${ft[d] ? 'feiertag' : wt === 0 ? 'sonntag' : ''} ${d === heute() ? 'heute' : ''}" data-a="ds-tag" data-wert="${d}" aria-label="${t}. ${esc(monatsName(s))}${ft[d] ? ', ' + esc(ft[d]) : ''}: ${x ? esc(x.k) + (x.von ? ` ${x.von}–${x.bis}` : x.frei ? ' ganztägig' : ' ohne Uhrzeit') : 'kein Dienst'}"><span class="t">${t}</span><span class="k">${x ? esc(x.k) : ''}</span></button>`;
  }
  const arten = schichtarten();
  const pinsel = eb.pinsel || '';
  const pinselHtml = `<div class="chips ds-pinsel">${arten.map((a) => `<button class="chip" data-a="ds-pinsel" data-wert="${esc(a.k)}" aria-pressed="${pinsel === a.k}">${esc(a.k)} <small>${a.frei ? 'ganztägig' : esc(a.von + '–' + a.bis)}</small></button>`).join('')}<button class="chip" data-a="ds-pinsel" data-wert="-" aria-pressed="${pinsel === '-'}">✕ Leeren</button><button class="chip" data-a="schichtart" data-wert="">${ICON.plus} Schichtart</button></div>`;
  const st = DI.stundenAusDiensten(z.daten.dienste, s, land, arten);
  const ms = (z.daten.monatsstunden || {})[s];
  const gilt = DI.stundenFuer(z.daten, s);
  const zahlMonat = R.ymPlus(s, vz);
  const rech = hatRechner ? DRK.gehaltRechnen(Object.assign(DRK.eingaben(e.gehaltsrechner), gilt.quelle === 'schnitt' ? {} : { nacht: gilt.nacht, nacht04: gilt.nacht04, sonntag: gilt.sonntag, feiertag: gilt.feiertag, vorfest: gilt.vorfest, pauschalDienste: gilt.pauschalDienste }), zahlMonat) : null;
  const stundenZeile = (l, w, klasse = '') => `<div class="gr-zeile ${klasse}"><span>${l}</span><b>${w}</b></div>`;
  const q = gilt.quelle === 'abrechnung' ? gilt : st;
  const pBetrag = (q.pauschalDienste || 0) * DRK.DIENSTPAUSCHALE;
  const stunden = `<section class="karte" id="ds-stunden"><div class="label">Stunden mit Zuschlag im ${esc(monatsName(s))}</div>
      ${st.anzahl || gilt.quelle === 'abrechnung' ? `
      ${gilt.quelle === 'abrechnung' ? `<p class="hinweistext">✓ Aus der Monatsübersicht deines Arbeitgebers (abgerechnet${ms.stand ? ', Stand ' + esc(new Date(ms.stand + 'T12:00:00').toLocaleDateString('de-DE')) : ''}).</p>` : stundenZeile(`${st.anzahl === 1 ? '1 Dienst' : st.anzahl + ' Dienste'}`, `${std(st.stunden)} Std.`)}
      ${stundenZeile('Nacht (20–6 Uhr)<small class="gr-fund">§ 13 Abs. 6, § 14 Abs. 2 Satz 3 DRK-RTV</small>', `${std(q.nacht)} Std.`)}
      ${stundenZeile('Sonntag<small class="gr-fund">§ 14 Abs. 2 Satz 2 b</small>', `${std(q.sonntag)} Std.`)}
      ${stundenZeile('Feiertag<small class="gr-fund">§ 14 Abs. 2 Satz 2 c</small>', `${std(q.feiertag)} Std.`)}
      ${q.vorfest > 0 ? stundenZeile('24./31.12. ab 14 Uhr<small class="gr-fund">§ 14 Abs. 2 Satz 2 d</small>', `${std(q.vorfest)} Std.`) : ''}
      ${stundenZeile(`Dienstpauschale · ${std(q.pauschalDienste || 0)} ${q.pauschalDienste === 1 ? 'Schicht' : 'Schichten'} × ${R.euro(DRK.DIENSTPAUSCHALE)}<small class="gr-fund">§ 23 b DRK-RTV · Schichten ab 6 Std. mit verlängerter Arbeitszeit</small>`, R.euro(pBetrag))}
      ${rech ? stundenZeile(`Zuschläge und Pauschale brutto · kommen mit dem Gehalt Ende ${esc(monatJahr(zahlMonat))}`, reinZ(rech.zuschlaegeSumme + pBetrag, false, '≈ '), 'summe') : ''}
      ${st.ohneZeit ? `<p class="hinweistext warn-text">${st.ohneZeit === 1 ? '1 Dienst hat' : st.ohneZeit + ' Dienste haben'} keine Uhrzeit und ${st.ohneZeit === 1 ? 'zählt' : 'zählen'} nicht mit. Leg die Schichtart mit Uhrzeit an, dann den Tag neu antippen.</p>` : ''}
      ${ms && !ms.fertig ? `<p class="hinweistext">Zwischenstand laut Monatsübersicht${ms.stand ? ' vom ' + esc(new Date(ms.stand + 'T12:00:00').toLocaleDateString('de-DE')) : ''}: Nacht ${std(ms.nacht)} · Sonntag ${std(ms.sonntag)} · Feiertag ${std(ms.feiertag)} Std. Gerechnet wird mit den Diensten, bis der Monat abgerechnet ist.</p>` : ''}` : '<div class="leerzustand" style="padding:8px 0">Noch keine Dienste in diesem Monat.</div>'}
      <button class="knopf klein" data-a="monatsstunden" data-monat="${s}">${ms ? 'Stunden laut Arbeitgeber ändern' : 'Stunden laut Arbeitgeber eintragen'}</button>
    </section>`;
  // Was kommt wann
  let ausblick = '';
  if (an && hatRechner) {
    const g = gehalt();
    const zeilen = [0, 1, 2, 3].map((i) => {
      const m = R.ymPlus(heuteYm(), i); const x = DI.gehaltSchaetzung(z.daten, m); const ist = g && R.gehaltBestaetigt(g, m);
      const w = x.stunden.quelle === 'abrechnung' ? `Monatsübersicht ${R.MONATE_KURZ[R.ymTeile(x.stunden.monat).monat - 1]}` : x.stunden.quelle === 'dienste' ? `Dienste ${R.MONATE_KURZ[R.ymTeile(x.stunden.monat).monat - 1]}` : `Durchschnitt (keine Dienste im ${R.MONATE_KURZ[R.ymTeile(x.stunden.monat).monat - 1]})`;
      return `<div class="gr-zeile"><span>Ende ${esc(monatJahr(m, true))}<small class="gr-fund">Zuschläge ≈ ${R.euroRund(x.zuschlaege)}${x.stunden.pauschalDienste ? ` + Pauschale ${R.euroRund(x.stunden.pauschalDienste * DRK.DIENSTPAUSCHALE)}` : ''} · ${esc(w)}${ist ? ' · Gehalt schon bestätigt' : ''}</small></span><b>${reinZ(x.netto, true, '≈ ')}</b></div>`;
    }).join('');
    ausblick = `<section class="karte" id="ds-ausblick"><div class="label">Geschätztes Gehalt (netto)</div>${zeilen}<p class="hinweistext">Diese Werte stehen im Monat als Gehalt, bis du den echten Betrag bestätigst.</p></section>`;
  }
  return seite('Dienste und Gehalt', `
    <section class="karte">
      <button class="schalter" role="switch" aria-checked="${an}" data-a="ds-schaetzen"><span class="t">Gehalt aus den Diensten schätzen<br><span class="klein">${an ? 'Jeder Monat bekommt seine eigene Schätzung' : 'Aus: es gilt deine feste Schätzung'}</span></span><span class="spur"></span></button>
      ${!hatRechner ? `<p class="hinweistext">Dafür braucht die App einmal deine Angaben im Gehaltsrechner (Entgeltgruppe, Stufe, Steuerklasse …) – dort „Merken“ tippen.</p><button class="knopf akzent" data-a="gehaltsrechner">🧮 Gehaltsrechner öffnen</button>` : ''}
      <div class="feld"><span class="label">Zuschläge kommen mit dem Gehalt …</span><div class="wahl drei">${[[1, '1 Monat später'], [2, '2 Monate später'], [0, 'im selben Monat']].map(([w, t]) => wahlKnopf('ds-verzug', w, t, vz === w)).join('')}</div></div>
      <p class="hinweistext">Üblich ist die Nachberechnung mit der nächsten Abrechnung: Zuschläge aus November kommen Ende Dezember. Der Tarif lässt Zeit bis zum Zahltag des zweiten Folgemonats (§ 29 Abs. 1 Satz 3 DRK-RTV). Auf der Abrechnung erkennst du es an den Zeilen mit „N“ davor.</p>
    </section>
    <div class="monatswahl ds-monat">
      <button class="knopf rund" data-a="ds-monat" data-wert="-1" aria-label="Vorheriger Monat">${ICON.links}</button>
      <h3 class="monatstitel">${esc(monatsName(s))} <span>${R.ymTeile(s).jahr}</span></h3>
      <button class="knopf rund" data-a="ds-monat" data-wert="1" aria-label="Nächster Monat">${ICON.rechts}</button>
    </div>
    <section class="karte">
      <div class="ds-kopf">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((t) => `<span>${t}</span>`).join('')}</div>
      <div class="ds-kalender">${zellen}</div>
      <div class="label">Schichtart wählen, dann Tage antippen</div>
      ${pinselHtml}
      <p class="hinweistext">${arten.length ? 'Nochmal antippen entfernt den Dienst. Uhrzeit einer Schichtart ändern: unten auf das Kürzel mit dem Stift tippen.' : 'Leg zuerst deine Schichtarten an, z. B. R1T 07:00–19:00 und R1N 19:00–07:00.'} Sonn- und Feiertage sind markiert.</p>
      ${arten.length ? `<div class="chips">${arten.map((a) => `<button class="chip" data-a="schichtart" data-wert="${esc(a.k)}">${ICON.stift} ${esc(a.k)}</button>`).join('')}</div>` : ''}
    </section>
    ${stunden}
    ${ausblick}
    <section class="karte ds-leser">
      <div class="label">Dienste einlesen statt antippen</div>
      <button class="knopf" data-a="ds-datei">Dienste aus CaleConnect einlesen (.json)</button>
      <p class="hinweistext">CaleConnect: Menü → Backup → Speichern, dann hier die Datei wählen. Bringt die geplanten Dienste in den Kalender oben.</p>
      <div class="label">Monatsübersicht deines Arbeitgebers</div>
      <button class="knopf" data-a="ds-pdf">Monatsübersicht einlesen (PDF)</button>
      <p class="hinweistext">Bringt nach Monatsende die abgerechneten Stunden und vergleicht die Dienste Tag für Tag mit deinem Kalender.</p>
      <div class="label">Brutto-Netto-Abrechnung</div>
      <button class="knopf" data-a="ds-abr">Abrechnung einlesen (PDF)</button>
      <p class="hinweistext">Trägt das echte Gehalt ein und vergleicht jede Zeile mit dem Gehaltsrechner. Die Datei bleibt auf dem Handy; Nummern und Bankverbindung liest die App nicht.</p>
      <div class="feld"><label for="ds-land">Feiertage von</label><select id="ds-land" class="eingabe" data-a-wechsel="ds-land">${Object.entries(DI.LAENDER).map(([k, n]) => `<option value="${k}" ${land === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    </section>
    <div class="zwei"><button class="knopf leise" data-a="gehaltsrechner">🧮 Gehaltsrechner</button><button class="knopf leise" data-a="quellen">Woher kommen die Zahlen?</button></div>`);
}

async function pdfZeilen(datei) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.js');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await datei.arrayBuffer()) }).promise;
  const blaetter = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const zeilen = [];
    const seite = await doc.getPage(n);
    const tc = await seite.getTextContent();
    const stuecke = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], t: i.str }));
    stuecke.sort((a, b) => b.y - a.y || a.x - b.x);
    let reihe = [], y = null;
    const fertig = () => { if (reihe.length) zeilen.push(reihe.sort((a, b) => a.x - b.x).map((i) => i.t).join(' ')); reihe = []; };
    for (const i of stuecke) { if (y === null || Math.abs(i.y - y) > 3) { fertig(); y = i.y; } reihe.push(i); }
    fertig();
    blaetter.push(zeilen);
  }
  return blaetter; // ein Eintrag je Blatt, darin die Textzeilen
}

// ---------- v29: Brutto-Netto-Abrechnung abgleichen ----------
function abrechnungHtml(eb) {
  const erg = eb.ergebnis; const a = erg.haupt;
  const zeile = (l, w, klasse = '') => `<div class="gr-zeile ${klasse}"><span>${l}</span><b>${w}</b></div>`;
  const datum = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('de-DE') : '');
  let auszahlung = '', vergleich = '', einstellungen = '';
  if (a) {
    const g = gehalt();
    const ap = g ? abrMonat(g, a.monat) : a.monat;
    const ist = g && (g.istWerte || []).find((w) => R.gehaltMonat(w.datum) === ap);
    const sch = g ? R.einnahmeIm(g, ap).schaetzung : null;
    const schon = ist && Math.abs(ist.betrag - a.auszahlung) < 0.005;
    const abzuege = a.nettoPosten.filter((x) => !x.nach);
    auszahlung = `<section class="karte ring" id="abr-auszahlung"><div class="label">Auszahlung ${esc(monatJahr(a.monat))}</div>
      <div class="grosszahl" style="font-size:var(--t-zahl-l)"><span class="plus-zahl">+ ${R.euro(a.auszahlung)}</span></div>
      ${a.nettoVerdienst != null ? zeile(`Netto-Verdienst ${esc(monatsName(a.monat))}`, R.euro(a.nettoVerdienst)) : ''}
      ${abzuege.map((x) => zeile(esc(x.name), x.betrag < 0 ? rausZ(-x.betrag) : reinZ(x.betrag))).join('')}
      ${a.ausNB.map((x) => zeile(`Nachberechnung ${esc(monatJahr(x.monat))}`, x.betrag < 0 ? rausZ(-x.betrag) : reinZ(x.betrag))).join('')}
      ${a.auszahlung == null ? '<p class="hinweistext">Der Auszahlungsbetrag steht nicht lesbar in der Datei.</p>' : schon ? `<p class="hinweistext">✓ Als Gehalt ${esc(monatsName(a.monat))} eingetragen.</p>`
        : `${sch != null && sch > 0 ? `<p class="hinweistext">${ist ? `Bisher eingetragen: ${R.euro(ist.betrag)}.` : `Die App hatte ≈ ${R.euroRund(sch)} geschätzt – ${Math.abs(a.auszahlung - sch) < 1 ? 'das passt' : a.auszahlung > sch ? R.euroRund(a.auszahlung - sch) + ' weniger als gekommen ist' : R.euroRund(sch - a.auszahlung) + ' mehr als gekommen ist'}.`}</p>` : ''}
          <button class="knopf haupt" data-a="abr-gehalt">${R.euro(a.auszahlung)} als Gehalt ${esc(monatsName(a.monat))} eintragen</button>`}
    </section>`;
    const v = AB.vergleich(a, z.daten.einstellungen.gehaltsrechner ? DRK.eingaben(z.daten.einstellungen.gehaltsrechner) : {});
    vergleich = `<section class="karte" id="abr-vergleich"><div class="label">Rechnet die App wie die Abrechnung?</div>
      ${!v.ok ? `<p class="hinweistext">Kein Vergleich möglich: ${esc(v.grund)}</p>` : `
      <div class="abgleich ${v.passt ? 'gut' : 'warn'}"><b>${v.passt ? `✓ Alle ${v.zeilen.length} Zeilen stimmen auf den Cent` : `≠ ${v.abweichungen.length === 1 ? '1 Zeile weicht' : v.abweichungen.length + ' Zeilen weichen'} ab`}</b><span>Verglichen wird der laufende Monat${a.ausNB.length ? ', ohne die Nachberechnung' : ''}. Die Sätze (Kasse, Zusatzversorgung) stammen aus der Abrechnung selbst.</span></div>
      <div class="vgl-tabelle"><div class="vgl-zeile kopf"><span></span><b>Abrechnung</b><b>App</b><i></i></div>${v.zeilen.map((x) => `<div class="vgl-zeile ${Math.abs(x.diff) > 0.02 ? 'ab' : ''}"><span>${esc(x.name).replace(/versicherung/, '\u00ADversicherung').replace(/versorgung/, '\u00ADversorgung')}</span><b>${R.euro(x.echt)}</b><b>${R.euro(x.app)}</b><i>${Math.abs(x.diff) > 0.02 ? '≠' : '✓'}</i></div>`).join('')}</div>
      ${v.abweichungen.length ? `<p class="hinweistext">Größte Abweichung: ${esc(v.abweichungen.sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff))[0].name)} (${R.euro(Math.abs(v.abweichungen[0].diff))}). Häufige Gründe: Kinderfreibeträge, Kirchensteuer, Freibetrag oder eine Zulage, die die App nicht kennt.</p>` : ''}
      ${v.einmal.length ? `<p class="hinweistext">Nicht verglichen (Einmalzahlungen): ${esc(v.einmal.map((x) => x.name + ' ' + R.euro(x.betrag)).join(', '))}.</p>` : ''}`}
    </section>`;
  }
  // Einstellungen
  const quelle = a || erg.nachberechnungen[0];
  const abl = AB.einstellungenAus(quelle); const felder = AB.rechnerFelder(abl);
  const gesp = z.daten.einstellungen.gehaltsrechner || null;
  const NAME = { eg: 'Entgeltgruppe', stufe: 'Stufe', stkl: 'Steuerklasse', vz: 'Vollzeit pro Woche', kvzText: 'Zusatzbeitrag der Krankenkasse', kinder: 'Kinder (Pflegeversicherung)', ab23: 'Zuschlag für Kinderlose ab 23', zvkAnText: 'Zusatzversorgung: Eigenanteil', zvkAgText: 'Zusatzversorgung: Umlage Arbeitgeber' };
  const zeig = (f, w) => (f === 'eg' ? 'E ' + w : f === 'stkl' ? ['I', 'II', 'III', 'IV', 'V', 'VI'][w - 1] : f === 'vz' ? w + ' Std.' : f === 'ab23' ? (w ? 'ja' : 'nein') : /Text$/.test(f) ? w + ' %' : String(w));
  const fz = Object.keys(felder).map((f) => { const gleich = gesp && String(gesp[f]) === String(felder[f]); return { f, gleich, html: zeile(`${NAME[f]}${gleich ? '' : `<small class="gr-fund">${gesp && gesp[f] !== undefined && gesp[f] !== '' ? 'im Rechner bisher: ' + esc(zeig(f, gesp[f])) : 'im Rechner noch nicht eingetragen'}</small>`}`, `${gleich ? '✓ ' : ''}${esc(zeig(f, felder[f]))}`) }; });
  const neu = fz.filter((x) => !x.gleich).length;
  if (fz.length) einstellungen = `<section class="karte" id="abr-einstellungen"><div class="label">Einstellungen aus der Abrechnung</div>${fz.map((x) => x.html).join('')}
      ${abl.einKindOderUnter23 ? '<p class="hinweistext">Pflegeversicherung ohne Kinderlosen-Zuschlag: Ob du ein Kind hast oder unter 23 bist, kann die App nicht unterscheiden – das stellst du im Gehaltsrechner selbst ein.</p>' : ''}
      ${neu ? `<button class="knopf akzent" data-a="abr-einstellungen">${neu === 1 ? '1 Wert' : neu + ' Werte'} in den Gehaltsrechner übernehmen</button>` : '<p class="hinweistext">✓ Der Gehaltsrechner hat schon diese Werte.</p>'}
      <p class="hinweistext">Kassen-Beitrag und Zusatzversorgung sind aus den Beträgen zurückgerechnet. Alles andere im Rechner (Schichtzulage, Stunden) bleibt, wie es ist.</p></section>`;
  // Nachberechnungen
  const nbs = erg.nachberechnungen.map((nb) => {
    const lohn = nb.lohnarten.filter((x) => x.imBrutto && x.nach);
    const sv = AB.stundenVergleich(nb, z.daten);
    const ms = (z.daten.monatsstunden || {})[nb.monat];
    const schon = ms && ms.fertig && ms.quelle === 'abrechnung';
    const wert = (x, einheit) => (x == null ? '–' : std(x) + (einheit ? ' ' + einheit : ''));
    const woher = sv && (sv.quelle === 'abrechnung' ? 'Monatsübersicht' : 'Deine Dienste');
    return `<section class="karte abr-nb" data-monat="${nb.monat}"><div class="label">Nachberechnung ${esc(monatJahr(nb.monat))}</div>
      <p class="hinweistext">Diese Beträge gehören zum ${esc(monatsName(nb.monat))} und kommen mit der Auszahlung ${a ? esc(monatsName(a.monat)) : ''}${nb.auszahlung != null ? `: netto ${R.euro(nb.auszahlung)}` : ''}.</p>
      ${lohn.map((x) => zeile(`${esc(x.name)}${x.menge != null ? `<small class="gr-fund">${std(x.menge)} ${esc(x.einheit || '')} × ${R.euro(x.faktor)}${x.steuerfrei ? ' · steuerfrei' : ''}</small>` : x.art === 'pauschale' ? `<small class="gr-fund">${std(x.betrag / DRK.DIENSTPAUSCHALE)} Schichten × ${R.euro(DRK.DIENSTPAUSCHALE)} · § 23 b DRK-RTV</small>` : x.einmal ? '<small class="gr-fund">Einmalzahlung · die App schätzt sie nicht</small>' : ''}`, reinZ(x.betrag))).join('') || '<p class="hinweistext">Keine nachberechneten Beträge lesbar.</p>'}
      ${sv ? (sv.quelle === 'schnitt' ? `<p class="hinweistext">Für ${esc(monatsName(nb.monat))} sind in der App keine Dienste eingetragen – es gibt nichts zum Vergleichen.</p>`
        : `<div class="abgleich ${sv.passt ? 'gut' : 'warn'}"><b>${sv.passt ? '✓ Stunden wie in der App' : '≠ Stunden weichen von der App ab'}</b></div>
          <div class="vgl-tabelle"><div class="vgl-zeile kopf"><span></span><b>Abrechnung</b><b>${woher}</b><i></i></div>${sv.zeilen.map((x) => `<div class="vgl-zeile ${Math.abs(x.echt - x.app) > 0.01 ? 'ab' : ''}"><span>${x.name}</span><b>${wert(x.echt, x.einheit)}</b><b>${wert(x.app, x.einheit)}</b><i>${Math.abs(x.echt - x.app) > 0.01 ? '≠' : '✓'}</i></div>`).join('')}</div>`) : ''}
      ${sv ? (schon ? `<p class="hinweistext">✓ Als abgerechnete Stunden für ${esc(monatsName(nb.monat))} übernommen.</p>` : `<button class="knopf" data-a="abr-stunden" data-monat="${nb.monat}">Stunden für ${esc(monatsName(nb.monat))} als abgerechnet übernehmen</button>`) : ''}
    </section>`;
  }).join('');
  return seite(a ? `Abrechnung ${monatJahr(a.monat)}` : 'Nachberechnung', `
    <p class="hinweistext">Gelesen aus der Datei${erg.datum ? ' vom ' + esc(datum(erg.datum)) : ''}. Gespeichert wird nur, was du unten übernimmst. Personalnummer, Steuer-ID und Bankverbindung liest die App nicht.</p>
    ${auszahlung}${vergleich}${einstellungen}${nbs}
    <button class="knopf leise" data-a="quellen">Woher kommen die Zahlen? Rechenweg und Fundstellen</button>`);
}

// ---------- v27: Woher kommen die Zahlen? ----------
function quellenHtml(eb) {
  const e = grEingaben(eb.entwurf);
  const { zeilen } = DRK.rechenweg(e, eb.monat);
  const teile = ['Brutto', 'Steuer', 'Versicherung', 'Netto', 'Jahressonderzahlung'];
  const titel = { Brutto: 'Brutto', Steuer: 'Steuern', Versicherung: 'Versicherungen', Netto: 'Ergebnis', Jahressonderzahlung: 'Einmal im Jahr' };
  const zeile = (x) => `<div class="qz ${x.summe ? 'summe' : ''} ${x.info ? 'info' : ''}"><div class="qz-kopf"><span class="n">${esc(x.name)}</span>${x.betrag == null ? '' : `<b>${x.betrag < 0 ? rausZ(-x.betrag) : R.euro(x.betrag)}</b>`}</div>
      <div class="qz-weg">${esc(x.weg)}</div>${x.fund ? `<div class="qz-fund">Steht in: ${esc(x.fund)}</div>` : ''}${x.hinweis ? `<div class="qz-hinweis">${esc(x.hinweis)}</div>` : ''}</div>`;
  const karten = teile.map((t) => { const l = zeilen.filter((x) => x.teil === t); return l.length ? `<section class="karte quellen-karte"><div class="label">${titel[t]}</div>${l.map(zeile).join('')}</section>` : ''; }).join('');
  const q = DRK.QUELLEN;
  return seite('Woher kommen die Zahlen?', `
    <p class="hinweistext">Jede Zeile der Rechnung für ${esc(monatJahr(eb.monat))} mit Rechenweg und der Stelle, an der es steht. So kannst du jede Zahl selbst nachschlagen. Das ist keine Lohnabrechnung.</p>
    ${karten}
    <section class="karte quellen-karte"><div class="label">Wann kommt was?</div>
      ${zeile({ name: 'Zahltag', betrag: null, weg: 'Letzter Tag des Monats für den laufenden Monat.', fund: '§ 29 Abs. 1 Satz 2 DRK-RTV' })}
      ${zeile({ name: 'Zeitzuschläge', betrag: null, weg: 'Werden spätestens am Zahltag des zweiten Folgemonats fällig. Viele Abrechnungen bringen sie schon im Folgemonat als Nachberechnung (Zeilen mit „N“). Die App rechnet mit deiner Einstellung unter „Dienste und Gehalt“.', fund: '§ 29 Abs. 1 Satz 3 DRK-RTV' })}
      ${zeile({ name: 'Zusammentreffen', betrag: null, weg: 'Treffen Sonntag, Feiertag und 24./31.12. zusammen, gibt es nur den höchsten Zuschlag. Der Nachtzuschlag kommt immer dazu.', fund: '§ 14 Abs. 2 Satz 4 DRK-RTV' })}
      ${zeile({ name: 'Urlaub und Krankheit', betrag: null, weg: 'Zuschläge laufen als Durchschnitt der letzten drei vollen Monate weiter, bei Krankheit ohne Nachtzuschläge. Das rechnet die App nicht mit.', fund: '§ 24 Abs. 1 und 2 DRK-RTV' })}
    </section>
    <section class="karte quellen-karte"><div class="label">Die Texte dahinter</div>
      ${Object.values(q).map((x) => `<div class="qz"><div class="qz-kopf"><span class="n">${esc(x.titel)}</span></div><div class="qz-weg">${esc(x.stand)}</div><div class="qz-fund">Zu finden: ${esc(x.wo)}</div></div>`).join('')}
    </section>
    <section class="karte quellen-karte"><div class="label">Annahmen und Grenzen</div>
      <ul class="qz-liste">
        <li>Jede Stunde im Dienst zählt voll, Pausen werden nicht abgezogen. Ein Dienst zählt zu dem Monat, in dem er beginnt.</li>
        <li>Stundenanteil mit 38,5 Wochenstunden (Rettungsdienst, § 12 Abs. 1 Satz 2), auch wenn deine Arbeitszeit durch Arbeitsbereitschaft länger ist (§ 12 Abs. 6). Das ist eine Annahme – vergleiche den Stundensatz mit deiner Abrechnung.</li>
        <li>Feiertage: die gesetzlichen Feiertage des gewählten Bundeslands, ohne Sonderfälle einzelner Gemeinden.</li>
        <li>Nicht enthalten: Bereitschaftsdienst und Rufbereitschaft, Überstunden, vermögenswirksame Leistungen (§ 26), Leistungsprämien (§ 22), ausgezahlte Arbeitsstunden (§ 14 Abs. 6) und alles, was dein Arbeitgeber anders macht als der Tarifvertrag. Solche Zahlungen trägst du als „Weitere Einnahme“ ein.</li>
        <li>Zusatzversorgung: gerechnet wird nur, wenn du die zwei Sätze von deiner Abrechnung einträgst. Liegt die Umlage über 338 € im Monat (2026), wird der Rest pauschal versteuert – das rechnet die App nicht.</li>
        <li>Steuer und Sozialversicherung gelten für 2026. Für 2027 rechnet die App vorerst mit denselben Werten.</li>
      </ul>
      <p class="hinweistext">Zuletzt am Tariftext geprüft: ${DRK.QUELLEN_STAND}. Ändert sich der Tarif, muss die App aktualisiert werden.</p>
    </section>`);
}

const EBENEN = {
  verschieben: (eb) => {
    const l = z.daten.buchungen.filter((b) => eb.ids.includes(b.id));
    const summe = l.reduce((a, b) => a + (Number(b.betrag) || 0), 0);
    const von = [...new Set(l.map((b) => b.kategorieId))].map((id) => R.kategorie(z.daten, id)).filter(Boolean);
    const chips = budgetKats().map((k) => `<button class="chip" data-a="vs-wahl" data-wert="${esc(k.id)}" aria-pressed="${eb.ziel === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('');
    return sheet(`<h2>${l.length === 1 ? '1 Buchung' : l.length + ' Buchungen'} verschieben</h2>
      <p class="hinweistext">${rausSatz(summe)} · bisher in ${esc(von.map((k) => k.name).join(', ') || '–')}. Betrag, Datum und Ort bleiben gleich.</p>
      <div class="label">Neue Kategorie</div><div class="chips">${chips}<button class="chip" data-a="vs-wahl" data-wert="__neu" aria-pressed="${eb.ziel === '__neu'}">＋ Neue Kategorie</button></div>
      ${eb.ziel === '__neu' ? `<div class="zwei"><div class="feld"><label for="vs-name">Name</label><input id="vs-name" class="eingabe" data-feld="neuName" value="${esc(eb.neuName || '')}" placeholder="z. B. Auswärts essen"></div><div class="feld"><label for="vs-budget">Budget im Monat (€)</label><input id="vs-budget" class="eingabe" inputmode="decimal" data-feld="neuBudget" value="${esc(eb.neuBudget || '')}" placeholder="leer = ohne"></div></div>` : ''}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="vs-speichern">Verschieben</button></div>`, 'Buchungen verschieben');
  },
  kontostand: () => seite('Kontostand', kontostandSeite()),
  'gf-rechnung': (eb) => seite('So verteilt sich ' + monatsName(eb.monat), gfRechnungHtml(eb.monat)),
  'gf-teil': (eb) => { const k = R.kategorie(z.daten, eb.kat); return seite(k ? mitEmoji(k) + k.name : 'Fixkosten', gfTeilHtml(eb.kat, eb.monat)); },
  'csv-import': (eb) => seite('Kontoauszug einlesen', csvSeite(eb)),
  'ks-stand': (eb) => {
    const e = eb.entwurf;
    return sheet(`<h2>Kontostand eintragen</h2>
      <p class="hinweistext">Das Konto, auf dem dein Gehalt ankommt und von dem die Fixkosten abgehen. Den Stand siehst du in der Banking-App.</p>
      <div class="feld"><label for="ks-name">Name</label><input id="ks-name" class="eingabe" data-feld="name" value="${esc(e.name)}" placeholder="z. B. Girokonto"></div>
      <div class="zwei"><div class="feld"><label for="ks-betrag">Stand (€, im Minus mit −)</label><input id="ks-betrag" class="eingabe" inputmode="text" data-feld="betragText" value="${esc(e.betragText)}" placeholder="z. B. 217,02"></div>
        <div class="feld"><label for="ks-datum">Stand vom</label><input id="ks-datum" class="eingabe" type="date" data-feld="datum" max="${heute()}" value="${esc(e.datum)}"></div></div>
      <p class="hinweistext">Was nach diesem Zeitpunkt passiert, rechnet die App dazu. Bei einem früheren Tag zählt alles ab dem Tag danach.</p>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${K.eingangskonto(z.daten) ? '<button class="knopf leise" data-a="ks-weg">Nicht mehr verfolgen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="ks-speichern">Speichern</button></div>`, 'Kontostand eintragen');
  },
  abrechnung: (eb) => abrechnungHtml(eb),
  // ---------- v27 ----------
  auswertung: (eb) => auswertungHtml(eb),
  dienste: (eb) => diensteHtml(eb),
  quellen: (eb) => quellenHtml(eb),
  ausblick: () => ausblickHtml(),
  jm: () => jahrMonatHtml(),
  regel: (eb) => regelHtml(eb),
  steuer: () => steuerHtml(),
  'steuer-weg': (eb) => sheet(`<h2>Arbeitsweg</h2>
      <div class="zwei">
        <div class="feld"><label for="sw-km">Einfacher Weg (km)</label><input id="sw-km" class="eingabe" inputmode="decimal" data-feld="km" value="${esc(eb.entwurf.km)}" placeholder="z. B. 18"></div>
        <div class="feld"><label for="sw-tage">Arbeitstage im Jahr</label><input id="sw-tage" class="eingabe" inputmode="numeric" data-feld="tage" value="${esc(eb.entwurf.tage)}" placeholder="${eb.dienste ? eb.dienste + ' laut Dienstplan' : 'z. B. 150'}"></div>
      </div>
      <p class="hinweistext">Leer = Anzahl deiner Dienste aus „Dienste und Gehalt“${eb.dienste ? ` (${eb.dienste} in diesem Jahr)` : ''}.</p>
      <div class="wahl zwei-sp">${wahlKnopf('sw-konto', '1', 'Kontoführung 16 € ansetzen', !eb.entwurf.kontoAus)}${wahlKnopf('sw-konto', '0', 'nicht ansetzen', !!eb.entwurf.kontoAus)}</div>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="sw-speichern">Speichern</button></div>`, 'Arbeitsweg'),
  police: (eb) => { const p = (z.daten.policen || []).find((x) => x.id === eb.id); return p ? seite(p.name, P.policeHtml(z.daten, p, heute(), POLICE_H)) : ''; },
  topf: (eb) => {
    const e = eb.entwurf;
    return sheet(`<h2>${eb.id ? esc(e.name || 'Topf') : 'Topf anlegen'}</h2>
      <div class="feld"><label for="tp-name">Name</label><input id="tp-name" class="eingabe" data-feld="name" value="${esc(e.name)}" placeholder="z. B. Arzt, Urlaub"></div>
      <div class="chips">${['🦷 Arzt', '🏖️ Urlaub', '🚗 Auto', '🎓 Bildung', '🎁 Geschenke'].map((n) => `<button class="chip" data-a="tp-name" data-wert="${esc(n)}" aria-pressed="${e.name === n}">${esc(n)}</button>`).join('')}</div>
      <div class="zwei">
        <div class="feld"><label for="tp-rate">Jeden Monat dazu</label><input id="tp-rate" class="eingabe" inputmode="decimal" data-feld="rateText" value="${esc(e.rateText)}" placeholder="0 = keine"></div>
        <div class="feld"><label for="tp-stand">Stand heute</label><input id="tp-stand" class="eingabe" inputmode="decimal" data-feld="standText" value="${esc(e.standText)}"></div>
      </div>
      <div class="feld"><label for="tp-ziel">Ziel (€, optional)</label><input id="tp-ziel" class="eingabe" inputmode="decimal" data-feld="zielText" value="${esc(e.zielText)}" placeholder="z. B. 1500"></div>
      <p class="hinweistext">Die Rate ist kein eigener Dauerauftrag: Sie reserviert jeden Monat einen Teil des Kontos für diesen Topf.</p>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${eb.id ? '<button class="knopf leise" data-a="tp-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="tp-speichern">Speichern</button></div>`, 'Topf');
  },
  sockel: (eb) => sheet(`<h2>Rücklage (fester Sockel)</h2>
      <div class="feld"><label for="sk-betrag">Soll immer auf dem Konto bleiben</label><input id="sk-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(eb.entwurf.betragText)}" placeholder="z. B. 10000"></div>
      <p class="hinweistext">Zum Beispiel dein Notgroschen. Fällt das Konto darunter, zeigt die App das rot an.</p>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="sk-speichern">Speichern</button></div>`, 'Rücklage'),
  topfausgabe: (eb) => {
    const e = eb.entwurf;
    const sp = z.daten.sparraten.find((x) => x.id === eb.konto) || {};
    const toepfe = [['', 'freier Teil']].concat((sp.toepfe || []).map((t) => [t.id, t.name]));
    const kats = z.daten.kategorien.filter((k) => k.art === 'budget' || k.art === 'fix');
    return sheet(`<h2>${eb.id ? 'Ausgabe ändern' : 'Ausgabe aus ' + esc(sp.name || 'dem Konto')}</h2>
      <div class="feld"><label for="ta-name">Wofür?</label><input id="ta-name" class="eingabe" data-feld="name" value="${esc(e.name)}" placeholder="z. B. Zahnarzt, Kursgebühr"></div>
      <div class="zwei">
        <div class="feld"><label for="ta-betrag">Betrag</label><input id="ta-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}"></div>
        <div class="feld"><label for="ta-datum">Datum</label><input id="ta-datum" class="eingabe" type="date" data-feld="datum" value="${esc(e.datum)}"></div>
      </div>
      <div class="label">Aus welchem Topf?</div><div class="chips">${toepfe.map(([id, n]) => `<button class="chip" data-a="ta-wahl" data-feld="topfId" data-wert="${esc(id)}" aria-pressed="${(e.topfId || '') === id}">${esc(n)}</button>`).join('')}</div>
      <div class="label">Bezahlt von</div><div class="wahl zwei-sp">${wahlKnopf('ta-wahl', 'konto', 'diesem Konto', e.bezahltVon === 'konto', 'data-feld="bezahltVon"')}${wahlKnopf('ta-wahl', 'eingang', 'Girokonto, hole ich zurück', e.bezahltVon === 'eingang', 'data-feld="bezahltVon"')}</div>
      <div class="label">Kategorie (für die Übersicht)</div><div class="chips">${kats.map((k) => `<button class="chip" data-a="ta-wahl" data-feld="kategorieId" data-wert="${esc(k.id)}" aria-pressed="${e.kategorieId === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('')}</div>
      <p class="hinweistext">Zählt nicht in deine Budgets. ${e.bezahltVon === 'eingang' ? 'Die App erinnert dich, den Betrag vom Konto zurückzuholen.' : 'Der Kontostand sinkt um den Betrag.'}</p>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${eb.id ? '<button class="knopf leise" data-a="ta-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="ta-speichern">Speichern</button></div>`, 'Ausgabe');
  },
  hinweise: () => seite('Hinweise und Warnungen', `
    <p class="hinweistext">Was die App von sich aus meldet. Ausgeschaltet heißt: Die Zahlen stimmen weiter, nur der Hinweis erscheint nicht mehr.</p>
    <section class="karte">${HINWEISE.map(([id, titel, unter]) => `<button class="schalter" role="switch" aria-checked="${hinweisAn(id)}" data-a="hw-um" data-wert="${id}"><span class="t">${titel}<br><span class="klein">${unter}</span></span><span class="spur"></span></button>`).join('')}</section>
    <div class="zwei"><button class="knopf" data-a="hw-alle" data-wert="1">Alle an</button><button class="knopf" data-a="hw-alle" data-wert="0">Alle aus</button></div>
    <p class="hinweistext">„Gehalt aus den Diensten schätzen“ schaltest du unter „Dienste und Gehalt schätzen“ ein und aus.</p>`),
  'geplant-alle': () => {
    const pruefung = R.wunschPruefung(z.daten, heuteYm());
    const h = heuteYm();
    const offen = R.offeneWuensche(z.daten);
    const gruppen = new Map();
    for (const w of offen) { const k = !w.monat ? 'ohne' : w.monat < h ? 'alt' : w.monat; if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(w); }
    const reihenfolge = [...gruppen.keys()].sort((a, b) => (a === 'alt' ? -1 : b === 'alt' ? 1 : a === 'ohne' ? 1 : b === 'ohne' ? -1 : a < b ? -1 : 1));
    const titel = (k) => (k === 'alt' ? 'Überfällig – war früher geplant' : k === 'ohne' ? 'Monat noch offen' : monatJahr(k));
    const karten = reihenfolge.map((k) => { const l = gruppen.get(k); return `<section class="karte geplant-karte"><div class="geplant-kopf"><span class="t"><b>${esc(titel(k))}</b>${k !== 'alt' && k !== 'ohne' ? `<small>frei im Monat ≈ ${R.euroRund(R.monatsRechnung(z.daten, k).frei)}</small>` : ''}</span><span class="kat-summe">${rausZ(l.reduce((a, w) => a + R.preisBis(w), 0), true)}</span></div>${l.map((w) => wunschZeile(w, pruefung, k === 'alt' || k === 'ohne' ? h : k)).join('')}</section>`; }).join('');
    const gekauft = (z.daten.wuensche || []).filter((w) => w.status === 'gekauft').sort((a, b) => ((a.gekauftAm || '') < (b.gekauftAm || '') ? 1 : -1)).slice(0, 8);
    const summe = offen.reduce((a, w) => a + R.preisBis(w), 0);
    return seite('Alle geplanten Ausgaben', `
      ${offen.length ? `<section class="karte ring"><div class="label">Zusammen geplant</div><div class="grosszahl" style="font-size:var(--t-zahl-l)"><span class="minus-zahl">− ${R.euroRund(summe)}</span></div><div class="hinweistext">${offen.length === 1 ? '1 Sache' : offen.length + ' Sachen'} · gerechnet mit dem oberen Preis</div></section>` : '<section class="karte"><div class="leerzustand">Nichts geplant.</div></section>'}
      ${karten}
      <button class="knopf akzent" data-a="wunsch-neu" data-monat="">${ICON.plus} Kauf planen</button>
      ${gekauft.length ? `<section class="karte liste"><div class="label">Zuletzt gekauft</div>${gekauft.map((w) => `<div class="posten grau"><span class="t"><span class="n">${esc(w.name)}</span><small>${w.gekauftAm ? 'gekauft am ' + esc(new Date(w.gekauftAm + 'T12:00:00').toLocaleDateString('de-DE')) : 'gekauft'}</small></span><span class="b">${rausZ(w.bezahlt != null ? w.bezahlt : R.preisBis(w))}</span></div>`).join('')}</section>` : ''}`);
  },
  gekauft: (eb) => sheet(`<h2>Was hat ${esc(eb.name)} gekostet?</h2>
      <p class="hinweistext">Geplant waren ${R.euro(eb.von, false)}–${R.euro(eb.bis)}. Gebucht wird der Betrag, den du wirklich bezahlt hast.</p>
      <div class="feld"><label for="gk-betrag">Bezahlt</label><input id="gk-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(eb.betragText)}" placeholder="z. B. ${esc(R.euro(eb.bis, false))}"></div>
      <div class="chips">${[eb.von, Math.round((eb.von + eb.bis) / 2 * 100) / 100, eb.bis].filter((x, i, l) => l.indexOf(x) === i).map((x) => `<button class="chip" data-a="gk-wert" data-wert="${x}">${R.euro(x)}</button>`).join('')}</div>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="gk-buchen">Buchen</button></div>`, 'Gekauft'),
  schichtart: (eb) => {
    const e = eb.entwurf;
    return sheet(`<h2>${eb.alt ? 'Schichtart ' + esc(eb.alt) : 'Neue Schichtart'}</h2>
      <div class="feld"><label for="sa-k">Kürzel (wie im Dienstplan)</label><input id="sa-k" class="eingabe" data-feld="k" value="${esc(e.k)}" placeholder="z. B. R1T" maxlength="12" autocapitalize="characters" autocomplete="off"></div>
      <div class="wahl zwei-sp">${wahlKnopf('sa-frei', '0', 'Dienst mit Uhrzeit', !e.frei)}${wahlKnopf('sa-frei', '1', 'Ganztägig (Urlaub, krank)', !!e.frei)}</div>
      ${e.frei ? '<p class="hinweistext">Ganztägige Einträge stehen nur zur Übersicht im Kalender. Zuschläge gibt es dafür nicht.</p>' : `<div class="zwei">
        <div class="feld"><label for="sa-von">Beginn</label><input id="sa-von" class="eingabe" type="time" data-feld="von" value="${esc(e.von)}"></div>
        <div class="feld"><label for="sa-bis">Ende</label><input id="sa-bis" class="eingabe" type="time" data-feld="bis" value="${esc(e.bis)}"></div></div>
      <p class="hinweistext">Endet der Dienst am nächsten Morgen (z. B. 19:00–07:00), rechnet die App über Mitternacht.</p>
      <button class="schalter" role="switch" aria-checked="${saPauschale(eb)}" data-a="sa-pauschale"><span class="t">Dienstpauschale ${R.euro(DRK.DIENSTPAUSCHALE)} je Schicht<br><span class="klein">§ 23 b: bei verlängerter Arbeitszeit mit Arbeitsbereitschaft, z. B. Rettungswagen – nicht bei Fortbildung oder Büro</span></span><span class="spur"></span></button>`}
      ${eb.alt ? '<p class="hinweistext">Neue Uhrzeiten gelten für Tage, die du ab jetzt antippst. Schon eingetragene Dienste behalten ihre Zeit.</p>' : ''}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${eb.alt ? '<button class="knopf leise" data-a="sa-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="sa-speichern">Speichern</button></div>`, 'Schichtart');
  },
  monatsstunden: (eb) => {
    const e = eb.entwurf;
    const st = DI.stundenAusDiensten(z.daten.dienste, eb.monat, DI.land(z.daten), schichtarten());
    const feld = (id, label, f, platz) => `<div class="feld"><label for="${id}">${label}</label><input id="${id}" class="eingabe" inputmode="decimal" data-feld="${f}" value="${esc(e[f] ?? '')}" placeholder="${esc(platz)}"></div>`;
    return sheet(`<h2>Stunden laut Arbeitgeber · ${esc(monatJahr(eb.monat))}</h2>
      <p class="hinweistext">Die Summen stehen unten auf deiner Monatsübersicht bei „Lohnarten“. Sie gelten vor den Diensten, sobald der Monat abgerechnet ist.</p>
      <div class="zwei">${feld('ms-nacht', 'Nacht gesamt (Std.)', 'nacht', st.anzahl ? 'Dienste: ' + std(st.nacht) : 'z. B. 40')}${feld('ms-nacht04', 'davon 0–4 Uhr', 'nacht04', st.anzahl ? 'Dienste: ' + std(st.nacht04) : 'z. B. 16')}</div>
      <div class="zwei">${feld('ms-sonntag', 'Sonntag (Std.)', 'sonntag', st.anzahl ? 'Dienste: ' + std(st.sonntag) : 'z. B. 12')}${feld('ms-feiertag', 'Feiertag (Std.)', 'feiertag', st.anzahl ? 'Dienste: ' + std(st.feiertag) : 'z. B. 0')}</div>
      ${feld('ms-pauschale', 'Dienstpauschale in € (Lohnart 258, § 23 b)', 'pauschale', st.anzahl ? 'Dienste: ' + std(st.pauschalDienste * DRK.DIENSTPAUSCHALE) : 'z. B. 120')}
      ${R.ymTeile(eb.monat).monat === 12 ? feld('ms-vorfest', '24./31.12. ab 14 Uhr (Std.)', 'vorfest', st.anzahl ? 'Dienste: ' + std(st.vorfest) : 'z. B. 0') : ''}
      <button class="schalter" role="switch" aria-checked="${!!e.fertig}" data-a="ms-fertig"><span class="t">Monat ist abgerechnet<br><span class="klein">${e.fertig ? 'Diese Stunden gelten für die Schätzung' : 'Zwischenstand – gerechnet wird weiter mit den Diensten'}</span></span><span class="spur"></span></button>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${eb.vorhanden ? '<button class="knopf leise" data-a="ms-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="ms-speichern">Speichern</button></div>`, 'Stunden laut Arbeitgeber');
  },
  'dienste-import': (eb) => sheet(`<h2>Dienste einlesen</h2>
      <p class="hinweistext"><b>${eb.dienste.length} Dienste</b> von ${esc(monatJahr(eb.monate[0]))} bis ${esc(monatJahr(eb.monate[eb.monate.length - 1]))} gefunden (${eb.monate.length === 1 ? '1 Monat' : eb.monate.length + ' Monate'}).</p>
      <p class="hinweistext">Für diese Monate ersetzt die Datei, was hier schon steht. Andere Monate bleiben. Uhrzeiten kommen aus der Datei${eb.neueArten.length ? `; neu als Schichtart: ${esc(eb.neueArten.join(', '))}` : ''}.</p>
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="ds-import-ja">Einlesen</button></div>`, 'Dienste einlesen'),
  'mue-import': (eb) => {
    const r = eb.ergebnis;
    const zeile = (x) => `<div class="gr-zeile"><span>${esc(x.nr + ' ' + x.name)}<small class="gr-fund">${x.art ? { nacht: 'zählt als Nacht', nacht04: 'zählt als Nacht 0–4 Uhr', sonntag: 'zählt als Sonntag', feiertag: 'zählt als Feiertag', vorfest: 'zählt als 24./31.12.', pauschale: `Dienstpauschale § 23 b in € = ${std(x.stunden / DRK.DIENSTPAUSCHALE)} Schichten` }[x.art] : 'wird nicht verwendet'}</small></span><b>${x.art === 'pauschale' ? R.euro(x.stunden) : std(x.stunden) + ' Std.'}</b></div>`;
    return sheet(`<h2>Monatsübersicht ${esc(monatJahr(r.monat))}</h2>
      <p class="hinweistext">${r.fertig ? '✓ Der Monat ist vorbei – die Stunden gelten als abgerechnet und ersetzen die Rechnung aus den Diensten.' : `Zwischenstand${r.stand ? ' vom ' + esc(new Date(r.stand + 'T12:00:00').toLocaleDateString('de-DE')) : ''}: Der Monat läuft noch. Die Stunden werden nur als Zwischenstand gemerkt, gerechnet wird mit den Diensten.`}</p>
      ${r.lohnarten.length ? `<div class="label">Lohnarten</div>${r.lohnarten.map(zeile).join('')}` : '<p class="hinweistext">Noch keine Lohnarten in der Übersicht.</p>'}
      <p class="hinweistext">${eb.fertig.length ? `${eb.fertig.length === 1 ? '1 Dienst' : eb.fertig.length + ' Dienste'} im ${esc(monatsName(r.monat))} werden in den Kalender übernommen und ersetzen, was dort für diesen Monat steht.` : 'Keine Dienste in der Übersicht.'}${eb.ohne.length ? ` ${eb.ohne.length === 1 ? '1 Dienst hat' : eb.ohne.length + ' Dienste haben'} noch keine Uhrzeit (${esc([...new Set(eb.ohne.map((x) => x.k))].join(', '))}) – dafür bitte die Schichtart anlegen.` : ''}</p>
      ${(() => {
        const t = eb.tage; if (!t || !t.imKalender) return '';
        const tag = (d) => Number(d.slice(8)) + '.' + Number(d.slice(5, 7)) + '.';
        if (!t.unterschiede.length) return `<div class="abgleich gut"><b>✓ Deckt sich mit deinem Kalender</b><span>${t.gleich === 1 ? '1 Dienst' : t.gleich + ' Dienste'} im ${esc(monatsName(r.monat))} sind gleich.</span></div>`;
        return `<div class="abgleich warn"><b>≠ ${t.unterschiede.length === 1 ? '1 Tag weicht' : t.unterschiede.length + ' Tage weichen'} von deinem Kalender ab</b>${t.unterschiede.slice(0, 10).map((u) => `<span>${tag(u.d)} · Kalender: ${u.kal ? esc(u.kal) : 'kein Dienst'} · Übersicht: ${u.ueb ? esc(u.ueb) : 'kein Dienst'}</span>`).join('')}${t.unterschiede.length > 10 ? `<span>… und ${t.unterschiede.length - 10} weitere</span>` : ''}<span>Mit „Übernehmen“ gilt die Übersicht.</span></div>`;
      })()}
      ${(() => {
        const g = eb.gerechnet; if (!g) return '';
        const zeilen = [['Nacht', r.stunden.nacht, g.nacht, 'Std.'], ['davon 0–4 Uhr', r.stunden.nacht04, g.nacht04, 'Std.'], ['Sonntag', r.stunden.sonntag, g.sonntag, 'Std.'], ['Feiertag', r.stunden.feiertag, g.feiertag, 'Std.'], ['Dienstpauschale', r.stunden.pauschale, g.pauschalDienste * DRK.DIENSTPAUSCHALE, '€']].filter((x) => x[1] > 0 || x[2] > 0);
        if (!zeilen.length) return '';
        const ab = zeilen.filter((x) => Math.abs(x[1] - x[2]) > 0.01);
        return `<div class="label">Arbeitgeber ↔ aus den Diensten gerechnet</div><div class="vgl-tabelle">${zeilen.map((x) => `<div class="vgl-zeile ${Math.abs(x[1] - x[2]) > 0.01 ? 'ab' : ''}"><span>${x[0]}</span><b>${std(x[1])} ${x[3]}</b><b>${std(x[2])} ${x[3]}</b><i>${Math.abs(x[1] - x[2]) > 0.01 ? '≠' : '✓'}</i></div>`).join('')}</div>
          <p class="hinweistext">${ab.length ? 'Es gilt, was dein Arbeitgeber abgerechnet hat. Unterschiede entstehen z. B. durch getauschte Dienste oder andere Uhrzeiten.' : 'Die App rechnet die Stunden wie dein Arbeitgeber.'}</p>`;
      })()}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="mue-import-ja">Übernehmen</button></div>`, 'Monatsübersicht');
  },
  start: () => sheet(`<h2>Willkommen</h2>
    <p class="hinweistext">Die App läuft komplett ohne Internet. Deine Daten bleiben auf diesem Handy.</p>
    <button class="knopf haupt" data-a="start-einrichten">Gemeinsam einrichten (ca. 5 Min.)</button>
    <button class="knopf" data-a="start-beispiel">Mit Beispiel ausprobieren</button>
    <button class="knopf leise" data-a="start-leer">Leer anfangen</button>
    <button class="knopf leise" data-a="import">Sicherung importieren</button>`, 'Willkommen'),

  bereich: (eb) => bereichHtml(eb),
  geld: () => seite('Einnahmen und Ausgaben', geldSeite()),
  eintragen: (eb) => {
    const e = eb.entwurf;
    if (e.art === 'uebertrag') return uebertragHtml(eb);
    const aus = e.art === 'ausgabe';
    const kat = R.kategorie(z.daten, e.kategorieId);
    const kats = budgetKats().map((k) => `<button class="chip" data-a="et-kat" data-wert="${esc(k.id)}" aria-pressed="${e.kategorieId === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('');
    const orte = aus && kat && (kat.chips || []).length ? `<div class="label">${esc(kat.frage || 'Wo?')} (optional)</div><div class="chips">${kat.chips.map((c) => `<button class="chip" data-a="et-ort" data-wert="${esc(c)}" aria-pressed="${e.ort === c}">${esc(c)}</button>`).join('')}</div>` : '';
    const eigene = eigeneEinnahmeNamen().map((v) => `<span class="chip-paar"><button class="chip ef-chip" data-a="et-name" data-wert="${esc(v)}" aria-pressed="${e.name === v}">${esc(v)}</button><button class="chip-x" data-a="et-name-weg" data-wert="${esc(v)}" aria-label="${esc(v)} nicht mehr vorschlagen">✕</button></span>`).join('');
    const namen = !aus ? `<div class="label">Was?</div><div class="chips">${eigene}${EINNAHME_VORSCHLAEGE.map((v) => `<button class="chip" data-a="et-name" data-wert="${esc(v)}" aria-pressed="${e.name === v}">${esc(v)}</button>`).join('')}</div>
      <input class="eingabe" data-feld="name" value="${esc(e.name)}" placeholder="oder selbst eintragen – wird gemerkt" aria-label="Name der Einnahme">` : '';
    return sheet(`${eintragenWahl(e.art)}
      ${e.unbekannt ? offenKasten(e, aus) : `<div class="betrag-gross ${aus ? 'minus' : 'plus'}"><span>${aus ? '−' : '+'}</span><input id="et-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}" placeholder="0" aria-label="Betrag in Euro"><span>€</span></div>${OFFEN_LINK}`}
      ${aus ? `<div class="label">Kategorie</div><div class="chips">${kats || '<span class="klein">Noch keine Budgets angelegt.</span>'}</div>${orte}${e.unbekannt ? '' : teilenHtml(e) + aufteilenHtml(e, e.kategorieId, e.betragText) + tagsHtml(e)}` : namen}
      <div class="feld"><label for="et-notiz">Notiz (optional)</label><input id="et-notiz" class="eingabe" data-feld="notiz" value="${esc(e.notiz || '')}" placeholder="${aus ? 'z. B. Geschenk für Lisa' : 'z. B. Bahnticket Fortbildung'}"></div>
      <div class="feld"><label for="et-datum">Datum</label><input id="et-datum" class="eingabe" type="date" data-feld="datum" value="${esc(e.datum)}"></div>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="et-speichern">${aus ? 'Ausgabe buchen' : 'Einnahme eintragen'}</button></div>`, 'Eintragen');
  },
  vorschlaege: (eb) => {
    const liste = z.vorschlaege || [];
    const v = liste[0];
    if (!v) return sheet('<h2>Erkannte Zahlungen <span class="beta">BETA</span></h2><p class="hinweistext">Alles erledigt.</p><button class="knopf haupt" data-a="schliessen">Fertig</button>', 'Erkannte Zahlungen');
    const e = eb.entwurf;
    const doppelt = aehnlicheBuchung(v);
    const dk = doppelt && R.kategorie(z.daten, doppelt.kategorieId);
    const d = new Date(Date.parse(v.zeit));
    const wann = `${d.getDate()}. ${R.MONATE_KURZ[d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return sheet(`<h2>Erkannte Zahlung <span class="beta">BETA</span></h2>
      <p class="hinweistext">${liste.length > 1 ? `1 von ${liste.length} · ` : ''}über ${esc(v.appName || v.app)} · ${esc(wann)}</p>
      <div class="betrag-gross minus"><span>−</span><input id="vs-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}" aria-label="Betrag in Euro"><span>€</span></div>
      <div class="feld"><label for="vs-ort">Wo?</label><input id="vs-ort" class="eingabe" data-feld="ort" value="${esc(e.ort)}" placeholder="z. B. Edeka"></div>
      <div class="label">Kategorie</div><div class="chips">${budgetKats().map((k) => `<button class="chip" data-a="et-kat" data-wert="${esc(k.id)}" aria-pressed="${e.kategorieId === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('')}</div>
      ${aufteilenHtml(e, e.kategorieId, e.betragText)}
      ${tagsHtml(e)}
      ${doppelt ? `<p class="hinweistext warn-text">Schon gebucht? Es gibt bereits ${R.euro(doppelt.betrag)} in ${esc(dk ? dk.name : 'einer Kategorie')} am ${Number(doppelt.zeit.slice(8, 10))}.${Number(doppelt.zeit.slice(5, 7))}. Dann „Ignorieren“.</p>` : ''}
      <details class="vs-text"><summary>Originale Benachrichtigung</summary><p>${esc(v.text || '')}</p></details>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="vs-ignorieren">Ignorieren</button><button class="knopf haupt breit" data-a="vs-buchen">Buchen</button></div>
      <p class="hinweistext">Beta: Die Erkennung wird noch erprobt. Betrag und Ort bitte kurz prüfen.</p>`, 'Erkannte Zahlung');
  },
  monatsende: (eb) => {
    const e = eb.entwurf; const s = eb.monat;
    const { uebrig, ungenutzt } = R.uebrigIm(z.daten, s);
    const name = monatsName(s);
    if (uebrig < 0) return sheet(`<h2>Ende ${esc(name)}</h2>
      <p class="hinweistext">Im ${esc(name)} ist ≈ <b class="minus-zahl">${R.euroRund(-uebrig)}</b> mehr rausgegangen als reingekommen.</p>
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Später</button><button class="knopf haupt breit" data-a="me-giro">Verstanden, abschließen</button></div>`, 'Monatsende');
    const g = gehalt();
    if (g && R.schaetzung(g) > 0 && !R.gehaltBestaetigt(g, s)) {
      return sheet(`<h2>Ende ${esc(name)}</h2>
        <p class="hinweistext">Erst kurz das Gehalt: Netto schwankt, damit der Rest stimmt.</p>
        <div class="label">Was kam im ${esc(name)} wirklich an?</div>
        <div class="betrag-gross plus"><span>+</span><input id="me-gehalt" class="eingabe" inputmode="decimal" value="${esc(R.euro(R.schaetzung(g), false))}" aria-label="Gehalt in Euro"><span>€</span></div>
        ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
        <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Später</button><button class="knopf haupt breit" data-a="me-gehalt">Weiter</button></div>`, 'Monatsende');
    }
    const konten = alleKonten();
    let teil = '';
    if (e.wahl === 'konto') teil = `<div class="betrag-gross"><span>→</span><input id="me-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}" aria-label="Betrag in Euro"><span>€</span></div>
      <div class="label">Auf welches Konto?</div><div class="chips">${konten.map((k) => `<button class="chip" data-a="et-ziel" data-wert="${esc(k.id)}" aria-pressed="${e.kontoId === k.id}">${esc(k.name || 'Rücklagenkonto')}</button>`).join('')}<button class="chip" data-a="et-konto-neu">${ICON.plus} Neues Konto</button></div>`;
    if (e.wahl === 'ausgabe') teil = `<div class="betrag-gross minus"><span>−</span><input id="me-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}" aria-label="Betrag in Euro"><span>€</span></div>
      <div class="label">Wofür ungefähr?</div><div class="chips">${budgetKats().map((k) => `<button class="chip" data-a="et-kat" data-wert="${esc(k.id)}" aria-pressed="${e.kategorieId === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('')}</div>`;
    return sheet(`<h2>Ende ${esc(name)}</h2>
      <div class="grosszahl" style="font-size:var(--t-zahl-xl)">≈ ${R.euroRund(uebrig)} <span style="font-size:var(--t-titel-karte);color:var(--gedaempft)">übrig</span></div>
      ${ungenutzt >= 1 ? `<p class="hinweistext">Davon ≈ ${R.euroRund(ungenutzt)} aus Budgets, die du nicht ganz gebraucht hast.</p>` : ''}
      <div class="label">Was ist damit passiert?</div>
      <div class="me-wahl">
        ${wahlKnopf('me-wahl', 'konto', '⇄ Auf ein Konto geschoben', e.wahl === 'konto')}
        ${wahlKnopf('me-wahl', 'ausgabe', '− Ausgegeben, nicht eingetragen', e.wahl === 'ausgabe')}
        <button data-a="me-giro">Liegt noch auf dem Girokonto</button>
      </div>
      ${teil}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Später</button>${e.wahl ? `<button class="knopf haupt breit" data-a="me-speichern">${e.wahl === 'konto' ? 'Übertragen' : 'Eintragen'}</button>` : ''}</div>
      <p class="hinweistext">Teilen geht auch: z. B. erst 100 € aufs Tagesgeld, danach fragt die App nach dem Rest.</p>`, 'Monatsende');
  },
  katalog: () => {
    const da = new Set(kachelListe().map((k) => k.id));
    const ids = Object.keys(KACHEL_KATALOG).concat(budgetKats().map((k) => 'budget:' + k.id)).filter((id) => !da.has(id) && kachelArt(id));
    return sheet(`<h2>Kachel hinzufügen</h2>${ids.length ? ids.map((id) => { const a = kachelArt(id); return `<button class="knopf voll katalog-eintrag" data-a="kachel-dazu" data-wert="${esc(id)}"><span><b>${esc(a.titel)}</b><small>${esc(a.beschreibung)}</small></span>${ICON.plus}</button>`; }).join('') : '<p class="hinweistext">Alle Kacheln sind schon auf der Übersicht.</p>'}`, 'Kachel hinzufügen');
  },
  kachelmenue: (eb) => {
    const k = kachelListe().find((x) => x.id === eb.id); const a = kachelArt(eb.id);
    return sheet(`<h2>${esc(a ? a.titel : '')}</h2>
      <div class="label">Größe</div>
      <div class="wahl zwei-sp">${wahlKnopf('kachel-breit', '0', 'halbe Breite', !(k && k.breit))}${wahlKnopf('kachel-breit', '1', 'ganze Breite', !!(k && k.breit))}</div>
      <p class="hinweistext">Zum Verschieben die Kachel lang drücken und ziehen.</p>
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Fertig</button><button class="knopf breit" data-a="kachel-weg">Von der Übersicht entfernen</button></div>`, 'Kachel');
  },
  einfuehrung: (eb) => E.einfuehrungHtml(eb, { esc, ICON, z, kopie, heuteYm, monatsName, zahl }),

  // v42: Budget antippen → was in diesem Monat gebucht wurde, oben „Ausgabe eintragen“
  'budget-blick': (eb) => {
    const k = R.kategorie(z.daten, eb.kat); if (!k) return '';
    const s = eb.monat || heuteYm();
    const liste = R.buchungenIm(z.daten, s, k.id).slice().sort((a, b) => b.zeit.localeCompare(a.zeit));
    const aus = R.ausgegebenIm(z.daten, s, k.id); const b = Number(k.budget) || 0; const ueber = b > 0 && aus > b;
    const stand = b ? (ueber ? `<span class="warn-text">${R.euroRund(aus - b)} mehr als geplant</span>` : `noch ${R.euroRund(b - aus)}`) : 'ohne Budget';
    const zeilen = liste.map((x) => `<button class="posten" data-a="buchung" data-id="${esc(x.id)}" aria-label="Buchung ${esc(x.ort || '')} ändern"><span class="t"><span class="n">${esc(x.ort || 'ohne Ort')}</span><small>${esc(kurzDatum(x.zeit.slice(0, 10)))}${x.gesamt ? ' · geteilt' : ''}${x.tags && x.tags.length ? ' · ' + esc(tagsText(x)) : ''}</small></span><span class="b">${betragHtml(x, rausZ(x.betrag))}</span>${PFEIL}</button>`).join('');
    return sheet(`<h2>${esc(mitEmoji(k) + k.name)} im ${esc(monatsName(s))}</h2>
      <div class="bb-summe"><span>Ausgegeben <b>${R.euroRund(aus)}</b>${b ? ` von ${R.euroRund(b)}` : ''}</span><span>${stand}</span></div>
      ${weiterHtml(k, s)}
      <button class="knopf haupt" data-a="bb-eintragen" data-kat="${esc(k.id)}">＋ Ausgabe eintragen</button>
      <div class="liste bb-liste">${zeilen || '<div class="leer-zeile" style="border:0">In diesem Monat noch nichts gebucht.</div>'}</div>
      ${liste.length ? `<button class="knopf leise" data-a="bb-verlauf" data-kat="${esc(k.id)}" data-monat="${esc(s)}">Im Verlauf ansehen (mit Suche)</button>` : ''}`, k.name);
  },
  neu: () => sheet(`<h2>Neu in ${APP_VERSION}</h2><ul class="hinweistext" style="padding-left:18px;margin:0">${NEU_IN_VERSION.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><button class="knopf haupt" data-a="schliessen">Verstanden</button>`, 'Was ist neu'),

  fixkosten: (eb) => {
    const f = eb.entwurf;
    const kat = R.kategorie(z.daten, f.kategorieId) || fixKats()[0];
    const monatlich = f.wieOft === 'monatlich';
    const aktiv = monatlich ? [] : R.abbuchungsMonate(f);
    const rhythmen = ['monatlich', 'vierteljaehrlich', 'halbjaehrlich', 'jaehrlich'].map((r) => wahlKnopf('fk-rhythmus', r, R.RHYTHMUS_TEXT[r], f.wieOft === r)).join('');
    const monate = R.MONATE_KURZ.map((m, i) => wahlKnopf('fk-monat', i + 1, m, aktiv.includes(i + 1))).join('');
    const betrag = zahl(f.betragText);
    let zus = '';
    if (!isNaN(betrag) && betrag > 0) {
      const eigen = R.eigenerBetrag(Object.assign({}, f, { betrag, meinAnteil: fkAnteil(f) || 100 }));
      zus = monatlich ? `Wird jeden Monat am ${f.tag}. abgebucht: ${R.euro(eigen)}.`
        : `Wird am ${f.tag}. abgebucht: ${aktiv.map((m) => f.wieOft === 'jaehrlich' ? R.MONATE_LANG[m - 1] : R.MONATE_KURZ[m - 1]).join(', ')}. ${R.ruecklage(z.daten) ? 'Bezahlt aus dem Rücklagenkonto' : 'Zählt im Monat der Abbuchung voll'}, auf den Monat gerechnet ≈ ${R.euro(Math.round(R.monatsAnteil(Object.assign({}, f, { betrag, meinAnteil: fkAnteil(f) || 100 })) * 100) / 100)}.`;
    } else zus = 'Trage einen Betrag ein.';
    if (f.unbekannt) zus = `Betrag noch unbekannt. ${offenHinweis(f, true)}`;
    if (f.pauseVon && f.pauseBis && f.pauseBis >= f.pauseVon) zus += ` Pause ${monatJahr(f.pauseVon, true)} bis ${monatJahr(f.pauseBis, true)}: in diesen Monaten wird nichts abgebucht.`;
    const mehr = eb.mehr ? `<section class="karte">
        <button class="schalter" role="switch" aria-checked="${!!f.abo}" data-a="fk-abo"><span class="t">Ist ein Abo<br><span class="klein">Abos stehen gesammelt und lassen sich kündigen</span></span><span class="spur"></span></button>
        <div class="feld"><label for="fk-anteil">Davon zahlst du selbst (€) – leer = alles</label><input id="fk-anteil" class="eingabe" inputmode="decimal" data-feld="meinText" data-neu-zeichnen="1" value="${esc(f.meinText || '')}" placeholder="z. B. 525"></div>
        <div data-geteilt>${geteiltFelder(f)}</div>
        <div class="feld"><label for="fk-konto">Abgebucht von Konto (optional)</label><input id="fk-konto" class="eingabe" data-feld="konto" value="${esc(f.konto || '')}" placeholder="z. B. Girokonto ••4417"></div>
        ${f.abo ? `<div class="label">Wofür ist das Abo?</div><div class="wahl drei">${Object.entries(R.ABO_ZWECK).map(([k, t]) => wahlKnopf('fk-zweck', k, t, f.zweck === k)).join('')}</div>` : ''}
        <div class="label">Pausieren (z. B. Audible 3 Monate)</div>
        <div class="zwei"><div class="feld"><label for="fk-pv">Pause ab Monat</label><input id="fk-pv" class="eingabe" type="month" data-feld="pauseVon" value="${esc(f.pauseVon || '')}"></div><div class="feld"><label for="fk-pb">bis einschließlich</label><input id="fk-pb" class="eingabe" type="month" data-feld="pauseBis" value="${esc(f.pauseBis || '')}"></div></div>
        <div class="zwei"><button class="knopf leise" data-a="fk-pause3">3 Monate ab jetzt</button>${f.pauseVon || f.pauseBis ? '<button class="knopf leise" data-a="fk-pause-weg">Keine Pause</button>' : ''}</div>
        <div class="feld"><label for="fk-ende">Endet am (z. B. gekündigt zum)</label><input id="fk-ende" class="eingabe" type="date" data-feld="endetAm" value="${esc(f.endetAm || '')}"></div>
        <div class="feld"><label for="fk-frist">Kündigungsfrist</label><select id="fk-frist" class="eingabe" data-feld="kuendigungsfrist">${[['', 'keine / weiß nicht'], ['2w', '2 Wochen'], ['1m', '1 Monat'], ['3m', '3 Monate']].map(([w, t]) => `<option value="${w}" ${(f.kuendigungsfrist || '') === w ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      </section>` : '';
    const leistungen = istVersicherung(f) ? `<section class="karte"><div class="feld"><label for="fk-leistungen">Leistungen (eine pro Zeile)</label><textarea id="fk-leistungen" class="eingabe" rows="4" data-feld="leistungenText" placeholder="z. B. Schlüsselverlust bis 20.000 €&#10;– Glasbruch nicht dabei">${esc(f.leistungenText || '')}</textarea></div><p class="hinweistext">Was der Vertrag zahlt. Eine Zeile mit „–“ am Anfang heißt: nicht dabei.</p></section>` : '';
    return seite(eb.id ? (f.abo ? 'Abo bearbeiten' : 'Fixkosten bearbeiten') : (f.abo ? 'Neues Abo' : 'Neue Fixkosten'), `
      <section class="karte">
        <div class="feld"><label for="fk-name">Name</label><input id="fk-name" class="eingabe" data-feld="name" value="${esc(f.name)}" placeholder="${f.abo ? 'z. B. Netflix' : 'z. B. Kfz-Versicherung'}" autocomplete="off"></div>
        <div class="zwei">
          <div class="feld"><label for="fk-betrag">${(() => { const fk = eb.id && z.daten.fixkosten.find((x) => x.id === eb.id); const p = fk && R.geplanteAenderung(fk, heuteYm()); return p ? 'Betrag ab ' + esc(monatJahr(p.ab, true)) : 'Betrag'; })()}</label>${f.unbekannt ? offenFeldAus : `<input id="fk-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" data-neu-zeichnen="1" value="${esc(f.betragText)}" placeholder="0 €">`}</div>
          <div class="feld"><span class="label">Kategorie</span><button class="eingabe" style="display:flex;align-items:center;gap:8px;text-align:left" data-a="fk-kategorie"><i class="punkt" style="background:${kat ? kat.farbe : '#888'}"></i>${esc(kat ? kat.name : 'wählen')}</button></div>
        </div>
        ${f.unbekannt ? offenKasten(f, true) : OFFEN_LINK}
        <div data-giltab>${giltAbHtml(eb)}</div>
        ${betragVerlaufHtml(eb)}
      </section>
      <section class="karte">
        <div class="label">Wie oft wird abgebucht?</div>
        <div class="wahl zwei-sp">${rhythmen}</div>
        <div class="label">An welchem Tag?</div>
        <div class="stepper"><button class="knopf rund" data-a="fk-tag" data-wert="-1" aria-label="Tag früher">−</button><button class="wert" data-a="tag-wahl" aria-label="Tag wählen">am ${f.tag}.</button><button class="knopf rund" data-a="fk-tag" data-wert="1" aria-label="Tag später">+</button></div>
        ${monatlich ? '' : `<div class="label">${f.wieOft === 'jaehrlich' ? 'In welchem Monat?' : 'Ab welchem Monat? (die anderen folgen)'}</div><div class="wahl sechs">${monate}</div>`}
      </section>
      <section class="zusammenfassung" aria-live="polite" data-zusammenfassung>${esc(zus)}</section>
      <button class="mehr-knopf" data-a="mehr" aria-expanded="${!!eb.mehr}">${eb.mehr ? ICON.hoch + ' Weniger' : ICON.runter + ' Mehr: Abo, Anteil, Ende, Kündigung'}</button>
      ${mehr}
      ${leistungen}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="abstand"></div>
      <div class="knopfreihe">${eb.id ? '<button class="knopf leise" data-a="fk-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="fk-speichern">Speichern</button></div>`);
  },

  'kategorie-wahl': (eb, i) => {
    const unter = z.ebenen[i - 1];
    const liste = fixKats().map((k) => `<button class="knopf voll" style="justify-content:flex-start" data-a="kategorie-gewaehlt" data-wert="${esc(k.id)}" aria-pressed="${unter && unter.entwurf.kategorieId === k.id}"><i class="punkt" style="background:${k.farbe}"></i>${esc(mitEmoji(k) + k.name)}</button>`).join('');
    return sheet(`<h2>Kategorie</h2>${liste}<button class="knopf akzent" data-a="kategorie-neu">${ICON.plus} Neue Kategorie</button>`, 'Kategorie wählen');
  },

  konsumende: (eb) => {
    const kr = R.konsumRest(z.daten, heute()); const kk = R.konsumKonto(z.daten);
    if (!kr || !kk) return sheet('<h2>Konsum</h2><p class="hinweistext">Hier ist nichts mehr offen.</p><button class="knopf haupt" data-a="schliessen">Schließen</button>', 'Konsum');
    const name = monatsName(kr.monat); const jetzt = monatsName(heuteYm());
    if (kr.rest < 0) return sheet(`<h2>Konsum ${esc(name)}</h2>
      <div class="grosszahl" style="font-size:var(--t-zahl-xl)"><span class="minus-zahl">− ${R.euroRund(-kr.rest)}</span> <span style="font-size:var(--t-titel-karte);color:var(--gedaempft)">überzogen</span></div>
      <p class="hinweistext">So viel fehlte am ${esc(kurzDatum(kr.bis))} auf dem ${esc(kk.name)}.</p>
      <div class="me-wahl"><button data-a="ke-ausgleich">Vom Eingangskonto ausgleichen</button><button data-a="ke-lassen">So lassen</button></div>
      <p class="hinweistext">Ausgleichen = Übertrag von ${R.euro(-kr.rest)} aufs ${esc(kk.name)}. „Bleibt übrig“ im ${esc(jetzt)} sinkt um den Betrag. So lassen = es fehlt im neuen Monat auf dem Konsumkonto.</p>
      <div class="knopfreihe"><button class="knopf leise breit" data-a="schliessen">Später</button></div>`, 'Konsum Monatsende');
    const spar = R.sparratenNormal(z.daten);
    return sheet(`<h2>Konsum ${esc(name)}</h2>
      <div class="grosszahl" style="font-size:var(--t-zahl-xl)">${R.euroRund(kr.rest)} <span style="font-size:var(--t-titel-karte);color:var(--gedaempft)">übrig</span></div>
      <p class="hinweistext">So viel war am ${esc(kurzDatum(kr.bis))} noch auf dem ${esc(kk.name)}.</p>
      <div class="feld"><label for="ke-betrag">Betrag, der wegkommt</label><input id="ke-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(eb.entwurf.betragText)}"></div>
      <div class="label">Was passiert damit?</div>
      <div class="me-wahl">
        <button data-a="ke-lassen">Bleibt drauf</button>
        <button data-a="ke-zurueck">Zurück aufs Eingangskonto</button>
        ${spar.map((sp) => `<button data-a="ke-spar" data-wert="${esc(sp.id)}">Aufs ${esc(sp.name)}</button>`).join('')}
      </div>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <p class="hinweistext">Zurück aufs Eingangskonto: „Bleibt übrig“ im ${esc(jetzt)} steigt. Aufs Sparkonto: „Bleibt übrig“ ändert sich nicht, das Geld wandert nur von einem deiner Konten zum anderen. Ein Teil geht auch: Betrag ändern, der Rest bleibt drauf.</p>
      <div class="knopfreihe"><button class="knopf leise breit" data-a="schliessen">Später</button></div>`, 'Konsum Monatsende');
  },
  schuld: (eb) => {
    const e = eb.entwurf;
    const x = eb.id && (z.daten.schulden || []).find((y) => y.id === eb.id);
    const verlauf = x ? [{ datum: x.datum, betrag: x.betrag, art: 'start' }].concat((x.bewegungen || []).map((b) => b)).sort((a, b) => ((a.datum || '') < (b.datum || '') ? -1 : 1)) : [];
    const vz = verlauf.map((b) => `<div class="bv-zeile"><span>${b.datum ? esc(new Date(b.datum + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })) : '–'} · ${b.art === 'start' ? 'geliehen' : b.art === 'dazu' ? 'mehr geliehen' : 'zurückgezahlt'}</span><span class="r-knopf"><b class="${b.art === 'zurueck' ? 'plus-zahl' : 'minus-zahl'}">${b.art === 'zurueck' ? '+' : '−'} ${R.euro(b.betrag)}</b>${b.id ? `<button class="knopf klein rund leise" style="width:36px" data-a="schuld-bew-weg" data-wert="${esc(b.id)}" aria-label="Eintrag löschen">${ICON.x}</button>` : ''}</span></div>`).join('');
    return sheet(`<h2>${x ? esc(x.name) : 'Schulden eintragen'}</h2>
      ${x ? `<div class="grosszahl" style="font-size:var(--t-zahl-l)">${R.schuldOffen(x) > 0.004 ? `<span class="minus-zahl">− ${R.euro(R.schuldOffen(x))}</span> <span style="font-size:var(--t-titel-karte);color:var(--gedaempft)">offen</span>` : '✓ erledigt'}</div>
        <div class="zwei"><button class="knopf haupt" data-a="schuld-zahlung" data-wert="zurueck">Zurückzahlen</button><button class="knopf" data-a="schuld-zahlung" data-wert="dazu">Mehr geliehen</button></div>
        <div class="bv"><div class="label">Verlauf</div>${vz}</div>` : ''}
      <div class="feld"><label for="sc-name">Bei wem?</label><input id="sc-name" class="eingabe" data-feld="name" value="${esc(e.name)}" placeholder="z. B. Name oder Ratenkauf"></div>
      <div class="zwei">
        <div class="feld"><label for="sc-betrag">${x ? 'Ursprünglich geliehen' : 'Betrag'}</label><input id="sc-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}" placeholder="0 €"></div>
        <div class="feld"><label for="sc-datum">Seit</label><input id="sc-datum" class="eingabe" type="date" data-feld="datum" value="${esc(e.datum || '')}"></div>
      </div>
      <div class="feld"><label for="sc-notiz">Notiz (optional)</label><input id="sc-notiz" class="eingabe" data-feld="notiz" value="${esc(e.notiz || '')}" placeholder="z. B. für das Auto"></div>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <p class="hinweistext">Zählt nicht in „Bleibt übrig“. Nur für deinen Überblick.</p>
      <div class="knopfreihe">${x ? '<button class="knopf leise" data-a="schuld-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="schuld-speichern">Speichern</button></div>`, 'Schulden');
  },
  'schuld-zahlung': (eb) => {
    const x = (z.daten.schulden || []).find((y) => y.id === eb.id);
    const zurueck = eb.artZ === 'zurueck';
    return sheet(`<h2>${zurueck ? 'Zurückzahlen' : 'Mehr geliehen'} · ${esc(x ? x.name : '')}</h2>
      <div class="betrag-gross ${zurueck ? 'plus' : 'minus'}"><span>${zurueck ? '↩' : '−'}</span><input id="sz-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(eb.betragText)}" placeholder="0" aria-label="Betrag in Euro"><span>€</span></div>
      ${zurueck && x ? `<div class="chips"><button class="chip" data-a="sz-alles">Alles: ${esc(R.euro(R.schuldOffen(x)))}</button></div>` : ''}
      <div class="feld"><label for="sz-datum">Datum</label><input id="sz-datum" class="eingabe" type="date" data-feld="datum" value="${esc(eb.datum)}"></div>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <p class="hinweistext">Ändert „Bleibt übrig“ nicht – nur den offenen Betrag hier.</p>
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="sz-speichern">${zurueck ? 'Rückzahlung eintragen' : 'Eintragen'}</button></div>`, 'Schulden');
  },
  'tag-wahl': (eb, i) => {
    const unter = z.ebenen[i - 1];
    const tage = Array.from({ length: 31 }, (_, k) => wahlKnopf('tag-gewaehlt', k + 1, String(k + 1), unter.entwurf.tag === k + 1)).join('');
    return sheet(`<h2>An welchem Tag?</h2><div class="wahl sieben">${tage}</div><p class="hinweistext">Gibt es den Tag in einem Monat nicht (z. B. 31.), zählt der letzte Tag des Monats.</p>`, 'Tag wählen');
  },

  kategorie: (eb) => {
    const e = eb.entwurf;
    const inhalt = eb.nurFarbe ? '' : `<div class="feld"><label for="kn-name">Name</label><input id="kn-name" class="eingabe" data-feld="name" value="${esc(e.name)}" placeholder="z. B. Mobilität"></div>`;
    const emoji = eb.nurFarbe ? '' : `<div class="feld"><label for="kn-emoji">Emoji (optional)</label><div class="zwei" style="grid-template-columns:90px 1fr"><input id="kn-emoji" class="eingabe emoji-feld" data-feld="emoji" value="${esc(e.emoji || '')}" placeholder="🙂" maxlength="8"><span class="hinweistext" style="align-self:center">Eigenes Emoji über die Tastatur oder unten antippen</span></div>
      <div class="emoji-wahl">${EMOJIS.map((x) => `<button class="emoji-knopf" data-a="kn-emoji" data-wert="${x}" aria-pressed="${e.emoji === x}" aria-label="Emoji ${x}">${x}</button>`).join('')}<button class="emoji-knopf" data-a="kn-emoji" data-wert="" aria-label="Kein Emoji">${ICON.x}</button></div></div>`;
    const farben = `<div class="label">Farbe der Karte</div><div class="farb-wahl">${FARBEN.map((c) => `<button class="farb-knopf" data-a="kn-farbe" data-wert="${c}" aria-pressed="${e.farbe === c}" aria-label="Farbe ${c}" style="--f:${c}"></button>`).join('')}</div>
      <div class="vorschau" style="--kat:${e.farbe}">${e.emoji ? `<span class="kat-zeichen">${esc(e.emoji)}</span>` : '<i class="kat-farbe"></i>'}<b>${esc(e.name || 'Vorschau')}</b></div>`;
    const loeschen = eb.id && !eb.nurFarbe ? '<button class="knopf leise" data-a="kn-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>';
    return sheet(`<h2>${eb.nurFarbe ? 'Budgets' : eb.id ? 'Kategorie bearbeiten' : 'Neue Kategorie'}</h2>${inhalt}${emoji}${farben}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${loeschen}<button class="knopf haupt breit" data-a="kn-speichern">${eb.id || eb.nurFarbe ? 'Speichern' : 'Anlegen'}</button></div>`, 'Kategorie');
  },

  budget: (eb) => {
    const b = eb.entwurf;
    const moegliche = [-10, -5, 5, 10, 20, 50];
    const schritte = moegliche.map((w) => wahlKnopf('bu-schritt', w, (w > 0 ? '+ ' : '− ') + Math.abs(w), b.schritte.includes(w))).join('');
    const chips = b.chips.map((c, k) => `<button class="chip" data-a="bu-chip-weg" data-wert="${k}" aria-label="${esc(c)} entfernen">${esc(c)} <span class="x">${ICON.x}</span></button>`).join('');
    const ausgegeben = eb.id ? R.ausgegebenIm(z.daten, heuteYm(), eb.id) : 0;
    return seite(eb.id ? 'Budget bearbeiten' : 'Neues Budget', `
      <section class="karte">
        <div class="feld"><label for="bu-name">Name</label><input id="bu-name" class="eingabe" data-feld="name" value="${esc(b.name)}" placeholder="z. B. Drogerie"></div>
        <div class="feld"><label for="bu-emoji">Emoji (optional, erscheint auch im Widget)</label><input id="bu-emoji" class="eingabe emoji-feld" data-feld="emoji" value="${esc(b.emoji || '')}" placeholder="🙂" maxlength="8"></div>
        <div class="emoji-wahl">${EMOJIS.map((x) => `<button class="emoji-knopf" data-a="bu-emoji" data-wert="${x}" aria-pressed="${b.emoji === x}" aria-label="Emoji ${x}">${x}</button>`).join('')}</div>
        <div class="feld"><label for="bu-betrag">Budget pro Monat</label><input id="bu-betrag" class="eingabe" inputmode="decimal" data-feld="budgetText" value="${esc(b.budgetText)}" placeholder="0 € = ohne Budget"></div>
        ${eb.id ? `<div class="klein">Im ${esc(monatsName(heuteYm()))} schon ausgegeben: ${rausSatz(ausgegeben)}</div>` : ''}
        ${R.konsumKonto(z.daten) ? `<button class="schalter" role="switch" aria-checked="${!!b.konsum}" data-a="bu-konsum"><span class="t">Vom ${esc(R.konsumKonto(z.daten).name)} bezahlt<br><span class="klein">zählt dann nicht in „Bleibt übrig“</span></span><span class="spur"></span></button>` : ''}
      </section>
      <section class="karte">
        <div class="label">Knöpfe im Widget (bis zu 3)</div>
        <div class="wahl sechs" style="grid-template-columns:repeat(3,minmax(0,1fr))">${schritte}</div>
        <p class="hinweistext">So viel bucht ein Tipp im Widget. Jedes Widget kann eigene Knöpfe haben: Widget lange drücken → bearbeiten. Genaue Beträge: ＋ in der App oder auf den Betrag im Widget tippen.</p>
      </section>
      <section class="karte">
        <div class="label">Nach dem Buchen fragen</div>
        <div class="wahl zwei-sp">${wahlKnopf('bu-frage', 'Wo?', 'Wo?', b.frage === 'Wo?')}${wahlKnopf('bu-frage', 'Wofür?', 'Wofür?', b.frage === 'Wofür?')}</div>
        <div class="chips">${chips || '<span class="klein">Noch keine Auswahl.</span>'}</div>
        <div class="zwei" style="grid-template-columns:1fr auto"><input class="eingabe" data-feld="neuerChip" value="${esc(b.neuerChip || '')}" placeholder="${b.frage === 'Wo?' ? 'z. B. Edeka' : 'z. B. Geschenke'}" aria-label="Neue Auswahl"><button class="knopf" data-a="bu-chip-dazu">Dazu</button></div>
        <p class="hinweistext">Im Widget erscheinen bis zu 4 davon zum Antippen.</p>
      </section>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="abstand"></div>
      <div class="knopfreihe">${eb.id ? '<button class="knopf leise" data-a="bu-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="bu-speichern">Speichern</button></div>`);
  },

  gehalt: (eb) => {
    const g = gehalt();
    const s = eb.monat;
    const w = R.einnahmeIm(g, s);
    return sheet(`<h2>${esc(g.name)} im ${esc(monatsName(s))}</h2>
      <div class="feld"><label for="ge-ist">Was kam an?</label><input id="ge-ist" class="eingabe" inputmode="decimal" data-feld="istText" value="${esc(eb.istText)}" placeholder="z. B. ${esc(R.euro(w.schaetzung, false))}"></div>
      <p class="hinweistext">Geschätzt: <b>${R.euro(w.schaetzung)}</b>. Leer lassen: Die App rechnet mit der Schätzung. Einzutragen ist das Netto, also was auf dem Konto ankommt.</p>
      ${(() => {
        const x = DI.gehaltSchaetzung(z.daten, s);
        if (!x) return `<button class="knopf leise" data-a="dienste">📅 Gehalt aus den Diensten schätzen lassen</button>`;
        const st = x.stunden; const mon = monatsName(st.monat);
        const woher = st.quelle === 'abrechnung' ? `Monatsübersicht ${mon} (abgerechnet)` : st.quelle === 'dienste' ? `Dienste im ${mon}` : `Durchschnitt – für ${mon} sind keine Dienste eingetragen`;
        return `<div class="lern-box schaetz-box"><span>Aus den Diensten: <b>≈ ${R.euroRund(x.netto)}</b> · Zuschläge ≈ ${R.euroRund(x.zuschlaege)} brutto<br><small>${esc(woher)}${st.quelle !== 'schnitt' ? ` · Nacht ${std(st.nacht)} · Sonntag ${std(st.sonntag)} · Feiertag ${std((st.feiertag || 0) + (st.vorfest || 0))} Std.` : ''}</small></span><button class="knopf klein akzent" data-a="dienste" data-monat="${st.monat}">Dienste</button></div>`;
      })()}
      <div class="feld"><label for="ge-schaetzung">${DI.schaetzenAn(z.daten) ? 'Feste Schätzung (gilt, wenn die Dienst-Schätzung aus ist)' : 'Schätzung pro Monat'}</label><input id="ge-schaetzung" class="eingabe" inputmode="decimal" data-feld="schaetzungText" value="${esc(eb.schaetzungText)}"></div>
      <button class="knopf leise gr-start" data-a="gehaltsrechner" data-monat="${s}">🧮 Schätzung mit dem DRK-Gehaltsrechner ausrechnen</button>
      <div class="zwei"><button class="knopf leise" data-a="ds-abr">📄 Abrechnung einlesen</button><button class="knopf leise" data-a="ds-pdf">📄 Monatsübersicht</button></div>
      ${(() => { const st = lernHinweis(g); return st && Math.abs(st.schnitt - zahl(eb.schaetzungText)) >= 1 ? `<div class="lern-box"><span>Deine letzten 3 Monate: <b>Ø ${R.euroRund(st.schnitt)}</b> (${R.euroRund(st.min)}–${R.euroRund(st.max)})</span><button class="knopf klein akzent" data-a="ge-schnitt">Als Schätzung übernehmen</button></div>` : ''; })()}
      <div class="feld"><span class="label">Kommt an</span><div class="wahl zwei-sp">${wahlKnopf('ge-ankunft', 'Monatsende', 'am Monatsende', g.kommtAn !== 'Tag')}${wahlKnopf('ge-ankunft', 'Tag', 'an einem Tag', g.kommtAn === 'Tag')}</div></div>
      ${g.kommtAn === 'Tag' ? `<div class="feld"><label for="ge-tag">Am Tag</label><input id="ge-tag" class="eingabe" inputmode="numeric" data-feld="tagText" value="${esc(eb.tagText)}"></div>` : ''}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="ge-speichern">Speichern</button></div>`, 'Gehalt');
  },

  offene: () => {
    const liste = R.offeneListe(z.daten);
    const s = heuteYm();
    const mo = R.mitOffenem(z.daten, s);
    const zeile = (x) => {
      const o = x.eintrag.offen; const sp = R.offenSpanne(o);
      return `<div class="of-zeile"><button class="of-inhalt" data-a="of-oeffnen" data-typ="${x.typ}" data-id="${esc(x.id)}" aria-label="${esc(x.name)} bearbeiten">
          <span class="n">${esc(x.name)}</span><small>${esc([x.art, x.wann].filter(Boolean).join(' · '))}</small>
          <span class="of-wert ${o.zaehlt ? (x.kosten ? 'minus-zahl' : 'plus-zahl') : ''}">? ${esc(R.offenText(o))}${o.zaehlt && sp.hat ? ` · gerechnet mit ${R.euro(x.kosten ? sp.bis : sp.von)}` : ''}</span></button>
        <button class="schalter of-schalter" role="switch" aria-checked="${!!o.zaehlt}" data-a="of-um" data-typ="${x.typ}" data-id="${esc(x.id)}" data-name="${esc(x.name)}" aria-label="${esc(x.name)} mitrechnen"><span class="t klein">${o.zaehlt ? 'zählt mit' : 'zählt nicht'}</span><span class="spur"></span></button></div>`;
    };
    const kopf = mo ? `<section class="karte of-kopf"><div class="label">${esc(monatsName(s))}</div>
        <div class="gr-zeile"><span>Frei (so wie jetzt gerechnet)</span><b>${mo.frei < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(mo.frei))}</b></div>
        <div class="gr-zeile"><span>Wenn alles Offene ungünstig ausgeht</span><b class="${mo.min < 0 ? 'minus-zahl' : ''}">${mo.min < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(mo.min))}</b></div>
        <div class="gr-zeile"><span>Wenn alles Offene günstig ausgeht</span><b>${mo.max < 0 ? '− ' : '≈ '}${R.euroRund(Math.abs(mo.max))}</b></div>
        ${mo.ohne ? `<p class="hinweistext gr-mini">${mo.ohne === 1 ? '1 Eintrag hat' : mo.ohne + ' Einträge haben'} keine Schätzung und ${mo.ohne === 1 ? 'ist' : 'sind'} hier nicht enthalten.</p>` : ''}
        <div class="zwei"><button class="knopf klein" data-a="of-alle" data-wert="1">Alle mitrechnen</button><button class="knopf klein" data-a="of-alle" data-wert="0">Keinen mitrechnen</button></div></section>` : '';
    return seite('Offene Beträge', `
      <p class="hinweistext">Beträge, die du noch nicht kennst. Pro Eintrag entscheidest du: <b>Mitrechnen</b> (vorsichtig mit der Schätzung) oder <b>nicht mitrechnen</b> (bleibt nur zur Übersicht). Eintrag antippen, um den echten Betrag nachzutragen.</p>
      ${liste.length ? kopf + `<section class="karte liste of-liste">${liste.map(zeile).join('')}</section>` : '<section class="karte"><div class="leerzustand">Keine offenen Beträge.<br>Wenn du einen Betrag noch nicht kennst, tippe beim Eintragen auf „? Betrag unbekannt“.</div></section>'}
      <p class="hinweistext">„? Betrag unbekannt“ gibt es bei Fixkosten und Abos, Ausgaben (＋), Weiteren Einnahmen und beim Übertrag jeden Monat (Konto). Geplante Ausgaben haben schon „von–bis“ und zählen nie zu „Bleibt übrig“.</p>`);
  },

  zinseszins: (eb) => seite('Zinseszins-Rechner', `
      <section class="karte">
        <div class="zwei"><div class="feld"><label for="zz-start">Startbetrag (€)</label><input id="zz-start" class="eingabe" inputmode="decimal" data-feld="start" value="${esc(eb.start)}" placeholder="0"></div>
        <div class="feld"><label for="zz-rate">Jeden Monat dazu (€)</label><input id="zz-rate" class="eingabe" inputmode="decimal" data-feld="rate" value="${esc(eb.rate)}" placeholder="z. B. 100"></div></div>
        <div class="zwei"><div class="feld"><label for="zz-zins">Zins pro Jahr (%)</label><input id="zz-zins" class="eingabe" inputmode="decimal" data-feld="zins" value="${esc(eb.zins)}"></div>
        <div class="feld"><label for="zz-jahre">Jahre</label><input id="zz-jahre" class="eingabe" inputmode="numeric" data-feld="jahre" value="${esc(eb.jahre)}"></div></div>
      </section>
      <div id="zz-ergebnis">${zzErgebnis(eb)}</div>
      <p class="hinweistext">Gerechnet mit monatlicher Gutschrift (Zins ÷ 12), ohne Steuern, Kosten und Inflation. Bei ETFs schwankt der Ertrag – der Zins ist dann nur ein angenommener Durchschnitt, keine Zusage. Keine Finanzberatung.</p>`),
  gehaltsrechner: (eb) => {
    const e = eb.entwurf;
    const r = DRK.gehaltRechnen(grEingaben(e), eb.monat);
    const stufen = DRK.stufen(e.eg, eb.monat);
    const feld = (id, label, f, platz, extra = '') => `<div class="feld"><label for="${id}">${label}</label><input id="${id}" class="eingabe" inputmode="decimal" data-feld="${f}" value="${esc(e[f] ?? '')}" placeholder="${esc(platz)}" ${extra}></div>`;
    // Feld mit „? unbekannt“: dann zwei Felder von/bis (v25)
    const feldO = (id, label, f, platz) => e[f + 'Offen']
      ? `<div class="feld"><div class="gr-feldkopf"><span class="label">${label}</span><button class="gr-frage" data-a="gr-offen" data-feld="${f}">Wert eintragen</button></div><div class="zwei"><input id="${id}" class="eingabe" inputmode="decimal" data-feld="${f}Von" value="${esc(e[f + 'Von'] ?? '')}" placeholder="ungefähr von" aria-label="${label} von"><input class="eingabe" inputmode="decimal" data-feld="${f}Bis" value="${esc(e[f + 'Bis'] ?? '')}" placeholder="bis" aria-label="${label} bis"></div></div>`
      : `<div class="feld"><div class="gr-feldkopf"><label for="${id}">${label}</label><button class="gr-frage" data-a="gr-offen" data-feld="${f}">? unbekannt</button></div><input id="${id}" class="eingabe" inputmode="decimal" data-feld="${f}" value="${esc(e[f] ?? '')}" placeholder="${esc(platz)}"></div>`;
    const schalter = (f, titel, unter) => `<button class="schalter" role="switch" aria-checked="${!!e[f]}" data-a="gr-schalter" data-feld="${f}"><span class="t">${titel}<br><span class="klein">${unter}</span></span><span class="spur"></span></button>`;
    const wahl = (f, liste) => liste.map(([w, t]) => `<button data-a="gr-wahl" data-feld="${f}" data-wert="${esc(w)}" aria-pressed="${String(e[f]) === String(w)}">${esc(t)}</button>`).join('');
    return seite('Gehaltsrechner', `
      <p class="hinweistext">Schätzung nach dem DRK-Reformtarifvertrag (Tabelle ab ${esc(r.tarif)}) und der Lohnsteuer 2026. Keine Lohnabrechnung – vergleiche das Ergebnis mit deiner echten Abrechnung.</p>
      <section class="karte gr-karte">
        <div class="label">Tarif</div>
        <div class="feld"><label for="gr-eg">Entgeltgruppe</label><select id="gr-eg" class="eingabe" data-feld="eg" data-ganz="1">${DRK.GRUPPEN.map((g) => `<option value="${g}" ${e.eg === g ? 'selected' : ''}>E ${g}${g === '9c' ? ' (Notfallsanitäter)' : ''}</option>`).join('')}</select></div>
        <div class="feld"><span class="label">Stufe</span><div class="wahl sechs">${wahl('stufe', stufen.map((x) => [x, String(x)]))}</div></div>
        <div class="feld"><span class="label">Vollzeit pro Woche</span><div class="wahl zwei-sp">${wahl('vz', [['38,5', '38,5 Std. Rettungsdienst'], ['39', '39 Std. sonst']])}</div></div>
        ${feld('gr-tz', 'Teilzeit in % (leer = Vollzeit)', 'tz', '100')}
      </section>
      <section class="karte gr-karte">
        <div class="label">Zulagen jeden Monat</div>
        ${schalter('schicht', `Schichtzulage · ${R.euro(DRK.SCHICHTZULAGE)}`, 'bei ständiger Schichtarbeit (§ 14 Abs. 7) · in Teilzeit anteilig')}
        ${schalter('praxis', `Praxisanleitung · ${R.euro(DRK.PRAXISANLEITUNG)}`, '§ 23 a Abs. 1 – mit deiner Abrechnung vergleichen')}
        ${feld('gr-dienst', `Schichten mit Dienstpauschale im Monat (${R.euro(DRK.DIENSTPAUSCHALE)} je Schicht, § 23 b)`, 'dienstText', 'z. B. 12 – nur bei verlängerter Arbeitszeit')}
        ${feldO('gr-besitz', 'Besitzstand (€, falls auf der Abrechnung)', 'besitzText', 'z. B. 0')}
        ${feldO('gr-zulage', 'Weitere Zulagen (€)', 'zulageText', 'z. B. 98,12')}
      </section>
      <section class="karte gr-karte">
        <div class="label">Zeitzuschläge · Stunden im Monat (Durchschnitt)</div>
        ${feldO('gr-nacht', 'Nacht (20–6 Uhr)', 'nachtText', 'z. B. 40')}
        ${feldO('gr-sonntag', 'Sonntag', 'sonntagText', 'z. B. 24')}
        ${feldO('gr-feiertag', 'Feiertag', 'feiertagText', 'z. B. 0')}
        ${(() => { const ms = [-2, -1, 0, 1].map((i) => R.ymPlus(heuteYm(), i)).filter((m) => DI.stundenFuer(z.daten, m).quelle !== 'schnitt'); return ms.length ? `<div class="label">Aus deinen Diensten übernehmen</div><div class="chips">${ms.map((m) => `<button class="chip" data-a="gr-dienste" data-monat="${m}">${esc(monatJahr(m, true))}</button>`).join('')}</div>` : `<button class="knopf klein leise" data-a="dienste">📅 Stunden aus dem Dienstplan ausrechnen lassen</button>`; })()}
        <p class="hinweistext" id="gr-saetze">${grSaetze(eb, r)}</p>
      </section>
      <section class="karte gr-karte">
        <div class="label">Steuer und Versicherung</div>
        <div class="feld"><span class="label">Steuerklasse</span><div class="wahl sechs">${wahl('stkl', [[1, 'I'], [2, 'II'], [3, 'III'], [4, 'IV'], [5, 'V'], [6, 'VI']])}</div></div>
        <div class="feld"><span class="label">Kinder unter 25</span><div class="wahl sechs">${wahl('kinder', [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5+']])}</div></div>
        ${feld('gr-zkf', 'Kinderfreibeträge (laut Abrechnung, z. B. 0,5)', 'zkfText', '0')}
        ${grZahl(e.kinder) > 0 ? '' : schalter('ab23', '23 Jahre oder älter', 'dann zahlst du ohne Kinder 0,6 % mehr Pflegeversicherung')}
        ${feld('gr-kvz', 'Zusatzbeitrag deiner Krankenkasse (%)', 'kvzText', '2,9 = Durchschnitt 2026')}
        <div class="feld"><span class="label">Kirchensteuer</span><div class="wahl drei">${wahl('kirche', [[0, 'keine'], [8, '8 % (BW, BY)'], [9, '9 %']])}</div></div>
        ${feld('gr-freibetrag', 'Steuerfreibetrag pro Monat (€, optional)', 'freibetragText', 'z. B. 0')}
        ${feldO('gr-abzug', 'Weitere Abzüge pro Monat (€)', 'abzugText', 'z. B. 0')}
      </section>
      <section class="karte gr-karte">
        <div class="label">Zusatzversorgung (ZVK / VBL)</div>
        <div class="zwei">${feld('gr-zvkan', 'Dein Eigenanteil (%)', 'zvkAnText', 'z. B. 0,55')}${feld('gr-zvkag', 'Umlage Arbeitgeber (%)', 'zvkAgText', 'z. B. 5,75')}</div>
        <p class="hinweistext">Beides steht auf deiner Abrechnung: Eigenanteil = „AN-Anteil ZVK“ ÷ „ZVK-Brutto“, Umlage = Prozentsatz bei „Allg. Uml. ZVK“. Die Umlage zahlt dein Arbeitgeber, sie erhöht aber deine Beiträge zur Sozialversicherung (§ 1 Abs. 1 Satz 3 und 4 SvEV). Leer = ohne Zusatzversorgung gerechnet.</p>
      </section>
      <section class="karte gr-ergebnis" id="gr-ergebnis" aria-live="polite">${grErgebnisHtml(eb)}</section>
<button class="knopf leise" data-a="quellen">Woher kommen die Zahlen? Rechenweg und Fundstellen</button>
      <div class="knopfreihe"><button class="knopf leise" data-a="gr-merken">Merken</button><button class="knopf haupt breit" id="gr-uebernehmen" data-a="gr-uebernehmen" data-wert="${r.netto}">≈ ${R.euroRund(r.netto)} als Gehalt übernehmen</button></div>`);
  },

  sparkonto: (eb) => {
    const sp = eb.entwurf;
    const extern = sp.art === 'extern';
    const konsum = sp.art === 'konsum';
    const kk = R.konsumKonto(z.daten);
    // v31: nur ein Konsumkonto
    const konsumWahl = !kk || kk.id === eb.id;
    const namen = KONTO_NAMEN[konsum ? 'konsum' : extern ? 'extern' : 'sparen'].map((n) => `<button class="chip" data-a="sp-name" data-wert="${esc(n)}" aria-pressed="${sp.name === n}">${esc(n)}</button>`).join('');
    const text = konsum ? 'Vom Eingangskonto geht jeden Monat ein fester Betrag hierher. Davon bezahlst du Tanken, Essen und Co. Diese Ausgaben zählen dann nicht mehr in „Bleibt übrig“ – dort zählt nur der Übertrag. Welche Kategorien dazugehören, wählst du auf der Seite „Konsum“.'
      : extern ? 'Zum Beispiel ein Gemeinschafts- oder Haushaltskonto: Das Geld wird dort ausgegeben. Es zählt wie eine Ausgabe, einen Stand verfolgt die App nicht.' : 'Sparen ist keine Ausgabe: Das Geld bleibt deins, der Stand wächst. Es wird nur von „Bleibt übrig“ abgezogen.';
    return sheet(`<h2>${eb.id ? esc(sp.name) : 'Konto anlegen'}</h2>
      <div class="label">Was ist das für ein Konto?</div>
      <div class="wahl ${konsumWahl ? 'drei' : 'zwei-sp'}">${wahlKnopf('sp-art', 'sparen', 'Sparen', !extern && !konsum)}${konsumWahl ? wahlKnopf('sp-art', 'konsum', 'Konsum', konsum) : ''}${wahlKnopf('sp-art', 'extern', 'Anderes Konto', extern)}</div>
      <p class="hinweistext">${text}</p>
      <div class="feld"><label for="sp-name">Name</label><input id="sp-name" class="eingabe" data-feld="name" value="${esc(sp.name)}" placeholder="eigener Name"></div>
      <div class="chips">${namen}</div>
      <div class="zwei">
        <div class="feld"><label for="sp-betrag">Übertrag jeden Monat</label>${sp.unbekannt ? offenFeldAus : `<input id="sp-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(sp.betragText)}" placeholder="0 = keiner">`}</div>
        <div class="feld"><label for="sp-tag">Am Tag</label><input id="sp-tag" class="eingabe" inputmode="numeric" data-feld="tagText" value="${esc(sp.tagText)}"></div>
      </div>
      ${sp.unbekannt ? offenKasten(sp, true) : OFFEN_LINK}
      ${konsum ? `<div class="feld"><label for="sp-stand">Stand heute</label><input id="sp-stand" class="eingabe" inputmode="decimal" data-feld="standText" value="${esc(sp.standText)}" placeholder="was jetzt drauf ist"></div>
      <p class="hinweistext">Ab jetzt rechnet die App selbst: + jeder Übertrag, − jede Konsum-Ausgabe. Stimmt der Stand nicht mehr, hier den echten eintragen.</p>` : ''}
      ${extern || konsum ? '' : `<div class="feld"><label for="sp-stand">Stand heute</label><input id="sp-stand" class="eingabe" inputmode="decimal" data-feld="standText" value="${esc(sp.standText)}"></div>
      <p class="hinweistext">Der Stand wächst mit jedem Übertrag. Stimmt er nicht mehr, hier den echten Stand eintragen.</p>
      <div class="zwei">
        <div class="feld"><label for="sp-ziel">Sparziel (€, optional)</label><input id="sp-ziel" class="eingabe" inputmode="decimal" data-feld="zielText" data-ziel="1" value="${esc(sp.zielText || '')}" placeholder="z. B. 5000"></div>
        <div class="feld"><label for="sp-zielbis">Bis wann? (optional)</label><input id="sp-zielbis" class="eingabe" type="month" data-feld="zielBis" data-ziel="1" min="${heuteYm()}" value="${esc(sp.zielBis || '')}"></div>
      </div>
      <p class="hinweistext" id="sz-hinweis" aria-live="polite">${esc(sparzielSatz(sparzielEntwurf(sp)))}</p>`}
      ${eb.id && !extern && !konsum ? toepfeHtml(eb.id) : ''}
      ${uebertragListe(eb.id)}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${eb.id ? '<button class="knopf leise" data-a="sp-loeschen">Löschen</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="sp-speichern">Speichern</button></div>`, 'Konto');
  },

  buchung: (eb) => {
    const b = z.daten.buchungen.find((x) => x.id === eb.id);
    if (!b) return '';
    const kat = R.kategorie(z.daten, eb.kategorieId || b.kategorieId);
    const chips = (kat && kat.chips ? kat.chips : []).map((c) => wahlKnopf('bh-ort', c, c, eb.ort === c, 'class="chip"')).join('');
    const d = new Date(b.zeit);
    const kats = budgetKats().map((k) => `<button class="chip" data-a="bh-kat" data-wert="${esc(k.id)}" aria-pressed="${(eb.kategorieId || b.kategorieId) === k.id}">${esc(mitEmoji(k) + k.name)}</button>`).join('');
    return sheet(`<h2>${esc(kat ? kat.name : '')} · ${esc(d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }))}, ${esc(b.zeit.slice(11, 16))}</h2>
      ${eb.unbekannt ? offenKasten(eb, true) : `<div class="feld"><label for="bh-betrag">${eb.geteilt ? 'Gesamtbetrag (was du bezahlt hast)' : 'Betrag'}</label><input id="bh-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" data-teilen="1" value="${esc(eb.betragText)}"></div>${OFFEN_LINK}`}
      <div class="label">Kategorie</div><div class="chips" id="bh-kats">${kats}</div>
      ${chips ? `<div class="label">${esc(kat.frage || 'Wo?')}</div><div class="chips">${chips}${wahlKnopf('bh-ort', '', 'ohne', !eb.ort, 'class="chip"')}</div>` : ''}
      <div class="feld"><label for="bh-notiz">Notiz (optional)</label><input id="bh-notiz" class="eingabe" data-feld="notiz" value="${esc(eb.notiz || '')}" placeholder="z. B. Geschenk für Lisa"></div>
      <div class="feld"><label for="bh-datum">Datum</label><input id="bh-datum" class="eingabe" type="date" data-feld="datum" max="${heute()}" value="${esc(eb.datum || b.zeit.slice(0, 10))}"></div>
      ${eb.unbekannt ? '' : teilenHtml(eb) + aufteilenHtml(eb, eb.kategorieId || b.kategorieId, eb.betragText) + tagsHtml(eb)}
      ${b.gesamt ? `<button class="schalter" role="switch" aria-checked="${!!eb.zurueckErhalten}" data-a="bh-zurueck"><span class="t">Rückzahlung bekommen<br><span class="klein">${esc((eb.teiltMit || '').trim() || b.teiltMit || 'Die andere Person')} hat dir ${R.euro((teilRechnung(eb) && teilRechnung(eb).rest) || Math.round((b.gesamt - b.betrag) * 100) / 100)} zurückgezahlt</span></span><span class="spur"></span></button>` : ''}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe"><button class="knopf leise" data-a="buchung-weg" data-id="${esc(b.id)}">Löschen</button><button class="knopf haupt breit" data-a="bh-speichern">Speichern</button></div>`, 'Buchung ändern');
  },

  wunsch: (eb) => {
    const w = eb.entwurf;
    const monate = Array.from({ length: 13 }, (_, i) => R.ymPlus(heuteYm(), i));
    const budgets = budgetKats();
    return sheet(`<h2>${eb.id ? 'Geplanter Kauf' : 'Kauf planen'}</h2>
      <p class="hinweistext">Noch nicht fest: Die App prüft nur, ob das Geld reicht, und warnt dich.</p>
      <div class="feld"><label for="wu-name">Was?</label><input id="wu-name" class="eingabe" data-feld="name" value="${esc(w.name)}" placeholder="z. B. 🛰️ Starlink"></div>
      <div class="feld"><label for="wu-preis">Preis (oder Spanne, z. B. 250–300)</label><input id="wu-preis" class="eingabe" inputmode="text" data-feld="preisText" value="${esc(w.preisText)}" placeholder="z. B. 300"></div>
      <div class="feld"><label for="wu-monat">Wann?</label><select id="wu-monat" class="eingabe" data-feld="monat"><option value="" ${!w.monat ? 'selected' : ''}>noch offen – App sagt, ab wann es geht</option>${monate.map((m) => `<option value="${m}" ${w.monat === m ? 'selected' : ''}>${R.MONATE_LANG[R.ymTeile(m).monat - 1]} ${R.ymTeile(m).jahr}</option>`).join('')}</select></div>
      <div class="feld"><label for="wu-quelle">Bezahlt aus</label><select id="wu-quelle" class="eingabe" data-feld="kategorieId"><option value="" ${!w.kategorieId ? 'selected' : ''}>Was übrig bleibt ()</option>${budgets.map((k) => `<option value="${esc(k.id)}" ${w.kategorieId === k.id ? 'selected' : ''}>Budget ${esc(mitEmoji(k) + k.name)}</option>`).join('')}</select></div>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      ${eb.id ? `<div class="knopfreihe"><button class="knopf leise" data-a="wu-loeschen">Löschen</button><button class="knopf" data-a="wu-gekauft">Gekauft</button><button class="knopf haupt" data-a="wu-speichern">Speichern</button></div>`
        : `<div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="wu-speichern">Planen</button></div>`}`, 'Potenzielle Ausgabe');
  },

  einnahme: (eb) => {
    const e = eb.entwurf;
    const monate = Array.from({ length: 13 }, (_, i) => R.ymPlus(heuteYm(), i));
    if (e.monat && !monate.includes(e.monat)) monate.unshift(e.monat);
    const monatOpt = (sel, leer) => (leer ? `<option value="" ${!sel ? 'selected' : ''}>${leer}</option>` : '') + monate.map((m) => `<option value="${m}" ${sel === m ? 'selected' : ''}>${R.MONATE_LANG[R.ymTeile(m).monat - 1]} ${R.ymTeile(m).jahr}</option>`).join('');
    const kannAnkommen = eb.id && e.status === 'geplant' && eb.monatAnsicht <= heuteYm();
    return sheet(`<h2>${eb.id ? 'Einnahme' : 'Weitere Einnahme'}</h2>
      <div class="feld"><label for="ei-name">Was?</label><input id="ei-name" class="eingabe" data-feld="name" value="${esc(e.name)}" placeholder="z. B. Nebenjob"></div>
      <div class="chips">${EINNAHME_VORSCHLAEGE.map((v) => `<button class="chip" data-a="ei-vorschlag" data-wert="${esc(v)}" aria-pressed="${e.name === v}">${esc(v)}</button>`).join('')}</div>
      ${e.unbekannt ? offenKasten(e, false) : `<div class="feld"><label for="ei-betrag">Betrag (oder Spanne, z. B. 200–300)</label><input id="ei-betrag" class="eingabe" data-feld="betragText" value="${esc(e.betragText)}" placeholder="z. B. 300"></div>${OFFEN_LINK}`}
      <div class="label">Wie oft?</div>
      <div class="wahl zwei-sp">${wahlKnopf('ei-wieoft', 'einmalig', 'einmalig', e.wieOft === 'einmalig')}${wahlKnopf('ei-wieoft', 'monatlich', 'jeden Monat', e.wieOft === 'monatlich')}</div>
      ${e.wieOft === 'einmalig'
        ? `<div class="feld"><label for="ei-monat">In welchem Monat?</label><select id="ei-monat" class="eingabe" data-feld="monat">${monatOpt(e.monat)}</select></div>`
        : `<div class="zwei"><div class="feld"><label for="ei-ab">Ab</label><select id="ei-ab" class="eingabe" data-feld="ab">${monatOpt(e.ab)}</select></div><div class="feld"><label for="ei-bis">Bis</label><select id="ei-bis" class="eingabe" data-feld="bis">${monatOpt(e.bis, 'offen')}</select></div></div>`}
      ${e.unbekannt ? '' : `<div class="label">Wie sicher?</div>
      <div class="wahl zwei-sp">${wahlKnopf('ei-status', 'fest', 'Fest – wird mitgerechnet', e.status !== 'geplant')}${wahlKnopf('ei-status', 'geplant', 'Nur geplant', e.status === 'geplant')}</div>
      <p class="hinweistext">${e.status === 'geplant' ? 'Wird erst mitgerechnet, wenn du „Kam an“ antippst. Bis dahin steht sie bei „Wenn die geplanten Einnahmen kommen“.' : 'Wird fest mit eingerechnet. Bei einer Spanne rechnet die App vorsichtig mit dem unteren Wert.'}</p>`}
      <button class="schalter" role="switch" aria-checked="${!!e.selbststaendig}" data-a="ei-selbst"><span class="t">Selbstständig / nebenberuflich<br><span class="klein">zählt zur Kleinunternehmergrenze</span></span><span class="spur"></span></button>
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      ${eb.id ? `<div class="knopfreihe"><button class="knopf leise" data-a="ei-loeschen">Löschen</button>${kannAnkommen ? '<button class="knopf" data-a="ei-angekommen">Kam an</button>' : ''}<button class="knopf haupt ${kannAnkommen ? '' : 'breit'}" data-a="ei-speichern">Speichern</button></div>`
        : `<div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="ei-speichern">Eintragen</button></div>`}`, 'Einnahme');
  },

  ruecklage: (eb) => {
    const e = eb.entwurf;
    const empf = R.empfohleneRuecklage(z.daten, heuteYm());
    return sheet(`<h2>Rücklagenkonto</h2>
      <p class="hinweistext">Ein eigenes Konto (z. B. Unterkonto oder Tagesgeld), auf das ein Dauerauftrag jeden Monat denselben Betrag schiebt. Daraus zahlst du alle jährlichen und vierteljährlichen Kosten. So ist jeden Monat gleich viel frei.</p>
      <div class="zusammenfassung">Empfohlen: <b>${R.euroRund(empf)} pro Monat</b>. Das ist die Summe der Monatsanteile aller nicht monatlichen Fixkosten. ${empf ? `<button class="knopf klein akzent" data-a="rk-empfohlen" style="margin-top:8px">${R.euroRund(empf)} übernehmen</button>` : ''}</div>
      <div class="zwei">
        <div class="feld"><label for="rk-betrag">Dauerauftrag pro Monat</label><input id="rk-betrag" class="eingabe" inputmode="decimal" data-feld="betragText" value="${esc(e.betragText)}"></div>
        <div class="feld"><label for="rk-tag">Am Tag</label><input id="rk-tag" class="eingabe" inputmode="numeric" data-feld="tagText" value="${esc(e.tagText)}"></div>
      </div>
      <div class="feld"><label for="rk-stand">Was liegt heute auf dem Rücklagenkonto?</label><input id="rk-stand" class="eingabe" inputmode="decimal" data-feld="standText" value="${esc(e.standText)}"></div>
      ${uebertragListe(eb.vorhanden && R.ruecklage(z.daten) ? R.ruecklage(z.daten).id : null)}
      ${eb.fehler ? `<p class="fehlertext">${esc(eb.fehler)}</p>` : ''}
      <div class="knopfreihe">${eb.vorhanden ? '<button class="knopf leise" data-a="rk-loeschen">Ohne Rücklage</button>' : '<button class="knopf leise" data-a="schliessen">Abbrechen</button>'}<button class="knopf haupt breit" data-a="rk-speichern">Speichern</button></div>`, 'Rücklagenkonto');
  },

  'import-frage': (eb) => sheet(`<h2>Sicherung importieren?</h2>
    <p class="hinweistext">Die Sicherung ersetzt alle Daten auf diesem Handy: ${eb.daten.fixkosten.length} Fixkosten, ${eb.daten.buchungen.length} Buchungen${eb.daten.einstellungen.letzteSicherung ? ', gesichert am ' + esc(eb.daten.einstellungen.letzteSicherung) : ''}.</p>
    <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="import-ja">Ersetzen</button></div>`, 'Import'),

  frage: (eb) => sheet(`<h2>${esc(eb.titel)}</h2><p class="hinweistext">${esc(eb.text)}</p>
    <div class="knopfreihe"><button class="knopf leise" data-a="schliessen">Abbrechen</button><button class="knopf haupt breit" data-a="frage-ja">${esc(eb.ja)}</button></div>`, eb.titel)
};

function toastHtml() {
  if (!z.toast) return '';
  const t = z.toast; const neu = Date.now() - (t.zeit || 0) < 350;
  return `<div class="toast ${t.art === 'fehler' ? 'fehler' : t.art === 'info' ? 'info' : 'ok'} ${neu ? 'neu' : ''}" role="${t.art === 'fehler' ? 'alert' : 'status'}"><span class="toast-zeichen" aria-hidden="true">${t.art === 'fehler' ? '!' : t.art === 'info' ? 'i' : '✓'}</span><span class="t">${esc(t.text)}</span>${z.toast.rueckgaengig ? '<button class="knopf klein akzent" data-a="toast-rueck">Rückgängig</button>' : ''}<button class="knopf klein leise rund" style="width:36px" data-a="toast-zu" aria-label="Hinweis schließen">${ICON.x}</button></div>`;
}
let toastTimer = null;
function zeigeToast(text, rueckgaengig, art = 'ok') {
  z.toast = { text, rueckgaengig, art, zeit: Date.now() };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { z.toast = null; renderEbenen(); }, 6000);
  renderEbenen();
}

// ---------- Aktionen ----------
const oben = () => z.ebenen[z.ebenen.length - 1];
function schliessen() { const eb = z.ebenen.pop(); renderEbenen(); if (eb && eb.art === 'neu') pruefeMonatsende(); }
function oeffne(eb) { z.ebenen.push(eb); renderEbenen(); }
function kopie(x) { return JSON.parse(JSON.stringify(x)); }

const AKTION = {
  'vf-verschieben': () => {
    const ids = R.verlaufFiltern(R.verlaufMitStand(z.daten), z.daten, z.vf).map((e) => e.id).filter((id) => z.daten.buchungen.some((b) => b.id === id));
    if (ids.length) oeffne({ art: 'verschieben', ids, ziel: '' });
  },
  'vs-wahl': (el) => { const eb = oben(); eb.ziel = el.dataset.wert; eb.fehler = null; haptik('tick'); renderEbenen(); },
  'vs-speichern': async () => {
    const eb = oben();
    if (!eb.ziel) { eb.fehler = 'Bitte eine Kategorie wählen.'; renderEbenen(); return; }
    let ziel = eb.ziel; let neu = null;
    if (ziel === '__neu') {
      const name = (eb.neuName || '').trim();
      if (!name) { eb.fehler = 'Bitte einen Namen für die neue Kategorie eintragen.'; renderEbenen(); return; }
      const budget = String(eb.neuBudget || '').trim() ? zahl(eb.neuBudget) : 0;
      if (isNaN(budget) || budget < 0) { eb.fehler = 'Das Budget ist keine Zahl.'; renderEbenen(); return; }
      // Konsumkonto übernehmen, wenn alle verschobenen Buchungen von dort bezahlt wurden
      const kk = R.konsumKonto(z.daten);
      const alleKonsum = kk && eb.ids.every((id) => { const b = z.daten.buchungen.find((x) => x.id === id); return b && R.istKonsum(z.daten, R.kategorie(z.daten, b.kategorieId), kk); });
      neu = { id: D.neueId('kat'), name, art: 'budget', budget: Math.round(budget * 100) / 100, emoji: '', symbol: 'sonstiges', schritte: [5, 10, 20], frage: 'Wo?', chips: [] };
      if (alleKonsum) neu.kontoId = kk.id;
      ziel = neu.id;
    }
    const alt = {}; for (const b of z.daten.buchungen) if (eb.ids.includes(b.id)) alt[b.id] = b.kategorieId;
    const k = neu || R.kategorie(z.daten, ziel);
    z.ebenen.pop();
    await aendern((d) => {
      if (neu) d.kategorien.push(neu);
      for (const b of d.buchungen) if (alt[b.id] !== undefined) b.kategorieId = ziel;
    }, { text: `${eb.ids.length === 1 ? '1 Buchung' : eb.ids.length + ' Buchungen'} → ${k.name}`, rueckgaengig: (d) => { for (const b of d.buchungen) if (alt[b.id] !== undefined) b.kategorieId = alt[b.id]; if (neu && !d.buchungen.some((b) => b.kategorieId === neu.id)) d.kategorien = d.kategorien.filter((x) => x.id !== neu.id); } });
  },
  kontostand: () => oeffne({ art: 'kontostand' }),
  'ks-stand': () => {
    const ek = z.daten.eingangskonto || {};
    const v = K.vorschau(z.daten, heute());
    oeffne({ art: 'ks-stand', entwurf: { name: ek.name || 'Girokonto', betragText: v ? R.euro(v.heute, false) : '', datum: heute() } });
  },
  'ks-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const betrag = zahl(String(e.betragText || '').replace(/[−–]/g, '-'));
    if (isNaN(betrag)) { eb.fehler = 'Bitte den Kontostand als Zahl eintragen (z. B. 217,02 oder −35).'; renderEbenen(); return; }
    const datum = e.datum && e.datum <= heute() ? e.datum : heute();
    const name = (e.name || '').trim() || 'Girokonto';
    const alt = z.daten.eingangskonto ? kopie(z.daten.eingangskonto) : null;
    z.ebenen.pop();
    await aendern((d) => { d.eingangskonto = { name, stand: Math.round(betrag * 100) / 100, standDatum: datum, standZeit: datum === heute() ? new Date().toISOString() : new Date(datum + 'T23:59:00').toISOString() }; },
      { text: `${name}: Stand ${R.euro(betrag)} gespeichert`, rueckgaengig: (d) => { if (alt) d.eingangskonto = alt; else delete d.eingangskonto; } });
  },
  'ks-weg': async () => {
    const alt = kopie(z.daten.eingangskonto);
    z.ebenen.pop();
    await aendern((d) => { delete d.eingangskonto; }, { text: 'Kontostand wird nicht mehr verfolgt', rueckgaengig: (d) => { d.eingangskonto = alt; } });
  },
  csv: () => document.getElementById('csv-datei').click(),
  'csv-konto': (el) => { const eb = oben(); eb.konto = el.dataset.wert; eb.zeilen = C.vorschlaege(z.daten, eb.gelesen, eb.konto); csvSaldoStandard(eb); renderEbenen(); },
  'csv-saldo': () => { const eb = oben(); eb.saldoAn = !eb.saldoAn; renderEbenen(); },
  'csv-wahl': (el) => { const eb = oben(); const x = eb.zeilen[Number(el.dataset.i)]; if (x) x.wahl = el.value; haptik('tick'); renderEbenen(); },
  'csv-los': async () => {
    const eb = oben(); const kk = R.konsumKonto(z.daten); const g = gehalt();
    const gewaehlt = eb.zeilen.filter((x) => x.wahl);
    const neueIds = []; const neueEinnahmen = []; const gehaltWerte = [];
    const altEk = z.daten.eingangskonto ? kopie(z.daten.eingangskonto) : null;
    const altKk = kk ? { stand: kk.stand, standDatum: kk.standDatum, standZeit: kk.standZeit } : null;
    let neueKat = false;
    const sa = eb.saldoAn && eb.konto !== 'anderes' ? eb.gelesen.saldo : null;
    z.ebenen.pop();
    await aendern((d) => {
      // v37: Händler, die du bei Ausgaben auf „Nicht übernehmen“ stellst, merkt sich die App fürs nächste Mal
      const weg = new Set(d.einstellungen.csvWeglassen || []);
      for (const x of eb.zeilen) if (x.betrag < 0 && x.art === 'buchung' && !x.wahl) weg.add(C.schluessel(x.name)); else if (x.wahl && x.betrag < 0) weg.delete(C.schluessel(x.name));
      if (weg.size) d.einstellungen.csvWeglassen = [...weg].slice(-200); else delete d.einstellungen.csvWeglassen;
      for (const x of gewaehlt) {
        if (x.betrag < 0) {
          let katId = x.wahl;
          if (katId === C.NEU_EINGANG) {
            katId = 'kat-eingang';
            if (!d.kategorien.some((k) => k.id === katId)) { d.kategorien.push({ id: katId, name: 'Vom Eingangskonto', art: 'budget', budget: 0, emoji: '🏦', symbol: 'sonstiges', schritte: [5, 20], frage: 'Wofür?', chips: [] }); neueKat = true; }
          }
          const id = D.neueId('b'); neueIds.push(id);
          d.buchungen.push({ id, zeit: x.datum + 'T' + (x.uhr || '12:00') + ':00', kategorieId: katId, betrag: Math.round(-x.betrag * 100) / 100, ort: x.name, quelle: 'import' });
          d.einstellungen.haendlerKategorie = Object.assign({}, d.einstellungen.haendlerKategorie, { [C.schluessel(x.name)]: katId });
        } else if (x.wahl === 'gehalt' && g) {
          const ge = d.einnahmen.find((e) => e.id === g.id);
          ge.istWerte = (ge.istWerte || []).filter((w) => R.gehaltMonat(w.datum) !== R.gehaltMonat(x.datum)).concat([{ datum: x.datum, betrag: x.betrag, quelle: 'csv' }]);
          gehaltWerte.push(x.datum);
        } else if (x.wahl === 'einnahme') {
          const id = D.neueId('ein'); neueEinnahmen.push(id);
          d.einnahmen.push({ id, name: x.name, wieOft: 'einmalig', betrag: x.betrag, sicher: true, status: 'fest', kommtAn: 'sofort', selbststaendig: false, monat: R.periode(x.datum), ab: null, bis: null, istWerte: [{ datum: x.datum, betrag: x.betrag }] });
        }
      }
      if (sa) {
        const werte = { stand: sa.betrag, standDatum: sa.datum, standZeit: new Date(sa.datum + 'T23:59:00').toISOString() };
        if (eb.konto === 'konsum') { const k = d.sparraten.find((x) => kk && x.id === kk.id); if (k) Object.assign(k, werte); }
        else d.eingangskonto = Object.assign({ name: (d.eingangskonto && d.eingangskonto.name) || 'Girokonto' }, werte);
      }
    }, {
      text: [gewaehlt.length ? (gewaehlt.length === 1 ? '1 Umsatz übernommen' : gewaehlt.length + ' Umsätze übernommen') : '', sa ? 'Kontostand ' + R.euro(sa.betrag) : ''].filter(Boolean).join(' · '),
      rueckgaengig: (d) => {
        d.buchungen = d.buchungen.filter((b) => !neueIds.includes(b.id));
        d.einnahmen = d.einnahmen.filter((e) => !neueEinnahmen.includes(e.id));
        const ge = g && d.einnahmen.find((e) => e.id === g.id);
        if (ge) ge.istWerte = (ge.istWerte || []).filter((w) => !(w.quelle === 'csv' && gehaltWerte.includes(w.datum)));
        if (neueKat && !d.buchungen.some((b) => b.kategorieId === 'kat-eingang')) d.kategorien = d.kategorien.filter((k) => k.id !== 'kat-eingang');
        if (sa && eb.konto === 'konsum') { const k = d.sparraten.find((x) => kk && x.id === kk.id); if (k && altKk) Object.assign(k, altKk); }
        else if (sa) { if (altEk) d.eingangskonto = altEk; else delete d.eingangskonto; }
      }
    });
    if (sa && eb.konto !== 'konsum' && !(oben() && oben().art === 'kontostand')) oeffne({ art: 'kontostand' });
  },
  // ---------- v27 ----------
  auswertung: () => oeffne({ art: 'auswertung', n: 3, monat: null }),
  'aw-zeit': (el) => { const eb = oben(); eb.n = Number(el.dataset.wert); eb.monat = null; haptik('tick'); renderEbenen(); },
  'aw-monat': (el) => { oben().monat = el.dataset.wert; haptik('tick'); renderEbenen(); },
  hinweise: () => oeffne({ art: 'hinweise' }),
  'hw-um': async (el) => {
    const id = el.dataset.wert; const an = hinweisAn(id); const name = (HINWEISE.find((x) => x[0] === id) || [])[1];
    await aendern((d) => { const l = new Set(d.einstellungen.hinweiseAus || []); if (an) l.add(id); else l.delete(id); d.einstellungen.hinweiseAus = [...l]; }, { text: `${name}: ${an ? 'aus' : 'an'}`, haptik: 'tick' });
  },
  'hw-alle': async (el) => { const an = el.dataset.wert === '1'; await aendern((d) => { d.einstellungen.hinweiseAus = an ? [] : HINWEISE.map((x) => x[0]); }, { text: an ? 'Alle Hinweise an' : 'Alle Hinweise aus', haptik: 'tick' }); },
  'sicherung-spaeter': async () => { const d7 = R.datumText(new Date(Date.now() + 7 * 864e5)); await aendern((d) => { d.einstellungen.sicherungSpaeter = d7; }, { text: 'Erinnere in 7 Tagen wieder', haptik: false }); },
  'geplant-alle': () => oeffne({ art: 'geplant-alle' }),
  'vf-auf': () => { z.vf.auf = !z.vf.auf; render(); },
  'vf-wahl': (el) => { const f = el.dataset.feld; z.vf[f] = z.vf[f] === el.dataset.wert ? '' : el.dataset.wert; if (f === 'kategorieId') z.vf.ort = ''; haptik('tick'); render(); },
  'vf-leer': () => { z.vf = { text: '', kategorieId: '', monat: '', ort: '', auf: false }; render(); },
  'fk-giltab': (el) => { oben().entwurf.giltAb = el.dataset.wert; haptik('tick'); const a = document.querySelector('[data-giltab]'); if (a) a.innerHTML = giltAbHtml(oben()); },
  'fk-plan-weg': async () => {
    const eb = oben(); const fk = z.daten.fixkosten.find((x) => x.id === eb.id); if (!fk) return;
    const vorher = kopie(fk); const plan = R.geplanteAenderung(fk, heuteYm());
    z.ebenen.pop();
    await aendern((d) => { const x = d.fixkosten.find((y) => y.id === fk.id); R.geplanteVerwerfen(x, heuteYm()); },
      { text: `${fk.name}: Änderung ab ${monatsName(plan.ab)} gelöscht`, rueckgaengig: (d) => { const k = d.fixkosten.findIndex((y) => y.id === vorher.id); if (k >= 0) d.fixkosten[k] = vorher; } });
  },
  'fk-frueher-weg': () => { oben().entwurf.frueher = []; renderEbenen(); zeigeToast('Der Verlauf wird beim Speichern vergessen', null, 'info'); },
  quellen: () => {
    const eb = oben();
    const entwurf = eb && eb.art === 'gehaltsrechner' ? Object.assign({}, eb.entwurf) : Object.assign({}, DRK.STANDARD, z.daten.einstellungen.gehaltsrechner || {});
    oeffne({ art: 'quellen', monat: (eb && eb.art === 'gehaltsrechner' && eb.monat) || heuteYm(), entwurf });
  },
  'gr-dienste': (el) => {
    const eb = oben(); const st = DI.stundenFuer(z.daten, el.dataset.monat);
    if (st.quelle === 'schnitt') return;
    Object.assign(eb.entwurf, { nachtText: std(st.nacht), sonntagText: std(st.sonntag), feiertagText: std((st.feiertag || 0) + (st.vorfest || 0)), dienstText: std(st.pauschalDienste || 0), nachtTextOffen: false, sonntagTextOffen: false, feiertagTextOffen: false });
    haptik('tick'); renderEbenen();
    zeigeToast(`Stunden und Schichten aus ${st.quelle === 'abrechnung' ? 'der Monatsübersicht' : 'den Diensten'} ${monatsName(st.monat)} eingesetzt`, null, 'info');
  },

  // Dienste
  dienste: (el) => {
    if (oben() && oben().art === 'gehalt') z.ebenen.pop();
    const m = el && el.dataset && el.dataset.monat;
    oeffne({ art: 'dienste', monat: m || heuteYm(), pinsel: (schichtarten()[0] || {}).k || '' });
  },
  'ds-monat': (el) => { const eb = oben(); eb.monat = R.ymPlus(eb.monat, Number(el.dataset.wert)); renderEbenen(); },
  'ds-pinsel': (el) => { oben().pinsel = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'ds-tag': async (el) => {
    const eb = oben(); const d = el.dataset.wert;
    const da = (z.daten.dienste || []).find((x) => x.d === d);
    if (!eb.pinsel) { zeigeToast(schichtarten().length ? 'Erst oben eine Schichtart wählen' : 'Leg zuerst eine Schichtart an', null, 'info'); if (!schichtarten().length) AKTION.schichtart({ dataset: { wert: '' } }); return; }
    const a = schichtarten().find((x) => x.k === eb.pinsel);
    const weg = eb.pinsel === '-' || (da && a && da.k === a.k);
    if (eb.pinsel === '-' && !da) return;
    haptik('tick');
    await aendern((dd) => {
      dd.dienste = (dd.dienste || []).filter((x) => x.d !== d);
      if (!weg && a) dd.dienste.push(a.frei ? { d, k: a.k, frei: true } : { d, k: a.k, von: a.von, bis: a.bis });
      dd.dienste.sort((x, y) => (x.d < y.d ? -1 : 1));
    }, false);
  },
  'ds-schaetzen': async () => {
    const an = !z.daten.einstellungen.gehaltSchaetzen;
    if (an && !z.daten.einstellungen.gehaltsrechner) { zeigeToast('Erst im Gehaltsrechner deine Angaben eintragen und „Merken“ tippen', null, 'info'); return; }
    await aendern((d) => { d.einstellungen.gehaltSchaetzen = an; }, { text: an ? 'Gehalt wird aus den Diensten geschätzt' : 'Dienst-Schätzung aus – es gilt deine feste Schätzung', rueckgaengig: (d) => { d.einstellungen.gehaltSchaetzen = !an; } });
  },
  'ds-verzug': async (el) => { const v = Number(el.dataset.wert); await aendern((d) => { d.einstellungen.zuschlagVerzug = v; }, { text: v === 2 ? 'Zuschläge: 2 Monate später (spätester Termin laut Tarif)' : v === 1 ? 'Zuschläge: 1 Monat später' : 'Zuschläge: im selben Monat', haptik: 'tick' }); },
  'ds-land': async (el) => { const v = el.value; await aendern((d) => { d.einstellungen.bundesland = v; }, { text: `Feiertage: ${DI.LAENDER[v]}`, haptik: 'tick' }); },
  'ds-datei': () => document.getElementById('dienste-datei').click(),
  'ds-pdf': () => document.getElementById('mue-datei').click(),
  'ds-abr': () => document.getElementById('abr-datei').click(),
  // Abrechnung (v29)
  'abr-gehalt': async () => {
    const a = oben().ergebnis.haupt; const s = a.monat; const betrag = a.auszahlung;
    const g = gehalt(); const ap = abrMonat(g, s); const alt = (g.istWerte || []).find((w) => R.gehaltMonat(w.datum) === ap);
    await aendern((d) => { const x = R.gehaltVon(d); x.istWerte = (x.istWerte || []).filter((w) => R.gehaltMonat(w.datum) !== ap); x.istWerte.push({ datum: s + '-' + R.zweistellig(R.ankunftsTag(x, s)), betrag, quelle: 'abrechnung' }); },
      { text: `Gehalt ${monatsName(s)}: ${R.euro(betrag)} aus der Abrechnung eingetragen`, rueckgaengig: (d) => { const x = R.gehaltVon(d); x.istWerte = x.istWerte.filter((w) => R.gehaltMonat(w.datum) !== ap); if (alt) x.istWerte.push(alt); } });
  },
  'abr-einstellungen': async () => {
    const a = oben().ergebnis.haupt || oben().ergebnis.nachberechnungen[0];
    const felder = AB.rechnerFelder(AB.einstellungenAus(a));
    const vorher = z.daten.einstellungen.gehaltsrechner ? kopie(z.daten.einstellungen.gehaltsrechner) : null;
    await aendern((d) => { d.einstellungen.gehaltsrechner = Object.assign({}, DRK.STANDARD, d.einstellungen.gehaltsrechner || {}, felder); },
      { text: 'Einstellungen aus der Abrechnung in den Gehaltsrechner übernommen', rueckgaengig: (d) => { if (vorher) d.einstellungen.gehaltsrechner = vorher; else delete d.einstellungen.gehaltsrechner; } });
  },
  'abr-stunden': async (el) => {
    const erg = oben().ergebnis; const nb = erg.nachberechnungen.find((x) => x.monat === el.dataset.monat); if (!nb) return;
    const st = AB.stundenAus(nb.lohnarten.filter((x) => x.imBrutto && x.nach)); if (!st) return;
    const alt = kopie(z.daten.monatsstunden || {});
    await aendern((d) => { if (!d.monatsstunden) d.monatsstunden = {}; d.monatsstunden[nb.monat] = Object.assign({}, st, { fertig: true, stand: nb.datum || heute(), quelle: 'abrechnung' }); },
      { text: `Stunden ${monatsName(nb.monat)} aus der Abrechnung übernommen (abgerechnet)`, rueckgaengig: (d) => { d.monatsstunden = alt; } });
  },

  'ds-import-ja': async () => {
    const eb = oben(); const vorher = { dienste: kopie(z.daten.dienste || []), arten: kopie(schichtarten()) };
    z.ebenen.pop();
    await aendern((d) => { d.dienste = DI.diensteZusammen(d.dienste, eb.dienste); d.einstellungen.schichtarten = eb.arten; },
      { text: `${eb.dienste.length} Dienste eingelesen`, rueckgaengig: (d) => { d.dienste = vorher.dienste; d.einstellungen.schichtarten = vorher.arten; } });
    const o = oben(); if (o && o.art === 'dienste') { if (!o.pinsel) o.pinsel = (schichtarten()[0] || {}).k || ''; renderEbenen(); }
  },
  'mue-import-ja': async () => {
    const eb = oben(); const r = eb.ergebnis;
    const vorher = { dienste: kopie(z.daten.dienste || []), ms: kopie(z.daten.monatsstunden || {}), arten: kopie(schichtarten()) };
    z.ebenen.pop();
    await aendern((d) => {
      if (!d.monatsstunden) d.monatsstunden = {};
      if (r.lohnarten.length || r.fertig) d.monatsstunden[r.monat] = Object.assign({}, r.stunden, { stand: r.stand, fertig: r.fertig, quelle: 'pdf' });
      if (eb.fertig.length) { d.dienste = DI.diensteZusammen(d.dienste, eb.fertig); d.einstellungen.schichtarten = eb.arten; }
    }, { text: `Monatsübersicht ${monatsName(r.monat)} übernommen${r.fertig ? ' (abgerechnet)' : ' (Zwischenstand)'}`, rueckgaengig: (d) => { d.dienste = vorher.dienste; d.monatsstunden = vorher.ms; d.einstellungen.schichtarten = vorher.arten; } });
    const o = oben(); if (o && o.art === 'dienste') { o.monat = r.monat; if (!o.pinsel) o.pinsel = (schichtarten()[0] || {}).k || ''; renderEbenen(); }
  },
  schichtart: (el) => {
    const a = schichtarten().find((x) => x.k === el.dataset.wert);
    oeffne({ art: 'schichtart', alt: a ? a.k : null, entwurf: a ? { k: a.k, von: a.von || '07:00', bis: a.bis || '19:00', frei: !!a.frei, pauschale: DI.mitPauschale(a.k, schichtarten()) } : { k: '', von: '07:00', bis: '19:00', frei: false, pauschale: null } });
  },
  'sa-frei': (el) => { oben().entwurf.frei = el.dataset.wert === '1'; renderEbenen(); },
  'sa-pauschale': () => { const eb = oben(); eb.entwurf.pauschale = !saPauschale(eb); haptik('tick'); renderEbenen(); },
  'sa-speichern': async () => {
    const eb = oben(); const e = eb.entwurf; const k = String(e.k || '').trim();
    if (!k) { eb.fehler = 'Bitte ein Kürzel eintragen, z. B. R1T.'; renderEbenen(); return; }
    if (k === '-') { eb.fehler = 'Dieses Kürzel ist vergeben.'; renderEbenen(); return; }
    if (schichtarten().some((x) => x.k === k && x.k !== eb.alt)) { eb.fehler = `${k} gibt es schon.`; renderEbenen(); return; }
    if (!e.frei && (!/^\d{2}:\d{2}$/.test(e.von || '') || !/^\d{2}:\d{2}$/.test(e.bis || ''))) { eb.fehler = 'Bitte Beginn und Ende eintragen.'; renderEbenen(); return; }
    if (!e.frei && e.von === e.bis) { eb.fehler = 'Beginn und Ende sind gleich.'; renderEbenen(); return; }
    const neu = e.frei ? { k, frei: true } : { k, von: e.von, bis: e.bis, pauschale: saPauschale(eb) };
    z.ebenen.pop();
    await aendern((d) => { const l = (d.einstellungen.schichtarten || []).slice(); const i = l.findIndex((x) => x.k === eb.alt); if (i >= 0) l[i] = neu; else l.push(neu); d.einstellungen.schichtarten = l; }, { text: `Schichtart ${k} gespeichert` });
    const o = oben(); if (o && o.art === 'dienste') { o.pinsel = k; renderEbenen(); }
  },
  'sa-loeschen': async () => {
    const eb = oben(); const alt = schichtarten().slice();
    z.ebenen.pop();
    await aendern((d) => { d.einstellungen.schichtarten = (d.einstellungen.schichtarten || []).filter((x) => x.k !== eb.alt); }, { text: `Schichtart ${eb.alt} gelöscht · eingetragene Dienste bleiben`, rueckgaengig: (d) => { d.einstellungen.schichtarten = alt; } });
    const o = oben(); if (o && o.art === 'dienste' && o.pinsel === eb.alt) { o.pinsel = (schichtarten()[0] || {}).k || ''; renderEbenen(); }
  },
  monatsstunden: (el) => {
    const m = el.dataset.monat; const ms = (z.daten.monatsstunden || {})[m];
    const t = (x) => (x == null || x === 0 ? (ms ? '0' : '') : std(x));
    const vorbei = m < heuteYm();
    oeffne({ art: 'monatsstunden', monat: m, vorhanden: !!ms, entwurf: ms ? { nacht: t(ms.nacht), nacht04: t(ms.nacht04), sonntag: t(ms.sonntag), feiertag: t(ms.feiertag), vorfest: t(ms.vorfest), pauschale: ms.pauschale == null ? '' : std(ms.pauschale), fertig: !!ms.fertig } : { nacht: '', nacht04: '', sonntag: '', feiertag: '', vorfest: '', pauschale: '', fertig: vorbei } });
  },
  'ms-fertig': () => { oben().entwurf.fertig = !oben().entwurf.fertig; renderEbenen(); },
  'ms-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const w = {};
    for (const f of ['nacht', 'nacht04', 'sonntag', 'feiertag', 'vorfest']) { const n = String(e[f] || '').trim() === '' ? 0 : zahl(e[f]); if (isNaN(n) || n < 0 || n > 744) { eb.fehler = 'Bitte Stunden als Zahl eintragen (z. B. 40 oder 12,5).'; renderEbenen(); return; } w[f] = n; }
    if (w.nacht04 > w.nacht) { eb.fehler = '„davon 0–4 Uhr“ kann nicht mehr sein als die Nachtstunden gesamt.'; renderEbenen(); return; }
    // Dienstpauschale: leer = aus den Diensten zählen
    if (String(e.pauschale || '').trim() !== '') { const p = zahl(e.pauschale); if (isNaN(p) || p < 0) { eb.fehler = 'Die Dienstpauschale bitte als Betrag in € eintragen (oder leer lassen).'; renderEbenen(); return; } w.pauschale = p; }
    const alt = kopie(z.daten.monatsstunden || {});
    z.ebenen.pop();
    await aendern((d) => { if (!d.monatsstunden) d.monatsstunden = {}; d.monatsstunden[eb.monat] = Object.assign(w, { fertig: !!e.fertig, stand: heute(), quelle: 'hand' }); },
      { text: `Stunden ${monatsName(eb.monat)} gespeichert${e.fertig ? ' (abgerechnet)' : ' (Zwischenstand)'}`, rueckgaengig: (d) => { d.monatsstunden = alt; } });
  },
  'ms-loeschen': async () => {
    const eb = oben(); const alt = kopie(z.daten.monatsstunden || {});
    z.ebenen.pop();
    await aendern((d) => { delete d.monatsstunden[eb.monat]; }, { text: `Stunden ${monatsName(eb.monat)} gelöscht · es gelten wieder die Dienste`, rueckgaengig: (d) => { d.monatsstunden = alt; } });
  },
  ansicht: (el) => { z.bearbeiten = false; z.ansicht = el.dataset.wert; window.scrollTo(0, 0); render(); },
  monat: (el) => { z.monat = R.ymPlus(z.monat, Number(el.dataset.wert)); render(); },
  heute: () => { z.monat = heuteYm(); render(); },
  'gf-auf': (el) => { z.gfAuf = z.gfAuf === el.dataset.wert ? null : el.dataset.wert; haptik('tick'); render(); },
  'gf-mitte': () => oeffne({ art: 'gf-rechnung', monat: z.monat }),
  'gf-teil': (el) => oeffne({ art: 'gf-teil', kat: el.dataset.wert, monat: z.monat }),
  startansicht: (el) => aendern((d) => { d.einstellungen.startAnsicht = el.dataset.wert === 'kacheln' ? 'kacheln' : 'fluss'; }, { text: el.dataset.wert === 'kacheln' ? 'Startseite: alte Kacheln' : 'Startseite: neu', haptik: false }),
  'zu-monat': (el) => { z.monat = el.dataset.wert; z.ansicht = 'monat'; window.scrollTo(0, 0); render(); },
  bereich: (el) => oeffne({ art: 'bereich', typ: el.dataset.wert }),
  geld: (el) => { z.geldTab = el.dataset.wert || 'aus'; z.geldUnter = 'ausgegeben'; oeffne({ art: 'geld' }); },
  'geld-tab': (el) => { z.geldTab = el.dataset.wert; haptik('tick'); render(); },
  'geld-unter': (el) => { z.geldUnter = el.dataset.wert; haptik('tick'); render(); },
  'geld-filter': (el) => { z.geldFilter = z.geldFilter === el.dataset.wert ? 'alle' : el.dataset.wert; haptik('tick'); render(); },
  'ww-betrag': (el) => { const b = Number(el.dataset.wert); const ww = z.wasWenn || { modus: 'einmal' }; z.wasWenn = Object.assign({}, ww, { betrag: ww.betrag === b ? 0 : b }); haptik('tick'); render(); },
  'ww-modus': (el) => { z.wasWenn = Object.assign({ betrag: 0 }, z.wasWenn, { modus: el.dataset.wert }); haptik('tick'); render(); },
  'gesamt-auf': () => { z.gesamtAuf = !z.gesamtAuf; render(); },
  'fk-sort': (el) => { z.fkSort = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'wunsch-spaeter': async (el) => {
    const id = el.dataset.id; const w0 = (z.daten.wuensche || []).find((x) => x.id === id); if (!w0) return;
    const vorher = w0.monat || ''; const neu = R.ymPlus(vorher && vorher > heuteYm() ? vorher : heuteYm(), 1);
    await aendern((d) => { const w = d.wuensche.find((x) => x.id === id); if (w) w.monat = neu; }, { text: `${w0.name}: jetzt ${monatsName(neu)}`, haptik: false, rueckgaengig: (d) => { const w = d.wuensche.find((x) => x.id === id); if (w) w.monat = vorher || null; } });
  },
  'abo-neu': () => { AKTION['fixkosten-neu']({ dataset: { kat: R.kategorie(z.daten, 'abos') ? 'abos' : '' } }); const e = oben().entwurf; e.abo = true; oben().mehr = true; renderEbenen(); },
  'kachel-auf': async (el) => { const l = kachelListe().map((k) => Object.assign({}, k)); const k = l.find((x) => x.id === el.dataset.wert); if (k) k.offen = !k.offen; await aendern((d) => { d.einstellungen.kacheln = l; }, false); },
  'kachel-katalog': () => oeffne({ art: 'katalog' }),
  'bearbeiten-an': () => { z.bearbeiten = true; z.gewaehlt = null; haptik('tick'); render(); },
  'bearbeiten-aus': () => { z.bearbeiten = false; z.gewaehlt = null; zeigeToast('Übersicht gespeichert'); render(); },
  'kachel-x': async (el) => { await kachelEntfernen(el.dataset.wert); },
  gehaltsmonat: async () => {
    const an = !z.daten.einstellungen.gehaltsmonat;
    await aendern((d) => { d.einstellungen.gehaltsmonat = an; }, { text: an ? 'Monat läuft jetzt von Gehalt zu Gehalt' : 'Monat läuft wieder vom 1. bis zum Monatsende', rueckgaengig: (d) => { d.einstellungen.gehaltsmonat = !an; } });
    R.monatsBeginn(z.daten);
    z.monat = heuteYm(); render();
  },
  'budget-blick': (el) => oeffne({ art: 'budget-blick', kat: el.dataset.kat, monat: el.dataset.monat || heuteYm() }),
  'bb-puffer': async (el) => {
    const id = el.dataset.kat, vorher = z.daten.einstellungen.pufferKat; const an = vorher !== id; const k = R.kategorie(z.daten, id);
    haptik('tick');
    await aendern((d) => { if (an) d.einstellungen.pufferKat = id; else delete d.einstellungen.pufferKat; },
      { text: an ? `${k ? k.name : 'Budget'} ist jetzt der Puffer${k && !(Number(k.budget) > 0) ? ' · gib ihm ein Budget, sonst bleibt nichts übrig' : ''}` : 'Kein fester Puffer mehr', haptik: false, rueckgaengig: (d) => { if (vorher) d.einstellungen.pufferKat = vorher; else delete d.einstellungen.pufferKat; } });
  },
  'bb-weiter': async (el) => {
    const id = el.dataset.kat, wert = el.dataset.wert || null; const k0 = R.kategorie(z.daten, id); const vorher = k0 ? k0.weiterMit : undefined;
    haptik('tick');
    await aendern((d) => { const k = d.kategorien.find((x) => x.id === id); if (!k) return; if (wert) k.weiterMit = wert; else delete k.weiterMit; },
      { text: wert === 'kein' ? 'Wenn leer: rot, kein anderes Budget' : wert ? `Wenn leer: weiter mit ${(R.kategorie(z.daten, wert) || {}).name || ''}` : 'Wenn leer: automatisch', haptik: false, rueckgaengig: (d) => { const k = d.kategorien.find((x) => x.id === id); if (!k) return; if (vorher) k.weiterMit = vorher; else delete k.weiterMit; } });
  },
  'bb-eintragen': (el) => { z.ebenen.pop(); AKTION.eintragen(el); },
  'bb-verlauf': (el) => { z.vf = { text: '', kategorieId: el.dataset.kat, monat: el.dataset.monat, ort: '', auf: false }; z.ebenen = []; renderEbenen(); z.ansicht = 'verlauf'; z.bearbeiten = false; render(); window.scrollTo(0, 0); },
  eintragen: (el) => {
    const b = budgetKats();
    const k = alleKonten(); const erstes = R.sparratenNormal(z.daten)[0] || k[0];
    // Kategorie: vom Widget/Kurzbefehl, sonst die zuletzt benutzte, sonst die erste
    const wunsch = el && el.dataset && el.dataset.kat;
    const zuletzt = z.daten.einstellungen.letzteKategorie;
    const katId = [wunsch, zuletzt].find((id) => id && b.some((x) => x.id === id)) || (b[0] || {}).id || '';
    oeffne({ art: 'eintragen', entwurf: { art: (el && el.dataset && el.dataset.wert) || 'ausgabe', betragText: '', kategorieId: katId, ort: '', datum: heute(), name: '', kontoId: erstes ? erstes.id : '', oft: 'einmalig', tagText: '1' } });
    setTimeout(() => { const f = document.getElementById('et-betrag'); if (f) f.focus(); }, 60);
  },
  'et-art': (el) => { haptik('tick'); if (el.dataset.wert === 'abo') { z.ebenen.pop(); AKTION['abo-neu'](); return; } oben().entwurf.art = el.dataset.wert; oben().fehler = null; renderEbenen(); const f = document.getElementById('et-betrag'); if (f) f.focus(); },
  'et-kat': (el) => { haptik('tick'); oben().entwurf.kategorieId = el.dataset.wert; if (oben().art === 'eintragen') oben().entwurf.ort = ''; renderEbenen(); },
  'et-ort': (el) => { const e = oben().entwurf; e.ort = e.ort === el.dataset.wert ? '' : el.dataset.wert; renderEbenen(); },
  'et-name': (el) => { oben().entwurf.name = el.dataset.wert; renderEbenen(); },
  'et-name-weg': async (el) => {
    const n = el.dataset.wert; const i = eigeneEinnahmeNamen().indexOf(n);
    const e = oben().entwurf; if (e.name === n) e.name = '';
    await aendern((d) => { d.einstellungen.einnahmeNamen = (d.einstellungen.einnahmeNamen || []).filter((x) => x !== n); },
      { text: `„${n}“ wird nicht mehr vorgeschlagen`, rueckgaengig: (d) => { const l = (d.einstellungen.einnahmeNamen || []).filter((x) => x !== n); l.splice(Math.max(0, i), 0, n); d.einstellungen.einnahmeNamen = l; } });
  },
  'et-ziel': (el) => { oben().entwurf.kontoId = el.dataset.wert; oben().fehler = null; renderEbenen(); },
  'et-oft': (el) => { const e = oben().entwurf; e.oft = el.dataset.wert; const k = alleKonten().find((x) => x.id === e.kontoId); if (e.oft === 'monatlich' && k) e.tagText = String(k.tag || 1); renderEbenen(); },
  'et-konto-neu': () => { oben().wartetAufKonto = true; AKTION.sparkonto({ dataset: {} }); },
  vorschlaege: () => {
    const v = (z.vorschlaege || [])[0];
    const b = budgetKats();
    const gemerkt = v && (z.daten.einstellungen.haendlerKategorie || {})[haendlerSchluessel(v.haendler)];
    const katId = [gemerkt, z.daten.einstellungen.letzteKategorie].find((id) => id && b.some((x) => x.id === id)) || (b[0] || {}).id || '';
    const neu = { art: 'vorschlaege', entwurf: { betragText: v ? R.euro(v.betrag, false) : '', ort: v ? v.haendler || '' : '', kategorieId: katId } };
    if (oben() && oben().art === 'vorschlaege') { z.ebenen[z.ebenen.length - 1] = neu; renderEbenen(); } else oeffne(neu);
  },
  'vs-ignorieren': async () => {
    const v = z.vorschlaege[0]; if (!v) return;
    await D.vorschlaegeEntfernen([v.id]); z.vorschlaege = z.vorschlaege.slice(1);
    if (z.vorschlaege.length) AKTION.vorschlaege(); else { z.ebenen.pop(); render(); zeigeToast('Alle erkannten Zahlungen erledigt'); }
  },
  'vs-buchen': async () => {
    const eb = oben(); const e = eb.entwurf; const v = z.vorschlaege[0]; if (!v) return;
    if (R.schonGebucht(z.daten, v)) {
      await D.vorschlaegeEntfernen([v.id]); z.vorschlaege = z.vorschlaege.slice(1);
      if (z.vorschlaege.length) AKTION.vorschlaege(); else { z.ebenen.pop(); render(); }
      zeigeToast('Diese Zahlung ist schon gebucht – nicht noch einmal');
      return;
    }
    const betrag = zahl(e.betragText);
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen.'; renderEbenen(); return; }
    if (!e.kategorieId) { eb.fehler = 'Bitte eine Kategorie wählen.'; renderEbenen(); return; }
    const au = aufteilenRechnung(e, e.kategorieId, e.betragText);
    if (au && au.fehler) { eb.fehler = au.fehler; renderEbenen(); return; }
    const id = D.neueId('b'); const id2 = au ? D.neueId('b') : null; const merk = aufteilenVorher(); const ort = (e.ort || '').trim();
    const tg = tagsBeimSpeichern(e, ort || v.haendler); const htVorher = kopie(z.daten.einstellungen.haendlerTags || {});
    await D.vorschlaegeEntfernen([v.id]); z.vorschlaege = z.vorschlaege.slice(1);
    const kat = R.kategorie(z.daten, e.kategorieId);
    if (!z.vorschlaege.length) z.ebenen.pop();
    await aendern((d) => {
      const haupt = { id, zeit: v.zeit, kategorieId: e.kategorieId, betrag: au ? au.rest : betrag, ort: ort || null, quelle: 'erkannt' };
      if (!au && tg.length) haupt.tags = tg.slice();
      d.buchungen.push(haupt);
      if (au) { const zw = { id: id2, zeit: v.zeit, kategorieId: e.teilKat, betrag: au.teil, ort: ort || null, quelle: 'erkannt' }; if (e.tagsBeruehrt && (e.tags || []).length) zw.tags = e.tags.slice(); d.buchungen.push(zw); aufteilenMerken(d, e.kategorieId, e.teilKat, au.teil); }
      else if (e.tagsBeruehrt) tagsMerken(d, ort, tg);
      if (ort) d.einstellungen.haendlerKategorie = Object.assign({}, d.einstellungen.haendlerKategorie, { [haendlerSchluessel(ort)]: e.kategorieId });
      if (v.haendler && v.haendler !== ort) d.einstellungen.haendlerKategorie = Object.assign({}, d.einstellungen.haendlerKategorie, { [haendlerSchluessel(v.haendler)]: e.kategorieId });
    }, { text: au ? aufteilenText(e.kategorieId, Object.assign({ ziel: e.teilKat }, au)) : `${kat ? kat.name : 'Ausgabe'}: − ${R.euro(betrag)} gebucht`, rueckgaengig: (d) => { d.buchungen = d.buchungen.filter((x) => x.id !== id && x.id !== id2); if (au) d.einstellungen.aufteilen = merk; d.einstellungen.haendlerTags = htVorher; } });
    if (z.vorschlaege.length) AKTION.vorschlaege();
  },
  'er-an': async (el) => {
    const an = el.dataset.wert === '1';
    try { await D.erkennungEinstellen(an); } catch (e) { zeigeToast('Konnte die Erkennung nicht umstellen.', null, 'fehler'); return; }
    z.erkennung = await D.erkennungStatus();
    zeigeToast(an ? (z.erkennung && z.erkennung.erlaubt ? 'Erkennung eingeschaltet' : 'Eingeschaltet – jetzt noch den Zugriff erlauben') : 'Erkennung ausgeschaltet', null, an && !(z.erkennung && z.erkennung.erlaubt) ? 'info' : 'ok');
  },
  'er-erlauben': async () => { try { await D.erkennungErlauben(); } catch (e) { zeigeToast('Die Einstellungen ließen sich nicht öffnen. Android-Einstellungen → Benachrichtigungen → Benachrichtigungen lesen.', null, 'fehler'); } },
  'er-appinfo': async () => { try { await D.appInfoOeffnen(); } catch (e) { zeigeToast('Die App-Infos ließen sich nicht öffnen. Android-Einstellungen → Apps → „Finanzen“.', null, 'fehler'); } },
  'er-app': async (el) => {
    const an = el.dataset.an !== '1';
    await D.erkennungApp(el.dataset.wert, an); z.erkennung = await D.erkennungStatus();
    zeigeToast(`${el.dataset.name || 'App'}: ${an ? 'wird erkannt' : 'wird ignoriert'}`);
  },
  monatsende: (el) => {
    const s = el.dataset.wert;
    const k = alleKonten(); const erstes = R.sparratenNormal(z.daten)[0] || k[0];
    oeffne({ art: 'monatsende', monat: s, entwurf: { wahl: null, betragText: R.euro(Math.max(0, R.uebrigIm(z.daten, s).uebrig), false), kontoId: erstes ? erstes.id : '', kategorieId: (budgetKats()[0] || {}).id || '' } });
  },
  'me-wahl': (el) => { const eb = oben(); eb.entwurf.wahl = el.dataset.wert; eb.fehler = null; eb.entwurf.betragText = R.euro(Math.max(0, R.uebrigIm(z.daten, eb.monat).uebrig), false); renderEbenen(); },
  'me-giro': async () => {
    const eb = oben(); const s = eb.monat; z.ebenen.pop();
    await aendern((d) => { d.einstellungen.abgeschlossen = (d.einstellungen.abgeschlossen || []).concat([s]); },
      { text: `${monatsName(s)} abgeschlossen`, rueckgaengig: (d) => { d.einstellungen.abgeschlossen = (d.einstellungen.abgeschlossen || []).filter((x) => x !== s); } });
  },
  'me-speichern': async () => {
    const eb = oben(); const e = eb.entwurf; const s = eb.monat;
    const betrag = zahl(e.betragText);
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen.'; renderEbenen(); return; }
    // v26: Schutz vor Vertippern – hier geht es nur um den Rest des Monats
    const uebrigVorher = R.uebrigIm(z.daten, s).uebrig;
    if (betrag > uebrigVorher + 0.005) { eb.fehler = `Das ist mehr, als im ${monatsName(s).split(' ')[0]} übrig war (≈ ${R.euro(Math.round(uebrigVorher * 100) / 100)}). Größere Beträge trägst du über ＋ ein.`; renderEbenen(); return; }
    const datum = letzterTag(s);
    let neu; let text;
    if (e.wahl === 'konto') {
      const konto = alleKonten().find((k) => k.id === e.kontoId);
      if (!konto) { eb.fehler = 'Bitte ein Konto wählen oder ein neues anlegen.'; renderEbenen(); return; }
      neu = (d) => { if (!Array.isArray(d.uebertraege)) d.uebertraege = []; d.uebertraege.push({ id: D.neueId('ue'), datum, betrag, kontoId: konto.id, angelegt: new Date().toISOString() }); };
      text = `${R.euro(betrag)} aufs ${konto.name || 'Rücklagenkonto'}`;
    } else {
      if (!e.kategorieId) { eb.fehler = 'Bitte eine Kategorie wählen.'; renderEbenen(); return; }
      const kat = R.kategorie(z.daten, e.kategorieId);
      neu = (d) => d.buchungen.push({ id: D.neueId('b'), zeit: datum + 'T20:00:00', kategorieId: e.kategorieId, betrag, ort: null, quelle: 'monatsende' });
      text = `${kat ? kat.name : 'Ausgabe'}: − ${R.euro(betrag)}`;
    }
    const vorher = kopie(z.daten);
    neu(z.daten);
    const rest = R.uebrigIm(z.daten, s).uebrig;
    const fertig = rest < 5;
    z.daten = vorher;
    if (fertig) z.ebenen.pop(); else { e.wahl = null; eb.fehler = null; e.betragText = R.euro(rest, false); }
    await aendern((d) => { neu(d); if (fertig) d.einstellungen.abgeschlossen = (d.einstellungen.abgeschlossen || []).concat([s]); },
      { text: fertig ? `${text} · ${monatsName(s)} abgeschlossen` : `${text} · noch ≈ ${R.euroRund(rest)} übrig`, rueckgaengig: (d) => { d.uebertraege = vorher.uebertraege; d.buchungen = vorher.buchungen; d.einstellungen.abgeschlossen = vorher.einstellungen.abgeschlossen; } });
  },
  'ue-weg': async (el) => {
    const u = (z.daten.uebertraege || []).find((x) => x.id === el.dataset.wert);
    if (!u) return;
    await aendern((d) => { d.uebertraege = d.uebertraege.filter((x) => x.id !== u.id); }, { text: `Übertrag ${R.euro(u.betrag)} gelöscht`, rueckgaengig: (d) => d.uebertraege.push(u) });
  },
  'et-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const o = e.unbekannt && e.art !== 'uebertrag' ? offenAus(e, e.art === 'ausgabe') : null;
    if (o && o.fehler) { eb.fehler = o.fehler; renderEbenen(); return; }
    const betrag = o ? o.betrag : zahl(e.betragText);
    if (!o && (isNaN(betrag) || betrag <= 0)) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen – oder „? Betrag unbekannt“ wählen.'; renderEbenen(); return; }
    if (!e.datum) { eb.fehler = 'Bitte ein Datum wählen.'; renderEbenen(); return; }
    if (e.art === 'uebertrag') return uebertragSpeichern(eb, betrag);
    const jetzt = new Date();
    const zeit = e.datum === heute() ? R.zeitText(jetzt) : e.datum + 'T12:00:00';
    z.ebenen.pop();
    if (e.art === 'ausgabe') {
      if (!e.kategorieId) { eb.fehler = 'Bitte eine Kategorie wählen.'; z.ebenen.push(eb); renderEbenen(); return; }
      const id = D.neueId('b'); const kat = R.kategorie(z.daten, e.kategorieId);
      const tr = o ? null : teilRechnung(e);
      if (tr && tr.fehler) { eb.fehler = tr.fehler; z.ebenen.push(eb); renderEbenen(); return; }
      const au = o ? null : aufteilenRechnung(e, e.kategorieId, e.betragText);
      if (au && au.fehler) { eb.fehler = au.fehler; z.ebenen.push(eb); renderEbenen(); return; }
      if (au) {
        const id2 = D.neueId('b'); const merk = aufteilenVorher();
        const teile = [{ id, zeit, kategorieId: e.kategorieId, betrag: au.rest, ort: e.ort || null, quelle: 'app' }, { id: id2, zeit, kategorieId: e.teilKat, betrag: au.teil, ort: e.ort || null, quelle: 'app' }];
        const nz = (e.notiz || '').trim(); if (nz) teile.forEach((t) => { t.notiz = nz; });
        const tg = e.tagsBeruehrt ? (e.tags || []) : []; if (tg.length) teile[1].tags = tg.slice();
        z.leuchten = { kat: e.kategorieId, bis: Date.now() + 1500 };
        await aendern((d) => { d.buchungen.push(...teile); d.einstellungen.letzteKategorie = e.kategorieId; aufteilenMerken(d, e.kategorieId, e.teilKat, au.teil); },
          { text: aufteilenText(e.kategorieId, Object.assign({ ziel: e.teilKat }, au)), rueckgaengig: (d) => { d.buchungen = d.buchungen.filter((x) => x.id !== id && x.id !== id2); d.einstellungen.aufteilen = merk; } });
        return;
      }
      const neu = { id, zeit, kategorieId: e.kategorieId, betrag: tr ? tr.mein : betrag, ort: e.ort || null, quelle: 'app' };
      if ((e.notiz || '').trim()) neu.notiz = e.notiz.trim();
      if (tr) Object.assign(neu, { gesamt: tr.gesamt, teiltMit: (e.teiltMit || '').trim() || null, zurueckErhalten: false });
      if (o) neu.offen = o.offen;
      const tg = tagsBeimSpeichern(e, e.ort); if (tg.length) neu.tags = tg;
      const htVorher = kopie(z.daten.einstellungen.haendlerTags || {});
      z.leuchten = { kat: e.kategorieId, bis: Date.now() + 1500 };
      await aendern((d) => { d.buchungen.push(neu); d.einstellungen.letzteKategorie = e.kategorieId; if (e.tagsBeruehrt) tagsMerken(d, e.ort, tg); }, { text: o ? `${kat ? kat.name : 'Ausgabe'}: Betrag offen (${R.offenText(o.offen)}) · ${o.offen.zaehlt ? 'zählt mit' : 'zählt nicht'}` : `${kat ? kat.name : 'Ausgabe'}: − ${R.euro(neu.betrag)} gebucht${tr ? ' (dein Anteil)' : ''}${tg.length ? ' · ' + tagsText(neu) : ''}`, rueckgaengig: (d) => { d.buchungen = d.buchungen.filter((x) => x.id !== id); d.einstellungen.haendlerTags = htVorher; } });
    } else {
      const name = (e.name || '').trim() || 'Einnahme';
      const id = D.neueId('ein');
      if (o) {
        await aendern((d) => einnahmeNameMerken(d, name) && d.einnahmen.push(Object.assign({ id, name, wieOft: 'einmalig', monat: R.periode(e.datum), kommtAn: 'sofort', selbststaendig: /Selbstständig/.test(name), istWerte: [] }, offeneEinnahmeWerte(o.offen))),
          { text: `${name}: Betrag offen (${R.offenText(o.offen)}) · ${o.offen.zaehlt ? 'zählt mit' : 'zählt nicht'}`, rueckgaengig: (d) => { d.einnahmen = d.einnahmen.filter((x) => x.id !== id); } });
        return;
      }
      await aendern((d) => einnahmeNameMerken(d, name) && d.einnahmen.push(Object.assign({ id, name, wieOft: 'einmalig', monat: R.periode(e.datum), betrag, sicher: true, status: 'fest', kommtAn: 'sofort', selbststaendig: /Selbstständig/.test(name), istWerte: [{ datum: e.datum, betrag }] }, (e.notiz || '').trim() ? { notiz: e.notiz.trim() } : {})), { text: `${name}: + ${R.euro(betrag)} eingetragen`, rueckgaengig: (d) => { d.einnahmen = d.einnahmen.filter((x) => x.id !== id); } });
    }
  },
  'kachel-dazu': async (el) => { const id = el.dataset.wert; z.ebenen.pop(); await aendern((d) => { d.einstellungen.kacheln = kachelListe().concat([{ id, breit: !!(KACHEL_KATALOG[id] && KACHEL_KATALOG[id].breit) }]); }, { text: 'Kachel hinzugefügt' }); },
  'kachel-breit': async (el) => { const id = oben().id; z.ebenen.pop(); await aendern((d) => { d.einstellungen.kacheln = kachelListe().map((k) => (k.id === id ? Object.assign({}, k, { breit: el.dataset.wert === '1' }) : k)); }, { text: el.dataset.wert === '1' ? 'Kachel jetzt ganze Breite' : 'Kachel jetzt halbe Breite', haptik: false }); },
  'kachel-weg': async () => { const id = oben().id; z.ebenen.pop(); await kachelEntfernen(id); },
  'ansicht-pro-monat': async (el) => { await aendern((d) => { d.einstellungen.ansichtProMonat = el.dataset.wert === '1'; }, false); },
  'verlauf-alle': () => { z.verlaufAlle = true; render(); },
  schliessen,
  'schliessen-schleier': (el, ev) => { if (ev.target === el) schliessen(); },
  mehr: () => { oben().mehr = !oben().mehr; renderEbenen(); },
  'toast-zu': () => { z.toast = null; renderEbenen(); },
  'toast-rueck': async () => { const r = z.toast && z.toast.rueckgaengig; z.toast = null; if (r) await aendern(r, { text: 'Rückgängig gemacht', haptik: 'tick' }); else renderEbenen(); },

  // Start
  'start-einrichten': () => { z.daten = D.leereDaten(); z.daten.einstellungen.gesehenVersion = APP_VERSION; oeffne(E.neueEinfuehrung(z.daten, true)); },
  'einfuehrung-erneut': () => {
    if (z.daten.einstellungen.einrichtungEntwurf) { AKTION['ef-fortsetzen'](); return; }
    // Mit Beispieldaten: von vorne mit leeren Daten, am Ende ersetzen die Angaben das Beispiel
    if (z.daten.beispiel) { const leer = D.leereDaten(); oeffne(Object.assign(E.neueEinfuehrung(leer, true), { basis: leer })); }
    else oeffne(E.neueEinfuehrung(z.daten, false));
  },
  'ef-wert': (el) => {
    let w = el.dataset.wert; if (w === 'ja') w = true; else if (w === 'nein') w = false;
    setzePfad(oben(), el.dataset.pfad, w); oben().fehler = null; renderEbenen();
  },
  'ef-waehlen': (el) => { haptik('tick');
    const liste = oben().listen[el.dataset.liste]; const i = Number(el.dataset.i); const p = liste[i];
    if (p.eigen) liste.splice(i, 1);
    else { p.gewaehlt = !p.gewaehlt; if (p.gewaehlt) { efAndereEinklappen(liste, p); p.zu = false; } else p.loeschen = false; }
    oben().fehler = null; renderEbenen();
  },
  // schon eingetragene Fixkosten in der Einrichtung bearbeiten: Werte übernehmen und Karte öffnen
  'ef-vorhanden': (el) => {
    const liste = oben().listen[el.dataset.liste]; const p = liste[Number(el.dataset.i)];
    const f = z.daten.fixkosten.find((x) => x.id === p.vorhandenId); if (!f) return;
    const anteil = f.meinAnteil == null ? 100 : Number(f.meinAnteil);
    efAndereEinklappen(liste, p);
    Object.assign(p, { gewaehlt: true, zu: false, loeschen: false, betragText: R.euro(f.betrag, false), wieOft: f.wieOft, tag: f.tag || 1, monat: f.monat || p.monat,
      geteilt: anteil < 100, meinText: anteil < 100 ? R.euro(Math.round(R.eigenerBetrag(f) * 100) / 100, false) : '', teiltMit: f.teiltMit || '' });
    oben().fehler = null; renderEbenen();
  },
  'ef-zu': (el) => {
    const eb = oben(); const zu = el.dataset.wert === '1';
    const p = el.dataset.pfad.split('.').reduce((o, k) => o[k], eb);
    p.zu = zu; eb.fehler = null; renderEbenen();
    if (!zu) { const k = document.querySelector(`[data-feld="${el.dataset.pfad}.betragText"]`); if (k) k.closest('.ef-posten').scrollIntoView({ block: 'nearest' }); }
  },
  'ef-eigen': (el) => {
    const liste = oben().listen[el.dataset.liste];
    const neu = { name: '', eigen: true, gewaehlt: true, wieOft: 'monatlich', tag: 1, monat: R.ymTeile(heuteYm()).monat, betragText: '', geteilt: false, meinText: '', teiltMit: '' };
    efAndereEinklappen(liste, neu); liste.push(neu);
    renderEbenen();
    const felder = document.querySelectorAll('.ef-posten input[data-feld$=".name"]'); if (felder.length) felder[felder.length - 1].focus();
  },
  'ef-ein-dazu': (el) => { haptik('tick');
    const eb = oben(); const n = el.dataset.wert;
    const i = n ? eb.einnahmen.findIndex((e) => e.name === n) : -1;
    if (i >= 0) eb.einnahmen.splice(i, 1); // nochmal antippen = wieder weg
    else efAndereEinklappen(eb.einnahmen, null), eb.einnahmen.push({ name: n, betragText: '', wieOft: 'monatlich', status: 'fest', monat: heuteYm() });
    eb.fehler = null; renderEbenen();
  },
  'ef-ausblenden': (el) => { const eb = oben(); eb.ausgeblendet = [...new Set([...(eb.ausgeblendet || []), el.dataset.wert])]; renderEbenen(); },
  'ef-einblenden': (el) => { const eb = oben(); eb.ausgeblendet = (eb.ausgeblendet || []).filter((k) => !k.startsWith(el.dataset.wert)); renderEbenen(); },
  'ef-kat-weg': (el) => {
    const eb = oben(); const id = el.dataset.liste; const weg = el.dataset.wert === '1';
    eb.kategorieWeg = Object.assign({}, eb.kategorieWeg, { [id]: weg });
    if (weg) { eb.listen[id].forEach((p) => { p.gewaehlt = false; }); eb.listen[id] = eb.listen[id].filter((p) => !p.eigen); }
    renderEbenen();
  },
  'ef-ein-weg': (el) => { oben().einnahmen.splice(Number(el.dataset.i), 1); renderEbenen(); },
  'ef-budget-an': (el) => { const b = oben().budgets[Number(el.dataset.i)]; b.an = !b.an; renderEbenen(); },
  'ef-budget-neu': () => { oben().budgets.push({ id: null, name: '', emoji: '', an: true, text: '', neu: true }); renderEbenen(); },
  'ef-merken': async () => { const eb = oben(); z.ebenen = []; z.ansicht = 'monat'; await efMerken(eb, true); },
  'ef-fortsetzen': () => { const ent = z.daten.einstellungen.einrichtungEntwurf; if (ent) oeffne(efAusEntwurf(ent)); },
  'ef-verwerfen': async () => {
    const alt = z.daten.einstellungen.einrichtungEntwurf;
    await aendern((d) => { delete d.einstellungen.einrichtungEntwurf; }, { text: 'Angefangene Einrichtung verworfen', rueckgaengig: (d) => { d.einstellungen.einrichtungEntwurf = alt; } });
  },
  'ef-eigen-chip': (el) => {
    haptik('tick');
    const liste = oben().listen[el.dataset.liste]; const p = liste[Number(el.dataset.i)];
    p.gewaehlt = !p.gewaehlt; if (p.gewaehlt) { efAndereEinklappen(liste, p); p.zu = false; }
    oben().fehler = null; renderEbenen();
  },
  'ef-weiter': async () => {
    const eb = oben();
    const fehler = E.pruefeSchritt(eb, zahl);
    if (fehler) { eb.fehler = fehler; renderEbenen(); return; }
    eb.fehler = null;
    if (E.SCHRITTE[eb.schritt] === 'fertig') {
      z.ebenen = []; z.ansicht = 'monat'; z.monat = heuteYm();
      if (eb.basis) {
        const vorher = kopie(z.daten);
        await aendern((d) => {
          const neu = E.anwenden(kopie(eb.basis), eb, zahl);
          neu.einstellungen = Object.assign({}, d.einstellungen, { ausgeblendet: neu.einstellungen.ausgeblendet, abgeschlossen: [] });
          delete neu.einstellungen.einrichtungEntwurf;
          Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, neu);
        }, { text: 'Eingerichtet, Beispieldaten ersetzt.', rueckgaengig: (d) => { Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, vorher); } });
      } else await aendern((d) => { E.anwenden(d, eb, zahl); delete d.einstellungen.einrichtungEntwurf; }, { text: 'Eingerichtet. Alles lässt sich antippen und ändern.' });
      return;
    }
    eb.schritt += 1; renderEbenen(); oben0();
    efMerken(eb, false);
  },
  'ef-zurueck': () => { const eb = oben(); if (eb.schritt > 0) { eb.schritt -= 1; eb.fehler = null; renderEbenen(); oben0(); } else schliessen(); },
  'ef-ueberspringen': () => { const eb = oben(); eb.schritt = E.SCHRITTE.length - 1; eb.fehler = null; renderEbenen(); oben0(); },
  'start-beispiel': async () => { z.daten = D.beispielDaten(); z.daten.einstellungen.gesehenVersion = APP_VERSION; z.ebenen = []; await aendern(() => {}, { text: 'Beispieldaten geladen. Später unter Einstellungen ersetzen oder entfernen.', haptik: false }); },
  'start-leer': async () => { z.daten = D.leereDaten(); z.daten.einstellungen.gesehenVersion = APP_VERSION; z.ebenen = []; await aendern(() => {}, false); oeffne(gehaltEbene(heuteYm())); },
  'beispiel-weg': () => oeffne({ art: 'frage', titel: 'Beispieldaten entfernen?', text: 'Alle Beispiel-Fixkosten, das Beispiel-Sparkonto und alle Buchungen werden gelöscht. Kategorien und Budgets bleiben.', ja: 'Entfernen', bei: async () => {
    const vorher = kopie(z.daten);
    await aendern((d) => { d.fixkosten = []; d.sparraten = []; d.uebertraege = []; d.buchungen = []; d.einnahmen.forEach((e) => { e.betrag = 0; e.istWerte = []; }); delete d.beispiel; }, { text: 'Beispieldaten entfernt', rueckgaengig: (d) => Object.assign(d, vorher) });
  } }),
  'frage-ja': async () => { const eb = z.ebenen.pop(); await eb.bei(); },

  // Fixkosten
  fixkosten: (el) => {
    const f = z.daten.fixkosten.find((x) => x.id === el.dataset.id);
    if (!f) return;
    const anteilF = f.meinAnteil == null ? 100 : Number(f.meinAnteil);
    const entwurf = Object.assign(kopie(f), { betragText: f.offen ? '' : R.euro(f.betrag, false), meinText: !f.offen && anteilF < 100 ? R.euro(Math.round(R.eigenerBetrag(f) * 100) / 100, false) : '' }, offenEntwurf(f));
    delete entwurf.offen;
    if (!entwurf.monat) entwurf.monat = R.ymTeile(heuteYm()).monat;
    entwurf.pauseVon = (f.pause && f.pause.von) || ''; entwurf.pauseBis = (f.pause && f.pause.bis) || ''; delete entwurf.pause;
    entwurf.leistungenText = leistungenZuText(f.leistungen); delete entwurf.leistungen;
    oeffne({ art: 'fixkosten', id: f.id, entwurf, altBetrag: Number(f.betrag) || 0, altAnteil: anteilF, warOffen: !!f.offen, mehr: !!(f.abo || f.pause || (f.meinAnteil != null && f.meinAnteil !== 100) || f.endetAm || f.kuendigungsfrist || f.konto || f.teiltMit) });
  },
  'fixkosten-neu': (el) => oeffne({ art: 'fixkosten', id: null, entwurf: { name: '', betragText: '', wieOft: 'monatlich', tag: 1, monat: R.ymTeile(heuteYm()).monat, kategorieId: el.dataset.kat || (fixKats()[0] || {}).id, abo: false, meinAnteil: 100, meinText: '', endetAm: null, kuendigungsfrist: null } }),
  'fk-rhythmus': (el) => { oben().entwurf.wieOft = el.dataset.wert; renderEbenen(); },
  'fk-monat': (el) => { oben().entwurf.monat = Number(el.dataset.wert); renderEbenen(); },
  'fk-tag': (el) => { const e = oben().entwurf; e.tag = Math.min(31, Math.max(1, e.tag + Number(el.dataset.wert))); renderEbenen(); },
  'tag-wahl': () => oeffne({ art: 'tag-wahl' }),
  'tag-gewaehlt': (el) => { z.ebenen.pop(); oben().entwurf.tag = Number(el.dataset.wert); renderEbenen(); },
  'fk-abo': () => { oben().entwurf.abo = !oben().entwurf.abo; renderEbenen(); },
  'fk-zweck': (el) => { const e = oben().entwurf; e.zweck = e.zweck === el.dataset.wert ? null : el.dataset.wert; renderEbenen(); },
  'fk-pause3': () => { const e = oben().entwurf; e.pauseVon = heuteYm(); e.pauseBis = R.ymPlus(heuteYm(), 2); renderEbenen(); },
  'fk-pause-weg': () => { const e = oben().entwurf; e.pauseVon = ''; e.pauseBis = ''; renderEbenen(); },
  'fk-kategorie': () => oeffne({ art: 'kategorie-wahl' }),
  'kategorie-gewaehlt': (el) => { z.ebenen.pop(); oben().entwurf.kategorieId = el.dataset.wert; renderEbenen(); },
  'kategorie-neu': () => oeffne({ art: 'kategorie', id: null, entwurf: { name: '', emoji: '', farbe: FARBEN[fixKats().length % FARBEN.length] } }),
  kategorie: (el) => { const k = R.kategorie(z.daten, el.dataset.id); if (k) oeffne({ art: 'kategorie', id: k.id, entwurf: { name: k.name, emoji: k.emoji || '', farbe: k.farbe } }); },
  'budgets-farbe': () => oeffne({ art: 'kategorie', id: null, nurFarbe: true, entwurf: { name: 'Budgets', farbe: z.daten.einstellungen.budgetFarbe || '#5d7d99' } }),
  'kn-emoji': (el) => { oben().entwurf.emoji = el.dataset.wert; renderEbenen(); },
  'kn-loeschen': async () => {
    const eb = oben(); const k = R.kategorie(z.daten, eb.id);
    const n = z.daten.fixkosten.filter((f) => f.kategorieId === eb.id).length;
    if (n) { eb.fehler = `In „${k.name}“ stehen noch ${n} Fixkosten. Verschiebe oder lösche sie zuerst.`; renderEbenen(); return; }
    const i = z.daten.kategorien.indexOf(k);
    z.ebenen.pop();
    await aendern((d) => { d.kategorien = d.kategorien.filter((x) => x.id !== eb.id); }, { text: `Kategorie „${k.name}“ gelöscht`, rueckgaengig: (d) => d.kategorien.splice(i, 0, k) });
  },
  'kn-farbe': (el) => { oben().entwurf.farbe = el.dataset.wert; renderEbenen(); },
  'kn-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    if (eb.nurFarbe) { z.ebenen.pop(); await aendern((d) => { d.einstellungen.budgetFarbe = e.farbe; }, { text: 'Farbe gespeichert' }); return; }
    const name = (e.name || '').trim();
    if (!name) { eb.fehler = 'Bitte einen Namen eintragen.'; renderEbenen(); return; }
    const emoji = (e.emoji || '').trim();
    z.ebenen.pop();
    if (eb.id) { await aendern((d) => { Object.assign(R.kategorie(d, eb.id), { name, emoji, farbe: e.farbe }); }, { text: `${name} gespeichert` }); return; }
    const id = D.neueId('kat');
    // kommt aus der Kategorie-Wahl einer Fixkosten-Seite? Dann dort gleich auswählen
    if (oben() && oben().art === 'kategorie-wahl') { z.ebenen.pop(); oben().entwurf.kategorieId = id; }
    await aendern((d) => d.kategorien.splice(d.kategorien.filter((k) => k.art === 'fix').length, 0, { id, name, emoji, art: 'fix', farbe: e.farbe }), { text: `Kategorie „${name}“ angelegt` });
  },
  'fk-speichern': async () => {
    const eb = oben(); const f = eb.entwurf;
    const o = f.unbekannt ? offenAus(f, true) : null;
    if (o && o.fehler) { eb.fehler = o.fehler; renderEbenen(); return; }
    const betrag = o ? o.betrag : zahl(f.betragText);
    // bei unbekanntem Betrag bleibt der bisherige Anteil in % stehen
    const anteil = o ? (f.meinAnteil == null ? 100 : Number(f.meinAnteil) || 100) : fkAnteil(f);
    const etag = String(f.erstattungTag || '').trim() ? zahl(String(f.erstattungTag)) : null;
    if (!f.name.trim()) { eb.fehler = 'Bitte einen Namen eintragen.'; renderEbenen(); return; }
    if (!o && (isNaN(betrag) || betrag <= 0)) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen – oder „? Betrag unbekannt“ wählen.'; renderEbenen(); return; }
    if (anteil === null) { eb.fehler = `Dein Teil muss mehr als 0 € und höchstens ${R.euro(betrag)} sein (leer = du zahlst alles).`; renderEbenen(); return; }
    if (etag !== null && (isNaN(etag) || etag < 1 || etag > 31)) { eb.fehler = 'Der Tag der Überweisung muss zwischen 1 und 31 liegen.'; renderEbenen(); return; }
    const pv = f.pauseVon || '', pb = f.pauseBis || '';
    if ((pv && !pb) || (!pv && pb)) { eb.fehler = 'Für die Pause bitte beide Monate eintragen – oder „Keine Pause“.'; renderEbenen(); return; }
    if (pv && pb && pb < pv) { eb.fehler = 'Die Pause muss nach ihrem Beginn enden.'; renderEbenen(); return; }
    const fertig = { id: eb.id || D.neueId('fk'), name: f.name.trim(), betrag, wieOft: f.wieOft, tag: f.tag, monat: f.wieOft === 'monatlich' ? null : f.monat, kategorieId: f.kategorieId, abo: !!f.abo, meinAnteil: anteil, endetAm: f.endetAm || null, kuendigungsfrist: f.kuendigungsfrist || null,
      teiltMit: anteil < 100 ? (f.teiltMit || '').trim() || null : null, erstattungTag: anteil < 100 && etag ? Math.round(etag) : null, konto: (f.konto || '').trim() || null,
      zweck: f.abo && f.zweck ? f.zweck : null, pause: pv && pb ? { von: pv, bis: pb } : null };
    const lst = leistungenAusText(f.leistungenText); if (lst.length) fertig.leistungen = lst;
    z.ebenen.pop();
    // v27: „gilt ab“ – alte Monate behalten den alten Betrag, außer bei „schon immer“
    const geaendert = !!eb.id && !o && !eb.warOffen && (Math.abs(betrag - eb.altBetrag) > 0.004 || Math.abs(anteil - eb.altAnteil) > 0.004);
    const ab = !geaendert ? null : giltAbMonat(f);
    await aendern((d) => {
      const i = d.fixkosten.findIndex((x) => x.id === fertig.id);
      let neu = fertig;
      if (i >= 0) {
        const alt = Object.assign({}, d.fixkosten[i]);
        if (Array.isArray(f.frueher)) alt.frueher = f.frueher;
        neu = R.betragAendern(alt, fertig, ab);
        if (neu.frueher && !neu.frueher.length) delete neu.frueher;
      }
      if (o) neu.offen = o.offen; else delete neu.offen;
      if (!fertig.leistungen) delete neu.leistungen;
      if (i >= 0) d.fixkosten[i] = neu; else d.fixkosten.push(neu);
    }, { text: o ? `${fertig.name}: Betrag offen (${R.offenText(o.offen)}) · ${o.offen.zaehlt ? 'zählt mit' : 'zählt nicht'}` : `${fertig.name} gespeichert${ab ? ` · neuer Betrag ab ${monatsName(ab)}` : geaendert ? ' · gilt für alle Monate' : ''}` });
  },
  'fk-loeschen': async () => {
    const id = oben().id; const f = z.daten.fixkosten.find((x) => x.id === id); const i = z.daten.fixkosten.indexOf(f);
    z.ebenen.pop();
    await aendern((d) => { d.fixkosten = d.fixkosten.filter((x) => x.id !== id); }, { text: `${f.name} gelöscht`, rueckgaengig: (d) => d.fixkosten.splice(i, 0, f) });
  },

  // Budgets
  budget: (el) => {
    const k = R.kategorie(z.daten, el.dataset.id); if (!k) return;
    oeffne({ art: 'budget', id: k.id, entwurf: { konsum: R.istKonsum(z.daten, k), name: k.name, emoji: k.emoji || '', budgetText: R.euro(k.budget || 0, false), schritte: [...(k.schritte || [5, 10])], frage: k.frage || 'Wo?', chips: [...(k.chips || [])] } });
  },
  'bu-konsum': () => { const e = oben().entwurf; e.konsum = !e.konsum; haptik('tick'); renderEbenen(); },
  'budget-neu': () => oeffne({ art: 'budget', id: null, entwurf: { konsum: !!R.konsumKonto(z.daten), name: '', budgetText: '', schritte: [-5, 5, 10], frage: 'Wo?', chips: [] } }),
  'bu-schritt': (el) => {
    const e = oben().entwurf; const w = Number(el.dataset.wert);
    if (e.schritte.includes(w)) e.schritte = e.schritte.filter((x) => x !== w);
    else { e.schritte.push(w); if (e.schritte.length > 3) e.schritte.shift(); }
    e.schritte.sort((a, b) => a - b);
    renderEbenen();
  },
  'bu-emoji': (el) => { oben().entwurf.emoji = el.dataset.wert; renderEbenen(); },
  'bu-frage': (el) => { oben().entwurf.frage = el.dataset.wert; renderEbenen(); },
  'bu-chip-weg': (el) => { oben().entwurf.chips.splice(Number(el.dataset.wert), 1); renderEbenen(); },
  'bu-chip-dazu': () => { const e = oben().entwurf; const t = (e.neuerChip || '').trim(); if (t && !e.chips.includes(t)) e.chips.push(t); e.neuerChip = ''; renderEbenen(); },
  'bu-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const budget = e.budgetText.trim() === '' ? 0 : zahl(e.budgetText);
    if (!e.name.trim()) { eb.fehler = 'Bitte einen Namen eintragen.'; renderEbenen(); return; }
    if (isNaN(budget) || budget < 0) { eb.fehler = 'Bitte ein Budget ab 0 € eintragen.'; renderEbenen(); return; }
    if (!e.schritte.some((w) => w > 0)) { eb.fehler = 'Mindestens ein Plus-Knopf wird gebraucht.'; renderEbenen(); return; }
    const t = (e.neuerChip || '').trim(); if (t && !e.chips.includes(t)) e.chips.push(t);
    const werte = { name: e.name.trim(), emoji: (e.emoji || '').trim(), budget, schritte: e.schritte, frage: e.frage, chips: e.chips };
    z.ebenen.pop();
    await aendern((d) => {
      let k = d.kategorien.find((x) => x.id === eb.id);
      if (k) Object.assign(k, werte); else { k = Object.assign({ id: D.neueId('kat'), art: 'budget', symbol: 'sonstiges' }, werte); d.kategorien.push(k); }
      const kk = R.konsumKonto(d);
      if (kk && e.konsum) k.kontoId = kk.id; else if (kk && k.kontoId === kk.id) delete k.kontoId;
    }, { text: `${werte.name} gespeichert` });
  },
  'bu-loeschen': () => {
    const id = oben().id; const k = R.kategorie(z.daten, id);
    const n = z.daten.buchungen.filter((b) => b.kategorieId === id).length;
    oeffne({ art: 'frage', titel: `${k.name} löschen?`, text: n ? `Dazu ${n === 1 ? 'gibt es 1 Buchung. Sie wird' : `gibt es ${n} Buchungen. Sie werden`} mitgelöscht. Widgets für dieses Budget zeigen danach „Kategorie wählen“.` : 'Widgets für dieses Budget zeigen danach „Kategorie wählen“.', ja: 'Löschen', bei: async () => {
      z.ebenen.pop();
      const vorher = { k: kopie(k), i: z.daten.kategorien.indexOf(k), b: z.daten.buchungen.filter((b) => b.kategorieId === id) };
      await aendern((d) => { d.kategorien = d.kategorien.filter((x) => x.id !== id); d.buchungen = d.buchungen.filter((b) => b.kategorieId !== id); }, { text: `${k.name} gelöscht`, rueckgaengig: (d) => { d.kategorien.splice(vorher.i, 0, vorher.k); d.buchungen.push(...vorher.b); } });
    } });
  },

  // Gehalt
  gehalt: (el) => { z.blinkGehalt = null; oeffne(gehaltEbene(el.dataset.monat || z.monat)); },
  'ge-stimmt': async (el) => {
    const s = el.dataset.monat; const g = gehalt(); const betrag = R.einnahmeIm(g, s).schaetzung;
    await aendern((d) => { const x = R.gehaltVon(d); x.istWerte = (x.istWerte || []).filter((w) => R.gehaltMonat(w.datum) !== s); x.istWerte.push({ datum: R.gehaltDatum(x, s), betrag }); },
      { text: `Gehalt ${monatsName(s)}: ${R.euroRund(betrag)} bestätigt`, rueckgaengig: (d) => { const x = R.gehaltVon(d); x.istWerte = x.istWerte.filter((w) => R.gehaltMonat(w.datum) !== s); } });
  },
  'ge-anders': (el) => {
    // zum Verlauf: das Gehalt blinkt, antippen zum Korrigieren
    const s = el.dataset.monat;
    z.ansicht = 'verlauf'; z.bearbeiten = false; z.blinkGehalt = s; render();
    setTimeout(() => { if (z.blinkGehalt === s) z.blinkGehalt = null; }, 4000);
    setTimeout(() => {
      const ziel = document.querySelector(`.eintrag[data-a="gehalt"][data-monat="${s}"]`);
      if (ziel) ziel.scrollIntoView({ block: 'center', behavior: 'smooth' });
      zeigeToast(`${gehalt().name} ${monatsName(s)} antippen und den echten Betrag eintragen`, null, 'info');
    }, 80);
  },
  'ge-schnitt': () => { const eb = oben(); const st = R.gehaltStatistik(gehalt(), 3); if (st.anzahl) { eb.schaetzungText = R.euro(Math.round(st.schnitt), false); renderEbenen(); } },
  'me-gehalt': async () => {
    const eb = oben(); const s = eb.monat; const f = document.getElementById('me-gehalt');
    const betrag = zahl(f ? f.value : '');
    if (isNaN(betrag) || betrag < 0) { eb.fehler = 'Bitte den Betrag eintragen, der angekommen ist.'; renderEbenen(); return; }
    eb.fehler = null;
    await aendern((d) => { const x = R.gehaltVon(d); x.istWerte = (x.istWerte || []).filter((w) => R.gehaltMonat(w.datum) !== s); x.istWerte.push({ datum: R.gehaltDatum(x, s), betrag }); },
      { text: `Gehalt ${monatsName(s)}: ${R.euroRund(betrag)} eingetragen` });
    eb.entwurf.betragText = R.euro(Math.max(0, R.uebrigIm(z.daten, s).uebrig), false); renderEbenen();
  },
  'ge-ankunft': (el) => { gehalt().kommtAn = el.dataset.wert; renderEbenen(); },
  'of-an': () => {
    const e = oben().entwurf || oben();
    e.unbekannt = !e.unbekannt;
    if (e.unbekannt && e.zaehlt === undefined) e.zaehlt = true;
    oben().fehler = null; haptik('tick'); renderEbenen();
    const f = document.getElementById(e.unbekannt ? 'of-von' : 'et-betrag') || document.querySelector('.sheet [data-feld="betragText"], .seite:last-of-type [data-feld="betragText"]');
    if (f) f.focus();
  },
  'of-zaehlt': (el) => { const e = oben().entwurf || oben(); e.zaehlt = el.dataset.wert === '1'; oben().fehler = null; haptik('tick'); renderEbenen(); },
  offene: () => oeffne({ art: 'offene' }),
  'of-um': async (el) => {
    const x = R.offenFinden(z.daten, el.dataset.typ, el.dataset.id); if (!x) return;
    const an = !x.offen.zaehlt;
    if (an && !R.offenSpanne(x.offen).hat) { zeigeToast('Zum Mitrechnen erst ungefähr einen Wert eintragen (Eintrag antippen)', null, 'info'); return; }
    const kosten = el.dataset.typ !== 'einnahme'; const sp = R.offenSpanne(x.offen);
    const oben0 = (document.querySelector('.seite:last-of-type') || {}).scrollTop || 0;
    await aendern((d) => R.offenZaehltSetzen(d, el.dataset.typ, el.dataset.id, an),
      { text: an ? `${el.dataset.name}: zählt jetzt mit (${R.euro(kosten ? sp.bis : sp.von)})` : `${el.dataset.name}: zählt nicht mehr mit`, haptik: 'tick' });
    const seiteJetzt = document.querySelector('.seite:last-of-type'); if (seiteJetzt) seiteJetzt.scrollTop = oben0;
  },
  'of-alle': async (el) => {
    const an = el.dataset.wert === '1';
    const liste = R.offeneListe(z.daten).filter((x) => !!x.eintrag.offen.zaehlt !== an && (!an || R.offenSpanne(x.eintrag.offen).hat));
    if (!liste.length) { zeigeToast(an ? 'Alle mit Schätzung zählen schon mit' : 'Es zählt schon keiner mit', null, 'info'); return; }
    const vorher = liste.map((x) => [x.typ, x.id, !an]);
    await aendern((d) => liste.forEach((x) => R.offenZaehltSetzen(d, x.typ, x.id, an)),
      { text: liste.length === 1 ? `1 offener Betrag zählt ${an ? 'jetzt mit' : 'nicht mehr mit'}` : `${liste.length} offene Beträge zählen ${an ? 'jetzt mit' : 'nicht mehr mit'}`, rueckgaengig: (d) => vorher.forEach(([t, id, w]) => R.offenZaehltSetzen(d, t, id, w)) });
  },
  'of-oeffnen': (el) => {
    const { typ, id } = el.dataset;
    if (typ === 'fixkosten') AKTION.fixkosten({ dataset: { id } });
    else if (typ === 'einnahme') AKTION.einnahme({ dataset: { id, monat: heuteYm() } });
    else if (typ === 'buchung') AKTION.buchung({ dataset: { id } });
    else if (typ === 'konto') AKTION.sparkonto({ dataset: { id } });
  },
  gehaltsrechner: (el) => {
    const gespeichert = z.daten.einstellungen.gehaltsrechner;
    oeffne({ art: 'gehaltsrechner', monat: el.dataset.monat || heuteYm(), entwurf: Object.assign({}, DRK.STANDARD, gespeichert || {}) });
  },
  'gr-wahl': (el) => { const eb = oben(); eb.entwurf[el.dataset.feld] = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'gr-offen': (el) => { const e = oben().entwurf; e[el.dataset.feld + 'Offen'] = !e[el.dataset.feld + 'Offen']; haptik('tick'); renderEbenen(); },
  'gr-schalter': (el) => { const eb = oben(); eb.entwurf[el.dataset.feld] = !eb.entwurf[el.dataset.feld]; haptik('tick'); renderEbenen(); },
  'gr-merken': async () => {
    const e = Object.assign({}, oben().entwurf);
    await aendern((d) => { d.einstellungen.gehaltsrechner = e; }, { text: 'Eingaben im Gehaltsrechner gemerkt' });
  },
  'gr-uebernehmen': async (el) => {
    const eb = oben();
    const netto = Math.round(Number(el.dataset.wert) * 100) / 100;
    const e = Object.assign({}, eb.entwurf);
    const vorher = gehalt().betrag;
    z.ebenen.pop();
    if (oben() && oben().art === 'gehalt') z.ebenen.pop(); // vom Gehalt-Fenster aus geöffnet: beide schließen
    await aendern((d) => { R.gehaltVon(d).betrag = netto; d.einstellungen.gehaltsrechner = e; },
      { text: `Gehalt-Schätzung: ${R.euroRund(netto)} übernommen`, rueckgaengig: (d) => { R.gehaltVon(d).betrag = vorher; } });
  },
  'gr-jsz': async (el) => {
    const netto = Math.round(Number(el.dataset.wert) * 100) / 100;
    const h = heuteYm();
    const jahr = R.ymTeile(h).jahr + (R.ymTeile(h).monat > 11 ? 1 : 0);
    const monat = jahr + '-11';
    const alt = z.daten.einnahmen.find((x) => x.name === 'Jahressonderzahlung' && x.monat === monat);
    const id = alt ? alt.id : 'e' + Date.now().toString(36);
    await aendern((d) => {
      const x = d.einnahmen.find((y) => y.id === id);
      if (x) x.betrag = netto;
      else d.einnahmen.push({ id, name: 'Jahressonderzahlung', wieOft: 'einmalig', monat, betrag: netto, sicher: false, status: 'fest', kommtAn: 'sofort', istWerte: [] });
    }, { text: `Jahressonderzahlung ≈ ${R.euroRund(netto)} im November ${jahr} eingetragen`, rueckgaengig: (d) => { if (alt) d.einnahmen.find((y) => y.id === id).betrag = alt.betrag; else d.einnahmen = d.einnahmen.filter((y) => y.id !== id); } });
  },
  'ge-speichern': async () => {
    const eb = oben();
    const schaetzung = zahl(eb.schaetzungText);
    const ist = eb.istText.trim() === '' ? null : zahl(eb.istText);
    const tag = zahl(eb.tagText);
    if (isNaN(schaetzung) || schaetzung < 0) { eb.fehler = 'Bitte eine Schätzung ab 0 € eintragen.'; renderEbenen(); return; }
    if (ist !== null && (isNaN(ist) || ist < 0)) { eb.fehler = 'Der Betrag ist keine Zahl.'; renderEbenen(); return; }
    z.ebenen.pop();
    await aendern((d) => {
      const g = R.gehaltVon(d);
      g.betrag = schaetzung;
      if (g.kommtAn === 'Tag') g.ankunftTag = isNaN(tag) ? 1 : Math.min(31, Math.max(1, Math.round(tag)));
      g.istWerte = g.istWerte.filter((w) => R.gehaltMonat(w.datum) !== eb.monat);
      if (ist !== null) g.istWerte.push({ datum: R.gehaltDatum(g, eb.monat), betrag: ist });
    }, { text: ist !== null ? `Gehalt ${monatsName(eb.monat)}: ${R.euroRund(ist)} eingetragen` : 'Gehalt gespeichert' });
  },

  // Versicherungen und Schulden (v34)
  'vers-neu': () => { const k = R.kategorie(z.daten, 'versicherungen') || z.daten.kategorien.find((x) => x.art === 'fix' && /versicher/i.test(x.name)); AKTION['fixkosten-neu']({ dataset: { kat: k ? k.id : '' } }); },
  'schuld-neu': () => oeffne({ art: 'schuld', id: null, entwurf: { name: '', betragText: '', datum: heute(), notiz: '' } }),
  schuld: (el) => { const x = (z.daten.schulden || []).find((y) => y.id === el.dataset.id); if (x) oeffne({ art: 'schuld', id: x.id, entwurf: { name: x.name, betragText: R.euro(x.betrag, false), datum: x.datum || '', notiz: x.notiz || '' } }); },
  'schuld-speichern': async () => {
    const eb = oben(); const e = eb.entwurf; const betrag = zahl(e.betragText);
    if (!e.name.trim()) { eb.fehler = 'Bitte eintragen, bei wem.'; renderEbenen(); return; }
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen.'; renderEbenen(); return; }
    z.ebenen.pop();
    const id = eb.id || D.neueId('sch'); const neu = !eb.id;
    await aendern((d) => {
      if (!Array.isArray(d.schulden)) d.schulden = [];
      const werte = { name: e.name.trim(), betrag, datum: e.datum || null, notiz: (e.notiz || '').trim() || null };
      const x = d.schulden.find((y) => y.id === id);
      if (x) Object.assign(x, werte); else d.schulden.push(Object.assign({ id, bewegungen: [] }, werte));
      // erste Schuld: Kachel „Schulden“ in die Übersicht
      if (neu) { const l = Array.isArray(d.einstellungen.kacheln) ? d.einstellungen.kacheln : STANDARD_KACHELN.map((k) => Object.assign({}, k)); if (!l.some((k) => k.id === 'schulden')) l.push({ id: 'schulden', breit: true }); d.einstellungen.kacheln = l; }
    }, { text: neu ? `Schulden bei ${e.name.trim()}: ${R.euro(betrag)}` : `${e.name.trim()} gespeichert` });
  },
  'schuld-loeschen': () => {
    const id = oben().id; const x = z.daten.schulden.find((y) => y.id === id);
    oeffne({ art: 'frage', titel: `${x.name} löschen?`, text: 'Der Eintrag und sein Verlauf werden gelöscht.', ja: 'Löschen', bei: async () => {
      z.ebenen.pop();
      const i = z.daten.schulden.indexOf(x); const alt = kopie(x);
      await aendern((d) => { d.schulden = d.schulden.filter((y) => y.id !== id); }, { text: `${x.name} gelöscht`, rueckgaengig: (d) => { d.schulden.splice(i, 0, alt); } });
    } });
  },
  'schuld-zahlung': (el) => { const x = z.daten.schulden.find((y) => y.id === oben().id); oeffne({ art: 'schuld-zahlung', id: x.id, artZ: el.dataset.wert, betragText: '', datum: heute() }); setTimeout(() => { const f = document.getElementById('sz-betrag'); if (f) f.focus(); }, 60); },
  'sz-alles': () => { const eb = oben(); const x = z.daten.schulden.find((y) => y.id === eb.id); eb.betragText = R.euro(R.schuldOffen(x), false); renderEbenen(); },
  'sz-speichern': async () => {
    const eb = oben(); const betrag = zahl(eb.betragText);
    const x = z.daten.schulden.find((y) => y.id === eb.id);
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen.'; renderEbenen(); return; }
    if (eb.artZ === 'zurueck' && betrag > R.schuldOffen(x) + 0.005) { eb.fehler = `Offen sind nur noch ${R.euro(R.schuldOffen(x))}.`; renderEbenen(); return; }
    if (!eb.datum) { eb.fehler = 'Bitte ein Datum wählen.'; renderEbenen(); return; }
    z.ebenen.pop();
    const id = D.neueId('sb');
    await aendern((d) => { const y = d.schulden.find((q) => q.id === x.id); if (!Array.isArray(y.bewegungen)) y.bewegungen = []; y.bewegungen.push({ id, datum: eb.datum, betrag, art: eb.artZ }); },
      { text: eb.artZ === 'zurueck' ? (R.schuldOffen(x) - betrag <= 0.005 ? `${x.name}: alles zurückgezahlt ✓` : `${x.name}: ${R.euro(betrag)} zurückgezahlt, offen ${R.euro(R.schuldOffen(x) - betrag)}`) : `${x.name}: ${R.euro(betrag)} mehr geliehen`,
        rueckgaengig: (d) => { const y = d.schulden.find((q) => q.id === x.id); y.bewegungen = y.bewegungen.filter((b) => b.id !== id); } });
  },
  'schuld-bew-weg': async (el) => {
    const sid = oben().id; const bid = el.dataset.wert; const x = z.daten.schulden.find((y) => y.id === sid); const b = x.bewegungen.find((q) => q.id === bid);
    await aendern((d) => { const y = d.schulden.find((q) => q.id === sid); y.bewegungen = y.bewegungen.filter((q) => q.id !== bid); }, { text: 'Eintrag gelöscht', rueckgaengig: (d) => { d.schulden.find((q) => q.id === sid).bewegungen.push(b); } });
  },

  // Konsumkonto (v31)
  'konsum-ende': () => { const kr = R.konsumRest(z.daten, heute()); if (!kr) return; oeffne({ art: 'konsumende', entwurf: { betragText: R.euro(Math.abs(kr.rest), false) } }); },
  'ke-lassen': async () => {
    const kr = R.konsumRest(z.daten, heute()); z.ebenen.pop(); if (!kr) { renderEbenen(); return; }
    await aendern((d) => konsumAbschliessen(d, kr.monat), { text: kr.rest > 0 ? `${R.euroRund(kr.rest)} bleiben auf dem Konsumkonto` : 'Konsum: so gelassen', rueckgaengig: (d) => konsumWiederOffen(d, kr.monat) });
  },
  'ke-zurueck': () => konsumRestWeg(null),
  'ke-spar': (el) => konsumRestWeg(el.dataset.wert),
  'ke-ausgleich': async () => {
    const kr = R.konsumRest(z.daten, heute()); const kk = R.konsumKonto(z.daten); z.ebenen.pop(); if (!kr || !kk) { renderEbenen(); return; }
    const id = D.neueId('ue'); const betrag = Math.round(-kr.rest * 100) / 100;
    await aendern((d) => { if (!Array.isArray(d.uebertraege)) d.uebertraege = []; d.uebertraege.push({ id, datum: heute(), betrag, kontoId: kk.id, angelegt: new Date().toISOString() }); konsumAbschliessen(d, kr.monat); },
      { text: `${R.euro(betrag)} aufs ${kk.name} übertragen`, rueckgaengig: (d) => { d.uebertraege = d.uebertraege.filter((x) => x.id !== id); konsumWiederOffen(d, kr.monat); } });
  },
  'konsum-kat': async (el) => {
    const kk = R.konsumKonto(z.daten); if (!kk) return;
    const id = el.dataset.wert; const k = R.kategorie(z.daten, id); const an = !R.istKonsum(z.daten, k, kk);
    haptik('tick');
    await aendern((d) => { const x = d.kategorien.find((y) => y.id === id); if (an) x.kontoId = kk.id; else delete x.kontoId; },
      { text: an ? `${k.name} zahlst du jetzt vom ${kk.name}` : `${k.name} zählt wieder in „Bleibt übrig“`, rueckgaengig: (d) => { const x = d.kategorien.find((y) => y.id === id); if (an) delete x.kontoId; else x.kontoId = kk.id; } });
  },

  // Sparkonto
  sparkonto: (el) => {
    const sp = z.daten.sparraten.find((x) => x.id === el.dataset.id);
    if (sp) oeffne({ art: 'sparkonto', id: sp.id, entwurf: { ...offenEntwurf(sp), art: R.kontoArt(sp), name: sp.name, betragText: sp.offen ? '' : R.euro(sp.betrag, false), tagText: String(sp.tag || 1), standText: R.kontoArt(sp) === 'extern' ? '' : R.euro(R.kontoArt(sp) === 'konsum' ? R.konsumStand(z.daten, heute()) : R.sparStand(sp, heute(), z.daten), false), zielText: Number(sp.ziel) > 0 ? R.euro(sp.ziel, false) : '', zielBis: sp.zielBis || '' } });
    else oeffne({ art: 'sparkonto', id: null, entwurf: { art: 'sparen', name: R.sparratenNormal(z.daten).length ? '' : 'Sparkonto', betragText: '', tagText: '1', standText: '0', zielText: '', zielBis: '' } });
  },
  'sp-art': (el) => {
    const e = oben().entwurf; const vorher = e.art; e.art = el.dataset.wert;
    if (e.art === 'konsum' && (!e.name.trim() || KONTO_NAMEN[vorher === 'konsum' ? 'konsum' : vorher === 'extern' ? 'extern' : 'sparen'].includes(e.name) || e.name === 'Sparkonto')) e.name = 'Konsumkonto';
    if (e.art === 'konsum' && vorher === 'extern') e.standText = '';
    renderEbenen();
  },
  'sp-name': (el) => { oben().entwurf.name = el.dataset.wert; renderEbenen(); },
  'sp-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const o = e.unbekannt ? offenAus(e, true) : null;
    if (o && o.fehler) { eb.fehler = o.fehler; renderEbenen(); return; }
    const betrag = o ? o.betrag : e.betragText.trim() ? zahl(e.betragText) : 0; const tag = zahl(e.tagText); const stand = e.art === 'extern' ? 0 : zahl(e.standText || '0');
    if (!e.name.trim()) { eb.fehler = 'Bitte einen Namen eintragen.'; renderEbenen(); return; }
    if (e.art === 'konsum' && !String(e.standText || '').trim()) { eb.fehler = 'Bitte eintragen, was heute auf dem Konto ist.'; renderEbenen(); return; }
    if (isNaN(betrag) || betrag < 0) { eb.fehler = 'Bitte eine Rate ab 0 € eintragen.'; renderEbenen(); return; }
    if (isNaN(tag) || tag < 1 || tag > 31) { eb.fehler = 'Der Tag muss zwischen 1 und 31 liegen.'; renderEbenen(); return; }
    if (isNaN(stand)) { eb.fehler = 'Der Stand ist keine Zahl.'; renderEbenen(); return; }
    const ziel = e.art === 'extern' || e.art === 'konsum' || !String(e.zielText || '').trim() ? null : zahl(e.zielText);
    if (ziel !== null && (isNaN(ziel) || ziel <= 0)) { eb.fehler = 'Das Sparziel muss über 0 € liegen (oder leer lassen).'; renderEbenen(); return; }
    z.ebenen.pop();
    const neuId = eb.id || D.neueId('spar');
    const unten = z.ebenen[z.ebenen.length - 1];
    if (unten && unten.wartetAufKonto) { unten.entwurf.kontoId = neuId; unten.wartetAufKonto = false; unten.fehler = null; }
    const neuKonsum = e.art === 'konsum' && !R.konsumKonto(z.daten);
    let zugeordnet = 0;
    await aendern((d) => {
      const werte = { name: e.name.trim(), betrag, tag: Math.round(tag), stand, standDatum: heute(), standZeit: new Date().toISOString(), art: e.art === 'extern' || e.art === 'konsum' ? e.art : undefined, ziel, zielBis: ziel && e.zielBis ? e.zielBis : null };
      const sp = d.sparraten.find((x) => x.id === eb.id);
      if (o) werte.offen = o.offen;
      if (sp) { Object.assign(sp, werte); if (!o) delete sp.offen; if (!werte.art) delete sp.art; } else d.sparraten.push(Object.assign({ id: neuId }, werte));
      // v31: neues Konsumkonto → alle Budgets ohne eigenes Konto laufen darüber, Kachel „Konsum“ nach vorn
      if (neuKonsum) {
        for (const k of d.kategorien) if (k.art === 'budget' && !k.kontoId) { k.kontoId = neuId; zugeordnet++; }
        const l = Array.isArray(d.einstellungen.kacheln) ? d.einstellungen.kacheln : STANDARD_KACHELN.map((x) => Object.assign({}, x));
        if (!l.some((x) => x.id === 'konsum')) l.unshift({ id: 'konsum', breit: true });
        d.einstellungen.kacheln = l;
      }
    }, { text: o ? `${e.name.trim()}: Übertrag offen (${R.offenText(o.offen)}) · ${o.offen.zaehlt ? 'zählt mit' : 'zählt nicht'}` : neuKonsum ? `${e.name.trim()} eingerichtet` : `${e.name.trim()} gespeichert` });
    if (neuKonsum) zeigeToast(`${e.name.trim()} eingerichtet · ${zugeordnet === 1 ? '1 Kategorie läuft' : zugeordnet + ' Kategorien laufen'} darüber. Ändern: Seite „Konsum“.`);
  },
  police: (el) => oeffne({ art: 'police', id: el.dataset.id }),
  tab: (el) => { z.tab = el.dataset.wert; z.ebenen = []; z.bearbeiten = false; if (z.tab === 'heute') { z.ansicht = 'monat'; z.monat = heuteYm(); } haptik('tick'); window.scrollTo(0, 0); render(); },
  'tab-verlauf': () => { z.tab = 'heute'; z.ansicht = 'verlauf'; window.scrollTo(0, 0); render(); },
  'aw-zwei': (el) => { z.aw = Object.assign({}, z.aw, { zwei: el.dataset.wert === '1', offset: 0, tag: null, kat: null }); haptik('tick'); render(); },
  'aw-offset': (el) => { z.aw = Object.assign({}, z.aw, { offset: Math.min(0, z.aw.offset + Number(el.dataset.wert)), tag: null, kat: null }); render(); },
  'aw-tag': (el) => { z.aw = Object.assign({}, z.aw, { tag: el.dataset.wert, kat: null }); haptik('tick'); render(); },
  'aw-kat': (el) => { z.aw = Object.assign({}, z.aw, { kat: z.aw.kat === el.dataset.wert ? null : el.dataset.wert }); haptik('tick'); render(); },
  ausblick: () => oeffne({ art: 'ausblick' }),
  jahrmonat: () => { jmZustand(); oeffne({ art: 'jm' }); },
  'jm-ansicht': (el) => { z.jm.jahr = el.dataset.wert === 'jahr'; haptik('tick'); renderEbenen(); },
  'jm-was': (el) => { z.jm.alltag = el.dataset.wert === 'alltag'; haptik('tick'); renderEbenen(); },
  'jm-kreis': (el) => { z.jm.kreis = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'jm-basis': (el) => { z.jm.basis = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'jm-monat': (el) => { z.jm.monat = el.dataset.wert; z.jm.jahr = false; haptik('tick'); renderEbenen(); },
  'jm-blatt': (el) => { const n = Number(el.dataset.wert), jm = z.jm;
    if (jm.jahr) { const j = Number(jm.monat.slice(0, 4)) + n; const ziel = `${j}-12` <= heuteYm() ? `${j}-12` : heuteYm(); jm.monat = ziel; }
    else jm.monat = R.ymPlus(jm.monat, n);
    haptik('tick'); renderEbenen(); },
  regel: () => oeffne({ art: 'regel', offen: null, basis: (z.jm && z.jm.basis) || 'netto', entwurf: JSON.parse(JSON.stringify(AW.vermoegenVorschlag(z.daten, AW.regel(z.daten), heute()))) }),
  'rg-vorlage': (el) => { const eb = oben(); eb.entwurf = AW.vermoegenVorschlag(z.daten, AW.regelVorlage(z.daten, el.dataset.wert), heute()); eb.offen = null; haptik('tick'); renderEbenen(); },
  'rg-ziel': (el) => { const t = oben().entwurf[Number(el.dataset.i)], n = Number(el.dataset.wert);
    t.ziel = t.ziel == null ? (n > 0 ? 0 : null) : n < 0 && t.ziel === 0 ? null : Math.max(0, Math.min(100, t.ziel + n)); haptik('tick'); renderEbenen(); },
  'rg-art': (el) => { oben().entwurf[Number(el.dataset.i)].art = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'rg-offen': (el) => { const eb = oben(), i = Number(el.dataset.i); eb.offen = eb.offen === i ? null : i; renderEbenen(); },
  'rg-zu': (el) => { const e = oben().entwurf, i = Number(el.dataset.i), feld = el.dataset.typ === 'kat' ? 'kats' : el.dataset.typ === 'teil' ? 'teile' : 'konten', id = el.dataset.wert;
    const war = e[i][feld].includes(id);
    e.forEach((t) => { t[feld] = t[feld].filter((x) => x !== id); });
    if (!war) e[i][feld].push(id);
    haptik('tick'); renderEbenen(); },
  'rg-speichern': async () => { const e = oben().entwurf; z.ebenen.pop(); await aendern((d) => { d.einstellungen.regel = { toepfe: e }; }, { text: 'Regel gespeichert' }); },
  'wg-kat': (el) => { z.weniger = Object.assign({ betrag: 50 }, z.weniger, { kat: el.dataset.wert }); haptik('tick'); renderEbenen(); },
  'wg-betrag': (el) => { z.weniger = Object.assign({ kat: null }, z.weniger, { betrag: Number(el.dataset.wert) }); haptik('tick'); renderEbenen(); },
  steuer: () => oeffne({ art: 'steuer' }),
  'steuer-weg': () => { const e = (z.daten.einstellungen || {}).steuer || {}; const j = heute().slice(0, 4); oeffne({ art: 'steuer-weg', dienste: (z.daten.dienste || []).filter((x) => String(x.d).slice(0, 4) === j && !x.frei).length, entwurf: { km: e.km ? String(e.km).replace('.', ',') : '', tage: e.tage ? String(e.tage) : '', kontoAus: e.kontoAus === true } }); },
  'sw-konto': (el) => { oben().entwurf.kontoAus = el.dataset.wert === '0'; haptik('tick'); renderEbenen(); },
  'sw-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const km = String(e.km || '').trim() ? zahl(e.km) : 0, tage = String(e.tage || '').trim() ? Math.round(zahl(e.tage)) : 0;
    if (isNaN(km) || km < 0 || km > 500 || isNaN(tage) || tage < 0 || tage > 366) { eb.fehler = 'Bitte Kilometer (0–500) und Tage (0–366) eintragen.'; renderEbenen(); return; }
    z.ebenen.pop();
    await aendern((d) => { d.einstellungen.steuer = { km, tage, kontoAus: !!e.kontoAus }; }, { text: 'Arbeitsweg gespeichert' });
  },
  'steuer-verlauf': () => { z.ebenen = []; z.tab = 'heute'; z.ansicht = 'verlauf'; z.vf = { text: '#steuer', kategorieId: '', monat: '', ort: '', auf: false }; window.scrollTo(0, 0); render(); },
  topf: (el) => {
    const sp = z.daten.sparraten.find((x) => x.id === el.dataset.konto); if (!sp) return;
    const t = (sp.toepfe || []).find((x) => x.id === el.dataset.id);
    oeffne({ art: 'topf', id: t ? t.id : null, konto: sp.id, entwurf: t ? { name: t.name, rateText: R.euro(Number(t.rate) || 0, false), standText: R.euro(R.topfStand(z.daten, sp, t, heute()), false), zielText: Number(t.ziel) > 0 ? R.euro(t.ziel, false) : '' } : { name: '', rateText: '', standText: '0', zielText: '' } });
  },
  'tp-name': (el) => { oben().entwurf.name = el.dataset.wert; renderEbenen(); },
  'tp-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const rate = String(e.rateText || '').trim() ? zahl(e.rateText) : 0, stand = zahl(e.standText || '0'), ziel = String(e.zielText || '').trim() ? zahl(e.zielText) : null;
    if (!String(e.name || '').trim()) { eb.fehler = 'Bitte einen Namen eintragen.'; renderEbenen(); return; }
    if (isNaN(rate) || rate < 0 || isNaN(stand) || (ziel !== null && (isNaN(ziel) || ziel <= 0))) { eb.fehler = 'Bitte gültige Beträge eintragen.'; renderEbenen(); return; }
    z.ebenen.pop();
    await aendern((d) => {
      const sp = d.sparraten.find((x) => x.id === eb.konto); if (!sp) return;
      sp.toepfe = sp.toepfe || [];
      const werte = { name: e.name.trim(), rate, stand, standDatum: heute(), ziel };
      const t = sp.toepfe.find((x) => x.id === eb.id);
      if (t) Object.assign(t, werte); else sp.toepfe.push(Object.assign({ id: D.neueId('topf') }, werte));
    }, { text: `Topf „${e.name.trim()}“ gespeichert` });
  },
  'tp-loeschen': async () => {
    const eb = oben(); const sp = z.daten.sparraten.find((x) => x.id === eb.konto); if (!sp) return;
    const t = (sp.toepfe || []).find((x) => x.id === eb.id); if (!t) return;
    z.ebenen.pop();
    await aendern((d) => { const s2 = d.sparraten.find((x) => x.id === sp.id); s2.toepfe = (s2.toepfe || []).filter((x) => x.id !== t.id); for (const a of d.topfAusgaben || []) if (a.topfId === t.id) a.topfId = null; },
      { text: `Topf „${t.name}“ gelöscht · Ausgaben zählen jetzt zum freien Teil` });
  },
  sockel: (el) => { const sp = z.daten.sparraten.find((x) => x.id === el.dataset.konto); if (sp) oeffne({ art: 'sockel', konto: sp.id, entwurf: { betragText: Number(sp.sockel) > 0 ? R.euro(sp.sockel, false) : '' } }); },
  'sk-speichern': async () => {
    const eb = oben(); const b = String(eb.entwurf.betragText || '').trim() ? zahl(eb.entwurf.betragText) : 0;
    if (isNaN(b) || b < 0) { eb.fehler = 'Bitte einen Betrag ab 0 € eintragen.'; renderEbenen(); return; }
    z.ebenen.pop();
    await aendern((d) => { const sp = d.sparraten.find((x) => x.id === eb.konto); if (sp) sp.sockel = b; }, { text: `Rücklage ${R.euroRund(b)} gespeichert` });
  },
  topfausgabe: (el) => {
    const sp = z.daten.sparraten.find((x) => x.id === el.dataset.konto); if (!sp) return;
    const a = (z.daten.topfAusgaben || []).find((x) => x.id === el.dataset.id);
    oeffne({ art: 'topfausgabe', id: a ? a.id : null, konto: sp.id, entwurf: a ? { name: a.name || '', betragText: R.euro(a.betrag, false), datum: a.datum, topfId: a.topfId || '', bezahltVon: a.bezahltVon || 'konto', kategorieId: a.kategorieId || '' } : { name: '', betragText: '', datum: heute(), topfId: (sp.toepfe || [])[0] ? sp.toepfe[0].id : '', bezahltVon: 'konto', kategorieId: '' } });
  },
  'ta-wahl': (el) => { const e = oben().entwurf; e[el.dataset.feld] = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'ta-speichern': async () => {
    const eb = oben(); const e = eb.entwurf; const betrag = zahl(e.betragText || '');
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen.'; renderEbenen(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.datum || '')) { eb.fehler = 'Bitte ein Datum wählen.'; renderEbenen(); return; }
    z.ebenen.pop();
    await aendern((d) => {
      d.topfAusgaben = d.topfAusgaben || [];
      const werte = { name: String(e.name || '').trim(), betrag: Math.round(betrag * 100) / 100, datum: e.datum, kontoId: eb.konto, topfId: e.topfId || null, bezahltVon: e.bezahltVon === 'eingang' ? 'eingang' : 'konto', kategorieId: e.kategorieId || null };
      const a = d.topfAusgaben.find((x) => x.id === eb.id);
      if (a) Object.assign(a, werte); else d.topfAusgaben.push(Object.assign({ id: D.neueId('ta') }, werte));
    }, { text: `${String(e.name || '').trim() || 'Ausgabe'} gespeichert` });
    kontoBlattAuffrischen(eb.konto); renderEbenen();
  },
  'ta-loeschen': async () => {
    const eb = oben(); const a = (z.daten.topfAusgaben || []).find((x) => x.id === eb.id); if (!a) return;
    z.ebenen.pop();
    await aendern((d) => { d.topfAusgaben = (d.topfAusgaben || []).filter((x) => x.id !== a.id); }, { text: `${a.name || 'Ausgabe'} gelöscht`, rueckgaengig: (d) => { d.topfAusgaben.push(a); } });
    kontoBlattAuffrischen(eb.konto); renderEbenen();
  },
  ausgleich: async (el) => {
    const a = (z.daten.topfAusgaben || []).find((x) => x.id === el.dataset.id); if (!a) return;
    await aendern((d) => {
      const x = d.topfAusgaben.find((y) => y.id === a.id); x.erledigt = heute();
      d.uebertraege.push({ id: D.neueId('ue'), datum: heute(), betrag: a.betrag, vonKontoId: a.kontoId, kontoId: null, ausgleich: true, topfAusgabeId: a.id, angelegt: new Date().toISOString() });
    }, { text: `${R.euro(a.betrag)} zurückgeholt` });
    kontoBlattAuffrischen(a.kontoId); renderEbenen();
  },
  'sp-loeschen': async () => {
    const id = oben().id; const sp = z.daten.sparraten.find((x) => x.id === id);
    z.ebenen.pop();
    const weg = (z.daten.uebertraege || []).filter((u) => u.kontoId === id || u.vonKontoId === id);
    await aendern((d) => { d.sparraten = d.sparraten.filter((x) => x.id !== id); d.uebertraege = (d.uebertraege || []).filter((u) => u.kontoId !== id && u.vonKontoId !== id); }, { text: `${sp.name} gelöscht`, rueckgaengig: (d) => { d.sparraten.push(sp); d.uebertraege = (d.uebertraege || []).concat(weg); } });
  },

  // Rücklagenkonto
  ruecklage: () => {
    const rk = R.ruecklage(z.daten);
    const empf = R.empfohleneRuecklage(z.daten, heuteYm());
    oeffne({ art: 'ruecklage', vorhanden: !!rk, entwurf: rk
      ? { betragText: R.euro(rk.betrag, false), tagText: String(rk.tag || 1), standText: R.euro(Math.round(R.ruecklageStand(z.daten, heute()) * 100) / 100, false) }
      : { betragText: String(empf || ''), tagText: '1', standText: '0' } });
  },
  'rk-empfohlen': () => { oben().entwurf.betragText = String(R.empfohleneRuecklage(z.daten, heuteYm())); renderEbenen(); },
  widgetpfeile: async () => { const an = !z.daten.einstellungen.widgetPfeile; await aendern((d) => { if (an) d.einstellungen.widgetPfeile = true; else delete d.einstellungen.widgetPfeile; }, { text: an ? 'Widget: ‹ › zum Kategorie-Wechsel an' : 'Widget: Pfeile aus', haptik: false }); },
  budgetleiste: async () => { const aus = !z.daten.einstellungen.budgetLeisteAus; await aendern((d) => { d.einstellungen.budgetLeisteAus = aus; }, { text: aus ? 'Budgets unter „Bleibt übrig“ ausgeblendet' : 'Budgets unter „Bleibt übrig“ eingeblendet', haptik: false }); },
  'ruecklage-hinweis-weg': async () => { await aendern((d) => { d.einstellungen.ruecklageHinweisAus = true; }, { text: 'Hinweis ausgeblendet', haptik: false }); },
  'rk-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const betrag = zahl(e.betragText); const tag = zahl(e.tagText); const stand = zahl(e.standText || '0');
    if (isNaN(betrag) || betrag < 0) { eb.fehler = 'Bitte den Dauerauftrag ab 0 € eintragen.'; renderEbenen(); return; }
    if (isNaN(tag) || tag < 1 || tag > 31) { eb.fehler = 'Der Tag muss zwischen 1 und 31 liegen.'; renderEbenen(); return; }
    if (isNaN(stand)) { eb.fehler = 'Der Stand ist keine Zahl.'; renderEbenen(); return; }
    z.ebenen.pop();
    await aendern((d) => {
      const werte = { betrag, tag: Math.round(tag), stand, standDatum: heute(), standZeit: new Date().toISOString() };
      const rk = d.sparraten.find((x) => x.art === 'ruecklage');
      if (rk) Object.assign(rk, werte); else d.sparraten.push(Object.assign({ id: 'ruecklage', name: 'Rücklagenkonto', art: 'ruecklage', ziel: null }, werte));
    }, { text: 'Rücklagenkonto gespeichert' });
  },
  'rk-loeschen': async () => {
    const rk = R.ruecklage(z.daten); const i = z.daten.sparraten.indexOf(rk);
    z.ebenen.pop();
    await aendern((d) => { d.sparraten = d.sparraten.filter((x) => x.art !== 'ruecklage'); }, { text: 'Ohne Rücklagenkonto: jährliche Kosten zählen jetzt im Monat der Abbuchung', rueckgaengig: (d) => d.sparraten.splice(i, 0, rk) });
  },

  // Weitere Einnahmen
  'einnahme-neu': (el) => { const m = el.dataset.monat || heuteYm(); oeffne({ art: 'einnahme', id: null, monatAnsicht: m, entwurf: { name: '', betragText: '', wieOft: 'einmalig', monat: m < heuteYm() ? heuteYm() : m, ab: m < heuteYm() ? heuteYm() : m, bis: '', status: 'geplant', selbststaendig: false } }); },
  einnahme: (el) => {
    const e = z.daten.einnahmen.find((x) => x.id === el.dataset.id); if (!e) return;
    oeffne({ art: 'einnahme', id: e.id, monatAnsicht: el.dataset.monat || heuteYm(), entwurf: { ...offenEntwurf(e), name: e.name, betragText: e.offen ? '' : betragText(e).replace(' €', ''), wieOft: e.wieOft === 'monatlich' ? 'monatlich' : 'einmalig', monat: e.monat || heuteYm(), ab: e.ab || heuteYm(), bis: e.bis || '', status: e.status === 'geplant' ? 'geplant' : 'fest', selbststaendig: !!e.selbststaendig } });
  },
  'ei-vorschlag': (el) => { oben().entwurf.name = el.dataset.wert; if (/Selbstständig/.test(el.dataset.wert)) oben().entwurf.selbststaendig = true; renderEbenen(); },
  'ei-wieoft': (el) => { oben().entwurf.wieOft = el.dataset.wert; renderEbenen(); },
  'ei-status': (el) => { oben().entwurf.status = el.dataset.wert; renderEbenen(); },
  'ei-selbst': () => { oben().entwurf.selbststaendig = !oben().entwurf.selbststaendig; renderEbenen(); },
  'ei-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const o = e.unbekannt ? offenAus(e, false) : null;
    if (o && o.fehler) { eb.fehler = o.fehler; renderEbenen(); return; }
    const betrag = o ? 0 : preisAusText(e.betragText);
    if (!String(e.name || '').trim()) { eb.fehler = 'Bitte eintragen, was reinkommt.'; renderEbenen(); return; }
    if (!o && typeof betrag === 'number' && (isNaN(betrag) || betrag <= 0)) { eb.fehler = 'Bitte einen Betrag eintragen, z. B. 300 oder 200–300.'; renderEbenen(); return; }
    if (e.wieOft === 'monatlich' && e.bis && e.bis < e.ab) { eb.fehler = '„Bis“ liegt vor „Ab“.'; renderEbenen(); return; }
    const werte = { name: e.name.trim(), wieOft: e.wieOft, betrag, sicher: typeof betrag === 'number', status: e.status === 'geplant' ? 'geplant' : 'fest', selbststaendig: !!e.selbststaendig,
      monat: e.wieOft === 'einmalig' ? e.monat : null, ab: e.wieOft === 'monatlich' ? e.ab : null, bis: e.wieOft === 'monatlich' ? (e.bis || null) : null };
    if (o) Object.assign(werte, offeneEinnahmeWerte(o.offen));
    z.ebenen.pop();
    await aendern((d) => {
      const x = d.einnahmen.find((y) => y.id === eb.id);
      if (x) { Object.assign(x, werte); if (!o) delete x.offen; } else d.einnahmen.push(Object.assign({ id: D.neueId('ein'), kommtAn: 'sofort', istWerte: [] }, werte));
    }, { text: o ? `${werte.name}: Betrag offen (${R.offenText(o.offen)}) · ${o.offen.zaehlt ? 'zählt mit' : 'zählt nicht'}` : `${werte.name} eingetragen` });
  },
  'ei-angekommen': async () => {
    const eb = oben();
    if (eb.entwurf.unbekannt) { eb.fehler = 'Tippe erst auf „Betrag eintragen“ und trag ein, wie viel angekommen ist.'; renderEbenen(); return; }
    const b = preisAusText(eb.entwurf.betragText);
    const betrag = typeof b === 'object' ? b.von : b;
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte eintragen, wie viel angekommen ist.'; renderEbenen(); return; }
    const m = eb.monatAnsicht;
    const alt = kopie(z.daten.einnahmen.find((y) => y.id === eb.id));
    z.ebenen.pop();
    await aendern((d) => {
      const x = d.einnahmen.find((y) => y.id === eb.id);
      x.istWerte = (x.istWerte || []).filter((w) => (x.wieOft === 'monatlich' ? R.gehaltMonat(w.datum) : R.periode(w.datum)) !== m);
      x.istWerte.push({ datum: m === heuteYm() ? heute() : monatEnde(m), betrag });
      // einmalige Einnahme mit offenem Betrag ist damit geklärt
      if (x.offen && x.wieOft === 'einmalig') { delete x.offen; x.betrag = betrag; x.sicher = true; }
    }, { text: `${eb.entwurf.name}: ${R.euro(betrag)} angekommen`, rueckgaengig: (d) => { const i = d.einnahmen.findIndex((y) => y.id === eb.id); if (i >= 0) d.einnahmen[i] = alt; } });
  },
  'ei-loeschen': async () => {
    const id = oben().id; const e = z.daten.einnahmen.find((x) => x.id === id); const i = z.daten.einnahmen.indexOf(e);
    z.ebenen.pop();
    await aendern((d) => { d.einnahmen = d.einnahmen.filter((x) => x.id !== id); }, { text: `${e.name} gelöscht`, rueckgaengig: (d) => d.einnahmen.splice(i, 0, e) });
  },

  // Potenzielle Ausgaben
  'wunsch-neu': (el) => oeffne({ art: 'wunsch', id: null, entwurf: { name: '', preisText: '', monat: el.dataset.monat && el.dataset.monat !== heuteYm() ? el.dataset.monat : '', kategorieId: '' } }),
  wunsch: (el) => {
    const w = (z.daten.wuensche || []).find((x) => x.id === el.dataset.id); if (!w) return;
    const p = w.preis;
    oeffne({ art: 'wunsch', id: w.id, entwurf: { name: (w.emoji ? w.emoji + ' ' : '') + w.name, preisText: p && typeof p === 'object' ? R.euro(p.von, false) + '–' + R.euro(p.bis, false) : R.euro(Number(p) || 0, false), monat: w.monat || '', kategorieId: w.kategorieId || '' } });
  },
  'wu-speichern': async () => {
    const eb = oben(); const e = eb.entwurf;
    const preis = preisAusText(e.preisText);
    if (!String(e.name || '').trim()) { eb.fehler = 'Bitte eintragen, was du kaufen möchtest.'; renderEbenen(); return; }
    if (typeof preis === 'number' && (isNaN(preis) || preis <= 0)) { eb.fehler = 'Bitte einen Preis eintragen, z. B. 300 oder 250–300.'; renderEbenen(); return; }
    const werte = { name: e.name.trim(), preis, monat: e.monat || null, kategorieId: e.kategorieId || null };
    z.ebenen.pop();
    await aendern((d) => {
      if (!Array.isArray(d.wuensche)) d.wuensche = [];
      const w = d.wuensche.find((x) => x.id === eb.id);
      if (w) { Object.assign(w, werte); delete w.emoji; } else d.wuensche.push(Object.assign({ id: D.neueId('wunsch'), status: 'geplant' }, werte));
    }, { text: `${werte.name} geplant` });
  },
  'wu-loeschen': async () => {
    const id = oben().id; const w = z.daten.wuensche.find((x) => x.id === id); const i = z.daten.wuensche.indexOf(w);
    z.ebenen.pop();
    await aendern((d) => { d.wuensche = d.wuensche.filter((x) => x.id !== id); }, { text: `${w.name} gelöscht`, rueckgaengig: (d) => d.wuensche.splice(i, 0, w) });
  },
  'wu-gekauft': async () => {
    const eb = oben(); const w = z.daten.wuensche.find((x) => x.id === eb.id);
    const preis = preisAusText(eb.entwurf.preisText);
    const betrag = typeof preis === 'object' ? preis.bis : preis;
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte zuerst den Preis eintragen.'; renderEbenen(); return; }
    // v27: bei „von–bis“ erst nach dem echten Preis fragen
    if (typeof preis === 'object') { oeffne({ art: 'gekauft', id: w.id, name: w.name, von: preis.von, bis: preis.bis, betragText: '' }); setTimeout(() => { const f = document.getElementById('gk-betrag'); if (f) f.focus(); }, 60); return; }
    z.ebenen.pop();
    await wunschKaufen(w, betrag);
  },
  'gk-wert': (el) => { const eb = oben(); eb.betragText = R.euro(Number(el.dataset.wert), false); eb.fehler = null; renderEbenen(); },
  'gk-buchen': async () => {
    const eb = oben(); const w = z.daten.wuensche.find((x) => x.id === eb.id);
    const betrag = zahl(eb.betragText);
    if (isNaN(betrag) || betrag <= 0) { eb.fehler = 'Bitte eintragen, was es gekostet hat.'; renderEbenen(); return; }
    z.ebenen.pop();
    if (oben() && oben().art === 'wunsch') z.ebenen.pop();
    await wunschKaufen(w, betrag);
  },

  // Buchungen
  buchung: (el) => { const b = z.daten.buchungen.find((x) => x.id === el.dataset.id); if (b) oeffne(Object.assign({ art: 'buchung', id: b.id, betragText: b.offen ? '' : R.euro(b.gesamt || b.betrag, false), ort: b.ort || '', notiz: b.notiz || '', kategorieId: b.kategorieId, datum: b.zeit.slice(0, 10), zurueckErhalten: !!b.zurueckErhalten, tags: (b.tags || []).slice(), tagsBeruehrt: true }, teilEntwurf(b), offenEntwurf(b))); },
  'bh-kat': (el) => { const eb = oben(); eb.kategorieId = el.dataset.wert; const k = R.kategorie(z.daten, eb.kategorieId); if (eb.ort && !((k && k.chips) || []).includes(eb.ort) && ((R.kategorie(z.daten, (z.daten.buchungen.find((x) => x.id === eb.id) || {}).kategorieId) || {}).chips || []).includes(eb.ort)) eb.ort = ''; haptik('tick'); renderEbenen(); },
  'bh-zurueck': () => { oben().zurueckErhalten = !oben().zurueckErhalten; renderEbenen(); },
  'tl-an': (el) => { const t = oben().entwurf || oben(); const vorher = !!t.geteilt; t.geteilt = el.dataset.wert === '1'; if (!t.anteil) t.anteil = '1/2'; if (t.geteilt && !vorher) t.teilAuf = Date.now(); renderEbenen(); if (t.geteilt && !vorher) { const box = document.querySelector('.teil-box'); if (box) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } },
  'au-an': () => {
    const k = aufteilenKontext(oben()); if (!k) return; const t = k.t;
    t.aufteilen = !t.aufteilen;
    if (t.aufteilen) {
      t.geteilt = false; t.aufteilenAuf = Date.now();
      const m = aufteilenGemerkt(k.haupt);
      if (!t.teilKat || t.teilKat === k.haupt) t.teilKat = m && m.ziel !== k.haupt && R.kategorie(z.daten, m.ziel) ? m.ziel : ((budgetKats().find((x) => x.id !== k.haupt) || {}).id || '');
    }
    haptik('tick'); renderEbenen();
    if (t.aufteilen) { const box = document.querySelector('.au-box'); if (box) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  },
  'au-schnell': () => {
    const k = aufteilenKontext(oben()); if (!k) return; const g = aufteilenGemerkt(k.haupt); if (!g) return;
    Object.assign(k.t, { aufteilen: true, geteilt: false, aufteilenAuf: Date.now(), teilKat: g.ziel, teilText: zahlText(g.betraege[0]) });
    haptik('tick'); renderEbenen();
  },
  tag: (el) => {
    const t = tagsKontext(oben()); if (!t) return; const w = el.dataset.wert;
    const jetzt = aktiveTags(t);
    t.tags = jetzt.includes(w) ? jetzt.filter((x) => x !== w) : jetzt.concat([w]); t.tagsBeruehrt = true; t.tagsGeaendert = true;
    haptik('tick'); renderEbenen();
  },
  'tag-plus': () => { const t = tagsKontext(oben()); if (!t) return; t.tagNeu = !t.tagNeu; renderEbenen(); if (t.tagNeu) { const f = document.querySelector('[data-feld="tagText"]'); if (f) f.focus(); } },
  'tag-neu': async () => {
    const t = tagsKontext(oben()); if (!t) return;
    const name = (t.tagText || '').trim().replace(/^#+/, '').slice(0, 24);
    if (!name) return;
    const jetzt = aktiveTags(t);
    t.tags = jetzt.includes(name) ? jetzt : jetzt.concat([name]); t.tagsBeruehrt = true; t.tagsGeaendert = true; t.tagNeu = false; t.tagText = '';
    if (tagListe().includes(name)) { renderEbenen(); return; }
    await aendern((d) => { d.einstellungen.tags = tagListe().concat([name]); }, { text: `Tag #${name} angelegt`, haptik: false });
  },
  auschnellaus: async () => { const aus = !z.daten.einstellungen.auSchnellAus; await aendern((d) => { if (aus) d.einstellungen.auSchnellAus = true; else delete d.einstellungen.auSchnellAus; }, { text: aus ? 'Aufteil-Vorschlag ausgeblendet' : 'Aufteil-Vorschlag wird wieder gezeigt', haptik: false }); },
  zinseszins: () => oeffne({ art: 'zinseszins', start: '', rate: '', zins: '3', jahre: '20' }),
  teilenaus: async () => { const aus = !z.daten.einstellungen.teilenAus; await aendern((d) => { if (aus) d.einstellungen.teilenAus = true; else delete d.einstellungen.teilenAus; }, { text: aus ? '„Geteilt mit jemandem“ ausgeblendet' : '„Geteilt mit jemandem“ wird wieder gezeigt', haptik: false }); },
  'au-kat': (el) => { const k = aufteilenKontext(oben()); if (!k) return; k.t.teilKat = el.dataset.wert; haptik('tick'); renderEbenen(); },
  'au-betrag': (el) => { const k = aufteilenKontext(oben()); if (!k) return; k.t.teilText = zahlText(el.dataset.wert); haptik('tick'); renderEbenen(); },
  'tl-anteil': (el) => { haptik('tick'); const t = oben().entwurf || oben(); t.anteil = el.dataset.wert; renderEbenen(); },
  'rueck-erhalten': async (el) => {
    const b = z.daten.buchungen.find((x) => x.id === el.dataset.id); if (!b) return;
    await aendern((d) => { const x = d.buchungen.find((y) => y.id === b.id); if (x) x.zurueckErhalten = true; },
      { text: `${R.euro(Math.round((b.gesamt - b.betrag) * 100) / 100)} von ${b.teiltMit || 'der anderen Person'} bekommen`, rueckgaengig: (d) => { const x = d.buchungen.find((y) => y.id === b.id); if (x) x.zurueckErhalten = false; } });
  },
  'rueck-alle': async (el) => {
    const p = R.personenAbrechnung(z.daten).find((x) => x.name === el.dataset.name); if (!p) return;
    const ids = p.buchungen.map((b) => b.id);
    await aendern((d) => { for (const b of d.buchungen) if (ids.includes(b.id)) b.zurueckErhalten = true; },
      { text: `${R.euro(p.summe)} von ${p.name === 'Ohne Namen' ? 'der anderen Person' : p.name} bekommen (${ids.length === 1 ? '1 Ausgabe' : ids.length + ' Ausgaben'})`, rueckgaengig: (d) => { for (const b of d.buchungen) if (ids.includes(b.id)) b.zurueckErhalten = false; } });
  },
  'bh-ort': (el) => { oben().ort = el.dataset.wert; renderEbenen(); },
  'bh-speichern': async () => {
    const eb = oben();
    const o = eb.unbekannt ? offenAus(eb, true) : null;
    if (o && o.fehler) { eb.fehler = o.fehler; renderEbenen(); return; }
    const betrag = o ? o.betrag : zahl(eb.betragText);
    if (!o && (isNaN(betrag) || betrag <= 0)) { eb.fehler = 'Bitte einen Betrag über 0 € eintragen.'; renderEbenen(); return; }
    const tr = o ? null : teilRechnung(eb);
    if (tr && tr.fehler) { eb.fehler = tr.fehler; renderEbenen(); return; }
    if (!eb.datum) { eb.fehler = 'Bitte ein Datum wählen.'; renderEbenen(); return; }
    if (eb.datum > heute()) { eb.fehler = 'Das Datum liegt in der Zukunft. Für später: „Kauf planen“.'; renderEbenen(); return; }
    const alt = z.daten.buchungen.find((x) => x.id === eb.id);
    const neuKat = eb.kategorieId && R.kategorie(z.daten, eb.kategorieId) ? eb.kategorieId : alt.kategorieId;
    const au = o ? null : aufteilenRechnung(eb, neuKat, eb.betragText);
    if (au && au.fehler) { eb.fehler = au.fehler; renderEbenen(); return; }
    if (au) {
      const vorher = JSON.parse(JSON.stringify(alt)); const id2 = D.neueId('b'); const merk = aufteilenVorher();
      z.ebenen.pop();
      await aendern((d) => {
        const b = d.buchungen.find((x) => x.id === eb.id); if (!b) return;
        b.ort = eb.ort || null; b.kategorieId = neuKat;
        if ((eb.notiz || '').trim()) b.notiz = eb.notiz.trim(); else delete b.notiz;
        if (eb.datum !== b.zeit.slice(0, 10)) b.zeit = eb.datum + (b.zeit.slice(10) || 'T12:00:00');
        b.betrag = au.rest; delete b.gesamt; delete b.teiltMit; delete b.zurueckErhalten; delete b.offen;
        const zw = { id: id2, zeit: b.zeit, kategorieId: eb.teilKat, betrag: au.teil, ort: b.ort, quelle: b.quelle || 'app' };
        if ((eb.tags || []).length && eb.tagsGeaendert) zw.tags = eb.tags.slice();
        d.buchungen.push(zw);
        aufteilenMerken(d, neuKat, eb.teilKat, au.teil);
      }, { text: aufteilenText(neuKat, Object.assign({ ziel: eb.teilKat }, au)), rueckgaengig: (d) => { d.buchungen = d.buchungen.filter((x) => x.id !== id2).map((x) => (x.id === vorher.id ? vorher : x)); d.einstellungen.aufteilen = merk; } });
      return;
    }
    const verschoben = [neuKat !== alt.kategorieId ? `jetzt ${R.kategorie(z.daten, neuKat).name}` : '', eb.datum !== alt.zeit.slice(0, 10) ? `am ${Number(eb.datum.slice(8))}.${Number(eb.datum.slice(5, 7))}.` : ''].filter(Boolean).join(', ');
    z.ebenen.pop();
    await aendern((d) => {
      const b = d.buchungen.find((x) => x.id === eb.id); if (!b) return;
      b.ort = eb.ort || null;
      b.kategorieId = neuKat;
      if ((eb.notiz || '').trim()) b.notiz = eb.notiz.trim(); else delete b.notiz;
      if (eb.datum !== b.zeit.slice(0, 10)) b.zeit = eb.datum + (b.zeit.slice(10) || 'T12:00:00');
      if (tr) Object.assign(b, { betrag: tr.mein, gesamt: tr.gesamt, teiltMit: (eb.teiltMit || '').trim() || null, zurueckErhalten: !!eb.zurueckErhalten });
      else { b.betrag = betrag; delete b.gesamt; delete b.teiltMit; delete b.zurueckErhalten; }
      if (o) b.offen = o.offen; else delete b.offen;
      if ((eb.tags || []).length) b.tags = eb.tags.slice(); else delete b.tags;
      if (eb.tagsGeaendert) tagsMerken(d, b.ort, eb.tags || []);
    }, { text: o ? `Buchung: Betrag offen (${R.offenText(o.offen)})` : 'Buchung geändert' + (verschoben ? ` · ${verschoben}` : '') });
  },
  'buchung-weg': async (el) => {
    const id = el.dataset.id; const b = z.daten.buchungen.find((x) => x.id === id); if (!b) return;
    if (oben() && oben().art === 'buchung') z.ebenen.pop();
    const kat = R.kategorie(z.daten, b.kategorieId);
    await aendern((d) => { d.buchungen = d.buchungen.filter((x) => x.id !== id); }, { text: `${kat ? kat.name : 'Buchung'} ${R.euro(b.betrag)} rückgängig gemacht`, rueckgaengig: (d) => d.buchungen.push(b) });
  },

  // Sicherung
  export: async () => {
    const jetzt = new Date();
    const name = `finanz-sicherung-${R.datumText(jetzt)}-${R.zweistellig(jetzt.getHours())}${R.zweistellig(jetzt.getMinutes())}.json`;
    z.daten.einstellungen.letzteSicherung = jetzt.toLocaleDateString('de-DE') + ' ' + R.zweistellig(jetzt.getHours()) + ':' + R.zweistellig(jetzt.getMinutes());
    z.daten.einstellungen.letzteSicherungZeit = jetzt.toISOString(); delete z.daten.einstellungen.sicherungSpaeter;
    try {
      await D.speichern(z.daten);
      const pfad = await D.exportieren(z.daten, name);
      zeigeToast(`Gespeichert in ${pfad}`);
      render();
    } catch (e) { zeigeToast('Sicherung fehlgeschlagen: ' + (e && e.message ? e.message : e), null, 'fehler'); haptik('fehler'); }
  },
  import: () => document.getElementById('import-datei').click()
};

async function kachelEntfernen(id) {
  const vorher = kachelListe().map((k) => Object.assign({}, k));
  const a = kachelArt(id);
  await aendern((d) => { d.einstellungen.kacheln = vorher.filter((k) => k.id !== id); }, { text: `${a ? a.titel : 'Kachel'} entfernt`, rueckgaengig: (d) => { d.einstellungen.kacheln = vorher; } });
}

// ---------- Kacheln ziehen wie auf dem Android-Homescreen ----------
function haptik(art) {
  // Bedeutung statt Stärke: bestaetigt (wichtig gespeichert), fehler, tick (Auswahl), gegriffen (langes Drücken)
  try {
    const nativ = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
    if (nativ && D.haptik(art)) return;
    if (navigator.vibrate) navigator.vibrate(art === 'fehler' ? [20, 60, 20] : art === 'bestaetigt' ? 18 : art === 'gegriffen' ? 25 : 8);
  } catch (e) { /* ohne Vibration weiter */ }
}
async function kachelGroesse(id, aenderung) {
  const l = kachelListe().map((k) => Object.assign({}, k));
  const k = l.find((x) => x.id === id);
  if (!k) return;
  Object.assign(k, aenderung);
  if (!AUFKLAPPBAR.has(id)) k.offen = false;
  await aendern((d) => { d.einstellungen.kacheln = l; }, { text: 'Größe gespeichert', haptik: false });
}
function bindeKachelZiehen() {
  let zug = null; // { platz, id, startX, startY, timer, aktiv, bewegt, klon, dx, dy }
  let gzug = null; // Größe ändern an den Punkten: { platz, id, seite, r, c, rahmen, breit, offen, zielBreit, zielOffen }
  let klickSperre = false;
  const punkt = (e) => (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
  const griffStart = (griff) => {
    const platz = griff.closest('.kachel-platz');
    const r = platz.getBoundingClientRect();
    const c = document.getElementById('kacheln').getBoundingClientRect();
    const k = kachelListe().find((x) => x.id === platz.dataset.kachel) || {};
    const rahmen = document.createElement('div');
    rahmen.className = 'groesse-rahmen';
    Object.assign(rahmen.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.appendChild(rahmen);
    const breit = platz.classList.contains('breit');
    gzug = { platz, id: platz.dataset.kachel, seite: griff.dataset.seite, r, c, rahmen, breit, offen: !!k.offen, zielBreit: breit, zielOffen: !!k.offen };
    document.body.classList.add('kachel-zieht');
    haptik('gegriffen');
  };
  const griffBewegen = (p) => {
    const g = gzug, r = g.r, c = g.c;
    let left = r.left, top = r.top, w = r.width, h = r.height;
    if (g.seite === 'r') w = Math.min(Math.max(p.clientX - r.left, 80), c.right - r.left);
    if (g.seite === 'l') { left = Math.max(Math.min(p.clientX, r.right - 80), c.left); w = r.right - left; }
    if (g.seite === 'u') h = Math.max(p.clientY - r.top, 60);
    if (g.seite === 'o') { top = Math.min(p.clientY, r.bottom - 60); h = r.bottom - top; }
    Object.assign(g.rahmen.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px' });
    let zielBreit = g.zielBreit, zielOffen = g.zielOffen;
    if (g.seite === 'l' || g.seite === 'r') zielBreit = w > c.width * 0.74;
    else zielOffen = g.offen ? h > r.height - 50 : h > r.height + 50;
    if (zielBreit !== g.zielBreit || zielOffen !== g.zielOffen) haptik('tick');
    g.zielBreit = zielBreit; g.zielOffen = zielOffen;
    g.rahmen.classList.toggle('schnapp', zielBreit !== g.breit || zielOffen !== g.offen);
  };
  const griffEnde = async () => {
    const g = gzug; gzug = null;
    g.rahmen.remove();
    document.body.classList.remove('kachel-zieht');
    klickSperre = true; setTimeout(() => { klickSperre = false; }, 400);
    if (g.seite === 'l' || g.seite === 'r') {
      if (g.zielBreit === g.breit) return;
      haptik('tick');
      await kachelGroesse(g.id, g.zielBreit ? { breit: true } : { breit: false, offen: false });
    } else {
      if (g.zielOffen === g.offen) return;
      haptik('tick');
      await kachelGroesse(g.id, { offen: g.zielOffen });
    }
  };
  const start = (e) => {
    const griff = e.target.closest('.groessen-griff');
    if (griff && z.bearbeiten && !z.ebenen.length) { griffStart(griff); return; }
    const platz = e.target.closest('.kachel-platz');
    if (!platz || z.ebenen.length || e.target.closest('[data-a="kachel-auf"]') || e.target.closest('.kachel-steuer')) return;
    const p = punkt(e);
    zug = { platz, id: platz.dataset.kachel, startX: p.clientX, startY: p.clientY, aktiv: false, bewegt: false };
    zug.timer = setTimeout(() => aufheben(p), z.bearbeiten ? 140 : 420);
  };
  const aufheben = () => {
    if (!zug) return;
    zug.aktiv = true;
    haptik('gegriffen');
    const r = zug.platz.getBoundingClientRect();
    zug.dx = zug.startX - r.left; zug.dy = zug.startY - r.top;
    const klon = zug.platz.cloneNode(true);
    klon.classList.add('kachel-klon');
    klon.style.width = r.width + 'px'; klon.style.height = r.height + 'px';
    klon.style.left = r.left + 'px'; klon.style.top = r.top + 'px';
    document.body.appendChild(klon);
    zug.klon = klon;
    zug.platz.classList.add('kachel-luecke');
    document.body.classList.add('kachel-zieht');
    let ziel = document.getElementById('entfernen-ziel');
    if (!ziel) { ziel = document.createElement('div'); ziel.id = 'entfernen-ziel'; ziel.innerHTML = ICON.x + '<span>Entfernen</span>'; document.body.appendChild(ziel); }
    ziel.classList.add('sichtbar');
  };
  const bewegen = (e) => {
    if (gzug) { if (e.cancelable) e.preventDefault(); griffBewegen(punkt(e)); return; }
    if (!zug) return;
    const p = punkt(e);
    if (!zug.aktiv) {
      if (Math.abs(p.clientX - zug.startX) > 8 || Math.abs(p.clientY - zug.startY) > 8) { clearTimeout(zug.timer); zug = null; }
      return;
    }
    if (e.cancelable) e.preventDefault();
    zug.bewegt = true;
    zug.klon.style.left = (p.clientX - zug.dx) + 'px';
    zug.klon.style.top = (p.clientY - zug.dy) + 'px';
    const ziel = document.getElementById('entfernen-ziel');
    const ueberZiel = p.clientY < 90;
    if (ziel) { if (ueberZiel && !ziel.classList.contains('aktiv')) haptik('tick'); ziel.classList.toggle('aktiv', ueberZiel); }
    zug.klon.style.visibility = 'hidden';
    const unter = document.elementFromPoint(p.clientX, p.clientY);
    zug.klon.style.visibility = '';
    const anderer = unter && unter.closest('.kachel-platz');
    if (anderer && anderer !== zug.platz && anderer.parentNode === zug.platz.parentNode) {
      const geschwister = [...zug.platz.parentNode.querySelectorAll('.kachel-platz')];
      const iA = geschwister.indexOf(zug.platz), iB = geschwister.indexOf(anderer);
      zug.platz.parentNode.insertBefore(zug.platz, iA < iB ? anderer.nextSibling : anderer);
      haptik('tick');
    }
  };
  const ende = async (e) => {
    if (gzug) { await griffEnde(); return; }
    if (!zug) return;
    clearTimeout(zug.timer);
    const z2 = zug; zug = null;
    if (!z2.aktiv) {
      if (z.bearbeiten && !(e.target.closest && e.target.closest('.kachel-steuer'))) { z.gewaehlt = z.gewaehlt === z2.id ? null : z2.id; haptik('tick'); render(); }
      return;
    }
    klickSperre = true; setTimeout(() => { klickSperre = false; }, 400);
    const ziel = document.getElementById('entfernen-ziel');
    const entfernen = ziel && ziel.classList.contains('aktiv');
    if (ziel) ziel.classList.remove('sichtbar', 'aktiv');
    if (z2.klon) z2.klon.remove();
    z2.platz.classList.remove('kachel-luecke');
    document.body.classList.remove('kachel-zieht');
    if (entfernen) { await kachelEntfernen(z2.id); return; }
    if (!z2.bewegt) { haptik('gegriffen'); z.bearbeiten = true; z.gewaehlt = z2.id; render(); return; }
    haptik('tick');
    const reihe = [...document.querySelectorAll('#kacheln .kachel-platz')].map((x) => x.dataset.kachel);
    const alt = kachelListe();
    await aendern((d) => { d.einstellungen.kacheln = reihe.map((id) => alt.find((k) => k.id === id)).filter(Boolean); }, { text: 'Reihenfolge gespeichert', haptik: false });
  };
  document.addEventListener('touchstart', start, { passive: true });
  document.addEventListener('touchmove', bewegen, { passive: false });
  document.addEventListener('touchend', ende);
  document.addEventListener('touchcancel', ende);
  document.addEventListener('mousedown', (e) => { if (e.button === 0) start(e); });
  document.addEventListener('mousemove', bewegen);
  document.addEventListener('mouseup', ende);
  document.addEventListener('contextmenu', (e) => { if (e.target.closest('.kachel-platz')) e.preventDefault(); });
  document.addEventListener('click', (e) => { if (klickSperre && e.target.closest('.kachel-platz')) { e.stopPropagation(); e.preventDefault(); } }, true);
}

function setzePfad(obj, pfad, wert) {
  const teile = pfad.split('.');
  let o = obj;
  for (let i = 0; i < teile.length - 1; i++) o = o[teile[i]];
  o[teile[teile.length - 1]] = wert;
}
function oben0() { const s = document.querySelector('.seite:last-of-type'); if (s) s.scrollTop = 0; }

async function wunschKaufen(w, betrag) {
  const buchungId = D.neueId('b');
  await aendern((d) => {
    let katId = w.kategorieId;
    if (!katId || !R.kategorie(d, katId)) {
      let k = d.kategorien.find((x) => x.id === 'sonstiges' && x.art === 'budget');
      if (!k) { k = { id: 'sonstiges', name: 'Sonstiges', emoji: '🧾', art: 'budget', budget: 0, symbol: 'sonstiges', schritte: [5, 20], frage: 'Wofür?', chips: [] }; d.kategorien.push(k); }
      katId = k.id;
    }
    d.buchungen.push({ id: buchungId, zeit: R.zeitText(new Date()), kategorieId: katId, betrag, ort: w.name, quelle: 'geplant' });
    const x = d.wuensche.find((y) => y.id === w.id); x.status = 'gekauft'; x.gekauftAm = heute(); x.bezahlt = betrag;
  }, { text: `${w.name} gekauft: ${R.euro(betrag)} gebucht`, rueckgaengig: (d) => { d.buchungen = d.buchungen.filter((b) => b.id !== buchungId); const x = d.wuensche.find((y) => y.id === w.id); x.status = 'geplant'; delete x.bezahlt; } });
}

function gehaltEbene(s) {
  const g = gehalt();
  const ist = (g.istWerte || []).find((w) => R.gehaltMonat(w.datum) === s);
  return { art: 'gehalt', monat: s, istText: ist ? R.euro(ist.betrag, false) : '', schaetzungText: R.euro(R.schaetzung(g), false), tagText: String(g.ankunftTag || 1) };
}

// Einrichtung: Wenn etwas Neues dazukommt, fertige Karten (mit Betrag) einklappen, damit es übersichtlich bleibt
function efAndereEinklappen(liste, ausser) {
  liste.forEach((x) => { if (x !== ausser && (x.gewaehlt !== false) && zahl(String(x.betragText || '')) > 0 && !(x.geteilt && E.anteilAusEuro(zahl(x.betragText), x.meinText, zahl) === null)) x.zu = true; });
}

// ---------- v46: Zinseszins ----------
function zzErgebnis(eb) {
  const n = (t) => { const x = zahl(String(t || '').trim() || '0'); return isNaN(x) ? 0 : x; };
  const jahre = Math.round(n(eb.jahre));
  if (jahre < 1 || jahre > 60) return '<section class="karte"><p class="hinweistext">Bitte 1 bis 60 Jahre eintragen.</p></section>';
  const e = R.zinseszins({ start: n(eb.start), rate: n(eb.rate), zins: n(eb.zins), jahre });
  if (e.wert <= 0) return '<section class="karte"><p class="hinweistext">Trag einen Startbetrag oder eine monatliche Rate ein.</p></section>';
  const max = e.wert || 1;
  const schritt = jahre > 20 ? 5 : jahre > 10 ? 2 : 1;
  const zeilen = e.liste.filter((x) => x.jahr > 0 && (x.jahr % schritt === 0 || x.jahr === jahre)).map((x) => {
    const ein = x.eingezahlt / max * 100, zi = Math.max(0, x.wert - x.eingezahlt) / max * 100;
    return `<div class="zz-zeile"><span class="zz-j">${x.jahr} J.</span><span class="zz-balken"><span class="zz-ein" style="width:${ein.toFixed(1)}%"></span><span class="zz-zi" style="width:${zi.toFixed(1)}%"></span></span><span class="zz-w">${R.euroRund(x.wert)}</span></div>`;
  }).join('');
  return `<section class="karte ring"><div class="label">Nach ${jahre} ${jahre === 1 ? 'Jahr' : 'Jahren'}</div>
    <div class="grosszahl" style="font-size:var(--t-zahl-xl)">${R.euroRund(e.wert)}</div>
    <p class="hinweistext">Eingezahlt ${R.euroRund(e.eingezahlt)} · Zinsen ${R.euroRund(e.zinsen)}</p>
    <div class="zz-legende"><span><i class="zz-ein"></i>eingezahlt</span><span><i class="zz-zi"></i>Zinsen</span></div>${zeilen}</section>`;
}

// ---------- Ereignisse ----------
function bindeEreignisse() {
  bindeKachelZiehen();
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-a]');
    if (!el) return;
    const f = AKTION[el.dataset.a];
    if (!f) return;
    if (el.dataset.a === 'schliessen-schleier' && ev.target !== el) return;
    ev.preventDefault();
    f(el, ev);
  });
  document.addEventListener('input', (ev) => {
    if (ev.target.id === 'vf-text') { z.vf.text = ev.target.value; const l = document.getElementById('vf-liste'); if (l) l.innerHTML = verlaufListe(); return; }
    if (ev.target.id === 'geld-suche') { z.geldSuche = ev.target.value; const l = document.getElementById('geld-liste'); if (l) l.innerHTML = ausgabenListe(z.monat); return; }
    const el = ev.target.closest('[data-feld]');
    const eb = oben();
    if (!el || !eb) return;
    const wert = el.type === 'date' ? (el.value || null) : el.dataset.zahl ? Number(el.value) : el.value;
    if (el.dataset.feld.includes('.')) setzePfad(eb, el.dataset.feld, wert);
    else (eb.entwurf || eb)[el.dataset.feld] = wert;
    if (el.dataset.neuZeichnen) aktualisiereZusammenfassung();
    const oh = document.getElementById('of-hinweis');
    if (oh && el.dataset.offen !== undefined) oh.textContent = offenHinweis(eb.entwurf || eb, el.dataset.offen === '1');
    if (eb.art === 'gehaltsrechner') { if (el.dataset.ganz) renderEbenen(); else grAktualisieren(); }
    if (eb.art === 'zinseszins') { const zz = document.getElementById('zz-ergebnis'); if (zz) zz.innerHTML = zzErgebnis(eb); }
    const szh = document.getElementById('sz-hinweis');
    if (szh && eb.art === 'sparkonto') szh.textContent = sparzielSatz(sparzielEntwurf(eb.entwurf));
    const th = document.getElementById('tl-hinweis');
    if (th && (el.dataset.teilen || el.dataset.feld === 'betragText')) th.textContent = teilHinweis(eb.entwurf || eb);
    const ah = document.getElementById('au-hinweis');
    if (ah && (el.dataset.aufteilen || el.dataset.feld === 'betragText')) { const k = aufteilenKontext(eb); if (k) ah.textContent = aufteilenHinweis(k.t, k.haupt, k.gesamtText); }
    if (eb.art === 'einfuehrung') {
      const m = el.dataset.feld.match(/^listen\.(\w+)\.(\d+)\./);
      const ah = m && document.getElementById(`ef-ah-${m[1]}-${m[2]}`);
      if (ah) ah.textContent = E.anteilHinweis(eb.listen[m[1]][Number(m[2])], zahl);
    }
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-a-wechsel]');
    if (el && AKTION[el.dataset.aWechsel]) AKTION[el.dataset.aWechsel](el);
  });
  document.getElementById('dienste-datei').addEventListener('change', async (ev) => {
    const datei = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!datei) return;
    const r = DI.diensteAusDatei(await datei.text());
    if (!r.ok) { zeigeToast(r.fehler, null, 'fehler'); haptik('fehler'); return; }
    const alt = schichtarten();
    // Schichtarten nur aus den letzten 6 Monaten ableiten – alte Uhrzeiten sollen nicht versehentlich wieder auftauchen
    const ab = R.ymPlus(heuteYm(), -6);
    const arten = DI.schichtartenAus(r.dienste.filter((x) => x.d.slice(0, 7) >= ab), alt);
    oeffne({ art: 'dienste-import', dienste: r.dienste, monate: r.monate, arten, neueArten: arten.filter((a) => !alt.some((x) => x.k === a.k)).map((a) => a.k) });
  });
  document.getElementById('mue-datei').addEventListener('change', async (ev) => {
    const datei = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!datei) return;
    let zeilen;
    try { zeigeToast('Lese die Monatsübersicht …', null, 'info'); zeilen = (await pdfZeilen(datei)).flat(); }
    catch (e) { zeigeToast('Die PDF-Datei lässt sich nicht lesen. Trag die Stunden bitte von Hand ein („Stunden laut Arbeitgeber“).', null, 'fehler'); haptik('fehler'); return; }
    if (zeilen.some((x) => /Abrechnung der Brutto\/Netto-Bezüge/i.test(x))) { zeigeToast('Das ist eine Brutto-Netto-Abrechnung. Nimm dafür den Knopf „Abrechnung einlesen“.', null, 'fehler'); haptik('fehler'); return; }
    const r = DI.monatsuebersichtLesen(zeilen);
    if (!r.ok) { zeigeToast(r.fehler, null, 'fehler'); haptik('fehler'); return; }
    const a = DI.diensteAusUebersicht(r.dienste, schichtarten());
    z.toast = null;
    // Schichtarten: glatte Zeiten übernehmen; Dienstpauschale je Kürzel so, wie sie in der Übersicht gebucht ist
    const arten = DI.schichtartenAus(a.fertig.filter((x) => x.frei || (/:(00|15|30|45)$/.test(x.von) && /:(00|15|30|45)$/.test(x.bis))), schichtarten())
      .map((x) => (x.frei || !(x.k in a.pauschale) ? x : Object.assign({}, x, { pauschale: a.pauschale[x.k] })));
    // v29 Abgleich: Kalender ↔ Übersicht (Tage) und, nach Monatsende, Stunden des Arbeitgebers ↔ aus den Diensten gerechnet
    const tage = DI.diensteVergleich(z.daten.dienste, a.fertig.concat(a.ohne), r.monat);
    const gerechnet = r.fertig && r.lohnarten.length ? DI.stundenAusDiensten(a.fertig, r.monat, DI.land(z.daten), arten) : null;
    oeffne({ art: 'mue-import', ergebnis: r, fertig: a.fertig, ohne: a.ohne, arten, tage, gerechnet });
  });
  document.getElementById('csv-datei').addEventListener('change', async (ev) => {
    const datei = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!datei) return;
    let r;
    try { r = C.lesen(C.dekodieren(await datei.arrayBuffer())); }
    catch (e) { r = { ok: false, fehler: 'Die Datei lässt sich nicht lesen.' }; }
    if (!r.ok) { zeigeToast(r.fehler, null, 'fehler'); haptik('fehler'); return; }
    const eb = { art: 'csv-import', gelesen: r, dateiName: datei.name || '', konto: C.kontoRaten(z.daten, r) };
    eb.zeilen = C.vorschlaege(z.daten, r, eb.konto);
    csvSaldoStandard(eb);
    oeffne(eb);
  });
  document.getElementById('abr-datei').addEventListener('change', async (ev) => {
    const datei = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!datei) return;
    let blaetter;
    try { zeigeToast('Lese die Abrechnung …', null, 'info'); blaetter = await pdfZeilen(datei); }
    catch (e) { zeigeToast('Die PDF-Datei lässt sich nicht lesen.', null, 'fehler'); haptik('fehler'); return; }
    const r = AB.abrechnungLesen(blaetter);
    if (!r.ok) { zeigeToast(r.fehler, null, 'fehler'); haptik('fehler'); return; }
    z.toast = null;
    oeffne({ art: 'abrechnung', ergebnis: r });
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.id === 'vf-text') { ev.target.blur(); return; }
    if (ev.key === 'Escape' && z.ebenen.length && oben().art !== 'start') schliessen();
  });
  document.getElementById('import-datei').addEventListener('change', async (ev) => {
    const datei = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!datei) return;
    const text = await datei.text();
    const r = D.pruefeImport(text);
    if (!r.ok) { zeigeToast(r.fehler, null, 'fehler'); haptik('fehler'); return; }
    oeffne({ art: 'import-frage', daten: r.daten });
  });
  AKTION['import-ja'] = async () => {
    const neu = oben().daten; const vorher = kopie(z.daten);
    z.ebenen = [];
    z.daten = neu;
    z.daten.einstellungen.gesehenVersion = APP_VERSION;
    await aendern(() => {}, { text: 'Sicherung importiert', rueckgaengig: (d) => { Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, vorher); } });
  };
  // Zurück-Taste von Android (aus MainActivity aufgerufen): schließt zuerst die oberste Ebene
  window.__zurueck = () => {
    if (z.ebenen.length && oben().art === 'einfuehrung' && oben().schritt > 0) { AKTION['ef-zurueck'](); return true; }
    if (z.ebenen.length && oben().art !== 'start') { schliessen(); return true; }
    if (z.bearbeiten && z.gewaehlt) { z.gewaehlt = null; render(); return true; }
    if (z.bearbeiten) { z.bearbeiten = false; render(); return true; }
    if (z.ansicht !== 'monat' || z.monat !== heuteYm()) { z.ansicht = 'monat'; z.monat = heuteYm(); render(); return true; }
    return false;
  };
}

function aktualisiereZusammenfassung() {
  // nur den Text neu setzen, damit das Eingabefeld den Fokus behält
  const eb = oben();
  if (!eb || eb.art !== 'fixkosten') return;
  const tmp = document.createElement('div');
  tmp.innerHTML = EBENEN.fixkosten(eb);
  const neu = tmp.querySelector('[data-zusammenfassung]');
  const alt = document.querySelector('[data-zusammenfassung]');
  if (neu && alt) alt.textContent = neu.textContent;
  // geteilte Kosten: Felder ein-/ausblenden, wenn der Anteil unter 100 % fällt (Eingaben bleiben im Entwurf)
  const gn = tmp.querySelector('[data-geteilt]'), ga = document.querySelector('[data-geteilt]');
  if (gn && ga && gn.innerHTML !== ga.innerHTML && !ga.contains(document.activeElement)) ga.innerHTML = gn.innerHTML;
  const an = tmp.querySelector('[data-giltab]'), aa = document.querySelector('[data-giltab]');
  if (an && aa && an.innerHTML !== aa.innerHTML) aa.innerHTML = an.innerHTML;
}
