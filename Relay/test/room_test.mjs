// Checks one relay room end to end against a local "wrangler dev" that this script starts and stops itself.
// Run from the Relay folder: node test/room_test.mjs
// Never talks to the published relay.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const RELAY = fileURLToPath(new URL("..", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUIET = 400; // how long to wait before saying "nothing arrived"

let failed = 0;
function check(name, pass, detail = "") {
  if (!pass) failed++;
  console.log(pass ? "PASS" : "FAIL", name, pass ? "" : detail);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer().on("error", reject).listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

const port = await freePort();
const base = `127.0.0.1:${port}`;

class Client {
  constructor(path, headers) {
    this.got = [];
    this.closed = null;
    this.ws = new WebSocket(`ws://${base}${path}`, { headers });
    this.ws.on("message", (d) => this.got.push(JSON.parse(d)));
    this.ws.on("close", (code) => (this.closed = code));
    this.ws.on("error", (e) => (this.error = e.message));
  }
  send(m) {
    this.ws.send(typeof m === "string" ? m : JSON.stringify(m));
  }
  // First message (or close) that matches, or undefined after the timeout.
  async until(test, ms = 5000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) {
      const hit = test(this);
      if (hit) return hit;
    }
  }
  wait(match, ms) {
    return this.until((c) => c.got.find((m) => Object.entries(match).every(([k, v]) => m[k] === v)), ms);
  }
  // Local wrangler can take 10 s to drop the connection after it has already sent the close code.
  waitClose(ms = 15000) {
    return this.until((c) => c.closed, ms);
  }
}

const keys = []; // every secret key handed out, to check that none leaks

async function openRoom(path = "/host") {
  const host = new Client(path);
  const room = await host.wait({ op: "room" });
  if (!room) throw new Error("no room: " + host.error);
  if (room.key) keys.push(room.key);
  return { host, code: room.code, key: room.key };
}

const openResumable = () => openRoom("/host?resume=1");
const comeBack = (code, key) => new Client(`/host?code=${code}`, { "X-Room-Key": key });

async function refused(client) {
  await client.until((c) => c.error || c.got.length);
  return /403/.test(client.error) && !client.got.length;
}

async function joinRoom(code, n, token = `token-${code}-${n}`) {
  const phone = new Client(`/join?code=${code}`);
  await phone.until((c) => c.ws.readyState === WebSocket.OPEN || c.closed);
  if (!phone.closed) phone.send({ op: "hello", name: `P${n}`, color: "#112233", token });
  phone.welcome = await phone.until((c) => c.closed || c.got.find((m) => m.op === "welcome" || m.op === "error"));
  return phone;
}

const open = (phone) => phone.ws.readyState === WebSocket.OPEN;

async function selfie(phone, host) {
  phone.send({ op: "photo", data: "data:image/png;base64," + Buffer.from("selfie").toString("base64") });
  return (await host.wait({ t: "photo", id: phone.welcome.id }))?.s;
}

// The game comes back in time.
async function gameReturns() {
  const { host, code, key } = await openResumable();
  check("a resumable room gets a secret key", /^[0-9a-f]{32}$/.test(key));
  const phones = [];
  for (let n = 1; n <= 3; n++) phones.push(await joinRoom(code, n));
  host.ws.terminate();
  await sleep(QUIET);
  check("game cut off: phones stay in the room", phones.every((p) => open(p) && !p.got.some((m) => m.op === "closed")));

  phones[0].send({ op: "ping" });
  phones[0].send({ op: "msg", t: "lost", v: 1, s: "" });
  check("phone pings are still answered", !!(await phones[0].wait({ op: "pong" })));
  phones[1].ws.terminate();
  phones[1] = await joinRoom(code, 2);
  check("a phone that drops meanwhile gets its seat back", phones[1].welcome?.id === 2);
  phones[2].ws.terminate();
  phones.push(await joinRoom(code, 4));
  check("a new phone can join meanwhile", phones[3].welcome?.id === 4);

  check("wrong key is refused", await refused(comeBack(code, "0".repeat(32))));
  check("empty key is refused", await refused(comeBack(code, "")));
  check("right key for another room is refused", await refused(comeBack((await openResumable()).code, key)));
  check("phones are untouched by wrong keys", [0, 1, 3].every((i) => open(phones[i])));

  const back = comeBack(code, key);
  const room = await back.wait({ op: "room" });
  check("right key brings the same room back", room?.code === code && room.key === key && room.resumed === true, back.error);
  await sleep(QUIET);
  const list = (op) => back.got.filter((m) => m.op === op).map((m) => m.id).sort().join();
  check("game hears who is here (1,2,4) and who left (3)", list("join") === "1,2,4" && list("leave") === "3", JSON.stringify(back.got));
  back.send({ op: "send", id: 0, t: "hi", v: 1, s: "" });
  check("game reaches the phones again", !!(await phones[0].wait({ t: "hi" })) && !!(await phones[3].wait({ t: "hi" })));
  phones[0].send({ op: "msg", t: "yo", v: 1, s: "" });
  check("phones reach the game again", (await back.wait({ t: "yo" }))?.id === 1);

  // The relay still believes in the old connection: the one with the key wins.
  const newer = comeBack(code, key);
  check("the key also replaces a connection that looks alive", !!(await newer.wait({ op: "room", resumed: true })) && (await back.waitClose()) === 4000, `close ${back.closed}`);
  await sleep(QUIET);
  phones[0].send({ op: "msg", t: "again", v: 1, s: "" });
  check("the room goes on after the replacement", !!(await newer.wait({ t: "again" })));

  check("no phone ever sees the key", !phones.some((p) => JSON.stringify(p.got).includes(key)));
  newer.ws.close(1000);
  check("a normal goodbye closes a resumable room at once", (await phones[0].waitClose()) === 4001);
  check("the key is dead after that", await refused(comeBack(code, key)));
}

