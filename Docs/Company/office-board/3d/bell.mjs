// Waits for one press of the office button, then exits; the exit wakes the manager session.
import http from "node:http";
const PORT = 47613, PATH = "/office-check";
const s = http.createServer((q, r) => {
  const hit = q.method === "GET" && q.url === PATH;
  r.writeHead(hit ? 200 : 404, { "content-type": "text/html; charset=utf-8", connection: "close" });
  r.end(hit ? `<!DOCTYPE html><html lang="ar" dir="rtl"><title>وصلت</title><body style="font:700 32px system-ui;display:grid;place-items:center;height:90vh;background:#10202a;color:#fff"><p>وصلت لسالم. أغلق هذه الصفحة.</p>` : "", () => { if (hit) { console.log("PRESSED"); process.exit(0) } });
});
s.on("error", e => { console.error("ERROR", e.message); process.exit(1) });
s.listen(PORT, "127.0.0.1", () => console.log("waiting"));
