// PartyKnowledge phone relay.
//
// The game opens a room:   wss://<host>/host           -> {"op":"room","code":"KQ7M"}
// A phone joins a room:     wss://<host>/join?code=KQ7M then sends {"op":"hello","name","color","token"}
//
// Phone -> game:  phone sends {"op":"msg","t","v","s"}  game gets {"op":"msg","id","t","v","s"}
// Game -> phone:  game sends  {"op":"send","id","t","v","s"} (id 0 = every phone)  phone gets {"op":"msg","t","v","s"}
// Joins/leaves:   game gets {"op":"join","id","name","color","rejoin"} and {"op":"leave","id"}
//
// A game that can come back after losing its internet opens the room with /host?resume=1 and also gets a secret "key".
// If its connection is cut, the room waits 60 seconds for:  wss://<host>/host?code=KQ7M  with header X-Room-Key: <key>
// It then gets {"op":"room",...,"resumed":true} and one join or leave per seat. Messages sent while it was away are lost.
// Closing the socket normally (code 1000) still closes the room at once. Without resume=1 any disconnect does.
//
// The relay stores nothing beyond the current room (seats, selfies, key), and forgets it all when the room closes.

import { DurableObject } from "cloudflare:workers";
import { qrPng } from "./qr.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1
const MAX_PHONES = 8;
const MAX_PHOTO_MSG = 400000; // a 320x320 JPEG selfie as base64 is ~30 KB
const GRACE_MS = 60 * 1000; // how long a room waits for a game that lost its connection
const FORGET_MS = 12 * 60 * 60 * 1000; // safety net: forget everything if the game never closes the room properly

function randomHex(length) {
  return [...crypto.getRandomValues(new Uint8Array(length))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function makeCode() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const b of bytes) code += CODE_CHARS[b % CODE_CHARS.length];
  return code;
}