// The game never comes back: really waits the 60 seconds. A second room that did come back must outlive them.
async function gameNeverReturns() {
  const gone = await openResumable();
  const kept = await openResumable();
  const [p, q] = [await joinRoom(gone.code, 1), await joinRoom(kept.code, 1)];
  const k = await selfie(p, gone.host);
  const photo = () => fetch(`http://${base}/photo?code=${gone.code}&id=1&k=${k}`).then((r) => r.status);
  const before = await photo();
  gone.host.ws.terminate();
  kept.host.ws.terminate();
  const t0 = Date.now();
  await sleep(1000);
  await joinRoom(gone.code, 2); // a late player must not move the 60-second alarm
  const back = comeBack(kept.code, kept.key);
  await back.wait({ op: "room" });
  await sleep(54000);
  check("after 55 s the room still waits", open(p) && !p.got.some((m) => m.op === "closed"));
  await p.wait({ op: "closed" }, 20000);
  const seconds = (Date.now() - t0) / 1000;
  check("after 60 s the room closes", seconds > 59 && seconds < 65 && (await p.waitClose()) === 4001, `${seconds} s, close ${p.closed}`);
  check("the selfie is deleted with it", before === 200 && (await photo()) === 404);
  check("the key is too late", await refused(comeBack(gone.code, gone.key)));
  const late = await joinRoom(gone.code, 1);
  check("the code no longer works", (await late.waitClose()) === 4004, `close ${late.closed}`);
  q.send({ op: "msg", t: "alive", v: 1, s: "" });
  check("a room whose game came back outlives the 60 s", !!(await back.wait({ t: "alive" })));
  back.ws.close(1000);
}

