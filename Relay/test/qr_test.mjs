// Checks that the relay's QR codes decode back to the join link.
// Run from the Relay folder: node test/qr_test.mjs [optional PNG output path]
import { writeFileSync } from "node:fs";
import jsQR from "jsqr";
import { qrPixels, qrPng } from "../src/qr.js";

const links = [
  "https://partyknowledge-relay.partyknowledge-relay.workers.dev/?code=ZPQR",
  "http://127.0.0.1:8787/?code=H8ZL",
];
let ok = true;
for (const link of links) {
  const { px, size } = qrPixels(link);
  const read = jsQR(new Uint8ClampedArray(px.buffer), size, size);
  const pass = read?.data === link;
  ok &&= pass;
  console.log(pass ? "PASS" : "FAIL", size + "px", link, "->", read?.data);
}
if (process.argv[2]) {
  const png = await qrPng(links[0]);
  writeFileSync(process.argv[2], png);
  console.log("wrote", process.argv[2], png.length, "bytes");
}
process.exit(ok ? 0 : 1);
