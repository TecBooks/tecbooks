#!/usr/bin/env node
// Lobby bots: fill a game room with N fake students so the lobby, teams and
// rounds can be tested from one browser (you play as the teacher or as one
// more student). Local or develop only.
//
// Usage (Node 22+, no dependencies):
//   node scripts/lobby-bots.mjs --code AbC123 --bots 19
//   node scripts/lobby-bots.mjs --code AbC123 --bots 19 --url https://<develop worker>
//
// Options:
//   --code      room code shown in the teacher's lobby (required)
//   --bots      how many students to connect (default 5)
//   --url       worker base URL (default http://localhost:8787)
//   --email / --password  login used for the join request
//               (or BOT_EMAIL / BOT_PASSWORD; default bots@tecbooks.test / bots-password)
//   --register  create that login first if it does not exist (dev data only)
//   --shuffle   when the teacher allows team changes, each bot picks a random team
//   --prefix    display name prefix (default "Bot")
//
// Why one login is enough: POST /api/games/rooms/:code/join needs a signed-in
// session, but the player identity is the game session token it returns (a
// new random id per join). So N joins with one account = N different players.
// Ctrl+C disconnects every bot.

import process from "node:process";

const DEFAULTS = {
  url: "http://localhost:8787",
  bots: 5,
  email: process.env.BOT_EMAIL ?? "bots@tecbooks.test",
  password: process.env.BOT_PASSWORD ?? "bots-password",
  prefix: "Bot",
};
const HEARTBEAT_MS = 30_000;
const JOIN_SPACING_MS = 150;

function parseArgs(argv) {
  const options = { ...DEFAULTS, register: false, shuffle: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = () => argv[++i];
    if (flag === "--code") options.code = next();
    else if (flag === "--bots") options.bots = Number(next());
    else if (flag === "--url") options.url = next().replace(/\/+$/, "");
    else if (flag === "--email") options.email = next();
    else if (flag === "--password") options.password = next();
    else if (flag === "--prefix") options.prefix = next();
    else if (flag === "--register") options.register = true;
    else if (flag === "--shuffle") options.shuffle = true;
    else throw new Error(`Unknown option ${flag}`);
  }
  if (!options.code) throw new Error("--code is required (the room code from the lobby)");
  if (!Number.isInteger(options.bots) || options.bots < 1 || options.bots > 200) {
    throw new Error("--bots must be 1-200");
  }
  return options;
}

// Never point bots at production: only localhost or a "develop" worker.
function assertSafeTarget(url) {
  const host = new URL(url).hostname;
  const local = host === "localhost" || host === "127.0.0.1";
  if (!local && !host.includes("develop")) {
    throw new Error(`Refusing to run against ${host}: use localhost or the develop worker`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sessionCookieFrom(response) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  const session = cookies.find((cookie) => cookie.startsWith("session="));
  return session ? session.split(";")[0] : null;
}

async function postJson(url, body, cookie) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function signIn({ url, email, password, register }) {
  const login = await postJson(`${url}/api/auth/login`, { email, password });
  if (login.response.ok) return sessionCookieFrom(login.response);
  if (!register) {
    throw new Error(`Login failed (${login.response.status}) for ${email}; run once with --register`);
  }
  const created = await postJson(`${url}/api/auth/register`, {
    email,
    password,
    first_name: "Lobby",
    last_name: "Bots",
  });
  if (!created.response.ok) {
    throw new Error(`Register failed (${created.response.status}): ${JSON.stringify(created.data)}`);
  }
  console.log(`Created login ${email}`);
  return sessionCookieFrom(created.response);
}

async function joinRoom({ url, code }, cookie, displayName) {
  const { response, data } = await postJson(
    `${url}/api/games/rooms/${encodeURIComponent(code)}/join`,
    { displayName },
    cookie,
  );
  if (!response.ok || !data.sessionToken) {
    throw new Error(`Join failed for ${displayName} (${response.status}): ${data.error ?? ""}`);
  }
  return data.sessionToken;
}

function connectBot(options, name, token) {
  const wsUrl = `${options.url.replace(/^http/, "ws")}/ws/rooms/${encodeURIComponent(options.code)}?token=${encodeURIComponent(token)}`;
  const socket = new WebSocket(wsUrl);
  const bot = { name, socket, teamId: null, heartbeat: null };

  socket.addEventListener("open", () => {
    bot.heartbeat = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send("ping"), HEARTBEAT_MS);
  });
  socket.addEventListener("message", (event) => {
    if (event.data === "pong") return;
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    handleMessage(options, bot, message);
  });
  socket.addEventListener("close", (event) => {
    clearInterval(bot.heartbeat);
    console.log(`${name} disconnected (${event.code}${event.reason ? ` ${event.reason}` : ""})`);
  });
  socket.addEventListener("error", () => console.log(`${name} socket error`));
  return bot;
}

function handleMessage(options, bot, message) {
  if (message.type === "welcome") {
    bot.userId = message.you?.userId ?? null;
    bot.teamId = message.you?.teamId ?? null;
    console.log(`${bot.name} in lobby (status ${message.status}, team ${bot.teamId ?? "-"})`);
    if (options.shuffle && message.allowTeamChanges) chooseRandomTeam(bot, message.teams);
  } else if (message.type === "presence") {
    const assigned = message.teamAssignments?.[bot.userId];
    if (assigned) bot.teamId = assigned;
    if (options.shuffle && message.allowTeamChanges && !bot.shuffled) chooseRandomTeam(bot, message.teams);
  } else if (message.type === "round_started" && bot.isReporter) {
    console.log(`Round ${message.currentRound}/${message.totalRounds} started (${message.timeRoundSeconds}s)`);
  } else if (message.type === "game_over" && bot.isReporter) {
    console.log(`Game over after round ${message.currentRound}`);
  } else if (message.type === "error") {
    console.log(`${bot.name} error: ${message.message}`);
  }
}

function chooseRandomTeam(bot, teams) {
  if (!teams?.length) return;
  const team = teams[Math.floor(Math.random() * teams.length)];
  bot.shuffled = true;
  bot.socket.send(JSON.stringify({ type: "choose_team", payload: { teamId: team.id } }));
  console.log(`${bot.name} → ${team.name ?? team.id}`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  assertSafeTarget(options.url);

  const cookie = await signIn(options);
  if (!cookie) throw new Error("The worker did not return a session cookie");

  const bots = [];
  for (let i = 1; i <= options.bots; i += 1) {
    const name = `${options.prefix} ${String(i).padStart(2, "0")}`;
    try {
      const token = await joinRoom(options, cookie, name);
      const bot = connectBot(options, name, token);
      // One bot prints round events so the log is not repeated N times.
      bot.isReporter = i === 1;
      bots.push(bot);
    } catch (error) {
      console.log(error.message);
    }
    await sleep(JOIN_SPACING_MS);
  }
  console.log(`${bots.length}/${options.bots} bots joining room ${options.code}. Ctrl+C to disconnect them.`);

  process.on("SIGINT", () => {
    for (const bot of bots) {
      clearInterval(bot.heartbeat);
      bot.socket.close(1000, "bot stopped");
    }
    setTimeout(() => process.exit(0), 500);
  });
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
