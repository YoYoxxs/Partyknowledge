import fs from "node:fs"; const S = decodeURI(new URL(".", import.meta.url).pathname).replace(/^\/(\w:)/, "$1"), h = fs.readFileSync(S + "human/index.html", "utf8"), cut = (a, b) => { const i = h.indexOf(a), j = h.indexOf(b, i); if (i < 0 || j < 0) throw Error("cut " + a); return h.slice(i, j) };
const R = (s, ...p) => { for (const [a, b] of p) { if (s.split(a).length !== 2) throw Error(s.split(a).length + " x " + a); s = s.replace(a, () => b) } return s };
const licence = cut("<!-- Human model", "<div id=\"stage\""), cdn = "https://cdn.jsdelivr.net/npm/three@0.147.0/";
const setup = R(cut("const V = T.Vector3", "const room = new T.Group()").replace(/let chair; $/, ""), [".05, 60)", ".1, 90)"]), tools = cut("const add = (g, m", "const HW = 3.7");
let boss = cut("{ /* الأرض والجدران */", "/* الإضاءة */"); boss = R(boss, ["const f = new T.PlaneGeometry(10, 7.4);", "const f = new T.PlaneGeometry(HW * 2, 4.4);"], ["* 6.2,", "* 6,"], ["* 4.6)", "* 3)"], ["0, 0, 1.4, [-Math.PI / 2", "0, 0, -.05, [-Math.PI / 2"], ["const x = s * 3.12;", "const x = s * (HW - .62);"], ["bx(.12, 3.4, 4), M.wood, s * (HW + .06), 1.7, BZ + 2)", "bx(.12, 3.4, 4.4), M.wood, s * (HW + .06), 1.7, BZ + 2.2)"], ["[-3.15, -.95], [2.3, -1.65]", "[-2.25, -1.8], [2.2, -1.8]"], ["s.position.set(2.85, 0, -.2)", "s.position.set(3.35, 0, -.25)"], ["g.position.set(-2.35, 0, -.55)", "g.position.set(-2.9, 0, -.45)"]);
let post = cut("/* ---------- العدسة", "let sharp = 2"); post = R(post, ["p.z > 25.", "p.z > 70."], ["const size = () =>", "const lensSize = () =>"], ["cam.position.distanceTo(wp(B.Head)), close ? 1.5 : .5", "focus && people[focus] && !zoomed() ? cam.position.distanceTo(wp(people[focus].B.Head)) : dist, close ? 1.5 : focus ? .5 : 0"]);
const pub = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : null, GLB = Object.fromEntries(["ceo", "game", "phone", "edit", "design", "art", "qa", "steam", "mark"].map(n => [n, pub ? pub[n] : n + ".glb"]));
const js = `{
const T = window.THREE, $ = i => document.getElementById(i), GLB = ${JSON.stringify(GLB)}; let R;
try { R = new T.WebGLRenderer({ antialias: false }) } catch { $("msg").textContent = "هذا الجهاز لا يدعم العرض ثلاثي الأبعاد." }
if (R) (async () => {
T.ColorManagement.legacyMode = false; R.outputEncoding = T.sRGBEncoding; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; $("stage").append(R.domElement); await document.fonts?.load("600 40px 'Readex Pro'", "مكتب").catch(() => 0);
${setup}
let room = new T.Group(); ${tools}
const BZ = -2.25, HW = 4.58, HU = 2.25;
/* ---------- مكتب المدير ---------- */
const managerRoom = () => { let chair; ceiling(HW, 3.4);
${boss} bossBoards(); return chair };
${fs.readFileSync(S + "src_rooms.js", "utf8").replace(" line; for", " for")}
${fs.readFileSync(S + "src_main.js", "utf8")}
${post}
${fs.readFileSync(S + "src_ui.js", "utf8")}
})().catch(e => { console.error(e); $("msg").textContent = "تعذّر تحميل المشهد. حدّث الصفحة." });
}`;
const MOCK = pub ? "" : "<script>" + fs.readFileSync(S + "mockdb.js", "utf8").replace("SAMPLE", () => fs.readFileSync(S + "sample.json", "utf8")) + "</script>";
const html = fs.readFileSync(S + "head.html", "utf8") + MOCK + licence + `<div id="stage" role="img" aria-label="مبنى الشركة، مشهد ثلاثي الأبعاد لتسعة مكاتب وغرفة اجتماعات"></div>
<header><div><h1 id="title">مكتب الشركة</h1><p id="live" role="status">أفتح أنوار المكتب…</p></div><div class="acts"><a id="bell" href="http://127.0.0.1:47613/office-check" target="_blank" rel="noopener">شيك الآن</a><button id="pill" hidden></button><button id="out" hidden>كل المكاتب</button></div></header><div id="msg" role="status">جاري بناء المكاتب…</div>
<div id="tags"></div><div id="hots" hidden></div>
<aside id="side" aria-labelledby="who" hidden><div class="top"><div><h2 id="who"></h2><p id="sub"></p></div><button id="near">وجهه عن قرب</button><button id="back">رجوع</button></div><div id="tabs" role="tablist" aria-label="لوحة المدير" hidden></div><div id="body" tabindex="-1"></div></aside><div id="toast" role="status"></div>
` + ["build/three.min.js", "examples/js/loaders/GLTFLoader.js", "examples/js/environments/RoomEnvironment.js", "examples/js/geometries/RoundedBoxGeometry.js", "examples/js/utils/BufferGeometryUtils.js"].map(f => `<script src="${cdn}${f}"></script>`).join("\n") + "\n<script>" + js + "</script></body></html>\n";
fs.writeFileSync(S + (pub ? "company_pub/index.html" : "company/index.html"), html); console.log(html.length);
