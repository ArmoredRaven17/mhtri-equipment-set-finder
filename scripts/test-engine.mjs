// test-engine.mjs — the checker on made-up tables and on the real data.
//   node scripts/test-engine.mjs
import { DATA, SSEngine, makeSkills, ok, done } from "./load.mjs";
// The made-up tables carry made-when levels (ranks.mjs) on a 9 / 8 scale to
// exercise that rule; MH Tri's own levels are Village 0-6 and City 0-6.

import { region, all, encode, withTop, withTriTop, suffixFloor, uncertain, floored } from "./ranks.mjs";
const A = (vm, gm) => encode(withTop(region(vm, gm))); // made from village level vm or port level gm
// ---- made-up tables: every rule in isolation --------------------------
const T = {
  // A: +1 at 10 and 15, +2 at 20; -1 at -10 and -15, -2 at -20. B: one skill each way. C: only from 15.
  skills: makeSkills([[2, 4, 3, 3, 1, 1, 2], [3, 6, 6, 6, 5, 5, 5], [4, 0, 0, 0, 0, 7, 7]],
    { 1: "A+1", 2: "A+2", 3: "A-1", 4: "A-2", 5: "B+1", 6: "B-1", 7: "C+1" }),
  armor: {
    head: { 1: { n: "H", r: 1, c: 0, g: 0, s: 1, sk: [[2, 4]], res: [1, 0, 0, 0, 0], d: [5, 9], k: 0, a: A(1, 1) },
            2: { n: "Hgun", r: 1, c: 2, g: 0, s: 0, sk: [], res: [0, 0, 0, 0, 0], d: [1, 2], k: 2, a: A(0, 8) } },
    chest: { 1: { n: "C", r: 1, c: 0, g: 0, s: 2, sk: [[2, 3], [3, -2]], res: [0, 2, 0, 0, 0], d: [6, 10], k: 0, a: A(1, 1) } },
    arms: { 1: { n: "Torso arms", r: 1, c: 0, g: 0, s: 0, sk: [], t: 1, res: [0, 0, 0, 0, 0], d: [3, 4], k: 0, a: A(1, 1) } },
    waist: { 1: { n: "Torso waist", r: 1, c: 0, g: 0, s: 0, sk: [], t: 1, res: [0, 0, 0, 0, 0], d: [3, 4], k: 1, a: A(0, 7) } },
    legs: { 1: { n: "L", r: 1, c: 1, g: 2, s: 3, sk: [[2, 1], [3, -4]], res: [0, 0, 0, 0, -1], d: [2, 8], k: 0, a: A(1, 1) } },
  },
  decos: { 10: { n: "A1", s: 1, sk: [[2, 1], [3, -1]], a: A(1, 1) }, 11: { n: "A3", s: 2, sk: [[2, 3]], a: A(1, 1) }, 12: { n: "B5", s: 3, sk: [[3, 5], [4, -1]], a: A(8, 0) } },
};
const P = (id, decos) => ({ id, decos: decos || [] });
const Q = o => Object.assign({ want: [], cls: 1, gender: 2, weaponSlots: 0, village: 9, port: 8, noNegative: false, pins: {}, exclude: [], owned: null }, o);

