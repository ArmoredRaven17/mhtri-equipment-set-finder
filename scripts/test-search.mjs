// test-search.mjs — the solver held to a brute force, then run on the real data.
//   node scripts/test-search.mjs [cases] [part: 1 or 2]
//
// PART 1  Random small tables. A brute force that shares nothing with
//   search.js lists every set of five pieces for which SOME decoration
//   placement meets the query. The solver must list exactly the same sets:
//   one too many is a wrong set, one too few is a missed set.
// PART 2  Real data. A fixed list of requests; every result is re-checked by
//   the checker, and nothing may be dropped by the guard.
import { DATA, SSEngine, SSSearch, SSGuard, makeSkills, ok, done } from "./load.mjs";

const SLOTS = SSEngine.SLOTS;
// ---- a small seeded generator -------------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, int, pick: list => list[int(0, list.length - 1)], chance: p => next() < p };
}
import { region, all, encode, withTop } from "./ranks.mjs";
// made-when strings, as build-data.mjs writes them
const MASKS = [region(1, 1), region(1, 1), region(3, 2), region(4, 0), region(7, 6), region(0, 7), region(9, 0), region(0, 8), region(0, 8),
  all(region(2, 5), region(8, 3)), region(0, 0)].map(r => encode(withTop(r)));
const TREES = [2, 3, 4, 5, 6, 7];
// Small steps (3 / 5 / 7 where the game has 10 / 15 / 20) keep the brute
// force small; the checker and the solver both read the steps from the table.
const STEPS = [-7, -5, -3, 3, 5, 7];
// X is a second generator for the "no smithy recipe" flag (u) and the query's
// uncraftable option, so the tables and queries of a seed are otherwise as before.
function makeTables(R, maxActive, X) {
  const rows = [], names = {};
  let id = 0;
  for (const t of TREES) {
    const p1 = ++id, p2 = R.chance(0.6) ? ++id : p1, p3 = R.chance(0.3) ? ++id : p2;
    const n1 = R.chance(0.7) ? ++id : 0, n2 = n1 && R.chance(0.4) ? ++id : n1, n3 = n2;
    rows.push([t, n3, n2, n1, R.chance(0.15) ? 0 : p1, p2, p3]);
  }
  for (let i = 1; i <= id; i++) names[i] = "S" + i;
  const skills = makeSkills(rows, names, STEPS, maxActive || 8);
  const armor = {};
  for (const slot of SLOTS) {
    armor[slot] = {};
    const n = R.int(2, 4);
    for (let id = 1; id <= n; id++) {
      const tal = slot === "talisman"; // a talisman: any hunter, any level, on some of tables 1-3
      const torso = slot !== "chest" && !tal && R.chance(0.15);
      const sk = [];
      if (!torso) for (const t of TREES) if (R.chance(0.4)) sk.push([t, R.pick([-3, -2, -1, 1, 1, 2, 2, 3, 4])]);
      if (tal) {
        const tw = {}; let w = 0;
        for (const t of [1, 2, 3]) if (R.chance(0.6)) { tw[t] = R.int(1, 9); w += tw[t]; }
        if (!w) { tw[1] = 1; w = 1; }
        armor[slot][id] = { n: `talisman${id}`, r: 0, c: 0, g: 0, s: R.int(0, 3), sk: sk.slice(0, 2), res: [0, 0, 0, 0, 0], d: [0, 0], a: R.pick(MASKS), tw, w };
        continue;
      }
      armor[slot][id] = {
        n: `${slot}${id}`, r: 1, c: R.pick([0, 0, 0, 1, 2]), g: R.pick([0, 0, 0, 1, 2]),
        s: torso ? 0 : R.int(0, 3), sk, res: [0, 0, 0, 0, 0], d: [R.int(1, 9), R.int(10, 40)],
        k: 0, a: R.pick(MASKS), ...(torso ? { t: 1 } : {}),
      };
    }
  }
  if (X) for (const slot of SLOTS) if (slot !== "talisman") for (const a of Object.values(armor[slot])) if (X.chance(0.35)) a.u = 1;
  // The stand-ins for "any talisman with that many slots" (talismans.js makes them for the real data).
  for (let s = 1; s <= 3; s++) {
    // Available where any talisman with that many slots is.
    const rec = { n: "Any Talisman", r: 0, c: 0, g: 0, s, sk: [], res: [0, 0, 0, 0, 0], d: [0, 0], a: "cccccccccc", tw: {}, w: 0, any: 1 };
    for (const a of Object.values(armor.talisman)) if (a.s === s) {
      for (const t of Object.keys(a.tw)) rec.tw[t] = (rec.tw[t] || 0) + a.tw[t]; rec.w += a.w;
      rec.a = Array.from(rec.a, (c, i) => (parseInt(c, 13) <= parseInt(a.a[i], 13) ? c : a.a[i])).join("");
    }
    if (rec.w) armor.talisman[900 + s] = rec;
  }
  const decos = {};
  const nd = R.int(3, 6);
  for (let i = 0; i < nd; i++) {
    const s = R.int(1, 3);
    const up = R.pick(TREES);
    const sk = [[up, R.int(1, 2) + (s - 1) * R.int(1, 2)]];
    if (R.chance(0.6)) { let down; do down = R.pick(TREES); while (down === up); sk.push([down, -R.int(1, 2)]); }
    decos[100 + i] = { n: "J" + i, s, sk, a: R.pick(MASKS) };
  }
  return { skills, armor, decos };
}
function makeQuery(R, T, X) {
  const want = [];
  const trees = TREES.slice().sort(() => R.next() - 0.5).slice(0, R.int(1, 3));
  for (const t of trees) { const ups = T.skills.active[t].filter(l => l[0] > 0); if (ups.length) want.push([t, R.pick(ups)[0]]); }
  if (!want.length) want.push([TREES[0], (T.skills.active[TREES[0]].find(l => l[0] > 0) || [STEPS[4]])[0]]);
  const q = { want, cls: R.int(1, 2), gender: R.int(1, 2), weaponSlots: R.int(0, 3), barrelSlots: 0, village: R.pick([0, 1, 3, 4, 7, 8, 9, 9]), port: R.pick([0, 1, 2, 3, 5, 6, 7, 8, 8]), table: R.pick([0, 0, 1, 2]), talismans: R.pick(["none", "none", "slots", "one", "two", "two", "user"]), mine: [],
    noNegative: R.chance(0.5), pins: {}, exclude: [], owned: null };
  if (q.cls === 2) { q.weaponSlots = R.int(0, 2); q.barrelSlots = R.int(0, 1); } // a bowgun: the stock and the barrel
  if (R.chance(0.2)) { const s = R.pick(SLOTS); q.pins[s] = Number(R.pick(Object.keys(T.armor[s]))); }
  q.mine = Object.keys(T.armor.talisman).map(Number).filter(id => !T.armor.talisman[id].any && R.chance(0.5)); // the hunter's own
  if (R.chance(0.3)) { const s = R.pick(SLOTS); q.exclude.push(`${s}-${R.pick(Object.keys(T.armor[s]))}`); }
  if (R.chance(0.3)) {
    q.owned = { armor: {}, decos: {} };
    for (const s of SLOTS) q.owned.armor[s] = Object.keys(T.armor[s]).map(Number).filter(() => R.chance(0.75));
    for (const id of Object.keys(T.decos)) q.owned.decos[id] = R.pick([0, 1, 1, 2, 3, 9]);
  }
  if (X) {
    const pick = X.pick([undefined, true, false, false, false]); // missing counts as on
    if (pick !== undefined) q.uncraftable = pick;
    // Now and then a pin on a piece with no recipe: it stays whatever the option says.
    const un = [];
    for (const s of SLOTS) if (s !== "talisman") for (const id of Object.keys(T.armor[s])) if (T.armor[s][id].u) un.push([s, Number(id)]);
    if (un.length && X.chance(0.25)) { const [s, id] = X.pick(un); q.pins[s] = id; }
  }
  return q;
}