async function run() {
  // --- 8 phones, the 9th is refused ---
  const { host, code } = await openRoom();
  const phones = [];
  for (let n = 1; n <= 8; n++) phones.push(await joinRoom(code, n));
  check("8 phones join with seats 1-8", phones.map((p) => p.welcome?.id).join() === "1,2,3,4,5,6,7,8");
  await sleep(QUIET);
  check("game hears 8 joins", host.got.filter((m) => m.op === "join" && !m.rejoin).length === 8);
  const ninth = await joinRoom(code, 9);
  check("9th phone is refused", (await ninth.waitClose()) === 4009 && !ninth.got.some((m) => m.op === "welcome"), `close ${ninth.closed}`);

  // --- messages reach the right side ---
  host.send({ op: "send", id: 0, t: "all", v: 1, s: "" });
  host.send({ op: "send", id: 3, t: "one", v: 1, s: "" });
  await sleep(QUIET);
  check("game message to everyone reaches 8", phones.filter((p) => p.got.some((m) => m.t === "all")).length === 8);
  check("game message to phone 3 reaches only phone 3", phones.filter((p) => p.got.some((m) => m.t === "one")).map((p) => p.welcome.id).join() === "3");
  phones.forEach((p, i) => p.send({ op: "msg", t: "answer", v: i, s: "" }));
  await sleep(QUIET);
  check("8 answers arrive with the right number", host.got.filter((m) => m.t === "answer" && m.id === m.v + 1).length === 8);

  // --- drop and come back ---
  phones[3].ws.terminate();
  check("game hears phone 4 leave", !!(await host.wait({ op: "leave", id: 4 })));
  phones[3] = await joinRoom(code, 4);
  check("phone 4 gets its seat back", phones[3].welcome?.id === 4, JSON.stringify(phones[3].welcome));
  check("game hears it as a rejoin", !!(await host.wait({ op: "join", id: 4, rejoin: true })));

  // --- a phone cannot act as another ---
  phones[1].send({ op: "msg", id: 1, t: "fake", v: 7, s: "" });
  const fake = await host.wait({ t: "fake" });
  check("phone 2 claiming id 1 still arrives as 2", fake?.id === 2, JSON.stringify(fake));
  phones[1].send({ op: "hello", name: "P1", color: "#112233", token: `token-${code}-1` });
  phones[1].send({ op: "send", id: 1, t: "fakegame", v: 1, s: "" });
  phones[1].send({ op: "msg", t: "still2", v: 1, s: "" });
  check("a second hello cannot change seat", (await host.wait({ t: "still2" }))?.id === 2);
  await sleep(QUIET);
  check("a phone cannot send as the game", !phones.some((p) => p.got.some((m) => m.t === "fakegame")));

  // --- bad and oversized messages are ignored ---
  const before = host.got.length;
  const bad = phones[4];
  bad.send("not json");
  bad.send({ op: "unknown" });
  bad.ws.send(Buffer.from([1, 2, 3]));
  bad.send({ op: "msg", t: "big", v: 1, s: "x".repeat(2000) });
  bad.send({ op: "photo", data: "data:image/png;base64," + "A".repeat(400000) });
  bad.send({ op: "photo", data: "data:text/html;base64,AAAA" });
  await sleep(QUIET);
  check("bad and oversized messages never reach the game", host.got.length === before, JSON.stringify(host.got.slice(before)));
  bad.send({ op: "msg", t: "after", v: 1, s: "y".repeat(500) });
  const after = await host.wait({ t: "after" });
  check("that phone still works, and long text is cut to 200", after?.id === 5 && after.s.length === 200);

  // --- the game leaves: the room closes ---
  host.ws.close(1000);
  const codes = await Promise.all(phones.map((p) => p.waitClose()));
  check("all phones are closed when the game leaves", codes.every((c) => c === 4001), codes.join());
  check("all phones are told why", phones.every((p) => p.got.some((m) => m.op === "closed")));
  const late = await joinRoom(code, 1);
  check("the old code no longer works", (await late.waitClose()) === 4004, `close ${late.closed}`);

  // --- valid JSON that is not a proper message must not disturb the room (one room per case) ---
  for (const evil of ["null", '{"op":"msg","t":{"toString":1}}', '{"op":"photo","data":"data:image/png;base64,A"}']) {
    const r = await openRoom();
    const [p1, p2] = [await joinRoom(r.code, 1), await joinRoom(r.code, 2)];
    p1.send(evil);
    await sleep(QUIET);
    const state = `sender close ${p1.closed}, other close ${p2.closed}, game close ${r.host.closed}`;
    const alive = !p1.closed && !p2.closed && !r.host.closed;
    if (!p2.closed) p2.send({ op: "msg", t: "alive", v: 1, s: "" });
    check(`room survives ${evil}`, alive && !!(await r.host.wait({ t: "alive" }, 2000)), state);
    r.host.ws.terminate();
  }

  // --- same junk before joining and from the game side, then a real selfie still works ---
  const r = await openRoom();
  const early = new Client(`/join?code=${r.code}`);
  await early.until((c) => c.ws.readyState === WebSocket.OPEN);
  early.send("null");
  early.send({ op: "hello", name: { toString: 1 }, token: "junk" });
  await sleep(QUIET);
  check("junk hello gets no seat", early.got.every((m) => m.op !== "welcome"));
  const p1 = await joinRoom(r.code, 1);
  r.host.send("null");
  r.host.send({ op: "send", id: { toString: 1 }, t: "junk", v: 1, s: "" });
  r.host.send({ op: "send", id: 0, t: "junk", v: 1, s: { toString: 1 } });
  r.host.send({ op: "send", id: 0, t: "real", v: 5, s: "ok" });
  check("junk from the game is ignored, the next message arrives", !!(await p1.wait({ t: "real", v: 5, s: "ok" })) && !p1.got.some((m) => m.t === "junk"));
  const key = await selfie(p1, r.host);
  const photo = await fetch(`http://${base}/photo?code=${r.code}&id=1&k=${key}`);
  check("a good selfie still reaches the game", photo.ok && (await photo.text()) === "selfie", `status ${photo.status}`);
  r.host.ws.terminate();

  // --- a game that does not know about keys: exactly as before, any cut closes the room ---
  const lost = await openRoom();
  check("old game: the room message is unchanged", JSON.stringify(lost.host.got[0]) === JSON.stringify({ op: "room", code: lost.code }));
  check("old game: its room cannot be taken with a made-up key", await refused(comeBack(lost.code, "undefined")));
  const p = [await joinRoom(lost.code, 1), await joinRoom(lost.code, 2)];
  const t0 = Date.now();
  lost.host.ws.terminate(); // connection cut without a goodbye
  await Promise.all(p.map((x) => x.wait({ op: "closed" })));
  check("old game: a cut closes the room at once", Date.now() - t0 < 5000 && (await Promise.all(p.map((x) => x.waitClose()))).join() === "4001,4001");
  const again = await joinRoom(lost.code, 1);
  check("old game: the code no longer works", (await again.waitClose()) === 4004, `close ${again.closed}`);

  // --- a game that can come back ---
  await Promise.all([gameReturns(), gameNeverReturns()]);

  // --- two rooms still open when the server is killed, no selfie in either: see checkStorage ---
  const plain = await openRoom();
  await joinRoom(plain.code, 1);
  const resumed = await openResumable();
  await joinRoom(resumed.code, 1);
  resumed.host.ws.terminate();
  await sleep(QUIET);
  await comeBack(resumed.code, resumed.key).wait({ op: "room" });
}

