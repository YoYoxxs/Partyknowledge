// محاكاة التصويت على الباب الرئيسي. التشغيل: node Docs/Design/door-vote-sim.mjs [عدد المباريات]
// الافتراضات والنتائج مشروحة في door-vote.md
import assert from "node:assert/strict";

const MATCHES = Number(process.argv[2] ?? 20000);
assert(Number.isInteger(MATCHES) && MATCHES >= 1000, "عدد المباريات 1000 على الأقل");
const CATEGORIES = 8; // عدد الفئات الرئيسية في DT_QuestionBank.csv
const STAGES = 3;
const BASE = { doors: 4, shared: 0.3, repeat: true }; // الأبواب والتكرار من اختبار qa-tester، وshared افتراض

const rng = seed => () => { // mulberry32: نفس البذرة تعطي نفس النتيجة
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const any = (list, r) => list[Math.floor(r() * list.length)];
const shuffle = (list, r) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

const tally = (votes, weights) => {
  const t = new Map();
  votes.forEach((v, p) => t.set(v, (t.get(v) ?? 0) + weights[p]));
  return t;
};
const leaders = t => { const m = Math.max(...t.values()); return [...t.keys()].filter(k => t.get(k) === m); };
const lastPlayers = scores => scores.flatMap((s, p) => (s === Math.min(...scores) ? [p] : []));

const DOUBLE_CHANCE = 0.1; // قرار المالك 2026-12-17
const majority = (v, s, l, r) => any(leaders(tally(v, v.map(() => 1))), r);
const luckyDouble = chance => (v, s, l, r) => {
  const tie = r(); // أول رقم للتعادل، كما في الأغلبية، فيبقى الفرق من القاعدة وحدها
  const losers = l.flatMap((x, p) => (x ? [p] : []));
  const chosen = losers.length && r() < chance ? any(losers, r) : -1;
  return any(leaders(tally(v, v.map((_, p) => (p === chosen ? 2 : 1)))), () => tie);
};

// كل قاعدة: (الأصوات، النقاط، هل خسر كل لاعب التصويت السابق، العشوائية) => الباب الفائز
const RULES = {
  "الأغلبية (الحالي)": majority,
  "قرعة موزونة": (v, s, l, r) => any(v, r), // سحب صوت عشوائي = احتمال بعدد الأصوات
  "الأخير يحسم التعادل": (v, s, l, r) => {
    const top = leaders(tally(v, v.map(() => 1)));
    const picks = lastPlayers(s).map(p => v[p]).filter(d => top.includes(d));
    return any(picks.length ? picks : top, r);
  },
  "الأخير يختار دائماً": (v, s, l, r) => v[any(lastPlayers(s), r)],
  "أغلبية + صوتان بنسبة 10% (المعتمد)": luckyDouble(DOUBLE_CHANCE),
};

function playMatch(rule, n, seed, { doors, shared, repeat }) {
  const w = rng(seed); // العالم نفسه لكل القواعد، والقرعة منفصلة
  const luck = stage => rng(Math.imul(seed * STAGES + stage, 0x9e3779b1)); // الحظ نفسه لكل القواعد في كل تصويت
  const pop = Array.from({ length: CATEGORIES }, w);
  const taste = Array.from({ length: n }, () => pop.map(x => shared * x + (1 - shared) * w()));
  const skill = Array.from({ length: n }, () => 0.3 + 0.5 * w());
  const order = Array.from({ length: STAGES }, () => shuffle(pop.keys(), w));
  const gains = Array.from({ length: STAGES }, () => skill.map(k => // 3 أسئلة ولعبة مصغرة بعد كل اختيار
    [0, 1, 2].reduce(sum => sum + (w() < k ? 100 : 0), 0) + Math.floor(w() * 4) * 50));
  const scores = Array(n).fill(0), lost = Array(n).fill(false), wins = Array(n).fill(0), used = new Set();
  let overruled = 0, changed = 0;
  for (let stage = 0; stage < STAGES; stage++) {
    const offer = order[stage].filter(c => repeat || !used.has(c)).slice(0, doors);
    const votes = taste.map(t => offer.reduce((a, b) => (t[b] > t[a] ? b : a)));
    const won = rule(votes, scores, lost, luck(stage));
    if (won !== majority(votes, scores, lost, luck(stage))) changed++;
    if (!leaders(tally(votes, votes.map(() => 1))).includes(won)) overruled++;
    used.add(won);
    votes.forEach((v, p) => { lost[p] = v !== won; if (!lost[p]) wins[p]++; });
    gains[stage].forEach((g, p) => { scores[p] += g; });
  }
  const topPlayed = taste.filter(t => used.has(t.indexOf(Math.max(...t)))).length;
  return { never: wins.filter(x => x === 0).length, wins: wins.reduce((a, b) => a + b, 0), overruled, changed, topPlayed };
}

function run(rule, n, opt) {
  const s = { never: 0, wins: 0, overruled: 0, topPlayed: 0, matches: 0, changedMatches: 0 };
  for (let m = 0; m < MATCHES; m++) {
    const x = playMatch(rule, n, m + 1, opt);
    s.never += x.never; s.wins += x.wins; s.overruled += x.overruled; s.topPlayed += x.topPlayed;
    if (x.never) s.matches++;
    if (x.changed) s.changedMatches++;
  }
  const pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
  return {
    "لم يفز ولا مرة": pct(s.never, MATCHES * n),
    "مباريات فيها محروم": pct(s.matches, MATCHES),
    "أصوات فازت": pct(s.wins, MATCHES * n * STAGES),
    "فاز باب أقل أصواتاً": pct(s.overruled, MATCHES * STAGES),
    "مباريات غيّرت فيها القاعدة باباً": pct(s.changedMatches, MATCHES),
    "فئته الأولى لم تُلعب": pct(MATCHES * n - s.topPlayed, MATCHES * n),
  };
}

// فحص ذاتي للقواعد
{
  const r = rng(1), z = [0, 0, 0, 0];
  for (const rule of Object.values(RULES)) assert.equal(rule([5, 5, 5, 5], z, z, r), 5);
  assert.equal(RULES["الأغلبية (الحالي)"]([1, 1, 1, 2], z, z, r), 1);
  assert.equal(RULES["الأخير يحسم التعادل"]([1, 1, 2, 2], [9, 9, 9, 0], z, r), 2);
  assert.equal(RULES["الأخير يحسم التعادل"]([1, 1, 1, 2], [9, 9, 9, 0], z, r), 1);
  assert.equal(RULES["الأخير يختار دائماً"]([1, 1, 1, 2], [9, 9, 9, 0], z, r), 2);
  const always = luckyDouble(1), no = [false, false, false, false];
  for (let i = 0; i < 100; i++) {
    assert.equal(always([1, 1, 1, 2], z, [false, false, false, true], r), 1); // 3 ضد 2: الأغلبية تفوز
    assert.equal(always([1, 2], z, [false, true], r), 2); // التعادل ينكسر لصالح المختار
    assert.equal(always([1, 1, 2, 3], z, no, r), 1); // لا خاسر سابق = لا مضاعفة
    assert.equal(luckyDouble(0)([1, 1, 2, 3], z, [true, true, true, true], r), 1);
  }
  let doubled = 0; // صوتان ضد صوت: الباب 2 لا يفوز إلا بمضاعفة ثم تعادل، أي 5%
  for (let i = 0; i < 100000; i++) if (luckyDouble(DOUBLE_CHANCE)([1, 1, 2], z, [false, false, true], r) === 2) doubled++;
  assert(Math.abs(doubled / 100000 - DOUBLE_CHANCE / 2) < 0.005);
  let hits = 0;
  for (let i = 0; i < 20000; i++) if (RULES["قرعة موزونة"]([1, 1, 1, 2], z, z, r) === 2) hits++;
  assert(Math.abs(hits / 20000 - 0.25) < 0.02);
}

console.log(`${MATCHES} مباراة لكل قاعدة ولكل عدد. الأساس: ${JSON.stringify(BASE)}`);
for (const n of [2, 4, 8]) {
  console.log(`\n== ${n} لاعبين ==`);
  for (const [name, rule] of Object.entries(RULES)) console.log(name, JSON.stringify(run(rule, n, BASE)));
}
console.log("\n== الحساسية: «لم يفز ولا مرة» لـ 2 / 4 / 8 لاعبين ==");
for (const change of [{ doors: 3 }, { doors: 6 }, { shared: 0 }, { shared: 0.6 }, { repeat: false }]) {
  console.log(JSON.stringify(change));
  for (const [name, rule] of Object.entries(RULES))
    console.log("  ", name, [2, 4, 8].map(n => run(rule, n, { ...BASE, ...change })["لم يفز ولا مرة"]).join(" / "));
}
