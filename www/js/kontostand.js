// v36: Kontostand-Vorschau fürs Eingangskonto (Girokonto, auf dem Gehalt und Fixkosten laufen).
// Gespeichert wird nur der Stand, den Jan einträgt (oder den eine CSV-Datei liefert):
//   daten.eingangskonto = { name, stand, standDatum: "2026-11-19", standZeit: ISO }
// Alles andere wird gerechnet: Stand + Einnahmen − Fixkosten − Daueraufträge − Buchungen, die nicht vom
// Konsumkonto bezahlt werden. v46: geplante Ausgaben mit Monat sind drin. Nicht drin: Schulden, Konsum-Ausgaben.
import * as R from './rechnen.js';

const rund = (x) => Math.round(x * 100) / 100;
const tagIm = (s, tag) => s + '-' + R.zweistellig(Math.min(tag || 1, R.tageImMonat(s)));
const nachTag = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return R.datumText(x); };

export function eingangskonto(daten) {
  const ek = daten && daten.eingangskonto;
  return ek && ek.standDatum && isFinite(Number(ek.stand)) ? ek : null;
}
export function kontoName(daten) { const ek = daten && daten.eingangskonto; return (ek && ek.name) || 'Girokonto'; }

// Liegt ein Zeitpunkt (Datum + optional lokale Zeit) nach dem eingetragenen Stand?
// Am Tag des Stands zählt nur, was später als der Stand angelegt wurde (Buchungen mit Uhrzeit).
function nachStand(ek, datum, zeit) {
  if (datum > ek.standDatum) return true;
  if (datum < ek.standDatum || !zeit || !ek.standZeit) return false;
  return zeit > R.zeitText(new Date(ek.standZeit));
}

// Gehalt: Ist-Wert des Monats (mit Datum), sonst Schätzung am Ankunftstag.
// Kommt der Tag aufs Wochenende/einen Feiertag, rechnet die Vorschau vorsichtig mit dem nächsten Bankarbeitstag.
function gehaltIm(g, s) {
  const ist = (g.istWerte || []).find((w) => R.gehaltMonat(w.datum) === s);
  if (ist) return { datum: ist.datum, betrag: Number(ist.betrag) || 0, geschaetzt: false };
  const tag = R.gehaltDatum(g, s);
  const w = R.einnahmeIm(g, s);
  return { datum: R.bankTag(tag), eigentlich: tag, betrag: w.betrag, geschaetzt: true };
}

