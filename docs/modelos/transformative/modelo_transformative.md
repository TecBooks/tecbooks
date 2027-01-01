<!-- GENERADO por docs/modelos/_generador/build.mjs desde modelo.data.mjs: no editar a mano. -->
# Modelo matemático y causal: Transformative Processes (procesos de transformación)

Qué calcula TECBooks con un Excel de **Transformative Processes** (una planta que transforma materiales en uno o varios productos, con una ruta de procesos): paso por paso y en el orden del código, desde que lee las hojas hasta la decisión **Aceptar / Rechazar**.

`TransformativeModel` **hereda** de `ManufacturingModel`: usa los mismos estados financieros y la misma evaluación del motor Novus, y cambia solo tres *hooks* leyendo las tablas Standard del archivo (producción, % de obra civil y materiales indirectos). Además agrega sus operaciones propias, que se ven en la pestaña *Production Operations*: ruta de producción, gastos indirectos de fabricación y costo unitario. Los pasos heredados se resumen aquí; el detalle está en el documento de Manufacturing.

Código: `TransformativeModel.js`, `processRouting.js`, `StandardInputs` y lo heredado de `ManufacturingModel.js`.

| Formato | Para qué |
|---|---|
| Este Markdown | Leer en GitHub o VS Code: Mermaid y fórmulas sin instalar nada |
| [modelo_transformative.html](modelo_transformative.html) | Grafo causal interactivo (clic en un nodo) |
| [modelo_transformative.pdf](modelo_transformative.pdf) | Imprimir o compartir |
| [modelo_transformative.tex](modelo_transformative.tex) | Fuente LaTeX del documento formal |

> **Cómo se comprueba.** La hoja *Operaciones* del template trae las fórmulas, pero no resultados guardados. `transformativeModel.test.js` comprueba el modelo contra los datos de ejemplo que el propio template declara (notas de Investment, Expenses y BOM) y contra las fórmulas de Operaciones resueltas a mano.

