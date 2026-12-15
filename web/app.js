// rabbit web app. The calculations run in rabbit.wasm, the same Go code
// as the CLI: this file keeps the form's state, turns it into CLI flags,
// calls rabbit.calc(args) and renders the JSON report it returns.
"use strict";

const $ = (sel) => document.querySelector(sel);
const STORAGE_KEY = "rabbit:v3";

const UNIT_METERS = { km: 1000, mi: 1609.344 };
const PRESETS = { "5k": 5000, "10k": 10000, half: 21097.5, marathon: 42195 };
// Pace slider range, in seconds per unit: 3:00-8:00 /km, 4:50-12:50 /mi.
// Kept narrow so a phone-width drag moves about a second at a time.
const PACE_RANGE = { km: [180, 480], mi: [290, 770] };
// Time slider range when distance is being calculated: 5 min to 5 h.
const OPEN_TIME_RANGE = [300, 18000];

// The whole form. time and pace are seconds (pace per unit), kept
// unrounded so switching units or what's calculated doesn't drift; dist
// is a preset key or a number in the current unit.
//
// There's no "calculate" switch: each edit decides what follows it.
// Changing the pace or the distance updates the time; changing the time
// updates the pace. With the distance unlocked (solveDist), changing the
// time or pace updates the distance instead. solve records which value
// follows.
const DEFAULTS = {
  unit: "km",
  solve: "time",
  both: false,
  solveDist: false,
  dist: "10k",
  time: null,
  pace: 300,
  tab: "splits",
  every: "",
  skew: "0",
  fuel: "",
  fuelTime: "30min", // the last time and distance picked in the fuel
  fuelDist: "", //      sheet, for switching between the two
  // Hills and treadmills (Training tab): the incline in percent. The form's
  // pace is the pace on the flat.
  incline: 6,
};
// The incline slider's range, in percent: about what treadmills offer.
const INCLINE_MAX = 15;
// The inclines in the Hills and treadmills table, with the slider's own
// added when it's between them.
const INCLINE_STEPS = [2, 4, 6, 8, 10];

// Pacing: state.skew is the negative split in percent (below 0, a positive
// split). Its slider, in the pacing sheet, runs from positive on the left to
// negative on the right (as Coros does), so its value is the skew itself.
const SKEW_MAX = 1.5;

const state = load();

let ready = false;
let markdown = "";
let splitsReport = null; // the splits shown, for printing a pace band

// ---- Small helpers --------------------------------------------------------

function skewLabel(skew = Number(state.skew)) {
  if (!skew) return "Even pace";
  return `${skew > 0 ? "Negative" : "Positive"} split ${Math.abs(skew).toFixed(1)}%`;
}

function load() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {}
  const s = { ...DEFAULTS, ...saved };
  if (!["time", "pace", "dist"].includes(s.solve) || (s.solve === "dist" && !s.solveDist)) s.solve = "time";
  // Pacing used to go to 5%; the slider stops at 1.5%.
  s.skew = String(Math.max(-SKEW_MAX, Math.min(SKEW_MAX, Number(s.skew) || 0)));
  s.incline = Math.max(0, Math.min(INCLINE_MAX, Number(s.incline) || 0));
  delete s.inclinePace; // the card had its own pace before it used the form's
  return s;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {} // private browsing or storage full: not worth a fuss
}

// "4530" -> "45:30", "30000" -> "3:00:00", "5" -> "0:05".
function fmtClock(digits) {
  if (!digits) return "";
  const p = digits.padStart(3, "0");
  const ss = p.slice(-2);
  const rest = p.slice(0, -2);
  if (rest.length > 2) return `${Number(rest.slice(0, -2))}:${rest.slice(-2)}:${ss}`;
  return `${Number(rest)}:${ss}`;
}

// "1:02:03" -> "10203"
const digitsOf = (clock) => clock.replace(/\D/g, "").replace(/^0+/, "");

// Digit strings to seconds and back. digitsFor rounds to the second.
function secondsOf(digits) {
  const p = digits.padStart(6, "0");
  return Number(p.slice(0, -4)) * 3600 + Number(p.slice(-4, -2)) * 60 + Number(p.slice(-2));
}
function digitsFor(secs) {
  secs = Math.round(secs);
  const h = Math.floor(secs / 3600);
  const m = Math.floor(secs / 60) % 60;
  const s = secs % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return digitsOf(h ? `${h}${pad(m)}${pad(s)}` : `${m}${pad(s)}`);
}

const round2 = (x) => String(Math.round(x * 100) / 100);

// A clock string for the engine, keeping fractions of a second.
function clockArg(t) {
  const h = Math.floor(t / 3600);
  const m = Math.floor(t / 60) % 60;
  return `${h}:${m}:${(t - h * 3600 - m * 60).toFixed(3)}`;
}

// The distance in the current unit, as a number, or NaN.
function distInUnit() {
  const m = PRESETS[state.dist];
  return m ? m / UNIT_METERS[state.unit] : parseFloat(state.dist);
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== false) node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children);
  return node;
}

// ---- Talking to the engine ----------------------------------------------

// baseArgs returns the flags for the two given values, or a message
// saying what's missing.
function baseArgs() {
  const args = ["-unit", state.unit];
  const values = {
    dist: PRESETS[state.dist] ? state.dist : state.dist && state.dist + state.unit,
    time: state.time > 0 && clockArg(state.time),
    pace: state.pace > 0 && clockArg(state.pace),
  };
  const names = { dist: "a distance", time: "a time", pace: "a pace" };
  for (const k of ["dist", "time", "pace"]) {
    if (k === state.solve) continue;
    if (!values[k] || parseFloat(values[k]) === 0 && k === "dist") return `Enter ${names[k]}.`;
    args.push("-" + k, values[k]);
  }
  return args;
}

function panelArgs() {
  if (state.tab === "equiv") return ["-equiv"];
  if (state.tab === "zones") return ["-zones"];
  const args = ["-halfway"];
  if (state.every && state.every !== "none") args.push("-every", state.every);
  args.push(...skewArgs());
  if (state.fuel) args.push("-fuel", state.fuel);
  return args;
}

