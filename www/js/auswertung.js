// v54: Auswertung Tag für Tag, Ausblick und Steuer-Check (Wunsch Jan 10.12.2026, Entwurf „Finanzen – Auswertung, Ausblick, Steuer“)
// Reine Rechenfunktionen, ohne Oberfläche.
import * as R from './rechnen.js';
import * as K from './kontostand.js';

const tagPlus = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return R.datumText(x); };
const betragVon = (b) => Number(b.betrag) || 0;
const r2 = (x) => Math.round(x * 100) / 100;
const tageZwischen = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
export { tagPlus };

// Montag der Woche, in der d liegt
export function wochenStart(d) {
  const x = new Date(d + 'T12:00:00');
  const wt = (x.getDay() + 6) % 7;
  return tagPlus(d, -wt);
}

// Zeitraum: 7 oder 14 Tage bis Sonntag der Woche von heute, verschoben um offset Zeiträume
export function zeitraum(heute, zwei, offset = 0) {
  const anz = zwei ? 14 : 7;
  const ende = tagPlus(wochenStart(heute), 6 + offset * anz);
  const start = tagPlus(ende, -(anz - 1));
  const tage = []; for (let i = 0; i < anz; i++) tage.push(tagPlus(start, i));
  return { start, ende, tage, anz };
}

// Status einer Buchung gegenüber der Bank
export function bankStatus(daten, b, heute) {
  const d = (b.zeit || '').slice(0, 10);
  const abgleich = (daten.einstellungen || {}).letzterAbgleich;
  if (abgleich && d <= abgleich && !/noch nicht abgebucht/i.test(b.notiz || '')) return 'abgeglichen';
  if (/noch nicht abgebucht/i.test(b.notiz || '')) return 'offen';
  if (R.nochNichtAbgebucht(daten, heute).some((x) => x.buchung === b)) return 'offen';
  return 'vermutlich';
}

// Ausgaben je Tag und Kategorie
export function tageDaten(daten, tage, heute) {
  const kats = daten.kategorien || [];
  const katVon = (id) => kats.find((k) => k.id === id) || { id, name: 'Ohne Kategorie', farbe: '#a0aba8' };
  const reihenfolge = new Map(kats.map((k, i) => [k.id, i]));
  return tage.map((d) => {
    const bl = (daten.buchungen || []).filter((b) => (b.zeit || '').slice(0, 10) === d && betragVon(b) > 0);
    const gruppen = new Map();
    for (const b of bl) {
      const g = gruppen.get(b.kategorieId) || { kategorie: katVon(b.kategorieId), summe: 0, buchungen: [], offen: false };
      g.summe += betragVon(b);
      const st = bankStatus(daten, b, heute);
      g.buchungen.push({ buchung: b, status: st });
      if (st === 'offen') g.offen = true;
      gruppen.set(b.kategorieId, g);
    }
    const proKat = [...gruppen.values()].map((g) => Object.assign(g, { summe: r2(g.summe) }))
      .sort((a, b) => (reihenfolge.get(a.kategorie.id) ?? 999) - (reihenfolge.get(b.kategorie.id) ?? 999));
    return { datum: d, summe: r2(proKat.reduce((a, g) => a + g.summe, 0)), proKat, zukunft: d > heute };
  });
}

// Summen je Kategorie im Zeitraum, mit Vergleich zum Zeitraum davor
export function kategorieSummen(daten, z) {
  const imBereich = (von, bis) => (daten.buchungen || []).filter((b) => { const d = (b.zeit || '').slice(0, 10); return d >= von && d <= bis && betragVon(b) > 0; });
  const jetzt = imBereich(z.start, z.ende);
  const vorEnde = tagPlus(z.start, -1), vorStart = tagPlus(vorEnde, -(z.anz - 1));
  const vor = imBereich(vorStart, vorEnde);
  const sum = (l, id) => r2(l.filter((b) => b.kategorieId === id).reduce((a, b) => a + betragVon(b), 0));
  const ids = [...new Set(jetzt.concat(vor).map((b) => b.kategorieId))];
  const liste = ids.map((id) => ({ kategorie: (daten.kategorien || []).find((k) => k.id === id) || { id, name: 'Ohne Kategorie', farbe: '#a0aba8' }, summe: sum(jetzt, id), vorher: sum(vor, id) }))
    .filter((x) => x.summe > 0 || x.vorher > 0).sort((a, b) => b.summe - a.summe);
  return { liste, summe: r2(jetzt.reduce((a, b) => a + betragVon(b), 0)), vorher: r2(vor.reduce((a, b) => a + betragVon(b), 0)) };
}

