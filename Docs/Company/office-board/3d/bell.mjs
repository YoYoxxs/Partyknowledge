// Waits for the office button or for Unreal to open, then exits; the exit wakes the manager session.
import http from "node:http";
import net from "node:net";
const PORT = +process.env.BELL_PORT || 47613, UNREAL = +process.env.UNREAL_PORT || 8000, EVERY = +process.env.BELL_EVERY || 10000, PATH = "/office-check";
const s = http.createServer((q, r) => {
  const hit = q.method === "GET" && q.url === PATH;
  r.writeHead(hit ? 200 : 404, { "content-type": "text/html; charset=utf-8", connection: "close" });
  r.end(hit ? `<!DOCTYPE html><html lang="ar" dir="rtl"><title>وصلت</title><body style="font:700 32px system-ui;display:grid;place-items:center;height:90vh;background:#10202a;color:#fff"><p>وصلت لسالم. أغلق هذه الصفحة.</p>` : "", () => { if (hit) { console.log("PRESSED"); process.exit(0) } });
});
s.on("error", e => { console.error("ERROR", e.message); process.exit(1) });
s.listen(PORT, "127.0.0.1", () => console.log("waiting"));
const isOpen = () => new Promise(done => { const c = net.connect(UNREAL, "127.0.0.1"), end = v => { c.destroy(); done(v) }; c.setTimeout(5000, () => end(true)); c.on("connect", () => end(true)); c.on("error", () => end(false)) }); // a slow answer means Unreal is busy, not closed
// Only a change from closed to open counts, so restarting this script while Unreal is open stays quiet.
let was = await isOpen();
setInterval(async () => { const now = await isOpen(); if (now && !was) { console.log("UNREAL_OPENED"); process.exit(0) } was = now }, EVERY);
