# CBM golden fixtures

Red de seguridad para el refactor del CBM. La prueba es
`src/sims/project-feasibility/model/cbmGolden.test.js`.

## Los 3 Excel

Todos salen de `official-input-template_EN_4.xlsx` (F1 Pandemia Furiosa) con `make_cases.py`.

| Archivo | Qué ejercita |
|---|---|
| `case1_base_en.xlsx` | El F1 tal cual: inglés, año cero 2026, totales de CO dados para todos los años, maquinaria en Investment **y** en Capacity (se debe contar una vez), inflación que cambia por año. |
| `case2_projection_en.xlsx` | Solo el total del año cero: los demás años se proyectan con Annual Demand (8%) desde la base anualizada + histórico. Rendimiento que sube, 3er turno desde 2029, 3ª línea desde 2031. Sin bloque de maquinaria en Investment (sale de Capacity). Una camioneta comprada en 2029. Inflación plana 4%, préstamo a 60 meses, saldo inicial 2.5M. |
| `case3_es_edge.xlsx` | Hojas y etiquetas en español (Premisas, Capacidad, Inversion, Empleados_2, Servicios, "Año  Cero" con doble espacio), año cero 2025, prefijos MOD/MOID/IM, totales de CO dados solo hasta 2030 (el resto se proyecta), margen de 30%, ISR 34% y un puesto sin categoría ("Becario de Proyectos") que debe quedar fuera con aviso. |

## Tres tipos de prueba

1. **Oráculo** (`oracle.json`): valores calculados aparte, en Python, a partir de las
   fórmulas del propio template (BOM!I3, Capacity "Annual Capacity", Empleados_2
   "Integrated Salary") y de las reglas documentadas de TecBooks (proyección de CO,
   precio y costo con inflación, categorías de personal). Dicen qué es **correcto**.
   Una discrepancia conocida va como `it.fails`, con la razón en el comentario.
2. **Snapshot**: estado de resultados, saldo de caja, TIR y VPN tal como los calcula el
   código **hoy**, redondeados a centavos. El refactor no debe moverlos salvo a propósito.
   La primera corrida escribe `__snapshots__/cbmGolden.test.js.snap`; hay que commitearlo.

3. **Paridad del pipeline** (`src/sims/project-feasibility/model/cbmPipeline.snapshot.test.js`):
   congela la salida de **todas** las funciones públicas de cálculo del módulo para
   los 3 Excel, en JSON legibles bajo `model/__snapshots__/pipeline/`
   (`<caso>.<sección>.json`):

   | Sección | Qué congela |
   |---|---|
   | `01-parse` | CBM completo, validación y año cero |
   | `02-inputs` | `cbmToCostTableInputs`, `cbmToOperatingExpenseInputs` |
   | `03-income-statement` | `buildCostOfSales` completo (todas las filas y campos) |
   | `04-financing` | `computeFinancing`, `computeInvestment`, `computeAmortizationInterest` |
   | `05-production` | `computeProductionCost`, `sumAnnualSalariesByTitle`, `computeSales`, `useIncome` |
   | `06-outflows` | capex, cada fila × año de Salidas/Entradas, `getAnnualCashOutflowsTotal`, `useOutflows` |
   | `07-cash` | `computeCashBalanceByYear`, `useFlow` |
   | `08-balance` | activos fijos, `computeActives`, `computePassives`, `computeEquity` (valores base, sin overrides de Redux) |
   | `09-evaluation` | TREMA (prima 0 y 10%), VPN, TIR, decisión, alertas KPI, punto de equilibrio |

   **Regla del refactor:** estos 27 archivos no cambian. Si uno cambia, el diff del
   JSON dice qué número se movió. Solo un arreglo intencional se acepta con `-u`,
   explicado en el commit. Redondeo: |v| ≥ 1 a centavos, |v| < 1 a 10 decimales;
   `NaN`, `Infinity`, `undefined` y `-0` se escriben como texto para detectarlos.

## Discrepancias conocidas (it.fails)

- **Nómina con inflación variable** (case1 y case3): `getInflation()` usa
  `(1 + inflación[t])^t`; precio y costo de material usan el índice compuesto
  `(1+i1)(1+i2)…(1+it)`. Solo coinciden si la inflación es plana (case2 pasa).
  Diferencia en case1, año 2036: 7,255,451 vs 7,262,461 de MOD.

## Regenerar

```bash
python make_cases.py official-input-template_EN_4.xlsx official-input-template_13.xlsx .
# recalcular con LibreOffice para guardar los valores de las fórmulas, luego:
python oracle.py . oracle.json
npx vitest run src/sims/project-feasibility/model/cbmGolden.test.js -u   # solo si el cambio de snapshot es intencional
```