// ---------- Ausblick ----------
// Konsum bis zum nächsten Übertrag mit dem Tempo der letzten 14 Tage
export function konsumPrognose(daten, heute) {
  const u = R.konsumUebersicht(daten, heute);
  if (!u) return null;
  const ids = new Set(u.kategorien.map((k) => k.id));
  const von = tagPlus(heute, -13);
  const letzte = (daten.buchungen || []).filter((b) => { const d = (b.zeit || '').slice(0, 10); return d >= von && d <= heute && ids.has(b.kategorieId); });
  const tempo = r2(letzte.reduce((a, b) => a + betragVon(b), 0) / 14);
  const tageRest = Math.max(0, tageZwischen(heute, u.naechster) - 1);
  const amEnde = r2(u.stand - tempo * tageRest);
  const p = R.periode(heute);
  const ue = R.budgetUebergang(daten, p);
  const proKat = u.kategorien.filter((k) => Number(k.budget) > 0).map((k) => {
    const von2 = tagPlus(heute, -13);
    const t = (daten.buchungen || []).filter((b) => b.kategorieId === k.id && (b.zeit || '').slice(0, 10) >= von2 && (b.zeit || '').slice(0, 10) <= heute).reduce((a, b) => a + betragVon(b), 0) / 14;
    const x = ue.get(k.id);
    const rest = x ? Math.max(0, x.cap) : Math.max(0, Number(k.budget) - R.ausgegebenIm(daten, p, k.id));
    if (t <= 0.01) return { kategorie: k, rest: r2(rest), reichtBis: null, passt: true, restAmEnde: r2(rest) };
    const tageReicht = Math.floor(rest / t);
    const reichtBis = tagPlus(heute, tageReicht);
    const passt = reichtBis >= u.naechster;
    return { kategorie: k, rest: r2(rest), reichtBis: passt ? null : reichtBis, passt, restAmEnde: r2(rest - t * tageRest) };
  });
  return { stand: u.stand, naechster: u.naechster, tempo, amEnde, tageRest, proKat };
}

// Ziele: Sparkonten mit Ziel und Töpfe mit Ziel
export function ziele(daten, heute) {
  const l = [];
  const monateBis = (fehlt, rate) => (rate > 0 ? Math.ceil(fehlt / rate) : null);
  for (const sp of R.sparratenNormal(daten)) {
    const stand = R.sparStand(sp, heute, daten);
    if (Number(sp.ziel) > 0) {
      const fehlt = Math.max(0, sp.ziel - stand);
      const m = monateBis(fehlt, Number(sp.betrag) || 0);
      l.push({ name: sp.name, stand, ziel: Number(sp.ziel), rate: Number(sp.betrag) || 0, monate: fehlt ? m : 0, art: 'konto' });
    }
    if (Number(sp.sockel) > 0) l.push({ name: 'Rücklage auf ' + sp.name, stand: Math.min(stand, sp.sockel), ziel: Number(sp.sockel), rate: 0, monate: stand >= sp.sockel ? 0 : null, art: 'sockel' });
    for (const t of sp.toepfe || []) {
      if (!(Number(t.ziel) > 0)) continue;
      const st = R.topfStand(daten, sp, t, heute);
      const fehlt = Math.max(0, t.ziel - st);
      l.push({ name: t.name, stand: st, ziel: Number(t.ziel), rate: Number(t.rate) || 0, monate: fehlt ? monateBis(fehlt, Number(t.rate) || 0) : 0, art: 'topf' });
    }
  }
  return l;
}

// Vermögen heute und in 12 Monaten (nur Stände und feste Raten, ohne Kursgewinne)
export function vermoegen(daten, heute) {
  const konten = R.sparratenNormal(daten);
  const kk = R.konsumKonto(daten), rl = R.ruecklage(daten);
  let jetzt = konten.reduce((a, sp) => a + R.sparStand(sp, heute, daten), 0);
  if (kk) jetzt += Math.max(0, R.konsumStand(daten, heute));
  if (rl) jetzt += Math.max(0, R.ruecklageStand(daten, heute));
  if (daten.eingangskonto && daten.eingangskonto.standDatum) jetzt += Number(daten.eingangskonto.stand) || 0;
  const rate = konten.reduce((a, sp) => a + (Number(sp.betrag) || 0), 0);
  const monate = []; for (let m = 1; m <= 12; m++) monate.push(r2(jetzt + rate * m));
  return { jetzt: r2(jetzt), rate: r2(rate), in12: monate[11], monate };
}