// ---- the brute force ------------------------------------------------------
// Every way to fill one container of `cap` slots (multisets of jewels).
function fills(T, cap) {
  const ids = Object.keys(T.decos).map(Number);
  const out = [];
  (function rec(start, left, cur) {
    out.push(cur.slice());
    for (let i = start; i < ids.length; i++) if (T.decos[ids[i]].s <= left) { cur.push(ids[i]); rec(i, left - T.decos[ids[i]].s, cur); cur.pop(); }
  })(0, cap, []);
  return out;
}
// Does some placement make the set pass the checker? Tries every placement,
// container by container, keeping one placement per distinct (totals, jewels
// used) — those are all the checker reads. Each survivor is then verified as
// a real build.
function bruteOne(T, q, ids) {
  const conts = [...SLOTS.filter(s => ids[s] != null).map(s => [s, T.armor[s][ids[s]].s]), ["weapon", q.weaponSlots], ["barrel", q.barrelSlots]];
  const build = { weapon: { slots: q.weaponSlots, decos: [] }, barrel: { slots: q.barrelSlots, decos: [] }, pieces: {} };
  for (const s of SLOTS) build.pieces[s] = ids[s] != null ? { id: ids[s], decos: [] } : null;
  // What one container's fill adds, read off the checker itself (totals are
  // linear in the decorations, so each fill is totalled once, on its own).
  const base = SSEngine.compute(build, T).treePoints;
  const vecOf = tp => TREES.map(t => tp[t] || 0);
  const baseVec = vecOf(base);
  let states = new Map([["", { vec: baseVec, uses: {}, placement: [] }]]);
  for (const [name, cap] of conts) {
    const target = name === "weapon" || name === "barrel" ? build[name] : build.pieces[name];
    const options = fills(T, cap).map(f => {
      target.decos = f;
      const v = vecOf(SSEngine.compute(build, T).treePoints);
      target.decos = [];
      return { f, delta: v.map((x, i) => x - baseVec[i]) };
    });
    const next = new Map();
    for (const [, st] of states) for (const o of options) {
      const vec = st.vec.map((x, i) => x + o.delta[i]);
      const uses = Object.assign({}, st.uses);
      for (const id of o.f) uses[id] = (uses[id] || 0) + 1;
      const sig = JSON.stringify([vec, Object.keys(uses).sort().map(k => [k, uses[k]])]);
      if (!next.has(sig)) next.set(sig, { vec, uses, placement: st.placement.concat([[name, o.f]]) });
    }
    states = next;
  }
  for (const [, st] of states) {
    for (const [n, list] of st.placement) (n === "weapon" || n === "barrel" ? build[n] : build.pieces[n]).decos = list;
    if (SSEngine.verify(build, q, T).ok) return true;
  }
  return false;
}
function brute(T, q) {
  // A part with a piece to wear is never left empty; the talisman is the
  // exception: "none" is always a choice unless one is pinned.
  const opts = SLOTS.map(s => s === "talisman" ? (q.pins.talisman != null ? [q.pins.talisman] : [null, ...Object.keys(T.armor[s]).map(Number)])
    : SSSearch.candidates(T, q, s).length ? Object.keys(T.armor[s]).map(Number) : [null]);
  const found = new Set();
  (function rec(i, ids) {
    if (i === SLOTS.length) { if (bruteOne(T, q, ids)) found.add(SLOTS.map(s => ids[s]).join("/")); return; }
    for (const id of opts[i]) { ids[SLOTS[i]] = id; rec(i + 1, ids); }
  })(0, {});
  return found;
}
const keyOf = b => SLOTS.map(s => (b.pieces[s] ? b.pieces[s].id : null)).join("/");