function isWebSocket(req) {
  return (req.headers.get("Upgrade") || "").toLowerCase() === "websocket";
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (url.pathname === "/host") {
      if (!isWebSocket(req)) return new Response("Expected a WebSocket", { status: 426 });
      // The key travels in a header because addresses end up in logs.
      if (req.headers.has("X-Room-Key")) {
        const code = (url.searchParams.get("code") || "").toUpperCase().trim();
        if (!/^[A-Z2-9]{4}$/.test(code)) return new Response("Bad room code", { status: 400 });
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        return stub.fetch(new Request(`https://room/resume?code=${code}`, req));
      }
      const resume = url.searchParams.get("resume") === "1" ? "&resume=1" : "";
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = makeCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch(new Request(`https://room/host?code=${code}${resume}`, req));
        if (res.status !== 409) return res;
      }
      return new Response("No free room code, try again", { status: 503 });
    }

    if (url.pathname === "/join") {
      if (!isWebSocket(req)) return new Response("Expected a WebSocket", { status: 426 });
      const code = (url.searchParams.get("code") || "").toUpperCase().trim();
      if (!/^[A-Z2-9]{4}$/.test(code)) return new Response("Bad room code", { status: 400 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(new Request(`https://room/join?code=${code}`, req));
    }

    // QR image of this relay's join link for a room: /qr?code=KQ7M
    if (url.pathname === "/qr") {
      const code = (url.searchParams.get("code") || "").toUpperCase().trim();
      if (!/^[A-Z2-9]{4}$/.test(code)) return new Response("Bad room code", { status: 400 });
      const png = await qrPng(`${url.origin}/?code=${code}`);
      return new Response(png, {
        headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
      });
    }

    // A player's selfie, only while their room is open: /photo?code=KQ7M&id=2&k=<key>
    if (url.pathname === "/photo") {
      const code = (url.searchParams.get("code") || "").toUpperCase().trim();
      const id = Number(url.searchParams.get("id")) || 0;
      const key = (url.searchParams.get("k") || "").replace(/[^a-f0-9]/g, "");
      if (!/^[A-Z2-9]{4}$/.test(code) || id < 1 || !key) return new Response("Bad request", { status: 400 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(new Request(`https://room/photo?id=${id}&k=${key}`));
    }

    if (url.pathname === "/health") return new Response("ok");

    return env.ASSETS.fetch(req);
  },
};

function cleanName(v) {
  const s = String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);
  return s || "Player";
}

function cleanColor(v) {
  const s = String(v ?? "");
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : "#ffcc00";
}

function cleanToken(v) {
  const s = String(v ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 64);
  return s || crypto.randomUUID();
}

export class Room extends DurableObject {
  host() {
    return this.ctx.getWebSockets("host").find((ws) => !(ws.deserializeAttachment() || {}).gone);
  }

  // The game lost its connection and still has time to come back.
  async waiting() {
    return (await this.ctx.storage.get("graceUntil")) > Date.now();
  }

  phones() {
    return this.ctx.getWebSockets("phone");
  }

  sendTo(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      // socket already closed
    }
  }

  // Phones that opened the join page but have not pressed Join yet.
  // Every joined phone hears the count, so the START button can warn before leaving someone out.
  tellJoining(leaving) {
    const phones = this.phones().filter((p) => p !== leaving);
    const attach = phones.map((p) => p.deserializeAttachment() || {});
    const n = attach.filter((a) => !a.id && !a.gone).length;
    const out = { op: "msg", t: "joining", v: n, s: "" };
    phones.forEach((p, i) => {
      if (attach[i].id > 0) this.sendTo(p, out);
    });
  }

  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/photo") {
      const id = Number(url.searchParams.get("id")) || 0;
      const photo = await this.ctx.storage.get("photo:" + id);
      if (!photo || photo.key !== url.searchParams.get("k")) return new Response("Not found", { status: 404 });
      const parts = [];
      for (let i = 0; i < photo.parts; i++) parts.push(await this.ctx.storage.get(`photo:${id}:${i}`));
      return new Response(new Blob(parts), { headers: { "Content-Type": photo.type, "Cache-Control": "no-store" } });
    }

    const code = url.searchParams.get("code") || "";
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    if (url.pathname === "/host") {
      // graceUntil stays until the alarm has put the old phones out, so they never land in a new game's room.
      if (this.host() || (await this.ctx.storage.get("graceUntil"))) return new Response("Room code in use", { status: 409 });
      await this.ctx.storage.deleteAll(); // a fresh room
      await this.ctx.storage.put("code", code);
      // A room has one alarm: this one, until a lost connection swaps in the 60-second one (and coming back restores it).
      await this.ctx.storage.setAlarm(Date.now() + FORGET_MS);
      const key = url.searchParams.get("resume") === "1" ? randomHex(16) : undefined;
      if (key) await this.ctx.storage.put("hostKey", key);
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ role: "host" });
      this.sendTo(server, { op: "room", code, key });
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/resume") {
      const key = await this.ctx.storage.get("hostKey");
      if (!key || req.headers.get("X-Room-Key") !== key) return new Response("Cannot rejoin this room", { status: 403 });
      const seats = (await this.ctx.storage.get("seats")) || {};
      await this.ctx.storage.delete("graceUntil");
      await this.ctx.storage.setAlarm(Date.now() + FORGET_MS);
      // The relay may not have noticed yet that the old connection is dead.
      const old = this.host();
      if (old) {
        old.serializeAttachment({ role: "host", gone: true });
        old.close(4000, "replaced");
      }
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ role: "host" });
      this.sendTo(server, { op: "room", code, key, resumed: true });
      // Phones may have come and gone meanwhile.
      const here = new Set(this.phones().filter((p) => p.readyState === WebSocket.OPEN).map((p) => (p.deserializeAttachment() || {}).id));
      for (const { id, name, color } of Object.values(seats)) {
        this.sendTo(server, here.has(id) ? { op: "join", id, name, color, rejoin: true } : { op: "leave", id });
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    // phone
    const open = this.host() || (await this.waiting());
    this.ctx.acceptWebSocket(server, ["phone"]);
    server.serializeAttachment({ role: "phone", id: 0 });
    if (!open) {
      server.serializeAttachment({ role: "phone", id: 0, gone: true });
      this.sendTo(server, { op: "error", msg: "Room not found. Check the code on the TV." });
      server.close(4004, "no room");
    } else {
      this.tellJoining();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > MAX_PHOTO_MSG) return;
    const a = ws.deserializeAttachment() || {};
    // Only a phone's selfie may be big; game messages stay small.
    if (data.length > (a.role === "host" ? 16000 : 2000) && !data.startsWith('{"op":"photo"')) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    // Every field of a real message is plain text or a number; anything nested is junk.
    if (!m || typeof m !== "object" || Object.values(m).some((f) => f && typeof f === "object")) return;

    if (a.role === "host") {
      if (a.gone || m.op !== "send") return;
      const target = Number(m.id) || 0;
      const out = { op: "msg", t: String(m.t ?? ""), v: Number(m.v) || 0, s: String(m.s ?? "") };
      for (const p of this.phones()) {
        const pa = p.deserializeAttachment() || {};
        if (pa.id > 0 && (target === 0 || pa.id === target)) this.sendTo(p, out);
      }
      return;
    }

    const host = this.host();
    if (!host && !(await this.waiting())) {
      this.sendTo(ws, { op: "closed" });
      ws.close(4004, "no room");
      return;
    }

    // First message from a phone: take a seat (or get the old one back).
    if (!a.id) {
      if (m.op !== "hello") return;
      const name = cleanName(m.name);
      const color = cleanColor(m.color);
      const token = cleanToken(m.token);
      const seats = (await this.ctx.storage.get("seats")) || {};
      let seat = seats[token];
      const rejoin = !!seat;
      if (!seat) {
        const used = new Set(Object.values(seats).map((s) => s.id));
        if (used.size >= MAX_PHONES) {
          ws.serializeAttachment({ role: "phone", id: 0, gone: true });
          this.tellJoining();
          this.sendTo(ws, { op: "error", msg: "This room is full (8 players)." });
          ws.close(4009, "full");
          return;
        }
        let id = 1;
        while (used.has(id)) id++;
        seat = { id };
      }
      seat.name = name;
      seat.color = color;
      seats[token] = seat;
      await this.ctx.storage.put("seats", seats);

      // If the same seat is open on an older tab, close that one.
      for (const other of this.phones()) {
        if (other !== ws && (other.deserializeAttachment() || {}).id === seat.id) {
          other.serializeAttachment({ role: "phone", id: 0, gone: true });
          this.sendTo(other, { op: "error", msg: "You joined from another tab." });
          other.close(4000, "replaced");
        }
      }

      ws.serializeAttachment({ role: "phone", id: seat.id });
      this.sendTo(ws, { op: "welcome", id: seat.id, name, color, token });
      if (host) this.sendTo(host, { op: "join", id: seat.id, name, color, rejoin });
      this.tellJoining();
      return;
    }

    if (!host && m.op !== "ping") return; // nobody to tell while the game is away

    if (m.op === "msg") {
      this.sendTo(host, {
        op: "msg",
        id: a.id,
        t: String(m.t ?? "").slice(0, 32),
        v: Number.isFinite(m.v) ? Math.trunc(m.v) : 0,
        s: String(m.s ?? "").slice(0, 200),
      });
    } else if (m.op === "photo") {
      // Selfie: kept only while this room is open, then deleted with everything else.
      const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(m.data ?? ""));
      if (!match) return;
      let raw;
      try {
        raw = atob(match[2]);
      } catch {
        return; // broken base64
      }
      const key = randomHex(8);
      // Stored as raw bytes in 100 KB pieces (one stored value may be at most 128 KB).
      const bin = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const PART = 100 * 1024;
      const parts = Math.ceil(bin.length / PART);
      for (let i = 0; i < parts; i++) await this.ctx.storage.put(`photo:${a.id}:${i}`, bin.slice(i * PART, (i + 1) * PART));
      await this.ctx.storage.put("photo:" + a.id, { key, type: "image/" + match[1], parts });
      this.sendTo(host, { op: "msg", id: a.id, t: "photo", v: 0, s: key });
      this.sendTo(ws, { op: "msg", t: "photo_ok", v: 0, s: "" });
    } else if (m.op === "ping") {
      this.sendTo(ws, { op: "pong" });
    }
  }

  async alarm() {
    if (this.host()) await this.ctx.storage.setAlarm(Date.now() + FORGET_MS);
    else if (await this.waiting()) await this.ctx.storage.setAlarm(await this.ctx.storage.get("graceUntil"));
    else await this.closeRoom();
  }

  async closeRoom() {
    for (const p of this.phones()) {
      this.sendTo(p, { op: "closed" });
      try {
        p.close(4001, "game closed");
      } catch {
        // already closed
      }
    }
    await this.ctx.storage.deleteAll();
  }

  async webSocketClose(ws, code) {
    await this.dropSocket(ws, code);
  }

  async webSocketError(ws) {
    await this.dropSocket(ws);
  }

  async dropSocket(ws, code) {
    const a = ws.deserializeAttachment() || {};
    if (a.role === "host") {
      if (!a.gone) {
        ws.serializeAttachment({ role: "host", gone: true });
        if (code !== 1000 && (await this.ctx.storage.get("hostKey"))) {
          const until = Date.now() + GRACE_MS;
          await this.ctx.storage.put("graceUntil", until);
          await this.ctx.storage.setAlarm(until);
        } else {
          await this.closeRoom();
        }
      }
    } else if (a.id > 0) {
      const stillHere = this.phones().some(
        (p) => p !== ws && (p.deserializeAttachment() || {}).id === a.id
      );
      const host = this.host();
      if (!stillHere && host) this.sendTo(host, { op: "leave", id: a.id });
    } else if (a.role === "phone" && !a.gone && this.host()) {
      // Someone closed the join page without joining.
      ws.serializeAttachment({ role: "phone", id: 0, gone: true });
      this.tellJoining(ws);
    }
    try {
      ws.close(1000, "bye");
    } catch {
      // already closed
    }
  }
}