{ // plain sum, defence, resistances
  const r = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1), arms: null, waist: null, legs: null } }, T);
  ok(r.treePoints[2] === 7 && r.treePoints[3] === -2, "plain sum");
  ok(r.defense[0] === 11 && r.defense[1] === 19, "defence");
  ok(r.res.join() === "1,2,0,0,0", "resistances");
  ok(r.active.length === 0 && r.torsoCount === 0, "nothing active at 7");
}
{ // one Torso Up doubles the chest and its decorations; two triple them
  const one = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1, [11]), arms: P(1), waist: null, legs: null } }, T);
  ok(one.treePoints[2] === 4 + 2 * (3 + 3), "Torso Up x2 with chest decoration");
  ok(one.treePoints[3] === -4, "Torso Up doubles negatives too");
  const two = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1, [10, 10]), arms: P(1), waist: P(1), legs: null } }, T);
  ok(two.treePoints[2] === 4 + 3 * (3 + 2), "two Torso Up triple");
  ok(two.treePoints[3] === 3 * (-2 - 2), "two Torso Up triple the negatives");
  ok(two.active.some(a => a.name === "A+1") && two.active.some(a => a.name === "B-1"), "activation both ways");
}
{ // ladders: highest positive reached, deepest negative reached
  const r = SSEngine.compute({ weapon: { slots: 3, decos: [12] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: P(1), legs: P(1, [11, 10]) } }, T);
  // A: 4+1 + 3*(3+3) + 1+3+1 = 28 ; B: -1 + 3*(-2) + -4 -1 + 5 = -7
  ok(r.treePoints[2] === 28 && r.treePoints[3] === -7, "full set sum");
  ok(r.active.length === 1 && r.active[0].name === "A+2", "highest step only");
  ok(r.spare === 0 && r.problems.length === 0, "slots all used, legal");
}
{ // slot overuse and unknown ids are problems
  const r = SSEngine.compute({ weapon: { slots: 1, decos: [11] }, pieces: { head: P(1, [10, 10]), chest: P(9), arms: null, waist: null, legs: null } }, T);
  ok(r.problems.length === 3, "weapon overfull, head overfull, unknown chest");
}
{ // verify: each way a set can fail the query
  const b = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: null, legs: P(1) } };
  const v = q => SSEngine.verify(b, Q(q), T);
  ok(v({ want: [[2, 10]] }).ok, "meets A+1");
  ok(!v({ want: [[2, 20]] }).ok, "does not meet A+2");
  // B is -1 + 2*(-2) + -4 = -9: one short of B-1, so no negative skill yet.
  ok(v({ want: [[2, 10]], noNegative: true }).ok, "B at -9 is not a negative skill");
  const b10 = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: null, legs: P(1, [10]) } };
  ok(SSEngine.compute(b10, T).treePoints[3] === -10, "one more jewel puts B on -10");
  ok(!SSEngine.verify(b10, Q({ want: [[2, 10]], noNegative: true }), T).ok, "B-1 is active at -10");
  ok(!v({ want: [[2, 10]], cls: 2 }).ok, "legs are Blademaster");
  ok(!v({ want: [[2, 10]], gender: 1 }).ok, "legs are Female");
  ok(!v({ want: [[2, 10]], exclude: ["head-1"] }).ok, "excluded head");
  ok(v({ want: [[2, 10]], exclude: ["head-1"], pins: { head: 1 } }).ok, "a pin outranks an exclusion");
  ok(!v({ want: [[2, 10]], pins: { head: 2 } }).ok, "pinned head is another piece");
  ok(!v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [] }, decos: { 10: 1, 11: 1 } } }).ok, "legs not owned");
  ok(!v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [1] }, decos: { 10: 1 } } }).ok, "jewel not owned");
  ok(v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [1] }, decos: { 10: 1, 11: 1 } } }).ok, "all owned");
  const w = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: null, arms: null, waist: P(1), legs: null } };
  // The waist is made from level 7 of the second track: no first-track level unlocks it.
  ok(!SSEngine.verify(w, Q({ village: 0, port: 6 }), T).ok && SSEngine.verify(w, Q({ village: 0, port: 7 }), T).ok, "second-track level limit");
  ok(!SSEngine.verify(w, Q({ village: 9, port: 6 }), T).ok, "a first-track level does not unlock a second-track piece");
  const h = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: null, arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(h, Q({ village: 1, port: 0 }), T).ok && SSEngine.verify(h, Q({ village: 0, port: 1 }), T).ok, "a level 1 piece on either track");
  ok(!SSEngine.verify(h, Q({ village: 0, port: 0 }), T).ok, "nothing with no quest level at all");
  const j = { weapon: { slots: 3, decos: [12] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null } };
  ok(!SSEngine.verify(j, Q({ weaponSlots: 3, village: 7, port: 8 }), T).ok && SSEngine.verify(j, Q({ weaponSlots: 3, village: 8, port: 0 }), T).ok, "level limit on a decoration");
  const u = { weapon: { slots: 0, decos: [] }, pieces: { head: P(2), chest: null, arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(u, Q({ cls: 2 }), T).ok && !SSEngine.verify(u, Q({ cls: 2, port: 7 }), T).ok, "level limit on a top-level piece");
}
{ // armor with no smithy recipe (u: 1): left out when the query turns it off, a pinned piece excepted
  const TU = Object.assign({}, T, { armor: Object.assign({}, T.armor, { head: Object.assign({}, T.armor.head, { 1: Object.assign({}, T.armor.head[1], { u: 1 }) }) }) });
  const b = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1), arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(b, Q({}), TU).ok && SSEngine.verify(b, Q({ uncraftable: true }), TU).ok, "a piece with no recipe passes when the option is missing or on");
  const off = SSEngine.verify(b, Q({ uncraftable: false }), TU);
  ok(!off.ok && off.fails.length === 1 && off.fails[0] === "H: cannot be made at the smithy.", "and fails when it is off");
  ok(SSEngine.verify(b, Q({ uncraftable: false, pins: { head: 1 } }), TU).ok, "a pinned piece with no recipe passes with the option off");
  ok(!SSEngine.verify(b, Q({ uncraftable: false, pins: { chest: 1 } }), TU).ok, "a pin on another part does not excuse it");
  ok(SSEngine.verify(b, Q({ uncraftable: false }), T).ok, "pieces with a recipe are not touched by the option");
}
{ // uncertain pieces (ranks.mjs): the floor from the name's suffix
  const enc = (reg, name, count, known) => encode(withTriTop(floored(reg, name, count, known)));
  ok(uncertain(2, 1) && uncertain(1, 0) && !uncertain(2, 2) && !uncertain(0, 0), "uncertain: a recipe with a material that has no source; not a full one, not a missing one");
  ok(encode(suffixFloor("X Helm+")) === "4444444444" && encode(suffixFloor("X Helm")) === "1000000000" && encode(suffixFloor("X+ Helm")) === "1000000000" && encode(suffixFloor("X Helm S")) === "1000000000", "only a trailing + is read");
  const none = new Uint8Array(10); // no sourced material: nothing holds it back
  const open = (a, v, c) => c >= parseInt(a[v], 13);
  const plus = enc(none, "X Helm+", 1, 0), base = enc(none, "X Helm", 1, 0);
  ok(!open(plus, 6, 3) && !open(plus, 0, 3) && open(plus, 0, 4) && open(plus, 6, 4) && open(plus, 1, 4), "an uncertain + piece: City 4 stars, whatever the Village level");
  ok(!open(base, 0, 0) && open(base, 1, 0) && open(base, 0, 1), "an uncertain base piece: Village 1 star or City 1 star, not with no quests");
  ok(enc(region(0, 5), "X Helm+", 2, 1) === "5555555555" && enc(region(5, 3), "X Helm", 2, 1) === encode(withTriTop(region(5, 3))), "a later level from the sourced materials stands");
  ok(enc(region(5, 3), "X Helm+", 2, 1) === "4444444444" && enc(all(region(2, 5), region(0, 3)), "X Helm+", 3, 2) === "5544444444", "the floor and the sourced materials: the later of the two");
  ok(enc(region(1, 1), "X Helm+", 2, 2) === "1000000000" && enc(region(3, 0), "X Helm+", 1, 1) === encode(withTriTop(region(3, 0))) && enc(none, "X Helm+", 0, 0) === "0000000000", "a fully sourced piece and a piece with no recipe are left as worked out");
}

