// ranks.mjs — the made-when encoding, kept in the shape of the MH3U finder's.
//
// A REGION answers "is it available at level v on one quest track and level
// p on the other?" for every pair: 10 numbers, one per first-track level
// 0..9, each the least second-track level that is enough there (0 = none
// needed, NEVER = not at any). In the data files it is ten base-13 digits.
//
// MH Tri's data carries no made-when level (where each material comes from
// has not been read from the game), so build-data.mjs writes "0000000000"
// for every piece and decoration and the page offers no level limit. The
// checker and the solver still honour the field; the tests use these
// helpers to make tables that exercise it.
export const VMAX = 9, GMAX = 8, NEVER = 12;
// Available from first-track level vm (0 = never there) or second-track level gm (0 = never there).
export function region(vm, gm) {
  const a = new Uint8Array(VMAX + 1);
  for (let v = 0; v <= VMAX; v++) a[v] = vm && v >= vm ? 0 : gm || NEVER;
  return a;
}
export const all = (a, b) => a.map((x, i) => Math.max(x, b[i]));
export const encode = a => Array.from(a, x => x.toString(13)).join("");
// With both tracks finished every piece is searched.
export const withTop = a => { const b = Uint8Array.from(a); b[VMAX] = Math.min(b[VMAX], GMAX); return b; };