// Muster: Wochentage, Tage ohne Ausgaben, häufigster Ort
const WT = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export function muster(daten, heute) {
  const von = tagPlus(heute, -89);
  // mit Konsumkonto nur der Alltag (Konsum-Budgets), sonst verzerren große Einzelkäufe das Bild
  const nurKonsum = R.konsumKonto(daten) ? new Set(R.konsumKategorien(daten).map((k) => k.id)) : null;
  const bl = (daten.buchungen || []).filter((b) => { const d = (b.zeit || '').slice(0, 10); return d >= von && d <= heute && betragVon(b) > 0 && (!nurKonsum || nurKonsum.has(b.kategorieId)); });
  const proTag = new Map();
  for (const b of bl) { const d = b.zeit.slice(0, 10); proTag.set(d, (proTag.get(d) || 0) + betragVon(b)); }
  const wt = Array.from({ length: 7 }, () => ({ summe: 0, tage: 0 }));
  for (let i = 0; i < 90; i++) { const d = tagPlus(von, i); const w = new Date(d + 'T12:00:00').getDay(); wt[w].tage++; wt[w].summe += proTag.get(d) || 0; }
  const schnitt = wt.map((x, i) => ({ tag: WT[i], schnitt: x.tage ? r2(x.summe / x.tage) : 0 }));
  const top = [...schnitt].sort((a, b) => b.schnitt - a.schnitt)[0];
  const rest = r2(schnitt.filter((x) => x !== top).reduce((a, x) => a + x.schnitt, 0) / 6);
  const ws = wochenStart(heute);
  let ohne = 0, ohneVor = 0;
  for (let i = 0; i < 7; i++) { const d = tagPlus(ws, i); if (d <= heute && !proTag.get(d)) ohne++; if (!proTag.get(tagPlus(ws, i - 7))) ohneVor++; }
  const von30 = tagPlus(heute, -29);
  const orte = new Map();
  for (const b of bl) { if (b.zeit.slice(0, 10) < von30 || !b.ort) continue; const o = String(b.ort).trim(); const x = orte.get(o) || { ort: o, summe: 0, anzahl: 0 }; x.summe += betragVon(b); x.anzahl++; orte.set(o, x); }
  const ort = [...orte.values()].sort((a, b) => b.anzahl - a.anzahl || b.summe - a.summe)[0] || null;
  return { genug: bl.length >= 10, top, rest, ohne, ohneVor, ort: ort ? { ort: ort.ort, summe: r2(ort.summe), anzahl: ort.anzahl, jahr: r2(ort.summe * 365 / 30) } : null };
}

