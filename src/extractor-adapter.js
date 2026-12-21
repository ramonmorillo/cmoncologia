// Adaptador SIAF-CMO Oncohematología para el CMO Clinical Extractor (núcleo común, DS 0.4.0).
// Propone valores para las 26 variables de clinical.js. No asigna puntos, cortes de prioridad ni criterios de prioridad
// automática (pediátrico, embarazo, soporte social): el único motor es calculate() (clinical.js, sin cambios).
// Codificación: booleanas 'yes'/'no'; numéricas como texto ('12'); treatmentSituation 'neither'|'firstOrChange'|'thirdOrLater';
// complexRegimen 'none'|'one'|'multiple'; variables compuestas (HADS/EVA, Pfeiffer, adherencia, tratamiento especial,
// peso) como objeto. toAnswers() las traduce a los campos de formulario de assessment.js.
// La ausencia de información NUNCA se propone como «No». Solo se aplican los cortes que define el propio modelo.
// Alcance de idioma: español (léxico del núcleo).
import {VARIABLES} from './clinical.js';
import {evidenceOf, contextOf as coreContextOf, evalWindow} from './cmo-ds/cmo-extractor-core.js';

export const ADAPTER_VERSION = '1.0.0';
const NUM_WORDS = {un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, cero: 0, ningun: 0, ninguno: 0, ninguna: 0};
const NUM = '(\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|cero|ningun|ninguno|ninguna)';
const toNumber = s => { if (s == null) return null; const k = String(s).trim(); if (k in NUM_WORDS) return NUM_WORDS[k]; const n = Number(k.replace(',', '.')); return Number.isFinite(n) ? n : null; };
const sentenceText = (doc, i) => { const s = doc.sentenceAt(i); return doc.t.slice(s.start, s.end); };
const fn = f => (m, doc, opts) => f(m, doc, opts, sentenceText(doc, m.index));
const rev = (reason, value = null) => ({review: true, value, reason});
const ok = (value, reason) => ({value, reason});
const PEND = '[PENDIENTE: criterio profesional]';

function relMonths(s) {
  let m = s.match(new RegExp('(?:hace|desde hace)\\s+' + NUM + '\\s*(dias?|semanas?|meses|mes|anos?)'));
  if (m) { const n = toNumber(m[1]); return /dia/.test(m[2]) ? n / 30 : /semana/.test(m[2]) ? n / 4.3 : /mes/.test(m[2]) ? n : n * 12; }
  m = s.match(new RegExp('ultim[oa]s?\\s+' + NUM + '\\s*(meses|mes|semanas?|anos?)'));
  if (m) { const n = toNumber(m[1]); return /semana/.test(m[2]) ? n / 4.3 : /mes/.test(m[2]) ? n : n * 12; }
  if (/ultimo mes|este mes|esta semana|ayer|hoy|actualmente|recientemente|ciclo actual|ultimo ciclo/.test(s)) return 0;
  if (/ultimo ano|este ano/.test(s)) return 12;
  return null;
}
function periodOf(doc, m, opts, s, months) {
  const c = coreContextOf(doc, m.index, m.index + m[0].length, {referenceDate: opts.referenceDate});
  if (c.date) { const w = evalWindow(c.date, months, opts.referenceDate); if (w === 'in' || w === 'out') return w; }
  const r = relMonths(s); if (r !== null) return r <= months ? 'in' : 'out';
  return /\b(?:previamente|en el pasado|anos previos|anos anteriores|en (?:19|20)\d\d)\b/.test(s) ? 'out' : 'unknown';
}

const AGE_UNIT = '(anos|ano|meses|mes|semanas|semana|dias)';
const AGE_RE = new RegExp('(?:\\b(?:nino|nina|lactante|paciente|adolescente|preescolar|escolar|menor|varon|mujer|hombre|recien nacido|neonato|bebe|chico|chica|senor|senora|adulto|adulta)(?:\\s+(?:varon|mujer|hombre))?\\s*,?\\s*(?:de|con)\\s+' + NUM + '\\s*' + AGE_UNIT + '(?!\\s*(?:de evolucion|de seguimiento|de tratamiento|desde|tras|despues|con (?:el )?diagnostico))|\\bedad\\s*(?:de|:|=)?\\s*' + NUM + '\\s*' + AGE_UNIT + '|\\b' + NUM + '\\s*' + AGE_UNIT + '\\s+de\\s+edad\\b|\\b(?:varon|mujer|nino|nina|paciente)\\s*,\\s*' + NUM + '\\s*' + AGE_UNIT + '\\b(?!\\s*(?:de evolucion|desde)))');
function ageValue(m) { const g = m.slice(1).filter(x => x !== undefined); const n = toNumber(g[0]), u = g[1]; if (n === null) return null; const y = /mes/.test(u) ? n / 12 : /semana/.test(u) ? n / 52 : /dia/.test(u) ? n / 365 : n; return Math.round(y * 100) / 100; }

const CHRONIC = /\b(?:diabetes(?: mellitus)?(?: tipo (?:1|2|i|ii))?|hipertension(?: arterial)?|hta|dislipemia|epoc|asma|cardiopatia(?: isquemica)?|insuficiencia cardiaca|enfermedad renal(?: cronica)?|insuficiencia renal|erc|cirrosis|hepatopatia cronica|epilepsia|hipotiroidismo|artritis reumatoide|enfermedad de crohn|colitis ulcerosa|fibrilacion auricular|obesidad|ictus|apnea del sueno|osteoporosis)\b/;
const NORM_C = s => s.replace(/\s+/g, ' ').replace(/^diabetes.*$/, 'diabetes').replace(/^(?:hipertension.*|hta)$/, 'hipertension').replace(/^(?:insuficiencia renal|erc|enfermedad renal.*)$/, 'enfermedad renal').replace(/^(?:cardiopatia.*|insuficiencia cardiaca|ictus)$/, 'cardiovascular');