// ---- part 0: Uncraftable armor, on one fixed table -----------------------
// Two heads alike but for the recipe; head 2 has none (u: 1).
{
  const piece = (n, sk, extra) => Object.assign({ n, r: 1, c: 0, g: 0, s: 0, sk, res: [0, 0, 0, 0, 0], d: [1, 10], k: 0, a: "0000000000" }, extra);
  const T = {
    skills: makeSkills([[2, 0, 0, 0, 1, 1, 1]], { 1: "S1" }, STEPS),
    armor: { head: { 1: piece("made", [[2, 2]]), 2: piece("given", [[2, 2]], { u: 1 }) }, chest: { 1: piece("chest", [[2, 1]]) }, arms: {}, waist: {}, legs: {}, talisman: {} },
    decos: {},
  };
  const Q = o => Object.assign({ want: [[2, 3]], cls: 1, gender: 1, weaponSlots: 0, barrelSlots: 0, village: 9, port: 8, table: 0, talismans: "none", mine: [], noNegative: false, pins: {}, exclude: [], owned: null }, o);
  const keys = q => [...SSSearch.all(T, q)].map(keyOf).sort().join(" ");
  const one = id => `${id}/1////`; // keyOf: head/chest and four empty parts
  for (const [label, q, expect] of [
    ["option missing", Q({}), one(1) + " " + one(2)],
    ["option on", Q({ uncraftable: true }), one(1) + " " + one(2)],
    ["option off", Q({ uncraftable: false }), one(1)],
    ["option off, the piece pinned", Q({ uncraftable: false, pins: { head: 2 } }), one(2)],
    ["option off, the other piece excluded", Q({ uncraftable: false, exclude: ["head-1"] }), ""],
  ]) {
    ok(keys(q) === expect, `uncraftable, ${label}: all() gave ${keys(q)}`);
    ok([...brute(T, q)].sort().join(" ") === expect, `uncraftable, ${label}: the brute force gave ${[...brute(T, q)].join(" ")}`);
    const stats = {}, shown = [];
    for (const r of SSGuard.checked(SSSearch.search(T, q, { limit: 1e9 }, stats), q, T, stats)) if (r) shown.push(...r.alts.head);
    ok(stats.dropped === 0 && shown.sort().join() === expect.split(" ").filter(Boolean).map(k => k[0]).join(), `uncraftable, ${label}: search() offered heads ${shown}`);
  }
  ok(SSSearch.candidates(T, Q({ uncraftable: false }), "head").join() === "1" && SSSearch.candidates(T, Q({}), "head").join() === "1,2", "candidates() leaves the piece out only when the option is off");
  const given = { weapon: { slots: 0, decos: [] }, barrel: { slots: 0, decos: [] }, pieces: { head: { id: 2, decos: [] }, chest: { id: 1, decos: [] }, arms: null, waist: null, legs: null, talisman: null } };
  ok(SSEngine.verify(given, Q({}), T).ok && !SSEngine.verify(given, Q({ uncraftable: false }), T).ok && SSEngine.verify(given, Q({ uncraftable: false, pins: { head: 2 } }), T).ok, "the checker: passes on, rejects off, passes pinned");
}

