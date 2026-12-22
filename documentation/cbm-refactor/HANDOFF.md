# Traspaso: refactor del CBM a programación orientada a objetos

Este documento resume una conversación en claude.ai. Ahí se analizaron los Excel de TecBooks, se diseñó un modelo de clases y se crearon pruebas golden para el CBM. **Claude en claude.ai no tenía acceso a la terminal de esta computadora:** corrió las pruebas en una copia del código. Por eso, **nada de lo que dice este documento se da por cierto hasta verificarlo aquí** (sección 1).

Rama: `develop2`. Nada de esto tiene commit todavía.

---

## 1. Verificar primero (antes de tocar código)

1. `git status`: deben aparecer como nuevos (sin seguimiento):
   - `src/test-fixtures/cbm-golden/`: 3 Excel, `oracle.json`, `oracle.py`, `make_cases.py` y `README.md`
   - `src/sims/project-feasibility/model/cbmGolden.test.js`
   - `src/sims/project-feasibility/model/__snapshots__/cbmGolden.test.js.snap`
   - `documentation/cbm-refactor/` (este documento y los diagramas)
2. `npm test`. Lo esperado: **22 archivos, 171 pasan y 2 "expected fail"** (173 en total). Si no da eso, reportar la diferencia antes de seguir.
3. Verificar que el oráculo es independiente del código JS:
   `pip install openpyxl` y luego `python src/test-fixtures/cbm-golden/oracle.py src/test-fixtures/cbm-golden <tmp>/oracle.json`.
   Comparar con `oracle.json` (deben ser iguales). El script solo lee los valores guardados de los Excel. No importa nada del repo.
4. Abrir los 3 Excel y revisar que los cambios de cada caso son los que dice `src/test-fixtures/cbm-golden/README.md`.
5. Revisar a mano al menos un valor del oráculo contra el Excel. Por ejemplo, case1: costo de material = BOM!I3 = 33,802; precio = BOM!I2 = 40,900.42; CO 2027 = COs!I3 = 9,063.

## 2. Qué prueban los tests golden

- **Oráculo** (`oracle.json`, calculado en Python): parse, capacidad, BOM, salario integrado, categorías, CO (dados y proyectados), precio y material con inflación, ventas, materia prima, inversión por año y nómina. Dicen qué es lo **correcto**.
- **Snapshot**: estado de resultados, saldo de caja, TIR y VPN tal como los calcula el código **hoy**. No dicen si es correcto, solo detectan si algo se mueve.
- **Regla del refactor:** el snapshot no cambia. Si cambia, o es un error del refactor o es un arreglo intencional. Un arreglo intencional se actualiza con `npx vitest run -u` y se explica en el commit.

## 3. Hallazgos (verificarlos, no creerlos)

1. **La nómina no se infla igual que el precio.** `getInflation()` en `src/utils/dashboard/costCalculations.js` usa `(1 + inflación[t])^t`. El precio y el material usan el índice compuesto `(1+i1)(1+i2)…(1+it)`. Solo coinciden si la inflación es plana. Está marcado como `it.fails` en case1 y case3. Es una decisión de negocio aparte del refactor.
2. **TIR de case3 = 479%.** Sale del método del profesor (TIR sobre el saldo de caja acumulado, con el préstamo como entrada) y de un margen de 30%. Revisarla antes de usar case3 como referencia de resultados. El snapshot la congela tal cual.
3. **develop2 no tiene lector del Standard.** No existe `parse/standard/`. El refactor empieza solo con el lector Novus.
4. De un análisis anterior de los 6 Excel del Standard 1.0: los 5 Standard tienen exactamente las mismas columnas, y solo cambian las filas, la hoja Industry y la tabla "Installed capacity". Hay inconsistencias que conviene corregir en las plantillas:
   - Manufactura usa `operating_days_per_week` y Procesos `working_days_per_week`.
   - Procesos, Agro e Inmobiliario traen `real_tuition_increase` (de educación).

## 4. Diseño acordado

Diagramas en Mermaid: `documentation/cbm-refactor/datos.mmd` y `calculo.mmd`.

- **Dos ejes separados:**
  - *Lectores por formato:* `NovusReader` (template oficial) y `StandardReader` (las 6 familias del Standard 1.0). Energía se convertirá a Standard, así que no hay `EnergyReader`.
  - *Modelos por negocio:* `FeasibilityModel` como base y una hija por familia, todas al mismo nivel: `ManufacturingModel`, `TransformativeModel`, `AgribusinessModel`, `RealEstateModel`, `EducationModel`, `EnergyModel`.
- ~~Transformativo es hermano de Manufactura~~ **Decisión final (2026-12-22): `TransformativeModel` es hijo de `ManufacturingModel`** (y `TransformativeParams` de `ManufacturingParams`). Los diagramas aprobados son `calculo_poo.mmd` y `datos_poo.mmd`; `calculo.mmd` y `datos.mmd` son la versión anterior.
- **Dónde va cada operación:**
  - Si depende de qué datos trae el Excel → padre o componente común: `Payroll`, `DepreciationSchedule`, `Expense.annual()`, `Loan`/`Amortization`, `Evaluation`.
  - Si depende del negocio y cambia el resultado → gancho en el padre que la hija sobrescribe: `inventoryChange`, `manufacturingOverhead`, `manufacturingDepreciation`, `taxDepreciation`, `capacity`, `revenue`, `costOfSales`, `taxes`.
  - Si solo lo usa la hija para calcular su gancho → método privado de la hija.
- **Los estados financieros, el flujo y la evaluación no se sobrescriben.** `Evaluation` expone las dos TIR con nombre: `irrTemplate()` (la del profesor) e `irrProject()` (flujo libre).
- **`YearSeries`** con `.at(year)`, para acabar con la mezcla de arreglos por índice y mapas `{año: valor}`.
- **El CBM se queda como JSON para la base de datos.** Las clases se construyen con `Project.fromCbm(json)` y `toCbm()`.

## Estado (2026-12-22, rama `refactor/POO`)

Verificado en esta computadora: oráculo Python idéntico (936 números), Excel según el README, valores a mano correctos. Pasos 1 a 4 y 6 del plan hechos en `src/sims/project-feasibility/domain/` (ver `.agents/patterns.md` "Feasibility domain"). Se agregó `model/cbmPipeline.snapshot.test.js` (27 JSON, todas las funciones públicas × 3 Excel); el golden, la paridad y el resto de la suite pasan sin cambiar un solo número. Las rarezas que se conservaron a propósito están en `.agents/technical-debt.md`.

## 5. Plan (cada paso con `npm test` en verde y el snapshot sin cambios)

1. `YearSeries` + `Project.fromCbm()` / `toCbm()`, sin usarlas todavía en los cálculos. Agregar sus propias pruebas.
2. `FeasibilityModel` + `ManufacturingModel`: mover ahí el cálculo de `buildCostOfSales`, `cashFlowCalculations` y `outflowCalculations`. Las funciones viejas quedan como envoltorios delgados que llaman al modelo, para no tocar los componentes de React todavía.
3. Componentes comunes: `Payroll`, `DepreciationSchedule`, `Amortization` y `Evaluation`.
4. Quitar la lógica duplicada que los comentarios del código admiten: "Keep both in sync" en el clasificador de empleados, y "kept separate" en la regla de maquinaria (`cbmToCostTableInputs` / `computeFixedAssets`).
5. Después, y fuera de este refactor: `StandardReader`, las familias nuevas y la decisión sobre la nómina compuesta.
