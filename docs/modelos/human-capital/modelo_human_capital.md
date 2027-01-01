<!-- GENERADO por docs/modelos/_generador/build.mjs desde modelo.data.mjs: no editar a mano. -->
# Modelo matemático y causal: Human Capital (escuela / universidad)

Qué calcula TECBooks con un Excel de la familia **Human Capital** (un campus escolar o universitario): paso por paso y en el orden del código, desde que lee las hojas hasta el VPN, la TIR y la decisión.

Código: `EducationModel.js` (hereda de `StandardFamilyModel`) y los componentes `StandardInputs`, `StandardPayroll`, `StandardExpenses`, `StandardDepreciation` y `Evaluation`.

| Formato | Para qué |
|---|---|
| Este Markdown | Leer en GitHub o VS Code: Mermaid y fórmulas sin instalar nada |
| [modelo_human_capital.html](modelo_human_capital.html) | Grafo causal interactivo (clic en un nodo) |
| [modelo_human_capital.pdf](modelo_human_capital.pdf) | Imprimir o compartir |
| [modelo_human_capital.tex](modelo_human_capital.tex) | Fuente LaTeX del documento formal |

> **Cómo se comprueba.** El estado de resultados, el flujo y los indicadores se comparan renglón por renglón con la hoja *Operaciones* del template (`standardFamilies.test.js`). El template no trae balance ni TIR: los calcula TECBooks con los mismos flujos, y las pruebas revisan su consistencia (el balance cuadra en 0 y su efectivo es el del flujo).

> **Regla de lectura dinámica.** Ninguna fórmula usa una celda fija. Cada Σ recorre **todos** los renglones de su tabla (programas, puestos, gastos, inversiones, columnas de prestaciones), así que lo que agregue el usuario entra solo. Lo que no se puede calcular (una unidad de gasto desconocida, una clase sin tasa, un préstamo capturado) se reporta como *warning*.

<a id="indice"></a>

## Índice

