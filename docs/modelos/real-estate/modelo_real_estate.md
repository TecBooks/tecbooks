<!-- GENERADO por docs/modelos/_generador/build.mjs desde modelo.data.mjs: no editar a mano. -->
# Modelo matemático y causal: Real Estate (Rent, Sale y Hospitality)

Qué calcula TECBooks con un Excel de la familia **Real Estate**: paso por paso y en el orden del código, desde que lee las hojas hasta la decisión **Aceptar / Rechazar**. El selector Industry › `business_model` elige entre tres modelos de negocio: **Rent** (renta de oficinas o locales), **Sale** (desarrollo para vender) y **Hospitality** (hotel).

Código: `RealEstateModel.js` (hereda de `StandardFamilyModel`) y los componentes `StandardInputs`, `StandardPayroll`, `StandardExpenses`, `StandardDepreciation`, `StandardLoan` y `Evaluation`.

| Formato | Para qué |
|---|---|
| Este Markdown | Leer en GitHub o VS Code: Mermaid y fórmulas sin instalar nada |
| [modelo_real_estate.html](modelo_real_estate.html) | Grafo causal interactivo (clic en un nodo) |
| [modelo_real_estate.pdf](modelo_real_estate.pdf) | Imprimir o compartir |
| [modelo_real_estate.tex](modelo_real_estate.tex) | Fuente LaTeX del documento formal |

> **Cómo se comprueba.** Las pruebas (`standardFamilies.test.js`) comparan renglón por renglón el modelo con la hoja *Operaciones* en 6 Excel: el template en sus 3 modelos de negocio y 3 proyectos de ejemplo con renglones agregados. Se comparan todos los estados, la evaluación, el punto de equilibrio y el calendario mensual del préstamo (132 meses).

> **Regla de lectura dinámica.** Ninguna fórmula usa una celda fija. Las tablas se leen por la *key* o etiqueta de cada renglón, y cada Σ recorre **todos** los renglones que tenga la tabla. Si el usuario agrega un puesto, gasto, inversión o activo fijo, entra solo en su suma. Lo que no se puede calcular (una unidad de gasto desconocida, una clase sin tasa, un segundo préstamo) se reporta como *warning*.

<a id="indice"></a>

## Índice