function skewArgs() {
  const skew = Number(state.skew);
  if (skew > 0) return ["-neg", String(skew)];
  if (skew < 0) return ["-pos", String(-skew)];
  return [];
}

function calc(args) {
  return JSON.parse(globalThis.rabbit.calc(args));
}

// The engine's errors name CLI flags; say it in the form's words.
function friendly(msg) {
  return msg.replace(/-fuel\b/g, "fuel").replace(/-every\b/g, "split length").replace(/^./, (c) => c.toUpperCase());
}

const field = (report, label) => report.summary.find((f) => f.label === label)?.value || "";

// Work out the updated value exactly, rather than reading back the
// engine's rounded display, so editing it later doesn't drift.
function solveExactly() {
  const d = distInUnit();
  if (state.solve === "time") state.time = state.pace * d;
  else if (state.solve === "pace") state.pace = state.time / d;
  else state.dist = String(state.time / state.pace);
}

// After the user changes field k, which value should follow it?
function edited(k) {
  if (k === "dist") state.solve = "time";
  else if (state.solveDist) state.solve = "dist";
  else state.solve = k === "time" ? "pace" : "time";
}

const OTHER = { km: "mi", mi: "km" };

// A cell showing value, plus its other-unit equivalent when "Both units"
// is on.
function withAlt(value, alt) {
  return state.both && alt ? [value, el("small", { class: "alt" }, ` (${alt})`)] : [value];
}

// A distance in the table's unit, converted to the other unit.
const altDist = (d) => round2(parseFloat(d) * UNIT_METERS[state.unit] / UNIT_METERS[OTHER[state.unit]]);

// ---- Rendering ----------------------------------------------------------

const inputs = { dist: $("#dist"), time: $("#time"), pace: $("#pace") };
const sliders = { time: $("#time-slider"), pace: $("#pace-slider") };

function displayValue(k) {
  if (k === "dist") return state.dist ? round2(distInUnit()) : "";
  return state[k] > 0 ? fmtClock(digitsFor(state[k])) : "";
}

// Slider ranges, in seconds. Both are negated so that right is faster.
function sliderRange(k) {
  const [lo, hi] = PACE_RANGE[state.unit];
  if (k === "pace") return [lo, hi];
  const d = distInUnit();
  // While distance follows, a range based on it would shift mid-drag.
  return d > 0 && state.solve !== "dist" ? [lo * d, hi * d] : OPEN_TIME_RANGE;
}

function renderForm(sub = {}) {
  for (const r of document.querySelectorAll('input[name="unit"]')) r.checked = r.value === state.unit;
  for (const r of document.querySelectorAll('input[name="tab"]')) r.checked = r.value === state.tab;
  for (const n of document.querySelectorAll(".unit-name")) n.textContent = state.unit;

  for (const [k, input] of Object.entries(inputs)) {
    input.closest(".field").classList.toggle("updated", k === state.solve);
    if (document.activeElement !== input) input.value = displayValue(k);
  }
  for (const [k, slider] of Object.entries(sliders)) {
    const [lo, hi] = sliderRange(k);
    slider.min = String(-Math.round(hi));
    slider.max = String(-Math.round(lo));
    if (state[k] > 0) slider.value = String(-Math.round(state[k]));
    paintSlider(slider);
  }
  for (const chip of document.querySelectorAll(".chip[data-dist]")) {
    chip.setAttribute("aria-pressed", String(state.dist === chip.dataset.dist && state.solve !== "dist"));
  }

  // The "every" default follows the unit; the explicit 1-unit entry would
  // duplicate it.
  const every = $("#every");
  every.options[0].textContent = state.unit === "km" ? "Every km" : "Every mile";
  every.querySelector(`option[value="${state.unit === "km" ? "1k" : "1mi"}"]`).hidden = true;
  every.querySelector(`option[value="${state.unit === "km" ? "1mi" : "1k"}"]`).hidden = false;
  // A custom split length gets its own entry, just before "Custom…".
  every.querySelector("option.custom-every")?.remove();
  if (state.every && !FIXED_EVERY.includes(state.every)) {
    const label = `Every ${fmtLength(state.every)}`;
    every.querySelector('option[value="custom"]').before(el("option", { class: "custom-every", value: state.every, "data-short": label }, label));
  }
  every.value = state.every;
  const skew = Number(state.skew);
  $("#pacing-open").textContent = skew ? `${skew > 0 ? "Neg" : "Pos"} ${Math.abs(skew).toFixed(1)}%` : "Even pace";
  $("#pacing-open").setAttribute("aria-label", `Pacing: ${skewLabel(skew)}`);
  $("#fuel-open").textContent = fuelLabel("Fuel ", "No fuel");
  for (const select of document.querySelectorAll(".pill select")) {
    const opt = select.selectedOptions[0];
    select.parentElement.querySelector(".pill-text").textContent = opt.dataset.short || opt.textContent;
  }
  for (const p of document.querySelectorAll(".split-only")) p.hidden = state.tab !== "splits";
  $("#both").setAttribute("aria-pressed", String(state.both));
  $("#both").textContent = `${state.unit} + ${OTHER[state.unit]}`;
  const lock = $("#dist-lock");
  lock.setAttribute("aria-pressed", String(!state.solveDist));
  lock.querySelector(".lock-text").textContent = state.solveDist
    ? "Distance follows time and pace"
    : "Distance stays fixed";

  markOverflow();

  $("#dist-sub").textContent = sub.dist || "";
  $("#pace-sub").textContent = sub.pace || "";
}

// Fill a centred slider's track from the middle to its thumb (the CSS
// reads --from and --to).
function paintCentered(slider) {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const pct = ((Number(slider.value) - min) / (max - min)) * 100;
  slider.style.setProperty("--from", `${Math.min(50, pct)}%`);
  slider.style.setProperty("--to", `${Math.max(50, pct)}%`);
}

// Fill the slider's track up to its thumb (the CSS reads --fill).
function paintSlider(slider) {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const pct = max > min ? ((Number(slider.value) - min) / (max - min)) * 100 : 0;
  slider.style.setProperty("--fill", `${Math.min(100, Math.max(0, pct))}%`);
}