// ---- part 1 -----------------------------------------------------------
const ONLY = process.argv[3];
const CASES = ONLY === "2" ? 0 : Number(process.argv[2] || 400);
let nonEmpty = 0, totalSets = 0;
for (let seed = 1; seed <= CASES; seed++) {
  const R = rng(seed), X = rng(7000000 + seed);
  const T = makeTables(R, 0, X);
  const q = makeQuery(R, T, X);
  const want = brute(T, q);
  const got = new Set();
  let allOk = true;
  for (const b of SSSearch.all(T, q)) { got.add(keyOf(b)); if (!SSEngine.verify(b, q, T).ok) allOk = false; }
  const missed = [...want].filter(k => !got.has(k)), extra = [...got].filter(k => !want.has(k));
  ok(allOk, `seed ${seed}: a set from all() fails the checker`);
  if (q.uncraftable === false) for (const k of want) k.split("/").slice(0, 5).forEach((id, i) => { if (id !== "" && id !== "null") ok(!T.armor[SLOTS[i]][id].u || q.pins[SLOTS[i]] === Number(id), `seed ${seed}: the brute force kept an unpinned piece with no recipe`); });
  ok(!missed.length, `seed ${seed}: missed ${missed.length} set(s), e.g. ${missed[0]}`);
  ok(!extra.length, `seed ${seed}: ${extra.length} wrong set(s), e.g. ${extra[0]}`);
  // search(): the grouped results the app shows. Each passes the guard, and
  // together their interchangeable pieces cover every brute-force set.
  // One result per armor combination (with the first talisman group that
  // completes it), so the cover is of the armor.
  const armorOf = k => k.split("/").slice(0, 5).join("/");
  const wantArmor = new Set([...want].map(armorOf));
  const stats = {};
  const covered = new Set(), coveredArmor = new Set();
  for (const r of SSGuard.checked(SSSearch.search(T, q, { limit: 1e9, memberBudget: 1e9 }, stats), q, T, stats)) {
    if (!r) continue;
    ok(want.has(keyOf(r.build)), `seed ${seed}: search() showed a set the brute force rejects`);
    (function rec(i, cur) {
      if (i === SLOTS.length) { covered.add(cur.join("/")); coveredArmor.add(armorOf(cur.join("/"))); return; }
      for (const id of r.alts[SLOTS[i]]) rec(i + 1, cur.concat([id]));
    })(0, []);
  }
  ok(stats.dropped === 0, `seed ${seed}: the guard dropped ${stats.dropped}`);
  ok([...wantArmor].every(k => coveredArmor.has(k)), `seed ${seed}: search() results do not cover every armor combination`);
  if (!q.noNegative) ok([...covered].every(k => want.has(k)), `seed ${seed}: alternatives include a set that is not valid`);
  if (want.size) nonEmpty++;
  totalSets += want.size;
}
console.log(`part 1: ${CASES} random cases, ${nonEmpty} with at least one set, ${totalSets} sets compared`);