{ // the ladder's steps and the first total that gives each skill
  const one = pts => SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: { id: 1, decos: [] }, chest: null, arms: null, waist: null, legs: null } },
    Object.assign({}, T, { armor: Object.assign({}, T.armor, { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[2, pts], [4, pts]], res: [0, 0, 0, 0, 0], d: [1, 1], k: 0 } } }) })).active;
  const names = pts => one(pts).map(a => `${a.name}@${a.threshold}`).join(",");
  ok(names(9) === "" && names(-9) === "", "nothing inside -9..9");
  ok(names(10) === "A+1@10", "A+1 at 10; C has no skill at 10");
  ok(names(15) === "C+1@15,A+1@10" || names(15) === "A+1@10,C+1@15", "15: still A+1 (first given at 10), and C+1");
  ok(names(20).includes("A+2@20") && names(20).includes("C+1@15"), "20: A+2, and C+1 still first given at 15");
  ok(names(-10) === "A-1@-10" && names(-15) === "A-1@-10" && names(-20) === "A-2@-20", "negative steps");
}
{ // the eight-skill limit: rising tree order; a step with no skill takes no place
  const rows = [], names = {};
  for (let t = 2; t <= 11; t++) { rows.push([t, 0, 0, t === 3 ? 0 : 100 + t, t, t, t]); names[t] = "S" + t; names[100 + t] = "N" + t; }
  const sk = makeSkills(rows, names);
  ok(sk.MAX_ACTIVE === 8, "the limit is 8");
  const piece = () => ({ weapon: { slots: 0, decos: [] }, pieces: { head: { id: 1, decos: [] }, chest: null, arms: null, waist: null, legs: null } });
  const run = pairs => SSEngine.compute(piece(), { skills: sk, decos: {}, armor: { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: pairs, res: [0, 0, 0, 0, 0], d: [1, 1], k: 0 } }, chest: {}, arms: {}, waist: {}, legs: {} } });
  const nine = run([2, 3, 4, 5, 6, 7, 8, 9, 10].map(t => [t, 10]));
  ok(nine.active.length === 8 && !nine.active.some(a => a.tree === 10), "nine trees at 10: the ninth (highest tree id) is lost");
  ok(nine.lost.length === 1 && nine.lost[0].name === "S10" && nine.entries === 9, "the lost skill is reported");
  const neg = run([[2, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10], [10, 10], [11, 10]]);
  ok(neg.active.some(a => a.name === "N2") && neg.lost.length === 1 && neg.lost[0].name === "S11", "a negative skill takes a place too");
  const phantom = run([[3, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10], [10, 10], [11, 10]]);
  ok(phantom.active.length === 8 && phantom.lost.length === 0 && phantom.entries === 8, "a tree at -10 with no skill there takes no place");
  const data9 = { skills: sk, decos: {}, armor: { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[2, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10], [10, 10], [11, 10]], res: [0, 0, 0, 0, 0], d: [1, 1], k: 0, a: A(1, 1) } }, chest: {}, arms: {}, waist: {}, legs: {} } };
  const v = SSEngine.verify(piece(), { want: [[11, 10]], cls: 1, gender: 1, weaponSlots: 0, village: 9, port: 8, noNegative: false, pins: {}, exclude: [], owned: null }, data9);
  ok(v.ok && v.limited.length === 1 && v.limited[0] === 11, "verify passes a wanted skill past the limit and names it");
}
{ // a bowgun's two parts with slots: the stock (weapon) and the barrel, each on its own
  const gun = (w, wd, b, bd) => ({ weapon: { slots: w, decos: wd }, barrel: { slots: b, decos: bd }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null } });
  const r = SSEngine.compute(gun(2, [11], 1, [10]), T);
  ok(r.treePoints[2] === 4 && r.treePoints[3] === -1 && r.problems.length === 0 && r.spare === 0, "decorations in the stock and the barrel both count");
  ok(SSEngine.compute(gun(2, [12], 1, []), T).problems.length === 1, "a 3-slot jewel does not fit a 2-slot stock, whatever the barrel has");
  ok(SSEngine.compute(gun(2, [], 1, [11]), T).problems.length === 1, "a 2-slot jewel does not fit the barrel");
  ok(SSEngine.verify(gun(2, [11], 1, [10]), Q({ cls: 2, weaponSlots: 2, barrelSlots: 1 }), T).ok, "a bowgun build passes with its slots asked for");
  ok(!SSEngine.verify(gun(2, [11], 1, [10]), Q({ cls: 2, weaponSlots: 2 }), T).ok, "and fails when no barrel slot was asked for");
  ok(!SSEngine.verify(gun(2, [11], 1, [10]), Q({ cls: 2, weaponSlots: 2, barrelSlots: 1, owned: { armor: {}, decos: { 11: 1 } } }), T).ok, "a jewel in the barrel counts against what is owned");
}