const RULES = {
  age: [{id: 'age.1', re: AGE_RE, ignoreNegation: true, description: 'Edad explícita (≤18 años activa la prioridad automática del modelo)', value: m => { const y = ageValue(m); if (y === null || y > 120) return rev('Edad fuera de rango plausible'); return ok(String(y), `Edad ${y} años`); }}],
  pregnancy: [
    {id: 'pregnancy.1', ignoreNegation: true, description: 'Prueba de embarazo negativa', re: /\b(?:test|prueba) de embarazo negativ[oa]\b/, value: 'no'},
    {id: 'pregnancy.2', description: 'Embarazo actual (activa prioridad 1 automática)', whenNegated: 'no', re: /\b(?:embarazada|gestante|embarazo)\b/, exclude: /\b(?:deseo|desea|planific\w+|busqueda de|posibilidad de|riesgo de|embarazos? previos?|antecedentes? obstetric\w+|tras el embarazo|tras (?:el )?parto|post-?parto|parto)\b/,
      value: fn((m, doc, o, s) => /\b(?:semanas?|trimestre|fur|fpp|fecha prevista de parto|ecografia|actual(?:mente)?)\b/.test(s) ? ok('yes', 'Embarazo actual documentado (activa prioridad 1 automática)') : rev('Embarazo mencionado sin datos de actualidad: activa prioridad 1; confirmar que es actual', 'yes'))}],
  unhealthyHabits: [
    {id: 'unhealthyHabits.1', description: 'Consumo de riesgo, abuso o dependencia', whenNegated: 'review', re: /\b(?:alcoholismo|abuso de (?:alcohol|sustancias|drogas)|drogadiccion|toxicomania|dependencia (?:del|al) alcohol|dependencia de (?:drogas|sustancias|opioides|cocaina)|consumo (?:problematico|de riesgo|perjudicial|excesivo|abusivo) de (?:alcohol|sustancias|drogas|toxicos)|consumo (?:habitual|diario) de (?:cocaina|heroina|cannabis|drogas)|usuari[oa] de drogas)\b/, value: 'yes'},
    {id: 'unhealthyHabits.2', ignoreNegation: true, description: 'Consumo sin criterio de riesgo o UBE: el corte depende del sexo', re: /\b(?:consumo (?:ocasional|social|moderado|esporadico|puntual|leve) de (?:alcohol|cannabis|marihuana|drogas|sustancias)|consumo de (?:alcohol|cannabis|marihuana|drogas)|bebedor(?: social| ocasional| moderado)?|exconsumidor|exalcoholico|ube)\b/, exclude: /\b(?:niega|sin|no consume)\b/, reviewOnly: true},
    {id: 'unhealthyHabits.3', ignoreNegation: true, description: 'Niega consumo de alcohol y drogas', re: /\b(?:niega (?:habitos toxicos|consumo de (?:alcohol|drogas|toxicos) y (?:de )?(?:alcohol|drogas|toxicos))|sin habitos toxicos|habitos toxicos (?:negativos|no)|no consume (?:alcohol|drogas) ni (?:alcohol|drogas)|niega (?:consumo de )?(?:alcohol|drogas) y (?:de )?(?:alcohol|drogas))\b/, value: 'no'},
    {id: 'unhealthyHabits.4', ignoreNegation: true, description: 'Niega solo una de las sustancias: la otra no consta', re: /\b(?:niega (?:consumo de )?(?:alcohol|drogas)|no consume (?:alcohol|drogas)|sin consumo de (?:alcohol|drogas))\b(?![^.;]{0,12}\b(?:y|ni)\b)/, exclude: /alcohol[^.;]*(?:y|ni)[^.;]*drogas|drogas[^.;]*(?:y|ni)[^.;]*alcohol|habitos toxicos/, reviewOnly: true}],
  communicationBarriers: [
    {id: 'communicationBarriers.1', ignoreFamily: true, description: 'Barrera cultural o de comunicación', whenNegated: 'no', exclude: /\bno (?:habla|domina|entiende)\b/, re: /\b(?:barreras? (?:culturales?|idiom\w+|linguistic\w+|de comunicacion)|dificultad(?:es)? (?:idiomaticas?|de comunicacion|auditivas?|para (?:oir|comunicarse))|necesita interprete|precisa interprete|hipoacusia|sordera|analfabet\w+)\b/, value: 'yes'},
    {id: 'communicationBarriers.2', ignoreFamily: true, ignoreNegation: true, description: 'No habla el idioma', re: /\bno (?:habla|domina|entiende) (?:bien )?(?:el )?(?:espanol|castellano|idioma)\b/, value: 'yes'}],
  psychiatricHistory: [
    {id: 'psychiatricHistory.1', description: 'Antecedente psiquiátrico (incluida depresión)', whenNegated: 'no', re: /\b(?:antecedentes? psiquiatric[oa]s?|depresion|sindrome depresivo|trastorno depresivo|trastorno (?:de )?ansiedad|trastorno bipolar|esquizofrenia|trastorno psiquiatrico|tept|toc)\b/, value: 'yes'},
    {id: 'psychiatricHistory.2', description: 'Ansiedad aislada: el modelo cita «incluida depresión»; ansiedad como malestar se valora aparte', whenNegated: 'review', re: /\b(?:ansiedad|ansioso)\b/, exclude: /trastorno (?:de )?ansiedad|hads/, reviewOnly: true}],
  psychologicalDistress: [],
  pfeiffer: [],
  ecog: [
    {id: 'ecog.1', ignoreNegation: true, description: 'ECOG numérico', re: /\b(?:ps\s*)?ecog(?: ps)?\s*(?:de|:|=)?\s*([0-4])\b|\bperformance status\s*(?:de|:|=)?\s*([0-4])\b/, value: m => ok(String(m[1] ?? m[2]), `ECOG ${m[1] ?? m[2]}`)}],
  socialSupport: [
    {id: 'socialSupport.1', ignoreFamily: true, description: 'Soporte social/condiciones socioeconómicas que impiden el tratamiento', whenNegated: 'no', re: /\b(?:(?:situacion socioeconomica|falta de apoyo social|situacion social|aislamiento social)[^.;]{0,70}(?:impide|dificulta|imposibilita)[^.;]{0,50}(?:tratamiento|adherencia)|sin (?:apoyo|soporte) (?:social|familiar)|vulnerabilidad social)\b/, value: rev('Impacto social declarado: activa prioridad 1 automática; requiere confirmación profesional', 'yes')},
    {id: 'socialSupport.2', ignoreFamily: true, ignoreNegation: true, description: 'Vive solo/a: no demuestra ausencia de soporte', re: /\bvive sol[oa]\b/, reviewOnly: true}],
  comorbidities: [
    {id: 'comorbidities.1', ignoreNegation: true, description: 'Recuento explícito de enfermedades crónicas (≥2 en el modelo)', re: new RegExp('\\b(?:comorbilidades|enfermedades cronicas)\\s*(?:de|:|=)?\\s*' + NUM + '\\b|\\b' + NUM + '\\s+(?:comorbilidades|enfermedades cronicas)\\b'), value: m => { const n = toNumber(m[1] ?? m[2]); return n === null ? undefined : ok(String(n), `${n} enfermedades crónicas (corte del modelo: ≥2)`); }},
    {id: 'comorbidities.2', ignoreNegation: true, description: 'Sin comorbilidades', re: /\b(?:sin (?:otras )?(?:comorbilidades|enfermedades cronicas)|no presenta (?:otras )?(?:comorbilidades|enfermedades cronicas)|niega comorbilidades)\b/, value: ok('0', 'Sin comorbilidades declaradas')}],
  doseAdjustment: [
    {id: 'doseAdjustment.1', ignoreNegation: true, description: 'Ajuste de dosis explícito por función orgánica', re: /\b(?:ajuste de dosis|dosis ajustada|reduccion de dosis)[^.;]{0,40}(?:insuficiencia|alteracion|funcion) (?:renal|hepatica)|(?:insuficiencia|alteracion|funcion) (?:renal|hepatica)[^.;]{0,40}(?:ajuste de dosis|dosis ajustada|requiere ajuste)|fevi (?:reducida|baja|disminuida)[^.;]{0,30}ajuste\b/, value: 'yes'},
    {id: 'doseAdjustment.2', description: 'Alteración renal/hepática o FEVI baja sin mención de ajuste', whenNegated: 'review', re: /\b(?:insuficiencia (?:renal|hepatica)|alteracion (?:renal|hepatica)|hepatopatia|fevi (?:reducida|baja|disminuida)|aclaramiento de creatinina (?:reducido|disminuido)|hipertransaminasemia)\b/, exclude: /ajuste de dosis|dosis ajustada|reduccion de dosis|requiere ajuste/, value: rev('Alteración orgánica sin referencia a ajuste: valoración profesional del impacto en la dosis', 'yes')},
    {id: 'doseAdjustment.3', ignoreNegation: true, description: 'Función normal: el modelo incluye «otros parámetros» valorados por el profesional', re: /\b(?:funcion (?:renal|hepatica) (?:normal|conservada)|funcion renal y hepatica (?:normales?|conservadas?)|fevi (?:normal|conservada))\b/, reviewOnly: true}],
  pain: [
    {id: 'pain.1', description: 'Mal control del dolor (declarado)', whenNegated: 'no', re: /\b(?:mal control del dolor|dolor (?:mal controlado|no controlado|refractario)|control (?:insuficiente|inadecuado) del dolor|dolor mal controlado)\b/, value: 'yes'},
    {id: 'pain.2', ignoreNegation: true, description: 'Dolor controlado (declarado)', re: /\b(?:dolor (?:bien )?controlado|buen control del dolor|control adecuado del dolor|sin dolor)\b/, value: 'no'},
    {id: 'pain.3', ignoreNegation: true, description: 'EVA de dolor: el modelo no especifica corte', re: /\b(?:eva|dolor eva)\b(?! de distr)\s*(?:de dolor)?\s*(?:de|:|=)?\s*(\d{1,2})\b/, exclude: /distress|mal control|controlado|sin dolor/, value: m => rev(`EVA ${m[1]}: el modelo no define corte de «mal control»; juicio profesional ${PEND}`)}],
  acuteCare: [
    {id: 'acuteCare.1', ignoreNegation: true, ignoreTemporal: true, description: 'Ingreso o urgencias (ventana del modelo: último mes)', re: /\b(?:ingresos? hospitalari[oa]s?|ingresos? (?=hace|reciente|actual|el (?:ultimo )?mes)|hospitalizacion(?:es)?|hospitalizad[oa]|ingresad[oa]|ingreso por|ingreso en|visita a urgencias|acudio a urgencias|acude a urgencias|urgencias|atendid[oa] en urgencias|paso por urgencias)\b/, exclude: /\b(?:hospital de dia|unidad de urgencias del servicio de farmacia)\b/,
      value: fn((m, doc, o, s) => { if (/\b(?:sin|no (?:ha )?(?:tenido|presentado|requerido|precisado|acudido)|niega|ningun)\b[^.;]{0,30}$/.test(s.slice(0, m.index - doc.sentenceAt(m.index).start))) return undefined; const p = periodOf(doc, m, o, s, 1);
        return p === 'in' ? ok('yes', 'Ingreso/urgencias en el último mes') : p === 'out' ? rev('Ingreso/urgencias fuera del último mes: no demuestra ausencia reciente; confirmar', 'no') : rev('Ingreso/urgencias sin fecha: el modelo evalúa el último mes', 'yes'); })},
    {id: 'acuteCare.2', ignoreNegation: true, ignoreTemporal: true, description: 'Sin ingresos ni urgencias', re: /\b(?:sin (?:ingresos?|hospitalizaciones?|visitas a urgencias|urgencias)(?: hospitalari[oa]s?)?|no (?:ha )?(?:tenido|presentado|requerido|precisado|acudido) (?:ingresos?|hospitalizaciones?|a urgencias|visitas a urgencias)|niega (?:ingresos?|hospitalizaciones?)|ningun ingreso)\b/,
      value: fn((m, doc, o, s) => /(ultimo mes|ultimos (?:30 dias|1 mes|3|tres|6|seis|12|doce) meses|ultimo (?:trimestre|semestre|ano)|este ano|desde el (?:ultimo )?ciclo|desde la ultima (?:revision|consulta)|(?:3|tres|6|seis|12|doce) meses)/.test(s) ? ok('no', 'Sin ingresos/urgencias en un periodo que cubre el último mes') : rev('Sin ingresos: periodo no especificado (el modelo evalúa el último mes)', 'no'))}],
  dysphagia: [
    {id: 'dysphagia.1', description: 'Disfagia', whenNegated: 'no', re: /\b(?:disfagia|dificultad(?:es)? (?:para (?:tragar|deglutir)|de deglucion)|problemas? de deglucion)\b/, value: 'yes'}],
  treatmentSituation: [
    {id: 'treatmentSituation.1', ignoreNegation: true, description: 'Línea de tratamiento explícita', re: /\b(?:(\d)\s*(?:a|ª|º)?\s*linea|(\d)l\b|(primera|segunda|tercera|cuarta|quinta)\s+linea(?: de tratamiento)?)\b/, value: m => { const w = {primera: 1, segunda: 2, tercera: 3, cuarta: 4, quinta: 5}, line = Number(m[1] || m[2]) || w[m[3]]; return line >= 3 ? ok('thirdOrLater', `${line}ª línea (tercera o posterior)`) : line === 1 ? ok('firstOrChange', '1ª línea') : ok('neither', `${line}ª línea (ni primer ciclo/cambio ni tercera o posterior; confirmar si hay cambio de esquema)`); }},
    {id: 'treatmentSituation.2', description: 'Primer ciclo o cambio de esquema', whenNegated: 'review', re: /\b(?:primer ciclo|inicio de (?:un )?(?:nuevo )?(?:tratamiento|esquema|ciclo)|cambio de (?:esquema|linea|tratamiento)|c1d1)\b/, exclude: /\bprevi\w+|hace \d+/, value: 'firstOrChange'}],
  polypharmacy: [
    {id: 'polypharmacy.1', ignoreNegation: true, description: 'Recuento de medicamentos domiciliarios (corte: ≥6, excluido el proceso oncológico)', re: new RegExp('\\b(?:toma|tomando|medicacion (?:domiciliaria|concomitante)(?: de)?|polimedicad[oa] con|en tratamiento con|tratamiento con|con|total de)\\s+' + NUM + '\\s+(?:medicamentos|farmacos|principios activos|medicaciones)\\b'),
      value: fn((m, doc, o, s) => { const n = toNumber(m[1]); if (n === null) return undefined; const excl = /(sin contar|excluid\w+|ademas d\w+|no oncologic\w+|domiciliari\w+|concomitante|aparte d\w+)/.test(s) || /medicacion (?:domiciliaria|concomitante)/.test(m[0]);
        if (n <= 5) return ok(String(n), `${n} medicamentos (corte del modelo: ≥6, excluido el oncológico)`);
        if (excl || n >= 7) return ok(String(n), `${n} medicamentos (corte del modelo: ≥6, excluido el oncológico${n >= 7 && !excl ? '; aun excluyendo uno se alcanza' : ''})`);
        return rev(`${n} medicamentos: el modelo excluye el proceso oncológico y no consta si el recuento lo incluye`, String(n)); })},
    {id: 'polypharmacy.2', description: 'Polimedicación declarada sin cifra', whenNegated: 'review', re: /\bpolimedicad[oa]\b|\bpolimedicacion\b/, value: rev('Polimedicación declarada sin cifra: el modelo exige ≥6 medicamentos domiciliarios', null)}],
  routeChange: [
    {id: 'routeChange.1', description: 'Cambio de vía/forma/genérico/biosimilar (valoración profesional)', whenNegated: 'no', re: /\b(?:cambio de (?:via|forma farmaceutica|via de administracion)|cambio a (?:generico|biosimilar)|paso a (?:via oral|via subcutanea|generico|biosimilar)|switch a biosimilar)\b/, value: 'yes'}],
  regimenModification: [
    {id: 'regimenModification.1', ignoreNegation: true, ignoreTemporal: true, description: 'Ajuste o retraso de dosis antineoplásica (ventana del modelo: 2 meses)', re: /\b(?:ajuste|reduccion|retraso|retrasar|reducir|disminucion|suspension temporal|aplazamiento) (?:de(?:l)? )?(?:la )?(?:dosis|ciclo|quimioterapia|tratamiento antineoplasico)|dosis (?:reducida|ajustada|retrasada)|ciclo (?:retrasado|aplazado)|se (?:ha )?(?:reducido|retrasado|aplazado|ajustado) (?:la )?(?:dosis|ciclo)\b/,
      value: fn((m, doc, o, s) => { if (/\bsin (?:ajustes?|reducciones?|retrasos?)|no (?:ha )?(?:precisado|requerido|presentado) (?:ajuste|reduccion|retraso)/.test(s)) return undefined; const p = periodOf(doc, m, o, s, 2);
        return p === 'in' ? ok('yes', 'Ajuste/retraso de dosis en los últimos 2 meses') : p === 'out' ? rev('Ajuste/retraso de dosis fuera de los últimos 2 meses: no demuestra ausencia reciente; confirmar', 'no') : rev('Ajuste/retraso de dosis sin fecha: el modelo evalúa los últimos 2 meses', 'yes'); })},
    {id: 'regimenModification.2', ignoreNegation: true, ignoreTemporal: true, description: 'Sin ajustes ni retrasos', re: /\bsin (?:ajustes?|reducciones?|retrasos?)(?: de dosis| de ciclo)?|no (?:ha )?(?:precisado|requerido|presentado) (?:ajuste|reduccion|retraso)\b/, value: fn((m, doc, o, s) => /(ultimos? (?:2|dos|3|tres|6|seis|12|doce) meses|ultimo (?:trimestre|semestre|ano)|(?:2|dos|3|tres|6|seis) meses|desde el (?:inicio|ultimo ciclo))/.test(s) ? ok('no', 'Sin ajuste/retraso en un periodo que cubre los últimos 2 meses') : rev('Sin ajustes: periodo no especificado (el modelo evalúa los últimos 2 meses)', 'no'))}],
  highRiskMedication: [
    {id: 'highRiskMedication.1', description: 'Mención expresa de medicamento de alto riesgo (ISMP) distinto del antineoplásico', whenNegated: 'no', re: /\b(?:medicamentos? de alto riesgo|medicacion de alto riesgo|alto riesgo (?:segun )?ismp|lista ismp)\b/, value: 'yes'}],
  specialStorage: [
    {id: 'specialStorage.1', description: 'Condiciones especiales de conservación', whenNegated: 'no', re: /\b(?:conservacion (?:especial|en nevera|refrigerada)|almacenamiento (?:especial|refrigerado)|cadena de frio|condiciones especiales de (?:conservacion|almacenamiento)|(?:conservar|conservado|guardar|guardado) en (?:nevera|frigorifico)|refrigerad[oa]|termolabil)\b/, value: 'yes'},
    {id: 'specialStorage.2', ignoreNegation: true, description: 'Conservación a temperatura ambiente', re: /\bconservacion a temperatura ambiente\b|\bsin condiciones especiales de (?:conservacion|almacenamiento)\b/, value: 'no'}],
  complexRegimen: [
    {id: 'complexRegimen.1', ignoreNegation: true, description: 'Pauta oral discontinua (corte del modelo: 1 → una; ≥2 → varias)', re: new RegExp('\\b(?:' + NUM + '\\s+)?(?:pautas?|regimenes|regimen)\\s+(?:orales?\\s+)?(?:discontinu[oa]s?|intermitentes?)\\b|\\bpauta oral discontinua\\b'),
      value: fn((m, doc, o, s) => { const n = m[1] ? toNumber(m[1]) : null; if (n === null || n === undefined) return rev('Pauta discontinua mencionada sin recuento: el modelo distingue una (2) de dos o más (4)', 'one'); return n >= 2 ? ok('multiple', `${n} pautas orales discontinuas (≥2)`) : ok('one', 'Una pauta oral discontinua'); })},
    {id: 'complexRegimen.2', ignoreNegation: true, description: 'Pauta continua/sin pautas discontinuas', re: /\b(?:sin pautas? (?:orales? )?discontinuas?|pauta continua|pauta diaria continua)\b/, value: 'none'}],
  interactions: [
    {id: 'interactions.1', ignoreNegation: true, description: 'Interacción con categoría Lexicomp explícita (valoración profesional)', re: /\b(?:interaccion(?: farmacologica)?|ddi)[^.;]{0,55}(?:nivel|categoria)\s*([cdx])\b|\blexicomp[^.;]{0,40}(?:nivel|categoria)\s*([cdx])\b/, value: m => ok((m[1] || m[2]).toUpperCase(), `Interacción categoría ${(m[1] || m[2]).toUpperCase()} (valoración profesional)`)},
    {id: 'interactions.2', ignoreNegation: true, description: 'Interacción mencionada sin categoría', re: /\binteraccion(?:es)?\b/, exclude: /\b(?:nivel|categoria)\s*[cdx]\b|\bsin interacciones?\b/, reviewOnly: true}],
  toxicity: [
    {id: 'toxicity.1', ignoreNegation: true, ignoreTemporal: true, description: 'Toxicidad con grado CTCAE (ventana del modelo: últimos 3 ciclos)', re: /\b(?:toxicidad|neutropenia|neuropatia|mucositis|nauseas|vomitos|diarrea|anemia|trombopenia|trombocitopenia|astenia|fatiga|rash|exantema|mielosupresion)(?:[^.;]{0,25})\bgrado\s*([0-5])\b|\bgrado\s*([0-5])\b[^.;]{0,25}\b(?:toxicidad|ctcae|ctc)\b|\bctcae\s*(?:grado\s*)?([0-5])\b/,
      value: fn((m, doc, o, s) => { const g = Number(m[1] ?? m[2] ?? m[3]); const inWin = /(ultimos? (?:3|tres) ciclos|ciclo anterior|ultimo ciclo|ciclo actual|ciclos? (?:previo|anterior)|ultimos? ciclos?)/.test(s);
        return inWin ? ok(String(g), `Toxicidad grado ${g} en los últimos 3 ciclos (corte del modelo: grado ≥2)`) : rev(`Toxicidad grado ${g} sin referencia a los últimos 3 ciclos`, String(g)); })},
    {id: 'toxicity.2', ignoreNegation: true, ignoreTemporal: true, description: 'Sin toxicidad', re: /\b(?:sin toxicidad|no (?:ha )?(?:presentado|tenido|referido) toxicidad|toxicidad (?:ausente|nula)|buena tolerancia)\b/, value: fn((m, doc, o, s) => /(ultimos? (?:3|tres) ciclos|ciclo anterior|ultimo ciclo|ciclos? previos?)/.test(s) ? ok('0', 'Sin toxicidad en los últimos 3 ciclos') : rev('Sin toxicidad: periodo no especificado (el modelo evalúa los últimos 3 ciclos)', '0'))}],
  adherence: [],
  specialTreatment: [],
  weightLoss: []
};