// Alle Bewegungen auf dem Eingangskonto zwischen (stand, bis]
export function bewegungen(daten, bis) {
  const ek = eingangskonto(daten);
  if (!ek) return [];
  const von = ek.standDatum;
  const l = [];
  const dazu = (datum, betrag, text, art, extra = {}) => { if (Math.abs(betrag) > 0.004) l.push(Object.assign({ datum, betrag: rund(betrag), text, art }, extra)); };
  const kk = R.konsumKonto(daten);
  const rk = R.ruecklage(daten);
  const g = R.gehaltVon(daten);
  const monate = [];
  // v43: s ist der Monat der App (ggf. von Gehalt zu Gehalt) – bis zum Monat, zu dem `bis` gehört
  for (let s = R.ymPlus(R.ymAus(von), -1); s <= R.periode(bis); s = R.ymPlus(s, 1)) monate.push(s);
  const imBereich = (d) => d > von && d <= bis;

  for (const s of monate) {
    // Einnahmen
    for (const e of daten.einnahmen || []) {
      if (!R.einnahmeAktivIm(e, s)) continue;
      if (g && e === g) {
        const w = gehaltIm(g, s);
        if (imBereich(w.datum)) dazu(w.datum, w.betrag, e.name || 'Gehalt', 'gehalt', { geschaetzt: w.geschaetzt, eigentlich: w.eigentlich });
        continue;
      }
      const ist = (e.istWerte || []).filter((x) => (e.wieOft === 'monatlich' ? R.gehaltMonat(x.datum) : R.periode(x.datum)) === s);
      if (ist.length) { for (const x of ist) if (imBereich(x.datum)) dazu(x.datum, Number(x.betrag) || 0, e.name, 'einnahme'); continue; }
      const w = R.einnahmeIm(e, s);
      if (!w.zaehlt) continue;
      // ohne Tag: einmalige am Monatsende (vorsichtig), monatliche am Ankunftstag
      const datum = e.wieOft === 'monatlich' ? R.datumIm(s, R.ankunftsTag(e, s)) : R.zeitraum(s).bis;
      if (imBereich(datum)) dazu(datum, w.betrag, e.name, 'einnahme', { geschaetzt: !e.sicher, tagOffen: e.wieOft !== 'monatlich' });
    }
    // Fixkosten am Bankarbeitstag; mit Rücklagenkonto zahlt die Rücklage die nicht monatlichen
    for (const f of daten.fixkosten || []) {
      if (!R.wirdAbgebuchtIm(f, s)) continue;
      if (rk && f.wieOft !== 'monatlich') continue;
      const { faellig, gebucht } = R.abbuchungIm(f, s);
      if (!imBereich(gebucht)) continue;
      const eigen = R.eigenerBetrag(f, s);
      const voll = Number(R.betragIm(f, s).betrag) || 0;
      // Geteilt mit Überweisungstag: Bank bucht den vollen Betrag ab, der Rest kommt am Tag der Überweisung
      if (f.erstattungTag && voll - eigen > 0.004) {
        dazu(gebucht, -voll, f.name, 'fix', { fixkostenId: f.id, verschoben: gebucht !== faellig });
        const zur = R.datumIm(s, Number(f.erstattungTag));
        if (imBereich(zur)) dazu(zur, voll - eigen, (f.teiltMit ? f.teiltMit + ': ' : '') + f.name + ' zurück', 'einnahme');
      } else dazu(gebucht, -eigen, f.name, 'fix', { fixkostenId: f.id, verschoben: gebucht !== faellig });
    }
    // Daueraufträge auf eigene Konten (Rücklage, Sparen, Konsum, andere)
    for (const sp of daten.sparraten || []) {
      const b = Number(sp.betrag) || 0;
      if (b <= 0) continue;
      const d = tagIm(s, sp.tag || 1);
      if (imBereich(d)) dazu(d, -b, 'Aufs ' + sp.name, 'konto', { kontoId: sp.id });
    }
  }
  // Einmalige Überträge: vom Eingangskonto weg (−) oder vom eigenen Konto zurück (+)
  for (const u of daten.uebertraege || []) {
    if (!imBereich(u.datum) && !(u.datum === von && u.angelegt && nachStand(ek, u.datum, R.zeitText(new Date(u.angelegt))))) continue;
    const sp = (daten.sparraten || []).find((x) => x.id === u.kontoId);
    const vonSp = (daten.sparraten || []).find((x) => x.id === u.vonKontoId);
    if (R.ausEingang(u)) dazu(u.datum, -(Number(u.betrag) || 0), 'Aufs ' + (sp ? sp.name : 'Konto'), 'konto');
    else if (!u.kontoId) dazu(u.datum, Number(u.betrag) || 0, 'Vom ' + (vonSp ? vonSp.name : 'Konto') + ' zurück', 'einnahme');
  }
  // Buchungen, die nicht vom Konsumkonto bezahlt werden (Budgets vom Eingangskonto)
  for (const b of daten.buchungen || []) {
    const k = R.kategorie(daten, b.kategorieId);
    if (k && R.istKonsum(daten, k, kk)) continue;
    const d = b.zeit.slice(0, 10);
    if (d > bis || !nachStand(ek, d, b.zeit)) continue;
    dazu(d, -(Number(b.betrag) || 0), b.ort || (k ? k.name : 'Ausgabe'), 'buchung', { buchungId: b.id, bankBis: R.spaetestensGebucht(d) });
  }
  // v53: Topf-Ausgaben, die vom Girokonto bezahlt wurden (z. B. Arztrechnung aus dem Topf „Arzt“)
  for (const a of daten.topfAusgaben || []) {
    if (a.bezahltVon !== 'eingang' || !imBereich(a.datum)) continue;
    dazu(a.datum, -(Number(a.betrag) || 0), a.name || 'Ausgabe aus Topf', 'buchung', { topfAusgabeId: a.id });
  }
  // Einnahmen zuerst, dann Abbuchungen (Gehalt kommt meist früh am Tag)
  const rang = (x) => (x.betrag > 0 ? 0 : 1);
  return l.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : rang(a) - rang(b)));
}

// Noch nicht ausgegebenes Budget (nur Budgets vom Eingangskonto) – die Vorschau zieht es vorsichtig ab
export function offeneBudgets(daten, s) {
  const kk = R.konsumKonto(daten);
  const uebergang = R.budgetUebergang(daten, s);
  return (daten.kategorien || []).filter((k) => k.art === 'budget' && !R.istKonsum(daten, k, kk))
    .map((k) => { const ue = uebergang.get(k.id); return { kategorie: k, rest: rund(Math.max(0, ue ? ue.cap : (Number(k.budget) || 0) - R.ausgegebenIm(daten, s, k.id))) }; })
    .filter((x) => x.rest > 0);
}

