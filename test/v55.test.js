import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../www/js/policen.js';

test('v55: Datum aus Text', () => {
  assert.equal(P.datumAusText('Bis ca. 18.12.2026 entscheiden'), '2026-12-18');
  assert.equal(P.datumAusText('zum 1.3.2027 prüfen'), '2027-03-01');
  assert.equal(P.datumAusText('ohne Datum'), null);
});

test('v55: Als Nächstes – datierte Punkte zuerst, alte weg, Kündigung in 120 Tagen', () => {
  const daten = { fixkosten: [], policen: [
    { id: 'a', name: 'Haus', todos: ['Adresse melden', 'Bis 18.12.2026 entscheiden'] },
    { id: 'b', name: 'Alt', todos: ['Erledigen bis 01.10.2026'] },
    { id: 'c', name: 'Kfz', kuendigung: { frist: '1 Monat', fruehestens: '2027-02-01' } }
  ] };
  const l = P.naechsteSchritte(daten, '2026-12-10');
  assert.deepEqual(l.map((x) => x.bis), ['2026-12-18', '2026-12-31', null]);
  assert.equal(l[1].policeId, 'c');
  assert.equal(l[0].text, 'Bis 18.12.2026 entscheiden');
  assert.equal(l[2].text, 'Adresse melden');
});
