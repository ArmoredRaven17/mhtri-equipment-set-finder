// ranks.mjs — from which quest level can a piece of armor be made?
//
// MH Tri has two quest lists (quests.json, read from the disc):
//   Village  1-6 stars, all Low Rank                        level 1..6
//   City     1-3 stars Low Rank, 4-6 stars High Rank        level 1..6
// A piece can be made once every one of its materials can be got, and a
// material may come from either list. This module works that out from the
// ROM bundle:
//
//   quests.json     each quest's list, level, rank, map, large and small
//                   monsters, invading monsters, reward rows
//   monsters.json   carve / drop / part-break / capture lists per rank
//   gathering.json  gathering points per map, for low and high rank quests
//                   and for Moga Woods
//
// A REGION answers "is it available to a hunter at village level v and city
// level c?" for every pair. It is 10 numbers, one per village level 0..9
// (MH Tri uses 0..6): the least city level that is enough at that village
// level (0 = none needed, NEVER = not at any). Regions are joined with any()
// and all(). In the data files a region is ten base-13 digits.
//
// ASSUMPTIONS (stated in build-report.txt too):
//   - A quest gives its reward rows (main and subquests) and everything its
//     monsters and its map give at the quest's rank, from the quest's own
//     level on its own list. Its monsters are the large monsters placed in
//     it, the small monsters of its areas, and any large monster that may
//     invade it (with that monster's extra reward row).
//   - A monster's list for a rank is every carve, drop, part-break and
//     capture list the game has for it at that rank.
//   - The quest's map gives the gathering points of its rank's file set.
//   - Moga Woods gives its own gathering points from Village 1 star. Which
//     large monsters visit it at which point in the story has not been read
//     from the game, so its monsters are not counted.
//   - Arena quests are not counted (their item lists are fillers).
//   - Combinations, shops, the farm, the fishing fleet and trades have not
//     been read from the game. A material with no source found is listed in
//     the report; it adds nothing to a recipe's level by itself, but it
//     makes the piece UNCERTAIN (below).
//
// UNCERTAIN PIECES (the owner's rule, 2026-12-11: "If we are uncertain, we
// can fallback to their suffix, set them to the minimal level for each
// rank."). A piece that has a recipe and at least one material with no
// source found is uncertain. Its region is the later of the region of its
// sourced materials and a floor read from its name (suffixFloor):
//   - a name ending "+" is the High Rank version of a set: City 4 stars, at
//     any Village level (the Village has no High Rank);
//   - any other name: the least level of the lowest rank, Village 1 star or
//     City 1 star. A base name does not prove Low Rank ("Some armors are not
//     in Low Rank"), so this only keeps the piece out with no quests at all.
// A piece whose materials all have a source keeps the level worked out. A
// piece with no recipe is not uncertain (build-data.mjs). No other suffix or
// prefix is read.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const VMAX = 9, GMAX = 8, NEVER = 12;
export const VTOP = 6, GTOP = 6; // MH Tri's highest levels
// Available from village level vm (0 = never there) or city level gm (0 = never there).
export function region(vm, gm) {
  const a = new Uint8Array(VMAX + 1);
  for (let v = 0; v <= VMAX; v++) a[v] = vm && v >= vm ? 0 : gm || NEVER;
  return a;
}
export const any = (a, b) => a.map((x, i) => Math.min(x, b[i]));
export const all = (a, b) => a.map((x, i) => Math.max(x, b[i]));
export const NOWHERE = region(0, 0), ANYWHERE = new Uint8Array(VMAX + 1);
export const encode = a => Array.from(a, x => x.toString(13)).join("");
// With both tracks finished every piece is searched (the made-up tables of the tests: levels 9 and 8).
export const withTop = a => { const b = Uint8Array.from(a); b[VMAX] = Math.min(b[VMAX], GMAX); return b; };
// MH Tri: with both lists finished (6 stars and 6 stars) every piece is searched.
export const withTriTop = a => { const b = Uint8Array.from(a); for (let v = VTOP; v <= VMAX; v++) b[v] = Math.min(b[v], GTOP); return b; };
// The floor of an uncertain piece, from its name's suffix (see UNCERTAIN PIECES).
export const suffixFloor = name => (/\+$/.test(String(name).trim()) ? region(0, 4) : region(1, 1));
// A recipe's region with the floor applied: `known` of its `count` materials have a source.
export const uncertain = (count, known) => count > 0 && known < count;
export const floored = (reg, name, count, known) => (uncertain(count, known) ? all(reg, suffixFloor(name)) : reg);
// The first level a region opens at on one list alone (0 = never).
export const firstCity = a => (a[0] <= GTOP ? a[0] : 0);
export const firstVillage = a => { for (let v = 1; v <= VTOP; v++) if (a[v] === 0) return v; return 0; };

