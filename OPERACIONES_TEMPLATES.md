# Operaciones por template de negocio

Qué calcula cada template de TECBooks. Para cada operación se indica la fórmula, los datos que usa y un ejemplo con el proyecto de muestra que trae el template.

Fuente: hoja **Operaciones** de cada Excel en `templates/` (Energy usa sus propias hojas: Capacidad, Ingresos, Egresos). Los valores de ejemplo son los que el Excel ya trae calculados. Cuando el Excel no los trae, se calcularon a mano con sus propios datos y se marca así: *(calculado)*.

Notación: *t* = año, *p* = producto, *i* = proceso. Todo el dinero está en pesos mexicanos.

## Resumen

| Template | Archivo | Proyecto de ejemplo | Motor en TECBooks | Estado |
|---|---|---|---|---|
| Human Capital | Template_TECBooks_Human_Capital_EN | Campus universitario (Tec de Monterrey, ejemplo) | `EducationModel` | Se sube y se calcula |
| Real Estate | Template_Financiero_RealEstate_Estandarizado | Edificio de oficinas clase A (renta) | `RealEstateModel` | Se calculan Rent, Sale y Hospitality, los tres verificados contra Excel |
| Agribusiness | Template__Agribusiness | Huerta de aguacate Hass, sur de Jalisco | `AgribusinessModel` | Se sube y se calcula |
| Transformative Processes | ProcesosTransformativos_Estandarizado | Fabricante de drones (modelo IN3001B) | `TransformativeModel` (hereda de `ManufacturingModel`) | Se sube y se calcula; tiene la tab Production Operations |
| Manufacturing | TECBooks_Manufacturing_Standard_EN | El template viene vacío; se usa un ejemplo ilustrativo | `ManufacturingModel` (Novus) | Se sube y se mapea a los campos de Novus |
| Energy | Inversiones_de_Energia_Corregido | Planta solar fotovoltaica de 50 MWac | — | Bloqueado: formato distinto al Standard |

Operaciones que comparten todos los templates Standard: nómina integrada, depreciación en línea recta con tope al costo, préstamo, TREMA, VPN y TIR. Se describen una sola vez en la sección **Operaciones comunes**, al final.

---

## Human Capital — Universidad

**Proyecto de ejemplo:** Tecnológico de Monterrey, campus de ejemplo. Proyección 2026–2036, opera desde enero de 2026 y arranca con 300,000,000 de caja inicial. Es una asociación civil: no paga ISR ni PTU y el excedente se reinvierte.

La hoja Operaciones no recibe captura: todo se calcula a partir de las demás hojas.

### Calendario y matrícula

| Clave | Operación | Fórmula | Datos | Ejemplo 2026 |
|---|---|---|---|---|
| operating_factor | Fracción del año en operación | 0 antes del primer año de operación; en el primer año (13 − mes de inicio) ÷ 12; después 1 | General | 1.00 |
| salary_index | Índice salarial | Año 1 = 1; después índice(t−1) × (1 + incremento salarial anual) | PREMISES | 1.00 (2027: 1.05) |
| enrollment_total | Matrícula total | Σ volumen de Demand por nivel (prepa, licenciatura, posgrado) | Demand › Sales volume | 7,328 alumnos |
| new_students_total | Alumnos de nuevo ingreso | Σ nuevo ingreso por nivel | Industry | 2,400 |
| headcount_academic | Personal académico | Σ plazas cuya clasificación es "Academic" | Employees | 902 |
| headcount_administrative | Personal administrativo | Σ plazas con cualquier otra clasificación | Employees | 355 |

### Ingresos

| Clave | Operación | Fórmula | Datos | Ejemplo 2026 |
|---|---|---|---|---|
| net_tuition_<nivel> | Colegiatura neta por nivel | Matrícula del nivel × colegiatura neta × fracción del año | Demand | Licenciatura: 822,154,444 |
| net_tuition_total | Colegiaturas netas de becas | Σ niveles | — | 1,111,163,778 |
| scholarships_granted | Becas otorgadas (informativo) | Σ matrícula × colegiatura neta ÷ (1 − % beca) − colegiatura neta | Demand, Industry › % beca | 936,266,444 |
| other_income_total | Otros ingresos | Σ educación continua, donativos, investigación y servicios | Demand › Other income | 215,000,000 |
| total_revenue | Ingreso total | Colegiaturas netas + otros ingresos | — | **1,326,163,778** |

### Nómina y gastos