// Fade the options row's edge while it's scrolled short of its end.
function markOverflow() {
  const row = $("#pills");
  row.classList.toggle("overflowing", row.scrollWidth > row.clientWidth + 1);
  row.classList.toggle("at-end", row.scrollLeft + row.clientWidth >= row.scrollWidth - 1);
}
$("#pills").addEventListener("scroll", markOverflow, { passive: true });
addEventListener("resize", markOverflow);

// Other-unit equivalents shown under the distance and pace.
function subLines(report) {
  const other = state.unit === "km" ? "mi" : "km";
  const pick = (value, re) => value.match(re)?.[0] || "";
  const pace = pick(field(report, "Pace"), new RegExp(`[\\d:]+ /${other}`));
  const speed = pick(field(report, "Speed"), state.unit === "km" ? /[\d.]+ km\/h/ : /[\d.]+ mph/);
  return {
    dist: pick(field(report, "Distance"), new RegExp(`[\\d.]+ ${other}`)),
    pace: [pace, speed].filter(Boolean).join(" · "),
  };
}

// The pace column's header: "Pace" with its units on a second line.
function paceHeader() {
  const u = `min/${state.unit}`;
  return [el("span", {}, "Pace"), el("span", { class: "th-unit" }, state.both ? `${u} (min/${OTHER[state.unit]})` : u)];
}

function table(headers, rows) {
  return el("div", { class: state.both ? "table-wrap both" : "table-wrap" },
    el("table", {},
      el("thead", {}, el("tr", {}, ...headers.map((h, i) => el("th", { scope: "col", class: i === 0 ? "first" : undefined }, ...[h].flat())))),
      el("tbody", {}, ...rows)));
}

// The engine calls the midpoint "Half", which reads oddly in a half
// marathon.
const markerName = (label) => label.replace(/^half$/i, (h) => (h === "Half" ? "Halfway" : "halfway"));
const capitalize = (x) => x.replace(/^./, (ch) => ch.toUpperCase());

// splitRows turns the engine's splits table (in `unit`) into plain rows
// for the screen and the pace band:
//   { marker, dist, tags, pace, alt, split, total, trend, kind }
// marker is a row's name ("Halfway", "Fuel 2", "Finish") or "" for a plain
// split; tags names the markers on a split ("halfway, fuel 2"); kind is
// "half", "fuel" or "".
function splitRows(t, unit) {
  const col = (name) => t.headers.indexOf(name);
  const iPace = col(`Pace /${unit}`);
  const iAlt = col(`Pace /${OTHER[unit]}`);
  const iSplit = col("Split Time");
  const iTotal = col("Total Time");

  // Split rows are labelled "3" or "3 (half)"; marker rows "Half", "Fuel 2".
  // With no splits, keep only the markers and the finish, naming a split
  // row by its markers ("3 (fuel 2)" becomes "Fuel 2").
  const split = (cells) => cells[0].match(/^\d+(?: \((.+)\))?$/);
  let rows = t.rows;
  if (state.every === "none") {
    rows = rows
      .filter((row, i) => !split(row.cells) || split(row.cells)[1] || i === rows.length - 1)
      .map((row, i, kept) => {
        const m = split(row.cells);
        if (!m) return row;
        const label = i === kept.length - 1 ? "Finish" : capitalize(m[1].split(", ").map(markerName).join(", "));
        return { ...row, cells: [label, ...row.cells.slice(1)] };
      });
  }

  return rows.map((row) => {
    const c = row.cells;
    const m = split(c);
    const tags = m ? (m[1] || "").split(", ").filter(Boolean).map(markerName).join(", ") : "";
    const names = m ? tags : c[0];
    return {
      marker: m ? "" : markerName(c[0]),
      dist: c[1],
      tags,
      pace: c[iPace],
      alt: c[iAlt],
      split: iSplit >= 0 ? c[iSplit] : "",
      total: c[iTotal],
      trend: row.trend || 0,
      kind: /half/i.test(names) ? "half" : /fuel/i.test(names) ? "fuel" : "",
    };
  });
}

function renderSplits(t) {
  const u = state.unit;
  const o = OTHER[u];
  const showSplit = state.every !== "" && state.every !== "none";
  const headers = [
    state.both ? `${u} (${o})` : u,
    paceHeader(),
    ...(showSplit ? ["Split"] : []),
    "Time",
  ];

  const rows = splitRows(t, u).map((r) => {
    const dist = state.both ? `${r.dist} (${altDist(r.dist)})` : r.dist;
    const first = r.marker
      ? [r.marker, el("small", {}, " " + dist)]
      : [...withAlt(r.dist, altDist(r.dist)), r.tags ? el("small", {}, " " + r.tags) : ""];
    const tone = r.trend < 0 ? "faster" : r.trend > 0 ? "slower" : undefined;
    // Halfway gets the amber highlight; fuel stops a quieter style of
    // their own, so the two don't look alike.
    return el("tr", { class: { half: "mark", fuel: "fuel" }[r.kind] },
      el("th", { scope: "row", class: "first" }, ...first),
      el("td", { class: tone }, ...withAlt(r.pace, r.alt)),
      ...(showSplit ? [el("td", {}, r.split)] : []),
      el("td", {}, r.total));
  });
  return [table(headers, rows)];
}

// The top of the Predictions and Training panels: a title, then the
// VDOT the race works out to.
function vdotHeader(report, title) {
  const dist = field(report, "Distance").match(new RegExp(`[\\d.]+ ${state.unit}`))?.[0];
  return [
    el("h2", { class: "panel-title" }, title),
    el("div", { class: "vdot" },
      el("span", { class: "vdot-num" }, field(report, "VDOT")),
      el("span", {}, "VDOT")),
    el("p", { class: "hint" },
      `From ${dist} in ${field(report, "Time")}. Use a recent race you ran all-out, not a goal time.`),
  ];
}

function renderEquiv(report) {
  const t = report.table;
  const col = (name) => t.headers.indexOf(name);
  const rows = t.rows.map((row) =>
    el("tr", { class: row.highlight ? "mark" : undefined },
      el("th", { scope: "row", class: "first" }, row.cells[col("Race")]),
      el("td", {}, row.cells[col("Time")]),
      el("td", {}, ...withAlt(row.cells[col(`Pace /${state.unit}`)], row.cells[col(`Pace /${OTHER[state.unit]}`)]))));
  return [...vdotHeader(report, "Race predictions"), table(["Race", "Time", paceHeader()], rows),
    el("p", { class: "hint" }, "Predictions assume you've trained for each distance.")];
}