1. [Mapa rápido](#mapa)
2. [Modelo causal completo](#causal)
3. [Notación](#notacion)
4. [Pasos del cálculo](#pasos) (14 pasos)
5. [Ejemplo resuelto](#ejemplo)

---

<a id="mapa"></a>

## Mapa rápido

| Paso | Qué calcula | Produce |
|---:|---|---|
| [0](#paso-0) | Lectura del Excel | Entradas de General, PREMISES, Industry, Demand, Employees, Expenses e Investment. Si Financing trae un préstamo, se reporta un *warning*: esta familia no tiene préstamos. |
| [1](#paso-1) | Calendario: factores e índices | $f$, $\rho$, $S$ y la regla de arrastre. |
| [2](#paso-2) | Ingresos | $R$ (ingreso total) y $V$ (alumnos), que es el driver de volumen de los gastos. |
| [3](#paso-3) | Becas y descuentos | $B$ (becas otorgadas), que usa el indicador de tasa de becas. |
| [4](#paso-4) | Nómina | $NA$ (académica), $NAD$ (administrativa) y la plantilla $H$. |
| [5](#paso-5) | Gastos de operación | $GO$ (gastos de operación). |
| [6](#paso-6) | Estado de resultados hasta EBITDA | $CS$, $MA$ y $EBITDA$. |
| [7](#paso-7) | Inversión y depreciación | $K$ (inversión del año) y $D$ (depreciación total). |
| [8](#paso-8) | PTU, ISR y superávit | $PTU$, $ISR$ y $SUP$ (superávit del año). |
| [9](#paso-9) | Capital de trabajo | $CxC$, $CxP$, $\Delta CxC$ y $\Delta CxP$. |
| [10](#paso-10) | Flujo de efectivo | $FCF$ (flujo libre) y $C$ (efectivo final). |
| [11](#paso-11) | Indicadores clave | 9 indicadores por año, entre ellos el activo fijo neto que usa el balance. |
| [12](#paso-12) | Balance general (calculado por TECBooks) | Activo, pasivo, capital y el check. |
| [13](#paso-13) | Evaluación: TREMA, VPN, TIR, recuperación y decisión | VPN, TIR (o ninguna), recuperación y decisión (sin TIR: rechazo si el VPN es negativo, ninguna si no). |

```mermaid
flowchart TD
  P0["0 · Lectura del Excel"]
  P1["1 · Calendario: factores e índices"]
  P2["2 · Ingresos"]
  P3["3 · Becas y descuentos"]
  P4["4 · Nómina"]
  P5["5 · Gastos de operación"]
  P6["6 · Estado de resultados hasta EBITDA"]
  P7["7 · Inversión y depreciación"]
  P8["8 · PTU, ISR y superávit"]
  P9["9 · Capital de trabajo"]
  P10["10 · Flujo de efectivo"]
  P11["11 · Indicadores clave"]
  P12["12 · Balance general (calculado por TECBooks)"]
  P13["13 · Evaluación: TREMA, VPN, TIR, recuperación y decisión"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  P8 --> P9
  P9 --> P10
  P10 --> P11
  P11 --> P12
  P12 --> P13
```

---

<a id="causal"></a>

## Modelo causal completo

Cada flecha `X → Y` significa "**Y se calcula con X**". El grafo no tiene ciclos: se calcula de una sola pasada.

```mermaid
flowchart LR
  subgraph G_input["Entradas (hojas)"]
    GEN["General<br/>años, inicio, efectivo"]
    PRE["PREMISES<br/>inflación, %, días, tasas"]
    IND["Industry<br/>becas, campus existente"]
    DEM["Demand<br/>alumnos, colegiatura"]
    EMP["Employees<br/>puestos, plantilla"]
    EXP["Expenses<br/>renglones, unidad"]
    INVS["Investment<br/>capex, activos"]
  end
  subgraph G_calendar["Calendario / selector"]
    F["f, ρ<br/>factores de año"]
    IDX["S, arrastre<br/>salario / inflación"]
  end
  subgraph G_driver["Drivers"]
    R["Ingresos<br/>R, alumnos V"]
    BEC["Becas<br/>B (indicador)"]
    N["Nómina<br/>académica / admin."]
    G["Gastos<br/>GO"]
    D["Depreciación<br/>existente + nueva, K"]
  end
  subgraph G_statement["Estados financieros"]
    IS["Resultados<br/>CS, margen, EBITDA"]
    TX["Impuestos<br/>PTU, ISR, superávit"]
    WC["Capital trabajo<br/>CxC, CxP"]
    CF["Flujo efectivo<br/>FCF, C"]
    BS["Balance<br/>check = 0"]
  end
  subgraph G_evaluation["Evaluación"]
    KPI["Indicadores<br/>por alumno, márgenes"]
    TR["TREMA<br/>mercado + π + riesgo"]
    DEC["VPN, TIR, PB<br/>decisión"]
  end
  GEN --> F
  DEM --> F
  PRE --> IDX
  DEM --> R
  F --> R
  IDX --> R
  IND --> BEC
  R --> BEC
  EMP --> N
  IDX --> N
  F --> N
  EXP --> G
  R --> G
  N --> G
  IDX --> G
  F --> G
  PRE --> IS
  R --> IS
  N --> IS
  G --> IS
  INVS --> D
  IND --> D
  PRE --> D
  IS --> TX
  D --> TX
  PRE --> TX
  R --> WC
  IS --> WC
  G --> WC
  PRE --> WC
  TX --> CF
  D --> CF
  WC --> CF
  GEN --> CF
  IS --> KPI
  N --> KPI
  BEC --> KPI
  R --> KPI
  D --> KPI
  IND --> KPI
  CF --> BS
  WC --> BS
  KPI --> BS
  TX --> BS
  IND --> BS
  GEN --> BS
  PRE --> TR
  CF --> DEC
  TR --> DEC
```

**Efectos causales clave**

- **Matrícula × colegiatura → todo.** El ingreso mueve el costo directo, los otros % del ingreso, los gastos por alumno y las cuentas por cobrar. Casi todo el estado de resultados escala con $V\cdot P$.
- **Clasificación del puesto → margen académico.** Un puesto *Academic* va al costo del servicio y baja el margen académico; uno administrativo baja el EBITDA, pero no el margen. El EBITDA es el mismo en ambos casos.
- **Becas → solo indicador.** La colegiatura capturada ya es neta: cambiar la beca promedio no cambia el ingreso, solo la tasa de becas reportada.
- **Campus existente → TIR.** Sin una gran inversión inicial el flujo no cambia de signo: no hay TIR ni decisión, y el VPN es el dato útil.

---

<a id="notacion"></a>

## Notación

| Símbolo | Significado | Origen (hoja › key) |
|---|---|---|
| $t=1..T,\ y_t$ | Año de proyección y su año calendario | General |
| $y^{op},\ m$ | Primer año de operación y mes de inicio | General › `first_operating_year`, `operations_start_month` |
| $\pi_t$ | Inflación | PREMISES › `inflation_mexico` |
| $\tau^{ISR}_t,\ \tau^{PTU}_t$ | Tasas de ISR y PTU | PREMISES › `income_tax_rate`, `employee_profit_sharing_rate` |
| $k^{dir},k^{ind},k^{com},k^{adm}$ | Costo directo, indirecto, de venta y administrativo como % del ingreso | PREMISES › `direct_cost`, `indirect_cost`, `selling_expenses`, `administrative_expenses` |
| $d^C,\ d^P$ | Días de cobro y de pago | PREMISES › `collection_days`, `payment_days` |
| $V_{p,t},\ P_{p,t}$ | Matrícula (alumnos) y colegiatura neta del programa $p$ | Demand |
| $b_p$ | Beca o descuento promedio del programa | Industry › Academic programs |
| $n_{j,t},\ w_j$ | Plantilla y sueldo base mensual del puesto $j$ | Employees |
| $a_{e,t}$ | Monto del renglón de gasto $e$ | Expenses |
| $A_i,\ y_i$ | Monto y año de la compra $i$ | Investment |
| $D^{ex}_t,\ AF^{ex}$ | Depreciación y valor de los activos existentes del campus | Industry › `existing_assets_depreciation`, `existing_fixed_assets` |
| $C_0$ | Efectivo inicial | General › initial cash |

$\mathbf{1}[\cdot]$ vale 1 si la condición se cumple y 0 si no.

---

<a id="pasos"></a>

## Pasos del cálculo

<a id="paso-0"></a>
### Paso 0 · Lectura del Excel
**Qué hace.** `StandardReader` guarda todas las tablas de todas las hojas, completas, en `cbm.standard.sheets`. `standardModel` les da nombre a las secciones que el modelo usa, y `StandardInputs` es la única puerta por la que el modelo lee datos (años, consultas por key, calendario).

> **Produce →** Entradas de General, PREMISES, Industry, Demand, Employees, Expenses e Investment. Si Financing trae un préstamo, se reporta un *warning*: esta familia no tiene préstamos.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-1"></a>
### Paso 1 · Calendario: factores e índices
**Qué hace.** Calcula qué fracción de cada año opera la escuela ($f$), qué fracción de la matrícula del año se cobra ($\rho$, que usa la estacionalidad mensual del primer año si está capturada), el índice salarial y la regla de arrastre: un año en blanco toma el año anterior × (1 + inflación).

**Fórmulas**

$$
f_t=\begin{cases}0 & y_t<y^{op}\\ \frac{13-m}{12} & y_t=y^{op}\\ 1 & y_t>y^{op}\end{cases}\qquad \rho_{y^{op}}=\frac{\sum_{k=m}^{12}s_k}{\sum_{k=1}^{12}s_k}\ \ (\text{sin estacionalidad: }\rho=f)
$$

$$
\tilde x_t=\begin{cases}x_t & \text{si hay valor}\\ \tilde x_{t-1}(1+\pi_t) & \text{si está en blanco}\end{cases}\qquad S_1=1,\ \ S_t=S_{t-1}(1+g_t)
$$

**Notas**

- $g_t$ es el aumento salarial de PREMISES; si está en blanco, $g_t=\pi_t+$ aumento real.

> **Produce →** $f$, $\rho$, $S$ y la regla de arrastre.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-2"></a>
### Paso 2 · Ingresos
**Qué hace.** Para cada programa de Demand (preparatoria, licenciatura, posgrado o los que agregue el usuario): alumnos × colegiatura neta, con la colegiatura arrastrada con inflación y prorrateada por $\rho$. A eso se suman los otros ingresos, prorrateados por $f$.

**Fórmulas**

$$
R_t=\sum_p V_{p,t}\,\tilde P_{p,t}\,\rho_t+f_t\sum_o x_{o,t},\qquad V_t=\sum_p V_{p,t}\ \ (\text{matrícula total})
$$

> **Produce →** $R$ (ingreso total) y $V$ (alumnos), que es el driver de volumen de los gastos.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-3"></a>
### Paso 3 · Becas y descuentos
**Qué hace.** La colegiatura de Demand ya es **neta** de becas. Para reportar cuánto se otorgó, se reconstruye la colegiatura bruta de cada programa con su beca promedio (Industry › Academic programs, buscada por nombre del programa o por key). Es solo indicador: no cambia el ingreso.

**Fórmulas**

$$
B_t=\sum_p\Big(\frac{R_{p,t}}{1-b_p}-R_{p,t}\Big)\qquad(b_p<1)
$$

> **Produce →** $B$ (becas otorgadas), que usa el indicador de tasa de becas.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-4"></a>
### Paso 4 · Nómina
**Qué hace.** Para cada puesto, el costo mensual total es el sueldo base más **todas** las columnas de % de Positions (IMSS, INFONAVIT, SAR, impuesto sobre nómina y las que agregue el usuario), más aguinaldo y prima vacacional. El ISR se retiene al empleado, así que no se suma. La nómina anual se multiplica por plantilla, 12, índice salarial y $f$. Si la clasificación empieza con *Academic*, es nómina académica (costo del servicio); si no, administrativa.

**Fórmulas**

$$
c_j=w_j\Big(1+\sum_q r_{j,q}\Big)+\frac{w_j}{30}\cdot\frac{A_j}{12}+\frac{w_j}{30}\cdot\frac{D_j v_j}{12},\qquad N_{j,t}=c_j\,n_{j,t}\cdot12\cdot S_t\cdot f_t
$$

$$
NA_t=\sum_{j\in\text{Academic}}N_{j,t},\qquad NAD_t=\sum_{j\notin\text{Academic}}N_{j,t},\qquad H_t=\sum_j n_{j,t}
$$

**Notas**

- $A_j$ son los días de aguinaldo, $D_j$ los días de vacaciones y $v_j$ la prima vacacional.

> **Produce →** $NA$ (académica), $NAD$ (administrativa) y la plantilla $H$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-5"></a>
### Paso 5 · Gastos de operación
**Qué hace.** La unidad de cada renglón de Expenses decide cómo se anualiza su monto (ya arrastrado con inflación): por mes ×12, por año, por empleado (× $H$), por alumno (× $V$) o como % del ingreso. Todos los renglones suman a un solo total de gastos de operación. Una unidad desconocida da 0 y un *warning*.

**Fórmulas**

$$
GO_t=\sum_e G_{e,t}
$$

| Unidad | Monto anual $G_{e,t}$ |
|---|---|
| pesos por mes | $\tilde a\cdot12\cdot f_t$ |
| pesos por año | $\tilde a\cdot f_t$ |
| por empleado por mes | $\tilde a\cdot H_t\cdot12\cdot f_t$ |
| por unidad (alumno) por mes | $\tilde a\cdot V_t\cdot12\cdot f_t$ |
| % del ingreso | $\tilde a\cdot R_t$ |

> **Produce →** $GO$ (gastos de operación).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-6"></a>
### Paso 6 · Estado de resultados hasta EBITDA
**Qué hace.** El costo del servicio es el costo académico directo (% del ingreso) más la nómina académica. El margen académico es el ingreso menos ese costo. Al margen se le restan la nómina administrativa, los gastos de operación y los otros costos que PREMISES da como % del ingreso (indirecto, de venta y administrativo).

**Diagrama**

```mermaid
flowchart LR
  R["Ingreso R"] --> CD["Costo directo = k_dir × R"]
  CD --> CS["Costo del servicio"]
  NA["Nómina académica"] --> CS
  R --> MA["Margen académico = R − CS"]
  CS --> MA
  MA --> E["EBITDA"]
  NAD["Nómina administrativa"] --> E
  GO["Gastos de operación"] --> E
  OP["Otros % del ingreso<br/>indirecto + venta + admin."] --> E
```

**Fórmulas**

$$
CD_t=k^{dir}_tR_t,\qquad CS_t=CD_t+NA_t,\qquad MA_t=R_t-CS_t
$$

$$
OP_t=R_t\,(k^{ind}_t+k^{com}_t+k^{adm}_t),\qquad EBITDA_t=MA_t-NAD_t-GO_t-OP_t
$$

> **Produce →** $CS$, $MA$ y $EBITDA$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-7"></a>
### Paso 7 · Inversión y depreciación
**Qué hace.** Hay dos fuentes. La depreciación de los **activos existentes** del campus viene ya calculada por año en Industry › Supporting series. La **inversión nueva** (plan de inversión y activos fijos) se deprecia en línea recta con la tasa de su clase en su año de compra, desde ese año y hasta agotar su costo. Una clase sin tasa genera un *warning*.

**Fórmulas**

$$
K_t=\sum_i A_i\,\mathbf{1}[y_i=y_t],\qquad D^{new}_{i,t}=\mathbf{1}[y_t\ge y_i]\min\Big(A_i\delta_i,\ A_i-\sum_{s<t}D^{new}_{i,s}\Big)
$$

$$
D_t=D^{ex}_t+\sum_iD^{new}_{i,t}
$$

> **Produce →** $K$ (inversión del año) y $D$ (depreciación total).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-8"></a>
### Paso 8 · PTU, ISR y superávit
**Qué hace.** El EBIT es el EBITDA menos la depreciación. La PTU se calcula sobre el EBIT positivo, y el ISR sobre el superávit antes de impuestos positivo. Un año con pérdida no paga impuestos, y en esta familia no hay pérdidas fiscales por amortizar (así lo hace el template).

**Fórmulas**

$$
EBIT_t=EBITDA_t-D_t,\qquad PTU_t=\tau^{PTU}_t\max(EBIT_t,0)
$$

$$
SAI_t=EBIT_t-PTU_t,\qquad ISR_t=\tau^{ISR}_t\max(SAI_t,0),\qquad SUP_t=SAI_t-ISR_t
$$

> **Produce →** $PTU$, $ISR$ y $SUP$ (superávit del año).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-9"></a>
### Paso 9 · Capital de trabajo
**Qué hace.** Las cuentas por cobrar son los días de cobro del ingreso. Las cuentas por pagar son los días de pago del costo directo, los gastos de operación y los otros costos como % del ingreso. El cambio Δ es contra el año anterior, empezando en 0.

**Fórmulas**

$$
CxC_t=R_t\frac{d^C_t}{365},\qquad CxP_t=(CD_t+GO_t+OP_t)\frac{d^P_t}{365}
$$

> **Produce →** $CxC$, $CxP$, $\Delta CxC$ y $\Delta CxP$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-10"></a>
### Paso 10 · Flujo de efectivo
**Qué hace.** El flujo libre es el superávit más la depreciación (no es efectivo), menos el aumento de clientes, más el aumento de proveedores, menos la inversión. El efectivo se encadena desde el efectivo inicial. No hay préstamos ni aportaciones.

**Diagrama**

```mermaid
flowchart LR
  SUP["Superávit"] --> FCF["Flujo libre"]
  D["(+) Depreciación"] --> FCF
  CXC["(−) Aumento de clientes"] --> FCF
  CXP["(+) Aumento de proveedores"] --> FCF
  K["(−) Inversión"] --> FCF
  C0["Efectivo del año anterior"] --> C["Efectivo final"]
  FCF --> C
  C -->|año siguiente| C0
```

**Fórmulas**

$$
FCF_t=SUP_t+D_t-\Delta CxC_t+\Delta CxP_t-K_t,\qquad C_t=C_{t-1}+FCF_t
$$

> **Produce →** $FCF$ (flujo libre) y $C$ (efectivo final).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-11"></a>
### Paso 11 · Indicadores clave
**Qué hace.** Razones del negocio educativo por año. Si el denominador es 0, el indicador vale 0.

| Indicador | Fórmula |
|---|---|
| Margen EBITDA / margen de superávit | $EBITDA/R$, $SUP/R$ |
| Nómina total ÷ ingreso | $(NA+NAD)/R$ |
| Tasa de becas | $B/(B+R^{colegiaturas})$ |
| Alumnos por académico | $V/H^{Academic}$ |
| Ingreso por alumno | $R/V$ |
| Costo por alumno (antes de depreciación) | $(CS+NAD+GO+OP)/V$ |
| Factor de carga promedio | $\sum_j c_jn_j/\sum_j w_jn_j$ |
| Activo fijo neto | $AF^{ex}+\sum_{s\le t}K_s-\sum_{s\le t}D_s$ |

> **Produce →** 9 indicadores por año, entre ellos el activo fijo neto que usa el balance.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-12"></a>
### Paso 12 · Balance general (calculado por TECBooks)
**Qué hace.** El template no tiene balance; TECBooks lo arma con los mismos flujos. El capital inicial es el efectivo inicial más el campus existente más las compras anteriores al horizonte. El único pasivo son los proveedores, y el capital crece con el superávit. El check debe dar 0.

**Fórmulas**

$$
CC^0=C_0+AF^{ex}+\sum_{y_i<y_1}A_i,\qquad AT_t=C_t+CxC_t+AFN_t
$$

$$
CC_t=CC^0+\sum_{s\le t}SUP_s,\qquad \text{Check}_t=AT_t-(CxP_t+CC_t)=0
$$

> **Produce →** Activo, pasivo, capital y el check.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-13"></a>
### Paso 13 · Evaluación: TREMA, VPN, TIR, recuperación y decisión
**Qué hace.** La misma metodología de las demás familias Standard sobre el flujo libre del proyecto (sin deuda). La TREMA es el promedio de la tasa mínima de mercado más el promedio de la inflación más el promedio de la prima de riesgo. En el VPN el primer año no se descuenta. Un campus que ya existe casi nunca tiene flujos negativos: entonces **no hay TIR** (el flujo no cambia de signo) y el modelo no da decisión, solo el VPN. Si en cambio el flujo nunca es positivo (VPN negativo), tampoco hay TIR, pero el proyecto se **rechaza**.

**Fórmulas**

$$
TREMA=\overline{r^{mkt}}+\overline{\pi}+\overline{\theta},\qquad VPN=\sum_{t=1}^{T}\frac{FCF_t}{(1+TREMA)^{t-1}}
$$

$$
TIR:\ \sum_t\frac{FCF_t}{(1+r^*)^t}=0,\qquad PB=\min\Big\{t-1:\sum_{s\le t}FCF_s\ge0\Big\},\qquad \text{Aceptar}\iff TIR\ge TREMA
$$

> **Produce →** VPN, TIR (o ninguna), recuperación y decisión (sin TIR: rechazo si el VPN es negativo, ninguna si no).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="ejemplo"></a>

## Ejemplo resuelto: template Human Capital (3 programas)

Archivo `human_capital.xlsx`: horizonte 2026–2036, opera desde enero de 2026, con 3 programas (preparatoria, licenciatura y posgrado), 16 puestos, 19 gastos y 5 renglones de inversión.

| Concepto | Valor |
|---|---:|
| Ingreso 2026 → 2036 | 1,326,163,778 → 2,502,021,055 |
| Costo del servicio 2026 | 644,189,027 |
| Margen académico 2026 | 681,974,751 |
| EBITDA 2026 | 259,804,671 |
| Depreciación 2026 (existente + nueva) | 117,427,500 |
| Superávit 2026 → 2036 | 142,377,171 → 490,183,949 |
| Flujo libre 2026 / 2027 | 1,279,627 / 66,373,101 |
| Efectivo final 2026 (inicial 300 M) | 301,279,627 |
| Flujo libre acumulado 2036 | 3,172,488,659 |
| Check del balance, todos los años | 0 |
| TREMA | 3.54 % |
| VPN del proyecto | 2,512,450,249 |
| TIR | no existe (el flujo nunca es negativo) |
| Recuperación | 0 años |
| **Decisión** | **Sin decisión: no hay TIR (el VPN es positivo)** |

> **Lectura.** El campus ya existe y opera desde el primer año, así que el flujo libre es positivo siempre: el proyecto se recupera en el año 0 y la TIR no está definida. Por eso el modelo no da Aceptar/Rechazar; lo que hay que leer es el VPN, que es positivo.