| Clave | Operación | Fórmula | Datos | Ejemplo 2026 |
|---|---|---|---|---|
| payroll_academic | Nómina académica | Σ costo mensual total de la plaza × plazas × 12 × índice salarial × fracción del año (solo plazas "Academic") | Employees | 564,619,200 |
| payroll_administrative | Nómina administrativa | La misma fórmula, con el resto de las plazas | Employees | 129,847,920 |
| annual_<gasto> | Gasto anual por renglón | Según la unidad del renglón: "% of revenue" → % × ingreso; "per month" → × 12; "per employee" → × plantilla; "per unit sold" → × matrícula. Todo × fracción del año | Expenses | Mantenimiento de campus: 36,000,000 |
| operating_expenses_total | Total de gastos de operación | Σ renglones | — | 292,322,160 |

### Estado de resultados

| Clave | Operación | Fórmula | Ejemplo 2026 |
|---|---|---|---|
| is_direct_cost | Costo académico directo | Ingreso × % de costo directo (PREMISES) | 79,569,827 |
| is_cost_of_service | Costo del servicio | Costo directo + nómina académica (los profesores son el "costo de ventas" de una universidad) | 644,189,027 |
| is_academic_margin | Margen académico | Ingreso − costo del servicio | 681,974,751 |
| is_other_percentage_costs | Otros costos como % del ingreso | Ingreso × (% indirecto + % ventas + % administración) | 0 |
| is_ebitda | EBITDA | Margen − nómina administrativa − gastos − otros % | **259,804,671** |
| is_depreciation | Depreciación | Activos existentes (Industry) + inversión nueva (ver Operaciones comunes) | 117,427,500 |
| is_ebit | Excedente de operación | EBITDA − depreciación | 142,377,171 |
| is_profit_sharing | PTU | máx(EBIT, 0) × tasa de PTU | 0 (A.C.) |
| is_income_tax | ISR | máx(excedente antes de impuestos, 0) × tasa de ISR; no se amortizan pérdidas | 0 (A.C.) |
| is_surplus | Excedente del ejercicio | Antes de impuestos − ISR | **142,377,171** |

### Flujo de efectivo

| Clave | Operación | Fórmula | Ejemplo 2026 |
|---|---|---|---|
| cf_accounts_receivable | Saldo de cuentas por cobrar | Ingreso × días de cobro ÷ 365 | 72,666,508 |
| cf_accounts_payable | Saldo de cuentas por pagar | (Costo directo + gastos + otros %) × días de pago ÷ 365 | 30,566,465 |
| cf_change_* | Variación de capital de trabajo | Saldo(t) − saldo(t−1); el año 1 parte de saldo cero | CxC −72.7 M, CxP +30.6 M |
| cf_capex | Inversión del año | Σ plan de inversión del año | 216,425,000 |
| cf_free_cash_flow | Flujo libre | Excedente + depreciación − ΔCxC + ΔCxP − inversión | 1,279,627 |
| cf_ending_cash | Caja final | Caja inicial + flujo libre; se marca en rojo si es negativa | 301,279,627 |

### Indicadores

| Clave | Operación | Fórmula | Ejemplo 2026 |
|---|---|---|---|
| kpi_ebitda_margin | Margen EBITDA | EBITDA ÷ ingreso (alerta si < 5%) | 19.6% |
| kpi_surplus_margin | Margen de excedente | Excedente ÷ ingreso | 10.7% |
| kpi_payroll_to_revenue | Nómina ÷ ingreso | Nómina total ÷ ingreso (alerta si > 70%) | 52.4% |
| kpi_scholarship_rate | Tasa de becas | Becas ÷ colegiatura bruta | 45.7% |
| kpi_students_per_academic | Alumnos por académico | Matrícula ÷ personal académico | 8.1 |
| kpi_revenue_per_student | Ingreso por alumno | Ingreso ÷ matrícula | 180,973 |
| kpi_cost_per_student | Costo por alumno | (Ingreso − EBITDA) ÷ matrícula | 145,519 |
| kpi_burden_factor | Factor de carga | Σ costo total ÷ Σ sueldo base | 1.51 veces |
| kpi_net_fixed_assets | Activo fijo neto | Activos existentes + inversión acumulada − depreciación acumulada | 2,898,997,500 |

---

## Real Estate — Edificio de oficinas