function renderZones(report) {
  const t = report.table;
  const col = (name) => t.headers.indexOf(name);
  const rows = t.rows.map((row) =>
    el("tr", {},
      el("th", { scope: "row", class: "first" },
        row.cells[col("Zone")], el("small", { class: "use" }, row.cells[col("Use")])),
      el("td", { class: "stack" }, ...withAlt(row.cells[col(`Pace /${state.unit}`)], row.cells[col(`Pace /${OTHER[state.unit]}`)]))));
  return [...vdotHeader(report, "Training paces"), table(["Zone", paceHeader()], rows)];
}

function showMessage(text, isError = false) {
  const msg = $("#message");
  msg.textContent = text;
  msg.classList.toggle("error", isError);
}

// paceOK is whether the form's pace is current: it's stale while the form
// has a value missing or out of range.
let paceOK = false;

function update() {
  paceOK = updateForm();
  renderIncline();
}

// updateForm redraws the form and the panel, and reports whether the pace
// came out of it.
function updateForm() {
  save();
  if (!ready) return renderForm();

  const panel = $("#panel");
  const share = $("#share");
  const args = baseArgs();
  if (typeof args === "string") {
    renderForm();
    showMessage(args);
    panel.replaceChildren();
    share.hidden = true;
    $("#print-band").hidden = true;
    return;
  }

  const summary = calc([...args, "-only", "-mph", "-kph"]);
  if (summary.error) {
    renderForm();
    inputs[state.solve].value = "";
    showMessage(friendly(summary.error), true);
    panel.replaceChildren();
    share.hidden = true;
    $("#print-band").hidden = true;
    return;
  }
  solveExactly();
  save();
  renderForm(subLines(summary.report));
  showMessage("");

  const res = calc([...args, ...panelArgs()]);
  if (res.error) {
    panel.replaceChildren(el("p", { class: "notice" }, friendly(res.error)));
    share.hidden = true;
    $("#print-band").hidden = true;
    return true;
  }
  markdown = res.markdown;
  share.hidden = false;
  splitsReport = state.tab === "splits" ? res.report : null;
  $("#print-band").hidden = !splitsReport;
  const render = { splits: () => renderSplits(res.report.table), equiv: () => renderEquiv(res.report), zones: () => renderZones(res.report) };
  panel.replaceChildren(...render[state.tab]());
  return true;
}

// ---- Wiring -------------------------------------------------------------

// Typing into a field: tapping it clears it (its old value stays as a
// placeholder) so new digits replace it; leaving without typing puts it
// back.
for (const [k, input] of Object.entries(inputs)) {
  let typed = false;
  input.addEventListener("focus", () => {
    typed = false;
    input.placeholder = input.value;
    input.value = "";
  });
  input.addEventListener("blur", () => {
    input.placeholder = "";
    if (!typed) input.value = displayValue(k);
    else update(); // reformat
  });
  input.addEventListener("input", () => {
    typed = true;
    edited(k);
    if (k === "dist") {
      let v = input.value.replace(",", ".").replace(/[^\d.]/g, "");
      const dot = v.indexOf(".");
      if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, "");
      input.value = v;
      state.dist = v;
    } else {
      const d = input.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, k === "time" ? 6 : 4);
      state[k] = d ? secondsOf(d) : null;
      input.value = fmtClock(d);
    }
    update();
  });
}

// Sliders snap to round values. A finger can't pick out single seconds
// (a marathon's time slider covers ~40 s per pixel on a phone), so each
// slider steps by the smallest round amount a pixel can reach, and bigger
// milestones (whole 5 minutes, half minutes of pace) pull the thumb in
// when it's near them.
const ROUND = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
const roundAtLeast = (x) => ROUND.find((v) => v >= x) ?? 3600;
const MIN_STEP = { time: 5, pace: 5 };

function snap(k, secs, slider) {
  const [lo, hi] = sliderRange(k);
  const perPx = (hi - lo) / Math.max(slider.clientWidth, 100);
  const step = roundAtLeast(Math.max(perPx, MIN_STEP[k]));
  const milestone = roundAtLeast(step * 5);
  const near = Math.round(secs / milestone) * milestone;
  // The milestone's pull: three quarters of a step plus half a pixel
  // either side, so its neighbours stay reachable.
  if (Math.abs(secs - near) <= 0.75 * step + 0.5 * perPx) return near;
  return Math.round(secs / step) * step;
}

function setFromSlider(k, secs, slider) {
  const snapped = snap(k, secs, slider);
  if (snapped === state[k] && state.solve !== k) return; // nothing moved
  state[k] = snapped;
  edited(k);
  update();
}

// Touch or click anywhere on the track, not just the thumb, and drag from
// there; onFrac gets the spot as a fraction of the track. iOS Safari
// otherwise only moves a slider dragged by its thumb.
function trackPointer(slider, onFrac) {
  const fromPointer = (e) => {
    const r = slider.getBoundingClientRect();
    const thumb = 13; // half the thumb: its centre can't reach the very ends
    onFrac(Math.min(1, Math.max(0, (e.clientX - r.left - thumb) / (r.width - 2 * thumb))));
  };
  // A mouse takes over at once. A finger waits to see which way it goes:
  // sideways drags the slider, a tap jumps to that spot, and a vertical
  // swipe is left to scroll the page (the browser cancels the pointer).
  let pending = null;
  slider.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    slider.setPointerCapture(e.pointerId);
    if (e.pointerType === "mouse") {
      slider.focus({ preventScroll: true });
      fromPointer(e);
    } else {
      pending = { x: e.clientX, y: e.clientY };
    }
  });
  slider.addEventListener("pointermove", (e) => {
    if (!slider.hasPointerCapture(e.pointerId)) return;
    if (pending) {
      if (Math.abs(e.clientX - pending.x) < 4) return;
      pending = null;
    }
    fromPointer(e);
  });
  slider.addEventListener("pointerup", (e) => {
    if (pending) fromPointer(e); // a tap
    pending = null;
  });
  slider.addEventListener("pointercancel", () => (pending = null));
}

