import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {evaluate, legacy, current, levelOf} from '../scripts/eval-extractor.js';
import {GOLD, REFERENCE_DATE} from './fixtures/extractor-gold.js';
import {extract, analyzeUncertainty, buildInterview} from '../src/cmo-ds/cmo-clinical-extractor.js';
import {adapter, withCase, toAnswers} from '../src/extractor-adapter.js';
import {VARIABLES, calculate} from '../src/clinical.js';
import {FIELD_NAMES} from '../src/assessment.js';

const run = (t, o = {}) => extract(t, adapter, {referenceDate: REFERENCE_DATE, ...o});

test('banco sintético: ≥30 casos, conjuntos dev/eval separados, ids únicos', () => {
  assert.ok(GOLD.length >= 30); assert.equal(new Set(GOLD.map(c => c.id)).size, GOLD.length);
  assert.ok(GOLD.filter(c => c.set === 'dev').length >= 10 && GOLD.filter(c => c.set === 'eval').length >= 15);
});
for (const set of ['dev', 'eval']) test(`evaluación (${set}): sin firmes indebidas, sin errores de valor/puntuación y mejor sensibilidad que el extractor anterior`, () => {
  const cs = GOLD.filter(c => c.set === set), a = evaluate(legacy, cs).t, b = evaluate(current, cs).t;
  assert.equal(b.unsafe, 0); assert.equal(b.wrongValue, 0); assert.equal(b.scoring, 0); assert.equal(b.priorityDiff, 0);
  assert.ok(b.tp >= a.tp && b.fp <= a.fp);
});
test('regresión: el motor original calculate() da lo mismo para las respuestas de referencia (instantánea)', () => {
  const snap = JSON.parse(fs.readFileSync(new URL('./fixtures/calc-snapshot.json', import.meta.url), 'utf8'));
  for (const c of GOLD) assert.deepEqual(levelOf(Object.entries(c.gold).filter(([, g]) => g !== 'review')), snap[c.id], c.id);
});
test('el adaptador declara las 26 variables del modelo y toAnswers solo produce campos del formulario', () => {
  assert.deepEqual(adapter.variables.map(v => v.id), VARIABLES.map(v => v.id));
  for (const c of GOLD) for (const [id, g] of Object.entries(c.gold)) if (g !== 'review') for (const k of Object.keys(toAnswers(id, g))) assert.ok(FIELD_NAMES.has(k), `${c.id}/${id}: ${k}`);
});
test('edad: años y meses; «desde hace 4 años» no es la edad', () => {
  assert.equal(run('Niño de 9 años con leucemia.').variables.age.value, '9');
  assert.equal(run('Lactante de 8 meses.').variables.age.value, '0.67');
  assert.equal(run('Paciente con linfoma desde hace 4 años.').variables.age.status, 'grey');
});
test('embarazo: solo firme si es actual; el previo no activa la prioridad automática', () => {
  assert.equal(run('Embarazada de 12 semanas.').variables.pregnancy.value, 'yes');
  assert.notEqual(run('Embarazada.').variables.pregnancy.status, 'green');
  assert.notEqual(run('Embarazo previo en 2015.').variables.pregnancy.status, 'green');
  assert.equal(run('No embarazada.').variables.pregnancy.value, 'no');
});
test('prioridad automática: el adaptador no la calcula ni la propone; la decide calculate()', () => {
  const r = levelOf([['age', '9']]); assert.equal(r.auto, 1);
  assert.equal(calculate(toAnswers('age', '45') ).automaticPriority, null);
});
test('antecedentes familiares no se atribuyen al paciente; la barrera idiomática del cuidador sí cuenta', () => {
  assert.notEqual(run('Madre con depresión.').variables.psychiatricHistory.status, 'green');
  assert.equal(run('La madre no habla español.').variables.communicationBarriers.value, 'yes');
});
test('la ausencia de información nunca es un valor seguro', () => {
  const r = run('Paciente en seguimiento.').variables;
  for (const id of Object.keys(r)) assert.equal(r[id].status, 'grey', id);
});
test('ventanas del modelo: ingresos 1 mes, ajuste de dosis 2 meses, toxicidad últimos 3 ciclos', () => {
  assert.equal(run('Ingreso hospitalario hace 10 días.').variables.acuteCare.value, 'yes');
  assert.notEqual(run('Ingreso hospitalario hace 2 años.').variables.acuteCare.status, 'green');
  assert.notEqual(run('Ingreso hospitalario.').variables.acuteCare.status, 'green');
  assert.equal(run('Ajuste de dosis hace 3 semanas.').variables.regimenModification.value, 'yes');
  assert.notEqual(run('Ajuste de dosis hace 6 meses.').variables.regimenModification.status, 'green');
  assert.equal(run('Toxicidad grado 3 en el ciclo anterior.').variables.toxicity.value, '3');
  assert.notEqual(run('Toxicidad grado 3.').variables.toxicity.status, 'green');
});
test('compuestas: HADS exige total; Pfeiffer exige alfabetización; adherencia exige ambos componentes', () => {
  assert.notEqual(run('HADS-A 12.').variables.psychologicalDistress.status, 'green');
  assert.notEqual(run('Pfeiffer 4 errores.').variables.pfeiffer.status, 'green');
  assert.notEqual(run('Dispensación 80%.').variables.adherence.status, 'green');
  assert.equal(run('Dispensación 80%. Morisky no adherente.').variables.adherence.status, 'green');
});
test('polimedicación: el modelo excluye el proceso oncológico (6 exactos sin aclarar ⇒ revisión)', () => {
  assert.equal(run('Toma 7 medicamentos.').variables.polypharmacy.value, '7');
  assert.equal(run('Toma 4 medicamentos.').variables.polypharmacy.value, '4');
  assert.notEqual(run('Toma 6 medicamentos.').variables.polypharmacy.status, 'green');
});
test('valoración profesional (interacciones, ISMP, soporte social, cambio de vía): nunca verde ni confirmable en bloque', () => {
  const r = run('Interacción farmacológica categoría D según Lexicomp. Medicamento de alto riesgo ISMP. Situación socioeconómica que impide el tratamiento. Cambio a biosimilar.');
  for (const v of Object.values(r.variables)) if (v.resolution === 'manual') { assert.notEqual(v.status, 'green', v.id); assert.equal(v.batchConfirmable, false, v.id); }
});
test('determinismo', () => { const t = 'Varón de 58 años. ECOG 1. Toma 7 medicamentos.'; assert.deepEqual(run(t).variables, run(t).variables); });
test('entrevista local y análisis de incertidumbre con el motor original', () => {
  const res = run('Varón de 58 años. ECOG 1.'); assert.ok(buildInterview(res, adapter).items.length > 0);
  const confirmed = Object.fromEntries(Object.values(res.variables).filter(v => v.status === 'green').map(v => [v.id, v.value]));
  const u = analyzeUncertainty(withCase(calculate), confirmed);
  assert.equal(typeof u.reliable, 'boolean'); if (!u.reliable) assert.ok(u.reason);
});
test('privacidad: sin red, almacenamiento persistente, consola ni reloj en el adaptador', () => {
  const src = fs.readFileSync(new URL('../src/extractor-adapter.js', import.meta.url), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|console\.|new Date\(|Date\.now/.test(src));
});
test('el motor, el extractor anterior y el estado siguen fijados por hash (sin modificaciones)', () => {
  const expected = JSON.parse(fs.readFileSync(new URL('./fixtures/clinical.sha256.json', import.meta.url), 'utf8'));
  for (const [file, hash] of Object.entries(expected)) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(new URL(`../src/${file}`, import.meta.url))).digest('hex'), hash, file);
});