1. [Mapa rápido](#mapa)
2. [Modelo causal completo](#causal)
3. [Notación](#notacion)
4. [Pasos del cálculo](#pasos) (19 pasos)
5. [Ejemplo resuelto](#ejemplo)

---

<a id="mapa"></a>

## Mapa rápido

| Paso | Qué calcula | Produce |
|---:|---|---|
| [0](#paso-0) | Lectura del Excel | Entradas de General, PREMISES, Industry, Demand, Capacity, Employees, Expenses, Investment y Financing. |
| [1](#paso-1) | Calendario: factores e índices | $f$, $\rho$, $I$, $S$ y la regla de arrastre. |
| [2](#paso-2) | Modelo de negocio y bandera de operación | $BM$ y la bandera $b$. |
| [3](#paso-3) | Ingresos | $R$ (ingreso neto) y $V$ (volumen total). |
| [4](#paso-4) | Nómina | $DL$, $IL$, $EN$, $AP$ y la plantilla $H$. |
| [5](#paso-5) | Gastos de operación | $PC$ (costos fijos del inmueble) y $AE$ (gastos administrativos). |
| [6](#paso-6) | Drivers operativos | $U$ (lo usa el punto de equilibrio) y $u$. |
| [7](#paso-7) | Inversión y depreciación | $K$ (inversión total), $D$ (depreciación), activo fijo bruto y depreciación acumulada. |
| [8](#paso-8) | Inventario inmobiliario (solo Sale) | $COGS$ (costo de venta) e $INV$ (inventario al cierre). |
| [9](#paso-9) | Préstamo de construcción | $DR$ (disposiciones), $I^{fin}$ (intereses), $Pr$ (principal) y $L$ (saldo al cierre). |
| [10](#paso-10) | Estado de resultados (hasta UAI) | $CT$, $GP$, $OI$ y $UAI$. |
| [11](#paso-11) | Impuestos y utilidad neta | $TX$ (PTU + ISR) y $NI$ (utilidad neta). |
| [12](#paso-12) | Capital de trabajo | $CxC$, $CxP$ y sus cambios $\Delta$ (contra el año anterior, empezando en 0). |
| [13](#paso-13) | Flujo de efectivo con aportaciones automáticas | $E$ (aportaciones) y $C$ (efectivo final). |
| [14](#paso-14) | Balance general | Activo, pasivo, capital y el check. |
| [15](#paso-15) | Flujos de evaluación | $NOI$, $FCF$ (proyecto) y $FCFE$ (accionista). |
| [16](#paso-16) | TREMA, VPN, TIR, recuperación y decisión | VPN, TIR, recuperación y decisión (proyecto y accionista). |
| [17](#paso-17) | Punto de equilibrio | Unidades e ingreso de equilibrio, y unidades para la utilidad objetivo $\Pi^*$. |
| [18](#paso-18) | Razones financieras | 19 razones por año. |

```mermaid
flowchart TD
  P0["0 · Lectura del Excel"]
  P1["1 · Calendario: factores e índices"]
  P2["2 · Modelo de negocio y bandera de operación"]
  P3["3 · Ingresos"]
  P4["4 · Nómina"]
  P5["5 · Gastos de operación"]
  P6["6 · Drivers operativos"]
  P7["7 · Inversión y depreciación"]
  P8["8 · Inventario inmobiliario (solo Sale)"]
  P9["9 · Préstamo de construcción"]
  P10["10 · Estado de resultados (hasta UAI)"]
  P11["11 · Impuestos y utilidad neta"]
  P12["12 · Capital de trabajo"]
  P13["13 · Flujo de efectivo con aportaciones automáticas"]
  P14["14 · Balance general"]
  P15["15 · Flujos de evaluación"]
  P16["16 · TREMA, VPN, TIR, recuperación y decisión"]
  P17["17 · Punto de equilibrio"]
  P18["18 · Razones financieras"]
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
  P13 --> P14
  P14 --> P15
  P15 --> P16
  P16 --> P17
  P17 --> P18
```

---

<a id="causal"></a>

## Modelo causal completo

Cada flecha `X → Y` significa "**Y se calcula con X**". El grafo no tiene ciclos: se calcula de una sola pasada.

```mermaid
flowchart LR
  subgraph G_input["Entradas (hojas)"]
    GEN["General<br/>años, inicio, efectivo"]
    PRE["PREMISES<br/>inflación, ISR, %, días"]
    IND["Industry<br/>modelo, κ, mínimo"]
    DEM["Demand<br/>volumen, precio"]
    EMP["Employees<br/>puestos, plantilla"]
    EXP["Expenses<br/>renglones, unidad"]
    INVS["Investment<br/>capex, activos"]
    FIN["Financing<br/>préstamo, aportes"]
    CAP["Capacity<br/>capacidad, rendimiento"]
  end
  subgraph G_calendar["Calendario / selector"]
    F["f, ρ<br/>factores de año"]
    IDX["I, S<br/>inflación / salario"]
    BM["BM, b<br/>modelo y bandera"]
  end
  subgraph G_driver["Drivers"]
    R["Ingresos<br/>R, V"]
    N["Nómina<br/>DL, IL, EN, AP"]
    G["Gastos<br/>PC, AE"]
    U["Unidades<br/>U, utilización"]
    D["Inversión / dep.<br/>K, D"]
    INV["Inventario<br/>COGS, INV (Sale)"]
    L["Préstamo<br/>DR, I, Pr, L"]
  end
  subgraph G_statement["Estados financieros"]
    IS["Resultados<br/>GP, OI, UAI"]
    TX["Impuestos<br/>PTU, ISR, NI"]
    WC["Capital trabajo<br/>CxC, CxP"]
    CF["Flujo efectivo<br/>aportes, C"]
    BS["Balance<br/>check = 0"]
  end
  subgraph G_evaluation["Evaluación"]
    FCF["Flujos evaluación<br/>NOI, FCF, FCFE"]
    TR["TREMA<br/>mercado + π + riesgo"]
    DEC["VPN, TIR, PB<br/>decisión"]
    BE["Punto equilibrio<br/>Q, ingreso"]
    RT["Razones<br/>DSCR, LTV, ROE…"]
  end
  GEN --> F
  DEM --> F
  PRE --> IDX
  IND --> BM
  DEM --> R
  F --> R
  IDX --> R
  EMP --> N
  IDX --> N
  F --> N
  EXP --> G
  R --> G
  N --> G
  IND --> G
  IDX --> G
  CAP --> U
  R --> U
  INVS --> D
  PRE --> D
  BM --> D
  D --> INV
  R --> INV
  BM --> INV
  INVS --> INV
  FIN --> L
  D --> L
  IND --> L
  PRE --> L
  R --> IS
  N --> IS
  G --> IS
  D --> IS
  INV --> IS
  L --> IS
  PRE --> IS
  IS --> TX
  PRE --> TX
  IS --> WC
  R --> WC
  PRE --> WC
  WC --> CF
  TX --> CF
  L --> CF
  D --> CF
  FIN --> CF
  GEN --> CF
  IND --> CF
  CF --> BS
  TX --> BS
  L --> BS
  INV --> BS
  D --> BS
  IS --> FCF
  TX --> FCF
  WC --> FCF
  L --> FCF
  BM --> FCF
  IND --> FCF
  PRE --> TR
  FCF --> DEC
  TR --> DEC
  U --> BE
  G --> BE
  N --> BE
  L --> BE
  R --> BE
  INV --> BE
  BS --> RT
  FCF --> RT
  L --> RT
```

**Efectos causales clave**

- **Modelo de negocio → todo.** $BM$ decide qué producto vende, si hay inventario y costo de venta (Sale), cuándo deja de operar el inmueble y si hay valor residual.
- **Inversión → préstamo → intereses → impuestos.** Más inversión significa más disposición y más intereses. Los intereses bajan los impuestos, pero solo entran al flujo del accionista, no al del proyecto.
- **Faltante de efectivo → aportación.** El socio cubre el efectivo mínimo. Cambia el capital del balance, pero no el flujo libre.
- **NOI → valor residual → TIR.** En Rent y Hospitality, NOI ÷ κ suele ser el flujo más grande, así que la TIR es muy sensible a la *exit cap rate*.

---

<a id="notacion"></a>

## Notación

| Símbolo | Significado | Origen (hoja › key) |
|---|---|---|
| $t=1..T,\ y_t$ | Año de proyección y su año calendario | General |
| $y^{op},\ m$ | Primer año de operación y mes de inicio | General › `first_operating_year`, `operations_start_month` |
| $\pi_t$ | Inflación | PREMISES › `inflation_mexico` |
| $\tau^{ISR}_t,\ \tau^{PTU}_t$ | Tasas de ISR y PTU | PREMISES › `income_tax_rate`, `employee_profit_sharing_rate` |
| $\delta_{c,t}$ | Tasa de depreciación de la clase $c$ | PREMISES › Depreciation rates |
| $k^{dir},\ k^{ind},\ k^{com}$ | Costo directo, indirecto y comisiones como % del ingreso | PREMISES › `direct_cost`, `indirect_cost`, `selling_expenses` |
| $d^C,\ d^P$ | Días de cobro y de pago | PREMISES › `collection_days`, `payment_days` |
| $BM$ | Modelo de negocio: Rent, Sale o Hospitality | Industry › `business_model` |
| $y^b,\ y^{close}$ | Inicio de operación del inmueble y cierre de ventas (Sale) | Industry › `building_operation_start_year`, `sales_close_year` |
| $\kappa$ | Tasa de capitalización de salida (*exit cap rate*) | Industry › `exit_cap_rate` |
| $\underline{C},\ W_0$ | Efectivo mínimo y capital de trabajo inicial | Industry › `minimum_cash_balance`, `initial_working_capital` |
| $V_{p,t},\ P_{p,t}$ | Volumen y precio del producto $p$ | Demand |
| $n_{j,t},\ w_j$ | Plantilla y sueldo base mensual del puesto $j$ | Employees |
| $a_{e,t}$ | Monto del renglón de gasto $e$ | Expenses |
| $A_i,\ y_i,\ c_i$ | Monto, año y clase de la compra $i$ | Investment |

$\mathbf{1}[\cdot]$ vale 1 si la condición se cumple y 0 si no.

---

<a id="pasos"></a>

## Pasos del cálculo

<a id="paso-0"></a>
### Paso 0 · Lectura del Excel
**Qué hace.** `StandardReader` guarda todas las tablas de todas las hojas, completas, en `cbm.standard.sheets`. `standardModel` les da nombre a las secciones que el modelo usa, y `StandardInputs` es la única puerta por la que el modelo lee datos (años, consultas por key, calendario).

> **Produce →** Entradas de General, PREMISES, Industry, Demand, Capacity, Employees, Expenses, Investment y Financing.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-1"></a>
### Paso 1 · Calendario: factores e índices
**Qué hace.** Calcula qué fracción de cada año opera el negocio ($f$), qué fracción del volumen se vende ($\rho$, que usa la estacionalidad mensual en el primer año), el índice de inflación y el índice salarial. Un año en blanco en las tablas de precios y gastos toma el año anterior × (1 + inflación).

**Diagrama**

```mermaid
flowchart LR
  GEN["General<br/>primer año, mes de inicio"] --> F["f operación"]
  DEM["Demand<br/>estacionalidad"] --> RHO["ρ ingresos"]
  F --> RHO
  PRE["PREMISES<br/>inflación, aumento salarial"] --> I["Índice de inflación I"]
  PRE --> S["Índice salarial S"]
  I --> CARRY["Arrastre: año en blanco = año anterior × (1 + π)"]
```

**Fórmulas**

$$
f_t=\begin{cases}0 & y_t<y^{op}\\ \frac{13-m}{12} & y_t=y^{op}\\ 1 & y_t>y^{op}\end{cases}\qquad \rho_{y^{op}}=\frac{\sum_{k=m}^{12}s_k}{\sum_{k=1}^{12}s_k}\ \ (\text{sin estacionalidad: }\rho=f)
$$

$$
I_1=1,\ I_t=I_{t-1}(1+\pi_t);\qquad \tilde x_t=\begin{cases}x_t & \text{si hay valor}\\ \tilde x_{t-1}(1+\pi_t) & \text{si está en blanco}\end{cases}
$$

$$
S_1=1,\qquad S_t=S_{t-1}(1+g_t)
$$

**Notas**

- $g_t$ es el aumento salarial de PREMISES; si está en blanco, $g_t=\pi_t+$ aumento real.

> **Produce →** $f$, $\rho$, $I$, $S$ y la regla de arrastre.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-2"></a>
### Paso 2 · Modelo de negocio y bandera de operación
**Qué hace.** Industry › `business_model` elige Rent, Sale o Hospitality (si no se reconoce, se usa Rent). La bandera $b$ dice en qué años opera el inmueble: desde el año de inicio de operación y, en Sale, solo hasta el año de cierre de ventas. El modelo decide qué producto tiene volumen, si hay inventario y costo de venta, y si existe valor residual.

**Diagrama**

```mermaid
flowchart LR
  BM{"business_model"}
  BM -->|Rent| R1["Producto: m² rentable<br/>valor residual = NOI ÷ κ"]
  BM -->|Hospitality| H1["Producto: cuartos-noche<br/>valor residual = NOI ÷ κ"]
  BM -->|Sale| S1["Producto: m² vendible<br/>terreno + edificio = inventario<br/>costo de venta = c_dev × V<br/>b = 0 después del cierre<br/>sin valor residual"]
```

**Fórmulas**

$$
b_t=\mathbf{1}[y_t\ge y^b]\cdot\big(\mathbf{1}[BM\ne\text{Sale}]+\mathbf{1}[BM=\text{Sale}]\,\mathbf{1}[y_t\le y^{close}]\big)
$$

**Notas**

- Si falta $y^b$, se usa $y^{op}$; si falta $y^{close}$, el inmueble nunca cierra.

> **Produce →** $BM$ y la bandera $b$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-3"></a>
### Paso 3 · Ingresos
**Qué hace.** Suma volumen × precio de cada producto de Demand, con el precio arrastrado con inflación y prorrateado por $\rho$. En el template hay un producto por modelo de negocio y solo el elegido tiene volumen. A eso se suman los otros ingresos, prorrateados por $f$.

**Fórmulas**

$$
R_t=\sum_p V_{p,t}\,\tilde P_{p,t}\,\rho_t+f_t\sum_o x_{o,t},\qquad V_t=\sum_pV_{p,t}
$$

> **Produce →** $R$ (ingreso neto) y $V$ (volumen total).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-4"></a>
### Paso 4 · Nómina
**Qué hace.** Para cada puesto, el costo mensual total es el sueldo base más **todas** las columnas de % de Positions (incluidas las que agregue el usuario), más aguinaldo y prima vacacional. El ISR se retiene al empleado, así que no se suma. La nómina anual se multiplica por plantilla, 12, índice salarial y factor de operación, y se agrupa por la clasificación del puesto.

**Fórmulas**

$$
c_j=w_j\Big(1+\sum_q r_{j,q}\Big)+\frac{w_j}{30}\cdot\frac{A_j}{12}+\frac{w_j}{30}\cdot\frac{D_jv_j}{12}
$$

$$
N_{j,t}=c_j\,n_{j,t}\cdot12\cdot S_t\cdot f_t
$$

**Notas**

- $A_j$ son los días de aguinaldo, $D_j$ los días de vacaciones y $v_j$ la prima vacacional.
- Clasificación Direct → $DL$, Indirect → $IL$, Engineering → $EN$, cualquier otra → administrativa $AP$. La plantilla total es $H_t=\sum_j n_{j,t}$.

> **Produce →** $DL$, $IL$, $EN$, $AP$ y la plantilla $H$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-5"></a>
### Paso 5 · Gastos de operación
**Qué hace.** La unidad de cada renglón de Expenses decide cómo se anualiza su monto (ya arrastrado con inflación). Después se agrupa: si el renglón base de Industry › Operating expense base es *Property* o *Utilities*, va a costos fijos del inmueble; si no, a gastos administrativos.

**Fórmulas**

$$
PC_t=\sum_{e\in\text{Property/Utilities}}G_{e,t},\qquad AE_t=\sum_{e\notin\text{Property/Utilities}}G_{e,t}
$$

| Unidad | Monto anual $G_{e,t}$ |
|---|---|
| pesos por mes | $\tilde a\cdot12\cdot f_t$ |
| pesos por año | $\tilde a\cdot f_t$ |
| por empleado por mes | $\tilde a\cdot H_t\cdot12\cdot f_t$ |
| por empleado | $\tilde a\cdot H_t\cdot f_t$ |
| por unidad por mes | $\tilde a\cdot V_t\cdot12\cdot f_t$ |
| por unidad | $\tilde a\cdot V_t\cdot f_t$ |
| % del ingreso | $\tilde a\cdot R_t$ |
| desconocida | 0 y un *warning* |

> **Produce →** $PC$ (costos fijos del inmueble) y $AE$ (gastos administrativos).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-6"></a>
### Paso 6 · Drivers operativos
**Qué hace.** Las unidades atendidas son el volumen entre el rendimiento de servicio (si está en blanco, vale 1). La utilización es esas unidades entre la capacidad anual de Capacity.

**Fórmulas**

$$
U_t=\frac{V_t}{q_t},\qquad u_t=\frac{U_t}{K^{cap}_t}
$$

> **Produce →** $U$ (lo usa el punto de equilibrio) y $u$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-7"></a>
### Paso 7 · Inversión y depreciación
**Qué hace.** Cada monto del plan de inversión y cada activo fijo es una compra con monto, año y clase. Se deprecia en línea recta con la tasa de su clase en su año de compra, desde ese año y hasta agotar su costo. Edificios y maquinaria solo se deprecian mientras $b=1$; las demás clases, todos los años. En Sale, terreno y edificio no se deprecian: son inventario.

**Diagrama**

```mermaid
flowchart LR
  CAPEX["Investment › plan de inversión<br/>(monto por año)"] --> COMPRA["Compra i: monto, año, clase"]
  FA["Investment › activos fijos<br/>(cantidad × costo, año)"] --> COMPRA
  COMPRA --> K["Inversión K"]
  COMPRA --> KEEP{"¿Sale y clase<br/>terreno o edificio?"}
  KEEP -->|sí| INV["Inventario (paso 8)"]
  KEEP -->|no| DEP["D = min(A·δ, A − acumulado)"]
  RATE["PREMISES › tasa δ de la clase<br/>en el año de compra"] --> DEP
  B["Bandera b (edificios y maquinaria)"] --> DEP
```

**Fórmulas**

$$
K_t=\sum_iA_i\,\mathbf{1}[y_i=y_t]
$$

$$
D_{i,t}=\mathbf{1}[y_t\ge y_i]\cdot\alpha_{c_i,t}\cdot\min\Big(A_i\delta_i,\ A_i-\sum_{s<t}D_{i,s}\Big),\qquad \alpha_{c,t}=\begin{cases}b_t & \text{edificios, maquinaria}\\ 1 & \text{otras clases}\end{cases}
$$

$$
D_t=\sum_iD_{i,t},\qquad AF^{bruto}_t=\sum_iA_i\,\mathbf{1}[y_i\le y_t],\qquad DA_t=\sum_{s\le t}D_s
$$

**Notas**

- Una clase sin tasa en PREMISES genera un *warning* y no se deprecia.

> **Produce →** $K$ (inversión total), $D$ (depreciación), activo fijo bruto y depreciación acumulada.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-8"></a>
### Paso 8 · Inventario inmobiliario (solo Sale)
**Qué hace.** En Sale, la inversión en terreno y edificio se acumula como inventario, y cada m² vendido sale del inventario como costo de venta, al costo de desarrollo por m². En Rent y Hospitality todo esto vale 0.

**Fórmulas**

$$
DS_t=\mathbf{1}[\text{Sale}](K_t-K^{AF}_t),\qquad COGS_t=\mathbf{1}[\text{Sale}]\,c^{dev}V_t,\qquad INV_t=\sum_{s\le t}DS_s-\sum_{s\le t}COGS_s
$$

**Notas**

- $K^{AF}_t$ es la inversión que sí entra a activo fijo. $c^{dev}$ viene de BOM › `development_cost_per_saleable_m2` (si falta, es la suma de los costos unitarios de la BOM).

> **Produce →** $COGS$ (costo de venta) e $INV$ (inventario al cierre).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-9"></a>
### Paso 9 · Préstamo de construcción
**Qué hace.** Cada año se dispone un % de la inversión (el primer año también del capital de trabajo inicial), en el primer mes del año. La tasa es fija: base del año 1 más el *spread*. Después de la gracia se paga un principal mensual igual; el interés mensual se calcula sobre el saldo más la disposición del mes. El interés va a resultados y el principal solo al flujo. Si hay más de un préstamo con datos, solo se calcula el primero y se genera un *warning*.

**Diagrama**

```mermaid
sequenceDiagram
  participant K as Inversión K
  participant B as Base B
  participant L as Préstamo
  participant IS as Resultados
  participant CF as Flujo de efectivo
  K->>B: B = K (+ capital de trabajo en el año 1)
  B->>L: disposición = φ·B (+ monto fijo en el año 1)
  Note over L: tasa fija = base del año 1 + spread<br/>principal mensual = Σ disposiciones ÷ (plazo − gracia)
  loop cada mes
    L->>L: interés = (saldo + disposición) · tasa / 12
    L->>L: principal después de la gracia, con tope en el saldo
  end
  L->>IS: intereses del año
  L->>CF: disposiciones, intereses y principal
```

**Fórmulas**

$$
B_t=K_t+\mathbf{1}[t=1]W_0,\qquad DR_t=\mathbf{1}[y_t\ge y^d]\big(\phi B_t+\mathbf{1}[t=1]F\big),\qquad i=i^{base}_1+s
$$

$$
p=\frac{\sum_tDR_t}{M-g};\quad Int_k=(Bal_{k-1}+DR_k)\frac{i}{12};\quad Prin_k=\mathbf{1}[k>g]\min(p,\ Bal_{k-1}+DR_k);\quad Bal_k=Bal_{k-1}+DR_k-Prin_k
$$

**Notas**

- $M$ es el plazo en meses y $g$ la gracia en meses.

> **Produce →** $DR$ (disposiciones), $I^{fin}$ (intereses), $Pr$ (principal) y $L$ (saldo al cierre).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-10"></a>
### Paso 10 · Estado de resultados (hasta UAI)
**Qué hace.** Costos = costo de venta + nómina operativa + costos indirectos y directos (% del ingreso) + costos fijos del inmueble. Gastos de operación = administración (nómina y gastos) + depreciación + comisiones. Al restar los intereses queda la utilidad antes de impuestos. El principal no es gasto: aparece solo como memo.

**Fórmulas**

$$
CT_t=COGS_t+DL_t+IL_t+EN_t+k^{ind}_tR_t+PC_t+k^{dir}_tR_t,\qquad GP_t=R_t-CT_t
$$

$$
OI_t=GP_t-\big(\underbrace{AP_t+AE_t}_{ADM_t}+D_t+\underbrace{k^{com}_tR_t}_{SE_t}\big),\qquad UAI_t=OI_t-I^{fin}_t
$$

> **Produce →** $CT$, $GP$, $OI$ y $UAI$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-11"></a>
### Paso 11 · Impuestos y utilidad neta
**Qué hace.** Las pérdidas fiscales se acumulan y se usan contra utilidades futuras. La PTU se calcula sobre la base gravable, y el ISR sobre la base menos la PTU. Es secuencial (las pérdidas pasan al año siguiente), pero no circular.

**Diagrama**

```mermaid
flowchart LR
  UAI["UAI"] --> USE["usada = min(saldo inicial, max(UAI, 0))"]
  L0["Pérdidas por amortizar al inicio"] --> USE
  UAI --> NEW["pérdida del año = max(−UAI, 0)"]
  USE --> BASE["Base = max(UAI, 0) − usada"]
  BASE --> PTU["PTU = tasa PTU × base"]
  BASE --> ISR["ISR = tasa ISR × (base − PTU)"]
  PTU --> NI["Utilidad neta = UAI − PTU − ISR"]
  ISR --> NI
  L0 --> L1["saldo final = inicial + pérdida − usada"]
  NEW --> L1
  USE --> L1
  L1 -->|año siguiente| L0
```

**Fórmulas**

$$
u_t=\min(L^0_t,\max(UAI_t,0)),\quad L^1_t=L^0_t+\max(-UAI_t,0)-u_t,\quad BF_t=\max(UAI_t,0)-u_t
$$

$$
PTU_t=\tau^{PTU}_tBF_t,\qquad ISR_t=\tau^{ISR}_t(BF_t-PTU_t),\qquad NI_t=UAI_t-PTU_t-ISR_t
$$

> **Produce →** $TX$ (PTU + ISR) y $NI$ (utilidad neta).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-12"></a>
### Paso 12 · Capital de trabajo
**Qué hace.** Las cuentas por cobrar son los días de cobro del ingreso. Las cuentas por pagar son los días de pago de los costos y gastos en efectivo; el costo de venta inmobiliario no es efectivo, por eso no cuenta.

**Fórmulas**

$$
CxC_t=R_t\frac{d^C_t}{365},\qquad CxP_t=(CT_t-COGS_t+ADM_t+SE_t)\frac{d^P_t}{365}
$$

> **Produce →** $CxC$, $CxP$ y sus cambios $\Delta$ (contra el año anterior, empezando en 0).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-13"></a>
### Paso 13 · Flujo de efectivo con aportaciones automáticas
**Qué hace.** Entradas: cobranza, disposiciones, aumento de proveedores y aportaciones capturadas. Salidas: nómina, gastos, comisiones, inversión, principal, intereses e impuestos. Si el efectivo queda por debajo del mínimo, el socio aporta la diferencia, así que el efectivo nunca baja del mínimo.

**Diagrama**

```mermaid
flowchart LR
  C0["Efectivo inicial"] --> X
  CO["Cobranza = R − ΔCxC"] --> X
  DR["Disposiciones"] --> X
  DCXP["ΔCxP"] --> X
  EP["Aportaciones capturadas"] --> X
  O["Salidas: nómina, gastos, comisiones,<br/>inversión, principal, intereses, impuestos"] --> X
  X["X = efectivo antes de aportar"] --> Q{"¿X menor que el mínimo?"}
  Q -->|sí| EA["Aportación automática = mínimo − X"]
  Q -->|no| Z["Aportación = 0"]
  EA --> C["Efectivo final = X + aportación"]
  Z --> C
  C -->|año siguiente| C0
```

**Fórmulas**

$$
X_t=C_{t-1}+(R_t-\Delta CxC_t)+DR_t+\Delta CxP_t+E^{plan}_t-O_t
$$

$$
E^{auto}_t=\max(\underline C-X_t,0),\qquad C_t=X_t+E^{auto}_t
$$

**Notas**

- $O_t$ son todas las salidas del año. El renglón automático del template no se cuenta dos veces.

> **Produce →** $E$ (aportaciones) y $C$ (efectivo final).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-14"></a>
### Paso 14 · Balance general
**Qué hace.** Activo = efectivo + clientes + inventario + activo fijo neto. Pasivo = porción circulante del préstamo (el principal del año siguiente) + proveedores + largo plazo. Capital = efectivo inicial + aportaciones + utilidades. El check debe dar 0 en todos los años, y las pruebas lo verifican.

**Fórmulas**

$$
AT_t=C_t+CxC_t+INV_t+AF^{bruto}_t-DA_t,\qquad PT_t=CxP_t+L_t
$$

$$
CC_t=C_0+\sum_{s\le t}E_s+\sum_{s\le t}NI_s,\qquad \text{Check}_t=AT_t-(PT_t+CC_t)=0
$$

> **Produce →** Activo, pasivo, capital y el check.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-15"></a>
### Paso 15 · Flujos de evaluación
**Qué hace.** NOI = utilidad bruta − comisiones. Flujo libre del proyecto = EBITDA + costo de venta (ya pagado como inversión) − inversión ± capital de trabajo − impuestos + valor residual. El valor residual es, en el último año, el NOI entre la *exit cap rate* (en Sale no hay). El flujo del accionista suma la deuda y liquida el saldo en el último año.

**Fórmulas**

$$
NOI_t=GP_t-SE_t,\qquad EBITDA_t=OI_t+D_t,\qquad VR_T=\mathbf{1}[BM\ne\text{Sale}]\frac{NOI_T}{\kappa}
$$

$$
FCF_t=EBITDA_t+COGS_t-K_t+(\Delta CxP_t-\Delta CxC_t)-TX_t+\mathbf{1}[t=T]\,VR_T
$$

$$
FCFE_t=FCF_t+DR_t-I^{fin}_t-Pr_t-\mathbf{1}[t=T]\,L_T
$$

> **Produce →** $NOI$, $FCF$ (proyecto) y $FCFE$ (accionista).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-16"></a>
### Paso 16 · TREMA, VPN, TIR, recuperación y decisión
**Qué hace.** La TREMA es el promedio de la tasa mínima de mercado más el promedio de la inflación más el promedio de la prima de riesgo. En el VPN el primer año no se descuenta (convención Standard). La TIR se busca por bisección; desplazar el exponente no cambia su raíz. La recuperación es el primer año en que el flujo acumulado es ≥ 0. Se acepta si TIR ≥ TREMA.

**Fórmulas**

$$
TREMA=\overline{r^{mkt}}+\overline{\pi}+\overline{\theta},\qquad VPN=\sum_{t=1}^{T}\frac{FCF_t}{(1+TREMA)^{t-1}}
$$

$$
TIR:\ \sum_t\frac{FCF_t}{(1+r^*)^t}=0,\qquad PB=\min\Big\{t-1:\sum_{s\le t}FCF_s\ge0\Big\},\qquad \text{Aceptar}\iff TIR\ge TREMA
$$

**Notas**

- La TIR y el VPN del accionista se calculan igual, sobre $FCFE$.

> **Produce →** VPN, TIR, recuperación y decisión (proyecto y accionista).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-17"></a>
### Paso 17 · Punto de equilibrio
**Qué hace.** En el año de análisis (Industry › `breakeven_analysis_year`), los costos fijos (administración, inmueble, nómina indirecta, de ingeniería y administrativa, más el servicio de deuda) se dividen entre el margen por unidad: el precio del producto del modelo elegido menos el costo variable unitario. Si el margen es ≤ 0, no hay punto de equilibrio.

**Fórmulas**

$$
CF=AE+PC+IL+EN+AP+Pr+I^{fin},\qquad cv=\mathbf{1}[\text{Sale}]c^{dev}+\frac{DL}{U}+\hat P(k^{dir}+k^{ind}+k^{com})
$$

$$
Q^{eq}=\frac{CF}{\hat P-cv},\qquad Q^{obj}=\frac{CF+\Pi^*}{\hat P-cv},\qquad \text{ingreso de equilibrio}=Q^{eq}\hat P
$$

> **Produce →** Unidades e ingreso de equilibrio, y unidades para la utilidad objetivo $\Pi^*$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-18"></a>
### Paso 18 · Razones financieras
**Qué hace.** Razones generales y razones propias del negocio inmobiliario, por año. Si el denominador es 0, la razón queda vacía.

| Razón | Fórmula |
|---|---|
| Liquidez / prueba ácida | $AC/PC^{tot}$, $(AC-INV)/PC^{tot}$ |
| Endeudamiento / capital | $PT/AT$, $CC/AT$ |
| Rotación de activos | $R/AT$ |
| Días de pago / cobro | $365\,CxP/CT$, $365\,CxC/R$ |
| Márgenes neto, operativo, EBITDA, NOI | $NI/R$, $OI/R$, $EBITDA/R$, $NOI/R$ |
| ROA / ROE | $NI/AT$, $NI/CC$ |
| Yield on cost | $NOI/\sum K^{plan}$ |
| Valor del inmueble / LTV | $NOI/\kappa$, $L/(NOI/\kappa)$ |
| DSCR / cobertura / debt yield | $NOI/(Pr+I^{fin})$, $EBITDA/I^{fin}$, $NOI/L$ |

> **Produce →** 19 razones por año.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="ejemplo"></a>

## Ejemplo resuelto: Torre Cumbres (Rent, viable)

Archivo `re_example_1_rent_viable.xlsx`: horizonte 2026–2036, operación desde 2028, con 27 puestos, 19 gastos, 8 renglones de inversión y 13 activos fijos (incluye renglones agregados por el usuario).

| Concepto | Valor |
|---|---:|
| Inversión 2026 / 2027 | 168,959,850 / 277,652,000 |
| Disposición 2026 = 50 % × (168.96 M + 16.60 M de capital de trabajo inicial) | 92,777,825 |
| Disposición 2027 = 50 % × 277.65 M | 138,826,000 |
| Tasa / plazo / gracia | 9.9 % / 120 meses / 36 meses |
| Principal mensual = 231,603,825 ÷ (120 − 36) | 2,757,188 |
| Ingreso 2028 → 2036 | 53,475,552 → 129,567,446 |
| Valor residual = NOI 2036 ÷ 8.5 % | 96,788,640 ÷ 0.085 = 1,138,689,885 |
| TREMA | 15.55 % |
| TIR / VPN del proyecto | 17.41 % / 53,942,176 |
| Recuperación | 10 años |
| TIR / VPN del accionista | 19.16 % / 77,952,505 |
| Punto de equilibrio 2032 | 10,699 m² (82.06 M de ingreso) |
| **Decisión** | **Aceptar (17.41 % ≥ 15.55 %)** |

> **Lectura.** Durante la obra (2026–2027) el flujo es muy negativo, y los socios aportan 94.4 M y 173.4 M para mantener el efectivo mínimo de 1 M. El flujo acumulado se vuelve positivo hasta 2036, gracias al valor residual, que es el 95 % del flujo de ese año. Por eso el proyecto es viable, pero muy sensible a la *exit cap rate*.
