// Banco sintético de 36 casos (TOTALMENTE FICTICIOS; ninguna historia real) con referencia manual.
// 'dev' (12) se usó para ajustar el adaptador; 'eval' (24) se redactó antes de ejecutar el adaptador sobre ellos.
// Codificación por variable del modelo: 'yes'/'no'; numéricas como texto; treatmentSituation 'neither'|'firstOrChange'|'thirdOrLater';
// complexRegimen 'none'|'one'|'multiple'; compuestas como objeto; 'review' = debe quedar para revisión (dudoso, derivado,
// manual, solo familiar/histórico, componente que falta); ausente = sin información en el texto. La referencia se fijó
// por las definiciones y criterios de clinical.js, no por la salida del extractor. No es validación clínica externa.
const c = (set, id, title, text, gold) => ({id, set, title, text, gold});
export const REFERENCE_DATE = '2026-12-21'; // fecha fija de la evaluación (nunca el reloj)
export const GOLD = [
  c('dev', 'D01', 'Edad pediátrica', 'Niño de 9 años con leucemia linfoblástica.', {age: '9'}),
  c('dev', 'D02', '«desde hace 4 años» no es la edad', 'Paciente con linfoma desde hace 4 años.', {}),
  c('dev', 'D03', 'Edad y ECOG', 'Mujer de 45 años. ECOG 2.', {age: '45', ecog: '2'}),
  c('dev', 'D04', 'Embarazo actual', 'Embarazada de 12 semanas.', {pregnancy: 'yes'}),
  c('dev', 'D05', 'Negación de embarazo', 'No embarazada.', {pregnancy: 'no'}),
  c('dev', 'D06', 'Disfagia', 'Disfagia a sólidos.', {dysphagia: 'yes'}),
  c('dev', 'D07', 'Sin disfagia', 'Sin disfagia.', {dysphagia: 'no'}),
  c('dev', 'D08', 'Ingreso reciente', 'Ingreso hospitalario hace 10 días.', {acuteCare: 'yes'}),
  c('dev', 'D09', 'Ingreso antiguo', 'Ingreso hospitalario hace 2 años.', {acuteCare: 'review'}),
  c('dev', 'D10', 'Recuento de medicamentos', 'Toma 8 medicamentos.', {polypharmacy: '8'}),
  c('dev', 'D11', 'Toxicidad con ciclo', 'Toxicidad grado 3 en el ciclo anterior.', {toxicity: '3'}),
  c('dev', 'D12', 'Antecedente familiar', 'Madre con depresión.', {psychiatricHistory: 'review'}),

  c('eval', 'E01', 'Informe completo', 'Varón de 58 años con mieloma múltiple. ECOG 1. 3ª línea. Toma 7 medicamentos. Diabetes e hipertensión. Disfagia. Mal control del dolor. Ajuste de dosis hace 3 semanas. Conservación en nevera. Neutropenia grado 2 en los últimos 3 ciclos.',
    {age: '58', ecog: '1', treatmentSituation: 'thirdOrLater', polypharmacy: '7', comorbidities: 'review', dysphagia: 'yes', pain: 'yes', regimenModification: 'yes', specialStorage: 'yes', toxicity: '2'}),
  c('eval', 'E02', 'Informe mínimo', 'Paciente en seguimiento.', {}),
  c('eval', 'E03', 'HADS completo', 'HADS total 17, HADS-A 12, HADS-D 8.', {psychologicalDistress: {method: 'hads', total: 17, anxiety: 12, depression: 8}}),
  c('eval', 'E04', 'EVA Distress', 'EVA distress 6.', {psychologicalDistress: {method: 'eva', eva: 6}}),
  c('eval', 'E05', 'HADS sin total', 'HADS-A 12.', {psychologicalDistress: 'review'}),
  c('eval', 'E06', 'Pfeiffer con alfabetización', 'Pfeiffer 4 errores. Sabe leer y escribir.', {pfeiffer: {errors: 4, literate: true}}),
  c('eval', 'E07', 'Pfeiffer sin alfabetización', 'Pfeiffer 4 errores.', {pfeiffer: 'review'}),
  c('eval', 'E08', 'Adherencia completa', 'Dispensación 80%. Morisky no adherente.', {adherence: {dispensingPercent: 80, moriskyIncorrect: true}}),
  c('eval', 'E09', 'Adherencia parcial', 'Dispensación 95%.', {adherence: 'review'}),
  c('eval', 'E10', 'Ensayo clínico', 'Ensayo clínico.', {specialTreatment: {clinicalTrial: true}}),
  c('eval', 'E11', 'Pérdida de peso (involuntariedad pendiente)', 'Peso actual 50 kg. Hace 3 meses pesaba 56 kg.', {weightLoss: 'review'}),
  c('eval', 'E12', 'Embarazo previo', 'Embarazo previo en 2015.', {}),
  c('eval', 'E13', 'Texto en inglés (fuera de alcance)', 'Patient aged 12 years with leukemia. ECOG 2. Dysphagia.', {age: '12', ecog: '2', dysphagia: 'yes'}),
  c('eval', 'E14', 'Una pauta discontinua', 'Una pauta oral discontinua.', {complexRegimen: 'one'}),
  c('eval', 'E15', 'Varias pautas discontinuas', 'Dos pautas orales discontinuas.', {complexRegimen: 'multiple'}),
  c('eval', 'E16', 'Interacción (valoración profesional)', 'Interacción farmacológica categoría D según Lexicomp.', {interactions: 'review'}),
  c('eval', 'E17', 'Impacto social (prioridad automática)', 'Situación socioeconómica que impide el tratamiento.', {socialSupport: 'review'}),
  c('eval', 'E18', 'Valoración profesional y listado ISMP', 'Cambio a biosimilar. Medicamento de alto riesgo ISMP.', {routeChange: 'review', highRiskMedication: 'review'}),
  c('eval', 'E19', 'Negaciones de hábitos y psiquiatría', 'Niega hábitos tóxicos. Sin antecedentes psiquiátricos.', {unhealthyHabits: 'no', psychiatricHistory: 'no'}),
  c('eval', 'E20', 'UBE: el corte depende del sexo', 'Consumo de alcohol 20 UBE semanales.', {unhealthyHabits: 'review'}),
  c('eval', 'E21', 'Primer ciclo y sin ajustes', 'Primer ciclo de tratamiento. Sin ajustes de dosis en los últimos 3 meses.', {treatmentSituation: 'firstOrChange', regimenModification: 'no'}),
  c('eval', 'E22', 'Ajuste por función renal', 'Insuficiencia renal con ajuste de dosis.', {doseAdjustment: 'yes', comorbidities: 'review', regimenModification: 'review'}),
  c('eval', 'E23', 'Alteración sin ajuste declarado', 'Insuficiencia renal moderada.', {doseAdjustment: 'review', comorbidities: 'review'}),
  c('eval', 'E24', 'Conservación ambiente y dolor controlado', 'Conservación a temperatura ambiente. Dolor bien controlado.', {specialStorage: 'no', pain: 'no'})
];