**Proyecto de ejemplo:** Edificio de oficinas clase A (caso ficticio R&EIT), modelo **Rent**.
- Proyección 2026–2036. Se construye en 2026–2027 y el edificio opera desde 2028.
- Renta: 480 por m² al mes. Exit cap rate: 9%.
- Préstamo a 120 meses, con 36 de gracia en el capital.

El selector `business_model` (Rent, Sale o Hospitality) recalcula todo el archivo. TECBooks calcula los tres; cada uno está verificado contra una copia del template recalculada por Excel con ese modelo.

| Modelo | Negocio | Ingreso | Qué cambia | TIR | VPN | Recuperación | Decisión |
|---|---|---|---|---|---|---|---|
| Rent | Edificio que se renta (oficinas, locales) | m² ocupados × renta anual por m² | El edificio es activo fijo; valor residual = NOI ÷ exit cap rate | 15.8% | 8,244,573 | 10 años | Aceptar |
| Sale | Desarrollo para vender (departamentos, lotes) | m² vendidos × precio por m² (absorción por año) | Terreno y edificio van a inventario; costo vendido = costo de desarrollo por m² × m² vendidos; el proyecto cierra en `sales_close_year` (2030) y desde ahí edificio y equipo dejan de depreciar; sin valor residual; préstamo a 48 meses | 8.7% | −48,111,988 | 3 años | Rechazar |
| Hospitality | Hotel | Cuartos-noche × tarifa promedio (ADR) | Ocupación sobre cuartos × días de operación; costo directo 55% del ingreso; valor residual como en Rent | 12.2% | −82,084,792 | 10 años | Rechazar |

Para cambiar de modelo hay que cambiar el selector en Excel y volver a subir el archivo: los volúmenes, porcentajes y plazos por modelo vienen calculados en el libro.

### Panel de control

| Clave | Revisión | Regla | Ejemplo |
|---|---|---|---|
| chk_balance | El balance cuadra | Σ \|activo − pasivo − capital\| < 1 en todos los años | OK |
| chk_cash | La caja nunca es negativa | mín(caja final) ≥ 0 | OK |
| chk_schedule | Los calendarios de desembolso suman 100% | Cada calendario de Industry = 1 | OK |
| chk_drivers | Ocupación y absorción ≤ 100%; estacionalidad = 100% | Máximos ≤ 1 y Σ estacionalidad = 1 | OK |
| chk_inventory | El inventario inmobiliario es ≥ 0 | mín(inventario) ≥ −0.5 | OK |

### Operación

| Clave | Operación | Fórmula | Datos | Ejemplo 2029 |
|---|---|---|---|---|
| ops_revenue | Ingreso | Σ volumen × precio del modelo elegido (m² rentados, m² vendidos o cuartos-noche) | Demand | 76,634,580 |
| ops_units_served | Unidades atendidas | Volumen ÷ rendimiento del servicio | Demand, Capacity | 12,000 m² |
| ops_capacity_utilization | Ocupación | Unidades atendidas ÷ capacidad anual | Capacity | 75% |
| ops_property_fixed_costs | Costos fijos del inmueble | Σ gastos del inmueble × 12 | Expenses | — |
| ops_admin_expenses | Gastos administrativos | Σ gastos administrativos × 12 | Expenses | 1,380,000 (2026) |
| pay_* | Nómina por grupo | Costo mensual total × plazas × 12 × índice salarial; en cuatro grupos: operativo directo, operativo indirecto, ingeniería y administración | Employees | Total 2029: 15,936,378 |

### Activo fijo, depreciación e inventario

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| capex_by_<clase> | Inversión por clase | Plan de inversión + lista de activos por año de compra | Total 2026: 168,959,850; 2027: 269,672,000 |
| gross_<clase> | Activo fijo bruto | Inversión acumulada; en Sale, el terreno y el edificio van a inventario | — |
| dep_<clase> | Depreciación | mín(bruto × tasa, bruto). Edificio y equipo del edificio × factor de operación: deprecian desde que arranca el edificio y, en Sale, solo hasta el cierre | 2028: 20,904,657 |
| inv_development_cost | Costo de desarrollo acumulado (Sale) | Terreno + edificio acumulados | 0 en Rent |
| inv_cost_of_sales | Costo de inmuebles vendidos (Sale) | Costo por m² × m² vendidos ÷ rendimiento | 0 en Rent |
| inv_real_estate_inventory | Inventario inmobiliario | Costo de desarrollo − costo vendido acumulado | 0 en Rent |

### Estado de resultados

