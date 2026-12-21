// Evaluación reproducible: extractor anterior (src/extractor.js, extractClinicalText) frente al adaptador del CMO Clinical Extractor. npm run eval:extractor
import {VARIABLES, calculate} from '../src/clinical.js';
import {extractClinicalText} from '../src/extractor.js';
import {extract} from '../src/cmo-ds/cmo-clinical-extractor.js';
import {adapter, toAnswers} from '../src/extractor-adapter.js';
import {GOLD, REFERENCE_DATE} from '../tests/fixtures/extractor-gold.js';

export const VARS = VARIABLES.map(v => v.id);
const canon = v => typeof v === 'object' && v !== null ? JSON.stringify(Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).sort(([a], [b]) => a < b ? -1 : 1))) : String(v);
const points = (id, value) => VARIABLES.find(v => v.id === id).score(toAnswers(id, value));
const yn = x => x === true ? 'yes' : x === false ? 'no' : undefined;
// Traduce el valor propuesto por el extractor anterior a la codificación de este banco.
const legacyValue = (id, v) => {
  switch (id) {
    case 'age': case 'ecog': case 'comorbidities': case 'polypharmacy': case 'toxicity': return Number.isFinite(Number(v)) && v !== null ? String(v) : undefined;
    case 'treatmentSituation': return v?.situation;
    case 'interactions': return v;
    case 'complexRegimen': return v;
    case 'psychologicalDistress': case 'pfeiffer': case 'adherence': case 'specialTreatment': case 'weightLoss': return v && typeof v === 'object' ? v : undefined;
    case 'pain': return v && typeof v === 'object' ? yn(v.poorControl) : undefined;
    default: return yn(v);
  }
};
export const legacy = text => {
  const res = extractClinicalText(text, new Date(`${REFERENCE_DATE}T12:00:00Z`)).results, out = {};
  for (const [id, r] of Object.entries(res)) {
    if (r.confidenceStatus === 'not_found') out[id] = {kind: 'none'};
    else if (r.confidenceStatus === 'suggested') out[id] = {kind: 'review'};
    else { const v = legacyValue(id, r.proposedValue); out[id] = v === undefined ? {kind: 'review'} : {kind: 'firm', value: v}; }
  }
  return out;
};
export const current = text => { const res = extract(text, adapter, {referenceDate: REFERENCE_DATE}); return Object.fromEntries(Object.values(res.variables).map(v => [v.id, v.status === 'green' && v.value !== null ? {kind: 'firm', value: v.value} : v.status === 'grey' && !v.excluded.length ? {kind: 'none'} : {kind: 'review'}])); };
const goldOf = g => g === undefined ? {kind: 'none'} : g === 'review' ? {kind: 'review'} : {kind: 'firm', value: g};
/** Puntuación con el motor ORIGINAL calculate(). recs = [[id, valor]]. */
export const levelOf = recs => { const a = {}; for (const [id, v] of recs) Object.assign(a, toAnswers(id, v)); const r = calculate(a); return {score: r.score, level: r.finalPriority, auto: r.automaticPriority}; };

export function evaluate(fn, cases = GOLD) {
  const t = {tp: 0, fn: 0, fp: 0, correct: 0, goldFirm: 0, conservative: 0, unsafe: 0, wrongValue: 0, scoring: 0, priorityDiff: 0};
  const t0 = performance.now(); const detail = [];
  for (const c of cases) {
    const ext = fn(c.text), errs = [], recG = [], recE = [];
    for (const id of VARS) {
      const g = goldOf(c.gold[id]), e = ext[id] || {kind: 'none'};
      if (g.kind !== 'none' && e.kind !== 'none') t.tp++; else if (g.kind !== 'none') { t.fn++; errs.push(`${id}: no detectado`); } else if (e.kind !== 'none') { t.fp++; errs.push(`${id}: detección sin información en la referencia`); }
      if (g.kind === 'firm') { t.goldFirm++; if (e.kind === 'firm' && canon(e.value) === canon(g.value)) t.correct++; else if (e.kind === 'firm') { t.wrongValue++; errs.push(`${id}: ${canon(e.value)} ≠ ${canon(g.value)}`); } else if (e.kind === 'review') t.conservative++; }
      else if (e.kind === 'firm') { t.unsafe++; errs.push(`${id}: propuesta firme donde la referencia exige revisión o no hay dato`); }
      if (g.kind === 'firm') recG.push([id, g.value]);
      if (e.kind === 'firm') { recE.push([id, e.value]); if (g.kind !== 'firm' || points(id, e.value) !== points(id, g.value)) t.scoring++; }
    }
    const a = levelOf(recG), b = levelOf(recE);
    if (b.level < a.level) t.priorityDiff++; // número menor = más urgente (sobreestimación)
    detail.push({id: c.id, errs});
  }
  return {t, ms: (performance.now() - t0) / cases.length, detail};
}
const f1 = t => { const d = 2 * t.tp + t.fp + t.fn; return d ? (200 * t.tp / d).toFixed(1) : '—'; };
const pct = (a, b) => b ? (100 * a / b).toFixed(1) : '—';
if (import.meta.url === `file://${process.argv[1]}`) {
  const nd = GOLD.filter(c => c.set === 'dev').length, ne = GOLD.filter(c => c.set === 'eval').length;
  const sets = [[`Dev (${nd})`, GOLD.filter(c => c.set === 'dev')], [`Eval (${ne})`, GOLD.filter(c => c.set === 'eval')], [`Total (${GOLD.length})`, GOLD]];
  console.log('| Conjunto | Versión | Sensibilidad | VPP | F1 | FN | FP | Firmes correctas/esperadas | Firmes indebidas | Valor erróneo | Errores puntuación | Prioridad sobreestimada | ms/caso |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [n, cs] of sets) for (const [l, fn] of [['extractor anterior (extractClinicalText)', legacy], ['CMO Clinical Extractor', current]]) { const r = evaluate(fn, cs), t = r.t;
    console.log(`| ${n} | ${l} | ${pct(t.tp, t.tp + t.fn)} % (${t.tp}/${t.tp + t.fn}) | ${pct(t.tp, t.tp + t.fp)} % | ${f1(t)} | ${t.fn} | ${t.fp} | ${t.correct}/${t.goldFirm} | ${t.unsafe} | ${t.wrongValue} | ${t.scoring} | ${t.priorityDiff} | ${r.ms.toFixed(2)} |`); }
  if (process.argv[2] === '-v') for (const [n, cs] of sets.slice(0, 2)) { const r = evaluate(current, cs); r.detail.filter(d => d.errs.length).forEach(d => console.log(n, d.id, d.errs.join('; '))); }
}
