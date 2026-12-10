import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../www/js/rechnen.js';
import * as K from '../www/js/kontostand.js';
import * as P from '../www/js/policen.js';

// erfundene Zahlen
const basis = () => ({
  einstellungen: { startMonat: '2026-11' },
  kategorien: [{ id: 'leb', name: 'Lebensmittel', art: 'budget', budget: 100 }, { id: 'bild', name: 'Bildung', art: 'budget', budget: 0 }, { id: 'vers', name: 'Versicherungen', art: 'fix' }],
  fixkosten: [], einnahmen: [{ id: 'g', name: 'Gehalt', wieOft: 'monatlich', betrag: 2000, sicher: true, kommtAn: 'Tag', ankunftTag: 1, istWerte: [] }],
  sparraten: [{ id: 'spar', name: 'Sparkonto', betrag: 100, tag: 1, stand: 5000, standDatum: '2026-12-10', sockel: 3000,
    toepfe: [{ id: 'arzt', name: 'Arzt', rate: 20, stand: 0, standDatum: '2026-12-10' }, { id: 'urlaub', name: 'Urlaub', rate: 50, stand: 400, standDatum: '2026-12-10' }] }],
  uebertraege: [], buchungen: [], topfAusgaben: [],
  eingangskonto: { name: 'Giro', stand: 1000, standDatum: '2026-12-10' }
});

test('v53: Töpfe wachsen am Tag der Sparrate, frei = Stand − Sockel − Töpfe', () => {
  const d = basis();
  const sp = d.sparraten[0];
  const a = R.kontoAufteilung(d, sp, '2027-01-01');
  assert.equal(a.stand, 5100); // + Rate 100 am 1.1.
  assert.equal(a.toepfe[0].stand, 20);
  assert.equal(a.toepfe[1].stand, 450);
  assert.equal(a.frei, 5100 - 3000 - 20 - 450);
  assert.equal(a.unterSockel, false);
});

test('v53: Ausgabe direkt vom Sparkonto senkt Stand und Topf, nicht die Budgets', () => {
  const d = basis();
  d.topfAusgaben.push({ id: 't1', datum: '2026-12-12', betrag: 300, name: 'Kurs', kontoId: 'spar', topfId: 'urlaub', bezahltVon: 'konto', kategorieId: 'bild' });
  const sp = d.sparraten[0];
  const a = R.kontoAufteilung(d, sp, '2026-12-15');
  assert.equal(a.stand, 4700);
  assert.equal(a.toepfe[1].stand, 100);
  assert.equal(R.ausgegebenIm(d, '2026-12', 'bild'), 0);
  assert.equal(R.budgetUebergang(d, '2026-12').get('bild').drueber, 0);
});

test('v53: vom Girokonto bezahlt → offen, nach Rückholung gleich viel frei und Frei im Monat unverändert', () => {
  const d = basis();
  d.topfAusgaben.push({ id: 't2', datum: '2026-12-12', betrag: 250, name: 'Zahnarzt', kontoId: 'spar', topfId: 'arzt', bezahltVon: 'eingang' });
  const sp = d.sparraten[0];
  const vorher = R.kontoAufteilung(d, sp, '2026-12-15');
  assert.equal(vorher.offen, 250);
  assert.equal(vorher.stand, 5000);
  assert.equal(vorher.toepfe[0].stand, -250);
  // Girokonto: Ausgabe zählt in der Vorschau
  const bw = K.bewegungen(d, '2026-12-20');
  assert.ok(bw.some((x) => x.topfAusgabeId === 't2' && x.betrag === -250));
  const freiMonatVorher = R.monatsRechnung(d, '2026-12').frei;
  // zurückholen
  d.topfAusgaben[0].erledigt = '2026-12-14';
  d.uebertraege.push({ id: 'u1', datum: '2026-12-14', betrag: 250, vonKontoId: 'spar', kontoId: null, ausgleich: true });
  const nachher = R.kontoAufteilung(d, sp, '2026-12-15');
  assert.equal(nachher.offen, 0);
  assert.equal(nachher.stand, 4750);
  assert.equal(nachher.frei, vorher.frei);
  assert.equal(R.monatsRechnung(d, '2026-12').frei, freiMonatVorher);
  assert.ok(K.bewegungen(d, '2026-12-20').some((x) => x.datum === '2026-12-14' && x.betrag === 250));
});

test('v53: unter dem Sockel wird gemeldet', () => {
  const d = basis();
  d.sparraten[0].sockel = 4800;
  assert.equal(R.kontoAufteilung(d, d.sparraten[0], '2026-12-15').unterSockel, true);
});

test('v53: Police – Kündigung bis, Beitrag aus Fixkosten', () => {
  const d = basis();
  d.fixkosten.push({ id: 'f1', name: 'Haftpflicht', betrag: 60, wieOft: 'jaehrlich', tag: 1, monat: 2, kategorieId: 'vers', meinAnteil: 100 },
    { id: 'f2', name: 'Hausrat', betrag: 90, wieOft: 'jaehrlich', tag: 1, monat: 2, kategorieId: 'vers', meinAnteil: 100 });
  const p = { id: 'p1', name: 'Paket', fixkostenIds: ['f1', 'f2'], kuendigung: { frist: '3 Monate', fruehestens: '2028-02-01' } };
  assert.equal(P.kuendigenBis(p), '2027-10-31');
  assert.equal(P.beitrag(d, p, '2026-12').jahr, 150);
  const n = P.naechsteAbbuchung(d, p, '2026-12-10');
  assert.equal(n.datum.slice(0, 7), '2027-02');
  assert.equal(n.betrag, 150);
  const h = { esc: (x) => String(x), euro: (x) => x + ' €', kurz: (x) => x };
  assert.match(P.policeHtml(d, p, '2026-12-10', h), /Paket/);
  assert.match(P.policenListeHtml(Object.assign(d, { policen: [p] }), '2026-12-10', h), /Brief bis/);
});
