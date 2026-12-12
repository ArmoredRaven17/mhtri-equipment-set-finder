// build-data.mjs — builds docs/data/*.js for the MH Tri Equipment Set Finder.
//
//   node scripts/build-data.mjs [--out <dir>] [--rom <dir>]
//
// SOURCE
//   mh-rom-tools/out/tri   the MH Tri data bundle, read from the US game
//                          (RMHE08) by MHTri-Extract/tools/build_tri_*.py and
//                          copied here: armor.json, decorations.json,
//                          skills.json, manifest.json — the source of every
//                          piece, slot count, skill point, skill step and
//                          recipe in the app — and quests.json,
//                          monsters.json, gathering.json, from which
//                          ranks.mjs works out each piece's quest level.
//
// CHECKS (any failure stops the build, nothing is written)
//   - every tree but Torso Up has a ladder on the game's six steps, and
//     every step names a skill the bundle has;
//   - every piece and decoration names trees the bundle has;
//   - a Torso Up piece has no other skill.
// The report (docs/data/build-report.txt) lists what is assumed or unknown.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRanks, encode, withTriTop, firstVillage, firstCity, ANYWHERE, uncertain, floored } from "./ranks.mjs";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const OUT = arg("--out", join(ROOT, "docs", "data"));
const ROM = arg("--rom", "C:/Coding Repos/mh-rom-tools/out/tri");
// The charm generator's tables (templates, skill pools), read from the ROM
// for the MH Tri Charm Tables app.
const TALISMANS = arg("--talismans", "C:/Coding Repos/mhtri-charm-tables/docs/data.js");
const json = f => JSON.parse(readFileSync(join(ROM, f), "utf8"));

const romArmor = json("armor.json");
const romDecos = json("decorations.json");
const romSkills = json("skills.json");
const manifest = json("manifest.json");

const errors = [];
const report = [];
const norm = s => String(s).replace(/\s+/g, " ").trim();

// ---- skills -----------------------------------------------------------
// steps[tree] = the skill id at <=-20, <=-15, <=-10, >=10, >=15, >=20;
// active[tree] = [[points, name], ...] one entry per distinct skill, at the
// first total that gives it, highest first.
const STEP_AT = [-20, -15, -10, 10, 15, 20];
const torsoTree = romSkills.trees.find(t => t.name === "Torso Up");
if (!torsoTree || torsoTree.ladder.length || torsoTree.id !== romSkills.torso) errors.push("Torso Up: not found, or it has a ladder");
const TORSO = torsoTree ? torsoTree.id : 0;
// MAX_ACTIVE: how many skills can be active at once: 8, from the game's code
// (0x802724e8). A step with no skill takes no place.
const skills = { TORSO, MAX_ACTIVE: romSkills.maxActive, STEP_AT, trees: {}, steps: {}, names: {}, active: {}, cats: {} };
if (skills.MAX_ACTIVE !== 8) errors.push(`the skill limit is ${skills.MAX_ACTIVE}`);
for (const s of romSkills.skills) skills.names[s.id] = norm(s.name);
const treeId = new Map();
for (const t of romSkills.trees) {
  const name = norm(t.name);
  if (treeId.has(name)) errors.push(`tree name twice: ${name}`);
  if (!(t.id > 0 && t.id < 128)) errors.push(`tree id ${t.id}`);
  treeId.set(name, t.id);
  skills.trees[t.id] = name;
  if (t.id === TORSO) continue; // a flag, not a ladder
  const row = STEP_AT.map(() => 0);
  for (const l of t.ladder) {
    const k = STEP_AT.indexOf(l.points);
    if (k < 0) errors.push(`tree ${name}: a step at ${l.points}`);
    else if (!skills.names[l.skill]) errors.push(`tree ${name}: step ${l.points} names skill ${l.skill}, not in the bundle`);
    else row[k] = l.skill;
  }
  if (!row[3] && !row[4] && !row[5]) errors.push(`tree ${name}: no positive skill`);
  skills.steps[t.id] = row;
  // One entry per distinct skill, at the first total that gives it. A tree
  // whose +10 step has no skill (Handicraft) starts at +15.
  const lad = [];
  for (const k of [3, 4, 5]) if (row[k] && row[k] !== (k > 3 ? row[k - 1] : 0)) lad.push([STEP_AT[k], skills.names[row[k]]]);
  for (const k of [2, 1, 0]) if (row[k] && row[k] !== (k < 2 ? row[k + 1] : 0)) lad.push([STEP_AT[k], skills.names[row[k]]]);
  lad.sort((a, b) => b[0] - a[0]);
  skills.active[t.id] = lad;
}

