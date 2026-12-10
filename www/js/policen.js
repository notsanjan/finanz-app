// v53: Policen – alles Wichtige zu jeder Versicherung auf einen Blick (Wunsch Jan 10.12.2026:
// „schöne visualisierte Digitalisierung der Policen“). Gespeichert in daten.policen, verknüpft mit Fixkosten.
// Eine Police: { id, name, gesellschaft, nummer, emoji, art, fixkostenIds: [], fuer: ['ich','partner',…], fuerText,
//   zahltText, beginn, ablauf, verlaengerung, kuendigung: { frist, fruehestens, text }, bausteine: [{ name, beitrag,
//   wieOft, leistungen: [{ text, ja }] }], staerken, schwaechen, rechte, pflichten, besonderheiten, todos: [],
//   verlauf: [{ datum, text }], dokumente: [{ datum, text }], stand }
import * as R from './rechnen.js';

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export function datumLang(d) {
  if (!d) return '';
  const [j, m, t] = d.split('-').map(Number);
  return t ? `${t}. ${MONATE[m - 1]} ${j}` : `${MONATE[m - 1]} ${j}`;
}
const tageBis = (von, bis) => Math.round((new Date(bis + 'T12:00:00') - new Date(von + 'T12:00:00')) / 864e5);

// „3 Monate“, „1 Monat“, „6 Wochen“ → { monate } oder { tage }
export function fristTeile(frist) {
  const m = /(\d+)\s*(monat|woche|tag)/i.exec(String(frist || ''));
  if (!m) return null;
  const n = Number(m[1]);
  return /monat/i.test(m[2]) ? { monate: n } : /woche/i.test(m[2]) ? { tage: n * 7 } : { tage: n };
}
// Spätester Tag, an dem die Kündigung beim Versicherer sein muss
export function kuendigenBis(p) {
  const k = p && p.kuendigung;
  if (!k || !k.fruehestens) return null;
  const f = fristTeile(k.frist);
  if (!f) return null;
  const d = new Date(k.fruehestens + 'T12:00:00');
  if (f.monate) d.setMonth(d.getMonth() - f.monate); else d.setDate(d.getDate() - f.tage);
  d.setDate(d.getDate() - 1);
  return R.datumText(d);
}

// Beitrag aus den verknüpften Fixkosten (aktueller Betrag), sonst aus den Bausteinen
export function beitrag(daten, p, s) {
  const fk = (p.fixkostenIds || []).map((id) => (daten.fixkosten || []).find((f) => f.id === id)).filter(Boolean);
  if (fk.length) {
    const jahr = fk.reduce((a, f) => a + R.monatsAnteil(f, s) * 12, 0);
    return { jahr: Math.round(jahr * 100) / 100, monat: Math.round(jahr / 12 * 100) / 100, fixkosten: fk };
  }
  const jahr = (p.bausteine || []).reduce((a, b) => a + (Number(b.beitrag) || 0) * (b.wieOft === 'monatlich' ? 12 : 1), 0);
  return { jahr, monat: Math.round(jahr / 12 * 100) / 100, fixkosten: [] };
}

// Nächste Abbuchung der verknüpften Fixkosten
export function naechsteAbbuchung(daten, p, heute) {
  const fk = (p.fixkostenIds || []).map((id) => (daten.fixkosten || []).find((f) => f.id === id)).filter(Boolean);
  if (!fk.length) return null;
  const l = R.naechsteAbbuchungen({ fixkosten: fk }, heute);
  if (!l.length) return null;
  const datum = l[0].datum;
  const betrag = l.filter((x) => x.datum === datum).reduce((a, x) => a + (Number(x.betrag) || 0), 0);
  return { datum, betrag: Math.round(betrag * 100) / 100 };
}

export const FUER = { ich: 'Du', partner: 'Partnerin', familie: 'Familie im Haushalt', kinder: 'Kinder' };