for (const [k, slider] of Object.entries(sliders)) {
  // Keyboard and the browser's own dragging.
  slider.addEventListener("input", () => setFromSlider(k, -Number(slider.value), slider));
  trackPointer(slider, (frac) => {
    const min = Number(slider.min);
    const max = Number(slider.max);
    setFromSlider(k, -(min + frac * (max - min)), slider);
  });
}

// ---- Pacing sheet ---------------------------------------------------------
// The Pacing pill opens a sheet with a full-width slider, the pace of each
// split as a chart, and the two halves' paces.

const sheet = $("#pacing-sheet");

function setSkew(value) {
  const skew = Math.round(value * 10) / 10 || 0; // no "-0"
  if (String(skew) === state.skew) return;
  state.skew = String(skew);
  update();
  renderSheet();
}

const paceSecs = (clock) => secondsOf(digitsOf(clock));

function renderSheet() {
  if (!sheet.open) return;
  const skew = Number(state.skew);
  const slider = $("#skew");
  slider.value = String(skew);
  slider.setAttribute("aria-valuetext", skewLabel(skew));
  paintCentered(slider);
  $("#pacing-value").textContent = skewLabel(skew);
  const pct = Math.abs(skew).toFixed(1);
  $("#pacing-sub").textContent = !skew
    ? "The same pace from start to finish."
    : skew > 0
      ? `Start ${pct}% slower than average and finish ${pct}% faster.`
      : `Start ${pct}% faster than average and finish ${pct}% slower.`;

  // The splits for the chart: one per unit, whatever the table shows.
  const args = baseArgs();
  const res = typeof args === "string" ? null : calc([...args, "-halfway", ...skewArgs()]);
  const chart = $("#pace-chart");
  if (!res || res.error) {
    chart.replaceChildren();
    $("#half-1").textContent = $("#half-2").textContent = "–";
    return;
  }
  const t = res.report.table;
  const col = (name) => t.headers.indexOf(name);
  const iPace = col(`Pace /${state.unit}`);
  const iTotal = col("Total Time");
  const splits = [];
  let halfAt = null;
  for (const row of t.rows) {
    const c = row.cells;
    if (/half/i.test(c[0])) halfAt = paceSecs(c[iTotal]);
    if (/^\d+/.test(c[0])) splits.push({ to: parseFloat(c[1]), pace: paceSecs(c[iPace]) });
  }

  // The halves.
  const total = state.time;
  const half = distInUnit() / 2;
  const unit = `/${state.unit}`;
  if (halfAt) {
    $("#half-1").replaceChildren(fmtClock(digitsFor(halfAt / half)), el("small", {}, unit));
    $("#half-2").replaceChildren(fmtClock(digitsFor((total - halfAt) / half)), el("small", {}, unit));
  }

  // The chart: a bar per split, up from the average pace if it's faster
  // (green, as in the table) and down if slower (blue), with halfway
  // marked in amber as in the table.
  const W = 320, H = 112, B = 18, MID = (H - B) / 2;
  const dist = splits.at(-1)?.to || 1;
  const avg = state.pace;
  // Scaled so 1.5% fills the height, whatever the setting: the bars grow
  // as the slider moves rather than always filling the chart.
  const full = avg * (SKEW_MAX / 100) * 1.1;
  const x = (d) => (d / dist) * W;
  const bars = [];
  let from = 0;
  for (const sp of splits) {
    const h = Math.max(-1, Math.min(1, (avg - sp.pace) / full)) * (MID - 4);
    const kind = Math.abs(h) < 0.5 ? "even" : h > 0 ? "faster" : "slower";
    const top = h > 0 ? MID - h : MID;
    bars.push(`<rect class="${kind}" x="${(x(from) + 1).toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(1, x(sp.to) - x(from) - 2).toFixed(1)}" height="${Math.max(1.5, Math.abs(h)).toFixed(1)}" rx="1.5"/>`);
    from = sp.to;
  }
  chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}">
    <line class="base" x1="0" x2="${W}" y1="${MID}" y2="${MID}"/>
    ${bars.join("")}
    <line class="half" x1="${x(half)}" x2="${x(half)}" y1="4" y2="${H - B - 4}"/>
    <text x="0" y="${H - 4}">Start</text>
    <text x="${x(half)}" y="${H - 4}" text-anchor="middle">Halfway</text>
    <text x="${W}" y="${H - 4}" text-anchor="end">Finish</text>
  </svg>`;
  $("#pace-key").replaceChildren(
    el("span", { class: "key faster" }, "Faster"),
    el("span", { class: "key slower" }, "Slower"),
    el("span", {}, `than the ${fmtClock(digitsFor(avg))} ${unit} average`));
}

$("#pacing-open").addEventListener("click", () => {
  sheet.showModal();
  renderSheet();
});
$("#pacing-reset").addEventListener("click", () => setSkew(0));
// A tap on the backdrop (the dialog itself, outside its content) closes
// a sheet, as does its Done button (the split sheet's Done applies first).
for (const d of document.querySelectorAll("dialog.sheet")) {
  d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) d.close();
  });
  d.querySelector(".sheet-done:not(#split-done)")?.addEventListener("click", () => d.close());
}
$("#skew").addEventListener("input", () => setSkew(Number($("#skew").value)));
trackPointer($("#skew"), (frac) => setSkew(-SKEW_MAX + frac * 2 * SKEW_MAX));

// ---- Lengths and fuel intervals --------------------------------------------
// Custom split lengths and fuel distances are kept as the engine reads
// them: "8mi", "2.5k". Fuel times are "30min" or (from older versions) "1h".

const FIXED_EVERY = ["", "400m", "1k", "1mi", "5k", "none"];

// "8mi" -> { n: 8, unit: "mi" }, "2.5k" -> { n: 2.5, unit: "km" }, or null.
function lengthOf(s) {
  const m = /^(\d+(?:\.\d+)?)(k|mi)$/.exec(s || "");
  return m ? { n: Number(m[1]), unit: m[2] === "k" ? "km" : "mi" } : null;
}
const lengthArg = (n, unit) => `${round2(n)}${unit === "km" ? "k" : "mi"}`;
function fmtLength(s) {
  const l = lengthOf(s);
  return l ? `${round2(l.n)} ${l.unit}` : s;
}

// A custom length in another unit, converted and rounded to a half.
function inUnit(s, unit) {
  const l = lengthOf(s);
  if (!l || l.unit === unit || FIXED_EVERY.includes(s)) return s;
  const n = Math.max(0.5, Math.round(((l.n * UNIT_METERS[l.unit]) / UNIT_METERS[unit]) * 2) / 2);
  return lengthArg(n, unit);
}

// Fuel as { by: "none" | "time" | "dist", n }, n in minutes or in the
// distance's unit.
function fuelOf(s = state.fuel) {
  const t = /^(\d+(?:\.\d+)?)(min|h)$/.exec(s || "");
  if (t) return { by: "time", n: Number(t[1]) * (t[2] === "h" ? 60 : 1) };
  const l = lengthOf(s);
  if (l) return { by: "dist", n: l.n, unit: l.unit };
  return { by: "none" };
}
function fuelLabel(prefix, none) {
  const f = fuelOf();
  if (f.by === "time") return `${prefix}${f.n} min`;
  if (f.by === "dist") return `${prefix}${round2(f.n)} ${f.unit}`;
  return none;
}

// ---- Fuel sheet -----------------------------------------------------------
// The Fuel pill opens a sheet: none, by time or by distance; how many
// stops (gels to carry) and when the last is; the stops along the race;
// and a slider for how often.

const fuelSheet = $("#fuel-sheet");
const FUEL_RANGE = { time: [10, 60, 5], km: [1, 15, 0.5], mi: [1, 10, 0.5] };

function setFuel(value) {
  if (value === state.fuel) return renderFuelSheet();
  state.fuel = value;
  const f = fuelOf();
  if (f.by === "time") state.fuelTime = value;
  if (f.by === "dist") state.fuelDist = value;
  update();
  renderFuelSheet();
}

function setFuelBy(by) {
  if (by === "none") setFuel("");
  else if (by === "time") setFuel(state.fuelTime || "30min");
  else setFuel(inUnit(state.fuelDist, state.unit) || lengthArg(state.unit === "km" ? 5 : 3, state.unit));
}

// The stops, [{ dist, at }] in the current unit and seconds, from the
// engine's fuel rows (and split rows a stop lands on).
function fuelStops() {
  const args = baseArgs();
  if (typeof args === "string" || !state.fuel) return [];
  const res = calc([...args, "-fuel", state.fuel]);
  if (res.error) return [];
  const t = res.report.table;
  const iTotal = t.headers.indexOf("Total Time");
  return t.rows
    .filter((row) => /fuel/i.test(row.cells[0]))
    .map((row) => ({ dist: parseFloat(row.cells[1]), at: paceSecs(row.cells[iTotal]) }));
}

function renderFuelSheet() {
  if (!fuelSheet.open) return;
  const f = fuelOf();
  for (const r of document.querySelectorAll('input[name="fuel-by"]')) r.checked = r.value === f.by;
  // Hidden but still taking its space, so the sheet keeps its height and
  // the None / By time / By distance buttons stay under the finger.
  $("#fuel-controls").classList.toggle("off", f.by === "none");
  $("#fuel-value").textContent = fuelLabel("Every ", "No fuel");
  if (f.by === "none") {
    $("#fuel-sub").textContent = "No fuel stops in the splits or on the pace band.";
    return;
  }

  // The slider: minutes, or the distance in the current unit.
  const [lo, hi, step] = FUEL_RANGE[f.by === "time" ? "time" : state.unit];
  const slider = $("#fuel-slider");
  slider.min = String(lo);
  slider.max = String(hi);
  slider.step = String(step);
  slider.value = String(f.n);
  slider.setAttribute("aria-valuetext", $("#fuel-value").textContent);
  paintSlider(slider);
  const u = f.by === "time" ? "min" : state.unit;
  $("#fuel-min").textContent = `${lo} ${u}`;
  $("#fuel-max").textContent = `${hi} ${u}`;

  const stops = fuelStops();
  const dist = distInUnit();
  const last = stops.at(-1);
  $("#fuel-count").replaceChildren(String(stops.length), el("small", {}, stops.length === 1 ? "gel" : "gels"));
  $("#fuel-last").replaceChildren(last ? fmtClock(digitsFor(last.at)) : "–");
  $("#fuel-sub").textContent = !stops.length
    ? "The race is over before the first stop."
    : `${stops.length} ${stops.length === 1 ? "stop" : "stops"}, the last ${fmtClock(digitsFor(state.time - last.at))} from the finish.`;

  // The race as a line with a drop at each stop and halfway in amber.
  // Times label the drops when there's room for them.
  const W = 320, H = 64, Y = 36;
  const x = (d) => 8 + (d / dist) * (W - 16);
  const roomy = stops.every((s, i) => i === 0 || x(s.dist) - x(stops[i - 1].dist) >= 38);
  const drop = (cx) => `<path class="drop" d="M${cx.toFixed(1)},${Y - 15}c0,0 -6,6.5 -6,10a6,6 0 0 0 12,0c0,-3.5 -6,-10 -6,-10z"/>`;
  $("#fuel-line").innerHTML = `<svg viewBox="0 0 ${W} ${H}">
    <line class="race" x1="8" x2="${W - 8}" y1="${Y}" y2="${Y}"/>
    <line class="half" x1="${x(dist / 2)}" x2="${x(dist / 2)}" y1="${Y - 7}" y2="${Y + 7}"/>
    ${stops.map((s) => drop(x(s.dist))).join("")}
    ${roomy ? stops.map((s) => `<text class="at" x="${x(s.dist).toFixed(1)}" y="${Y - 19}" text-anchor="middle">${fmtClock(digitsFor(s.at))}</text>`).join("") : ""}
    <text x="8" y="${H - 4}">Start</text>
    <text x="${x(dist / 2)}" y="${H - 4}" text-anchor="middle">Halfway</text>
    <text x="${W - 8}" y="${H - 4}" text-anchor="end">Finish</text>
  </svg>`;
}

$("#fuel-open").addEventListener("click", () => {
  fuelSheet.showModal();
  renderFuelSheet();
});
function setFuelFromSlider(v) {
  if (fuelOf().by === "time") setFuel(`${Math.round(v / 5) * 5}min`);
  else setFuel(lengthArg(Math.round(v * 2) / 2, state.unit));
}
$("#fuel-slider").addEventListener("input", () => setFuelFromSlider(Number($("#fuel-slider").value)));
trackPointer($("#fuel-slider"), (frac) => {
  const s = $("#fuel-slider");
  setFuelFromSlider(Number(s.min) + frac * (Number(s.max) - Number(s.min)));
});

// ---- Custom split sheet ---------------------------------------------------
// "Custom…" in the split picker opens a sheet to type a split length (or
// pick a common one); it then has its own entry in the picker.

const splitSheet = $("#split-sheet");
const SPLIT_CHIPS = { mi: [2, 3, 5, 8], km: [2, 3, 10, 15] };

function openSplitSheet() {
  const l = lengthOf(state.every);
  $("#split-unit").textContent = state.unit;
  $("#split-input").value = l && l.unit === state.unit ? round2(l.n) : "";
  $("#split-input").placeholder = state.unit === "km" ? "10" : "8";
  $("#split-msg").textContent = "";
  $("#split-chips").replaceChildren(...SPLIT_CHIPS[state.unit].map((n) =>
    el("button", { type: "button", class: "chip", "data-n": n }, `${n} ${state.unit}`)));
  splitSheet.showModal();
  $("#split-input").focus();
}

function applySplit(n) {
  const max = distInUnit();
  const msg = $("#split-msg");
  if (!(n >= 0.1)) return (msg.textContent = `Enter a length of at least 0.1 ${state.unit}.`);
  if (n >= max) return (msg.textContent = `That's the whole race: enter less than ${round2(max)} ${state.unit}.`);
  state.every = lengthArg(n, state.unit);
  splitSheet.close();
  update();
}