const clean = s => String(s).replace(/\s+/g, " ").trim();

export function buildRanks(dir) {
  const json = f => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const quests = json("quests.json"), monsters = json("monsters.json"), gathering = json("gathering.json");
  const notes = [];
  const src = new Map(); // item name -> region
  const add = (item, reg) => { const n = clean(item); if (n) src.set(n, src.has(n) ? any(src.get(n), reg) : reg); };

  // What a monster gives at a rank.
  const byId = new Map(monsters.map(m => [m.em_id, m]));
  const monsterItems = (id, rank) => {
    const m = byId.get(id), out = [];
    if (!m) return out;
    for (const c of m.carves || []) for (const e of c[rank] || []) out.push(e.item);
    for (const d of m.drops || []) for (const e of d[rank] || []) out.push(e.item);
    for (const p of m.part_breaks || []) for (const e of p[rank] || []) out.push(e.item);
    if (m.capture) for (const e of m.capture[rank] || []) out.push(e.item);
    return out;
  };
  // What a map's gathering points give: stage -> variant -> items.
  const gather = new Map();
  for (const s of gathering.stages) for (const v of s.variants) {
    const items = [];
    for (const group of [v.fixed_points_by_type, v.random_points_by_type]) for (const list of Object.values(group || {})) for (const e of list) items.push(e.item);
    gather.set(s.stage + "|" + v.variant, items);
  }

  let counted = 0;
  const perLevel = {};
  for (const q of quests) {
    if (q.list !== "village" && q.list !== "city") continue; // arena quests are not counted
    if (q.rank !== "low" && q.rank !== "high") { notes.push(`quest ${q.id} ${q.name}: rank ${q.rank}, not counted`); continue; }
    if (!(q.level >= 1 && q.level <= (q.list === "village" ? VTOP : GTOP))) throw new Error(`quest ${q.id}: level ${q.level}`);
    const at = q.list === "village" ? region(q.level, 0) : region(0, q.level);
    counted++;
    perLevel[q.list + " " + q.level] = (perLevel[q.list + " " + q.level] || 0) + 1;
    for (const block of Object.values(q.rewards || {})) for (const row of Object.values(block)) for (const e of row) add(e.item, at);
    const ids = new Set((q.large_monsters || []).map(m => m.monster_id));
    // A monster that may invade the quest (its chance and its day or night weight above 0) counts like the quest's own.
    const stray = q.stray_monsters;
    if (stray && stray.enabled_chance_pct > 0 && stray.appear_chance_pct > 0) for (const m of stray.monsters || []) {
      if (!((q.day && m.weight_day > 0) || (q.night && m.weight_night > 0))) continue;
      ids.add(m.monster_id);
      for (const e of m.rewards || []) add(e.item, at);
    }
    for (const set of q.small_monster_sets || []) for (const list of Object.values(set.areas || {})) for (const m of list) ids.add(m.monster_id);
    for (const id of ids) for (const item of monsterItems(id, q.rank)) add(item, at);
    const stage = q.stage_ids ? q.stage_ids.day : q.map_id;
    const items = gather.get(stage + "|" + (q.rank === "high" ? 2 : 0));
    if (items) for (const item of items) add(item, at);
    else notes.push(`quest ${q.id} ${q.name}: no gathering set for stage ${stage} at ${q.rank} rank`);
  }
  // Moga Woods: map 1's own file set (the game's mode 1).
  const moga = gather.get("1|1");
  if (!moga) throw new Error("no Moga Woods gathering set");
  for (const item of moga) add(item, region(1, 0));

  // A recipe: every material with a source must be available. `known` is
  // how many of the materials have one.
  const unknown = new Map();
  const recipeRegion = (materials, owner) => {
    let r = ANYWHERE, known = 0;
    for (const [name] of materials) {
      const s = src.get(clean(name));
      if (!s) { if (!unknown.has(clean(name))) unknown.set(clean(name), []); unknown.get(clean(name)).push(owner); continue; }
      r = all(r, s); known++;
    }
    return { region: r, known };
  };
  return { src, recipeRegion, unknown, notes, counted, perLevel };
}
