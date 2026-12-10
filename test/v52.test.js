import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../www/js/rechnen.js';
import * as K from '../www/js/kontostand.js';

// erfundene Zahlen. Fall Jan 10.12.: Sonstiges ist selbst der Puffer und überzogen –
// der Überzug muss bei den anderen Budgets abgezogen sichtbar sein.
const basis = () => ({
  einstellungen: { startMonat: '2026-11', pufferKat: 'sonst' },
  kategorien: [
    { id: 'leb', name: 'Lebensmittel', art: 'budget', budget: 100 },
    { id: 'unt', name: 'Essen unterwegs', art: 'budget', budget: 50 },
    { id: 'sonst', name: 'Sonstiges', art: 'budget', budget: 20 },
    { id: 'wohnen', name: 'Wohnen', art: 'fix' }
  ],
  fixkosten: [], einnahmen: [{ id: 'g', name: 'Gehalt', wieOft: 'monatlich', betrag: 2000, sicher: true, kommtAn: 'Tag', ankunftTag: 1, istWerte: [] }],
  sparraten: [], uebertraege: [],
  buchungen: [
    { id: 'b1', zeit: '2026-12-03T12:00:00', kategorieId: 'sonst', betrag: 50 },
    { id: 'b2', zeit: '2026-12-04T12:00:00', kategorieId: 'leb', betrag: 20 },
    { id: 'b3', zeit: '2026-12-04T13:00:00', kategorieId: 'unt', betrag: 10 }
  ]
});

test('v52: Überzug des Puffers wird nach freiem Rest auf die anderen verteilt', () => {
  const u = R.budgetUebergang(basis(), '2026-12');
  // 30 € drüber; frei: Lebensmittel 80, unterwegs 40 → 2/3 und 1/3
  assert.equal(u.get('sonst').verteilt, 30);
  assert.equal(u.get('sonst').drueber, 0);
  assert.equal(u.get('leb').cap, 60);
  assert.equal(u.get('unt').cap, 30);
  assert.equal(u.get('leb').fremd, 20);
  assert.equal(u.get('leb').fremdVon[0].kategorie.id, 'sonst');
});

test('v52: „Bleibt übrig“ und Kontostand zählen den Überzug nicht doppelt', () => {
  const d = basis();
  const budgets = R.monatsRechnung(d, '2026-12').gruppen.find((g) => g.art === 'budget');
  assert.equal(budgets.summe, 170); // 100 + 50 + 20
  const o = K.offeneBudgets(d, '2026-12');
  assert.equal(o.reduce((a, x) => a + x.rest, 0), 90);
});

test('v52: reicht der freie Rest nicht, bleibt der Rest rot', () => {
  const d = basis();
  d.buchungen.push({ id: 'b4', zeit: '2026-12-05T12:00:00', kategorieId: 'sonst', betrag: 150 }); // 180 drüber, frei nur 120
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('sonst').verteilt, 120);
  assert.equal(u.get('sonst').drueber, 60);
  assert.equal(u.get('leb').cap, 0);
  assert.equal(u.get('unt').cap, 0);
});

test('v52: „Wenn leer, weiter mit: Nichts“ verteilt nichts', () => {
  const d = basis();
  d.kategorien[2].weiterMit = 'kein';
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('sonst').drueber, 30);
  assert.equal(u.get('leb').cap, 80);
});

test('v52: Konsumkonto und Girokonto bleiben getrennt', () => {
  const d = basis();
  d.sparraten = [{ id: 'k06', name: 'Konto 06', art: 'konsum', betrag: 300, tag: 1, stand: 300, standDatum: '2026-12-01' }];
  d.kategorien[0].kontoId = 'k06'; d.kategorien[2].kontoId = 'k06';
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('leb').cap, 50);  // 80 − 30
  assert.equal(u.get('unt').cap, 40);  // Girokonto, unberührt
});