// What the stopped server left on disk: only the two open rooms hold names, and both will be forgotten in 12 hours.
function checkStorage(state) {
  const dir = join(state, "v3", "do", "partyknowledge-relay-Room");
  const rows = (file, sql) => {
    const db = new DatabaseSync(join(dir, file));
    const all = db.prepare(sql).all();
    db.close();
    return all;
  };
  const named = readdirSync(dir)
    .filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")
    .filter((f) => rows(f, "select name from sqlite_master where name = '_cf_KV'").length && rows(f, "select key from _cf_KV where key = 'seats'").length)
    .map((f) => f.slice(0, -7));
  check("closed rooms keep no names", named.length === 2, `${named.length} rooms with names, expected the 2 open ones`);
  const alarms = new Map(rows("metadata.sqlite", "select actor_id, scheduled_time / 1000000 as ms from _cf_ALARM").map((a) => [a.actor_id, a.ms]));
  const hours = named.map((id) => (alarms.get(id) - Date.now()) / 3600000);
  check("every room with players is forgotten within 12 hours, selfie or not", hours.length > 0 && hours.every((h) => h > 11.9 && h <= 12), hours.join());
}

const state = mkdtempSync(join(tmpdir(), "pk-relay-"));
const server = spawn(
  process.execPath,
  ["node_modules/wrangler/bin/wrangler.js", "dev", "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", "0", "--persist-to", state],
  { cwd: RELAY, env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" }, stdio: ["ignore", "pipe", "pipe"] }
);
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));

try {
  let up = false;
  for (let i = 0; i < 120 && !up && server.exitCode === null; i++) {
    await sleep(500);
    up = await fetch(`http://${base}/health`).then((r) => r.ok, () => false);
  }
  if (!up) throw new Error("wrangler dev did not start");
  console.log(`local relay on ${base} (pid ${server.pid})`);
  await run();
} catch (e) {
  check("test ran to the end", false, e.stack);
} finally {
  // wrangler starts workerd as a child, so stop the whole tree (only ours).
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"]);
  else server.kill();
  await sleep(500);
  try {
    checkStorage(state);
  } catch (e) {
    check("storage could be read", false, e.stack);
  }
  rmSync(state, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
const errors = log.split(/\r?\n/).filter((l) => /error|exception/i.test(l));
check("no errors in the server log", errors.length === 0, "\n  " + errors.join("\n  "));
check("no secret key in the server log", keys.length > 0 && !keys.some((k) => log.includes(k)));
if (failed) console.log("--- server log (end) ---\n" + log.slice(-3000));
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