// Übersicht oben auf der Seite „Versicherungen“
export function policenListeHtml(daten, heute, h) {
  const l = daten.policen || [];
  if (!l.length) return '';
  const s = heute.slice(0, 7);
  const karten = l.map((p) => {
    const b = beitrag(daten, p, s);
    const kb = kuendigenBis(p);
    const todo = (p.todos || []).length;
    const unter = [p.gesellschaft, p.ablauf ? 'bis ' + h.kurz(p.ablauf) : 'unbefristet'].filter(Boolean).join(' · ');
    return `<button class="police-karte" data-a="police" data-id="${h.esc(p.id)}">
      <span class="pk-emoji" aria-hidden="true">${h.esc(p.emoji || '🛡️')}</span>
      <span class="pk-text"><b>${h.esc(p.name)}</b><small>${h.esc(unter)}</small>
        ${kb ? `<small>Frühestens kündbar ${h.esc(h.kurz(p.kuendigung.fruehestens))} · Brief bis ${h.esc(h.kurz(kb))}</small>` : ''}
        ${todo ? `<small class="pk-todo">${todo === 1 ? '1 Punkt zu erledigen' : todo + ' Punkte zu erledigen'}</small>` : ''}</span>
      <span class="pk-zahl"><span class="minus-zahl">${h.euro(b.jahr)}</span><small>im Jahr</small></span>
    </button>`;
  }).join('');
  return `<section class="karte"><div class="label">Deine Policen</div><div class="police-liste">${karten}</div>
    <p class="hinweistext">Antippen zeigt alles zur Police: für wen, Leistungen, Rechte und Pflichten, Stärken und Schwächen, Kündigung.</p></section>`;
}

const liste = (titel, l, klasse, h, zeichen) => (l && l.length ? `<section class="karte police-teil ${klasse}"><div class="label">${titel}</div><ul class="leist">${l.map((x) => `<li class="${klasse === 'schwach' ? 'nein' : 'ja'}"><i>${zeichen}</i>${h.esc(x)}</li>`).join('')}</ul></section>` : '');