// ---------- Steuer-Check ----------
// Quellen (geprüft 10.12.2026): Entfernungspauschale 2026 38 Cent ab dem ersten km (BMF-Monatsbericht Februar 2026, nach infranken);
// Arbeitnehmer-Pauschbetrag 1.230 € (ADAC); Kontoführung 16 € ohne Nachweis (Haufe, Werbungskosten-ABC, H 9.1 LStH);
// Übungsleiterpauschale ab 2026 3.300 € (Medienservice Sachsen).
export const STEUER = { kmSatz: 0.38, pauschbetrag: 1230, konto: 16, uebungsleiter: 3300 };
const istBildung = (k) => k && (k.id === 'bildung' || /bildung|fortbildung|weiterbildung/i.test(k.name || ''));
export function steuerCheck(daten, jahr) {
  const e = (daten.einstellungen || {}).steuer || {};
  const imJahr = (d) => String(d || '').slice(0, 4) === String(jahr);
  const kats = daten.kategorien || [];
  const bildKats = new Set(kats.filter(istBildung).map((k) => k.id));
  const dienste = (daten.dienste || []).filter((x) => imJahr(x.d) && !x.frei).length;
  const tage = Number(e.tage) > 0 ? Number(e.tage) : dienste;
  const km = Number(e.km) || 0;
  const posten = [];
  posten.push({ id: 'fahrt', name: 'Fahrten zur Arbeit', betrag: r2(km * tage * STEUER.kmSatz), woher: km && tage ? `${tage} Tage${Number(e.tage) > 0 ? '' : ' laut Dienstplan'} × ${km} km × 0,38 €` : 'Kilometer und Arbeitstage eintragen', fehlt: !(km && tage) });
  const bild = (daten.buchungen || []).filter((b) => imJahr(b.zeit) && bildKats.has(b.kategorieId));
  const bildTopf = (daten.topfAusgaben || []).filter((a) => imJahr(a.datum) && bildKats.has(a.kategorieId));
  posten.push({ id: 'bildung', name: 'Fortbildung und Fachbücher', betrag: r2(bild.reduce((a, b) => a + betragVon(b), 0) + bildTopf.reduce((a, b) => a + betragVon(b), 0)), woher: `${bild.length + bildTopf.length} Ausgaben in „Bildung“ – nur Berufliches zählt` });
  const tagS = (daten.buchungen || []).filter((b) => imJahr(b.zeit) && (b.tags || []).some((t) => /^steuer$/i.test(t)) && !bildKats.has(b.kategorieId));
  posten.push({ id: 'tag', name: 'Arbeitsmittel und Sonstiges', betrag: r2(tagS.reduce((a, b) => a + betragVon(b), 0)), woher: `${tagS.length} Buchungen mit #steuer` });
  const verband = (daten.fixkosten || []).filter((f) => /verband|gewerkschaft|dbrd|verdi|komba/i.test(f.name || ''));
  posten.push({ id: 'verband', name: 'Berufsverband, Gewerkschaft', betrag: r2(verband.reduce((a, f) => a + [...Array(12)].reduce((s, _, i) => { const m = jahr + '-' + String(i + 1).padStart(2, '0'); return s + (R.wirdAbgebuchtIm(f, m) ? R.eigenerBetrag(f, m) : 0); }, 0), 0)), woher: verband.length ? verband.map((f) => f.name).join(', ') : 'keine Fixkoste mit „Verband“ gefunden' });
  if (e.kontoAus !== true) posten.push({ id: 'konto', name: 'Kontoführung', betrag: STEUER.konto, woher: 'Pauschale ohne Nachweis' });
  const summe = r2(posten.reduce((a, p) => a + p.betrag, 0));
  const riester = (daten.fixkosten || []).filter((f) => /riester/i.test(f.name || ''));
  const riesterJahr = r2(riester.reduce((a, f) => a + R.monatsAnteil(f, jahr + '-06') * 12, 0));
  return { jahr, posten, summe, pauschbetrag: STEUER.pauschbetrag, ueber: r2(summe - STEUER.pauschbetrag), riester: riesterJahr, km, tage, dienste };
}

// ---------- v57: Jahr und Monat auf einen Blick, „Meine Regel“ (Wunsch Jan 10.12.2026) ----------
// Ausgaben eines Monats je Kategorie: Buchungen plus abgebuchte Fixkosten (wie die Seite „Ausgaben“)
export function monatsAusgaben(daten, s, heute) {
  const bisHeute = s < R.periode(heute) ? '9999' : heute;
  const r = R.monatsRechnung(daten, s, { vorbei: s < R.periode(heute) });
  const m = new Map();
  const dazu = (id, b, fix) => { const x = m.get(id) || { betrag: 0, fix }; x.betrag = r2(x.betrag + b); m.set(id, x); };
  for (const b of R.buchungenIm(daten, s)) if (betragVon(b) > 0) dazu(b.kategorieId, betragVon(b), false);
  for (const g of r.gruppen.filter((x) => x.art === 'fix')) for (const p of g.posten.filter((x) => x.zaehlt && x.betrag > 0)) {
    if (R.abbuchungIm(p.fixkosten, s).gebucht > bisHeute) continue;
    dazu(g.kategorie.id, p.betrag, true);
  }
  return { r, proKat: m };
}

// Monate eines Jahres, die die App kennt (ab Startmonat, höchstens bis zum laufenden Monat)
export function jahresMonate(daten, jahr, heute) {
  const start = (daten.einstellungen || {}).startMonat || `${jahr}-01`, jetzt = R.periode(heute);
  const l = [];
  for (let m = 1; m <= 12; m++) { const s = `${jahr}-${String(m).padStart(2, '0')}`; if (s >= start && s <= jetzt) l.push(s); }
  return l;
}

