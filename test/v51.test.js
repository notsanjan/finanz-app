import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../www/js/rechnen.js';

// erfundene Zahlen
const daten = () => ({
  buchungen: [
    { id: 'a', zeit: '2026-12-01T09:00:00', kategorieId: 'tank', betrag: 20, quelle: 'erkannt' },
    { id: 'b', zeit: '2026-12-01T09:00:00', kategorieId: 'snack', betrag: 5, quelle: 'erkannt' },
    { id: 'c', zeit: '2026-12-02T10:00:00', kategorieId: 'leb', betrag: 3.5, quelle: 'erkannt' }
  ]
});

test('v51: aufgeteilte Zahlung gilt als schon gebucht (Summe der Teile)', () => {
  assert.ok(R.schonGebucht(daten(), { zeit: '2026-12-01T09:00:00', betrag: 25 }));
});
test('v51: gleiche Zeit und gleicher Betrag gilt als schon gebucht', () => {
  assert.ok(R.schonGebucht(daten(), { zeit: '2026-12-02T10:00:00', betrag: 3.5 }));
});
test('v51: anderer Betrag oder andere Zeit ist neu', () => {
  assert.equal(R.schonGebucht(daten(), { zeit: '2026-12-02T10:00:00', betrag: 4 }), null);
  assert.equal(R.schonGebucht(daten(), { zeit: '2026-12-02T10:05:00', betrag: 3.5 }), null);
  assert.equal(R.schonGebucht(daten(), { betrag: 3.5 }), null);
});