| Clave | Operación | Fórmula | Ejemplo 2029 |
|---|---|---|---|
| is_total_costs | Costos totales | Costo vendido + nómina operativa + ingeniería + costos indirectos (% del ingreso) + costos fijos del inmueble + costos directos (% del ingreso) | 23,053,238 |
| is_gross_profit | Utilidad bruta | Ingreso − costos | 53,581,341 |
| is_operating_expenses | Gastos de operación | Nómina y gastos administrativos + depreciación por clase + comisiones de renta o venta | 30,623,456 |
| is_operating_income | Utilidad de operación | Utilidad bruta − gastos | 22,957,885 |
| is_interest | Intereses | Intereses del calendario mensual del préstamo | — |
| tax_loss_* | Pérdidas fiscales | Saldo inicial + pérdida del año − pérdida amortizada | Amortiza las pérdidas de 2026–2028 |
| is_profit_sharing / is_income_tax | PTU e ISR | PTU = tasa × base gravable; ISR = tasa × (base − PTU) | — |
| is_net_income | Utilidad neta | Antes de impuestos − impuestos | 1,938,496 |

### Deuda, balance y flujo

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| debt_financing_base | Base del préstamo | Inversión del año + capital de trabajo inicial (año 1) | 2026: 184,713,550 |
| debt_drawdowns | Disposiciones | % financiado × base + monto fijo en su año | 2026: 92,356,775 |
| loan_m001… | Calendario mensual del préstamo | Saldo inicial + disposición − capital; interés = saldo × tasa ÷ 12; capital = préstamo ÷ (plazo − gracia) después de la gracia | Capital mensual: 2,704,676 |
| bs_* | Balance general | Caja, CxC (días × ingreso), inventario, activo neto, porción circulante de la deuda, CxP, capital aportado y utilidades | bs_check = 0 |
| cf_equity_contributions | Aportación automática de capital | máx(0, caja mínima − caja antes de la aportación) | 2026: 94,339,756 |
| cf_ending_cash | Caja final | Entradas − salidas. El costo de inmuebles vendidos no es salida de caja: se pagó como inversión | 1,000,000 |

### Evaluación del proyecto

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| ev_noi | NOI | Ingreso − costos − comisiones | 2029: 52,814,996 |
| ev_ebitda | EBITDA | Utilidad de operación + depreciación | 2029: 43,862,542 |
| ev_residual_value | Valor residual | Último año: NOI ÷ exit cap rate (0 en Sale) | 2036: ~982 M |
| ev_free_cash_flow | Flujo libre del proyecto | EBITDA + costo vendido − inversión − Δ capital de trabajo − impuestos + residual | 2026: −177,553,210 |
| ev_equity_cash_flow | Flujo del accionista | Flujo libre + disposiciones − capital − intereses | 2026: −94,339,756 |
| trema | TREMA | Tasa mínima + inflación promedio + prima de riesgo | 16% |
| project_irr / project_npv | TIR y VPN del proyecto | TIR(flujo libre); VPN a la TREMA | TIR 16%, VPN 8,244,573 → **Aceptar** |
| equity_irr | TIR del accionista | TIR(flujo del accionista) | 17% |
| payback_years | Recuperación | Primer año con flujo acumulado ≥ 0 | 10 años |

### Punto de equilibrio

Año de análisis: 2032. Utilidad deseada: 500,000.

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| be_price | Precio unitario | Precio del modelo en el año de análisis | 7,080.51 |
| be_fixed_costs | Costos fijos | Gastos administrativos + costos del inmueble + nómina indirecta, de ingeniería y administrativa + servicio de deuda | 74,792,003 |
| be_variable_unit_cost | Costo variable unitario | Costo de desarrollo por m² (solo Sale) + nómina directa ÷ unidades + precio × (% directo + % indirecto + % comisiones) | 417.75 |
| be_units | Unidades de equilibrio | Fijos ÷ (precio − variable) | 11,225 m² |
| be_revenue | Ingreso de equilibrio | Fijos ÷ margen de contribución % | 79,481,449 |

### Razones financieras

Razones por año, en cuatro grupos:
- **Liquidez:** circulante, prueba ácida, capital de trabajo.
- **Apalancamiento:** deuda ÷ activo, capital ÷ activo.
- **Eficiencia:** rotación de activos, días de pago y días de cobro.
- **Rentabilidad:** margen neto, margen operativo, ROA, ROE.

Además, indicadores inmobiliarios:

| Indicador | Fórmula |
|---|---|
| NOI margin | NOI ÷ ingreso |
| Yield on cost | NOI ÷ costo acumulado del proyecto |
| Valor del inmueble | NOI ÷ exit cap rate |
| LTV | Saldo del préstamo ÷ valor |
| DSCR | NOI ÷ (capital + intereses) |
| Cobertura de intereses | EBITDA ÷ intereses |
| Debt yield | NOI ÷ saldo del préstamo |

---

## Agribusiness — Huerta de aguacate

**Proyecto de ejemplo:** Huerta de aguacate Hass en el sur de Jalisco, 200 ha.
- Proyección 2025–2035. La huerta se compra y empieza a cosechar en octubre de 2025.
- Caja inicial: 1,000,000. Préstamo FIRA por el 50% de la inversión.

Operaciones propias del giro:
- Activos biológicos (NIC 41 / NIC 16).
- ISR del régimen AGAPES.
- Insumos agrícolas por hectárea.

### Resumen de inversión

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| fixed_assets_year1 | Activos fijos y biológicos del año 1 | Σ activos de Investment con año de compra = primer año (terreno, árboles, fruto en árbol, maquinaria, construcciones, vehículos, cómputo) | 195,311,807 |
| annual_payroll_year1 | Nómina anual del año 1 | Σ costo mensual × plazas × 12 | 23,463,900 |
| annual_expenses_year1 | Gastos anuales del año 1 | Σ gastos mensuales × 12 | 1,764,000 |
| annual_inputs_year1 | Insumos anuales del año 1 | Paquete de insumos por ha × hectáreas | 19,100,000 |
| working_capital | Capital de trabajo | (Nómina + gastos + insumos) × meses de cobertura ÷ 12 | 22,163,950 (6 meses) |
| total_investment | Inversión total | Activos del año 1 + capital de trabajo | **217,475,757** |
| loan_amount | Préstamo FIRA | Inversión total × % financiado | 108,737,879 |

### Activos biológicos y plantas productoras

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| bearer_plants_acquired_cost | Plantas productoras compradas | Costo de los árboles en Investment | 60,000,000 |
| development_capitalized_costs | Plantación en desarrollo: costos capitalizados | Mientras el bloque no produce: hectáreas nuevas × (costo de establecimiento + mantenimiento por ha) | 2026: 4,250,000 |
| transfer_to_bearer_plants | Traspaso a plantas productoras | El año en que el bloque empieza a producir, el saldo en desarrollo pasa a plantas productoras | 2029: 10,350,000 |
| bearer_plants_depreciation | Depreciación de plantas productoras | mín(costo × tasa, costo − depreciación acumulada) | 2025: 2,400,000; 2029: 2,814,000 |
| bearer_plants_net | Valor neto en libros | Costo − depreciación acumulada | 2025: 57,600,000 |
| fruit_tonnes_on_trees | Toneladas equivalentes en el árbol al 31 de diciembre | Cosecha comercial del siguiente ciclo × % de avance del ciclo × factor | 2025: 821 t |
| fruit_fair_value | Fruto en el árbol a valor razonable (NIC 41) | Toneladas × precio esperado × (1 − costos de venta). Va al balance como activo biológico circulante | 2025: 22,450,807 |
| fruit_fair_value_change | Cambio en el valor razonable | Valor(t) − valor(t−1). Es una utilidad que no es efectivo: se excluye del flujo y de la base gravable | 2026: +3,311,140 |

### ISR del sector agropecuario (AGAPES)

| Clave | Operación | Fórmula | Ejemplo 2025 |
|---|---|---|---|
| estimated_revenue | Ingreso | Volumen × precio (año 1 prorrateado) | 23,696,400 |
| agapes_exempt_income | Ingreso exento | Socios × 20 UMA × UMA anual | 4,127,352 |
| agapes_reduced_income_limit | Límite con reducción | mín(UMA del límite × UMA, tope por socio) × socios | 87,293,495 |
| effective_income_tax_rate | Tasa efectiva de ISR | Tasa × (1 − exento ÷ ingreso) × (1 − % reducción × mín(1, límite ÷ ingreso)). Se aplica a la utilidad gravable sin el cambio de valor razonable | **17.3%** (contra 30% normal) |

### Insumos agrícolas

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| inputs_cost_per_hectare_by_year | Paquete de insumos por ha | Σ BOM por ha × índice de precio del año | 2025: 95,500; 2026: 99,196 |
| annual_inputs_cost | Insumos del año | Paquete por ha × hectáreas (año 1 × meses activos ÷ 12) | 2025: 4,775,000 (oct–dic); 2026: 19,839,170 |