// Ganze Seite einer Police
export function policeHtml(daten, p, heute, h) {
  const s = heute.slice(0, 7);
  const b = beitrag(daten, p, s);
  const n = naechsteAbbuchung(daten, p, heute);
  const kb = kuendigenBis(p);
  const kTage = kb ? tageBis(heute, kb) : null;
  const fuer = (p.fuer || []).map((x) => `<span class="chip an">${h.esc(FUER[x] || x)}</span>`).join('');
  const rhythmus = b.fixkosten.length ? [...new Set(b.fixkosten.map((f) => R.rhythmusBeschreibung(f)))].join(' · ') : '';
  const kopf = `<section class="karte ring police-kopf">
      <div class="pk-gross"><span aria-hidden="true">${h.esc(p.emoji || '🛡️')}</span><div><b>${h.esc(p.name)}</b><small>${h.esc([p.gesellschaft, p.nummer ? 'Nr. ' + p.nummer : ''].filter(Boolean).join(' · '))}</small></div></div>
      <div class="police-fakten">
        <div><span>Kostet</span><b class="minus-zahl">${h.euro(b.jahr)} im Jahr</b><small>≈ ${h.euro(b.monat)} im Monat</small></div>
        <div><span>Nächste Abbuchung</span><b>${n ? h.esc(h.kurz(n.datum)) : '–'}</b><small>${n ? h.euro(n.betrag) : ''}${rhythmus ? ' · ' + h.esc(rhythmus) : ''}</small></div>
        <div><span>Läuft</span><b>${p.beginn ? 'seit ' + h.esc(h.kurz(p.beginn)) : '–'}</b><small>${p.ablauf ? 'bis ' + h.esc(datumLang(p.ablauf)) : 'ohne festes Ende'}${p.verlaengerung ? ' · ' + h.esc(p.verlaengerung) : ''}</small></div>
        <div><span>Wer zahlt</span><b>${h.esc(p.zahltText || 'Du')}</b><small>${h.esc(p.konto || '')}</small></div>
      </div>
    </section>`;
  const wer = `<section class="karte police-teil"><div class="label">Für wen gilt sie?</div>${fuer ? `<div class="chips">${fuer}</div>` : ''}${p.fuerText ? `<p class="hinweistext">${h.esc(p.fuerText)}</p>` : ''}</section>`;
  const kuend = p.kuendigung ? `<section class="karte police-teil ${kTage != null && kTage <= 42 && kTage >= 0 ? 'bald' : ''}"><div class="label">Kündigen</div>
      <div class="police-fakten zwei-sp">
        <div><span>Frist</span><b>${h.esc(p.kuendigung.frist || '–')}</b></div>
        <div><span>Frühestens zum</span><b>${p.kuendigung.fruehestens ? h.esc(datumLang(p.kuendigung.fruehestens)) : '–'}</b>${kb ? `<small>Kündigung muss bis ${h.esc(datumLang(kb))} dort sein${kTage >= 0 ? ` (in ${kTage} Tagen)` : ''}</small>` : ''}</div>
      </div>${p.kuendigung.text ? `<p class="hinweistext">${h.esc(p.kuendigung.text)}</p>` : ''}</section>` : '';
  const bausteine = (p.bausteine || []).length ? `<section class="karte police-teil"><div class="label">Was ist drin?</div>${p.bausteine.map((x) => `<details class="baustein"><summary><span>${h.esc(x.name)}</span>${x.beitrag ? `<span class="minus-zahl">${h.euro(x.beitrag)}${x.wieOft === 'monatlich' ? ' / Monat' : ' / Jahr'}</span>` : ''}</summary>${(x.leistungen || []).length ? `<ul class="leist">${x.leistungen.map((l) => `<li class="${l.ja === false ? 'nein' : 'ja'}"><i>${l.ja === false ? '–' : '✓'}</i>${h.esc(l.text)}</li>`).join('')}</ul>` : ''}</details>`).join('')}</section>` : '';
  const todos = (p.todos || []).length ? `<section class="karte police-teil todo"><div class="label">Zu erledigen</div><ul class="leist">${p.todos.map((x) => `<li class="ja"><i>!</i>${h.esc(x)}</li>`).join('')}</ul></section>` : '';
  const verlauf = (p.verlauf || []).length ? `<section class="karte police-teil"><div class="label">Was sich geändert hat</div><ol class="police-verlauf">${[...p.verlauf].sort((a, c) => (a.datum < c.datum ? 1 : -1)).map((v) => `<li><b>${h.esc(h.kurz(v.datum))}</b><span>${h.esc(v.text)}</span></li>`).join('')}</ol></section>` : '';
  const doks = (p.dokumente || []).length ? `<section class="karte police-teil"><div class="label">Unterlagen</div><ul class="police-doks">${p.dokumente.map((d) => `<li><b>${h.esc(h.kurz(d.datum))}</b> ${h.esc(d.text)}</li>`).join('')}</ul></section>` : '';
  return kopf + todos + wer + kuend + bausteine
    + liste('Stärken', p.staerken, 'stark', h, '+') + liste('Schwächen', p.schwaechen, 'schwach', h, '–')
    + liste('Deine Rechte', p.rechte, 'recht', h, '§') + liste('Deine Pflichten', p.pflichten, 'pflicht', h, '!')
    + liste('Besonderheiten', p.besonderheiten, 'besonders', h, '★') + verlauf + doks
    + `<p class="hinweistext">Angaben aus deinen Unterlagen${p.stand ? ', Stand ' + h.esc(h.kurz(p.stand)) : ''}. Maßgeblich sind Police und Bedingungen. Keine Rechts- oder Finanzberatung.</p>`;
}

// v55: „Als Nächstes“ im Reiter Versicherung – offene Punkte aus den Policen, mit Datum, wenn eins im Text steht,
// dazu der späteste Tag für eine Kündigung, wenn er in den nächsten 120 Tagen liegt
export function datumAusText(t) {
  const m = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(t || ''));
  if (!m) return null;
  return `${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
}
export function naechsteSchritte(daten, heute) {
  const l = [];
  for (const p of daten.policen || []) {
    for (const t of p.todos || []) {
      const bis = datumAusText(t);
      if (bis && tageBis(heute, bis) < -14) continue;
      l.push({ policeId: p.id, wo: p.name, text: t, bis });
    }
    const kb = kuendigenBis(p);
    if (kb && tageBis(heute, kb) >= 0 && tageBis(heute, kb) <= 120) l.push({ policeId: p.id, wo: p.name, text: `Kündigen zum ${datumLang(p.kuendigung.fruehestens)} möglich`, bis: kb });
  }
  return l.sort((a, b) => (a.bis && b.bis ? (a.bis < b.bis ? -1 : a.bis > b.bis ? 1 : 0) : a.bis ? -1 : b.bis ? 1 : 0));
}
