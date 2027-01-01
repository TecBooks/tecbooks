// Datos del modelo Human Capital (EducationModel). Fuente de verdad del texto de
// modelo_human_capital.tex/.md/.html: editar aquí y correr
//   node docs/modelos/_generador/build.mjs human-capital
export default {
  slug: 'human-capital',
  file: 'modelo_human_capital',
  title: 'Human Capital (escuela / universidad)',
  engine: 'Standard 1.0',
  intro: [
    'Qué calcula TECBooks con un Excel de la familia **Human Capital** (un campus escolar o universitario): paso por paso y en el orden del código, desde que lee las hojas hasta el VPN, la TIR y la decisión.',
    'Código: `EducationModel.js` (hereda de `StandardFamilyModel`) y los componentes `StandardInputs`, `StandardPayroll`, `StandardExpenses`, `StandardDepreciation` y `Evaluation`.',
  ],
  verification:
    'El estado de resultados, el flujo y los indicadores se comparan renglón por renglón con la hoja *Operaciones* del template (`standardFamilies.test.js`). El template no trae balance ni TIR: los calcula TECBooks con los mismos flujos, y las pruebas revisan su consistencia (el balance cuadra en 0 y su efectivo es el del flujo).',
  dynamicRule:
    'Ninguna fórmula usa una celda fija. Cada Σ recorre **todos** los renglones de su tabla (programas, puestos, gastos, inversiones, columnas de prestaciones), así que lo que agregue el usuario entra solo. Lo que no se puede calcular (una unidad de gasto desconocida, una clase sin tasa, un préstamo capturado) se reporta como *warning*.',
  notation: [
    ['t=1..T,\\ y_t', 'Año de proyección y su año calendario', 'General'],
    ['y^{op},\\ m', 'Primer año de operación y mes de inicio', 'General › `first_operating_year`, `operations_start_month`'],
    ['\\pi_t', 'Inflación', 'PREMISES › `inflation_mexico`'],
    ['\\tau^{ISR}_t,\\ \\tau^{PTU}_t', 'Tasas de ISR y PTU', 'PREMISES › `income_tax_rate`, `employee_profit_sharing_rate`'],
    ['k^{dir},k^{ind},k^{com},k^{adm}', 'Costo directo, indirecto, de venta y administrativo como % del ingreso', 'PREMISES › `direct_cost`, `indirect_cost`, `selling_expenses`, `administrative_expenses`'],
    ['d^C,\\ d^P', 'Días de cobro y de pago', 'PREMISES › `collection_days`, `payment_days`'],
    ['V_{p,t},\\ P_{p,t}', 'Matrícula (alumnos) y colegiatura neta del programa $p$', 'Demand'],
    ['b_p', 'Beca o descuento promedio del programa', 'Industry › Academic programs'],
    ['n_{j,t},\\ w_j', 'Plantilla y sueldo base mensual del puesto $j$', 'Employees'],
    ['a_{e,t}', 'Monto del renglón de gasto $e$', 'Expenses'],
    ['A_i,\\ y_i', 'Monto y año de la compra $i$', 'Investment'],
    ['D^{ex}_t,\\ AF^{ex}', 'Depreciación y valor de los activos existentes del campus', 'Industry › `existing_assets_depreciation`, `existing_fixed_assets`'],
    ['C_0', 'Efectivo inicial', 'General › initial cash'],
  ],
  steps: [
    {
      n: 0,
      title: 'Lectura del Excel',
      what: '`StandardReader` guarda todas las tablas de todas las hojas, completas, en `cbm.standard.sheets`. `standardModel` les da nombre a las secciones que el modelo usa, y `StandardInputs` es la única puerta por la que el modelo lee datos (años, consultas por key, calendario).',
      out: 'Entradas de General, PREMISES, Industry, Demand, Employees, Expenses e Investment. Si Financing trae un préstamo, se reporta un *warning*: esta familia no tiene préstamos.',
    },
    {
      n: 1,
      title: 'Calendario: factores e índices',
      what: 'Calcula qué fracción de cada año opera la escuela ($f$), qué fracción de la matrícula del año se cobra ($\\rho$, que usa la estacionalidad mensual del primer año si está capturada), el índice salarial y la regla de arrastre: un año en blanco toma el año anterior × (1 + inflación).',
      eqs: [
        'f_t=\\begin{cases}0 & y_t<y^{op}\\\\ \\frac{13-m}{12} & y_t=y^{op}\\\\ 1 & y_t>y^{op}\\end{cases}\\qquad \\rho_{y^{op}}=\\frac{\\sum_{k=m}^{12}s_k}{\\sum_{k=1}^{12}s_k}\\ \\ (\\text{sin estacionalidad: }\\rho=f)',
        '\\tilde x_t=\\begin{cases}x_t & \\text{si hay valor}\\\\ \\tilde x_{t-1}(1+\\pi_t) & \\text{si está en blanco}\\end{cases}\\qquad S_1=1,\\ \\ S_t=S_{t-1}(1+g_t)',
      ],
      notes: ['$g_t$ es el aumento salarial de PREMISES; si está en blanco, $g_t=\\pi_t+$ aumento real.'],
      out: '$f$, $\\rho$, $S$ y la regla de arrastre.',
    },
    {
      n: 2,
      title: 'Ingresos',
      what: 'Para cada programa de Demand (preparatoria, licenciatura, posgrado o los que agregue el usuario): alumnos × colegiatura neta, con la colegiatura arrastrada con inflación y prorrateada por $\\rho$. A eso se suman los otros ingresos, prorrateados por $f$.',
      eqs: ['R_t=\\sum_p V_{p,t}\\,\\tilde P_{p,t}\\,\\rho_t+f_t\\sum_o x_{o,t},\\qquad V_t=\\sum_p V_{p,t}\\ \\ (\\text{matrícula total})'],
      out: '$R$ (ingreso total) y $V$ (alumnos), que es el driver de volumen de los gastos.',
    },
    {
      n: 3,
      title: 'Becas y descuentos',
      what: 'La colegiatura de Demand ya es **neta** de becas. Para reportar cuánto se otorgó, se reconstruye la colegiatura bruta de cada programa con su beca promedio (Industry › Academic programs, buscada por nombre del programa o por key). Es solo indicador: no cambia el ingreso.',
      eqs: ['B_t=\\sum_p\\Big(\\frac{R_{p,t}}{1-b_p}-R_{p,t}\\Big)\\qquad(b_p<1)'],
      out: '$B$ (becas otorgadas), que usa el indicador de tasa de becas.',
    },
    {
      n: 4,
      title: 'Nómina',
      what: 'Para cada puesto, el costo mensual total es el sueldo base más **todas** las columnas de % de Positions (IMSS, INFONAVIT, SAR, impuesto sobre nómina y las que agregue el usuario), más aguinaldo y prima vacacional. El ISR se retiene al empleado, así que no se suma. La nómina anual se multiplica por plantilla, 12, índice salarial y $f$. Si la clasificación empieza con *Academic*, es nómina académica (costo del servicio); si no, administrativa.',
      eqs: [
        'c_j=w_j\\Big(1+\\sum_q r_{j,q}\\Big)+\\frac{w_j}{30}\\cdot\\frac{A_j}{12}+\\frac{w_j}{30}\\cdot\\frac{D_j v_j}{12},\\qquad N_{j,t}=c_j\\,n_{j,t}\\cdot12\\cdot S_t\\cdot f_t',
        'NA_t=\\sum_{j\\in\\text{Academic}}N_{j,t},\\qquad NAD_t=\\sum_{j\\notin\\text{Academic}}N_{j,t},\\qquad H_t=\\sum_j n_{j,t}',
      ],
      notes: ['$A_j$ son los días de aguinaldo, $D_j$ los días de vacaciones y $v_j$ la prima vacacional.'],
      out: '$NA$ (académica), $NAD$ (administrativa) y la plantilla $H$.',
    },
    {
      n: 5,
      title: 'Gastos de operación',
      what: 'La unidad de cada renglón de Expenses decide cómo se anualiza su monto (ya arrastrado con inflación): por mes ×12, por año, por empleado (× $H$), por alumno (× $V$) o como % del ingreso. Todos los renglones suman a un solo total de gastos de operación. Una unidad desconocida da 0 y un *warning*.',
      table: {
        head: ['Unidad', 'Monto anual $G_{e,t}$'],
        rows: [
          ['pesos por mes', '$\\tilde a\\cdot12\\cdot f_t$'],
          ['pesos por año', '$\\tilde a\\cdot f_t$'],
          ['por empleado por mes', '$\\tilde a\\cdot H_t\\cdot12\\cdot f_t$'],
          ['por unidad (alumno) por mes', '$\\tilde a\\cdot V_t\\cdot12\\cdot f_t$'],
          ['% del ingreso', '$\\tilde a\\cdot R_t$'],
        ],
      },
      eqs: ['GO_t=\\sum_e G_{e,t}'],
      out: '$GO$ (gastos de operación).',
    },
    {
      n: 6,
      title: 'Estado de resultados hasta EBITDA',
      mermaid: `flowchart LR
  R["Ingreso R"] --> CD["Costo directo = k_dir × R"]
  CD --> CS["Costo del servicio"]
  NA["Nómina académica"] --> CS
  R --> MA["Margen académico = R − CS"]
  CS --> MA
  MA --> E["EBITDA"]
  NAD["Nómina administrativa"] --> E
  GO["Gastos de operación"] --> E
  OP["Otros % del ingreso<br/>indirecto + venta + admin."] --> E`,
      what: 'El costo del servicio es el costo académico directo (% del ingreso) más la nómina académica. El margen académico es el ingreso menos ese costo. Al margen se le restan la nómina administrativa, los gastos de operación y los otros costos que PREMISES da como % del ingreso (indirecto, de venta y administrativo).',
      eqs: [
        'CD_t=k^{dir}_tR_t,\\qquad CS_t=CD_t+NA_t,\\qquad MA_t=R_t-CS_t',
        'OP_t=R_t\\,(k^{ind}_t+k^{com}_t+k^{adm}_t),\\qquad EBITDA_t=MA_t-NAD_t-GO_t-OP_t',
      ],
      out: '$CS$, $MA$ y $EBITDA$.',
    },
    {
      n: 7,
      title: 'Inversión y depreciación',
      what: 'Hay dos fuentes. La depreciación de los **activos existentes** del campus viene ya calculada por año en Industry › Supporting series. La **inversión nueva** (plan de inversión y activos fijos) se deprecia en línea recta con la tasa de su clase en su año de compra, desde ese año y hasta agotar su costo. Una clase sin tasa genera un *warning*.',
      eqs: [
        'K_t=\\sum_i A_i\\,\\mathbf{1}[y_i=y_t],\\qquad D^{new}_{i,t}=\\mathbf{1}[y_t\\ge y_i]\\min\\Big(A_i\\delta_i,\\ A_i-\\sum_{s<t}D^{new}_{i,s}\\Big)',
        'D_t=D^{ex}_t+\\sum_iD^{new}_{i,t}',
      ],
      out: '$K$ (inversión del año) y $D$ (depreciación total).',
    },
    {
      n: 8,
      title: 'PTU, ISR y superávit',
      what: 'El EBIT es el EBITDA menos la depreciación. La PTU se calcula sobre el EBIT positivo, y el ISR sobre el superávit antes de impuestos positivo. Un año con pérdida no paga impuestos, y en esta familia no hay pérdidas fiscales por amortizar (así lo hace el template).',
      eqs: [
        'EBIT_t=EBITDA_t-D_t,\\qquad PTU_t=\\tau^{PTU}_t\\max(EBIT_t,0)',
        'SAI_t=EBIT_t-PTU_t,\\qquad ISR_t=\\tau^{ISR}_t\\max(SAI_t,0),\\qquad SUP_t=SAI_t-ISR_t',
      ],
      out: '$PTU$, $ISR$ y $SUP$ (superávit del año).',
    },
    {
      n: 9,
      title: 'Capital de trabajo',
      what: 'Las cuentas por cobrar son los días de cobro del ingreso. Las cuentas por pagar son los días de pago del costo directo, los gastos de operación y los otros costos como % del ingreso. El cambio Δ es contra el año anterior, empezando en 0.',
      eqs: ['CxC_t=R_t\\frac{d^C_t}{365},\\qquad CxP_t=(CD_t+GO_t+OP_t)\\frac{d^P_t}{365}'],
      out: '$CxC$, $CxP$, $\\Delta CxC$ y $\\Delta CxP$.',
    },
    {
      n: 10,
      title: 'Flujo de efectivo',
      mermaid: `flowchart LR
  SUP["Superávit"] --> FCF["Flujo libre"]
  D["(+) Depreciación"] --> FCF
  CXC["(−) Aumento de clientes"] --> FCF
  CXP["(+) Aumento de proveedores"] --> FCF
  K["(−) Inversión"] --> FCF
  C0["Efectivo del año anterior"] --> C["Efectivo final"]
  FCF --> C
  C -->|año siguiente| C0`,
      what: 'El flujo libre es el superávit más la depreciación (no es efectivo), menos el aumento de clientes, más el aumento de proveedores, menos la inversión. El efectivo se encadena desde el efectivo inicial. No hay préstamos ni aportaciones.',
      eqs: ['FCF_t=SUP_t+D_t-\\Delta CxC_t+\\Delta CxP_t-K_t,\\qquad C_t=C_{t-1}+FCF_t'],
      out: '$FCF$ (flujo libre) y $C$ (efectivo final).',
    },
    {
      n: 11,
      title: 'Indicadores clave',
      what: 'Razones del negocio educativo por año. Si el denominador es 0, el indicador vale 0.',
      table: {
        head: ['Indicador', 'Fórmula'],
        rows: [
          ['Margen EBITDA / margen de superávit', '$EBITDA/R$, $SUP/R$'],
          ['Nómina total ÷ ingreso', '$(NA+NAD)/R$'],
          ['Tasa de becas', '$B/(B+R^{colegiaturas})$'],
          ['Alumnos por académico', '$V/H^{Academic}$'],
          ['Ingreso por alumno', '$R/V$'],
          ['Costo por alumno (antes de depreciación)', '$(CS+NAD+GO+OP)/V$'],
          ['Factor de carga promedio', '$\\sum_j c_jn_j/\\sum_j w_jn_j$'],
          ['Activo fijo neto', '$AF^{ex}+\\sum_{s\\le t}K_s-\\sum_{s\\le t}D_s$'],
        ],
      },
      out: '9 indicadores por año, entre ellos el activo fijo neto que usa el balance.',
    },
    {
      n: 12,
      title: 'Balance general (calculado por TECBooks)',
      what: 'El template no tiene balance; TECBooks lo arma con los mismos flujos. El capital inicial es el efectivo inicial más el campus existente más las compras anteriores al horizonte. El único pasivo son los proveedores, y el capital crece con el superávit. El check debe dar 0.',
      eqs: [
        'CC^0=C_0+AF^{ex}+\\sum_{y_i<y_1}A_i,\\qquad AT_t=C_t+CxC_t+AFN_t',
        'CC_t=CC^0+\\sum_{s\\le t}SUP_s,\\qquad \\text{Check}_t=AT_t-(CxP_t+CC_t)=0',
      ],
      out: 'Activo, pasivo, capital y el check.',
    },
    {
      n: 13,
      title: 'Evaluación: TREMA, VPN, TIR, recuperación y decisión',
      what: 'La misma metodología de las demás familias Standard sobre el flujo libre del proyecto (sin deuda). La TREMA es el promedio de la tasa mínima de mercado más el promedio de la inflación más el promedio de la prima de riesgo. En el VPN el primer año no se descuenta. Un campus que ya existe casi nunca tiene flujos negativos: entonces **no hay TIR** (el flujo no cambia de signo) y el modelo no da decisión, solo el VPN. Si en cambio el flujo nunca es positivo (VPN negativo), tampoco hay TIR, pero el proyecto se **rechaza**.',
      eqs: [
        'TREMA=\\overline{r^{mkt}}+\\overline{\\pi}+\\overline{\\theta},\\qquad VPN=\\sum_{t=1}^{T}\\frac{FCF_t}{(1+TREMA)^{t-1}}',
        'TIR:\\ \\sum_t\\frac{FCF_t}{(1+r^*)^t}=0,\\qquad PB=\\min\\Big\\{t-1:\\sum_{s\\le t}FCF_s\\ge0\\Big\\},\\qquad \\text{Aceptar}\\iff TIR\\ge TREMA',
      ],
      out: 'VPN, TIR (o ninguna), recuperación y decisión (sin TIR: rechazo si el VPN es negativo, ninguna si no).',
    },
  ],
  nodes: [
    { id: 'GEN', label: 'General', sub: 'años, inicio, efectivo', group: 'input', step: 0 },
    { id: 'PRE', label: 'PREMISES', sub: 'inflación, %, días, tasas', group: 'input', step: 0 },
    { id: 'IND', label: 'Industry', sub: 'becas, campus existente', group: 'input', step: 0 },
    { id: 'DEM', label: 'Demand', sub: 'alumnos, colegiatura', group: 'input', step: 0 },
    { id: 'EMP', label: 'Employees', sub: 'puestos, plantilla', group: 'input', step: 0 },
    { id: 'EXP', label: 'Expenses', sub: 'renglones, unidad', group: 'input', step: 0 },
    { id: 'INVS', label: 'Investment', sub: 'capex, activos', group: 'input', step: 0 },
    { id: 'F', label: 'f, ρ', sub: 'factores de año', group: 'calendar', step: 1 },
    { id: 'IDX', label: 'S, arrastre', sub: 'salario / inflación', group: 'calendar', step: 1 },
    { id: 'R', label: 'Ingresos', sub: 'R, alumnos V', group: 'driver', step: 2 },
    { id: 'BEC', label: 'Becas', sub: 'B (indicador)', group: 'driver', step: 3 },
    { id: 'N', label: 'Nómina', sub: 'académica / admin.', group: 'driver', step: 4 },
    { id: 'G', label: 'Gastos', sub: 'GO', group: 'driver', step: 5 },
    { id: 'D', label: 'Depreciación', sub: 'existente + nueva, K', group: 'driver', step: 7 },
    { id: 'IS', label: 'Resultados', sub: 'CS, margen, EBITDA', group: 'statement', step: 6 },
    { id: 'TX', label: 'Impuestos', sub: 'PTU, ISR, superávit', group: 'statement', step: 8 },
    { id: 'WC', label: 'Capital trabajo', sub: 'CxC, CxP', group: 'statement', step: 9 },
    { id: 'CF', label: 'Flujo efectivo', sub: 'FCF, C', group: 'statement', step: 10 },
    { id: 'BS', label: 'Balance', sub: 'check = 0', group: 'statement', step: 12 },
    { id: 'KPI', label: 'Indicadores', sub: 'por alumno, márgenes', group: 'evaluation', step: 11 },
    { id: 'TR', label: 'TREMA', sub: 'mercado + π + riesgo', group: 'evaluation', step: 13 },
    { id: 'DEC', label: 'VPN, TIR, PB', sub: 'decisión', group: 'evaluation', step: 13 },
  ],
  edges: `GEN>F DEM>F PRE>IDX DEM>R F>R IDX>R IND>BEC R>BEC EMP>N IDX>N F>N
    EXP>G R>G N>G IDX>G F>G PRE>IS R>IS N>IS G>IS INVS>D IND>D PRE>D
    IS>TX D>TX PRE>TX R>WC IS>WC G>WC PRE>WC TX>CF D>CF WC>CF GEN>CF
    IS>KPI N>KPI BEC>KPI R>KPI D>KPI IND>KPI CF>BS WC>BS KPI>BS TX>BS IND>BS GEN>BS
    PRE>TR CF>DEC TR>DEC`,
  causal: [
    '**Matrícula × colegiatura → todo.** El ingreso mueve el costo directo, los otros % del ingreso, los gastos por alumno y las cuentas por cobrar. Casi todo el estado de resultados escala con $V\\cdot P$.',
    '**Clasificación del puesto → margen académico.** Un puesto *Academic* va al costo del servicio y baja el margen académico; uno administrativo baja el EBITDA, pero no el margen. El EBITDA es el mismo en ambos casos.',
    '**Becas → solo indicador.** La colegiatura capturada ya es neta: cambiar la beca promedio no cambia el ingreso, solo la tasa de becas reportada.',
    '**Campus existente → TIR.** Sin una gran inversión inicial el flujo no cambia de signo: no hay TIR ni decisión, y el VPN es el dato útil.',
  ],
  example: {
    title: 'template Human Capital (3 programas)',
    intro: 'Archivo `human_capital.xlsx`: horizonte 2026–2036, opera desde enero de 2026, con 3 programas (preparatoria, licenciatura y posgrado), 16 puestos, 19 gastos y 5 renglones de inversión.',
    rows: [
      ['Ingreso 2026 → 2036', '1,326,163,778 → 2,502,021,055'],
      ['Costo del servicio 2026', '644,189,027'],
      ['Margen académico 2026', '681,974,751'],
      ['EBITDA 2026', '259,804,671'],
      ['Depreciación 2026 (existente + nueva)', '117,427,500'],
      ['Superávit 2026 → 2036', '142,377,171 → 490,183,949'],
      ['Flujo libre 2026 / 2027', '1,279,627 / 66,373,101'],
      ['Efectivo final 2026 (inicial 300 M)', '301,279,627'],
      ['Flujo libre acumulado 2036', '3,172,488,659'],
      ['Check del balance, todos los años', '0'],
      ['TREMA', '3.54 %'],
      ['VPN del proyecto', '2,512,450,249'],
      ['TIR', 'no existe (el flujo nunca es negativo)'],
      ['Recuperación', '0 años'],
    ],
    decision: 'Sin decisión: no hay TIR (el VPN es positivo)',
    reading: 'El campus ya existe y opera desde el primer año, así que el flujo libre es positivo siempre: el proyecto se recupera en el año 0 y la TIR no está definida. Por eso el modelo no da Aceptar/Rechazar; lo que hay que leer es el VPN, que es positivo.',
  },
}
