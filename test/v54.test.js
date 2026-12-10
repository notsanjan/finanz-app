import test from 'node:test';
import assert from 'node:assert/strict';
import * as AW from '../www/js/auswertung.js';

// erfundene Zahlen
const basis = () => ({
  einstellungen: { startMonat: '2026-11', letzterAbgleich: '2026-12-05', steuer: { km: 20, tage: 0 } },
  kategorien: [{ id: 'leb', name: 'Lebensmittel', art: 'budget', budget: 200, farbe: '#7fd6c8' }, { id: 'bildung', name: 'Bildung', art: 'budget', budget: 0, farbe: '#c9d27a' }],
  fixkosten: [{ id: 'f1', name: 'Berufsverband', betrag: 6, wieOft: 'monatlich', tag: 1, kategorieId: 'x', meinAnteil: 100 }, { id: 'f2', name: 'Riester', betrag: 50, wieOft: 'monatlich', tag: 1, kategorieId: 'x', meinAnteil: 100 }],
  einnahmen: [], sparraten: [], uebertraege: [], wuensche: [], schulden: [], topfAusgaben: [{ id: 't', datum: '2026-10-05', betrag: 500, kontoId: 's', kategorieId: 'bildung', bezahltVon: 'konto' }],
  dienste: [{ d: '2026-03-01', k: 'R1T' }, { d: '2026-03-02', k: 'R1T' }, { d: '2026-03-03', frei: true }],
  buchungen: [
    { id: 'a', zeit: '2026-12-01T10:00:00', kategorieId: 'leb', betrag: 20, ort: 'Netto' },
    { id: 'b', zeit: '2026-12-01T18:00:00', kategorieId: 'bildung', betrag: 30, ort: 'Buch' },
    { id: 'c', zeit: '2026-12-08T10:00:00', kategorieId: 'leb', betrag: 15, ort: 'Netto', notiz: 'noch nicht abgebucht' },
    { id: 'd', zeit: '2026-11-25T10:00:00', kategorieId: 'leb', betrag: 10, ort: 'Netto', tags: ['steuer'] }
  ]
});

test('v54: Zeitraum Woche und zwei Wochen enden am Sonntag', () => {
  const w = AW.zeitraum('2026-12-10', false, 0);
  assert.equal(w.start, '2026-12-07'); assert.equal(w.ende, '2026-12-13'); assert.equal(w.tage.length, 7);
  const z = AW.zeitraum('2026-12-10', true, -1);
  assert.equal(z.ende, '2026-11-29'); assert.equal(z.tage.length, 14);
});

test('v54: Tage nach Kategorie, Status gegenüber der Bank', () => {
  const d = basis();
  const t = AW.tageDaten(d, ['2026-12-01', '2026-12-08'], '2026-12-10');
  assert.equal(t[0].summe, 50);
  assert.deepEqual(t[0].proKat.map((g) => g.kategorie.id), ['leb', 'bildung']);
  assert.equal(t[0].proKat[0].buchungen[0].status, 'abgeglichen');
  assert.equal(t[1].proKat[0].offen, true);
});

test('v54: Summen je Kategorie mit Vergleich', () => {
  const d = basis();
  const ks = AW.kategorieSummen(d, AW.zeitraum('2026-12-03', false, 0));
  assert.equal(ks.summe, 50);
  assert.equal(ks.vorher, 10);
});

test('v54: Steuer-Check sammelt Werbungskosten', () => {
  const d = basis();
  const s = AW.steuerCheck(d, 2026);
  const p = Object.fromEntries(s.posten.map((x) => [x.id, x.betrag]));
  assert.equal(s.dienste, 2);
  assert.equal(p.fahrt, 15.2);        // 2 Dienste × 20 km × 0,38
  assert.equal(p.bildung, 530);       // Buch 30 + Topf-Ausgabe 500
  assert.equal(p.tag, 10);
  assert.equal(p.verband, 72);
  assert.equal(p.konto, 16);
  assert.equal(s.riester, 600);
  assert.equal(s.ueber, Math.round((s.summe - 1230) * 100) / 100);
});