// ---- part 1b: the skill limit, made tight ------------------------------
// With the limit cut to 3 it binds often. A set that has the points but
// loses a wanted skill to the limit is still a result (flagged), so the
// solver must return exactly the brute force's sets here too. The solver may
// flag a set that some other placement would clear; that count is printed.
{
  let sets = 0, missed = 0, missedNeg = 0, flagged = 0, cases = Math.floor(CASES / 4);
  for (let seed = 1; seed <= cases; seed++) {
    const R = rng(100000 + seed), X = rng(7100000 + seed);
    const T = makeTables(R, 3, X);
    const q = makeQuery(R, T, X);
    const want = brute(T, q);
    const got = new Set();
    for (const b of SSSearch.all(T, q)) { got.add(keyOf(b)); const v = SSEngine.verify(b, q, T); if (v.limited.length) flagged++; ok(v.ok, `limit seed ${seed}: a set from all() fails the checker`); }
    ok([...got].every(k => want.has(k)), `limit seed ${seed}: a wrong set under the tight limit`);
    sets += want.size; { const m = [...want].filter(k => !got.has(k)).length; if (q.noNegative) missedNeg += m; else missed += m; }
    if (process.env.SS_SHOW) for (const k of want) if (!got.has(k)) {
      const ids = {}; k.split("/").forEach((v, i) => { ids[SLOTS[i]] = v === "null" || v === "" ? null : Number(v); });
      console.log("MISSED seed", seed, JSON.stringify(q), k);
      for (const s of SLOTS) if (ids[s] != null) console.log(" ", s, JSON.stringify(T.armor[s][ids[s]]));
      console.log("  decos", JSON.stringify(T.decos)); console.log("  steps", JSON.stringify(T.skills.steps));
    }
  }
  // Allowed to be missed, with negative skills hidden only: a set whose
  // negative skill is kept from activating solely by the limit being full
  // before it (see judge() in search.js).
  ok(missed === 0, `part 1b: ${missed} sets not found under the tight limit`);
  console.log(`part 1b: ${cases} cases with the limit at 3: ${sets} sets, ${missed} not found, ${missedNeg} not found with negative skills hidden (allowed), ${flagged} returned flagged`);
}