---

## Transformative Processes — Fabricante de drones

**Proyecto de ejemplo:** Empresa con datos del modelo IN3001B; el producto es un dron.
- Proyección 2025–2035. Opera desde octubre de 2025: el volumen del año 1 (16,000) es real de octubre a diciembre.
- Caja inicial: 1,000,000.

El Excel trae las fórmulas op_01 a op_26 sin resultados. Los ejemplos se calcularon con los datos del template y los comprueban las pruebas de `transformativeModel.test.js`.

### Producción y capacidad

| Clave | Operación | Fórmula | Datos | Ejemplo 2025 *(calculado)* |
|---|---|---|---|---|
| op_01 | Ingreso | Volumen(p,t) × precio(p,t) | Demand | 16,000 × 7,961.80 = 127,388,800 |
| op_02 | Órdenes de trabajo | Volumen(p,t) ÷ rendimiento de calidad(t) | Demand, Capacity | 16,000 ÷ 0.80 = 20,000 |
| op_03 | Tiempo de ciclo | Tiempo del proceso(i) ÷ operadores(i) | Capacity › Processes | 16 procesos |
| op_04 | Tiempo efectivo | Ciclo(i) ÷ eficiencia(i,t) | Capacity | Cuello de botella: 420 s |
| op_05 | Capacidad anual | 3,600 ÷ máx(tiempo efectivo) × horas por turno × turnos × líneas × días × semanas × meses. El proceso más lento manda | Capacity › calendario | 3,600 ÷ 420 × 3,600 h = **30,857** |
| op_06 | Utilización de planta | Órdenes ÷ capacidad. Arriba de 100% falta capacidad o inversión | — | 20,000 ÷ 30,857 = **64.8%** (pico 2032: 87.4%) |
| op_09 | Horas máquina | Σ tiempo efectivo × órdenes ÷ 3,600 | Capacity, Demand | — |
| op_10 | Horas de mano de obra directa | Σ (tiempo del proceso ÷ eficiencia) × órdenes ÷ 3,600 | Capacity, Demand | — |

### Materiales y overhead

| Clave | Operación | Fórmula | Datos | Ejemplo *(calculado)* |
|---|---|---|---|---|
| op_07 | Costo de material por unidad | Σ componentes (cantidad por unidad × costo ÷ rendimiento) | Bill of Materials | **6,121.03** |
| op_08 | Costo de material anual | Costo por unidad × inflación acumulada × órdenes | BOM, PREMISES | 2025: 6,121.03 × 20,000 = 122,420,600 |
| op_11 | Tasa de overhead | Monto del overhead(c,t) ÷ total de su base (horas máquina, horas MOD o unidades) | Industry › Manufacturing overhead | El template no trae montos → se usa el % de PREMISES |
| op_12 | Overhead absorbido por producto | Σ tasa × base que consume el producto | Industry | Ejemplo de prueba: electricidad 120,000 por horas máquina + materiales indirectos 50,000 por unidades = 170,000 |

### Nómina, costo y unidad

| Clave | Operación | Fórmula | Ejemplo |
|---|---|---|---|
| op_13 | Salario integrado mensual | Base × (1 + Σ % prestaciones) + base ÷ 30 × días de aguinaldo ÷ 12 + base ÷ 30 × días de vacaciones × prima ÷ 12. El ISR no se suma porque es retención | — |
| op_14 | Crecimiento salarial | Costo(t−1) × (1 + inflación + incremento real) | — |
| op_15 | Nómina anual por plaza | Costo mensual × plazas × 12 | — |
| op_16 | Clasificación de la nómina | MOD → costo de ventas. MOI e ingeniería → overhead. Administración y ventas → gastos de operación | — |
| op_17 | Costo de ventas por absorción | Material + MOD + overhead absorbido + MOI e ingeniería absorbidas + depreciación productiva absorbida | Pendiente: la depreciación productiva sigue en gastos |
| op_18 | Costo unitario de producción | Costo de ventas ÷ órdenes | Se muestra en la tab Production Operations |

### Inversión y financiamiento