const MANUAL = new Set(['routeChange', 'highRiskMedication', 'interactions', 'socialSupport']);
const DERIVABLE = new Set(['comorbidities', 'polypharmacy', 'weightLoss', 'psychologicalDistress', 'pfeiffer', 'adherence', 'specialTreatment', 'acuteCare', 'regimenModification', 'toxicity']);
const IV = {
  age: ['other', 'Confirme la edad (el modelo asigna prioridad 1 automática en ≤18 años).', 'Criterio de prioridad automática del modelo.'],
  weightLoss: ['clinical', 'Indique peso actual y de hace 3 meses y si la pérdida es involuntaria (>5%).', 'Requiere criterio profesional de «involuntaria».'],
  pregnancy: ['clinical', '¿Está embarazada?', 'Activa prioridad 1 automática.'],
  unhealthyHabits: ['lifestyle', '¿Consumo de alcohol (>17 UBE/sem. mujeres, >28 hombres) o de drogas?', 'Corte del modelo según sexo.'],
  communicationBarriers: ['healthLiteracy', '¿Hay barreras culturales o de comunicación?', 'Criterio del modelo.'],
  psychiatricHistory: ['mentalHealth', '¿Tiene antecedentes psiquiátricos (incluida depresión)?', 'Criterio del modelo.'],
  psychologicalDistress: ['mentalHealth', 'Registre HADS (total, ansiedad, depresión) o EVA Distress.', 'Las puntuaciones aplican los cortes del modelo; prevalece HADS.'],
  pfeiffer: ['cognition', 'Registre errores del Pfeiffer y si sabe leer y escribir.', 'El umbral depende de la alfabetización.'],
  ecog: ['function', 'Indique el ECOG (0-4).', 'ECOG 2: 2 puntos; 3: 3 puntos.'],
  socialSupport: ['socialSupport', '¿Las condiciones sociales o socioeconómicas impiden llevar a cabo el tratamiento?', 'Activa prioridad 1 automática; juicio profesional.'],
  comorbidities: ['clinical', '¿Cuántas enfermedades crónicas tiene, sin contar la oncohematológica (≥2)?', 'Corte del modelo.'],
  doseAdjustment: ['clinical', '¿Hay parámetros (hepáticos, renales, FEVI, otros) que obliguen a ajustar la dosis?', 'Juicio profesional.'],
  pain: ['clinical', '¿Tiene mal control del dolor? (EVA como información)', 'El modelo no define corte de EVA.'],
  acuteCare: ['clinical', '¿Ingreso o visita a urgencias en el último mes?', 'Ventana del modelo: 1 mes.'],
  dysphagia: ['clinical', '¿Tiene dificultad de deglución?', 'Criterio del modelo.'],
  treatmentSituation: ['clinical', '¿Primer ciclo/cambio de esquema, o tercera línea o posterior?', 'Una sola puntuación.'],
  polypharmacy: ['clinical', '¿Cuántos medicamentos domiciliarios toma, sin contar el oncológico (≥6)?', 'Corte del modelo.'],
  routeChange: ['clinical', '¿Ha habido cambio de vía, forma, genérico o biosimilar?', 'Valoración profesional.'],
  regimenModification: ['clinical', '¿Ajuste o retraso de dosis antineoplásica en los últimos 2 meses?', 'Ventana del modelo: 2 meses.'],
  highRiskMedication: ['clinical', 'Revise otros medicamentos de alto riesgo según ISMP [PENDIENTE: lista no incorporada].', 'Lista ISMP externa.'],
  specialStorage: ['clinical', '¿Requiere condiciones especiales de conservación?', 'Criterio del modelo.'],
  complexRegimen: ['clinical', '¿Cuántas pautas orales discontinuas tiene (una o dos o más)?', 'Criterio del modelo.'],
  interactions: ['clinical', 'Registre la valoración de interacciones (CAM, farmacocinéticas, categorías C, D/X).', 'Registro profesional; no se comprueba automáticamente.'],
  toxicity: ['clinical', '¿Toxicidad de grado CTCAE ≥2 en los últimos 3 ciclos?', 'Corte del modelo.'],
  adherence: ['adherence', 'Registre dispensación (%) y respuestas del Morisky.', 'Regla del modelo: ≤90% Y al menos una respuesta incorrecta.'],
  specialTreatment: ['clinical', '¿Ensayo clínico, uso especial o medicamento recientemente comercializado?', 'Acumulable.']
};

