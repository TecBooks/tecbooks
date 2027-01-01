# Diagrama POO del videojuego (multijugador)

> Estado: **implementado** en la rama `merge/poo-gamming` (refactor POO + develop-gamming).
> Soporta todos los negocios actuales excepto Energía: Manufacturing (template oficial y Standard),
> Transformative Processes, Human Capital, Real Estate (renta, venta y hospitality) y Agribusiness.

## 1. Qué cambió

| Antes | Ahora |
|---|---|
| `GameRoom` delegaba a `ws.game.controller.js` (665 líneas, ~25 funciones sueltas) + `ws.gameroom.routes.js` + middlewares | `GameRoom` solo conecta: `GameSession` (lógica), `CommandRouter` (23 comandos, uno por mensaje) y `Broadcaster` |
| Solo funcionaba Manufacturing/Novus; una sala HC/RE/Agro tronaba al cerrar ronda (`cashBalance()` no existe en los modelos Standard) | `GameRules` define qué decide cada familia y `TeamScenario` calcula todas con su propio `FeasibilityModel` |
| `applyTeamDecisions` + `overviewMetrics` + `round-close.service.js` | `TeamScenario`: un solo cálculo para dashboard, Overview y cierre de ronda (las funciones viejas quedan como envoltorios) |

El protocolo WS de los mensajes existentes no cambió. Las llaves del storage del Durable Object son las mismas (las salas abiertas siguen funcionando); se agregaron `gameRules` y `standardEdits`.

## 2. Capas

```
src/sims/project-feasibility/domain/game/   ← compartido (worker + navegador): GameRules, TeamScenario
worker/src/game/                            ← sala: GameSession, estado, comandos, broadcast
src/sims/project-feasibility/ + hooks       ← cliente: useGameSocket, GameLobby, StandardDashboard (modo juego)
```

## 3. Reglas por familia (`GameRules`)

| Familia | Tipo | Maestro decide | Cada equipo decide |
|---|---|---|---|
| Manufacturing (oficial / Standard) | novus | Premisas Novus + prima de riesgo de la sala | Nómina, proveedores del BOM, líneas de producción |
| Transformative Processes | novus | Premisas Novus + prima de riesgo | Nómina y proveedores (sin líneas: su producción sale de las hojas Demand / Capacity) |
| Human Capital, Real Estate (renta, venta, hospitality), Agribusiness | standard | Celdas de la hoja **PREMISES** (incluye la fila `risk_premium`) | Celdas de **todas las demás hojas de entrada** (Demand, Costs, Investment…), nunca General |
| Energy | — | no se puede jugar | — |

## 4. Diagrama — sala (worker)

```mermaid
classDiagram
direction LR

class GameRoom {
  <<DurableObject>>
  +fetch(request)
  +alarm()
  +webSocketMessage(ws, message)
  +webSocketClose(ws)
  +broadcast(data, exclude)
  +closingRound
  +projectSource
}

class GameSession {
  +connect(request)
  +presence(exclude)
  +rules()
  +source() ProjectSource
  +start(user, config)
  +endRound(force)
  +pause() resume() endRoundNow()
  +scheduleGameEnd(minutes)
  +markTeamReady(user, ready)
  +assignStudent() chooseTeam() setTeamChanges()
  +updatePremise() setRiskPremium() studentAction()
  +getEmployees() createEmployee() updateEmployee() deleteEmployee()
  +getSuppliers() changeSupplier()
  +buyProductionLine() updateProductionLine()
  +getStandardEdits() standardEdit() resetStandardEdits()
}

class RoomStore {
  +get(key) put(key, value)
  +transaction(fn)
  +setAlarm(at) deleteAlarm()
}
class RoundClock {
  <<immutable>>
  +start(config, now)
  +isRunning() isOver() isLastRound()
  +expired(now) gameEndReached(now)
  +pause() resume() advance() finish()
  +assertDecisionsOpen()
  +nextAlarmAt()
  +toMessage(now, type)
}
class GameStatus {
  <<enumeration>>
  LOBBY
  RUNNING
  PAUSED
  GAME_OVER
}
class TeamRoster {
  +teams assignments
  +admit(user) assign() choose()
  +teamOf(userId) members()
  +toPresence()
}
class ProjectSource {
  +cbm(fresh)
  +rules()
  +teamSetup()
}
class ProductionBook {
  +ensure() load()
  +payload(role, teamId)
  +buyLine() updateLine()
  +applyFlows(flows)
}
class TeamPayrolls {
  +seed() of(teamId)
  +create() update() remove()
}
class TeamSuppliers {
  +seed() change() view()
  +partCostsByTeam()
}
class StandardEditsBook {
  +room
  +team(teamId)
  +edit(change, sheets)
  +reset(scope, teamId)
  +decisionsFor(teamId)
}
class RoundResults {
  +record(round, results)
  +visibleTo(viewer, gameOver)
}
class RoundCloser {
  +closeYear(teams, decisionsFor, yearIndex)
}
class Broadcaster {
  +all(data) team(teamId, data)
  +each(build) online()
}

GameRoom --> GameSession
GameRoom --> CommandRouter
GameSession --> RoomStore
GameSession --> RoundClock
RoundClock --> GameStatus
GameSession --> TeamRoster
GameSession --> ProjectSource
GameSession --> ProductionBook
GameSession --> TeamPayrolls
GameSession --> TeamSuppliers
GameSession --> StandardEditsBook
GameSession --> RoundResults
GameSession --> RoundCloser
GameSession --> Broadcaster
RoundCloser ..> TeamScenario
ProjectSource ..> GameRules
```