$("#split-done").addEventListener("click", () => applySplit(parseFloat($("#split-input").value)));
$("#split-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") applySplit(parseFloat($("#split-input").value));
});
$("#split-chips").addEventListener("click", (e) => {
  const n = e.target.closest("button")?.dataset.n;
  if (n) applySplit(Number(n));
});

for (const chip of document.querySelectorAll(".chip[data-dist]")) {
  chip.addEventListener("click", () => {
    state.dist = chip.dataset.dist;
    edited("dist");
    update();
  });
}

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.name === "tab") state.tab = t.value;
  else if (t.name === "unit" && t.value !== state.unit) {
    // Switching units keeps the same run: convert what was typed.
    const ratio = UNIT_METERS[t.value] / UNIT_METERS[state.unit];
    if (state.pace) state.pace *= ratio;
    if (state.dist && !PRESETS[state.dist]) state.dist = String(parseFloat(state.dist) / ratio);
    state.unit = t.value;
    // Keep custom lengths in the new unit, rounded to a half.
    state.every = inUnit(state.every, t.value);
    state.fuel = inUnit(state.fuel, t.value);
    state.fuelDist = inUnit(state.fuelDist, t.value);
  } else if (t.id === "every" && t.value === "custom") {
    renderForm(); // put the picker back until a length is entered
    openSplitSheet();
    return;
  } else if (t.id === "every") state.every = t.value;
  else if (t.name === "fuel-by") return setFuelBy(t.value);
  else return;
  update();
});

