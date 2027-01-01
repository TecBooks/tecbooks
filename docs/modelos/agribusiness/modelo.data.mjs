// Datos del modelo Agribusiness (AgribusinessModel). Fuente de verdad del texto de
// modelo_agribusiness.tex/.md/.html: editar aquí y correr
//   node docs/modelos/_generador/build.mjs agribusiness
export default {
  slug: 'agribusiness',
  file: 'modelo_agribusiness',
  title: 'Agribusiness (huerto frutícola)',
  engine: 'Standard 1.0',
  intro: [
    'Qué calcula TECBooks con un Excel de la familia **Agribusiness** (un huerto, por ejemplo de aguacate Hass): paso por paso y en el orden del código, desde que lee las hojas hasta la decisión **Aceptar / Rechazar**.',
    'La familia tiene operaciones propias: **plantas productoras** a costo (NIC 16), **fruto en el árbol** a valor razonable (NIC 41), el **ISR del régimen AGAPES** e **insumos agrícolas** por hectárea.',
    'Código: `AgribusinessModel.js` (hereda de `StandardFamilyModel`) y los componentes `StandardInputs`, `StandardPayroll`, `StandardExpenses`, `StandardDepreciation`, `StandardLoan` y `Evaluation`.',
  ],
  verification:
    'Las operaciones propias del template (resumen de inversión, activos biológicos, ISR AGAPES e insumos) se comparan renglón por renglón con su hoja *Operaciones* (`standardFamilies.test.js`). El template no trae estado de resultados, flujo, balance ni TIR: los calcula TECBooks con las operaciones Standard, y las pruebas revisan su consistencia (el balance cuadra en 0, su efectivo es el del flujo y el capital crece con la utilidad más las aportaciones).',
  dynamicRule:
    'Ninguna fórmula usa una celda fija. Cada Σ recorre **todos** los renglones de su tabla (puestos, gastos, inversiones, activos fijos, columnas de prestaciones), así que lo que agregue el usuario entra solo. Las plantas productoras se reconocen por su clase de activo (*bearer*), no por su posición. Lo que no se puede calcular se reporta como *warning*.',
  notation: [
    ['t=1..T,\\ y_t', 'Año de proyección y su año calendario', 'General'],
    ['y^{op},\\ m', 'Primer año de operación y mes de inicio (el huerto arranca en octubre)', 'General › `first_operating_year`, `operations_start_month`'],
    ['\\pi_t,\\ I_t', 'Inflación e índice de inflación ($I_1=1$)', 'PREMISES › `inflation_mexico`'],
    ['s_k', 'Estacionalidad mensual de la cosecha', 'Demand › Monthly seasonality'],
    ['V_t,\\ P_t', 'Toneladas vendidas y precio por tonelada', 'Demand'],
    ['c^{ins},\\ ha_t', 'Paquete de insumos por hectárea (año 1) y hectáreas en producción', 'BOM › `inputs_cost_per_hectare`, Capacity › `hectares_for_input_costing`'],
    ['\\delta^{pp}_t', 'Tasa de depreciación de las plantas productoras', 'PREMISES › Depreciation rates (clase *bearer*)'],
    ['g^{fr},\\ \\sigma_t,\\ \\gamma', 'Grado de desarrollo del fruto, parte de la próxima cosecha en el árbol, costos de venta', 'Industry › `fruit_development_degree`, `share_of_next_harvest_on_trees`, `costs_to_sell`'],
    ['M,\\ UMA_t', 'Socios AGAPES y valor anual de la UMA', 'Industry › `agapes_members`, `uma_annual_value`'],
    ['u^{ex},\\ u^{red},\\ \\bar u,\\ \\rho^{red}', 'UMAs exentas por socio, UMAs con reducción por socio, tope de UMAs y reducción del impuesto', 'Industry › `agapes_exempt_uma_per_member`, `agapes_reduced_uma_per_member`, `agapes_reduced_uma_cap`, `agapes_tax_reduction`'],
    ['\\mu', 'Meses de capital de trabajo', 'Industry › `working_capital_months`'],
    ['\\tau^{ISR}_t,\\ \\tau^{PTU}_t', 'Tasas de ISR y PTU', 'PREMISES'],
    ['k^{ind},\\ k^{com}', 'Costo indirecto de campo y gasto de venta como % del ingreso', 'PREMISES › `indirect_cost`, `selling_expenses`'],
    ['d^C,\\ d^P', 'Días de cobro y de pago', 'PREMISES'],
    ['C_0', 'Efectivo inicial', 'General'],
  ],
  steps: [
    {
      n: 0,
      title: 'Lectura del Excel',
      what: '`StandardReader` guarda todas las tablas de todas las hojas, completas, en `cbm.standard.sheets`. `StandardInputs` es la única puerta por la que el modelo lee datos.',
      out: 'Entradas de General, PREMISES, Industry, Demand, Capacity, BOM, Employees, Expenses, Investment y Financing.',
    },
    {
      n: 1,
      title: 'Calendario: factores e índices',
      what: 'El huerto empieza en un mes del año (octubre en el template), así que el primer año se prorratea. La nómina y los gastos usan $f$ (meses en operación). La cosecha usa $\\rho$: la parte de la estacionalidad mensual que cae desde el mes de inicio. También se calculan el índice de inflación $I$, el índice salarial $S$ y la regla de arrastre (un año en blanco toma el anterior × (1 + inflación)).',
      eqs: [
        'f_{y^{op}}=\\frac{13-m}{12},\\qquad \\rho_{y^{op}}=\\frac{\\sum_{k=m}^{12}s_k}{\\sum_{k=1}^{12}s_k},\\qquad f_t=\\rho_t=1\\ \\ (y_t>y^{op})',
        'I_1=1,\\ I_t=I_{t-1}(1+\\pi_t);\\qquad S_1=1,\\ S_t=S_{t-1}(1+g_t)',
      ],
      out: '$f$, $\\rho$, $I$, $S$ y la regla de arrastre.',
    },
    {
      n: 2,
      title: 'Ingresos',
      what: 'Toneladas vendidas × precio por tonelada, con el precio arrastrado con inflación y el primer año prorrateado por la estacionalidad. Este mismo ingreso es la base del ISR AGAPES.',
      eqs: ['R_t=\\sum_p V_{p,t}\\,\\tilde P_{p,t}\\,\\rho_t'],
      out: '$R$ (ingreso) y $V$ (toneladas).',
    },
    {
      n: 3,
      title: 'Insumos agrícolas',
      what: 'El paquete de insumos por hectárea (fertilizantes, agroquímicos, riego) del año 1 se actualiza con el índice de inflación y se multiplica por las hectáreas en producción de cada año, con el primer año prorrateado. Es el costo directo del huerto.',
      eqs: ['c^{ins}_t=c^{ins}\\,I_t,\\qquad INS_t=c^{ins}_t\\cdot ha_t\\cdot f_t'],
      out: '$INS$ (insumos del año) y el costo por hectárea.',
    },
    {
      n: 4,
      title: 'Nómina',
      what: 'El costo mensual total de cada puesto es el sueldo base más **todas** las columnas de % de Positions, más aguinaldo y prima vacacional (el ISR retenido no se suma). Se anualiza × plantilla × 12 × $S$ × $f$ y se agrupa por la clasificación del puesto.',
      eqs: [
        'c_j=w_j\\Big(1+\\sum_q r_{j,q}\\Big)+\\frac{w_j}{30}\\cdot\\frac{A_j}{12}+\\frac{w_j}{30}\\cdot\\frac{D_jv_j}{12},\\qquad N_{j,t}=c_j\\,n_{j,t}\\cdot12\\cdot S_t\\cdot f_t',
      ],
      notes: ['Clasificación Direct → $DL$ (mano de obra directa), Indirect → $IL$, Engineering → $EN$, cualquier otra → $NAV$ (administración y ventas). $H_t=\\sum_j n_{j,t}$.'],
      out: '$DL$, $IL$, $EN$, $NAV$ y la plantilla $H$.',
    },
    {
      n: 5,
      title: 'Gastos de operación',
      what: 'La unidad de cada renglón de Expenses decide cómo se anualiza (por mes ×12, por año, por empleado × $H$, por tonelada × $V$ o % del ingreso), con el primer año prorrateado. Todos suman a un solo total. Una unidad desconocida da 0 y un *warning*.',
      eqs: ['GO_t=\\sum_e G_{e,t}'],
      out: '$GO$ (gastos de operación).',
    },
    {
      n: 6,
      title: 'Plantas productoras (NIC 16)',
      mermaid: `flowchart LR
  CAPEX["Capex de clase bearer<br/>(nueva plantación)"] --> PD["Plantación en desarrollo<br/>(se acumula, no se deprecia)"]
  PD --> Q{"¿Primer año con<br/>productive share mayor que 0?"}
  Q -->|sí| TR["Transferencia completa"]
  Q -->|no| PD
  ADQ["Activos fijos bearer<br/>adquiridos"] --> PP["Plantas productoras a costo"]
  TR --> PP
  PP --> DEP["Depreciación = costo × tasa bearer"]
  DEP --> NET["Valor neto"]
  PP --> NET`,
      what: 'Las plantas productoras (los árboles) son un activo fijo a costo, separado de los demás. Su costo es lo **adquirido** (activos fijos de clase *bearer* comprados hasta ese año) más lo **transferido** desde la plantación en desarrollo. La nueva plantación acumula su inversión (renglones de capex de clase *bearer*) y se transfiere completa en el primer año en que empieza a producir (Industry › `new_planting_productive_share` > 0). Se deprecia con la tasa de su clase sobre el costo de cada año.',
      eqs: [
        'PD_t=\\sum_{s\\le t}K^{pp}_s-\\sum_{s\\le t}TR_s,\\qquad TR_t=\\mathbf{1}[t=t^{prod}]\\sum_{s\\le t}K^{pp}_s',
        'PP_t=ADQ_t+\\sum_{s\\le t}TR_s,\\qquad D^{pp}_t=PP_t\\,\\delta^{pp}_t,\\qquad PPN_t=PP_t-\\sum_{s\\le t}D^{pp}_s',
      ],
      out: 'Costo, depreciación y valor neto de las plantas productoras, y el saldo de la plantación en desarrollo $PD$.',
    },
    {
      n: 7,
      title: 'Fruto en el árbol (NIC 41)',
      mermaid: `flowchart LR
  V["Cosecha del año siguiente"] --> TON["Toneladas en el árbol al 31 dic"]
  G["Grado de desarrollo"] --> TON
  S["Parte de la cosecha en el árbol"] --> TON
  P["Precio del año siguiente"] --> VR["Valor razonable"]
  TON --> VR
  CV["(1 − costos de venta)"] --> VR
  VR --> DVR["Cambio del año"]
  DVR --> UAI["Utilidad antes de impuestos"]
  DVR -.->|se resta| BG["Base gravable y flujo"]`,
      what: 'Al 31 de diciembre, parte de la próxima cosecha ya está en el árbol: es un activo biológico a valor razonable menos costos de venta. Se valúa con la cosecha del año siguiente (el último año, la del mismo año), el grado de desarrollo del fruto, la parte de esa cosecha que ya está en el árbol y el precio esperado. El **cambio** en ese valor es una ganancia o pérdida que no es efectivo.',
      eqs: [
        'Q_t=V_{t+1}\\ \\ (Q_T=V_T),\\qquad TON_t=Q_t\\,g^{fr}\\,\\sigma_t,\\qquad \\hat P_t=\\tilde P_{t+1}\\ \\ (\\hat P_T=\\tilde P_T(1+\\pi_T))',
        'VR_t=TON_t\\,\\hat P_t\\,(1-\\gamma),\\qquad \\Delta VR_t=VR_t-VR_{t-1}\\ \\ (\\Delta VR_1=0)',
      ],
      out: '$VR$ (valor razonable del fruto) y $\\Delta VR$ (cambio del año).',
    },
    {
      n: 8,
      title: 'Otros activos fijos y depreciación',
      what: 'El resto de los activos (plan de inversión y lista de activos fijos, **sin** las plantas productoras) se deprecia en línea recta con la tasa de su clase en su año de compra, desde ese año y hasta agotar su costo. Una clase sin tasa genera un *warning*.',
      eqs: [
        'D^{AF}_{i,t}=\\mathbf{1}[y_t\\ge y_i]\\min\\Big(A_i\\delta_i,\\ A_i-\\sum_{s<t}D^{AF}_{i,s}\\Big),\\qquad D_t=\\sum_iD^{AF}_{i,t}+D^{pp}_t',
      ],
      out: '$D^{AF}$, la inversión $K^{AF}$ y la depreciación total $D$.',
    },
    {
      n: 9,
      title: 'Resumen de inversión (template)',
      what: 'Lo que hay que invertir para arrancar: los activos del año 1 más un capital de trabajo de $\\mu$ meses de nómina, gastos mensuales e insumos del primer año completo (sin prorrateo). El préstamo financia un % de ese total más un monto fijo.',
      eqs: [
        'AF_1=\\sum_{y_i=y_1}A_i,\\qquad CT=\\frac{\\mu}{12}\\Big(\\underbrace{12\\sum_jc_jn_{j,1}}_{\\text{nómina}}+\\underbrace{12\\sum_{e\\,\\in\\,\\text{mensuales}}a_{e,1}}_{\\text{gastos}}+\\underbrace{c^{ins}ha_1}_{\\text{insumos}}\\Big)',
        'INV^{tot}=AF_1+CT,\\qquad PRE=F+\\phi\\,INV^{tot}',
      ],
      out: 'Inversión total, capital de trabajo y monto del préstamo $PRE$.',
    },
    {
      n: 10,
      title: 'Préstamo',
      what: 'Se dispone completo en su año de disposición (o en el primer año). La tasa es fija: base del año 1 más el spread. Después de la gracia se paga un principal mensual igual; el interés mensual se calcula sobre el saldo más la disposición del mes.',
      eqs: [
        'p=\\frac{PRE}{M-g};\\quad Int_k=(Bal_{k-1}+DR_k)\\frac{i}{12};\\quad Prin_k=\\mathbf{1}[k>g]\\min(p,\\ Bal_{k-1}+DR_k)',
      ],
      out: '$DR$ (disposición), $I^{fin}$ (intereses), $Pr$ (principal) y $L$ (saldo).',
    },
    {
      n: 11,
      title: 'ISR del régimen AGAPES',
      mermaid: `flowchart LR
  M["Socios"] --> EX["Ingreso exento<br/>UMAs × socios × UMA"]
  M --> LIM["Límite con reducción<br/>min(UMAs × socios, tope) × UMA"]
  R["Ingreso R"] --> SH1["Parte gravable<br/>(R − exento) ÷ R"]
  EX --> SH1
  R --> SH2["Parte reducida<br/>min(límite, R) ÷ R"]
  LIM --> SH2
  ISR["Tasa ISR"] --> TEF["Tasa efectiva"]
  SH1 --> TEF
  SH2 --> TEF
  RED["Reducción del impuesto"] --> TEF`,
      what: 'El régimen de actividades agrícolas exenta un ingreso por socio (en UMAs) y reduce el impuesto sobre el ingreso que queda bajo un límite. El resultado es una **tasa efectiva** que se aplica a la utilidad gravable.',
      eqs: [
        'EX_t=u^{ex}\\,M\\,UMA_t,\\qquad LIM_t=\\min(u^{red}M,\\ \\bar u)\\,UMA_t',
        '\\tau^{ef}_t=\\tau^{ISR}_t\\Big(1-\\rho^{red}\\frac{\\min(LIM_t,R_t)}{R_t}\\Big)\\frac{\\max(R_t-EX_t,0)}{R_t}\\qquad(\\tau^{ef}_t=0\\ \\text{si}\\ R_t\\le0)',
      ],
      out: '$\\tau^{ef}$ (tasa efectiva de ISR) por año.',
    },
    {
      n: 12,
      title: 'Estado de resultados',
      what: 'El costo de ventas son los insumos, la nómina de campo y el costo indirecto de campo (% del ingreso). El EBITDA descuenta además la nómina de administración y ventas, los gastos y el gasto de venta. El cambio en el valor razonable del fruto entra a la utilidad antes de impuestos, pero **no** a la base gravable. La PTU y el ISR (a la tasa efectiva AGAPES) se calculan sobre la base gravable positiva.',
      eqs: [
        'CV_t=INS_t+DL_t+IL_t+EN_t+k^{ind}_tR_t,\\qquad EBITDA_t=R_t-CV_t-NAV_t-GO_t-k^{com}_tR_t',
        'UAI_t=EBITDA_t-D_t+\\Delta VR_t-I^{fin}_t,\\qquad BG_t=\\max(UAI_t-\\Delta VR_t,0)',
        'PTU_t=\\tau^{PTU}_tBG_t,\\qquad ISR_t=\\tau^{ef}_tBG_t,\\qquad NI_t=UAI_t-PTU_t-ISR_t',
      ],
      out: '$CV$, $EBITDA$, $UAI$, impuestos y $NI$ (utilidad neta).',
    },
    {
      n: 13,
      title: 'Capital de trabajo',
      what: 'Las cuentas por cobrar son los días de cobro del ingreso; las cuentas por pagar, los días de pago de los insumos y los gastos de operación.',
      eqs: ['CxC_t=R_t\\frac{d^C_t}{365},\\qquad CxP_t=(INS_t+GO_t)\\frac{d^P_t}{365}'],
      out: '$CxC$, $CxP$ y sus cambios.',
    },
    {
      n: 14,
      title: 'Flujo de efectivo',
      what: 'Método indirecto: utilidad neta + depreciación − cambio en valor razonable (no es efectivo) ± capital de trabajo − inversión + préstamo − principal + aportaciones de capital. La inversión suma los otros activos, la plantación en desarrollo y las compras de plantas productoras dentro del horizonte (las compradas antes ya están en el balance inicial).',
      eqs: [
        'K_t=K^{AF}_t+K^{pp}_t+\\big(ADQ_t-ADQ_{t-1}\\big)\\qquad(ADQ_0=\\text{plantas compradas antes del horizonte})',
        'FN_t=NI_t+D_t-\\Delta VR_t-\\Delta CxC_t+\\Delta CxP_t-K_t+DR_t-Pr_t+E_t,\\qquad C_t=C_{t-1}+FN_t',
      ],
      out: '$FN$ (flujo neto) y $C$ (efectivo final).',
    },
    {
      n: 15,
      title: 'Balance general (calculado por TECBooks)',
      what: 'El capital inicial es lo que el huerto ya tiene antes del año 1: efectivo inicial, activos comprados antes del horizonte, plantas productoras ya adquiridas y el fruto que ya está en el árbol. El activo suma efectivo, clientes, fruto a valor razonable, activo fijo neto, plantas productoras netas y plantación en desarrollo. El check debe dar 0.',
      eqs: [
        'CC^0=C_0+\\sum_{y_i<y_1}A_i+ADQ_0+VR_1,\\qquad AT_t=C_t+CxC_t+VR_t+AFN_t+PPN_t+PD_t',
        'PT_t=CxP_t+L_t,\\qquad CC_t=CC^0+\\sum_{s\\le t}E_s+\\sum_{s\\le t}NI_s,\\qquad \\text{Check}_t=AT_t-(PT_t+CC_t)=0',
      ],
      out: 'Activo, pasivo, capital y el check.',
    },
    {
      n: 16,
      title: 'Evaluación: TREMA, VPN, TIR, recuperación y decisión',
      what: 'El flujo libre del proyecto (sin deuda) es el EBITDA menos impuestos y menos inversión, ± capital de trabajo. No incluye el cambio en valor razonable ni el préstamo. La TREMA es el promedio de la tasa mínima de mercado más el promedio de la inflación más el promedio de la prima de riesgo. En el VPN el primer año no se descuenta. Se acepta si TIR ≥ TREMA.',
      eqs: [
        'FCF_t=EBITDA_t-PTU_t-ISR_t-K_t-\\Delta CxC_t+\\Delta CxP_t',
        'TREMA=\\overline{r^{mkt}}+\\overline{\\pi}+\\overline{\\theta},\\qquad VPN=\\sum_{t=1}^{T}\\frac{FCF_t}{(1+TREMA)^{t-1}},\\qquad \\text{Aceptar}\\iff TIR\\ge TREMA',
      ],
      out: 'VPN, TIR, recuperación y decisión.',
    },
  ],
  nodes: [
    { id: 'GEN', label: 'General', sub: 'años, mes de inicio', group: 'input', step: 0 },
    { id: 'PRE', label: 'PREMISES', sub: 'inflación, %, tasas', group: 'input', step: 0 },
    { id: 'IND', label: 'Industry', sub: 'AGAPES, NIC 41, CT', group: 'input', step: 0 },
    { id: 'DEM', label: 'Demand', sub: 'toneladas, precio', group: 'input', step: 0 },
    { id: 'CAP', label: 'Capacity', sub: 'hectáreas', group: 'input', step: 0 },
    { id: 'BOM', label: 'BOM', sub: 'insumos por ha', group: 'input', step: 0 },
    { id: 'EMP', label: 'Employees', sub: 'puestos, plantilla', group: 'input', step: 0 },
    { id: 'EXP', label: 'Expenses', sub: 'renglones, unidad', group: 'input', step: 0 },
    { id: 'INVS', label: 'Investment', sub: 'capex, activos, bearer', group: 'input', step: 0 },
    { id: 'FIN', label: 'Financing', sub: 'préstamo, aportes', group: 'input', step: 0 },
    { id: 'F', label: 'f, ρ', sub: 'prorrateo año 1', group: 'calendar', step: 1 },
    { id: 'IDX', label: 'I, S', sub: 'inflación / salario', group: 'calendar', step: 1 },
    { id: 'R', label: 'Ingresos', sub: 'R, toneladas', group: 'driver', step: 2 },
    { id: 'INS', label: 'Insumos', sub: 'paquete × ha', group: 'driver', step: 3 },
    { id: 'N', label: 'Nómina', sub: 'campo / admin.', group: 'driver', step: 4 },
    { id: 'G', label: 'Gastos', sub: 'GO', group: 'driver', step: 5 },
    { id: 'PP', label: 'Plantas (NIC 16)', sub: 'costo, dep., desarrollo', group: 'driver', step: 6 },
    { id: 'FR', label: 'Fruto (NIC 41)', sub: 'VR, ΔVR', group: 'driver', step: 7 },
    { id: 'D', label: 'Otros activos', sub: 'D, K', group: 'driver', step: 8 },
    { id: 'SUM', label: 'Resumen inversión', sub: 'CT, total, préstamo', group: 'driver', step: 9 },
    { id: 'L', label: 'Préstamo', sub: 'DR, I, Pr, L', group: 'driver', step: 10 },
    { id: 'AG', label: 'ISR AGAPES', sub: 'tasa efectiva', group: 'driver', step: 11 },
    { id: 'IS', label: 'Resultados', sub: 'EBITDA, UAI, NI', group: 'statement', step: 12 },
    { id: 'WC', label: 'Capital trabajo', sub: 'CxC, CxP', group: 'statement', step: 13 },
    { id: 'CF', label: 'Flujo efectivo', sub: 'FN, C', group: 'statement', step: 14 },
    { id: 'BS', label: 'Balance', sub: 'check = 0', group: 'statement', step: 15 },
    { id: 'FCF', label: 'Flujo libre', sub: 'sin deuda', group: 'evaluation', step: 16 },
    { id: 'TR', label: 'TREMA', sub: 'mercado + π + riesgo', group: 'evaluation', step: 16 },
    { id: 'DEC', label: 'VPN, TIR, PB', sub: 'decisión', group: 'evaluation', step: 16 },
  ],
  edges: `GEN>F DEM>F PRE>IDX DEM>R F>R IDX>R BOM>INS CAP>INS IDX>INS F>INS EMP>N IDX>N F>N
    EXP>G R>G N>G IDX>G F>G INVS>PP IND>PP PRE>PP DEM>FR IND>FR IDX>FR INVS>D PRE>D
    INVS>SUM N>SUM EXP>SUM INS>SUM IND>SUM FIN>SUM SUM>L FIN>L PRE>L IND>AG R>AG PRE>AG
    R>IS INS>IS N>IS G>IS PRE>IS D>IS PP>IS FR>IS L>IS AG>IS R>WC INS>WC G>WC PRE>WC
    IS>CF D>CF PP>CF FR>CF WC>CF L>CF FIN>CF GEN>CF CF>BS WC>BS FR>BS D>BS PP>BS L>BS IS>BS
    IS>FCF WC>FCF D>FCF PP>FCF PRE>TR FCF>DEC TR>DEC`,
  causal: [
    '**Precio × toneladas → ingreso, ISR y valor del fruto.** El precio del año siguiente también mueve el valor razonable del fruto en el árbol, así que un alza de precio sube la utilidad dos veces: por la venta y por la revaluación.',
    '**Ingreso vs. exento AGAPES → impuestos.** Mientras el ingreso quede bajo el exento por socio, la tasa efectiva es 0 y el proyecto no paga ISR. Pasar el exento cambia mucho el flujo.',
    '**Valor razonable → utilidad, pero no efectivo.** $\\Delta VR$ sube la utilidad, se resta en el flujo y no está en la base gravable ni en el flujo libre: no cambia la TIR.',
    '**Nueva plantación → plantas productoras.** La inversión en plantación se capitaliza sin depreciarse hasta el año en que produce; ese año se transfiere completa a plantas productoras y empieza su depreciación.',
  ],
  example: {
    title: 'template Agribusiness (aguacate Hass)',
    intro: 'Archivo `agribusiness.xlsx`: horizonte 2025–2035, el huerto opera desde octubre de 2025, con 25 puestos, 18 gastos, 1 renglón de inversión y 27 activos fijos.',
    rows: [
      ['Activos del año 1', '195,311,807'],
      ['Capital de trabajo (nómina 23.46 M + gastos 1.76 M + insumos 19.10 M, en meses)', '22,163,950'],
      ['Inversión total / préstamo (50 %)', '217,475,757 / 108,737,879'],
      ['Ingreso 2025 (octubre–diciembre) / 2026 / 2035', '23,696,400 / 66,807,938 / 126,184,960'],
      ['Insumos 2025 / 2026', '4,775,000 / 19,839,170'],
      ['Plantas productoras a costo 2025 → 2029 (transferencia de 10.35 M)', '60,000,000 → 70,350,000'],
      ['Cambio en valor razonable del fruto 2026', '3,311,140'],
      ['Tasa efectiva ISR AGAPES, todos los años', '0 % (ingreso dentro del exento)'],
      ['Intereses 2025', '11,417,477'],
      ['Utilidad neta 2025 → 2035', '−9,535,772 → 32,923,816'],
      ['Flujo libre 2025 / acumulado 2034', '−183,079,002 / 18,945,242'],
      ['Check del balance, todos los años', '0'],
      ['TREMA', '19.85 %'],
      ['TIR / VPN del proyecto', '4.28 % / −97,103,577'],
      ['Recuperación', '9 años'],
    ],
    decision: 'Rechazar (4.28 % < 19.85 %)',
    reading: 'La inversión inicial (183 M de flujo negativo en 2025) se recupera hasta 2034. El flujo positivo de los años siguientes no alcanza a pagar una TREMA de casi 20 %, así que el VPN es negativo y el proyecto se rechaza, aunque no paga ISR gracias al régimen AGAPES.',
  },
}