## 5. Diagrama — comandos (23 mensajes del websocket)

Cada mensaje es una clase con su permiso; su `execute` llama a un método de `GameSession`. Errores iguales que antes: `FORBIDEN` "Only teacher can perform this action", `UNAUTHORIZED` "Unauthorized: join the game first", "Invalid JSON", "Unknown event: X", `SERVER_ERROR`.

```mermaid
classDiagram
direction TB

class CommandRouter {
  -commands Map
  +register(command)
  +dispatch(room, ws, message)
  +types
}
class GameCommand {
  <<abstract>>
  +type
  +role
  +authorize(user)
  +execute(context)
}
class TeacherCommand {
  <<abstract>>
}
class TeamCommand {
  <<abstract>>
}

GameCommand <|-- TeacherCommand
GameCommand <|-- TeamCommand
CommandRouter o-- GameCommand

TeacherCommand <|-- StartGame : start_game
TeacherCommand <|-- AssignStudent : assign_student
TeacherCommand <|-- SetTeamChanges : set_team_changes
TeacherCommand <|-- StudentAction : action
TeacherCommand <|-- UpdatePremise : update_premise
TeacherCommand <|-- PauseRound : pause_round
TeacherCommand <|-- ResumeRound : resume_round
TeacherCommand <|-- EndRoundNow : end_round
TeacherCommand <|-- ScheduleGameEnd : schedule_game_end
TeacherCommand <|-- SetRiskPremium : set_risk_premium

TeamCommand <|-- ChooseTeam : choose_team
TeamCommand <|-- MarkTeamReady : team_ready
TeamCommand <|-- GetEmployees : employees_get
TeamCommand <|-- CreateEmployee : employee_create
TeamCommand <|-- UpdateEmployee : employee_update
TeamCommand <|-- DeleteEmployee : employee_delete
TeamCommand <|-- GetSuppliers : suppliers_get
TeamCommand <|-- ChangeSupplier : supplier_change
TeamCommand <|-- BuyProductionLine : buy_production_line
TeamCommand <|-- UpdateProductionLine : update_production_line
TeamCommand <|-- GetStandardEdits : standard_edits_get
TeamCommand <|-- StandardEdit : standard_edit
TeamCommand <|-- ResetStandardEdits : standard_edits_reset
```

Mensajes nuevos (familias Standard):

| Mensaje | Quién | Qué hace |
|---|---|---|
| `standard_edit { key, value \| null }` | maestro (lobby o juego) → hoja PREMISES de la sala; alumno (juego corriendo, sin pausa) → su equipo | cambia una celda de entrada (`null` la regresa al valor del Excel) |
| `standard_edits_reset` | maestro / alumno | borra las ediciones de su alcance |
| `standard_edits_get { teamId? }` | maestro (cualquier equipo) / alumno (el suyo) | responde `standard_edits { room, teamId, team }` |
| evento `standard_edits` | — | `{ scope: 'room', edits }` a todos; `{ scope: 'team', teamId, edits }` al equipo + maestro |

