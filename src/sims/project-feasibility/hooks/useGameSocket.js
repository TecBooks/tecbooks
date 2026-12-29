import workerApi from "@/utils/worker.util";
import { useEffect, useRef, useState, useCallback } from "react";
import { DEFAULT_RISK_PREMIUM } from "../../../utils/constants/game.js";
import {
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_PING,
  HEARTBEAT_PONG,
  HEARTBEAT_TIMEOUT_MS,
  MAX_FAILED_ATTEMPTS,
  RECONNECT_BASE_MS,
  RECONNECT_MAX_MS,
  WS_CLOSE,
} from "../../../utils/constants/realtime.js";

const WS_BASE = workerApi.defaults.baseURL.replace(/^http/, "ws");

// Heartbeat: if no pong arrives for HEARTBEAT_TIMEOUT_MS the socket is
// treated as dead and closed, which triggers a reconnect (backoff with jitter).

function backoffDelay(attempt) {
  const exp = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt);
  return exp / 2 + Math.random() * (exp / 2);
}

/**
- closeReason (null while connected or retrying):
- - "unauthorized"   token invalid/expired → must join again
- - "room_not_found" room closed or code wrong
- - "unreachable"    gave up after MAX_FAILED_ATTEMPTS; call reconnect()
 */
export function useGameSocket(code, token) {
  const [connected, setConnected] = useState(false);
  const [me, setMe] = useState(null);
  const [projectSelection, setProjectSelection] = useState(null);
  const [premises, setPremises] = useState(null);
  const [productionData, setProductionData] = useState(null);
  const [online, setOnline] = useState([]);
  const [teams, setTeams] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [teamAssignments, setTeamAssignments] = useState({});
  const [allowTeamChanges, setAllowTeamChanges] = useState(true);
  const [socketError, setSocketError] = useState("");
  const [gameStatus, setGameStatus] = useState("lobby");
  const [round, setRound] = useState(null);
  const [timeLeft, setTimeLeft] = useState(null);
  const [closeReason, setCloseReason] = useState(null);
  const [lastError, setLastError] = useState(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  // Team payroll by team id (team_employees messages): the student's own team,
  // or any team the teacher asked for.
  const [teamEmployees, setTeamEmployees] = useState({});
  // Team suppliers by team id (team_suppliers): { parts, suppliers, materialCostPerUnit }.
  const [teamSuppliers, setTeamSuppliers] = useState({});
  // Closed rounds: [{ round, results: { [teamId]: { year, netFlow, balance } } }].
  const [roundResults, setRoundResults] = useState([]);
  // Room risk premium (fraction) set by the teacher; MARR = rate + inflation + this.
  const [riskPremium, setRiskPremium] = useState(null);
  // What the room plays with (GameRules of the project's family), null until welcome.
  const [rules, setRules] = useState(null);
  // Standard families: the teacher's PREMISES edits (whole room) and each
  // team's input edits by team id ({ [editKey]: value }).
  const [standardRoomEdits, setStandardRoomEdits] = useState({});
  const [standardTeamEdits, setStandardTeamEdits] = useState({});
  const wsRef = useRef(null);

  // timeLeft / gameTimeLeft in seconds; frozen while the round is paused.
  // gameTimeLeft is null unless the teacher scheduled the game end.
  const [gameTimeLeft, setGameTimeLeft] = useState(null);
  useEffect(() => {
    if (!round || gameStatus === "game_over") return undefined;
    const seconds = (ms) => Math.max(0, Math.ceil(ms / 1000));

    if (round.paused) {
      setTimeLeft(seconds(round.pausedRemainingMs ?? 0));
      setGameTimeLeft(round.gameEndPausedRemainingMs == null ? null : seconds(round.gameEndPausedRemainingMs));
      return undefined;
    }
    const updateTimeLeft = () => {
      setTimeLeft(seconds(round.endsAt - Date.now()));
      setGameTimeLeft(round.gameEndsAt ? seconds(round.gameEndsAt - Date.now()) : null);
    };

    updateTimeLeft();
    const timer = setInterval(updateTimeLeft, 1000);
    return () => clearInterval(timer);
  }, [round, gameStatus]);

  useEffect(() => {
    if (!token) return undefined;
    let stopped = false;
    let retryTimer;
    let heartbeatTimer;
    let failedAttempts = 0;
    let lastPongAt = 0;

    setCloseReason(null);

    function handleMessage(e) {
      if (e.data === HEARTBEAT_PONG) {
        lastPongAt = Date.now();
        return;
      }

      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }

      switch (msg.type) {
        case "welcome":
          setMe(msg.you);
          setProjectSelection(msg.projectSelection);
          setPremises(msg.premises);
          setProductionData(msg.production);
          setGameStatus(msg.status);
          setTeams(msg.teams || []);
          setTeamMembers(msg.teamMembers || []);
          setTeamAssignments(msg.teamAssignments || {});
          setAllowTeamChanges(msg.allowTeamChanges !== false);
          setRoundResults(msg.roundResults || []);
          setRiskPremium(Number.isFinite(msg.riskPremium) ? msg.riskPremium : DEFAULT_RISK_PREMIUM);
          setRules(msg.rules ?? null);
          setStandardRoomEdits(msg.standardEdits?.room ?? {});
          setStandardTeamEdits(
            msg.standardEdits?.team && msg.you?.teamId ? { [msg.you.teamId]: msg.standardEdits.team } : {},
          );
          break;
        // scope "room" / "team": a change; no scope: the reply to standard_edits_get.
        case "standard_edits":
          if (msg.scope === "room") setStandardRoomEdits(msg.edits ?? {});
          else if (msg.scope === "team") {
            setStandardTeamEdits((current) => ({ ...current, [msg.teamId]: msg.edits ?? {} }));
          } else {
            setStandardRoomEdits(msg.room ?? {});
            if (msg.teamId) setStandardTeamEdits((current) => ({ ...current, [msg.teamId]: msg.team ?? {} }));
          }
          break;
        case "risk_premium":
          setRiskPremium(msg.value);
          break;
        case "premise_updated":
          setPremises((current) => applyPremiseChange(current, msg));
          break;
        case "production_updated":
          setProductionData((current) => {
            if (!current) return current;
            return {
              ...current,
              teams: { ...current.teams, [msg.teamId]: msg.team },
            };
          });
          break;
        case "presence":
          setOnline(msg.online);
          setTeams(msg.teams || []);
          setTeamMembers(msg.teamMembers || []);
          setTeamAssignments(msg.teamAssignments || {});
          setAllowTeamChanges(msg.allowTeamChanges !== false);
          setMe((current) =>
            current?.role === "student"
              ? {
                  ...current,
                  teamId:
                    msg.teamAssignments?.[current.userId] ?? current.teamId,
                }
              : current,
          );
          setSocketError("");
          break;
        // round_started: a new round (or the state on connect); round_state:
        // pause / resume / ready teams / scheduled game end.
        case "round_started":
        case "round_state": {
          // Server timestamps → local clock.
          const skew = msg.serverNow - Date.now();
          const paused = msg.status === "paused";
          setGameStatus(msg.status ?? "running");
          setRound({
            currentRound: msg.currentRound,
            totalRounds: msg.totalRounds,
            paused,
            endsAt: paused ? null : msg.endsAt - skew,
            pausedRemainingMs: msg.pausedRemainingMs,
            gameEndsAt: msg.gameEndsAt ? msg.gameEndsAt - skew : null,
            gameEndPausedRemainingMs: msg.gameEndPausedRemainingMs,
            readyTeams: msg.readyTeams ?? [],
          });
          break;
        }
        case "team_employees":
          setTeamEmployees((current) => ({ ...current, [msg.teamId]: msg.employees ?? [] }));
          break;
        case "team_suppliers":
          setTeamSuppliers((current) => ({
            ...current,
            [msg.teamId]: {
              parts: msg.parts ?? [],
              suppliers: msg.suppliers ?? [],
              materialCostPerUnit: msg.materialCostPerUnit ?? 0,
            },
          }));
          break;
        case "round_closed":
          setRoundResults((current) => [
            ...current.filter((entry) => entry.round !== msg.round),
            { round: msg.round, results: msg.results ?? {} },
          ]);
          break;
        case "game_over":
          setGameStatus("game_over");
          setTimeLeft(0);
          // Final standings: every team's results, students included.
          if (Array.isArray(msg.roundResults)) setRoundResults(msg.roundResults);
          break;
        case "error":
          setSocketError(msg.message || "The game room action failed.");
          setLastError({
            code: msg.code,
            message: msg.message,
            at: Date.now(),
          });
          break;
      }
    }

    function scheduleReconnect() {
      if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
        setCloseReason("unreachable");
        return;
      }
      retryTimer = setTimeout(connect, backoffDelay(failedAttempts));
      failedAttempts += 1;
    }

    function connect() {
      const ws = new WebSocket(
        `${WS_BASE}/ws/rooms/${encodeURIComponent(code)}?token=${encodeURIComponent(token)}`,
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        lastPongAt = Date.now();
        clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (Date.now() - lastPongAt > HEARTBEAT_TIMEOUT_MS) {
            ws.close(); // dead connection → onclose → reconnect
            return;
          }
          ws.send(HEARTBEAT_PING);
        }, HEARTBEAT_INTERVAL_MS);
      };

      ws.onmessage = (e) => {
        // A real message from the server means the connection is healthy.
        failedAttempts = 0;
        handleMessage(e);
      };

      ws.onclose = (event) => {
        setConnected(false);
        clearInterval(heartbeatTimer);
        if (stopped) return;

        if (event.code === WS_CLOSE.UNAUTHORIZED) {
          setCloseReason("unauthorized");
          return;
        }
        if (event.code === WS_CLOSE.ROOM_NOT_FOUND) {
          setCloseReason("room_not_found");
          return;
        }
        scheduleReconnect();
      };
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(heartbeatTimer);
      wsRef.current?.close();
    };
  }, [code, token, reconnectNonce]);

  const send = useCallback((obj) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(obj));
    }
  }, []);

  const reconnect = useCallback(() => setReconnectNonce((n) => n + 1), []);

  return {
    connected,
    me,
    projectSelection,
    premises,
    productionData,
    online,
    teams,
    teamMembers,
    teamAssignments,
    allowTeamChanges,
    socketError,
    gameStatus,
    round,
    timeLeft,
    gameTimeLeft,
    closeReason,
    lastError,
    teamEmployees,
    teamSuppliers,
    roundResults,
    riskPremium,
    rules,
    standardRoomEdits,
    standardTeamEdits,
    send,
    reconnect,
  };
}

function applyPremiseChange(current, { path, index, value }) {
  if (!current || !Array.isArray(path)) return current;
  const next = structuredClone(current);
  const target = path.slice(0, -1).reduce((entry, key) => entry?.[key], next.premises);
  if (!target) return current;
  const key = path.at(-1);
  if (Array.isArray(target[key])) target[key][index] = value;
  else target[key] = value;
  return next;
}
