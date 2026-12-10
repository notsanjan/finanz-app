import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../www/js/rechnen.js';
import * as AW from '../www/js/auswertung.js';
import { leereDaten } from '../www/js/daten.js';

function daten() {
  const d = leereDaten();
  d.einstellungen.startMonat = '2026-10';
  d.einnahmen = [{ id: 'g', name: 'Gehalt', betrag: 2000, wieOft: 'monatlich', tag: 1, status: 'fest', gehalt: true }];
  d.kategorien = [
    { id: 'wohnen', name: 'Wohnen', art: 'fix' }, { id: 'versicherungen', name: 'Versicherungen', art: 'fix' },
    { id: 'leb', name: 'Lebensmittel', art: 'budget', budget: 300 }
  ];
  d.fixkosten = [
    { id: 'miete', name: 'Miete', kategorieId: 'wohnen', betrag: 700, wieOft: 'monatlich', tag: 1 },
    { id: 'haft', name: 'Haftpflicht', kategorieId: 'versicherungen', betrag: 100, wieOft: 'monatlich', tag: 1 }
  ];
  d.sparraten = [{ id: 'spar', name: 'Sparkonto', betrag: 400, tag: 1 }, { id: 'not', name: 'Notgroschen', betrag: 100, tag: 1 }];
  d.buchungen = [{ id: 'b1', zeit: '2026-11-05T10:00:00', kategorieId: 'leb', betrag: 250 }];
  return d;
}

test('v57: Monatsausgaben je Kategorie mit Fixkosten', () => {
  const d = daten(); R.monatsBeginn(d);
  const { proKat } = AW.monatsAusgaben(d, '2026-11', '2026-12-10');
  assert.equal(proKat.get('wohnen').betrag, 700);
  assert.equal(proKat.get('leb').betrag, 250);
  assert.deepEqual(AW.jahresMonate(d, 2026, '2026-12-10'), ['2026-10', '2026-11', '2026-12']);
});

test('v57: Regel 30-30-30-10 – Zuordnung und Prüfung', () => {
  const d = daten(); R.monatsBeginn(d);
  const t = AW.regel(d);
  assert.deepEqual(t.map((x) => x.id), ['wohnen', 'schutz', 'sparen', 'not', 'alltag']);
  assert.deepEqual(t[3].konten, ['not']);
  const p = AW.regelPruefung(d, ['2026-11'], '2026-12-10');
  const a = Object.fromEntries(p.liste.map((x) => [x.topf.id, [Math.round(x.anteil), x.passt]]));
  assert.deepEqual(a, { wohnen: [35, false], schutz: [5, true], sparen: [20, false], not: [5, false], alltag: [13, null] });
  assert.equal(p.netto, 2000);
  assert.equal(Math.round(p.uebrigAnteil), 23);
});

test('v57: Vorlage 50-30-20 und leerer Topf', () => {
  const d = daten(); R.monatsBeginn(d);
  const t = AW.regelVorlage(d, '503020');
  const p = AW.regelPruefung(d, ['2026-11'], '2026-12-10', t);
  assert.deepEqual(p.liste.map((x) => [x.topf.id, Math.round(x.anteil), x.passt]), [['fix', 40, true], ['wuensche', 13, true], ['sparen', 25, true]]);
  const leer = AW.regelPruefung(d, ['2026-11'], '2026-12-10', [{ id: 'x', name: 'X', ziel: 10, art: 'min', kats: [], konten: [] }]);
  assert.equal(leer.liste[0].passt, null);
  assert.equal(leer.liste[0].leer, true);
});