// ---- real data: shape and a set totalled by hand ------------------------
{
  let n = 0;
  for (const s of SSEngine.SLOTS) if (s !== "talisman") n += Object.keys(DATA.armor[s]).length;
  ok(n === 643, `643 armor pieces (${n})`);
  ok(Object.keys(DATA.decos).length === 131, "131 decorations");
  ok(Object.keys(DATA.skills.steps).length === 83 && Object.keys(DATA.skills.names).length === 197, "83 ladder rows, 197 activated skills");
  ok(DATA.skills.STEP_AT.join() === "-20,-15,-10,10,15,20" && DATA.skills.MAX_ACTIVE === 8 && DATA.skills.TORSO === 1, "the game's steps, its limit of 8 skills, Torso Up is tree 1");
  const byName = (slot, name, cls) => Number(Object.keys(DATA.armor[slot]).find(id => DATA.armor[slot][id].n === name && (cls == null || DATA.armor[slot][id].c === cls)));
  const tree = name => Number(Object.keys(DATA.skills.trees).find(t => DATA.skills.trees[t] === name));
  const lad = name => DATA.skills.active[tree(name)].map(l => `${l[0]} ${l[1]}`).join("; ");
  ok(lad("Fire Res") === "20 Fire Res +20; 15 Fire Res +15; 10 Fire Res +10; -10 Fire Res -10; -15 Fire Res -15", "Fire Res ladder: " + lad("Fire Res"));
  ok(lad("Guard") === "15 Guard +2; 10 Guard +1; -10 Guard -1", "Guard ladder: " + lad("Guard"));
  ok(lad("Handicraft") === "15 Sharpness +1", "Handicraft ladder: nothing at 10");
  ok(lad("Attack") === "20 Attack Up (L); 15 Attack Up (M); 10 Attack Up (S); -10 Attack Down (S); -15 Attack Down (M); -20 Attack Down (L)", "Attack ladder");
  // Rathalos Mail (Blademaster): Attack 2, Expert 1, Heat Res 2, Defense -2, one slot.
  const mail = DATA.armor.chest[byName("chest", "Rathalos Mail", 1)];
  ok(mail && mail.s === 1 && JSON.stringify(mail.sk) === JSON.stringify([[tree("Attack"), 2], [tree("Expert"), 1], [tree("Heat Res"), 2], [tree("Defense"), -2]]), "Rathalos Mail record");
  ok(mail.res.join() === "3,0,-2,0,-4" && mail.d.join() === "20,78", "Rathalos Mail resistances (Fire, Water, Thunder, Ice, Dragon) and defense");
  // Guild Bard Boots carry Torso Up and nothing else (a male Blademaster piece).
  const boots = DATA.armor.legs[byName("legs", "Guild Bard Boots")];
  ok(boots && boots.t === 1 && boots.sk.length === 0 && boots.s === 0 && boots.g === 1 && boots.c === 1, "Guild Bard Boots are a Torso Up piece");
  const r = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: P(byName("chest", "Rathalos Mail", 1)), arms: null, waist: null, legs: P(byName("legs", "Guild Bard Boots")) } }, DATA);
  ok(r.treePoints[tree("Attack")] === 4 && r.treePoints[tree("Defense")] === -4, "Torso Up doubles Rathalos Mail");
  // Handicraft at 10 has no skill and takes no place.
  const hc = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: null, arms: null, waist: null, legs: null } },
    Object.assign({}, DATA, { armor: Object.assign({}, DATA.armor, { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[tree("Handicraft"), 10]], res: [0, 0, 0, 0, 0], d: [1, 1] } } }) }));
  ok(hc.active.length === 0 && hc.entries === 0, "Handicraft 10 gives nothing");
  // Pieces with no recipe have no materials; the others do.
  const M = globalThis.SS_MATERIALS;
  let none = 0;
  for (const s of ["head", "chest", "arms", "waist", "legs"]) for (const id of Object.keys(DATA.armor[s])) if (!M[s][id]) none++;
  ok(none === 15 && !M.head[byName("head", "Earring of Fate")], "15 pieces with no recipe (" + none + ")");
  ok(JSON.stringify(M.chest[byName("chest", "Leather Vest")].map((x, i) => (i % 2 ? x : M.items[x]))) === JSON.stringify(["Warm Pelt", 1]), "Leather Vest is made from Warm Pelt x1");
  // Quest levels: Village 0-6 stars, City 0-6 stars.
  {
    const QL = (v, c) => ({ want: [], cls: 1, gender: 1, weaponSlots: 0, village: v, port: c, talismans: "none", noNegative: false, pins: {}, exclude: [], owned: null });
    const wear = (slot, name) => ({ weapon: { slots: 0, decos: [] }, pieces: Object.assign({ head: null, chest: null, arms: null, waist: null, legs: null }, { [slot]: P(byName(slot, name, DATA.armor[slot][byName(slot, name, 1)] ? 1 : undefined)) }) });
    const at = (slot, name, v, c) => SSEngine.verify(wear(slot, name), QL(v, c), DATA).ok;
    ok(at("chest", "Leather Vest", 1, 0) && at("chest", "Leather Vest", 0, 1) && !at("chest", "Leather Vest", 0, 0), "Leather Vest: from 1 star on either list, not with no quests at all");
    ok(!at("chest", "Rathalos Mail", 4, 2) && at("chest", "Rathalos Mail", 5, 0) && at("chest", "Rathalos Mail", 0, 3), "Rathalos Mail: Village 5 stars or City 3 stars");
    ok(!at("chest", "Rathalos Mail+", 6, 4) && at("chest", "Rathalos Mail+", 0, 5), "Rathalos Mail+: High Rank, City 5 stars");
    ok(at("head", "Earring of Fate", 0, 0), "a piece with no recipe is searched at any level");
    // An uncertain piece (made from Arena coins alone): its name's suffix gives the floor.
    ok(!at("head", "Guild Bard Lobos+", 6, 3) && at("head", "Guild Bard Lobos+", 0, 4) && at("head", "Guild Bard Lobos+", 1, 4), "Guild Bard Lobos+: City 4 stars, not Village 6 stars with City 3");
    ok(!at("head", "Guild Bard Lobos", 0, 0) && at("head", "Guild Bard Lobos", 1, 0) && at("head", "Guild Bard Lobos", 0, 1), "Guild Bard Lobos: Village 1 star or City 1 star");
    // Uncraftable armor: the flag is on exactly the pieces with no recipe.
    let flagged = 0, wrong = 0;
    for (const s of ["head", "chest", "arms", "waist", "legs"]) for (const [id, a] of Object.entries(DATA.armor[s])) { if (a.u) flagged++; if (!!a.u !== !M[s][id]) wrong++; }
    ok(flagged === 15 && wrong === 0, `u marks the 15 pieces with no recipe (${flagged}, ${wrong} wrong)`);
    const fate = wear("head", "Earring of Fate");
    ok(!SSEngine.verify(fate, Object.assign(QL(6, 6), { uncraftable: false }), DATA).ok && SSEngine.verify(fate, Object.assign(QL(6, 6), { uncraftable: true }), DATA).ok, "Earring of Fate: out with Uncraftable armor off");
    ok(SSEngine.verify(fate, Object.assign(QL(6, 6), { uncraftable: false, pins: { head: fate.pieces.head.id } }), DATA).ok, "and in again when pinned");
    let top = 0, total = 0;
    for (const s of ["head", "chest", "arms", "waist", "legs"]) for (const a of Object.values(DATA.armor[s])) { total++; if (parseInt(a.a[6], 13) <= 6) top++; }
    ok(top === total, "every piece is searched at Village 6 stars and City 6 stars");
    ok(Object.values(DATA.decos).every(d => /^[0-9a-c]{10}$/.test(d.a) && parseInt(d.a[6], 13) <= 6), "every decoration too");
  }
  // Talismans: one table; one talisman totalled with armor.
  const stand = Object.keys(DATA.armor.talisman).map(Number).filter(id => DATA.armor.talisman[id].any);
  ok(stand.length === 3 && stand.every(id => { const a = DATA.armor.talisman[id]; return a.n === "Any Talisman" && !a.sk.length && a.s > 0 && Object.keys(a.tw).join() === "1"; }), "three stand-ins for any talisman with 1, 2, 3 slots");
  const tal = Object.keys(DATA.armor.talisman).map(Number).filter(id => !DATA.armor.talisman[id].any);
  ok(globalThis.SS_TABLES.join() === "1", "one charm table");
  ok(tal.every(id => { const a = DATA.armor.talisman[id]; return a.s <= 3 && a.sk.length <= 2 && a.s + a.sk.length <= 3 && a.w === a.tw[1] && a.sk.every(x => DATA.skills.steps[x[0]]); }), "every talisman: up to 2 trees with ladders, slots and skills 3 at most together");
  const rolls = globalThis.TRI_CHARM.STATES.length * 3;
  ok(rolls === 16200 && Object.values(DATA.armor.talisman).filter(a => !a.any || a.sk.length).reduce((x, a) => x + a.w, 0) <= rolls, "5,400 RNG values x 3 charms");
  const one = tal.find(id => { const a = DATA.armor.talisman[id]; return a.sk.length === 1 && a.sk[0][0] === tree("Attack") && a.sk[0][1] > 0; });
  ok(one != null, "an Attack talisman");
  const b = { weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: P(byName("chest", "Rathalos Mail", 1)), arms: null, waist: null, legs: P(byName("legs", "Guild Bard Boots")), talisman: P(one) } };
  ok(SSEngine.compute(b, DATA).treePoints[tree("Attack")] === 4 + DATA.armor.talisman[one].sk[0][1], "the talisman's points are not doubled by Torso Up");
  const Q3 = o => Object.assign({ want: [], cls: 1, gender: 1, weaponSlots: 0, village: 6, port: 6, talismans: "two", table: 0, noNegative: false, pins: {}, exclude: [], owned: null }, o);
  ok(SSEngine.verify(b, Q3({}), DATA).ok && !SSEngine.verify(b, Q3({ talismans: "none" }), DATA).ok, "a talisman passes when asked for, and fails with no talisman asked");
  ok(!SSEngine.verify(b, Q3({ gender: 2 }), DATA).ok, "Guild Bard Boots are not for a female hunter");
  // The five choices: none, slots only, one skill, two skills, the hunter's own.
  const two = tal.find(id => DATA.armor.talisman[id].sk.length === 2);
  const withTal = id => ({ weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null, talisman: P(id) } });
  const passes = (id, o) => SSEngine.verify(withTal(id), Q3(o), DATA).ok;
  ok(passes(stand[0], { talismans: "slots" }) && passes(stand[0], { talismans: "one" }) && passes(stand[0], { talismans: "two" }) && !passes(stand[0], { talismans: "none" }), "the stand-in passes wherever talismans are asked for");
  ok(!passes(one, { talismans: "slots" }) && passes(one, { talismans: "one" }) && passes(one, { talismans: "two" }), "a one-skill talisman: not with slots only");
  ok(!passes(two, { talismans: "slots" }) && !passes(two, { talismans: "one" }) && passes(two, { talismans: "two" }), "a two-skill talisman: only with two skills");
  ok(passes(one, { talismans: "user", mine: [one] }) && !passes(two, { talismans: "user", mine: [one] }) && !passes(stand[0], { talismans: "user", mine: [one] }), "the hunter's own: those and no other");
  ok(SSEngine.verify(b, Q3({ talismans: "none", pins: { talisman: one } }), DATA).ok, "a pinned talisman is the hunter's own");
  // Talisman levels: a talisman is searched once a charm that can turn into it can be got.
  const CH = globalThis.SS_CHARMS;
  ok(CH.names.join() === "Mystery Charm,Shining Charm,Timeworn Charm" && CH.a.join() === "1100000000,2222000000,4444444444", "charm levels: Mystery Village 2 / City 1, Shining Village 4 / City 2, Timeworn City 4");
  ok(tal.concat(stand).every(id => { const a = DATA.armor.talisman[id]; return a.cw.length === 3 && a.cw.reduce((x, y) => x + y, 0) === a.w && a.ca === CH.a; }), "every talisman: its ways per charm add up");
  const onlyFrom = i => tal.find(id => { const a = DATA.armor.talisman[id]; return a.cw.every((w, k) => (k === i) === (w > 0)); });
  const myst = onlyFrom(0), time = onlyFrom(2);
  ok(myst != null && time != null, "a talisman only a Mystery Charm gives, and one only a Timeworn Charm gives");
  ok(DATA.armor.talisman[myst].a === CH.a[0] && DATA.armor.talisman[time].a === CH.a[2], "their levels are their charm's");
  ok(passes(myst, { village: 2, port: 0 }) && passes(myst, { village: 0, port: 1 }) && !passes(myst, { village: 1, port: 0 }), "a Mystery Charm talisman: Village 2 stars or City 1 star");
  ok(!passes(time, { village: 6, port: 3 }) && passes(time, { village: 0, port: 4 }), "a Timeworn Charm talisman: City 4 stars");
  ok(passes(time, { village: 1, port: 0, talismans: "user", mine: [time] }) && SSEngine.verify(withTal(time), Q3({ village: 1, port: 0, talismans: "none", pins: { talisman: time } }), DATA).ok, "the hunter's own talisman, entered or pinned, is theirs at any level");
  ok(!passes(stand[0], { village: 1, port: 0 }) && passes(stand[0], { village: 2, port: 0 }), "the stand-in follows the first charm that gives such a talisman");
}
done("test-engine");