// ---- part 2 -----------------------------------------------------------
const tree = name => Number(Object.keys(DATA.skills.trees).find(t => DATA.skills.trees[t] === name));
const skill = name => {
  for (const t of Object.keys(DATA.skills.active)) for (const [pts, n] of DATA.skills.active[t]) if (n === name) return [Number(t), pts];
  throw new Error("no skill " + name);
};
const REQUESTS = [
  { names: ["Attack Up (L)"], cls: 1 },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1 },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1, table: 0 },
  { names: ["Attack Up (L)", "Sharpness +1", "HG Earplugs"], cls: 1, weaponSlots: 1, noNegative: true, table: 0 },
  { names: ["Earplugs", "Evasion +2"], cls: 2, gender: 2, weaponSlots: 2, barrelSlots: 1 },
  { names: ["Earplugs", "Evasion +2"], cls: 2, gender: 2, weaponSlots: 0, barrelSlots: 1 },
  { names: ["HG Earplugs", "Sharpness +1", "Attack Up (S)"], cls: 1, weaponSlots: 2, table: 0 },
  { names: ["Guard +2", "Attack Up (M)"], cls: 1, weaponSlots: 1, noNegative: true },
  { names: ["Attack Up (S)"], cls: 1, gender: 2 },
  { names: ["Attack Up (S)"], cls: 1, village: 0, port: 2 },
  { names: ["Attack Up (S)"], cls: 1, village: 4, port: 0 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 1, port: 0, table: 0 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 3, port: 0, table: 0 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 0, port: 4, table: 0 },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1, village: 6, port: 3, table: 0 },
  { names: ["Attack Up (L)", "Evasion +2", "Sharpness +1", "Razor Sharp", "HG Earplugs"], cls: 1, weaponSlots: 3, table: 0 },
  // Uncraftable armor off: no piece with no smithy recipe, unless pinned.
  { names: ["Attack Up (S)"], cls: 1, uncraftable: false },
  { names: ["Earplugs", "Evasion +2"], cls: 2, gender: 2, weaponSlots: 2, barrelSlots: 1, uncraftable: false },
  { names: ["Attack Up (S)"], cls: 1, uncraftable: false, pinGiven: true },
];
// A piece with no recipe to pin: the first head that has none.
const GIVEN = Number(Object.keys(DATA.armor.head).find(id => DATA.armor.head[id].u));
ok(GIVEN > 0, "a head with no smithy recipe");
for (const req of ONLY === "1" ? [] : REQUESTS) {
  let want;
  try { want = req.names.map(skill); } catch (e) { ok(false, `${e.message} (the request list uses the ladders' own names)`); continue; }
  const q = { want, cls: req.cls, gender: req.gender || 1, weaponSlots: req.weaponSlots || 0, barrelSlots: req.barrelSlots || 0, village: req.village == null ? 6 : req.village, port: req.port == null ? 6 : req.port, table: req.table || 0, talismans: req.table == null ? "none" : "two",
    noNegative: !!req.noNegative, pins: req.pinGiven ? { head: GIVEN } : {}, exclude: [], owned: null };
  if (req.uncraftable != null) q.uncraftable = req.uncraftable;
  const stats = {};
  const t0 = Date.now();
  let n = 0;
  for (const r of SSGuard.checked(SSSearch.search(DATA, q, { limit: 300 }, stats), q, DATA, stats)) {
    if (!r) continue;
    n++;
    for (const [t, thr] of want) ok(r.check.treePoints[t] >= thr, `${req.names}: a shown set is short on ${DATA.skills.trees[t]}`);
    const tp = r.build.pieces.talisman;
    if (tp) ok(q.port >= parseInt(DATA.armor.talisman[tp.id].a[q.village], 13), `${req.names}: a shown talisman is above the quest level`);
    if (q.uncraftable === false) for (const s of SLOTS) for (const id of s === "talisman" ? [] : r.alts[s]) if (id != null) ok(!DATA.armor[s][id].u || q.pins[s] === id, `${req.names}: a piece with no recipe is offered with Uncraftable armor off`);
    if (req.pinGiven) ok(r.build.pieces.head && r.build.pieces.head.id === GIVEN, `${req.names}: the pinned piece with no recipe is not worn`);
  }
  if (req.pinGiven) ok(n > 0, `${req.names}: no set with the pinned piece with no recipe`);
  ok(stats.dropped === 0, `${req.names}: the guard dropped ${stats.dropped}`);
  console.log(`  ${req.names.join(" + ")}${req.uncraftable === false ? " (no uncraftable armor" + (req.pinGiven ? ", one pinned" : "") + ")" : ""}: ${n} shown${stats.capped ? " (capped)" : ""}, ${stats.combos} combinations, ${stats.rejected} rejected, ${stats.unresolved} unresolved, ${stats.nodes} nodes, ${Date.now() - t0} ms`);
}

// Extra skills: for a request, every other tree that some set can add to the
// wanted skills must show up as an extra skill in the list.
for (const names of ONLY === "1" ? [] : [["Sharpness +1", "Earplugs", "Attack Up (S)"], ["Evasion +1", "Guard +1"]]) {
  const want = names.map(skill), wanted = new Set(want.map(w => w[0]));
  const base = { want, cls: 1, gender: 1, weaponSlots: 1, barrelSlots: 0, village: 6, port: 6, table: 0, talismans: "none", noNegative: false, pins: {}, exclude: [], owned: null };
  const got = new Set(), stats = {};
  const q = Object.assign({}, base, { extras: true });
  for (const r of SSGuard.checked(SSSearch.search(DATA, q, { limit: 300 }, stats), q, DATA, stats))
    if (r) for (const a of r.check.active) if (a.points > 0 && !wanted.has(a.tree)) got.add(a.tree);
  ok(stats.dropped === 0, `${names} with extras: the guard dropped ${stats.dropped}`);
  let can = 0;
  for (const t of Object.keys(DATA.skills.steps).map(Number)) {
    if (t === DATA.skills.TORSO || wanted.has(t)) continue;
    const k = [3, 4, 5].find(i => DATA.skills.steps[t][i]);
    if (k == null) continue;
    const q4 = Object.assign({}, base, { want: want.concat([[t, DATA.skills.STEP_AT[k]]]) });
    let found = false;
    for (const r of SSGuard.checked(SSSearch.search(DATA, q4, { limit: 300 }, {}), q4, DATA, {})) if (r && !r.limited.length) { found = true; break; }
    if (!found) continue;
    can++;
    ok(got.has(t), `${names} with extras: no set shown adds ${DATA.skills.trees[t]}, though one exists`);
  }
  console.log(`  ${names.join(" + ")} with extras: ${got.size} extra trees shown, ${can} possible`);
}
done("test-search");