> **Regla de lectura dinámica.** Ninguna fórmula usa una celda fija. Productos, componentes de la BOM, procesos, renglones del calendario de planta y partidas de gastos indirectos se leen por key o etiqueta, y las sumas recorren **todos** los que tenga la tabla. Lo que no se puede usar (calendario vacío, proceso sin tiempos, producto sin componentes, base de asignación desconocida, ruta por producto) se reporta como *warning*.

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
| [0](#paso-0) | Lectura del Excel | El CBM Novus más las tablas Standard (Demand, BOM, Capacity, Industry). |
| [1](#paso-1) | Inflación | $I_t$. |
| [2](#paso-2) | Producción (hook): unidades, precio, costo de material y rendimiento | $CO$, $P$, $c$ y $q$, que reemplazan a los de Manufacturing. |
| [3](#paso-3) | Ventas netas y materia prima (heredado) | $VN$, $OT$ y $MP$. |
| [4](#paso-4) | Ruta de producción (op_02 a op_06, op_09, op_10) | Cuello de botella, capacidad anual $CAP$, utilización $u$, horas máquina $HM$ y horas de mano de obra directa $HMO$. |
| [5](#paso-5) | Gastos indirectos de fabricación (op_11, op_12) | $GIFA$ (gastos indirectos absorbidos) y la tasa por partida. |
| [6](#paso-6) | Materiales indirectos (hook) | $MI$. |
| [7](#paso-7) | Nómina y costo de ventas (heredado) | $CV$ y $UB$. |
| [8](#paso-8) | Costo unitario de producción (op_18) | $CU$. |
| [9](#paso-9) | Servicios, depreciación y utilidad de operación (heredado) | $GOP$ y $UO$. |
| [10](#paso-10) | Financiamiento (hook en la obra civil) | $A$, $Int$ y $Pr$. |
| [11](#paso-11) | Impuestos y utilidad neta (heredado) | $UAI$, impuestos y $UN$. |
| [12](#paso-12) | Flujo de efectivo y balance (heredado) | $C_t$ (saldo final de efectivo). |
| [13](#paso-13) | Evaluación (heredado) | TREMA, VPN, TIR y decisión. |

```mermaid
flowchart TD
  P0["0 · Lectura del Excel"]
  P1["1 · Inflación"]
  P2["2 · Producción (hook): unidades, precio, costo de material y rendimiento"]
  P3["3 · Ventas netas y materia prima (heredado)"]
  P4["4 · Ruta de producción (op_02 a op_06, op_09, op_10)"]
  P5["5 · Gastos indirectos de fabricación (op_11, op_12)"]
  P6["6 · Materiales indirectos (hook)"]
  P7["7 · Nómina y costo de ventas (heredado)"]
  P8["8 · Costo unitario de producción (op_18)"]
  P9["9 · Servicios, depreciación y utilidad de operación (heredado)"]
  P10["10 · Financiamiento (hook en la obra civil)"]
  P11["11 · Impuestos y utilidad neta (heredado)"]
  P12["12 · Flujo de efectivo y balance (heredado)"]
  P13["13 · Evaluación (heredado)"]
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
    PRE["PREMISES<br/>inflación, %, tasas"]
    DEM["Demand<br/>volumen, precio"]
    BOM["BOM<br/>componentes"]
    CAP["Capacity<br/>calendario, procesos"]
    IND["Industry<br/>GIF, bases, obra civil"]
    NOV["Campos Novus<br/>empleados, activos…"]
    PROF["Profesor<br/>prima de riesgo"]
  end
  subgraph G_calendar["Calendario / selector"]
    INF["Inflación<br/>índice I"]
  end
  subgraph G_driver["Drivers"]
    PROD["Producción<br/>CO, P, c, q"]
    VN["Ventas, MP<br/>VN, OT, MP"]
    RUT["Ruta<br/>cuello, CAP, horas"]
    GIF["Indirectos fab.<br/>tasa, absorbido"]
    MI["Mat. indirectos<br/>GIF o % ventas"]
    N["Nómina<br/>por clase"]
    OPX["Servicios, dep.<br/>GA, D"]
    FIN["Préstamo<br/>A, Int, Pr"]
  end
  subgraph G_statement["Estados financieros"]
    CV["Costo de ventas<br/>CV, UB"]
    CU["Costo unitario<br/>CV ÷ OT"]
    UO["Utilidad operación<br/>GOP, UO"]
    TX["Impuestos<br/>UAI, UN"]
    CF["Flujo y balance<br/>saldo final C"]
  end
  subgraph G_evaluation["Evaluación"]
    TR["TREMA<br/>tasa líder + π + θ"]
    DEC["VPN, TIR<br/>decisión"]
  end
  PRE --> INF
  DEM --> PROD
  BOM --> PROD
  CAP --> PROD
  INF --> PROD
  NOV --> PROD
  PROD --> VN
  CAP --> RUT
  PROD --> RUT
  IND --> GIF
  RUT --> GIF
  GIF --> MI
  VN --> MI
  PRE --> MI
  NOV --> N
  PRE --> N
  VN --> CV
  N --> CV
  MI --> CV
  CV --> CU
  RUT --> CU
  NOV --> OPX
  PRE --> OPX
  CV --> UO
  N --> UO
  OPX --> UO
  NOV --> FIN
  IND --> FIN
  N --> FIN
  OPX --> FIN
  PRE --> FIN
  UO --> TX
  FIN --> TX
  PRE --> TX
  CV --> CF
  N --> CF
  OPX --> CF
  FIN --> CF
  TX --> CF
  NOV --> CF
  PRE --> TR
  PROF --> TR
  CF --> DEC
  TR --> DEC
```

**Efectos causales clave**

- **Cuello de botella → capacidad.** El proceso más lento fija la capacidad anual. Mejorar otro proceso no cambia la capacidad; bajar el tiempo efectivo del cuello de botella (más operadores o más eficiencia) sí.
- **Rendimiento de calidad → órdenes de trabajo → material, capacidad e indirectos.** Un rendimiento bajo obliga a fabricar más órdenes: sube la materia prima, la utilización y las horas que absorben los gastos indirectos.
- **Gastos indirectos capturados → costo de ventas.** Cuando el usuario captura los montos de Manufacturing overhead, estos reemplazan al % de ventas de materiales indirectos. Así el costo deja de moverse con el precio y pasa a moverse con las horas y las unidades.
- **Mezcla de productos → precio y costo.** Con varios productos, el precio y el costo de material son promedios ponderados por volumen: cambiar la mezcla mueve el margen aunque los precios no cambien.

---

<a id="notacion"></a>

## Notación

| Símbolo | Significado | Origen (hoja › key) |
|---|---|---|
| $t,\ y_t$ | Índice del año (0 = primer año) y su año calendario | General |
| $\pi_t,\ I_t$ | Inflación e índice de inflación acumulado ($I_0=1$) | PREMISES › `inflation_mexico` |
| $V_{p,t},\ P_{p,t}$ | Volumen y precio del producto $p$ | Demand |
| $q^{bom}_{p,k},\ c_{p,k},\ \eta_{p,k}$ | Cantidad por unidad, costo unitario y rendimiento del componente $k$ | Bill of Materials |
| $q_t$ | Rendimiento de calidad | Capacity › `quality_yield` |
| $h,\ s,\ \ell,\ dw,\ wm,\ my$ | Horas por turno, turnos por día, líneas, días por semana, semanas por mes, meses por año | Capacity › Installed capacity |
| $\tau_r,\ o_r,\ e_{r,t}$ | Tiempo del proceso $r$ (segundos), operadores y eficiencia | Capacity › Processes, Annual data by process |
| $GIF_{o,t}$ | Monto de la partida $o$ de gastos indirectos de fabricación | Industry › Manufacturing overhead |
| $\text{base}_o$ | Base de asignación: horas máquina, horas de mano de obra o unidades | Industry › Overhead allocation bases |
| $\omega$ | Obra civil e instalación como % de la maquinaria | Industry › `civil_works_and_installation` |
| $TC$ | Tipo de cambio de los montos Standard | General › currency rate |

$\mathbf{1}[\cdot]$ vale 1 si la condición se cumple y 0 si no.

---

<a id="pasos"></a>

## Pasos del cálculo

<a id="paso-0"></a>
### Paso 0 · Lectura del Excel
**Qué hace.** `StandardReader` guarda todas las tablas del archivo en `cbm.standard.sheets` y `novusFields.js` llena con ellas los campos Novus (empleados, servicios, activos, premisas), así que los estados heredados de Manufacturing funcionan sin cambios. Los *hooks* de esta familia leen directamente las tablas Standard. Todos los montos Standard se multiplican por el tipo de cambio $TC$.

> **Produce →** El CBM Novus más las tablas Standard (Demand, BOM, Capacity, Industry).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-1"></a>
### Paso 1 · Inflación
**Qué hace.** Los *hooks* usan el índice de inflación acumulado de las tablas Standard. Los pasos heredados usan la inflación del motor Novus (encadenada para servicios y $(1+\pi_t)^t$ para la nómina).

**Fórmulas**

$$
I_0=1,\qquad I_t=I_{t-1}(1+\pi_t)
$$

> **Produce →** $I_t$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-2"></a>
### Paso 2 · Producción (hook): unidades, precio, costo de material y rendimiento
**Qué hace.** Las unidades del año son la suma de los volúmenes de Demand; si un año no tiene volumen capturado, se usa la proyección Novus. Con varios productos, el precio y el costo de material son el **promedio ponderado** por la participación de cada producto en las unidades. El costo de material por unidad de cada producto (op_07) suma sus componentes de la BOM entre su rendimiento, y se actualiza con el índice de inflación (op_08). El rendimiento de calidad sale de Capacity.

**Fórmulas**

$$
CO_t=\sum_pV_{p,t},\qquad w_{p,t}=\frac{V_{p,t}}{CO_t},\qquad m_p=\sum_k\frac{q^{bom}_{p,k}\,c_{p,k}}{\eta_{p,k}}\ \ (\eta\ \text{en blanco}=1)
$$

$$
P_t=TC\sum_pw_{p,t}\tilde P_{p,t},\qquad c_t=TC\,I_t\sum_pw_{p,t}\,m_p,\qquad q_t=\text{Capacity}_t
$$

**Notas**

- Un producto sin componentes en la BOM tiene costo de material 0 y genera un *warning*. Con un solo producto, los componentes sin nombre de producto son suyos.

> **Produce →** $CO$, $P$, $c$ y $q$, que reemplazan a los de Manufacturing.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-3"></a>
### Paso 3 · Ventas netas y materia prima (heredado)
**Qué hace.** Igual que en Manufacturing: ventas = unidades × precio; materia prima = órdenes de trabajo × costo de material.

**Fórmulas**

$$
VN_t=CO_t\,P_t,\qquad OT_t=\frac{CO_t}{q_t},\qquad MP_t=OT_t\,c_t
$$

> **Produce →** $VN$, $OT$ y $MP$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-4"></a>
### Paso 4 · Ruta de producción (op_02 a op_06, op_09, op_10)
**Qué hace.** Calcula la capacidad de la planta con su cuello de botella. Para cada proceso: el ciclo es el tiempo entre los operadores, y el tiempo efectivo es el ciclo entre la eficiencia del año. El proceso más lento es el **cuello de botella** y define cuántas unidades por hora salen. Las horas de planta son el producto de los 6 renglones del calendario. También se calculan la utilización y las horas máquina y de mano de obra, que son bases de asignación del paso 5.

**Diagrama**

```mermaid
flowchart LR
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
  EF --> HM
```

**Fórmulas**

$$
HP_t=h\cdot s\cdot\ell\cdot dw\cdot wm\cdot my,\qquad \text{ciclo}_r=\frac{\tau_r}{o_r},\qquad \text{ef}_{r,t}=\frac{\text{ciclo}_r}{e_{r,t}},\qquad \text{lab}_{r,t}=\frac{\tau_r}{e_{r,t}}
$$

$$
CB_t=\max_r\text{ef}_{r,t},\qquad CAP_t=\frac{3600}{CB_t}HP_t,\qquad u_t=\frac{OT_t}{CAP_t}
$$

$$
HM_t=\frac{OT_t\sum_r\text{ef}_{r,t}}{3600},\qquad HMO_t=\frac{OT_t\sum_r\text{lab}_{r,t}}{3600}
$$

**Notas**

- Si falta un renglón del calendario, la capacidad no se calcula y se genera un *warning*. Una eficiencia en blanco vale 1. Todos los productos comparten la misma ruta; la ruta por producto de Industry se reporta como *warning* (aún no se calcula).

> **Produce →** Cuello de botella, capacidad anual $CAP$, utilización $u$, horas máquina $HM$ y horas de mano de obra directa $HMO$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-5"></a>
### Paso 5 · Gastos indirectos de fabricación (op_11, op_12)
**Qué hace.** Cada partida de Industry › Manufacturing overhead (electricidad, mantenimiento, seguros…) tiene una base de asignación. La tasa es el monto entre el total de la base del año. Como toda la producción comparte la ruta, el absorbido total es el monto completo (cuando la base es mayor que 0). Una base desconocida usa unidades producidas y genera un *warning*.

**Fórmulas**

$$
\text{tasa}_{o,t}=\frac{TC\,GIF_{o,t}}{\text{base}_{o,t}},\qquad \text{base}\in\{HM_t,\ HMO_t,\ OT_t\}
$$

$$
GIFA_t=\sum_o TC\,GIF_{o,t}\,\mathbf{1}[\text{base}_{o,t}>0]
$$

> **Produce →** $GIFA$ (gastos indirectos absorbidos) y la tasa por partida.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-6"></a>
### Paso 6 · Materiales indirectos (hook)
**Qué hace.** Si el usuario capturó montos de gastos indirectos de fabricación, el renglón de materiales indirectos del costo de ventas es el absorbido del paso 5. Si no, se usa la regla Novus: % de las ventas.

**Diagrama**

```mermaid
flowchart LR
  GIF["Partidas de gastos indirectos<br/>(Industry)"] --> Q{"¿Hay montos capturados?"}
  Q -->|sí| ABS["Absorbido por horas máquina,<br/>horas de mano de obra o unidades"]
  Q -->|no| PCT["% de ventas (regla Novus)"]
  ABS --> MI["Materiales indirectos<br/>del costo de ventas"]
  PCT --> MI
```

**Fórmulas**

$$
MI_t=\begin{cases}GIFA_t & \text{si hay montos capturados}\\ k^{ind}_t\,VN_t & \text{si no}\end{cases}
$$

> **Produce →** $MI$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-7"></a>
### Paso 7 · Nómina y costo de ventas (heredado)
**Qué hace.** La nómina por clase laboral (MOD, MOI, ingeniería, administrativa) y el costo de ventas son los de Manufacturing. La nómina administrativa va a gastos de operación.

**Fórmulas**

$$
CV_t=MP_t+N^{MOD}_t+N^{MOI}_t+N^{ING}_t+MI_t,\qquad UB_t=VN_t-CV_t
$$

> **Produce →** $CV$ y $UB$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-8"></a>
### Paso 8 · Costo unitario de producción (op_18)
**Qué hace.** El costo de ventas del año entre las órdenes de trabajo fabricadas. El desglose (material, mano de obra directa e indirecta, ingeniería, indirectos) sale en la pestaña *Production Operations*.

**Fórmulas**

$$
CU_t=\frac{CV_t}{OT_t}\qquad(OT_t=0\Rightarrow CU_t=0)
$$

> **Produce →** $CU$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-9"></a>
### Paso 9 · Servicios, depreciación y utilidad de operación (heredado)
**Qué hace.** Servicios (suma mensual × 12, encadenada con la inflación), depreciación por activo (valor del año × tasa) y gastos de operación = servicios + nómina administrativa + depreciación.

**Fórmulas**

$$
GOP_t=GA_t+N^{ADM}_t+D_t,\qquad UO_t=UB_t-GOP_t
$$

> **Produce →** $GOP$ y $UO$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-10"></a>
### Paso 10 · Financiamiento (hook en la obra civil)
**Qué hace.** El mismo préstamo de Manufacturing: activos del año cero + obra civil + un año de sueldos y servicios, amortizado en línea recta a la tasa líder del año cero. Solo cambia la obra civil: su % sale de Industry › `civil_works_and_installation` del primer año (si no está, 35 %).

**Fórmulas**

$$
A=MAQ_0+V^{otros}_0+\omega\,MAQ_0+\textstyle\sum_cN^c_0+GA_0,\qquad p=\frac{A}{M},\qquad Int_k=\frac{i_0}{12}\big(A-(k-1)p\big)
$$

> **Produce →** $A$, $Int$ y $Pr$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-11"></a>
### Paso 11 · Impuestos y utilidad neta (heredado)
**Qué hace.** Como en el template Novus, se restan interés y principal antes de impuestos. ISR y PTU se calculan sobre la misma UAI y valen 0 en un año con pérdida.

**Fórmulas**

$$
UAI_t=UO_t-Int_t-Pr_t,\qquad UN_t=UAI_t-(\tau^{ISR}_t+\tau^{PTU}_t)\max(UAI_t,0)
$$

> **Produce →** $UAI$, impuestos y $UN$.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-12"></a>
### Paso 12 · Flujo de efectivo y balance (heredado)
**Qué hace.** Entradas: saldo inicial, ventas y préstamo; salidas: costos, nóminas, servicios, compras de activos (en su año de adquisición), maquinaria y obra civil, principal, intereses e impuestos. El saldo final se encadena. El balance es el de Manufacturing.

**Fórmulas**

$$
C_t=C_{t-1}+VN_t+\mathbf{1}[t=0]A-S_t
$$

> **Produce →** $C_t$ (saldo final de efectivo).

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="paso-13"></a>
### Paso 13 · Evaluación (heredado)
**Qué hace.** La metodología Novus, que es fija: TIR y VPN sobre el saldo final de efectivo de cada año. TREMA = tasa líder del año cero + inflación del año cero + prima de riesgo (la captura el profesor). Se acepta si VPN > 0 y TIR > TREMA.

**Fórmulas**

$$
VPN=\sum_{t=0}^{T-1}\frac{C_t}{(1+TREMA)^{t+1}},\qquad \text{Aceptar}\iff VPN>0\ \wedge\ TIR>TREMA
$$

> **Produce →** TREMA, VPN, TIR y decisión.

<sub>[↑ Volver al índice](#indice)</sub>

---

<a id="ejemplo"></a>

## Ejemplo resuelto: template Transformative

Archivo `transformative.xlsx`: horizonte 2025–2035. El cuello de botella es el proceso *Assembly 15*. No trae montos de gastos indirectos, así que los materiales indirectos usan el % de ventas. Prima de riesgo 0.

| Concepto | Valor |
|---|---:|
| Unidades 2025 / 2026 / 2035 | 16,000 / 84,881 / 149,634 |
| Rendimiento de calidad 2025 / 2026 / 2027 en adelante | 0.80 / 0.85 / 0.90 |
| Precio por unidad 2025 → 2035 | 7,700 → 10,757 |
| Costo de material por unidad 2025 (nota de la BOM) → 2035 | 6,121 → 8,551 |
| Órdenes de trabajo 2025 / 2026 | 20,000 / 99,860 |
| Capacidad anual 2026 (cuello Assembly 15) | 162,000 |
| Utilización 2026 | 61.64 % |
| Ventas netas 2025 / 2026 | 123,200,000 / 675,805,546 |
| Utilidad bruta 2025 / 2026 / 2027 | −14,488,600 / 569,175 / 40,159,534 |
| Costo unitario 2025 / 2026 (CV ÷ OT) | 6,884 / 6,762 |
| Obra civil (35 % de 8,060,000) | 2,821,000 |
| Monto financiado (60 meses al 16 %) | 40,809,696 |
| Saldo final de efectivo 2025 / 2030 / 2035 | −18,473,548 / 16,064,935 / 192,494,338 |
| TREMA (16 % + inflación 2025 + 0) | 20.30 % |
| TIR / VPN | 24.97 % / 23,332,856 |
| **Decisión** | **Aceptar (VPN > 0 y 24.97 % > 20.30 %)** |

> **Lectura.** El margen por unidad es estrecho (el material cuesta 80 % del precio), así que la planta necesita volumen: en 2025 pierde, en 2026 apenas cubre su costo de ventas y desde 2027 deja utilidad. La utilización va de 36 % a 87 %, así que hay holgura para crecer sin invertir en otra línea. La TIR pasa la TREMA por menos de 5 puntos, así que el proyecto es sensible al precio y al rendimiento.