// ---- armor ------------------------------------------------------------
// a: the made-when string (ranks.mjs): per village level 0..9 (MH Tri uses
// 0..6), the least city level that makes the piece available, as ten base-13
// digits. A piece with no recipe is given by the game another way and is
// searched at any level (and carries u: 1, see below).
// A piece with a recipe and a material with no source found is UNCERTAIN
// (ranks.mjs): its level is the later of the level of its sourced materials
// and a floor from its name's suffix — a name ending "+" (High Rank) City 4
// stars at any Village level, any other name Village 1 star or City 1 star.
// A piece whose materials all have a source keeps the level worked out.
// Decorations are left as they were (`suffix` false): none that has a
// material with no source found has a name ending "+".
const ranks = buildRanks(ROM);
const ANY_LEVEL = encode(ANYWHERE);
const levelRows = [];
const levelText = r => `Village ${firstVillage(r) || "-"}, City ${firstCity(r) || "-"}`;
const uncertainPieces = [], floorChanges = [], uncertainDecos = [];
const madeWhen = (materials, owner, suffix) => {
  if (!materials.length) return ANY_LEVEL;
  const { region, known } = ranks.recipeRegion(materials, owner);
  const before = withTriTop(region);
  const unsure = uncertain(materials.length, known);
  if (unsure && !suffix) uncertainDecos.push(owner);
  const r = suffix ? withTriTop(floored(region, owner, materials.length, known)) : before;
  if (unsure && suffix) {
    uncertainPieces.push(owner);
    if (encode(r) !== encode(before)) floorChanges.push({ name: owner, high: /\+$/.test(owner), old: known ? levelText(before) : "any level", now: levelText(r) });
  }
  levelRows.push(`${owner}: ${levelText(r)}${unsure ? (suffix ? (known ? " (uncertain)" : " (uncertain: no material with a known source)") : " (a material with no source found)") : ""}`);
  return encode(r);
};
const CLASS = { Both: 0, Blademaster: 1, Gunner: 2 };
const GENDER = { Both: 0, Male: 1, Female: 2 };
const armor = { head: {}, chest: {}, arms: {}, waist: {}, legs: {} };
const pieceRecipe = new Map(); // piece -> [[material, quantity], ...]
const noRecipe = [];
let nPieces = 0;
for (const e of romArmor) {
  const [slot, idStr] = e.id.split("-");
  const id = Number(idStr);
  const p = e.pieces[0];
  if (e.pieces.length !== 1 || !armor[slot]) { errors.push(`${e.id}: unexpected shape`); continue; }
  const name = norm(e.name);
  if (!name) { errors.push(`${e.id}: no name`); continue; }
  // A piece that can only be edited in is left out (as in the other finders).
  if (/dummy/i.test(name)) { report.push(`left out (DUMMY): ${e.id} ${name}`); continue; }
  const sk = [];
  let torso = false;
  for (const [tn, pts] of p.skills) {
    const t = treeId.get(norm(tn));
    if (!t) { errors.push(`${e.id} ${name}: unknown tree ${tn}`); continue; }
    if (t === TORSO) { torso = true; continue; }
    sk.push([t, pts]);
  }
  if (torso && sk.length) errors.push(`${e.id} ${name}: Torso Up piece with other skills`);
  if (torso && slot === "chest") errors.push(`${e.id} ${name}: Torso Up on a chest piece`);
  if (!(p.slots >= 0 && p.slots <= 3)) errors.push(`${e.id} ${name}: slots ${p.slots}`);
  if (CLASS[e.class] === undefined || GENDER[e.gender] === undefined) errors.push(`${e.id}: class/gender ${e.class}/${e.gender}`);
  if (e.res.length !== 5) errors.push(`${e.id} ${name}: ${e.res.length} resistances`);
  // defense: [base, top level in the game's modes 0-1, top level in mode 2];
  // the app shows base and the mode 2 top.
  const d = e.defense;
  if (d.length !== 3 || !(d[0] <= d[1] && d[1] <= d[2])) errors.push(`${e.id} ${name}: defense ${d}`);
  armor[slot][id] = {
    n: name, r: e.rarity, c: CLASS[e.class], g: GENDER[e.gender], s: p.slots,
    sk, ...(torso ? { t: 1 } : {}), res: e.res, d: [d[0], d[2]], a: madeWhen(p.create, name, true), v: 0, h: 0,
    ...(p.create.length ? {} : { u: 1 }),
  };
  // A piece with no recipe cannot be made at the smithy: the game gives it
  // to the hunter another way. It carries u: 1 ("uncraftable"); the search
  // uses it unless the query turns such pieces off (query.uncraftable ===
  // false), and the page shows its materials as N/A.
  if (!p.create.length) noRecipe.push(name);
  pieceRecipe.set(armor[slot][id], p.create);
  nPieces++;
}

