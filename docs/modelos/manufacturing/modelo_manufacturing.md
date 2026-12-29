<!-- GENERADO por docs/modelos/_generador/build.mjs desde modelo.data.mjs: no editar a mano. -->
# Modelo matemático y causal: Manufacturing (template Novus)

Qué calcula TECBooks con un Excel de **Manufacturing** (template Novus: un producto que se vende por órdenes de compra, se fabrica con una lista de materiales y tiene un rendimiento de calidad): paso por paso y en el orden del código, desde que lee las hojas hasta la decisión **Aceptar / Rechazar**.

Código: `ManufacturingModel.js` y sus componentes `Payroll`, `DepreciationSchedule`, `Amortization` y `Evaluation`, más las funciones de `utils/dashboard/costCalculations.js` y `cashFlowRows.js`. **Transformative Processes** hereda este modelo y solo cambia algunos pasos (ver su documento).

Algunas reglas de este motor son distintas a las de los templates Standard (por ejemplo, la evaluación se hace sobre el saldo de efectivo y el principal del préstamo se resta antes de impuestos). Se documentan tal como están: son la metodología del template Novus y no se cambian.

| Formato | Para qué |
|---|---|
| Este Markdown | Leer en GitHub o VS Code: Mermaid y fórmulas sin instalar nada |
| [modelo_manufacturing.html](modelo_manufacturing.html) | Grafo causal interactivo (clic en un nodo) |
| [modelo_manufacturing.pdf](modelo_manufacturing.pdf) | Imprimir o compartir |
| [modelo_manufacturing.tex](modelo_manufacturing.tex) | Fuente LaTeX del documento formal |

> **Cómo se comprueba.** Los estados se comparan con los resultados del template Novus en `cbmGolden.test.js` (3 libros de prueba con su oráculo) y en `bilingualAndDynamic.test.js` (template en español e inglés; por ejemplo, la TIR de referencia de 119.8 % del template en español).

> **Regla de lectura dinámica.** Ninguna fórmula usa una celda fija: los renglones se leen por etiqueta (en español o inglés), y las sumas recorren **todos** los puestos, servicios y activos, también las categorías de inversión nuevas (cada una con su renglón de compra en el flujo). Los puestos sin clase laboral no entran a la nómina, pero se listan como aviso (*unclassified*).

<a id="indice"></a>

## Índice

