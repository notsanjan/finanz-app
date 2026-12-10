import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../www/js/rechnen.js';
import * as K from '../www/js/kontostand.js';

// erfundene Zahlen
const basis = (extra = {}) => Object.assign({
  einstellungen: { startMonat: '2026-11' },
  kategorien: [
    { id: 'leb', name: 'Lebensmittel', art: 'budget', budget: 100 },
    { id: 'unt', name: 'Essen unterwegs', art: 'budget', budget: 40 },
    { id: 'puf', name: 'Puffer', art: 'budget', budget: 50 },
    { id: 'wohnen', name: 'Wohnen', art: 'fix' }
  ],
  fixkosten: [], einnahmen: [{ id: 'g', name: 'Gehalt', wieOft: 'monatlich', betrag: 2000, sicher: true, kommtAn: 'Tag', ankunftTag: 1, istWerte: [] }],
  sparraten: [], uebertraege: [],
  buchungen: [
    { id: 'b1', zeit: '2026-12-03T12:00:00', kategorieId: 'unt', betrag: 52 },
    { id: 'b2', zeit: '2026-12-04T12:00:00', kategorieId: 'leb', betrag: 30 }
  ]
}, extra);

test('Übergang: zu viel bei „Essen unterwegs“ geht automatisch in den Puffer', () => {
  const d = basis();
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('unt').drueber, 0);
  assert.equal(u.get('unt').geliehen[0].kategorie.id, 'puf');
  assert.equal(u.get('unt').geliehen[0].betrag, 12);
  assert.equal(u.get('puf').cap, 38);
  assert.equal(u.get('puf').fremd, 12);
  assert.equal(u.get('leb').cap, 70);
});

test('Übergang: „Bleibt übrig“ zählt den übernommenen Teil nicht doppelt', () => {
  const d = basis();
  const r = R.monatsRechnung(d, '2026-12');
  const budgets = r.gruppen.find((g) => g.art === 'budget' && !g.konsum);
  assert.equal(budgets.summe, 190); // 100 + 40 + 50, nicht 202
});

test('Übergang: „kein“ heißt rot, nichts wird übernommen', () => {
  const d = basis();
  d.kategorien[1].weiterMit = 'kein';
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('unt').drueber, 12);
  assert.equal(u.get('puf').cap, 50);
  const budgets = R.monatsRechnung(d, '2026-12').gruppen.find((g) => g.art === 'budget');
  assert.equal(budgets.summe, 202);
});

test('Übergang: eigenes Ziel, und wenn das leer ist, weiter in dessen Ziel', () => {
  const d = basis();
  d.kategorien[1].weiterMit = 'leb';
  d.buchungen.push({ id: 'b3', zeit: '2026-12-05T12:00:00', kategorieId: 'unt', betrag: 80 }); // unterwegs 132 → 92 zu viel
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('unt').geliehen[0].betrag, 70);   // Lebensmittel hatte noch 70
  assert.equal(u.get('unt').geliehen[1].kategorie.id, 'puf');
  assert.equal(u.get('unt').geliehen[1].betrag, 22);
  assert.equal(u.get('unt').drueber, 0);
});

test('Übergang: Kreis (A → B → A) hängt nicht und rechnet den Rest als drüber', () => {
  const d = basis();
  d.kategorien[0].weiterMit = 'unt'; d.kategorien[1].weiterMit = 'leb';
  d.kategorien[2].budget = 0;
  d.buchungen.push({ id: 'b3', zeit: '2026-12-05T12:00:00', kategorieId: 'unt', betrag: 200 });
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('unt').geliehen[0].betrag, 70);
  assert.ok(u.get('unt').drueber > 0);
});

test('Übergang: nur auf demselben Konto (Konsumkonto hilft dem Girokonto nicht)', () => {
  const d = basis({ sparraten: [{ id: 'k06', name: 'Konto 06', art: 'konsum', betrag: 300, tag: 1, stand: 300, standDatum: '2026-12-01' }] });
  d.kategorien[2].kontoId = 'k06';
  assert.equal(R.weiterZiel(d, d.kategorien[1]), null);
});

test('Kontostand: offene Budgets nutzen den Rest nach dem Übergang', () => {
  const d = basis();
  const o = K.offeneBudgets(d, '2026-12');
  const puffer = o.find((x) => x.kategorie.id === 'puf');
  assert.equal(puffer.rest, 38);
});

test('Verlauf-Suche findet die Notiz', () => {
  const d = basis();
  d.buchungen[1].notiz = 'Geschenk für Lisa';
  const t = R.verlaufFiltern(d.buchungen, d, { text: 'lisa' });
  assert.deepEqual(t.map((b) => b.id), ['b2']);
});

test('Puffer frei wählbar (einstellungen.pufferKat), z. B. „Sonstiges“', () => {
  const d = basis();
  d.kategorien.push({ id: 'sonst', name: 'Sonstiges', art: 'budget', budget: 30 });
  d.einstellungen.pufferKat = 'sonst';
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('unt').geliehen[0].kategorie.id, 'sonst');
  assert.equal(u.get('sonst').cap, 18);
  assert.equal(u.get('puf').cap, 50);
  assert.equal(R.istPufferKat(d, d.kategorien[3]), false);
  assert.equal(R.istPufferKat(d, d.kategorien.find((k) => k.id === 'sonst')), true);
});

test('Puffer mit Budget 0 nimmt nichts, der Rest verteilt sich auf die anderen (v52)', () => {
  const d = basis();
  d.kategorien.push({ id: 'sonst', name: 'Sonstiges', art: 'budget', budget: 0 });
  d.einstellungen.pufferKat = 'sonst';
  const u = R.budgetUebergang(d, '2026-12');
  assert.equal(u.get('unt').geliehen.length, 0);
  assert.equal(u.get('unt').drueber, 0);
  assert.equal(u.get('unt').verteilt, 12);
});

test('Übergang mit vorläufigem Betrag (Widget)', () => {
  const d = basis();
  const u = R.budgetUebergang(d, '2026-12', { leb: 80 });
  assert.equal(u.get('leb').geliehen[0].betrag, 10);
  assert.equal(u.get('puf').cap, 28);
});
