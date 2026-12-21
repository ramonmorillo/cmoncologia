# Evaluación del CMO Clinical Extractor en SIAF-CMO Oncohematología (diciembre de 2026)

> **Aviso.** Banco **sintético** redactado por el equipo de desarrollo (36 casos ficticios; ninguna historia real). Mide la mecánica del extractor, **no** su validez clínica. La validación clínica con casos reales desidentificados está **[PENDIENTE: protocolo y revisión por farmacéutico y oncohematólogo/pediatra]**.

## Alcance y garantías
- Se añade `src/extractor-adapter.js` (26 variables, declarativo) sobre el núcleo común DS 0.4.0 (`src/cmo-ds/`), con `toAnswers()` para traducir cada propuesta a los campos de formulario de `assessment.js`.
- **No se modifican** `src/clinical.js` (variables, cortes 16/28, criterios de prioridad automática: edad pediátrica, embarazo e impacto social), `src/extractor.js` (extractor anterior, línea base) ni `src/assessment-state.js`: siguen fijados por hash (`tests/fixtures/clinical.sha256.json`). La puntuación y la prioridad las decide solo `calculate()`; el adaptador no calcula ni propone prioridades.
- Toda extracción es una **propuesta pendiente de validación profesional**; solo lo verde con evidencia explícita es confirmable en bloque. Las variables de valoración profesional (interacciones, ISMP, soporte social, cambio de vía) nunca son verdes. `dist/` no se ha regenerado (paso de publicación).
- Local, sin red ni almacenamiento persistente; la fecha de referencia se pasa como parámetro.
- Solo se aplican los cortes del propio modelo (HADS/EVA Distress, ECOG, Pfeiffer según alfabetización, ≥2 comorbilidades, ≥6 medicamentos excluido el oncológico, grado CTCAE ≥2 en 3 ciclos, dispensación ≤90% + Morisky). Esos cortes los aplica el motor sobre los valores extraídos; el adaptador extrae el dato, no el resultado.

## Cobertura por variable
| Resolución | Variables |
|---|---|
| Extraíble (verde si es explícito) | edad, embarazo, hábitos (solo con consumo de riesgo o negación de alcohol **y** drogas), barreras de comunicación, antecedentes psiquiátricos, ECOG, disfagia, mal control del dolor declarado, línea de tratamiento, conservación especial, pauta discontinua (con recuento) |
| Derivable / compuesta | HADS o EVA Distress (HADS exige total), Pfeiffer (exige alfabetización), adherencia (exige dispensación **y** Morisky), tratamiento especial (ensayo clínico, uso especial, recién comercializado), ingresos (1 mes), ajuste de dosis antineoplásica (2 meses), toxicidad (3 ciclos), polimedicación, comorbilidades (recuento derivado: siempre ámbar), pérdida de peso (siempre revisión: «involuntaria» es juicio profesional) |
| Valoración profesional (nunca verde) | interacciones (categorías C/D/X), medicación de alto riesgo ISMP, soporte social/socioeconómico, cambio de vía/forma/biosimilar |
| Sin propuesta automática | ajuste de dosis por «otros parámetros» (función normal queda en revisión), EVA de dolor aislada (el modelo no define corte) |

## Resultados (`npm run eval:extractor`)
| Conjunto | Versión | Sensibilidad | VPP | F1 | FN | FP | Firmes correctas/esperadas | Firmes indebidas | Valor erróneo | Errores puntuación | Prioridad sobreestimada | ms/caso |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Dev (12) | extractor anterior (extractClinicalText) | 91,7 % (11/12) | 84,6 % | 88,0 | 1 | 2 | 8/10 | 3 | 1 | 4 | 3 | 1,08 |
| Dev (12) | CMO Clinical Extractor | 100,0 % (12/12) | 100,0 % | 100,0 | 0 | 0 | 10/10 | 0 | 0 | 0 | 0 | 4,91 |
| Eval (24) | extractor anterior (extractClinicalText) | 65,0 % (26/40) | 96,3 % | 77,6 | 14 | 1 | 12/26 | 5 | 0 | 5 | 1 | 0,19 |
| Eval (24) | CMO Clinical Extractor | 95,0 % (38/40) | 100,0 % | 97,4 | 2 | 0 | 23/26 | 0 | 0 | 0 | 0 | 1,17 |
| Total (36) | extractor anterior (extractClinicalText) | 71,2 % (37/52) | 92,5 % | 80,4 | 15 | 3 | 20/36 | 8 | 1 | 9 | 4 | 0,21 |
| Total (36) | CMO Clinical Extractor | 96,2 % (50/52) | 100,0 % | 98,0 | 2 | 0 | 33/36 | 0 | 0 | 0 | 0 | 0,68 |

Definiciones: la referencia codifica cada variable como valor del modelo, `review` (dudoso, derivado, manual, solo familiar, componente que falta) o sin información. «Firme» = verde con valor; ámbar/rojo = revisión; gris = sin información. Para el extractor anterior, `confirmed` = firme, `suggested` = revisión. En la aplicación, el extractor anterior ya exige confirmación humana para las variables críticas aunque las dé por «confirmadas» (`assessment-state.js`); esa barrera no se refleja en esta tabla, que mide la propuesta. Los ms/caso incluyen la compilación inicial de expresiones y no miden rendimiento. Prioridad sobreestimada: prioridad numérica menor (más urgente) que la de la referencia con el motor original.