$("#dist-lock").addEventListener("click", () => {
  state.solveDist = !state.solveDist;
  state.solve = state.solveDist ? "dist" : "time";
  update();
});

$("#both").addEventListener("click", () => {
  state.both = !state.both;
  update();
});

// ---- Hills and treadmills -------------------------------------------------
// A card on the Training tab: the form's pace on flat ground, and the pace
// up an incline that takes the same effort, for setting a treadmill. The
// engine does the sums (-incline). The pace is only ever set in the form, so the two can't
// disagree.

const inclineSlider = $("#incline");

function renderIncline() {
  const card = $("#incline-card");
  card.hidden = state.tab !== "zones";
  if (card.hidden) return;

  const grade = state.incline;
  inclineSlider.value = String(grade);
  inclineSlider.setAttribute("aria-valuetext", `${grade}%`);
  paintSlider(inclineSlider);
  $("#incline-value").textContent = String(grade);

  const res = paceOK && state.pace > 0
    ? calc(["-unit", state.unit, "-pace", clockArg(state.pace), "-incline", String(grade), "-mph", "-kph"])
    : null;
  if (!res || res.error) {
    $("#incline-pace").textContent = $("#flat-pace").textContent = "–";
    $("#flat-pace-sub").textContent = $("#incline-pace-sub").textContent = "";
    $("#incline-table").replaceChildren();
    return;
  }
  const u = state.unit;
  const pick = (label, re) => field(res.report, label).match(re)?.[0] || "";
  const inUnit = new RegExp(`[\\d:]+(?= /${u})`);
  const inOther = new RegExp(`[\\d:]+ /${OTHER[u]}`);
  // Treadmills show speed, so give the uphill one under its pace.
  const speed = pick("Uphill speed", u === "km" ? /[\d.]+ km\/h/ : /[\d.]+ mph/);
  $("#flat-pace").textContent = pick("Flat pace", inUnit);
  $("#flat-pace-sub").textContent = pick("Flat pace", inOther);
  $("#incline-pace").textContent = pick("Uphill pace", inUnit);
  $("#incline-pace-sub").textContent = [pick("Uphill pace", inOther), speed].filter(Boolean).join(" · ");
  renderInclineTable(grade);
}

