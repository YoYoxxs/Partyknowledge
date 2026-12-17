// Checks one relay room end to end against a local "wrangler dev" that this script starts and stops itself.
// Run from the Relay folder: node test/room_test.mjs
// Never talks to the published relay.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  constructor(path) {
    this.got = [];
    this.closed = null;
    this.ws = new WebSocket(`ws://${base}${path}`);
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

async function openRoom() {
  const host = new Client("/host");
  const room = await host.wait({ op: "room" });
  if (!room) throw new Error("no room: " + host.error);
  return { host, code: room.code };
}

async function joinRoom(code, n, token = `token-${code}-${n}`) {
  const phone = new Client(`/join?code=${code}`);
  await phone.until((c) => c.ws.readyState === WebSocket.OPEN || c.closed);
  if (!phone.closed) phone.send({ op: "hello", name: `P${n}`, color: "#112233", token });
  phone.welcome = await phone.until((c) => c.closed || c.got.find((m) => m.op === "welcome" || m.op === "error"));
  return phone;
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
  p1.send({ op: "photo", data: "data:image/png;base64," + Buffer.from("selfie").toString("base64") });
  const key = (await r.host.wait({ t: "photo", id: 1 }))?.s;
  const photo = await fetch(`http://${base}/photo?code=${r.code}&id=1&k=${key}`);
  check("a good selfie still reaches the game", photo.ok && (await photo.text()) === "selfie", `status ${photo.status}`);
  r.host.ws.terminate();

  // --- the game's internet drops. INFO only: shows what happens today, does not decide pass or fail ---
  const lost = await openRoom();
  const p = [await joinRoom(lost.code, 1), await joinRoom(lost.code, 2)];
  lost.host.ws.terminate(); // connection cut without a goodbye
  await Promise.all(p.map((x) => x.waitClose()));
  console.log("INFO game connection cut -> phones closed with", p.map((x) => x.closed).join(), "told:", p[0].got.at(-1)?.op);
  const back = await openRoom();
  console.log("INFO game reconnects -> same room code?", back.code === lost.code);
  const again = await joinRoom(lost.code, 1);
  await again.waitClose();
  console.log("INFO phone retries the old code -> close", again.closed, again.got.at(-1)?.msg);
  back.host.ws.terminate();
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
  rmSync(state, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
const errors = log.split(/\r?\n/).filter((l) => /error|exception/i.test(l));
check("no errors in the server log", errors.length === 0, "\n  " + errors.join("\n  "));
if (failed) console.log("--- server log (end) ---\n" + log.slice(-3000));
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
