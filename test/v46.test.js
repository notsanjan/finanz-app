import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../www/js/rechnen.js';
import * as K from '../www/js/kontostand.js';

const abo = (extra = {}) => Object.assign({ id: 'a', name: 'Audible', betrag: 9.95, wieOft: 'monatlich', tag: 5, kategorieId: 'abos', abo: true, meinAnteil: 100 }, extra);

test('Pause: in den Pausenmonaten keine Abbuchung', () => {
  const f = abo({ pause: { von: '2026-12', bis: '2027-02' } });
  assert.equal(R.wirdAbgebuchtIm(f, '2026-11'), true);
  assert.equal(R.wirdAbgebuchtIm(f, '2026-12'), false);
  assert.equal(R.wirdAbgebuchtIm(f, '2027-02'), false);
  assert.equal(R.wirdAbgebuchtIm(f, '2027-03'), true);
  assert.deepEqual(R.pauseInfo(f, '2027-01'), { von: '2026-12', bis: '2027-02', jetzt: true });
  assert.equal(R.pauseInfo(f, '2027-03'), null);
});

test('Pause: nächste Abbuchungen überspringen die Pause', () => {
  const f = abo({ pause: { von: '2026-12', bis: '2027-01' } });
  const n = R.naechsteAbbuchungen({ fixkosten: [f] }, '2026-12-06');
  assert.equal(n[0].datum, '2027-02-05');
});

test('Zinseszins: ohne Zins = Summe der Einzahlungen', () => {
  const e = R.zinseszins({ start: 1000, rate: 100, zins: 0, jahre: 10 });
  assert.equal(e.wert, 13000); assert.equal(e.zinsen, 0);
});

test('Zinseszins: 100 €/Monat, 6 %, 10 Jahre ≈ 16.388 €', () => {
  const e = R.zinseszins({ start: 0, rate: 100, zins: 6, jahre: 10 });
  assert.ok(Math.abs(e.wert - 16387.93) < 1, String(e.wert));
});

test('Noch nicht abgebucht: Samstagszahlung bis Dienstag', () => {
  // 5.12.2026 ist ein Samstag
  const d = { buchungen: [{ id: 'b1', zeit: '2026-12-05T14:00', betrag: 20, kategorieId: 'freizeit' }, { id: 'b2', zeit: '2026-11-20T10:00', betrag: 5, kategorieId: 'freizeit' }] };
  assert.equal(R.spaetestensGebucht('2026-12-05'), '2026-12-08');
  const so = R.nochNichtAbgebucht(d, '2026-12-06');
  assert.equal(so.length, 1); assert.equal(so[0].wochenende, true);
  assert.equal(R.nochNichtAbgebucht(d, '2026-12-08').length, 1);
  assert.equal(R.nochNichtAbgebucht(d, '2026-12-09').length, 0);
});

test('Kontostand: geplante Ausgabe mit Monat wird abgezogen', () => {
  const daten = { kategorien: [], fixkosten: [], einnahmen: [], sparraten: [], uebertraege: [], buchungen: [], einstellungen: {},
    eingangskonto: { stand: 1000, standDatum: '2026-12-06' },
    wuensche: [{ id: 'w1', name: 'Kopfhörer', preis: 150, monat: '2026-12', status: 'geplant' }, { id: 'w2', name: 'Ohne Monat', preis: 99, status: 'geplant' }] };
  const v = K.vorschau(daten, '2026-12-06');
  const g = v.zukunft.concat(v.vorbei).filter((x) => x.art === 'geplant');
  assert.equal(g.length, 1); assert.equal(g[0].betrag, -150); assert.equal(v.vorbei.some((x) => x.art === 'geplant'), false); assert.equal(v.heute, 1000);
});
