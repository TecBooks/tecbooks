// Datos del modelo Transformative Processes (TransformativeModel extends
// ManufacturingModel). Fuente de verdad del texto de modelo_transformative.tex/.md/.html:
// editar aquí y correr  node docs/modelos/_generador/build.mjs transformative
export default {
  slug: 'transformative',
  file: 'modelo_transformative',
  title: 'Transformative Processes (procesos de transformación)',
  engine: 'Standard 1.0 sobre el motor Novus',
  intro: [
    'Qué calcula TECBooks con un Excel de **Transformative Processes** (una planta que transforma materiales en uno o varios productos, con una ruta de procesos): paso por paso y en el orden del código, desde que lee las hojas hasta la decisión **Aceptar / Rechazar**.',
    '`TransformativeModel` **hereda** de `ManufacturingModel`: usa los mismos estados financieros y la misma evaluación del motor Novus, y cambia solo tres *hooks* leyendo las tablas Standard del archivo (producción, % de obra civil y materiales indirectos). Además agrega sus operaciones propias, que se ven en la pestaña *Production Operations*: ruta de producción, gastos indirectos de fabricación y costo unitario. Los pasos heredados se resumen aquí; el detalle está en el documento de Manufacturing.',
    'Código: `TransformativeModel.js`, `processRouting.js`, `StandardInputs` y lo heredado de `ManufacturingModel.js`.',
  ],
  verification:
    'La hoja *Operaciones* del template trae las fórmulas, pero no resultados guardados. `transformativeModel.test.js` comprueba el modelo contra los datos de ejemplo que el propio template declara (notas de Investment, Expenses y BOM) y contra las fórmulas de Operaciones resueltas a mano.',
  dynamicRule:
    'Ninguna fórmula usa una celda fija. Productos, componentes de la BOM, procesos, renglones del calendario de planta y partidas de gastos indirectos se leen por key o etiqueta, y las sumas recorren **todos** los que tenga la tabla. Lo que no se puede usar (calendario vacío, proceso sin tiempos, producto sin componentes, base de asignación desconocida, ruta por producto) se reporta como *warning*.',
  notation: [
    ['t,\\ y_t', 'Índice del año (0 = primer año) y su año calendario', 'General'],
    ['\\pi_t,\\ I_t', 'Inflación e índice de inflación acumulado ($I_0=1$)', 'PREMISES › `inflation_mexico`'],
    ['V_{p,t},\\ P_{p,t}', 'Volumen y precio del producto $p$', 'Demand'],
    ['q^{bom}_{p,k},\\ c_{p,k},\\ \\eta_{p,k}', 'Cantidad por unidad, costo unitario y rendimiento del componente $k$', 'Bill of Materials'],
    ['q_t', 'Rendimiento de calidad', 'Capacity › `quality_yield`'],
    ['h,\\ s,\\ \\ell,\\ dw,\\ wm,\\ my', 'Horas por turno, turnos por día, líneas, días por semana, semanas por mes, meses por año', 'Capacity › Installed capacity'],
    ['\\tau_r,\\ o_r,\\ e_{r,t}', 'Tiempo del proceso $r$ (segundos), operadores y eficiencia', 'Capacity › Processes, Annual data by process'],
    ['GIF_{o,t}', 'Monto de la partida $o$ de gastos indirectos de fabricación', 'Industry › Manufacturing overhead'],
    ['\\text{base}_o', 'Base de asignación: horas máquina, horas de mano de obra o unidades', 'Industry › Overhead allocation bases'],
    ['\\omega', 'Obra civil e instalación como % de la maquinaria', 'Industry › `civil_works_and_installation`'],
    ['TC', 'Tipo de cambio de los montos Standard', 'General › currency rate'],
  ],
  steps: [
    {
      n: 0,
      title: 'Lectura del Excel',
      what: '`StandardReader` guarda todas las tablas del archivo en `cbm.standard.sheets` y `novusFields.js` llena con ellas los campos Novus (empleados, servicios, activos, premisas), así que los estados heredados de Manufacturing funcionan sin cambios. Los *hooks* de esta familia leen directamente las tablas Standard. Todos los montos Standard se multiplican por el tipo de cambio $TC$.',
      out: 'El CBM Novus más las tablas Standard (Demand, BOM, Capacity, Industry).',
    },
    {
      n: 1,
      title: 'Inflación',
      what: 'Los *hooks* usan el índice de inflación acumulado de las tablas Standard. Los pasos heredados usan la inflación del motor Novus (encadenada para servicios y $(1+\\pi_t)^t$ para la nómina).',
      eqs: ['I_0=1,\\qquad I_t=I_{t-1}(1+\\pi_t)'],
      out: '$I_t$.',
    },
    {
      n: 2,
      title: 'Producción (hook): unidades, precio, costo de material y rendimiento',
      what: 'Las unidades del año son la suma de los volúmenes de Demand; si un año no tiene volumen capturado, se usa la proyección Novus. Con varios productos, el precio y el costo de material son el **promedio ponderado** por la participación de cada producto en las unidades. El costo de material por unidad de cada producto (op_07) suma sus componentes de la BOM entre su rendimiento, y se actualiza con el índice de inflación (op_08). El rendimiento de calidad sale de Capacity.',
      eqs: [
        'CO_t=\\sum_pV_{p,t},\\qquad w_{p,t}=\\frac{V_{p,t}}{CO_t},\\qquad m_p=\\sum_k\\frac{q^{bom}_{p,k}\\,c_{p,k}}{\\eta_{p,k}}\\ \\ (\\eta\\ \\text{en blanco}=1)',
        'P_t=TC\\sum_pw_{p,t}\\tilde P_{p,t},\\qquad c_t=TC\\,I_t\\sum_pw_{p,t}\\,m_p,\\qquad q_t=\\text{Capacity}_t',
      ],
      notes: ['Un producto sin componentes en la BOM tiene costo de material 0 y genera un *warning*. Con un solo producto, los componentes sin nombre de producto son suyos.'],
      out: '$CO$, $P$, $c$ y $q$, que reemplazan a los de Manufacturing.',
    },
    {
      n: 3,
      title: 'Ventas netas y materia prima (heredado)',
      what: 'Igual que en Manufacturing: ventas = unidades × precio; materia prima = órdenes de trabajo × costo de material.',
      eqs: ['VN_t=CO_t\\,P_t,\\qquad OT_t=\\frac{CO_t}{q_t},\\qquad MP_t=OT_t\\,c_t'],
      out: '$VN$, $OT$ y $MP$.',
    },
    {
      n: 4,
      title: 'Ruta de producción (op_02 a op_06, op_09, op_10)',
      mermaid: `flowchart LR
  T["Tiempo del proceso"] --> CI["Ciclo = tiempo ÷ operadores"]
  O["Operadores"] --> CI
  CI --> EF["Tiempo efectivo = ciclo ÷ eficiencia"]
  E["Eficiencia del año"] --> EF
  EF --> CB["Cuello de botella = máximo"]
  CAL["Calendario: horas × turnos × líneas ×<br/>días × semanas × meses"] --> HP["Horas de planta"]
  CB --> CAP["Capacidad = 3600 ÷ cuello × horas"]
  HP --> CAP
  OT["Órdenes de trabajo = CO ÷ rendimiento"] --> U["Utilización = OT ÷ capacidad"]
  CAP --> U
  OT --> HM["Horas máquina y de mano de obra"]
  EF --> HM`,
      what: 'Calcula la capacidad de la planta con su cuello de botella. Para cada proceso: el ciclo es el tiempo entre los operadores, y el tiempo efectivo es el ciclo entre la eficiencia del año. El proceso más lento es el **cuello de botella** y define cuántas unidades por hora salen. Las horas de planta son el producto de los 6 renglones del calendario. También se calculan la utilización y las horas máquina y de mano de obra, que son bases de asignación del paso 5.',
      eqs: [
        'HP_t=h\\cdot s\\cdot\\ell\\cdot dw\\cdot wm\\cdot my,\\qquad \\text{ciclo}_r=\\frac{\\tau_r}{o_r},\\qquad \\text{ef}_{r,t}=\\frac{\\text{ciclo}_r}{e_{r,t}},\\qquad \\text{lab}_{r,t}=\\frac{\\tau_r}{e_{r,t}}',
        'CB_t=\\max_r\\text{ef}_{r,t},\\qquad CAP_t=\\frac{3600}{CB_t}HP_t,\\qquad u_t=\\frac{OT_t}{CAP_t}',
        'HM_t=\\frac{OT_t\\sum_r\\text{ef}_{r,t}}{3600},\\qquad HMO_t=\\frac{OT_t\\sum_r\\text{lab}_{r,t}}{3600}',
      ],
      notes: ['Si falta un renglón del calendario, la capacidad no se calcula y se genera un *warning*. Una eficiencia en blanco vale 1. Todos los productos comparten la misma ruta; la ruta por producto de Industry se reporta como *warning* (aún no se calcula).'],
      out: 'Cuello de botella, capacidad anual $CAP$, utilización $u$, horas máquina $HM$ y horas de mano de obra directa $HMO$.',
    },
    {
      n: 5,
      title: 'Gastos indirectos de fabricación (op_11, op_12)',
      what: 'Cada partida de Industry › Manufacturing overhead (electricidad, mantenimiento, seguros…) tiene una base de asignación. La tasa es el monto entre el total de la base del año. Como toda la producción comparte la ruta, el absorbido total es el monto completo (cuando la base es mayor que 0). Una base desconocida usa unidades producidas y genera un *warning*.',
      eqs: [
        '\\text{tasa}_{o,t}=\\frac{TC\\,GIF_{o,t}}{\\text{base}_{o,t}},\\qquad \\text{base}\\in\\{HM_t,\\ HMO_t,\\ OT_t\\}',
        'GIFA_t=\\sum_o TC\\,GIF_{o,t}\\,\\mathbf{1}[\\text{base}_{o,t}>0]',
      ],
      out: '$GIFA$ (gastos indirectos absorbidos) y la tasa por partida.',
    },
    {
      n: 6,
      title: 'Materiales indirectos (hook)',
      mermaid: `flowchart LR
  GIF["Partidas de gastos indirectos<br/>(Industry)"] --> Q{"¿Hay montos capturados?"}
  Q -->|sí| ABS["Absorbido por horas máquina,<br/>horas de mano de obra o unidades"]
  Q -->|no| PCT["% de ventas (regla Novus)"]
  ABS --> MI["Materiales indirectos<br/>del costo de ventas"]
  PCT --> MI`,
      what: 'Si el usuario capturó montos de gastos indirectos de fabricación, el renglón de materiales indirectos del costo de ventas es el absorbido del paso 5. Si no, se usa la regla Novus: % de las ventas.',
      eqs: ['MI_t=\\begin{cases}GIFA_t & \\text{si hay montos capturados}\\\\ k^{ind}_t\\,VN_t & \\text{si no}\\end{cases}'],
      out: '$MI$.',
    },
    {
      n: 7,
      title: 'Nómina y costo de ventas (heredado)',
      what: 'La nómina por clase laboral (MOD, MOI, ingeniería, administrativa) y el costo de ventas son los de Manufacturing. La nómina administrativa va a gastos de operación.',
      eqs: ['CV_t=MP_t+N^{MOD}_t+N^{MOI}_t+N^{ING}_t+MI_t,\\qquad UB_t=VN_t-CV_t'],
      out: '$CV$ y $UB$.',
    },
    {
      n: 8,
      title: 'Costo unitario de producción (op_18)',
      what: 'El costo de ventas del año entre las órdenes de trabajo fabricadas. El desglose (material, mano de obra directa e indirecta, ingeniería, indirectos) sale en la pestaña *Production Operations*.',
      eqs: ['CU_t=\\frac{CV_t}{OT_t}\\qquad(OT_t=0\\Rightarrow CU_t=0)'],
      out: '$CU$.',
    },
    {
      n: 9,
      title: 'Servicios, depreciación y utilidad de operación (heredado)',
      what: 'Servicios (suma mensual × 12, encadenada con la inflación), depreciación por activo (valor del año × tasa) y gastos de operación = servicios + nómina administrativa + depreciación.',
      eqs: ['GOP_t=GA_t+N^{ADM}_t+D_t,\\qquad UO_t=UB_t-GOP_t'],
      out: '$GOP$ y $UO$.',
    },
    {
      n: 10,
      title: 'Financiamiento (hook en la obra civil)',
      what: 'El mismo préstamo de Manufacturing: activos del año cero + obra civil + un año de sueldos y servicios, amortizado en línea recta a la tasa líder del año cero. Solo cambia la obra civil: su % sale de Industry › `civil_works_and_installation` del primer año (si no está, 35 %).',
      eqs: ['A=MAQ_0+V^{otros}_0+\\omega\\,MAQ_0+\\textstyle\\sum_cN^c_0+GA_0,\\qquad p=\\frac{A}{M},\\qquad Int_k=\\frac{i_0}{12}\\big(A-(k-1)p\\big)'],
      out: '$A$, $Int$ y $Pr$.',
    },
    {
      n: 11,
      title: 'Impuestos y utilidad neta (heredado)',
      what: 'Como en el template Novus, se restan interés y principal antes de impuestos. ISR y PTU se calculan sobre la misma UAI y valen 0 en un año con pérdida.',
      eqs: ['UAI_t=UO_t-Int_t-Pr_t,\\qquad UN_t=UAI_t-(\\tau^{ISR}_t+\\tau^{PTU}_t)\\max(UAI_t,0)'],
      out: '$UAI$, impuestos y $UN$.',
    },
    {
      n: 12,
      title: 'Flujo de efectivo y balance (heredado)',
      what: 'Entradas: saldo inicial, ventas y préstamo; salidas: costos, nóminas, servicios, compras de activos (en su año de adquisición), maquinaria y obra civil, principal, intereses e impuestos. El saldo final se encadena. El balance es el de Manufacturing.',
      eqs: ['C_t=C_{t-1}+VN_t+\\mathbf{1}[t=0]A-S_t'],
      out: '$C_t$ (saldo final de efectivo).',
    },
    {
      n: 13,
      title: 'Evaluación (heredado)',
      what: 'La metodología Novus, que es fija: TIR y VPN sobre el saldo final de efectivo de cada año. TREMA = tasa líder del año cero + inflación del año cero + prima de riesgo (la captura el profesor). Se acepta si VPN > 0 y TIR > TREMA.',
      eqs: ['VPN=\\sum_{t=0}^{T-1}\\frac{C_t}{(1+TREMA)^{t+1}},\\qquad \\text{Aceptar}\\iff VPN>0\\ \\wedge\\ TIR>TREMA'],
      out: 'TREMA, VPN, TIR y decisión.',
    },
  ],
  nodes: [
    { id: 'PRE', label: 'PREMISES', sub: 'inflación, %, tasas', group: 'input', step: 0 },
    { id: 'DEM', label: 'Demand', sub: 'volumen, precio', group: 'input', step: 0 },
    { id: 'BOM', label: 'BOM', sub: 'componentes', group: 'input', step: 0 },
    { id: 'CAP', label: 'Capacity', sub: 'calendario, procesos', group: 'input', step: 0 },
    { id: 'IND', label: 'Industry', sub: 'GIF, bases, obra civil', group: 'input', step: 0 },
    { id: 'NOV', label: 'Campos Novus', sub: 'empleados, activos…', group: 'input', step: 0 },
    { id: 'PROF', label: 'Profesor', sub: 'prima de riesgo', group: 'input', step: 0 },
    { id: 'INF', label: 'Inflación', sub: 'índice I', group: 'calendar', step: 1 },
    { id: 'PROD', label: 'Producción', sub: 'CO, P, c, q', group: 'driver', step: 2 },
    { id: 'VN', label: 'Ventas, MP', sub: 'VN, OT, MP', group: 'driver', step: 3 },
    { id: 'RUT', label: 'Ruta', sub: 'cuello, CAP, horas', group: 'driver', step: 4 },
    { id: 'GIF', label: 'Indirectos fab.', sub: 'tasa, absorbido', group: 'driver', step: 5 },
    { id: 'MI', label: 'Mat. indirectos', sub: 'GIF o % ventas', group: 'driver', step: 6 },
    { id: 'N', label: 'Nómina', sub: 'por clase', group: 'driver', step: 7 },
    { id: 'OPX', label: 'Servicios, dep.', sub: 'GA, D', group: 'driver', step: 9 },
    { id: 'FIN', label: 'Préstamo', sub: 'A, Int, Pr', group: 'driver', step: 10 },
    { id: 'CV', label: 'Costo de ventas', sub: 'CV, UB', group: 'statement', step: 7 },
    { id: 'CU', label: 'Costo unitario', sub: 'CV ÷ OT', group: 'statement', step: 8 },
    { id: 'UO', label: 'Utilidad operación', sub: 'GOP, UO', group: 'statement', step: 9 },
    { id: 'TX', label: 'Impuestos', sub: 'UAI, UN', group: 'statement', step: 11 },
    { id: 'CF', label: 'Flujo y balance', sub: 'saldo final C', group: 'statement', step: 12 },
    { id: 'TR', label: 'TREMA', sub: 'tasa líder + π + θ', group: 'evaluation', step: 13 },
    { id: 'DEC', label: 'VPN, TIR', sub: 'decisión', group: 'evaluation', step: 13 },
  ],
  edges: `PRE>INF DEM>PROD BOM>PROD CAP>PROD INF>PROD NOV>PROD PROD>VN CAP>RUT PROD>RUT
    IND>GIF RUT>GIF GIF>MI VN>MI PRE>MI NOV>N PRE>N VN>CV N>CV MI>CV CV>CU RUT>CU
    NOV>OPX PRE>OPX CV>UO N>UO OPX>UO NOV>FIN IND>FIN N>FIN OPX>FIN PRE>FIN
    UO>TX FIN>TX PRE>TX CV>CF N>CF OPX>CF FIN>CF TX>CF NOV>CF PRE>TR PROF>TR CF>DEC TR>DEC`,
  causal: [
    '**Cuello de botella → capacidad.** El proceso más lento fija la capacidad anual. Mejorar otro proceso no cambia la capacidad; bajar el tiempo efectivo del cuello de botella (más operadores o más eficiencia) sí.',
    '**Rendimiento de calidad → órdenes de trabajo → material, capacidad e indirectos.** Un rendimiento bajo obliga a fabricar más órdenes: sube la materia prima, la utilización y las horas que absorben los gastos indirectos.',
    '**Gastos indirectos capturados → costo de ventas.** Cuando el usuario captura los montos de Manufacturing overhead, estos reemplazan al % de ventas de materiales indirectos. Así el costo deja de moverse con el precio y pasa a moverse con las horas y las unidades.',
    '**Mezcla de productos → precio y costo.** Con varios productos, el precio y el costo de material son promedios ponderados por volumen: cambiar la mezcla mueve el margen aunque los precios no cambien.',
  ],
  example: {
    title: 'template Transformative',
    intro: 'Archivo `transformative.xlsx`: horizonte 2025–2035. El cuello de botella es el proceso *Assembly 15*. No trae montos de gastos indirectos, así que los materiales indirectos usan el % de ventas. Prima de riesgo 0.',
    rows: [
      ['Unidades 2025 / 2026 / 2035', '16,000 / 84,881 / 149,634'],
      ['Rendimiento de calidad 2025 / 2026 / 2027 en adelante', '0.80 / 0.85 / 0.90'],
      ['Precio por unidad 2025 → 2035', '7,700 → 10,757'],
      ['Costo de material por unidad 2025 (nota de la BOM) → 2035', '6,121 → 8,551'],
      ['Órdenes de trabajo 2025 / 2026', '20,000 / 99,860'],
      ['Capacidad anual 2026 (cuello Assembly 15)', '162,000'],
      ['Utilización 2026', '61.64 %'],
      ['Ventas netas 2025 / 2026', '123,200,000 / 675,805,546'],
      ['Utilidad bruta 2025 / 2026 / 2027', '−14,488,600 / 569,175 / 40,159,534'],
      ['Costo unitario 2025 / 2026 (CV ÷ OT)', '6,884 / 6,762'],
      ['Obra civil (35 % de 8,060,000)', '2,821,000'],
      ['Monto financiado (60 meses al 16 %)', '40,809,696'],
      ['Saldo final de efectivo 2025 / 2030 / 2035', '−18,473,548 / 16,064,935 / 192,494,338'],
      ['TREMA (16 % + inflación 2025 + 0)', '20.30 %'],
      ['TIR / VPN', '24.97 % / 23,332,856'],
    ],
    decision: 'Aceptar (VPN > 0 y 24.97 % > 20.30 %)',
    reading: 'El margen por unidad es estrecho (el material cuesta 80 % del precio), así que la planta necesita volumen: en 2025 pierde, en 2026 apenas cubre su costo de ventas y desde 2027 deja utilidad. La utilización va de 36 % a 87 %, así que hay holgura para crecer sin invertir en otra línea. La TIR pasa la TREMA por menos de 5 puntos, así que el proyecto es sensible al precio y al rendimiento.',
  },
}