export const variables = VARIABLES.map(v => ({id: v.id, label: v.label, dimension: `bloque ${v.block}`, kind: ['age', 'ecog', 'comorbidities', 'polypharmacy', 'toxicity'].includes(v.id) ? 'number' : ['psychologicalDistress', 'pfeiffer', 'adherence', 'specialTreatment', 'weightLoss'].includes(v.id) ? 'object' : 'yesno',
  resolution: MANUAL.has(v.id) ? 'manual' : DERIVABLE.has(v.id) ? 'derivable' : 'extractable',
  interview: {category: IV[v.id][0], question: IV[v.id][1], why: IV[v.id][2]},
  windowMonths: {acuteCare: 1, regimenModification: 2, weightLoss: 3}[v.id], rules: RULES[v.id] || []}));

// ---- Variables compuestas (derivadas de varias menciones del mismo texto) -----------------------------------------------
const firstNum = (t, re) => { const m = t.match(re); return m ? {n: Number(m[1].replace(',', '.')), m} : null; };
const ctxOk = (doc, m, opts) => { const c = coreContextOf(doc, m.index, m.index + m[0].length, {referenceDate: opts.referenceDate}); return !(c.family || c.negated || c.uncertain || c.noInfo); };
function compoundProposals(doc, api, opts) {
  const out = [], t = doc.t, ev = m => evidenceOf(doc, m.index, m.index + m[0].length, null);
  // HADS / EVA Distress
  const hT = firstNum(t, /\bhads(?: total)?\s*(?:de|:|=)?\s*(\d{1,2})\b(?!\s*-?[ad]\b)/), hA = firstNum(t, /\b(?:hads[- ]?a|hads ansiedad|ansiedad(?: hads)?)\s*(?:de|:|=)?\s*(\d{1,2})\b/), hD = firstNum(t, /\b(?:hads[- ]?d|hads depresion|depresion(?: hads)?)\s*(?:de|:|=)?\s*(\d{1,2})\b/);
  const eva = firstNum(t, /\b(?:eva (?:de )?distress|termometro (?:de )?distres|distress)\s*(?:de|:|=)?\s*(\d{1,2})\b/);
  const hm = hT?.m || hA?.m || hD?.m;
  if (hm && ctxOk(doc, hm, opts)) {
    const value = {method: 'hads', ...(hT ? {total: hT.n} : {}), ...(hA ? {anxiety: hA.n} : {}), ...(hD ? {depression: hD.n} : {})};
    out.push(hT ? api.derived('psychologicalDistress', {rule: 'psychologicalDistress.hads', value, derived: false, evidence: ev(hm), reason: `HADS explícito (total ${hT.n}${hA ? `, A ${hA.n}` : ''}${hD ? `, D ${hD.n}` : ''}); los cortes los aplica el motor del modelo.`})
      : api.derived('psychologicalDistress', {rule: 'psychologicalDistress.hads-parcial', value, review: true, evidence: ev(hm), reason: 'HADS sin puntuación total: el modelo parte de la total (≥15); confirmar.'}));
  } else if (eva && ctxOk(doc, eva.m, opts)) out.push(api.derived('psychologicalDistress', {rule: 'psychologicalDistress.eva', value: {method: 'eva', eva: eva.n}, derived: false, evidence: ev(eva.m), reason: `EVA Distress ${eva.n} (cortes del modelo: ≥5 y ≥7).`}));
  // Pfeiffer + alfabetización
  const pf = firstNum(t, /\b(?:pfeiffer|spmsq)[^\d.;]{0,25}(\d{1,2})\b/);
  if (pf && ctxOk(doc, pf.m, opts)) {
    const lit = /\b(?:sabe leer y escribir|alfabetizad[oa]|sabe leer)\b/.test(t) ? true : /\b(?:analfabet[oa]|no sabe leer|no sabe leer ni escribir)\b/.test(t) ? false : null;
    out.push(lit === null ? api.derived('pfeiffer', {rule: 'pfeiffer.sin-alfabetizacion', value: {errors: pf.n}, review: true, evidence: ev(pf.m), reason: 'Falta la alfabetización: el umbral del Pfeiffer (≥3 o ≥4 errores) depende de ella.'})
      : api.derived('pfeiffer', {rule: 'pfeiffer.completo', value: {errors: pf.n, literate: lit}, derived: false, evidence: ev(pf.m), reason: `Pfeiffer ${pf.n} errores; ${lit ? 'sabe' : 'no sabe'} leer y escribir.`}));
  }
  // Adherencia: dispensación % y Morisky
  const dp = firstNum(t, /\b(?:dispensacion|adherencia por dispensacion|adherencia)\s*(?:de|:|=)?\s*(\d{1,3}(?:[.,]\d+)?)\s*%/);
  const mNon = t.match(/\bmorisky\b[^.;]{0,25}(?:no adherente|incorrecta|\d+\s+respuestas? incorrectas?)/), mYes = t.match(/\bmorisky\b[^.;]{0,25}(?:adherente|correcto|0 respuestas incorrectas|sin respuestas incorrectas)/);
  const mm = mNon && !/no adherente|incorrecta|[1-9]\d*\s+respuestas? incorrectas?/.test(mNon[0]) ? null : mNon;
  const mor = mm ? true : mYes ? false : null, mMatch = mm || mYes;
  if ((dp || mMatch) && ctxOk(doc, (dp?.m || mMatch), opts)) {
    const value = {...(dp ? {dispensingPercent: dp.n} : {}), ...(mor !== null ? {moriskyIncorrect: mor} : {})};
    out.push(dp && mor !== null ? api.derived('adherence', {rule: 'adherence.completo', value, derived: false, evidence: ev(dp.m), reason: `Dispensación ${dp.n}% y Morisky ${mor ? 'con respuestas incorrectas' : 'sin respuestas incorrectas'}; la regla (≤90% Y ≥1 incorrecta) la aplica el motor.`})
      : api.derived('adherence', {rule: 'adherence.parcial', value, review: true, evidence: ev((dp || {m: mMatch}).m), reason: 'Solo consta uno de los dos componentes (dispensación y Morisky): el modelo exige ambos.'}));
  }
  // Tratamiento en condiciones especiales (acumulable)
  const trial = t.match(/\bensayo clinico\b/), special = t.match(/\buso especial\b|\bmedicacion de uso especial\b/), recent = t.match(/\brecientemente comercializad[oa]\b|\bcomercializad[oa] hace menos de (?:1|un) ano\b/);
  const hints = t.match(/\b(?:uso compasivo|medicamento extranjero|fuera de indicacion|off-?label)\b/);
  const found = {clinicalTrial: trial, specialUse: special, recentlyMarketed: recent};
  const pos = Object.entries(found).filter(([, m]) => m && ctxOk(doc, m, opts) && !/\b(?:sin|no (?:participa|incluid[oa]|es))\b[^.;]{0,20}$/.test(sentenceText(doc, m.index).slice(0, m.index - doc.sentenceAt(m.index).start)));
  if (pos.length) out.push(api.derived('specialTreatment', {rule: 'specialTreatment.explicito', value: Object.fromEntries(pos.map(([k]) => [k, true])), derived: false, evidence: ev(pos[0][1]), reason: `Condición especial explícita (${pos.map(([k]) => k).join(', ')}); las demás no constan.`}));
  else if (hints && ctxOk(doc, hints, opts)) out.push(api.derived('specialTreatment', {rule: 'specialTreatment.pista', value: null, review: true, evidence: ev(hints), reason: 'Uso compasivo/extranjero/fuera de indicación: el modelo no precisa si cuenta como «uso especial»; confirmar.'}));
  // Pérdida de peso (siempre revisión: «involuntaria» es juicio profesional)
  const cur = firstNum(t, /\b(?:peso actual|actualmente pesa)\s*(?:de|:|=)?\s*(\d+(?:[.,]\d+)?)\s*kg\b/), prev = firstNum(t, /\b(?:peso (?:hace|de hace) (?:3|tres) meses|hace (?:3|tres) meses (?:pesaba|peso))\s*(?:de|:|=)?\s*(\d+(?:[.,]\d+)?)\s*kg\b/);
  if (cur && prev && ctxOk(doc, cur.m, opts)) out.push(api.derived('weightLoss', {rule: 'weightLoss.pesos', value: {currentWeight: cur.n, previousWeight: prev.n}, review: true, evidence: ev(cur.m), reason: `Pesos ${prev.n} → ${cur.n} kg (${(100 * (prev.n - cur.n) / prev.n).toFixed(1)}% en 3 meses); el modelo exige que la pérdida sea involuntaria (>5%): confirmar.`}));
  return out;
}
function comorbidityProposals(doc, api, opts) {
  const seen = new Map();
  for (const m of doc.t.matchAll(new RegExp(CHRONIC.source, 'g'))) {
    const c = coreContextOf(doc, m.index, m.index + m[0].length, {referenceDate: opts.referenceDate});
    if (c.family || c.negated || c.uncertain || c.noInfo || c.resolved) continue;
    if (/riesgo cardiovascular|factor(?:es)? de riesgo/.test(sentenceText(doc, m.index))) continue;
    seen.set(NORM_C(m[0]), m);
  }
  const list = [...seen.entries()]; if (!list.length) return [];
  const ev = evidenceOf(doc, list[0][1].index, list[0][1].index + list[0][1][0].length, null), sup = list.map(x => ({text: x[0], rule: 'enfermedad crónica afirmada'}));
  return [api.derived('comorbidities', {rule: 'comorbidities.recuento', value: String(list.length), review: list.length < 2, evidence: ev, supporting: sup, reason: list.length >= 2 ? `${list.length} enfermedades crónicas distintas afirmadas (${list.map(x => x[0]).join(', ')}), sin contar la oncohematológica (corte del modelo: ≥2) (derivado).` : `Una enfermedad crónica documentada (${list[0][0]}): otras no mencionadas no se pueden descartar.`})];
}

