// engine.js — the checker. Totals ONE finished set from the raw tables and
// says whether it does what was asked. No DOM; loads in Node and in a worker.
//
// It shares no code with search.js on purpose: every set the search returns
// is rebuilt as a plain build and passed through verify() before it is shown,
// so a mistake in the search cannot hide here.
//
// build = {
//   weapon: { slots: 0-3, decos: [itemId...] },   a Blademaster weapon, or a bowgun's stock (0-2)
//   barrel: { slots: 0-1, decos: [itemId...] },   a bowgun's barrel (optional)
//   pieces: { head|chest|arms|waist|legs|talisman: { id, decos: [itemId...] } | null },
// }
// data = { armor: SS_ARMOR, decos: SS_DECOS, skills: SS_SKILLS }
(function (g) {
  "use strict";

  const SLOTS = ["head", "chest", "arms", "waist", "legs", "talisman"]; // the talisman: data.armor.talisman (talismans.js)

  function compute(build, data) {
    const problems = [];
    const treePoints = {};
    const add = (tree, pts, mult) => { treePoints[tree] = (treePoints[tree] || 0) + pts * mult; };
    const deco = (id, what) => {
      const d = data.decos[id];
      if (!d) problems.push(`${what}: unknown decoration ${id}.`);
      return d;
    };

    // Torso Up: the chest's points for a tree — the piece's own and its
    // decorations' alike — count 1 + (worn pieces carrying Torso Up) times
    // (the game's code at 0x80272084).
    let torsoCount = 0;
    for (const slot of SLOTS) {
      const p = build.pieces[slot];
      const a = p && data.armor[slot][p.id];
      if (a && a.t) torsoCount++;
    }
    const chestMult = 1 + torsoCount;

    const defense = [0, 0];
    const res = [0, 0, 0, 0, 0];
    const slotUse = {};
    for (const slot of SLOTS) {
      const p = build.pieces[slot];
      if (!p) continue;
      const a = data.armor[slot][p.id];
      if (!a) { problems.push(`Unknown ${slot} piece ${p.id}.`); continue; }
      const mult = slot === "chest" ? chestMult : 1;
      for (const [tree, pts] of a.sk) add(tree, pts, mult);
      let used = 0;
      for (const id of p.decos || []) {
        const d = deco(id, slot);
        if (!d) continue;
        used += d.s;
        for (const [tree, pts] of d.sk) add(tree, pts, mult);
      }
      defense[0] += a.d[0]; defense[1] += a.d[1];
      for (let i = 0; i < 5; i++) res[i] += a.res[i];
      slotUse[slot] = { used, total: a.s };
    }
    // The weapon's slots. A bowgun is three parts and two of them can have
    // slots, each on its own: the stock (build.weapon) and the barrel.
    for (const part of ["weapon", "barrel"]) {
      const w = build[part] || { slots: 0, decos: [] };
      let used = 0;
      for (const id of w.decos || []) {
        const d = deco(id, part);
        if (!d) continue;
        used += d.s;
        for (const [tree, pts] of d.sk) add(tree, pts, 1);
      }
      slotUse[part] = { used, total: w.slots || 0 };
    }
    for (const [what, u] of Object.entries(slotUse))
      if (u.used > u.total) problems.push(`${what}: ${u.used} slot(s) of decorations in ${u.total}.`);

    // Activation: a tree whose total reaches +10 or -10 gives the skill of the
    // deepest step it reaches (-20, -15, -10 / 10, 15, 20). The game walks
    // the trees in rising order and keeps the first MAX_ACTIVE (8) skills; a
    // step with no skill gives nothing and takes no place (0x8027252c).
    const active = [], lost = [];
    let entries = 0;
    const AT = data.skills.STEP_AT;
    for (const treeStr of Object.keys(data.skills.steps)) { // integer keys: rising order
      const tree = Number(treeStr);
      const pts = treePoints[tree] || 0;
      if (pts > AT[2] && pts < AT[3]) continue;
      const row = data.skills.steps[tree];
      let k = -1;
      if (pts > 0) { for (let i = 3; i < 6; i++) if (pts >= AT[i]) k = i; }
      else { for (let i = 2; i >= 0; i--) if (pts <= AT[i]) k = i; }
      let first = k; // the first total that gives this same skill
      if (pts > 0) while (first > 3 && row[first - 1] === row[k]) first--;
      else while (first < 2 && row[first + 1] === row[k]) first++;
      if (!row[k]) continue;
      const e = { tree, points: pts, threshold: AT[first], name: data.skills.names[row[k]], negative: pts < 0 };
      if (entries++ < data.skills.MAX_ACTIVE) active.push(e);
      else lost.push(e);
    }
    active.sort((a, b) => (a.negative - b.negative) || (b.points - a.points) || (b.tree - a.tree));

    let spare = 0;
    for (const u of Object.values(slotUse)) spare += Math.max(0, u.total - u.used);
    return { treePoints, active, lost, entries, torsoCount, defense, res, slots: slotUse, spare, problems };
  }

  // query = {
  //   want: [[treeId, threshold], ...], cls: 1 Blademaster | 2 Gunner,
  //   gender: 1 Male | 2 Female, weaponSlots: 0-3 (a bowgun's stock: 0-2), barrelSlots: 0-1 (a bowgun's barrel),
  //   village: 0 none | 1-6 stars, port (the city): 0 none | 1-3 Low Rank | 4-6 High Rank,
  //   uncraftable: false leaves out armor with no smithy recipe (u: 1 in the data); anything else keeps it,
  //   talismans: "none" | "slots" a stand-in for any talisman with that many slots |
  //     "one" also talismans with one skill | "two" every talisman | "user" only the hunter's own, mine: [ids],
  //   table: 0 (MH Tri has one charm table; kept for the shared shape),
  //   noNegative: bool, pins: { slot: id }, exclude: ["slot-id", ...],
  //   owned: null | { armor: { slot: [ids] }, decos: { itemId: count } },
  // }
  // Returns the list of ways the build fails the query; empty means it passes.
  function verify(build, query, data) {
    const r = compute(build, data);
    const fails = r.problems.slice();
    // A wanted skill that has its points but falls past the game's limit of
    // eight skills does not fail the set: it is listed in `limited` so the page
    // can flag it.
    const limited = [];
    for (const [tree, thr] of query.want) {
      if ((r.treePoints[tree] || 0) < thr)
        fails.push(`${data.skills.trees[tree]}: ${r.treePoints[tree] || 0} of ${thr} points.`);
      else if (!r.active.some(a => a.tree === tree)) limited.push(tree);
    }
    if (query.noNegative)
      for (const a of r.active) if (a.negative) fails.push(`Negative skill ${a.name}.`);
    if ((build.weapon ? build.weapon.slots || 0 : 0) > query.weaponSlots)
      fails.push("More weapon slots than asked.");
    if ((build.barrel ? build.barrel.slots || 0 : 0) > (query.barrelSlots || 0))
      fails.push("More barrel slots than asked.");
    const excluded = new Set(query.exclude || []);
    const unlocked = a => (query.port == null ? 8 : query.port) >= parseInt(a[query.village == null ? 9 : query.village], 13);
    const used = {};
    for (const part of ["weapon", "barrel"]) for (const id of (build[part] && build[part].decos) || []) used[id] = (used[id] || 0) + 1;
    for (const slot of SLOTS) {
      const p = build.pieces[slot];
      if (!p) continue;
      for (const id of p.decos || []) used[id] = (used[id] || 0) + 1;
      const a = data.armor[slot][p.id];
      if (!a) continue;
      const pinned = query.pins && query.pins[slot] === p.id;
      if (query.pins && query.pins[slot] != null && !pinned) fails.push(`${slot}: not the pinned piece.`);
      if (a.c && a.c !== query.cls) fails.push(`${a.n}: wrong weapon class.`);
      if (a.g && a.g !== query.gender) fails.push(`${a.n}: wrong gender.`);
      if (pinned) continue;
      if (slot === "talisman") {
        const mode = query.talismans;
        if (!mode || mode === "none") fails.push(`${a.n}: talismans were not asked for.`);
        else if (mode === "user") { if (!(query.mine || []).map(Number).includes(Number(p.id))) fails.push(`${a.n}: not one of the hunter's talismans.`); }
        else {
          if (query.table && !a.tw[query.table]) fails.push(`${a.n}: not from the chosen talisman table.`);
          if (mode === "slots" && !a.any) fails.push(`${a.n}: only slots were asked of a talisman.`);
          if (mode === "one" && a.sk.length > 1) fails.push(`${a.n}: two skills where one was asked.`);
        }
      }
      if (excluded.has(`${slot}-${p.id}`)) fails.push(`${a.n}: excluded.`);
      // The hunter's own talismans are theirs whatever the level.
      if (!(slot === "talisman" && query.talismans === "user") && !unlocked(a.a)) fails.push(`${a.n}: above the rank limit.`);
      if (a.u === 1 && query.uncraftable === false) fails.push(`${a.n}: cannot be made at the smithy.`);
      if (query.owned && !(query.owned.armor[slot] || []).includes(p.id)) fails.push(`${a.n}: not owned.`);
    }
    for (const id of Object.keys(used))
      if (data.decos[id] && !unlocked(data.decos[id].a)) fails.push(`${data.decos[id].n}: above the rank limit.`);
    if (query.owned)
      for (const [id, n] of Object.entries(used))
        if (n > (query.owned.decos[id] || 0)) fails.push(`${data.decos[id] ? data.decos[id].n : id}: ${n} used, ${query.owned.decos[id] || 0} owned.`);
    return { ok: fails.length === 0, fails, limited, result: r };
  }

  g.SSEngine = { compute, verify, SLOTS };
})(typeof window !== "undefined" ? window : globalThis);