| Clave | Operación | Fórmula | Ejemplo *(calculado)* |
|---|---|---|---|
| op_19 | Depreciación | Costo × cantidad × tasa de la clase, desde el año de compra, con tope al 100% del costo | — |
| op_20 | Obra civil e instalación | Maquinaria × tasa de obra civil | 35% |
| op_21 | Capital de trabajo | Gastos anuales del año 1 + nómina anual del año 1 | — |
| op_22 | Inversión total | Σ activos + obra civil + capital de trabajo | Activos: **15,770,350** |
| op_23 | Préstamo | Monto fijo + % financiado × inversión | — |
| op_24 | Pagos del préstamo | Capital mensual = préstamo ÷ plazo; interés = saldo × tasa ÷ 12. El interés va al estado de resultados y el capital solo al flujo | — |
| op_25 | Gastos anuales | Monto mensual × 12 | **5,316,000** |
| op_26 | TREMA | Tasa mínima + inflación + prima de riesgo | — |

Para revisar en el template: `asset_tax_rate` = 1.8 debería ser 0.018. Por eso la subida muestra 11 avisos de IMPAC.

---

## Manufacturing — Planta de manufactura

En este template, la hoja Operaciones no calcula: es un cuestionario cualitativo. Pregunta qué se fabrica, las etapas del proceso, las líneas y el equipo, el tipo de proceso, el control de calidad, el empaque y los cuellos de botella. Los cálculos vienen de las fórmulas de las hojas Capacity y Bill of Materials y del motor Novus (`ManufacturingModel`).

**Proyecto de ejemplo (ilustrativo):** el template se entrega vacío, así que se armó un ejemplo con números redondos. Datos:
- Una bomba hidráulica a 1,200 por unidad; 100,000 unidades vendidas en 2026.
- 2 líneas de 20 unidades por hora cada una.
- 2 turnos de 8 horas, 5 días por semana, 4 semanas por mes, 12 meses.
- Rendimiento de calidad: 95%. Maquinaria: 20,000,000.

| Origen | Operación | Fórmula | Ejemplo 2026 *(calculado)* |
|---|---|---|---|
| Capacity › installed_capacity | Capacidad instalada (bruta) | Líneas × unidades por hora × horas por turno × turnos × días × semanas × meses | 2 × 20 × 8 × 2 × 5 × 4 × 12 = 122,880 |
| Capacity › conforming_capacity | Capacidad conforme | Capacidad instalada × rendimiento de calidad | 116,736 |
| Bill of Materials | Costo de material por unidad | Σ cantidad × costo ÷ rendimiento (rendimiento vacío = 100%) | Acero 2 kg × 30 ÷ 0.98 + motor 450 + empaque 15 = 526.22 |
| Industry › machinery_installation_rate | Obra civil e instalación | Maquinaria × 35% | 7,000,000 |
| Novus › volumen | Órdenes de compra (CO) | Totales de la hoja COs, o el año base × crecimiento de la demanda | 100,000 |
| Novus › precio y costo | Precio y costo de material por año | Valor del año base × (1 + inflación) acumulada | Precio: 1,200 |
| Novus › producción | Unidades a fabricar | CO ÷ rendimiento de calidad | 105,263 |
| Novus › material | Materia prima del año | Unidades a fabricar × costo por unidad | 55,392,052 |
| — | Utilización | Unidades a fabricar ÷ capacidad instalada | 85.7% |
| Novus › ingresos | Ventas | CO × precio | 120,000,000 |
| Novus › estado de resultados | Costo de ventas | Material + MOD + materiales indirectos (% de ventas) + depreciación | — |
| Novus › préstamo | Financiamiento | Un crédito en el año 0 (activos + maquinaria + obra civil + un año de sueldos y servicios), amortizado en línea recta | — |
| Novus › evaluación | VPN y TIR | Metodología Novus, `computeNPV`, sin cambios | — |

Industry también pide parámetros de inventario y absorción: días de materia prima, de producto en proceso y de terminado; avance del producto en proceso; capacidad normal (NIF C-4); y la parte fabril de la depreciación por clase. **El motor aún no los usa:** está pendiente calcular Manufacturing a partir de las tablas Standard.

---

## Energy — Planta solar fotovoltaica

**Proyecto de ejemplo:** planta solar de 50 MWac en 5 bloques de 10 MWac (DC/AC = 1.25, 62.5 MWp).
- La operación comercial (COD) empieza en 2026.
- Contrato PPA por 108,000 MWh al año.

**Estado:** no se sube a TECBooks. Su formato tiene hojas en español (Premisas, COs, Capacidad, BOM, Depreciación., Financiamiento, Egresos, Ingresos, Estado R, Flujo, Balance, Razones), no el Standard.