1. [Mapa rápido](#mapa)
2. [Modelo causal completo](#causal)
3. [Notación](#notacion)
4. [Pasos del cálculo](#pasos) (17 pasos)
5. [Ejemplo resuelto](#ejemplo)

---

<a id="mapa"></a>

## Mapa rápido

| Paso | Qué calcula | Produce |
|---:|---|---|
| [0](#paso-0) | Lectura del Excel | El CBM: horizonte de años, año cero y todas las tablas de entrada. |
| [1](#paso-1) | Inflación | Los dos factores de inflación. |
| [2](#paso-2) | Demanda: órdenes de compra | $CO_t$ (unidades vendidas por año). |
| [3](#paso-3) | Precio, costo de material y rendimiento | $P_t$, $c_t$ y $q_t$. |
| [4](#paso-4) | Ventas netas y materia prima | $VN$ (ventas netas), $OT$ y $MP$ (materia prima). |
| [5](#paso-5) | Nómina por clase | $N^{MOD}$, $N^{MOI}$, $N^{ING}$ y $N^{ADM}$. |
| [6](#paso-6) | Materiales indirectos | $MI$. |
| [7](#paso-7) | Costo de ventas y utilidad bruta | $CV$ y $UB$. |
| [8](#paso-8) | Servicios (gastos generales de administración) | $GA$. |
| [9](#paso-9) | Depreciación | $D$ y el activo fijo bruto, acumulado y neto. |
| [10](#paso-10) | Gastos de operación y utilidad de operación | $GOP$ y $UO$. |
| [11](#paso-11) | Financiamiento | $A$ (monto financiado), $Int$ (intereses), $Pr$ (principal) y el principal pendiente. |
| [12](#paso-12) | Utilidad antes de impuestos, impuestos y utilidad neta | $UAI$, $ISR$, $PTU$ y $UN$. |
| [13](#paso-13) | Inversión (capex) | Compras por categoría y año. |
| [14](#paso-14) | Flujo de efectivo | $C_t$ (saldo final de efectivo), que es el flujo que evalúa el paso 16. |
| [15](#paso-15) | Balance general | Activo circulante, activo fijo y pasivo. |
| [16](#paso-16) | Evaluación: TREMA, VPN, TIR y decisión | TREMA, VPN, TIR y decisión. |

```mermaid
flowchart TD
  P0["0 · Lectura del Excel"]
  P1["1 · Inflación"]
  P2["2 · Demanda: órdenes de compra"]
  P3["3 · Precio, costo de material y rendimiento"]
  P4["4 · Ventas netas y materia prima"]
  P5["5 · Nómina por clase"]
  P6["6 · Materiales indirectos"]
  P7["7 · Costo de ventas y utilidad bruta"]
  P8["8 · Servicios (gastos generales de administración)"]
  P9["9 · Depreciación"]
  P10["10 · Gastos de operación y utilidad de operación"]
  P11["11 · Financiamiento"]
  P12["12 · Utilidad antes de impuestos, impuestos y utilidad neta"]
  P13["13 · Inversión (capex)"]
  P14["14 · Flujo de efectivo"]
  P15["15 · Balance general"]
  P16["16 · Evaluación: TREMA, VPN, TIR y decisión"]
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
```

---

<a id="causal"></a>

## Modelo causal completo

Cada flecha `X → Y` significa "**Y se calcula con X**". El grafo no tiene ciclos: se calcula de una sola pasada.

```mermaid
flowchart LR
  subgraph G_input["Entradas (hojas)"]
    PRE["Premisas<br/>inflación, %, tasas"]
    COS["COs<br/>órdenes, historia"]
    BOM["BOM<br/>precio, material"]
    CAPA["Capacidad<br/>rendimiento"]
    EMP["Empleados<br/>clase, costo"]
    SERV["Servicios<br/>monto mensual"]
    INV["Inversión<br/>activos, maquinaria"]
    FINA["Financiamiento<br/>plazo"]
    PROF["Profesor<br/>prima de riesgo"]
  end
  subgraph G_calendar["Calendario / selector"]
    INF["Inflación<br/>encadenada, (1+π)^t"]
  end
  subgraph G_driver["Drivers"]
    CO["Demanda<br/>CO por año"]
    PR["Precio, costo<br/>P, c, q"]
    VN["Ventas, MP<br/>VN, OT, MP"]
    N["Nómina<br/>MOD, MOI, ING, ADM"]
    MI["Mat. indirectos<br/>% de ventas"]
    GA["Servicios<br/>GA"]
    DEP["Depreciación<br/>valor × tasa"]
    FINN["Préstamo<br/>A, Int, Pr"]
    CAPEX["Capex<br/>año de adquisición"]
  end
  subgraph G_statement["Estados financieros"]
    CV["Costo de ventas<br/>CV, UB"]
    UO["Utilidad operación<br/>GOP, UO"]
    TX["Impuestos<br/>UAI, ISR, PTU, UN"]
    CF["Flujo efectivo<br/>saldo final C"]
    BS["Balance<br/>activo, pasivo"]
  end
  subgraph G_evaluation["Evaluación"]
    TR["TREMA<br/>tasa líder + π + θ"]
    DEC["VPN, TIR<br/>decisión"]
  end
  PRE --> INF
  COS --> CO
  PRE --> CO
  BOM --> PR
  INF --> PR
  CAPA --> PR
  CO --> VN
  PR --> VN
  EMP --> N
  INF --> N
  PRE --> MI
  VN --> MI
  VN --> CV
  N --> CV
  MI --> CV
  SERV --> GA
  INF --> GA
  INV --> DEP
  PRE --> DEP
  GA --> UO
  N --> UO
  DEP --> UO
  CV --> UO
  INV --> FINN
  N --> FINN
  GA --> FINN
  FINA --> FINN
  PRE --> FINN
  UO --> TX
  FINN --> TX
  PRE --> TX
  INV --> CAPEX
  CV --> CF
  N --> CF
  GA --> CF
  CAPEX --> CF
  FINN --> CF
  TX --> CF
  PRE --> CF
  CF --> BS
  DEP --> BS
  FINN --> BS
  INV --> BS
  PRE --> TR
  PROF --> TR
  CF --> DEC
  TR --> DEC
```

**Efectos causales clave**

- **Precio − costo de material → todo.** El margen por unidad es $P_t-c_t/q_t$. Con un rendimiento bajo, cada pieza buena consume más material, y la utilidad bruta puede ser negativa aunque el precio sea mayor que el costo.
- **Un año de sueldos y servicios → préstamo.** El monto financiado incluye la nómina y los servicios del año cero, así que más plantilla significa más deuda, más intereses y más principal antes de impuestos.
- **Principal → impuestos.** Como el template resta el principal antes de impuestos, pagar el préstamo más rápido baja la UAI y el ISR mientras dura.
- **Saldo de efectivo → TIR.** La evaluación usa el saldo acumulado, no el flujo del año: los saldos negativos del arranque (cuando el préstamo no alcanza) son los que dan el cambio de signo que necesita la TIR.

---

<a id="notacion"></a>

## Notación

| Símbolo | Significado | Origen (hoja › key) |
|---|---|---|
| $t=0..T-1,\ y_t$ | Índice del año (0 = año cero) y su año calendario | Premisas / COs |
| $\pi_t$ | Inflación nacional del año $t$ | Premisas › inflación nacional |
| $g$ | Crecimiento anual de la demanda | Premisas › demanda anual |
| $CO_t$ | Órdenes de compra (unidades vendidas) | COs |
| $P_0,\ c_0$ | Precio de venta y costo de material por unidad del año cero | BOM |
| $q_t$ | Rendimiento de calidad | Capacidad |
| $k^{ind}_t$ | Costo indirecto de producto como % de ventas | Premisas |
| $n_j,\ w_j$ | Plantilla y costo mensual integrado del puesto $j$ | Empleados |
| $m_s$ | Monto mensual del servicio $s$ | Servicios |
| $V_{a,t},\ \delta_{a,t}$ | Valor del activo $a$ en el año y su tasa de depreciación | Inversión / Premisas |
| $i_0,\ M$ | Tasa líder del año cero y plazo del préstamo en meses | Premisas / Financiamiento |
| $\tau^{ISR}_t,\ \tau^{PTU}_t$ | Tasas de ISR y PTU | Premisas |
| $C^{ini}$ | Dinero inicial | Premisas |
| $\theta$ | Prima de riesgo | la captura el profesor en la evaluación |

$\mathbf{1}[\cdot]$ vale 1 si la condición se cumple y 0 si no.

---

<a id="pasos"></a>

## Pasos del cálculo

<a id="paso-0"></a>
### Paso 0 · Lectura del Excel
**Qué hace.** `parseNovusProject` lee el template Novus (Premisas, COs, BOM, Capacidad, Empleados, Servicios, Inversión y Financiamiento, en español o inglés) y arma el CBM. Un Excel Standard de Manufacturing llena esos mismos campos con `novusFields.js`. `Project` es la vista tipada que leen los cálculos.

> **Produce →** El CBM: horizonte de años, año cero y todas las tablas de entrada.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-1"></a>
### Paso 1 · Inflación
**Qué hace.** El motor usa la inflación de dos maneras, y las dos se dejan como están. Precio, costo de material y servicios se **encadenan** año con año. La nómina usa $(1+\pi_t)^t$ con la inflación del propio año (diferencia conocida, marcada en las pruebas).

**Fórmulas**

$$
\text{encadenada: } x_t=x_{t-1}(1+\pi_t),\qquad \text{nómina: } \iota_t=(1+\pi_t)^{\,t}
$$

> **Produce →** Los dos factores de inflación.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-2"></a>
### Paso 2 · Demanda: órdenes de compra
**Qué hace.** El año cero es el real de la hoja COs. Si el año cero está incompleto, se anualiza: unidades de los meses observados entre su participación mensual. La base de proyección es el promedio de ese año anualizado y los años de historia. Cada año siguiente crece con la demanda anual de Premisas. Un total que la hoja COs dé para un año del horizonte reemplaza la proyección.

**Diagrama**

```mermaid
flowchart LR
  YTD["Meses observados del año cero"] --> AN["Año cero anualizado<br/>unidades ÷ participación mensual"]
  AN --> B["Base = promedio con la historia"]
  H["Años de historia"] --> B
  B --> PROY["CO = base × (1 + g)^t"]
  G["Demanda anual g"] --> PROY
  REAL["Real del año cero"] --> CO["CO por año"]
  PROY --> CO
  TOT["Total anual de COs"] -->|reemplaza| CO
```

**Fórmulas**

$$
\hat{CO}_0=\frac{\sum_{k\le k^*}CO^{mes}_k}{\sum_{k\le k^*,\,CO_k>0}s_k},\qquad B=\text{promedio}\big(\hat{CO}_0,\ \text{historia}\big)
$$

$$
CO_0=\text{real},\qquad CO_t=B\,(1+g)^{t}\quad(t\ge1)
$$

> **Produce →** $CO_t$ (unidades vendidas por año).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-3"></a>
### Paso 3 · Precio, costo de material y rendimiento
**Qué hace.** El precio de venta y el costo de material por unidad del año cero (BOM) se encadenan con la inflación. El rendimiento de calidad viene año por año de Capacidad.

**Fórmulas**

$$
P_t=P_{t-1}(1+\pi_t),\qquad c_t=c_{t-1}(1+\pi_t),\qquad q_t=\text{Capacidad}_t
$$

> **Produce →** $P_t$, $c_t$ y $q_t$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-4"></a>
### Paso 4 · Ventas netas y materia prima
**Qué hace.** Las ventas son unidades × precio. Para entregar $CO$ piezas buenas con rendimiento $q$ hay que fabricar $CO/q$ órdenes de trabajo, y cada una consume el costo de material.

**Fórmulas**

$$
VN_t=CO_t\,P_t,\qquad OT_t=\frac{CO_t}{q_t},\qquad MP_t=OT_t\,c_t\quad(q_t=0\Rightarrow MP_t=0)
$$

> **Produce →** $VN$ (ventas netas), $OT$ y $MP$ (materia prima).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-5"></a>
### Paso 5 · Nómina por clase
**Qué hace.** Para cada clase laboral (mano de obra directa MOD, mano de obra indirecta MOI, ingeniería y administrativa), plantilla × costo mensual integrado × 12, actualizado con el factor de nómina. Un puesto sin clase no entra a ningún total y se lista como aviso.

**Fórmulas**

$$
N^{c}_t=\iota_t\sum_{j\in c}n_j\,w_j\cdot12,\qquad c\in\{MOD,\ MOI,\ ING,\ ADM\}
$$

> **Produce →** $N^{MOD}$, $N^{MOI}$, $N^{ING}$ y $N^{ADM}$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-6"></a>
### Paso 6 · Materiales indirectos
**Qué hace.** Un % de las ventas netas (Premisas › costo indirecto de producto). Transformative cambia este paso por los gastos indirectos absorbidos cuando los captura.

**Fórmulas**

$$
MI_t=k^{ind}_t\,VN_t
$$

> **Produce →** $MI$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-7"></a>
### Paso 7 · Costo de ventas y utilidad bruta
**Qué hace.** El costo de ventas suma la materia prima, la mano de obra directa e indirecta, la ingeniería y los materiales indirectos. La nómina administrativa **no** entra aquí: va a gastos de operación.

**Fórmulas**

$$
CV_t=MP_t+N^{MOD}_t+N^{MOI}_t+N^{ING}_t+MI_t,\qquad UB_t=VN_t-CV_t
$$

> **Produce →** $CV$ y $UB$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-8"></a>
### Paso 8 · Servicios (gastos generales de administración)
**Qué hace.** Suma mensual de Servicios × 12 en el año cero; los años siguientes se encadenan con la inflación.

**Fórmulas**

$$
GA_0=12\sum_s m_s,\qquad GA_t=GA_{t-1}(1+\pi_t)
$$

**Notas**

- La tabla de Egresos y la inversión inicial usan otra versión, mensual y sin ×12 (deuda técnica registrada; se deja como está).

> **Produce →** $GA$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-9"></a>
### Paso 9 · Depreciación
**Qué hace.** Por activo: el valor que trae su columna del año × la tasa de ese año. El template repite el valor del activo en cada año (no es una compra nueva), así que la depreciación es constante mientras el activo esté. La tasa es la del renglón de Premisas con el nombre del activo; si no hay, la de su clase (transporte, edificios, cómputo, maquinaria); si no, la de un renglón con el nombre de su categoría; si no, 0 %.

**Fórmulas**

$$
D_{a,t}=V_{a,t}\,\delta_{a,t},\qquad D_t=\sum_aD_{a,t},\qquad AFN_t=\sum_aV_{a,t}-\sum_{s\le t}D_s
$$

> **Produce →** $D$ y el activo fijo bruto, acumulado y neto.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-10"></a>
### Paso 10 · Gastos de operación y utilidad de operación
**Qué hace.** Servicios + nómina administrativa + depreciación. El gasto de venta es manual (se captura en la tabla) y su base es 0.

**Fórmulas**

$$
GOP_t=GA_t+N^{ADM}_t+D_t,\qquad UO_t=UB_t-GOP_t
$$

> **Produce →** $GOP$ y $UO$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-11"></a>
### Paso 11 · Financiamiento
**Qué hace.** Un préstamo en el año cero por la maquinaria, los demás activos del año cero, la obra civil (35 % de la maquinaria) y un año de sueldos y servicios. Se amortiza en línea recta en $M$ meses a la tasa líder del año cero: principal mensual igual e interés sobre el saldo. Los meses 1–12 son del año 0, los 13–24 del año 1, y así sucesivamente.

**Diagrama**

```mermaid
sequenceDiagram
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
  L->>F: entrada A en el año cero, salidas de principal e intereses
```

**Fórmulas**

$$
A=\underbrace{MAQ_0}_{\text{maquinaria}}+\underbrace{V^{edif}_0+V^{transp}_0+V^{comp}_0}_{\text{otros activos}}+\underbrace{0.35\,MAQ_0}_{\text{obra civil}}+\underbrace{\textstyle\sum_c N^c_0}_{\text{sueldos}}+GA_0
$$

$$
p=\frac{A}{M},\qquad Int_k=\frac{i_0}{12}\Big(A-(k-1)p\Big),\qquad Int_t=\sum_{k\in t}Int_k,\qquad Pr_t=\sum_{k\in t}p
$$

**Notas**

- Hay una segunda tabla de amortización (Egresos › Amortización / Intereses) sobre la inversión inicial, a la tasa de cada año. Los dos préstamos se dejan como están (deuda técnica registrada).

> **Produce →** $A$ (monto financiado), $Int$ (intereses), $Pr$ (principal) y el principal pendiente.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-12"></a>
### Paso 12 · Utilidad antes de impuestos, impuestos y utilidad neta
**Qué hace.** El template Novus resta el interés **y el pago de principal** antes de impuestos (los productos financieros no tienen fuente: valen 0). El ISR y la PTU se calculan los dos sobre la misma utilidad antes de impuestos. Un año con pérdida no paga ninguno.

**Fórmulas**

$$
UAI_t=UO_t-Int_t-Pr_t+PF_t\quad(PF_t=0)
$$

$$
ISR_t=\tau^{ISR}_t\,UAI_t,\quad PTU_t=\tau^{PTU}_t\,UAI_t\quad(\text{ambos }0\text{ si }UAI_t<0),\qquad UN_t=UAI_t-ISR_t-PTU_t
$$

> **Produce →** $UAI$, $ISR$, $PTU$ y $UN$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-13"></a>
### Paso 13 · Inversión (capex)
**Qué hace.** Cada activo se paga una sola vez, en su año de adquisición (el primer año con valor), aunque el template repita su valor después. Se separa por categoría: edificios, cómputo, transporte y cada categoría nueva que agregue el usuario. La maquinaria se paga en el flujo como la compra de maquinaria del año cero ($MAQ_0$), junto con su obra civil.

**Fórmulas**

$$
K^{cat}_t=\sum_{a\in cat}V_{a,t}\,\mathbf{1}[t=t^{adq}_a]
$$

> **Produce →** Compras por categoría y año.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-14"></a>
### Paso 14 · Flujo de efectivo
**Qué hace.** Entradas: saldo inicial, ventas y el préstamo (año cero). Salidas: materia prima, nóminas, materiales indirectos, servicios, compras de activos, obra civil, maquinaria, principal, intereses e impuestos (gasto de venta, seguros y otros gastos tienen base 0). El saldo final de un año es el saldo inicial del siguiente, empezando con el dinero inicial de Premisas.

**Diagrama**

```mermaid
flowchart LR
  C0["Saldo inicial<br/>(año cero: dinero inicial)"] --> E["Entradas"]
  VN["Ventas"] --> E
  A["Préstamo (año cero)"] --> E
  E --> C["Saldo final = entradas − salidas"]
  S["Salidas: materia prima, nóminas,<br/>indirectos, servicios, activos,<br/>principal, intereses, impuestos"] --> C
  C -->|año siguiente| C0
  C --> EV["Evaluación: VPN y TIR<br/>sobre el saldo final"]
```

**Fórmulas**

$$
E_t=C_{t-1}+VN_t+\mathbf{1}[t=0]\,A\qquad(C_{-1}=C^{ini})
$$

$$
S_t=MP_t+\textstyle\sum_cN^c_t+MI_t+GA_t+\sum_{cat\ne maq}K^{cat}_t+\mathbf{1}[t=0](MAQ_0+0.35MAQ_0)+Pr_t+Int_t+ISR_t+PTU_t
$$

$$
C_t=E_t-S_t
$$

> **Produce →** $C_t$ (saldo final de efectivo), que es el flujo que evalúa el paso 16.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-15"></a>
### Paso 15 · Balance general
**Qué hace.** Activo circulante = efectivo final (inventario y depósitos no tienen fuente: 0), más un valor fijo de acciones de 2,000,000 × tipo de cambio en el año cero. Activo fijo = bruto, acumulado y neto del paso 9. Pasivo de largo plazo = principal pendiente más los intereses del año. Los activos diferidos (seguros) no tienen fuente: 0.

**Fórmulas**

$$
AC_t=C_t+\mathbf{1}[t=0]\cdot2{,}000{,}000\cdot TC,\qquad PLP_t=\Big(A-\sum_{s\le t}Pr_s\Big)+Int_t
$$

**Notas**

- Este balance no tiene renglón de cuadre: los valores fijos y los campos sin fuente se dejan como en el template (deuda técnica registrada).

> **Produce →** Activo circulante, activo fijo y pasivo.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-16"></a>
### Paso 16 · Evaluación: TREMA, VPN, TIR y decisión
**Qué hace.** La metodología del template, que es fija: TIR y VPN se calculan sobre el **saldo final de efectivo** de cada año (con el préstamo como entrada), no sobre un flujo libre. La TREMA es la tasa líder del año cero + la inflación del año cero + la prima de riesgo que captura el profesor. El VPN descuenta desde el primer año. Se acepta si VPN > 0 y TIR > TREMA. Sin cambio de signo no hay TIR y se rechaza.

**Fórmulas**

$$
TREMA=i_0+\pi_0+\theta,\qquad VPN=\sum_{t=0}^{T-1}\frac{C_t}{(1+TREMA)^{t+1}}
$$

$$
TIR:\ \sum_t\frac{C_t}{(1+r^*)^{t+1}}=0\ \ (\text{bisección en }[-0.99,10]),\qquad \text{Aceptar}\iff VPN>0\ \wedge\ TIR>TREMA
$$

> **Produce →** TREMA, VPN, TIR y decisión.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="ejemplo"></a>

## Ejemplo resuelto: template Novus en inglés

Archivo `official-input-template_EN.xlsx`: año cero 2026, horizonte 2026–2036, un producto. Prima de riesgo 0 (en el sistema la captura el profesor).

| Concepto | Valor |
|---|---:|
| Órdenes de compra 2026 / 2027 / 2036 | 16,000 / 292,688 / 577,798 |
| Rendimiento de calidad 2026 / 2027 en adelante | 0.80 / 0.90 |
| Precio por unidad 2026 → 2036 | 9,085 → 12,791 |
| Costo de material por unidad 2026 → 2036 | 7,571 → 10,659 |
| Ventas netas 2026 / 2027 | 145,363,200 / 2,751,670,468 |
| Materia prima 2026 (16,000 ÷ 0.8 × 7,571) | 151,420,000 |
| Utilidad bruta 2026 / 2027 | −22,432,960 / 56,818,960 |
| Maquinaria / obra civil (35 %) | 29,200,000 / 10,220,000 |
| Monto financiado (80 meses al 16 %) | 61,638,346 |
| Intereses / principal 2026 | 9,184,114 / 9,245,752 |
| UAI 2026 / utilidad neta 2027 | −56,893,171 / 13,093,824 |
| Saldo final de efectivo 2026 / 2028 / 2036 | −30,254,825 / 3,944,318 / 436,944,368 |
| TREMA (16 % + inflación 2026 + 0) | 19.48 % |
| TIR / VPN | 71.67 % / 304,211,724 |
| **Decisión** | **Aceptar (VPN > 0 y 71.67 % > 19.48 %)** |

> **Lectura.** El primer año vende solo 16,000 unidades con rendimiento de 80 %: la utilidad bruta es negativa y el saldo de efectivo cae a −30.3 M aunque entró el préstamo. Desde 2027 el volumen sube casi 18 veces y el saldo se vuelve positivo en 2028. Ese cambio de signo, seguido de saldos muy grandes, da la TIR de 71.67 %.