// Nächstes Gehalt nach heute (Ist-Wert oder Schätzung)
export function naechstesGehalt(daten, heute) {
  const g = R.gehaltVon(daten);
  if (!g) return null;
  for (let i = 0; i < 3; i++) {
    const s = R.ymPlus(R.ymAus(heute), i);
    if (!R.einnahmeAktivIm(g, s)) continue;
    const w = gehaltIm(g, s);
    if (w.datum > heute) return Object.assign({ monat: s, name: g.name || 'Gehalt' }, w);
  }
  return null;
}

// Vorschau: Stand heute, Liste mit Stand nach jeder Bewegung, tiefster Stand (gesamt und bis zum Gehalt)
export function vorschau(daten, heute) {
  const ek = eingangskonto(daten);
  if (!ek) return null;
  const ng = naechstesGehalt(daten, heute);
  // bis zum Monatsende nach dem nächsten Gehalt (dort kommen meist Miete und Daueraufträge) …
  const ende = (s) => s + '-' + R.zweistellig(R.tageImMonat(s));
  // … plus 5 Tage: Daueraufträge und Abbuchungen am Monatsanfang (auch nach einem Wochenende)
  let bis = ende(ng ? R.ymAus(ng.datum) : R.ymAus(heute));
  if (bis < nachTag(heute, 7)) bis = ende(R.ymPlus(R.ymAus(heute), 1));
  bis = nachTag(bis, 5);
  const alle = bewegungen(daten, bis);
  // offene Budgets vom Eingangskonto: dieser Monat heute, nächster Monat am 1.
  const budgets = [];
  const p0 = R.periode(heute);
  for (const s of [p0, R.ymPlus(p0, 1)]) {
    const tag = s === p0 ? heute : R.zeitraum(s).von;
    if (tag > bis || tag <= ek.standDatum && s !== p0) continue;
    const rest = offeneBudgets(daten, s).reduce((a, x) => a + x.rest, 0);
    if (rest > 0) budgets.push({ datum: tag, betrag: -rund(rest), text: 'Noch offen in Budgets', art: 'budget', geschaetzt: true, monat: s });
  }
  // v46: geplante Ausgaben (Wünsche mit Monat) – am Monatsanfang, im laufenden Monat heute; vom Konsumkonto bezahlte nicht.
  // Bei einer Budget-Kategorie zählt nur, was über den noch offenen Rest hinausgeht (der Rest ist oben schon abgezogen).
  const kk = R.konsumKonto(daten);
  for (const w of R.offeneWuensche(daten)) {
    if (!w.monat) continue;
    const k = w.kategorieId ? R.kategorie(daten, w.kategorieId) : null;
    if (k && R.istKonsum(daten, k, kk)) continue;
    const tag = w.monat <= p0 ? heute : R.zeitraum(w.monat).von;
    if (tag > bis) continue;
    let betrag = R.preisBis(w);
    if (k && k.art === 'budget') {
      const off = offeneBudgets(daten, w.monat <= p0 ? p0 : w.monat).find((x) => x.kategorie.id === k.id);
      const mitGezaehlt = w.monat <= R.ymPlus(p0, 1) ? (off ? off.rest : 0) : 0;
      betrag = Math.max(0, betrag - mitGezaehlt);
    }
    if (betrag > 0.004) budgets.push({ datum: tag, betrag: -rund(betrag), text: 'Geplant: ' + w.name, art: 'geplant', geschaetzt: true, wunschId: w.id });
  }
  const liste = alle.concat(budgets).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : (a.betrag > 0 ? 0 : 1) - (b.betrag > 0 ? 0 : 1)));
  let stand = Number(ek.stand) || 0;
  let standHeute = stand;
  for (const x of liste) {
    stand = rund(stand + x.betrag);
    x.stand = stand;
    x.vorbei = x.datum <= heute && x.art !== 'budget' && x.art !== 'geplant';
    if (x.vorbei) standHeute = stand;
  }
  const zukunft = liste.filter((x) => !x.vorbei);
  const tiefsterIn = (l, start) => l.reduce((m, x) => (x.stand < m.stand ? { stand: x.stand, datum: x.datum } : m), { stand: start, datum: heute });
  const tiefster = tiefsterIn(zukunft, standHeute);
  const vorGehalt = ng ? tiefsterIn(zukunft.filter((x) => x.datum < ng.datum), standHeute) : null;
  return {
    konto: ek, name: kontoName(daten), standDatum: ek.standDatum, heute: rund(standHeute), bis,
    vorbei: liste.filter((x) => x.vorbei), zukunft, tiefster, gehalt: ng, vorGehalt,
    tageAlt: Math.round((new Date(heute + 'T12:00:00') - new Date(ek.standDatum + 'T12:00:00')) / 864e5)
  };
}
