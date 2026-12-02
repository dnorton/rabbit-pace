// rabbit web app. The calculations run in rabbit.wasm, the same Go code
// as the CLI: this file turns the form into CLI-style flags, calls
// rabbit.calc(args) and renders the report it returns.
"use strict";

const form = document.getElementById("form");
const summaryBox = document.getElementById("summary");
const tableBox = document.getElementById("table");
const copyButton = document.getElementById("copy");
const STORAGE_KEY = "rabbit:form";

// First-run example, so the page shows a result straight away.
const DEFAULTS = { solve: "time", unit: "km", paceM: "5", paceS: "00", dist: "10k" };

let ready = false;
let markdown = "";

// ---- Form state ---------------------------------------------------------

function readForm() {
  const v = Object.fromEntries(new FormData(form));
  v.halfway = form.halfway.checked;
  v.mph = form.mph.checked;
  v.kph = form.kph.checked;
  return v;
}

function saveForm() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(readForm()));
  } catch {
    // Private browsing or storage full: not worth bothering the user.
  }
}

function restoreForm() {
  let saved = DEFAULTS;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || DEFAULTS;
  } catch {}
  for (const el of form.elements) {
    if (!el.name || !(el.name in saved)) continue;
    const value = saved[el.name];
    if (el.type === "radio") el.checked = el.value === value;
    else if (el.type === "checkbox") el.checked = Boolean(value);
    else el.value = value;
  }
}

// Show the inputs that apply: the two that aren't being worked out, the
// custom distance box, and the split options for the splits view.
function updateVisibility(v) {
  for (const row of form.querySelectorAll("[data-field]")) {
    let show = row.dataset.field !== v.solve;
    if ("custom" in row.dataset) show = show && v.dist === "custom";
    row.hidden = !show;
  }
  for (const el of form.querySelectorAll("[data-view]")) {
    el.hidden = el.dataset.view !== v.view;
  }
  for (const el of form.querySelectorAll(".unit-name")) {
    el.textContent = el.closest("#pace-label") ? "/" + v.unit : v.unit;
  }
  const skew = Number(v.skew);
  form.querySelector("#skewOut").value =
    skew > 0 ? `Negative ${skew}%` : skew < 0 ? `Positive ${-skew}%` : "Even";
}

// ---- Form to flags ------------------------------------------------------

const digits = (s) => (s || "").trim();

function clock(...parts) {
  if (parts.every((p) => digits(p) === "")) return "";
  return parts.map((p) => digits(p) || "0").join(":");
}

// toArgs returns the CLI flags for the form, or a string saying what's
// missing.
function toArgs(v) {
  const args = ["-unit", v.unit];
  const time = clock(v.timeH, v.timeM, v.timeS);
  const pace = clock(v.paceM, v.paceS);
  let dist = v.dist;
  if (dist === "custom") dist = digits(v.distCustom) && digits(v.distCustom) + v.unit;

  const need = { time: "a time", pace: "a pace", dist: "a distance" };
  const have = { time, pace, dist };
  const missing = Object.keys(have).filter((k) => k !== v.solve && !have[k]);
  if (missing.length) return `Enter ${missing.map((k) => need[k]).join(" and ")}.`;
  for (const k of Object.keys(have)) {
    if (k !== v.solve) args.push("-" + k, have[k]);
  }

  if (v.view === "equiv") args.push("-equiv");
  else if (v.view === "zones") args.push("-zones");
  else {
    if (digits(v.every)) args.push("-every", digits(v.every) + v.unit);
    const skew = Number(v.skew);
    if (skew > 0) args.push("-neg", String(skew));
    if (skew < 0) args.push("-pos", String(-skew));
    if (digits(v.fuel)) args.push("-fuel", digits(v.fuel) + v.fuelUnit);
    if (v.halfway) args.push("-halfway");
  }
  if (v.mph) args.push("-mph");
  if (v.kph) args.push("-kph");
  return args;
}