## Lectura crítica (interpretación, no dato)
1. **Lo robusto:** 0 propuestas firmes indebidas, 0 errores de valor/puntuación y 0 sobreestimación de prioridad en este banco, frente a 8 firmes indebidas, 9 errores de puntuación y 4 sobreestimaciones del extractor anterior (p. ej. «desde hace 4 años» leído como edad, que activa la prioridad automática pediátrica sin que lo sea; antecedentes familiares atribuidos al paciente).
2. **Sesgo de la referencia:** la escribió el mismo equipo que el adaptador; el conjunto de evaluación no es ciego.
3. **Correcciones posteriores a la primera ejecución (transparencia):** se corrigió la **referencia**, no el adaptador, en tres casos de evaluación porque la ejecución mostró que la referencia era incorrecta o inconsistente: (i) E12 «Embarazo previo en 2015»: se pasó de `review` a sin información (un embarazo pasado no dice nada del actual); (ii) E22 y E23: «insuficiencia renal» aporta información sobre comorbilidades y «ajuste de dosis» sin fecha sobre el régimen, por lo que ambas variables pasan a `review`. Antes de ejecutar el banco se añadió la regla de «ingreso hace N días» tras una prueba de humo. Por ello el conjunto *eval* no es estrictamente ciego.
4. **Límite de idioma:** el caso E13 (inglés) solo recupera el ECOG (independiente del idioma); edad y disfagia no se detectan (2 FN). El léxico del núcleo es español.
5. **Coste de la prudencia:** 33/36 variables con valor firme esperado se proponen en verde.

## Supuestos a validar clínicamente
- **Embarazo, impacto social y edad pediátrica activan prioridad 1 automática:** edad y embarazo solo son firmes si son explícitos y actuales; el impacto social es siempre ámbar.
- **Comorbilidades:** el modelo no lista enfermedades crónicas **[PENDIENTE]**; el recuento se deriva de un conjunto de enfermedades comunes afirmadas y siempre queda en ámbar.
- **Polimedicación:** el modelo excluye el proceso oncológico; un recuento de exactamente 6 sin aclarar si lo incluye queda en revisión (con ≥7 se alcanza el corte aun excluyendo uno).
- **Alcohol (UBE):** el corte depende del sexo; una cifra de UBE queda en revisión. «Niega alcohol» sin mencionar drogas es revisión (la variable agrupa ambas).
- **Pérdida de peso:** siempre revisión; el criterio exige que sea involuntaria **[PENDIENTE]**.
- **Tratamiento especial:** solo se reconocen «ensayo clínico», «uso especial» y «recientemente comercializado»; uso compasivo/extranjero/off-label quedan en revisión porque el modelo no precisa si cuentan como «uso especial» **[PENDIENTE]**.
- **Listado ISMP:** no incorporado **[PENDIENTE]**; solo se reconoce la mención expresa.
- **Cuidadores:** las barreras de comunicación y el impacto social del entorno ignoran el filtro de «antecedente familiar» (datos del padre/madre/cuidador); el resto de menciones de familiares nunca se atribuyen al paciente.
- **Línea de tratamiento:** «2ª línea» se propone como `neither` (sin puntos); si hubo cambio de esquema reciente debe confirmarse.

## Limitaciones
- Sin integración aún en la interfaz (`src/app.js` sigue usando `extractor.js`): el panel «Extracción asistida de información clínica» queda **[PENDIENTE]**.
- El extractor anterior usa `new Date()` como valor por defecto de la marca de extracción; no se modifica (fijado por hash). El adaptador no usa el reloj.
- Texto libre en español; no se evalúan tablas pegadas ni OCR.
- Pruebas: `npm test` (76/76: 58 previas + 18 nuevas). Sin validación clínica externa.

## Reproducir
```bash
npm test
npm run eval:extractor      # añadir -v para ver los errores por caso
node scripts/make-snapshot.mjs   # solo si cambia el banco de referencia
```

## Interfaz: panel «Extracción asistida de información clínica»
Integrado con el componente común del DS (`src/cmo-ds/cmo-extractor-panel.js` + `.css`, clases `.cmo-xp*`, sin `!important`) sobre el adaptador de esta herramienta. Sustituye la tabla de decisiones por propuesta; conserva el flujo «aceptar → historia clínica» y el estado de trazabilidad de la herramienta (las propuestas confirmadas quedan revisadas; lo no decidido sigue pendiente). Variables compuestas (peso, distrés, Pfeiffer, adherencia, tratamiento especial) se incorporan tal cual y se corrigen después en el formulario. El análisis de incertidumbre solo considera lo confirmado en este panel. Corregido: el script de build no copiaba el adaptador a dist/.
- Confirmar / corregir / rechazar / deshacer / limpiar; icono + texto de estado (✔ ⚠ ✖ ○, sin porcentajes); evidencia con la expresión localizada; «Pregunta sugerida» por variable no firme; entrevista farmacéutica sugerida (reglas locales); análisis de incertidumbre con el algoritmo ORIGINAL (si no es fiable, lo dice).
- Nunca sobrescribe un dato manual sin confirmación explícita; la confirmación en bloque solo incorpora propuestas explícitas ya revisadas; manuales y derivadas nunca son confirmables en bloque.
- El texto pegado se borra al analizar y no se guarda; el contenido dinámico se escapa. **[PENDIENTE]** evaluación de usabilidad con farmacéuticos.