export const adapter = {
  id: 'cmo-oncohematologia', name: 'SIAF-CMO Oncohematología', version: ADAPTER_VERSION,
  vocabulary: ['embarazada', 'disfagia', 'ecog', 'pfeiffer', 'toxicidad', 'neutropenia', 'adherencia', 'hospitalizacion', 'urgencias', 'polimedicacion', 'comorbilidades', 'quimioterapia', 'biosimilar', 'interaccion', 'comercializado', 'analfabeto', 'insuficiencia'],
  variables,
  derive({doc, opts}, api) { return [...compoundProposals(doc, api, opts), ...comorbidityProposals(doc, api, opts)]; },
  fromMeds: () => [],
  uncertainty: null
};

/** Traduce el valor propuesto de una variable a los campos de formulario de assessment.js (misma lógica que mergeExtraction). */
export function toAnswers(id, value) {
  if (value === null || value === undefined) return {};
  const b = v => v === 'yes' ? true : v === 'no' ? false : undefined;
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && x !== null));
  switch (id) {
    case 'age': return {age: Number(value)};
    case 'weightLoss': return clean({weightCurrent: value.currentWeight, weightPrevious: value.previousWeight});
    case 'psychologicalDistress': return clean({distressMethod: value.method, hadsTotal: value.total, hadsAnxiety: value.anxiety, hadsDepression: value.depression, distressEva: value.eva});
    case 'pfeiffer': return clean({pfeifferErrors: value.errors, literate: value.literate});
    case 'ecog': return {ecog: String(value)};
    case 'comorbidities': return {chronicDiseases: Number(value)};
    case 'pain': return {poorPainControl: b(value)};
    case 'treatmentSituation': return {treatmentSituation: value};
    case 'polypharmacy': return {homeMedicines: Number(value)};
    case 'complexRegimen': return {complexRegimen: value};
    case 'interactions': return {interactionC: value === 'C', interactionDX: ['D', 'X'].includes(value)};
    case 'toxicity': return {toxicityGrade: Number(value)};
    case 'adherence': case 'specialTreatment': return clean({...value});
    default: return clean({[id]: b(value)});
  }
}

/** Incertidumbre con el motor ORIGINAL calculate(). Dominio reducido (valores representativos) para ser tratable. */
export function withCase(calculate) {
  const yn = ['yes', 'no'];
  const domain = {age: ['10', '30'], pregnancy: yn, unhealthyHabits: yn, communicationBarriers: yn, psychiatricHistory: yn, ecog: ['0', '2', '3'], socialSupport: yn, comorbidities: ['0', '2'], doseAdjustment: yn, pain: yn, acuteCare: yn, dysphagia: yn,
    treatmentSituation: ['neither', 'firstOrChange', 'thirdOrLater'], polypharmacy: ['0', '6'], routeChange: yn, regimenModification: yn, highRiskMedication: yn, specialStorage: yn, complexRegimen: ['none', 'one', 'multiple'], toxicity: ['0', '2']};
  return {...adapter, uncertainty: {domain, levelOrder: [3, 2, 1],
    evaluate: values => { const a = {}; for (const [id, v] of Object.entries(values)) Object.assign(a, toAnswers(id, v)); const r = calculate(a); return {score: r.score, level: r.finalPriority}; }}};
}