`welcome` agrega `rules` y `standardEdits { room, team }`; en salas Standard `premises` es `null`.

## 6. Diagrama — cálculo compartido

```mermaid
classDiagram
direction LR

class GameRules {
  <<static>>
  +forFamily(family)
  +forCbm(cbm)
  +isPlayable(family)
  +canEditSheet(side, sheet)
  +sheetOfEditKey(key)
}

class TeamScenario {
  +rules
  +cbm() CBM
  +model() FeasibilityModel
  +cashBalance()
  +yearNetCashFlow(yearIndex)
  +startingBalance()
  +overview(riskPremium)
  +cashBalanceOf(cbm)$
  +metricsOf(cbm, riskPremium)$
}

class FeasibilityModel {
  <<refactor POO>>
  +statements()
}
class ManufacturingModel {
  +cashBalance()
}
class TransformativeModel
class EducationModel
class RealEstateModel
class AgribusinessModel
class StandardFamilyModel

TeamScenario --> GameRules
TeamScenario ..> FeasibilityModel : feasibilityModelFor(cbm decidido)
FeasibilityModel <|-- ManufacturingModel
ManufacturingModel <|-- TransformativeModel
FeasibilityModel <|-- StandardFamilyModel
StandardFamilyModel <|-- EducationModel
StandardFamilyModel <|-- RealEstateModel
StandardFamilyModel <|-- AgribusinessModel
```

Cómo aplica las decisiones `TeamScenario` (sin mutar el proyecto de la sala):

- **Novus**: premisas de la sala, nómina, costo por pieza buena de cada proveedor y líneas → `applyDerivedBase` → `ManufacturingModel.cashBalance()`. En Transformative los costos de proveedor también se escriben en la columna *unit cost* de la hoja Bill of Materials (de ahí calcula su costo de material) y las líneas se ignoran.
- **Standard**: `cbmWithEdits(cbm, { ...roomEdits, ...teamEdits })` → modelo de la familia; flujo del año = `cf_ending_cash − cf_beginning_cash`; TIR / VNA / TREMA = la `evaluation` del propio modelo (metodología sin cambios).
- Saldo inicial del equipo: Novus = `startingMoney`; Standard = caja inicial del año cero.

## 7. Secuencia — cierre de ronda

```mermaid
sequenceDiagram
participant A as alarm() / end_round
participant S as GameSession
participant C as RoundCloser
participant T as TeamScenario
participant M as FeasibilityModel

A->>S: endRound(force)
S->>S: clock.expired? / isLastRound?
S->>S: decisionsFor = reglas de la familia
S->>C: closeYear(teams, decisionsFor, round - 1)
loop cada equipo
  C->>T: new TeamScenario(proyecto, decisiones)
  T->>M: feasibilityModelFor(cbm decidido)
  M-->>T: flujo de caja del año
  T-->>C: { year, netFlow }
end
C-->>S: resultados
S->>S: results.record / ProductionBook.applyFlows / clock.advance
S-->>A: round_closed (cada quien ve lo suyo) + round_started | game_over
```

## 8. Pruebas

| Prueba | Qué cubre |
|---|---|
| `src/sims/project-feasibility/domain/game/teamScenario.test.js` (22) | reglas por familia; sin decisiones = calculadora (Novus y cada familia Standard); F1 Standard = template oficial año por año; Transformative: proveedores llegan al BOM, líneas ignoradas; Standard: precios ×1.5 suben el flujo, `risk_premium` sube la TREMA sin mover flujos; no muta el proyecto |
| `worker/src/game/gameSession.test.js` (13) | reglas de producción portadas del controlador viejo; partida completa Novus (Manufacturing y Transformative) y Standard (5 negocios) con sala falsa: lobby, permisos, pausa, decisiones por equipo, cierre de ronda, fin de juego |
| `worker/src/game/commands/commandRouter.test.js` (27) | los 23 mensajes registrados una vez, permisos de maestro / alumno, JSON inválido, evento desconocido, `SERVER_ERROR` |
| E2E local (`wrangler dev` + websockets reales, maestro + 2 alumnos) | sala Manufacturing (20 proveedores cambiados → flujos distintos) y sala Human Capital (PREMISES del maestro, precios del equipo 1, permisos, fin de juego) |
