// theme.js — the MH Tri colour themes, shared with the MH Tri Charm Tables
// app (same names, colours and monster icons). A saved theme is a bare hex
// under "mhtri-sets-theme".
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  // Tri's large monsters, with Tri's own icons. Alatreon uses the "?" icon in Tri, as Forbidden does here.
  const COLORS = [
    ["Rathalos", "#b51717"], ["Agnaktor", "#C7620E"],
    ["Royal Ludroth", "#B8962E"], ["Uragaan", "#74631D"],
    ["Jhen Mohran", "#5E5A3A"], ["Deviljho", "#0B570F"],
    ["Rathian", "#39993E"], ["Gigginox", "#7E9A7E"],
    ["Ceadeus", "#3E6A78"], ["Great Baggi", "#5A78B0"],
    ["Lagiacrus", "#0b3f97"], ["Great Jaggi", "#4e2fa2"],
    ["Gobul", "#4F3D5C"], ["Qurupeco", "#C8679D"],
    ["Diablos", "#997c54"], ["Barroth", "#835A32"],
    ["Barioth", "#7C879B"], ["Forbidden", "#1E2025", "Question Mark"],
  ];
  const migrateHex = (h) => h;
  const COLORS_HEX = Object.fromEntries(COLORS.map(([name, hex]) => [hex.toUpperCase(), name]));
  const COLORS_ICON = Object.fromEntries(COLORS.filter(c => c[2]).map(([name, , icon]) => [name, icon]));


  const ICON_DIR = "assets/MonsterIcons/MHTri-";
  const FALLBACK_ICON = ICON_DIR + "Question_Mark_Icon.png";
  const monsterIcon = name => ICON_DIR + (name || "").replace(/ /g, "_") + "_Icon.png";

  const hexRgb = (h) => { h = h.replace("#", ""); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  const clamp01 = (n) => Math.max(0, Math.min(1, n));
  const rgbToHsl = ([r, g, b]) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    if (d === 0) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6
            : max === g ? ((b - r) / d + 2) / 6
            :             ((r - g) / d + 4) / 6;
    return [h, s, l];
  };
  const hslToRgb = ([h, s, l]) => {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h * 6) % 2 - 1)), m = l - c / 2;
    const hi = Math.floor(h * 6) % 6;
    const [r, g, b] = hi === 0 ? [c, x, 0] : hi === 1 ? [x, c, 0] : hi === 2 ? [0, c, x]
                    : hi === 3 ? [0, x, c] : hi === 4 ? [x, 0, c] : [c, 0, x];
    return [r + m, g + m, b + m].map(v => clamp(v * 255));
  };
  // darken/lighten only nudge lightness in HSL space, so the hue and saturation of the
  // chosen theme color are preserved — every derived shade stays "in family."
  const darken = (rgb, f) => { const [h, s, l] = rgbToHsl(rgb); return hslToRgb([h, s, clamp01(l * f)]); };
  const lighten = (rgb, b) => { const [h, s, l] = rgbToHsl(rgb); return hslToRgb([h, s, clamp01(l + (1 - l) * b)]); };
  const css = (rgb) => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;


  // Every shade is a fixed multiple of the chosen colour's lightness, with the
  // same factors as the GU Set Builder, whose stylesheet this app uses.
  const THEME_KEY = "mhtri-sets-theme";
  function applyTheme(hex) {
    const c = hexRgb(hex), r = document.documentElement.style;
    r.setProperty("--bg", css(darken(c, .70)));
    r.setProperty("--bg1", css(darken(c, .80)));
    r.setProperty("--grid-bg", css(darken(c, .35)));
    r.setProperty("--content-bg", css(darken(c, .55)));
    r.setProperty("--panel-bg", css(darken(c, .40)));
    r.setProperty("--bg2", css(darken(c, .95)));
    r.setProperty("--nav-bg", css(darken(c, .85)));
    r.setProperty("--control-bg", css(darken(c, .34)));
    r.setProperty("--control-bg-hover", css(darken(c, .42)));
    r.setProperty("--control-active", css(darken(c, .24)));
    r.setProperty("--accent", css(darken(c, .7)));
    r.setProperty("--accent-hover", css(lighten(c, .4)));
    try { localStorage.setItem(THEME_KEY, hex); } catch (e) { /* storage may be off */ }
    document.querySelectorAll(".swatch").forEach(s => s.classList.toggle("sel", s.dataset.hex === hex));
    const titleIcon = document.querySelector(".title-icon");
    if (titleIcon) {
      const name = COLORS_HEX[hex.toUpperCase()];
      titleIcon.src = name ? monsterIcon(COLORS_ICON[name] || name) : FALLBACK_ICON;
      titleIcon.onerror = () => { titleIcon.src = FALLBACK_ICON; titleIcon.onerror = null; };
    }
  }
  function buildSwatches() {
    const wrap = $("swatches");
    wrap.textContent = "";
    for (const [name, hex] of COLORS) {
      const d = document.createElement("div");
      d.className = "swatch";
      d.dataset.hex = hex;
      d.style.background = hex;
      d.title = name;
      const img = document.createElement("img");
      img.className = "swatch-icon";
      img.src = monsterIcon(COLORS_ICON[name] || name);
      img.alt = "";
      img.addEventListener("error", () => { img.src = FALLBACK_ICON; }, { once: true });
      const label = document.createElement("span");
      label.textContent = name;
      d.append(img, label);
      d.addEventListener("click", () => applyTheme(hex));
      wrap.appendChild(d);
    }
  }

  const DEFAULT_THEME = "#1E2025";
  let saved = DEFAULT_THEME;
  try { saved = migrateHex(localStorage.getItem(THEME_KEY)) || saved; } catch (e) { /* storage may be off */ }
  if (!COLORS_HEX[String(saved).toUpperCase()]) saved = DEFAULT_THEME;
  buildSwatches();
  applyTheme(saved);
})();