### Generación

| Operación | Fórmula | Ejemplo 2026 |
|---|---|---|
| Operación comercial | 1 si año ≥ COD | 1 |
| Capacidad en operación | MWac × operación comercial | 50 MWac |
| Degradación acumulada | (1 − degradación)^(año − COD) | 1.00 |
| Generación neta anual | MWac × 8,760 h × factor de planta P50 × disponibilidad × degradación | 50 × 8,760 × 0.28 × 0.98 = **120,187 MWh** |
| Energía vendida en PPA | mín(generación, energía contratada) | 108,000 MWh |
| Energía al mercado spot | máx(0, generación − contratada) | 12,187 MWh |
| Energía contratada no cubierta (alerta) | máx(0, contratada − generación) | 0 |
| Factor de planta efectivo | Generación ÷ (MWac × 8,760) | 27.4% |

### Ingresos

| Operación | Fórmula | Ejemplo 2026 |
|---|---|---|
| Precio PPA | En el COD, el precio base; después precio(t−1) × (1 + inflación × % de indexación) | 1,700 por MWh |
| Precio spot | Precio(t−1) × (1 + inflación) | 930.60 por MWh |
| Ingreso PPA | MWh en PPA × precio PPA | 183,600,000 |
| Ingreso spot | MWh spot × precio spot | 11,341,408 |
| Ingreso total | PPA + spot | **194,941,408** |
| Ingreso promedio por MWh | Ingreso ÷ generación | 1,621.98 |

### Egresos

| Operación | Fórmula | Ejemplo 2026 |
|---|---|---|
| Índice de inflación | Índice(t−1) × (1 + inflación) | 1.03 |
| Personal de operación | Σ costo anual de las plazas de "Operación" × índice × operación comercial | 6,400,543 |
| Contrato de O&M | % de O&M × inversión en generación × índice | 9,480,488 |
| Seguros de la planta | % de seguro × inversión total × índice | 3,504,226 |
| Servicios de planta | Σ gastos mensuales de operación × 12 × índice | 6,328,080 |
| Personal y gastos de administración | Iguales, con el tipo "Administración" | 5,728,029 |
| Total de costos y gastos fijos | Σ de los anteriores | **31,441,365** |
| Costo por MWh | Cada costo ÷ generación | Operación: 261.60 por MWh |
| Precio mínimo con margen | Costo completo por MWh ÷ (1 − margen), para márgenes de 10%, 20% y 30% | — |
| Inversión inicial | Obra civil 121.75 M + generación 611.25 M + subestación 108 M + transporte 1.95 M + cómputo y SCADA 4.3 M + capital de trabajo | Activos: 847,250,000 |
| Fuentes de fondos | Deuda = % × uso de fondos; aportación de capital = el resto | — |

Para revisar en el template: Financiamiento, capital de trabajo y fuentes de fondos tienen celdas con error `#REF!`. Además, las tasas de ISR (34%), LIBOR e IMPAC están heredadas y el propio Excel pide actualizarlas.

TREMA del modelo: referencia 8% + inflación 4.3% + prima 5% = 17.3%.

---

## Operaciones comunes (todos los templates Standard)

| Operación | Fórmula | Dónde |
|---|---|---|
| Salario integrado | Base × (1 + Σ % prestaciones) + aguinaldo ÷ 12 + prima vacacional ÷ 12 (el ISR no es costo) | Employees › Total monthly cost |
| Crecimiento salarial | × (1 + inflación + incremento real) cada año | PREMISES |
| Prorrateo del año 1 | × (13 − mes de inicio) ÷ 12 | General |
| Depreciación | Línea recta. Cada compra conserva la tasa de su año de compra y se detiene al llegar al costo | PREMISES › Depreciation rates |
| Préstamo | Monto fijo + % × inversión; capital lineal después de la gracia; interés sobre saldo | Financing |
| TREMA | Tasa mínima + inflación + prima de riesgo | PREMISES › Project evaluation |
| VPN y TIR | Sobre el flujo libre del proyecto. Standard usa `Evaluation.npvProject`; Novus usa `computeNPV` (sin cambios) | `domain/statements` |
| Razones financieras | Liquidez, apalancamiento, eficiencia y rentabilidad | `financialRatios.js` |
| Conversión de moneda | Todo el dinero Standard × `currencyRate` | `feasibilityProjectCurrencyChange` |
