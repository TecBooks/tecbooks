// Datos del modelo Manufacturing (ManufacturingModel, motor Novus). Fuente de verdad
// del texto de modelo_manufacturing.tex/.md/.html: editar aquí y correr
//   node docs/modelos/_generador/build.mjs manufacturing
export default {
  slug: 'manufacturing',
  file: 'modelo_manufacturing',
  title: 'Manufacturing (template Novus)',
  engine: 'Novus',
  intro: [
    'Qué calcula TECBooks con un Excel de **Manufacturing** (template Novus: un producto que se vende por órdenes de compra, se fabrica con una lista de materiales y tiene un rendimiento de calidad): paso por paso y en el orden del código, desde que lee las hojas hasta la decisión **Aceptar / Rechazar**.',
    'Código: `ManufacturingModel.js` y sus componentes `Payroll`, `DepreciationSchedule`, `Amortization` y `Evaluation`, más las funciones de `utils/dashboard/costCalculations.js` y `cashFlowRows.js`. **Transformative Processes** hereda este modelo y solo cambia algunos pasos (ver su documento).',
    'Algunas reglas de este motor son distintas a las de los templates Standard (por ejemplo, la evaluación se hace sobre el saldo de efectivo y el principal del préstamo se resta antes de impuestos). Se documentan tal como están: son la metodología del template Novus y no se cambian.',
  ],
  verification:
    'Los estados se comparan con los resultados del template Novus en `cbmGolden.test.js` (3 libros de prueba con su oráculo) y en `bilingualAndDynamic.test.js` (template en español e inglés; por ejemplo, la TIR de referencia de 119.8 % del template en español).',
  dynamicRule:
    'Ninguna fórmula usa una celda fija: los renglones se leen por etiqueta (en español o inglés), y las sumas recorren **todos** los puestos, servicios y activos, también las categorías de inversión nuevas (cada una con su renglón de compra en el flujo). Los puestos sin clase laboral no entran a la nómina, pero se listan como aviso (*unclassified*).',
  notation: [
    ['t=0..T-1,\\ y_t', 'Índice del año (0 = año cero) y su año calendario', 'Premisas / COs'],
    ['\\pi_t', 'Inflación nacional del año $t$', 'Premisas › inflación nacional'],
    ['g', 'Crecimiento anual de la demanda', 'Premisas › demanda anual'],
    ['CO_t', 'Órdenes de compra (unidades vendidas)', 'COs'],
    ['P_0,\\ c_0', 'Precio de venta y costo de material por unidad del año cero', 'BOM'],
    ['q_t', 'Rendimiento de calidad', 'Capacidad'],
    ['k^{ind}_t', 'Costo indirecto de producto como % de ventas', 'Premisas'],
    ['n_j,\\ w_j', 'Plantilla y costo mensual integrado del puesto $j$', 'Empleados'],
    ['m_s', 'Monto mensual del servicio $s$', 'Servicios'],
    ['V_{a,t},\\ \\delta_{a,t}', 'Valor del activo $a$ en el año y su tasa de depreciación', 'Inversión / Premisas'],
    ['i_0,\\ M', 'Tasa líder del año cero y plazo del préstamo en meses', 'Premisas / Financiamiento'],
    ['\\tau^{ISR}_t,\\ \\tau^{PTU}_t', 'Tasas de ISR y PTU', 'Premisas'],
    ['C^{ini}', 'Dinero inicial', 'Premisas'],
    ['\\theta', 'Prima de riesgo', 'la captura el profesor en la evaluación'],
  ],
  steps: [
    {
      n: 0,
      title: 'Lectura del Excel',
      what: '`parseNovusProject` lee el template Novus (Premisas, COs, BOM, Capacidad, Empleados, Servicios, Inversión y Financiamiento, en español o inglés) y arma el CBM. Un Excel Standard de Manufacturing llena esos mismos campos con `novusFields.js`. `Project` es la vista tipada que leen los cálculos.',
      out: 'El CBM: horizonte de años, año cero y todas las tablas de entrada.',
    },
    {
      n: 1,
      title: 'Inflación',
      what: 'El motor usa la inflación de dos maneras, y las dos se dejan como están. Precio, costo de material y servicios se **encadenan** año con año. La nómina usa $(1+\\pi_t)^t$ con la inflación del propio año (diferencia conocida, marcada en las pruebas).',
      eqs: ['\\text{encadenada: } x_t=x_{t-1}(1+\\pi_t),\\qquad \\text{nómina: } \\iota_t=(1+\\pi_t)^{\\,t}'],
      out: 'Los dos factores de inflación.',
    },
    {
      n: 2,
      title: 'Demanda: órdenes de compra',
      mermaid: `flowchart LR
  YTD["Meses observados del año cero"] --> AN["Año cero anualizado<br/>unidades ÷ participación mensual"]
  AN --> B["Base = promedio con la historia"]
  H["Años de historia"] --> B
  B --> PROY["CO = base × (1 + g)^t"]
  G["Demanda anual g"] --> PROY
  REAL["Real del año cero"] --> CO["CO por año"]
  PROY --> CO
  TOT["Total anual de COs"] -->|reemplaza| CO`,
      what: 'El año cero es el real de la hoja COs. Si el año cero está incompleto, se anualiza: unidades de los meses observados entre su participación mensual. La base de proyección es el promedio de ese año anualizado y los años de historia. Cada año siguiente crece con la demanda anual de Premisas. Un total que la hoja COs dé para un año del horizonte reemplaza la proyección.',
      eqs: [
        '\\hat{CO}_0=\\frac{\\sum_{k\\le k^*}CO^{mes}_k}{\\sum_{k\\le k^*,\\,CO_k>0}s_k},\\qquad B=\\text{promedio}\\big(\\hat{CO}_0,\\ \\text{historia}\\big)',
        'CO_0=\\text{real},\\qquad CO_t=B\\,(1+g)^{t}\\quad(t\\ge1)',
      ],
      out: '$CO_t$ (unidades vendidas por año).',
    },
    {
      n: 3,
      title: 'Precio, costo de material y rendimiento',
      what: 'El precio de venta y el costo de material por unidad del año cero (BOM) se encadenan con la inflación. El rendimiento de calidad viene año por año de Capacidad.',
      eqs: ['P_t=P_{t-1}(1+\\pi_t),\\qquad c_t=c_{t-1}(1+\\pi_t),\\qquad q_t=\\text{Capacidad}_t'],
      out: '$P_t$, $c_t$ y $q_t$.',
    },
    {
      n: 4,
      title: 'Ventas netas y materia prima',
      what: 'Las ventas son unidades × precio. Para entregar $CO$ piezas buenas con rendimiento $q$ hay que fabricar $CO/q$ órdenes de trabajo, y cada una consume el costo de material.',
      eqs: ['VN_t=CO_t\\,P_t,\\qquad OT_t=\\frac{CO_t}{q_t},\\qquad MP_t=OT_t\\,c_t\\quad(q_t=0\\Rightarrow MP_t=0)'],
      out: '$VN$ (ventas netas), $OT$ y $MP$ (materia prima).',
    },
    {
      n: 5,
      title: 'Nómina por clase',
      what: 'Para cada clase laboral (mano de obra directa MOD, mano de obra indirecta MOI, ingeniería y administrativa), plantilla × costo mensual integrado × 12, actualizado con el factor de nómina. Un puesto sin clase no entra a ningún total y se lista como aviso.',
      eqs: ['N^{c}_t=\\iota_t\\sum_{j\\in c}n_j\\,w_j\\cdot12,\\qquad c\\in\\{MOD,\\ MOI,\\ ING,\\ ADM\\}'],
      out: '$N^{MOD}$, $N^{MOI}$, $N^{ING}$ y $N^{ADM}$.',
    },
    {
      n: 6,
      title: 'Materiales indirectos',
      what: 'Un % de las ventas netas (Premisas › costo indirecto de producto). Transformative cambia este paso por los gastos indirectos absorbidos cuando los captura.',
      eqs: ['MI_t=k^{ind}_t\\,VN_t'],
      out: '$MI$.',
    },
    {
      n: 7,
      title: 'Costo de ventas y utilidad bruta',
      what: 'El costo de ventas suma la materia prima, la mano de obra directa e indirecta, la ingeniería y los materiales indirectos. La nómina administrativa **no** entra aquí: va a gastos de operación.',
      eqs: ['CV_t=MP_t+N^{MOD}_t+N^{MOI}_t+N^{ING}_t+MI_t,\\qquad UB_t=VN_t-CV_t'],
      out: '$CV$ y $UB$.',
    },
    {
      n: 8,
      title: 'Servicios (gastos generales de administración)',
      what: 'Suma mensual de Servicios × 12 en el año cero; los años siguientes se encadenan con la inflación.',
      eqs: ['GA_0=12\\sum_s m_s,\\qquad GA_t=GA_{t-1}(1+\\pi_t)'],
      notes: ['La tabla de Egresos y la inversión inicial usan otra versión, mensual y sin ×12 (deuda técnica registrada; se deja como está).'],
      out: '$GA$.',
    },
    {
      n: 9,
      title: 'Depreciación',
      what: 'Por activo: el valor que trae su columna del año × la tasa de ese año. El template repite el valor del activo en cada año (no es una compra nueva), así que la depreciación es constante mientras el activo esté. La tasa es la del renglón de Premisas con el nombre del activo; si no hay, la de su clase (transporte, edificios, cómputo, maquinaria); si no, la de un renglón con el nombre de su categoría; si no, 0 %.',
      eqs: ['D_{a,t}=V_{a,t}\\,\\delta_{a,t},\\qquad D_t=\\sum_aD_{a,t},\\qquad AFN_t=\\sum_aV_{a,t}-\\sum_{s\\le t}D_s'],
      out: '$D$ y el activo fijo bruto, acumulado y neto.',
    },
    {
      n: 10,
      title: 'Gastos de operación y utilidad de operación',
      what: 'Servicios + nómina administrativa + depreciación. El gasto de venta es manual (se captura en la tabla) y su base es 0.',
      eqs: ['GOP_t=GA_t+N^{ADM}_t+D_t,\\qquad UO_t=UB_t-GOP_t'],
      out: '$GOP$ y $UO$.',
    },
    {
      n: 11,
      title: 'Financiamiento',
      mermaid: `sequenceDiagram
  participant I as Inversión año cero
  participant L as Préstamo
  participant ER as Estado de resultados
  participant F as Flujo
  I->>L: maquinaria + otros activos + obra civil + sueldos + servicios
  Note over L: p = A ÷ M meses, tasa líder del año cero
  loop cada mes k
    L->>L: interés = tasa/12 × saldo
    L->>L: saldo = saldo − p
  end
  L->>ER: intereses y principal (antes de impuestos)
  L->>F: entrada A en el año cero, salidas de principal e intereses`,
      what: 'Un préstamo en el año cero por la maquinaria, los demás activos del año cero, la obra civil (35 % de la maquinaria) y un año de sueldos y servicios. Se amortiza en línea recta en $M$ meses a la tasa líder del año cero: principal mensual igual e interés sobre el saldo. Los meses 1–12 son del año 0, los 13–24 del año 1, y así sucesivamente.',
      eqs: [
        'A=\\underbrace{MAQ_0}_{\\text{maquinaria}}+\\underbrace{V^{edif}_0+V^{transp}_0+V^{comp}_0}_{\\text{otros activos}}+\\underbrace{0.35\\,MAQ_0}_{\\text{obra civil}}+\\underbrace{\\textstyle\\sum_c N^c_0}_{\\text{sueldos}}+GA_0',
        'p=\\frac{A}{M},\\qquad Int_k=\\frac{i_0}{12}\\Big(A-(k-1)p\\Big),\\qquad Int_t=\\sum_{k\\in t}Int_k,\\qquad Pr_t=\\sum_{k\\in t}p',
      ],
      notes: ['Hay una segunda tabla de amortización (Egresos › Amortización / Intereses) sobre la inversión inicial, a la tasa de cada año. Los dos préstamos se dejan como están (deuda técnica registrada).'],
      out: '$A$ (monto financiado), $Int$ (intereses), $Pr$ (principal) y el principal pendiente.',
    },
    {
      n: 12,
      title: 'Utilidad antes de impuestos, impuestos y utilidad neta',
      what: 'El template Novus resta el interés **y el pago de principal** antes de impuestos (los productos financieros no tienen fuente: valen 0). El ISR y la PTU se calculan los dos sobre la misma utilidad antes de impuestos. Un año con pérdida no paga ninguno.',
      eqs: [
        'UAI_t=UO_t-Int_t-Pr_t+PF_t\\quad(PF_t=0)',
        'ISR_t=\\tau^{ISR}_t\\,UAI_t,\\quad PTU_t=\\tau^{PTU}_t\\,UAI_t\\quad(\\text{ambos }0\\text{ si }UAI_t<0),\\qquad UN_t=UAI_t-ISR_t-PTU_t',
      ],
      out: '$UAI$, $ISR$, $PTU$ y $UN$.',
    },
    {
      n: 13,
      title: 'Inversión (capex)',
      what: 'Cada activo se paga una sola vez, en su año de adquisición (el primer año con valor), aunque el template repita su valor después. Se separa por categoría: edificios, cómputo, transporte y cada categoría nueva que agregue el usuario. La maquinaria se paga en el flujo como la compra de maquinaria del año cero ($MAQ_0$), junto con su obra civil.',
      eqs: ['K^{cat}_t=\\sum_{a\\in cat}V_{a,t}\\,\\mathbf{1}[t=t^{adq}_a]'],
      out: 'Compras por categoría y año.',
    },
    {
      n: 14,
      title: 'Flujo de efectivo',
      mermaid: `flowchart LR
  C0["Saldo inicial<br/>(año cero: dinero inicial)"] --> E["Entradas"]
  VN["Ventas"] --> E
  A["Préstamo (año cero)"] --> E
  E --> C["Saldo final = entradas − salidas"]
  S["Salidas: materia prima, nóminas,<br/>indirectos, servicios, activos,<br/>principal, intereses, impuestos"] --> C
  C -->|año siguiente| C0
  C --> EV["Evaluación: VPN y TIR<br/>sobre el saldo final"]`,
      what: 'Entradas: saldo inicial, ventas y el préstamo (año cero). Salidas: materia prima, nóminas, materiales indirectos, servicios, compras de activos, obra civil, maquinaria, principal, intereses e impuestos (gasto de venta, seguros y otros gastos tienen base 0). El saldo final de un año es el saldo inicial del siguiente, empezando con el dinero inicial de Premisas.',
      eqs: [
        'E_t=C_{t-1}+VN_t+\\mathbf{1}[t=0]\\,A\\qquad(C_{-1}=C^{ini})',
        'S_t=MP_t+\\textstyle\\sum_cN^c_t+MI_t+GA_t+\\sum_{cat\\ne maq}K^{cat}_t+\\mathbf{1}[t=0](MAQ_0+0.35MAQ_0)+Pr_t+Int_t+ISR_t+PTU_t',
        'C_t=E_t-S_t',
      ],
      out: '$C_t$ (saldo final de efectivo), que es el flujo que evalúa el paso 16.',
    },
    {
      n: 15,
      title: 'Balance general',
      what: 'Activo circulante = efectivo final (inventario y depósitos no tienen fuente: 0), más un valor fijo de acciones de 2,000,000 × tipo de cambio en el año cero. Activo fijo = bruto, acumulado y neto del paso 9. Pasivo de largo plazo = principal pendiente más los intereses del año. Los activos diferidos (seguros) no tienen fuente: 0.',
      notes: ['Este balance no tiene renglón de cuadre: los valores fijos y los campos sin fuente se dejan como en el template (deuda técnica registrada).'],
      eqs: ['AC_t=C_t+\\mathbf{1}[t=0]\\cdot2{,}000{,}000\\cdot TC,\\qquad PLP_t=\\Big(A-\\sum_{s\\le t}Pr_s\\Big)+Int_t'],
      out: 'Activo circulante, activo fijo y pasivo.',
    },
    {
      n: 16,
      title: 'Evaluación: TREMA, VPN, TIR y decisión',
      what: 'La metodología del template, que es fija: TIR y VPN se calculan sobre el **saldo final de efectivo** de cada año (con el préstamo como entrada), no sobre un flujo libre. La TREMA es la tasa líder del año cero + la inflación del año cero + la prima de riesgo que captura el profesor. El VPN descuenta desde el primer año. Se acepta si VPN > 0 y TIR > TREMA. Sin cambio de signo no hay TIR y se rechaza.',
      eqs: [
        'TREMA=i_0+\\pi_0+\\theta,\\qquad VPN=\\sum_{t=0}^{T-1}\\frac{C_t}{(1+TREMA)^{t+1}}',
        'TIR:\\ \\sum_t\\frac{C_t}{(1+r^*)^{t+1}}=0\\ \\ (\\text{bisección en }[-0.99,10]),\\qquad \\text{Aceptar}\\iff VPN>0\\ \\wedge\\ TIR>TREMA',
      ],
      out: 'TREMA, VPN, TIR y decisión.',
    },
  ],
  nodes: [
    { id: 'PRE', label: 'Premisas', sub: 'inflación, %, tasas', group: 'input', step: 0 },
    { id: 'COS', label: 'COs', sub: 'órdenes, historia', group: 'input', step: 0 },
    { id: 'BOM', label: 'BOM', sub: 'precio, material', group: 'input', step: 0 },
    { id: 'CAPA', label: 'Capacidad', sub: 'rendimiento', group: 'input', step: 0 },
    { id: 'EMP', label: 'Empleados', sub: 'clase, costo', group: 'input', step: 0 },
    { id: 'SERV', label: 'Servicios', sub: 'monto mensual', group: 'input', step: 0 },
    { id: 'INV', label: 'Inversión', sub: 'activos, maquinaria', group: 'input', step: 0 },
    { id: 'FINA', label: 'Financiamiento', sub: 'plazo', group: 'input', step: 0 },
    { id: 'PROF', label: 'Profesor', sub: 'prima de riesgo', group: 'input', step: 0 },
    { id: 'INF', label: 'Inflación', sub: 'encadenada, (1+π)^t', group: 'calendar', step: 1 },
    { id: 'CO', label: 'Demanda', sub: 'CO por año', group: 'driver', step: 2 },
    { id: 'PR', label: 'Precio, costo', sub: 'P, c, q', group: 'driver', step: 3 },
    { id: 'VN', label: 'Ventas, MP', sub: 'VN, OT, MP', group: 'driver', step: 4 },
    { id: 'N', label: 'Nómina', sub: 'MOD, MOI, ING, ADM', group: 'driver', step: 5 },
    { id: 'MI', label: 'Mat. indirectos', sub: '% de ventas', group: 'driver', step: 6 },
    { id: 'GA', label: 'Servicios', sub: 'GA', group: 'driver', step: 8 },
    { id: 'DEP', label: 'Depreciación', sub: 'valor × tasa', group: 'driver', step: 9 },
    { id: 'FINN', label: 'Préstamo', sub: 'A, Int, Pr', group: 'driver', step: 11 },
    { id: 'CAPEX', label: 'Capex', sub: 'año de adquisición', group: 'driver', step: 13 },
    { id: 'CV', label: 'Costo de ventas', sub: 'CV, UB', group: 'statement', step: 7 },
    { id: 'UO', label: 'Utilidad operación', sub: 'GOP, UO', group: 'statement', step: 10 },
    { id: 'TX', label: 'Impuestos', sub: 'UAI, ISR, PTU, UN', group: 'statement', step: 12 },
    { id: 'CF', label: 'Flujo efectivo', sub: 'saldo final C', group: 'statement', step: 14 },
    { id: 'BS', label: 'Balance', sub: 'activo, pasivo', group: 'statement', step: 15 },
    { id: 'TR', label: 'TREMA', sub: 'tasa líder + π + θ', group: 'evaluation', step: 16 },
    { id: 'DEC', label: 'VPN, TIR', sub: 'decisión', group: 'evaluation', step: 16 },
  ],
  edges: `PRE>INF COS>CO PRE>CO BOM>PR INF>PR CAPA>PR CO>VN PR>VN EMP>N INF>N PRE>MI VN>MI
    VN>CV N>CV MI>CV SERV>GA INF>GA INV>DEP PRE>DEP GA>UO N>UO DEP>UO CV>UO
    INV>FINN N>FINN GA>FINN FINA>FINN PRE>FINN UO>TX FINN>TX PRE>TX INV>CAPEX
    CV>CF N>CF GA>CF CAPEX>CF FINN>CF TX>CF PRE>CF CF>BS DEP>BS FINN>BS INV>BS
    PRE>TR PROF>TR CF>DEC TR>DEC`,
  causal: [
    '**Precio − costo de material → todo.** El margen por unidad es $P_t-c_t/q_t$. Con un rendimiento bajo, cada pieza buena consume más material, y la utilidad bruta puede ser negativa aunque el precio sea mayor que el costo.',
    '**Un año de sueldos y servicios → préstamo.** El monto financiado incluye la nómina y los servicios del año cero, así que más plantilla significa más deuda, más intereses y más principal antes de impuestos.',
    '**Principal → impuestos.** Como el template resta el principal antes de impuestos, pagar el préstamo más rápido baja la UAI y el ISR mientras dura.',
    '**Saldo de efectivo → TIR.** La evaluación usa el saldo acumulado, no el flujo del año: los saldos negativos del arranque (cuando el préstamo no alcanza) son los que dan el cambio de signo que necesita la TIR.',
  ],
  example: {
    title: 'template Novus en inglés',
    intro: 'Archivo `official-input-template_EN.xlsx`: año cero 2026, horizonte 2026–2036, un producto. Prima de riesgo 0 (en el sistema la captura el profesor).',
    rows: [
      ['Órdenes de compra 2026 / 2027 / 2036', '16,000 / 292,688 / 577,798'],
      ['Rendimiento de calidad 2026 / 2027 en adelante', '0.80 / 0.90'],
      ['Precio por unidad 2026 → 2036', '9,085 → 12,791'],
      ['Costo de material por unidad 2026 → 2036', '7,571 → 10,659'],
      ['Ventas netas 2026 / 2027', '145,363,200 / 2,751,670,468'],
      ['Materia prima 2026 (16,000 ÷ 0.8 × 7,571)', '151,420,000'],
      ['Utilidad bruta 2026 / 2027', '−22,432,960 / 56,818,960'],
      ['Maquinaria / obra civil (35 %)', '29,200,000 / 10,220,000'],
      ['Monto financiado (80 meses al 16 %)', '61,638,346'],
      ['Intereses / principal 2026', '9,184,114 / 9,245,752'],
      ['UAI 2026 / utilidad neta 2027', '−56,893,171 / 13,093,824'],
      ['Saldo final de efectivo 2026 / 2028 / 2036', '−30,254,825 / 3,944,318 / 436,944,368'],
      ['TREMA (16 % + inflación 2026 + 0)', '19.48 %'],
      ['TIR / VPN', '71.67 % / 304,211,724'],
    ],
    decision: 'Aceptar (VPN > 0 y 71.67 % > 19.48 %)',
    reading: 'El primer año vende solo 16,000 unidades con rendimiento de 80 %: la utilidad bruta es negativa y el saldo de efectivo cae a −30.3 M aunque entró el préstamo. Desde 2027 el volumen sube casi 18 veces y el saldo se vuelve positivo en 2028. Ese cambio de signo, seguido de saldos muy grandes, da la TIR de 71.67 %.',
  },
}