// Töpfe der Regel. Jeder Topf: { id, name, ziel (Prozent vom Netto oder null), art: 'max' | 'min', kats: [Kategorie-Ids], konten: [Konto-Ids] }
const passtName = (re) => (x) => re.test(`${x.id} ${x.name || ''}`);
export function regelVorlage(daten, welche = 'jan') {
  const kats = daten.kategorien || [], fix = kats.filter((k) => k.art === 'fix'), budget = kats.filter((k) => k.art === 'budget');
  const spar = (daten.sparraten || []).filter((sp) => R.kontoArt(sp) === 'sparen');
  const ids = (l) => l.map((x) => x.id);
  if (welche === '503020') return [
    { id: 'fix', name: 'Fixkosten', ziel: 50, art: 'max', kats: ids(fix), konten: [] },
    { id: 'wuensche', name: 'Wünsche', ziel: 30, art: 'max', kats: ids(budget), konten: [] },
    { id: 'sparen', name: 'Sparen', ziel: 20, art: 'min', kats: [], konten: ids(spar) }
  ];
  const wohnen = fix.filter(passtName(/wohn|miete|strom|nebenkost|heiz/i));
  const schutz = fix.filter((k) => !wohnen.includes(k) && passtName(/versicher|vorsorge|schutz|absicher/i)(k));
  const not = spar.filter(passtName(/notgroschen|tagesgeld|notfall/i));
  return [
    { id: 'wohnen', name: 'Wohnen', ziel: 30, art: 'max', kats: ids(wohnen), konten: [] },
    { id: 'schutz', name: 'Versicherung', ziel: 30, art: 'max', kats: ids(schutz), konten: [] },
    { id: 'sparen', name: 'Sparen', ziel: 30, art: 'min', kats: [], konten: ids(spar.filter((x) => !not.includes(x))) },
    { id: 'not', name: 'Notgroschen', ziel: 10, art: 'min', kats: [], konten: ids(not) },
    { id: 'alltag', name: 'Alltag', ziel: null, art: 'max', kats: ids(budget), konten: [] }
  ];
}
export function regel(daten) {
  const r = (daten.einstellungen || {}).regel;
  return r && Array.isArray(r.toepfe) && r.toepfe.length ? r.toepfe : regelVorlage(daten, 'jan');
}
export const SPIELRAUM = 3; // Prozentpunkte
export function topfPasst(t, anteil) {
  if (t.ziel == null) return null;
  return t.art === 'min' ? anteil >= t.ziel - SPIELRAUM : anteil <= t.ziel + SPIELRAUM;
}
// Ein Monat (oder mehrere zusammen) gegen die Regel
export function regelPruefung(daten, monate, heute, toepfe = regel(daten)) {
  let netto = 0; const betrag = toepfe.map(() => 0); let rest = 0;
  for (const s of monate) {
    const { r, proKat } = monatsAusgaben(daten, s, heute);
    netto += r.einkommen;
    const zugeordnet = new Set();
    toepfe.forEach((t, i) => {
      for (const id of t.kats || []) { if (proKat.has(id)) { betrag[i] += proKat.get(id).betrag; zugeordnet.add(id); } }
      for (const id of t.konten || []) { const k = r.konten.find((x) => x.konto.id === id); if (k) betrag[i] += Math.max(0, k.betrag); }
    });
    for (const [id, x] of proKat) if (!zugeordnet.has(id)) rest += x.betrag;
  }
  const anteil = (b) => (netto > 0 ? b / netto * 100 : 0);
  const liste = toepfe.map((t, i) => ({ topf: t, betrag: r2(betrag[i]), anteil: anteil(betrag[i]), leer: !(t.kats || []).length && !(t.konten || []).length, passt: netto > 0 && ((t.kats || []).length || (t.konten || []).length) ? topfPasst(t, anteil(betrag[i])) : null }));
  const summe = liste.reduce((a, x) => a + x.betrag, 0) + rest;
  return { netto: r2(netto), liste, rest: r2(rest), restAnteil: anteil(rest), uebrig: r2(netto - summe), uebrigAnteil: anteil(netto - summe) };
}