// The engine's errors name CLI flags; name the form fields instead.
function friendlyError(msg) {
  return msg
    .replace(/-fuel\b/g, "fuel interval")
    .replace(/-every\b/g, "split length")
    .replace(/^./, (c) => c.toUpperCase());
}

// ---- Rendering ----------------------------------------------------------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== false) node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children);
  return node;
}

function renderReport(report, view) {
  summaryBox.replaceChildren(
    el("dl", { class: "summary" },
      ...report.summary.map((f) =>
        el("div", { class: f.calculated ? "calc" : undefined },
          el("dt", {}, f.label), el("dd", {}, f.value)))));

  const parts = [];
  const t = report.table;
  if (t) {
    const left = new Set(t.leftCols || []);
    const trend = new Set(t.trendCols || []);
    const cls = (i, extra) => [left.has(i) && "left", extra].filter(Boolean).join(" ") || undefined;
    const head = el("tr", {}, ...t.headers.map((h, i) => el("th", { scope: "col", class: cls(i) }, h)));
    const rows = t.rows.map((row) =>
      el("tr", { class: row.highlight ? "mark" : undefined },
        ...row.cells.map((c, i) => {
          let tone;
          if (trend.has(i) && row.trend) tone = row.trend < 0 ? "faster" : "slower";
          return el(i === 0 ? "th" : "td", { scope: i === 0 ? "row" : undefined, class: cls(i, tone) }, c);
        })));
    parts.push(el("div", { class: "table-wrap" }, el("table", {}, el("thead", {}, head), el("tbody", {}, ...rows))));
  }
  if (view === "equiv" || view === "zones") {
    parts.push(el("p", { class: "hint" },
      "Use a recent race you ran all-out, not a goal time. Predictions assume equal training for each distance."));
  }
  tableBox.replaceChildren(...parts);
}

function showMessage(text, isError) {
  summaryBox.replaceChildren(el("p", { class: isError ? "error" : "status" }, text));
  tableBox.replaceChildren();
  markdown = "";
  copyButton.hidden = true;
}

function update() {
  const v = readForm();
  updateVisibility(v);
  saveForm();
  if (!ready) return;

  const args = toArgs(v);
  if (typeof args === "string") return showMessage(args, false);

  const res = JSON.parse(globalThis.rabbit.calc(args));
  if (res.error) return showMessage(friendlyError(res.error), true);
  markdown = res.markdown;
  copyButton.hidden = !navigator.clipboard;
  renderReport(res.report, v.view);
}

// ---- Wiring -------------------------------------------------------------

form.addEventListener("input", update);
form.addEventListener("submit", (e) => e.preventDefault());

// Keep clock boxes to digits, and hop from minutes to seconds once two
// digits are in.
form.addEventListener("input", (e) => {
  const t = e.target;
  if (!t.closest?.(".clock")) return;
  const clean = t.value.replace(/\D/g, "");
  if (clean !== t.value) t.value = clean;
  if (clean.length === 2 && t.name === "timeM") form.timeS.focus();
}, true);

// Select a clock box's contents on focus so typing replaces it.
form.addEventListener("focusin", (e) => {
  if (e.target.closest?.(".clock, .num")) e.target.select();
});

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(markdown);
    copyButton.textContent = "Copied";
  } catch {
    copyButton.textContent = "Couldn't copy";
  }
  setTimeout(() => (copyButton.textContent = "Copy as Markdown"), 1500);
});

async function start() {
  restoreForm();
  update();
  try {
    const go = new Go();
    const resp = await fetch("rabbit.wasm");
    if (!resp.ok) throw new Error(`rabbit.wasm: HTTP ${resp.status}`);
    const { instance } = await WebAssembly.instantiate(await resp.arrayBuffer(), go.importObject);
    go.run(instance); // sets globalThis.rabbit, then waits for calls
    ready = true;
    document.getElementById("version").textContent = "v" + globalThis.rabbit.version;
    update();
  } catch (err) {
    showMessage("Couldn't load the calculator: " + err.message, true);
  }
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
start();