// The table under the card: the form's pace up each of INCLINE_STEPS,
// with the slider's incline picked out.
function renderInclineTable(grade) {
  const grades = INCLINE_STEPS.includes(grade) || grade === 0
    ? INCLINE_STEPS
    : [...INCLINE_STEPS, grade].sort((a, b) => a - b);
  const u = state.unit;
  const res = calc(["-unit", u, "-pace", clockArg(state.pace), "-incline", grades.join(","), u === "km" ? "-kph" : "-mph"]);
  const t = res.report?.table;
  if (res.error || !t) {
    $("#incline-table").replaceChildren();
    return;
  }
  const col = (name) => t.headers.indexOf(name);
  const iSpeed = col(u === "km" ? "KPH" : "MPH");
  const rows = t.rows.map((row) => {
    const c = row.cells;
    return el("tr", { class: parseFloat(c[col("Incline")]) === grade ? "mark" : undefined },
      el("th", { scope: "row", class: "first" }, c[col("Incline")]),
      el("td", {}, ...withAlt(c[col(`Pace /${u}`)], c[col(`Pace /${OTHER[u]}`)])),
      el("td", {}, c[iSpeed]));
  });
  $("#incline-table").replaceChildren(table(["Incline", paceHeader(), u === "km" ? "km/h" : "mph"], rows));
}

function setIncline(value) {
  const grade = Math.max(0, Math.min(INCLINE_MAX, Math.round(value * 2) / 2));
  if (grade === state.incline) return;
  state.incline = grade;
  save();
  renderIncline();
}
inclineSlider.addEventListener("input", () => setIncline(Number(inclineSlider.value)));
trackPointer(inclineSlider, (frac) => setIncline(frac * INCLINE_MAX));

// ---- Pace band ------------------------------------------------------------

const RACE_NAMES = { "5k": "5K", "10k": "10K", half: "Half marathon", marathon: "Marathon" };
const BAND_ROWS = 30; // rows that fit on one strip at full size (about 16 cm)
const BAND_STRIPS = 3; // strips side by side across one page

// Short marker names for the band's narrow first column: "Halfway" is
// "Half" and "Fuel 2" is "Fuel".
const bandName = (name) => name.replace(/halfway/gi, (h) => h.slice(0, 4)).replace(/(fuel) \d+/gi, "$1");

// The band: the splits as they're shown, in as few strips as will hold
// them, side by side on one page. Each strip repeats the header. Past
// BAND_STRIPS full strips the type shrinks to keep it on the page.
function bandStrips(report, unit) {
  const rows = splitRows(report.table, unit);
  const skew = Number(state.skew);
  const ratio = UNIT_METERS[unit] / UNIT_METERS[state.unit];
  const meters = distInUnit() * UNIT_METERS[state.unit];
  const race = RACE_NAMES[state.dist] || `${round2(meters / UNIT_METERS[unit])} ${unit}`;
  const avg = fmtClock(digitsFor(state.pace * ratio));
  const pacing = skewLabel(skew);

  const count = Math.min(BAND_STRIPS, Math.ceil(rows.length / BAND_ROWS));
  const per = Math.ceil(rows.length / count);
  const chunks = [];
  for (let i = 0; i < rows.length; i += per) chunks.push(rows.slice(i, i + per));
  const strips = chunks.map((chunk, n) =>
    el("section", { class: "strip" },
      el("header", {},
        el("div", { class: "strip-brand" }, $(".logo").cloneNode(true), "rabbit"),
        el("div", { class: "strip-race" }, race),
        el("div", { class: "strip-goal" }, fmtClock(digitsFor(state.time))),
        el("div", { class: "strip-meta" }, `${avg} /${unit} avg`),
        el("div", { class: "strip-meta" }, pacing),
        chunks.length > 1 ? el("div", { class: "strip-meta" }, `Part ${n + 1} of ${chunks.length}`) : ""),
      el("table", {},
        el("thead", {}, el("tr", {},
          el("th", {}, unit), ...(skew ? [el("th", {}, "pace")] : []), el("th", {}, "time"))),
        el("tbody", {}, ...chunk.map((r) =>
          el("tr", { class: r.kind || undefined },
            el("td", {}, r.marker ? `${bandName(r.marker)} ${r.dist}` : r.dist + (r.tags ? ` ${bandName(r.tags)}` : "")),
            ...(skew ? [el("td", {}, r.pace)] : []),
            el("td", {}, r.total))))),
      el("div", { class: "strip-tape" }, "Tape here")));
  // Row height doesn't shrink quite in step with the type, hence the 0.9.
  const scale = per > BAND_ROWS ? 0.9 * BAND_ROWS / per : 1;
  return el("div", { class: "strips", style: `--band-scale: ${scale}` }, ...strips);
}

$("#print-band").addEventListener("click", () => {
  if (!splitsReport) return;
  $("#band").replaceChildren(
    el("p", { class: "band-note" }, "Cut along the dashed lines and tape around your wrist."),
    bandStrips(splitsReport, state.unit));
  window.print();
});

$("#share").addEventListener("click", async () => {
  const button = $("#share");
  try {
    if (navigator.share) {
      await navigator.share({ title: "rabbit", text: markdown });
      return;
    }
    await navigator.clipboard.writeText(markdown);
    button.textContent = "Copied";
  } catch (err) {
    if (err.name === "AbortError") return; // closed the share sheet
    button.textContent = "Couldn't share";
  }
  setTimeout(() => (button.textContent = "Share"), 1500);
});

async function start() {
  renderForm();
  try {
    const go = new Go();
    const resp = await fetch("rabbit.wasm");
    if (!resp.ok) throw new Error(`rabbit.wasm: HTTP ${resp.status}`);
    const { instance } = await WebAssembly.instantiate(await resp.arrayBuffer(), go.importObject);
    go.run(instance); // sets globalThis.rabbit, then waits for calls
    ready = true;
    $("#version").textContent = "· v" + globalThis.rabbit.version;
    update();
  } catch (err) {
    showMessage("Couldn't load the calculator: " + err.message, true);
  }
}

if ("serviceWorker" in navigator) {
  const sw = navigator.serviceWorker;
  sw.register("sw.js")
    .then((reg) => {
      // An app on the home screen is usually resumed, not reloaded, and
      // the browser only looks for a new version on a load. Look whenever
      // it comes back into view, too.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    })
    .catch(() => {});
  // A new version has taken over, but this page is still running the old
  // one. Reload into it the next time the app is out of sight, rather than
  // under someone's finger. (Settings are saved, so nothing's lost.)
  const hadController = Boolean(sw.controller);
  sw.addEventListener("controllerchange", () => {
    if (!hadController) return; // the first install: nothing old is running
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") location.reload();
    });
  });
}
start();