// ---- decorations ------------------------------------------------------
const decos = {};
for (const d of romDecos) {
  const sk = d.skills.map(([tn, pts]) => [treeId.get(norm(tn)), pts]);
  if (sk.some(x => !x[0] || x[0] === TORSO)) errors.push(`deco ${d.name}: bad tree`);
  if (!(d.slots >= 1 && d.slots <= 3)) errors.push(`deco ${d.name}: slots ${d.slots}`);
  if (decos[d.id]) errors.push(`deco id twice: ${d.id}`);
  if (!d.create.length) errors.push(`deco ${d.name}: no recipe`);
  decos[d.id] = { n: norm(d.name), s: d.slots, sk, a: madeWhen(d.create, norm(d.name), false) };
}

// ---- materials --------------------------------------------------------
// What each piece is made from at the smithy: materials[part][id] is a flat
// list of item index, quantity, item index, quantity ...; items[] holds the
// names. The page shows it on a result; the search does not read it.
const materials = { items: [] };
{
  const idx = new Map();
  for (const slot of Object.keys(armor)) {
    materials[slot] = {};
    for (const [id, a] of Object.entries(armor[slot])) {
      const rec = pieceRecipe.get(a);
      if (!rec || !rec.length) continue;
      const flat = [];
      for (const [n, q] of rec) {
        const name = norm(n);
        if (!name || !(q > 0)) errors.push(`${a.n}: material ${n} x${q}`);
        if (!idx.has(name)) { idx.set(name, materials.items.length); materials.items.push(name); }
        flat.push(idx.get(name), q);
      }
      materials[slot][id] = flat;
    }
  }
}