// ---------- v57b: „Meine Regel“ auch vom Vermögen (Jan: „des Gesamtkapitals“) ----------
// Teile des Vermögens an einem Tag: Girokonto (nur für heute bekannt), Konsumkonto, Rücklage, Sparkonten –
// Konten mit Sockel/Töpfen werden in Sockel, Töpfe und „frei“ aufgeteilt
export function vermoegenTeile(daten, d, heute) {
  const l = [];
  if (d >= heute) { const v = K.vorschau(daten, heute); if (v) l.push({ id: 'giro', name: v.name || 'Girokonto', betrag: r2(v.heute) }); }
  if (R.konsumKonto(daten)) l.push({ id: 'konsum', name: R.konsumKonto(daten).name || 'Konsumkonto', betrag: r2(R.konsumStand(daten, d)) });
  const rk = R.ruecklage(daten);
  if (rk) l.push({ id: rk.id, name: rk.name || 'Rücklagenkonto', betrag: r2(R.ruecklageStand(daten, d)) });
  for (const sp of R.sparratenNormal(daten)) {
    const a = R.kontoAufteilung(daten, sp, d);
    if (!a.aktiv) { l.push({ id: sp.id, name: sp.name, betrag: r2(a.stand) }); continue; }
    if (a.sockel > 0) l.push({ id: sp.id + ':sockel', name: `${sp.name} · Sockel`, betrag: r2(Math.min(a.sockel, Math.max(0, a.stand))) });
    for (const t of a.toepfe) l.push({ id: sp.id + ':topf:' + t.topf.id, name: `${sp.name} · ${String(t.topf.name || 'Topf').replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')}`, betrag: r2(Math.max(0, t.stand)) });
    l.push({ id: sp.id + ':frei', name: `${sp.name} · frei`, betrag: r2(a.frei) });
  }
  return l;
}
// Vorschlag, welcher Teil zu welchem Topf gehört (nach Namen)
export function vermoegenVorschlag(daten, toepfe, heute) {
  const teile = vermoegenTeile(daten, heute, heute);
  const zu = new Map(toepfe.map((t) => [t.id, []]));
  const hat = (id) => zu.has(id);
  for (const x of teile) {
    const n = x.name.toLowerCase();
    let ziel = null;
    if (/sockel|notgroschen|tagesgeld|notfall/.test(n) && hat('not')) ziel = 'not';
    else if (/wohn|eigenkapital|haus/.test(n) && !/bauspar/.test(n) && hat('wohnen')) ziel = 'wohnen';
    else if (/arzt|gesund|versicher|rücklage|ruecklage/.test(n) && hat('schutz')) ziel = 'schutz';
    else if ((x.id === 'giro' || x.id === 'konsum') && hat('alltag')) ziel = 'alltag';
    else if ((x.id === 'giro' || x.id === 'konsum') && hat('wuensche')) ziel = 'wuensche';
    else if (hat('sparen')) ziel = 'sparen';
    if (ziel) zu.get(ziel).push(x.id);
  }
  return toepfe.map((t) => Object.assign({}, t, { teile: Array.isArray(t.teile) ? t.teile : zu.get(t.id) || [] }));
}
// Prüfung vom Vermögen an einem Stichtag: beim Vermögen ist das Ziel eine Aufteilung, also zählt der Abstand in beide Richtungen
export const VERMOEGEN_SPIELRAUM = 5;
export function vermoegenPruefung(daten, d, heute, toepfe = regel(daten)) {
  const tp = vermoegenVorschlag(daten, toepfe, heute);
  const teile = vermoegenTeile(daten, d, heute);
  const summe = teile.reduce((a, x) => a + Math.max(0, x.betrag), 0);
  const zugeordnet = new Set();
  const liste = tp.map((t) => {
    const b = teile.filter((x) => t.teile.includes(x.id)).reduce((a, x) => { zugeordnet.add(x.id); return a + Math.max(0, x.betrag); }, 0);
    const anteil = summe > 0 ? b / summe * 100 : 0;
    return { topf: t, betrag: r2(b), anteil, leer: !t.teile.length, passt: summe > 0 && t.teile.length && t.ziel != null ? Math.abs(anteil - t.ziel) <= VERMOEGEN_SPIELRAUM : null };
  });
  const rest = teile.filter((x) => !zugeordnet.has(x.id)).reduce((a, x) => a + Math.max(0, x.betrag), 0);
  return { summe: r2(summe), liste, rest: r2(rest), restAnteil: summe > 0 ? rest / summe * 100 : 0, mitGiro: teile.some((x) => x.id === 'giro') };
}
// Ab wann Stände bekannt sind (frühestes eingetragenes Stand-Datum der Konten)
export function vermoegenAb(daten) {
  const l = (daten.sparraten || []).filter((sp) => R.kontoArt(sp) !== 'extern').map((sp) => sp.standDatum).filter(Boolean);
  return l.length ? l.sort()[0] : null;
}