// ---- report and output ------------------------------------------------
report.unshift(
  `ROM bundle made ${manifest.made}; ${manifest.game}`,
  ...Object.entries(manifest.rom).map(([f, h]) => `  ${f} ${String(h).slice(0, 16)}`),
  `armor pieces: ${nPieces} (ROM entries ${romArmor.length})`,
  `decorations: ${Object.keys(decos).length}`,
  `trees: ${Object.keys(skills.trees).length}; ladders: ${Object.keys(skills.active).length}; activated skills: ${Object.keys(skills.names).length}`,
  `the most skills active at once: ${skills.MAX_ACTIVE}`,
  "",
  "-- NOT READ FROM THE GAME --",
  "combinations, shops, the farm, the fishing fleet, trades and the Arena's coins: a material with no source found makes an armor piece uncertain (see UNCERTAIN PIECES)",
  "which large monsters visit Moga Woods at which point in the story: only its gathering points are counted, from Village 1 star",
  "what unlocks each star level, and the smithy's own conditions for listing a recipe",
  "the recipe tables' flag and group bytes (what unlocks a recipe at the smithy)",
  "the game mode that sets a piece's top upgrade level: the top defense shown is the higher of the two the game has",
  "how often a talisman is given: the app orders talismans by the number of charm rolls that give them, every charm counted alike",
  "",
  `-- pieces with no recipe (${noRecipe.length}): searched at any level unless Uncraftable armor is turned off, materials N/A --`,
  ...noRecipe,
  "",
  `-- quest levels: ${ranks.counted} village and city quests counted --`,
  ...Object.entries(ranks.perLevel).map(([k, n]) => `  ${k} star: ${n} quests`),
  ...ranks.notes,
  "",
  `-- materials with no source found (${ranks.unknown.size}): an armor piece that needs one is uncertain --`,
  ...[...ranks.unknown].map(([n, owners]) => `  ${n}: ${owners.length} recipes`),
  "",
  "-- UNCERTAIN PIECES --",
  "Rule, from the owner on 2026-12-11: \"If we are uncertain, we can fallback to their suffix, set them to the minimal level for each rank.\" and \"a lot of the time anything like Jaggi is Low Rank, Jaggi S is High rank\", but \"Some armors are not in Low Rank\". An armor piece that has a recipe and at least one material with no source found is uncertain. Its level is the later of the level of its sourced materials and a floor from its name: a name ending \"+\" (MH Tri's High Rank version of a set; there is no G Rank) opens at City 4 stars at any Village level, since the Village has no High Rank; any other name opens at Village 1 star or City 1 star, the least level of the lowest rank, which only keeps it out with no quests at all. A piece whose materials all have a source keeps the level worked out, a piece with no recipe stays at any level, and with Village 6 stars and City 6 stars every piece is searched. No other suffix or prefix is read.",
  `uncertain pieces: ${uncertainPieces.length} (${uncertainPieces.filter(n => /\+$/.test(n)).length} ending "+", ${uncertainPieces.filter(n => !/\+$/.test(n)).length} other)`,
  `pieces whose level changed because of the floor: ${floorChanges.length} (${floorChanges.filter(c => c.high).length} ending "+", ${floorChanges.filter(c => !c.high).length} other)`,
  ...floorChanges.map(c => `  ${c.name}: ${c.old} -> ${c.now}`),
  `decorations with a material with no source found: ${uncertainDecos.length} (${uncertainDecos.join(", ")}); ${uncertainDecos.filter(n => /\+$/.test(n)).length} of them end "+". The rule is not applied to decorations: they keep the level of their sourced materials`,
  "",
  "-- the first level each recipe opens at on one list alone (- = not on that list alone) --",
  ...levelRows,
  "",
  "-- the first level each charm is found at on one list alone --",
);
if (errors.length) {
  console.error(`BUILD FAILED: ${errors.length} problem(s)`);
  for (const e of errors.slice(0, 80)) console.error("  " + e);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const emit = (file, name, obj) =>
  writeFileSync(join(OUT, file), `// Generated by scripts/build-data.mjs — do not edit.\n(typeof window !== "undefined" ? window : globalThis).${name} = ${JSON.stringify(obj)};\n`);
emit("skills.js", "SS_SKILLS", skills);
emit("armor.js", "SS_ARMOR", armor);
emit("decos.js", "SS_DECOS", decos);
emit("materials.js", "SS_MATERIALS", materials);
{
  const src = readFileSync(TALISMANS, "utf8"), mark = "window.TRI_CHARM_DATA = ";
  const at = src.indexOf(mark);
  if (at < 0) { console.error("BUILD FAILED: the talisman data file has changed shape"); process.exit(1); }
  const tal = JSON.parse(src.slice(at + mark.length).trim().replace(/;$/, ""));
  for (const pool of tal.pools) for (const t of pool) if (!skills.trees[t] || t === TORSO) { console.error(`BUILD FAILED: talisman skill ${t} is not a tree`); process.exit(1); }
  for (const [id, name] of Object.entries(tal.trees)) if (skills.trees[id] !== norm(name)) { console.error(`BUILD FAILED: talisman tree ${id} is ${name}, the bundle has ${skills.trees[id]}`); process.exit(1); }
  emit("talismans.js", "TRI_CHARM_DATA", tal);
  // From which quest level each charm can be got (ranks.mjs): a talisman is
  // searched once a charm that can turn into it is available.
  const charms = { names: [], a: [] };
  for (const c of tal.charms) {
    const r = ranks.src.get(norm(c.name));
    if (!r) { console.error(`BUILD FAILED: no source found for ${c.name}`); process.exit(1); }
    const top = withTriTop(r);
    charms.names.push(norm(c.name)); charms.a.push(encode(top));
    report.push(`${norm(c.name)}: Village ${firstVillage(top) || "-"}, City ${firstCity(top) || "-"}`);
  }
  emit("charms.js", "SS_CHARMS", charms);
}
writeFileSync(join(OUT, "build-report.txt"), report.join("\n") + "\n");
console.log(report.slice(0, 9).join("\n"));
console.log(`written to ${OUT}`);
