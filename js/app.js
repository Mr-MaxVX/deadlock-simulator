"use strict";

const $ = id => document.getElementById(id);
const sim = createSimulation();
const icons = {
  forward:"M4 12h16m-6-6 6 6-6 6", back:"M20 12H4m6-6-6 6 6 6", down:"M6 9l6 6 6-6",
  download:"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  document:"M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6M9 16h5",
  book: "M12 6Q7 3 2 5v15q5-2 10 0 5-2 10 0V5q-5-2-10 1v14",
  restart: "M3 11a9 9 0 1 1 3 8M3 4v7h7",
  reset: "M4 4v6h6M4 10a8 8 0 1 1 1 7",
  next: "M5 5v14l11-7ZM19 5v14", play:"M6 4v16l13-8Z", pause:"M8 5v14M16 5v14",
  controls:"M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zM13 10h4v4h-4zM8 16h4v4H8z",
  plus:"M5 12h14M12 5v14", minus:"M5 12h14", close:"M6 6l12 12M18 6 6 18",
  in:"M4 5l14 14M8 19h10V9", out:"M5 19 19 5M9 5h10v10",
  stop:"M4 8l4-4h8l4 4v8l-4 4H8l-4-4ZM9 9l6 6m0-6-6 6",
  scan:"M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M3 12h18",
  graph:"M9 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0M16 18h6v-6h-6zM6 15l5-7m3-1 4 5M8 18h8",
  fit:"M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5",
  cpu:"M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  layers:"M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  terminal:"M4 5l7 7-7 7m9 0h7", list:"M3 6l2 2 3-4m3 2h10M3 13l2 2 3-4m3 2h10M3 20h5m3 0h10",
  sort:"M5 4v16m-3-3 3 3 3-3M11 6h11m-11 6h8m-8 6h5",
  check:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
  clock:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2",
  lock:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  box:"M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10",
  alert:"M12 3 2 21h20ZM12 9v5m0 3v.1"
};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
}
document.querySelectorAll("[data-icon]").forEach(el => el.outerHTML = icon(el.dataset.icon));

// Each preset creates its initial vertices, then runs one ordinary command per step.
const presets = [
  { name: "Normal execution", count: 2, steps: ["request P1 R1", "request P2 R2", "release P1 R1", "release P2 R2"] },
  { name: "Resource contention", count: 2, resources: 1, steps: ["request P1 R1", "request P2 R1", "release P1 R1", "release P2 R1"] },
  { name: "Two-process deadlock", count: 2, steps: ["request P1 R1", "request P2 R2", "request P1 R2", "request P2 R1"] },
  { name: "Three-process deadlock", count: 3, steps: ["request P1 R1", "request P2 R2", "request P3 R3", "request P1 R2", "request P2 R3", "request P3 R1"] },
  { name: "Two independent deadlocks", count: 4, steps: ["request P1 R1", "request P2 R2", "request P3 R3", "request P4 R4", "request P1 R2", "request P2 R1", "request P3 R4", "request P4 R3"] },
  { name: "Deadlock recovery", count: 3, resources: 2, steps: ["request P1 R1", "request P2 R2", "request P1 R2", "request P3 R1", "request P2 R1", "recover P1", "release P3 R1"] }
];
$("preset").add(new Option("Custom", "custom"));
presets.forEach((preset, i) => $("preset").add(new Option(preset.name, i)));
let scenario, step, timer, view;
let newest = true;
let zoom = 1;

function pause() {
  clearInterval(timer);
  timer = null;
}

function load(key, start = 0) {
  pause();
  sim.reset();
  scenario = presets[key];
  $("preset").value = key;
  step = 0;
  zoom = 1;
  $("process").replaceChildren();
  $("resource").replaceChildren();
  if (scenario) {
    for (let i = 0; i < scenario.count; i++) sim.addProcess();
    for (let i = 0; i < (scenario.resources || scenario.count); i++) sim.addResource();
    while (step < start) runStep();
  }
  render();
  $("feedback").textContent = scenario ? scenario.name + " loaded." : "Simulation cleared.";
}

function runStep() {
  const [action, ...ids] = scenario.steps[step].split(" ");
  sim[action](...ids);
  step++;
  if (step === scenario.steps.length) pause();
}

function advance() {
  try {
    runStep();
    render();
  } catch (error) {
    pause();
    renderPlayback();
    $("hint").textContent = error.message;
  }
}

function renderPlayback() {
  const total = scenario?.steps.length || 0;
  $("step").textContent = scenario ? `Step ${step} of ${total}` : "Manual mode";
  $("progress").max = total || 1;
  $("progress").value = step;
  $("progress").hidden = !scenario;
  $("next").disabled = Boolean(timer) || step === total;
  $("play").disabled = step === total;
  $("restart").disabled = !scenario;
  $("play").innerHTML = timer ? icon("pause") + "Pause" : icon("play") + "Auto Play";
}

function options(select, rows, preferred) {
  const choice = preferred || select.value;
  select.replaceChildren(...rows.map(row => new Option(row.id, row.id)));
  if (rows.some(row => row.id === choice)) select.value = choice;
  if (!rows.length) select.add(new Option("None", ""));
  select.disabled = !rows.length;
}

// Explain the action that is possible for this pair of selections.
// The engine still validates every command, including those issued by presets.
function selectionHint(process, resource) {
  if (!process) return "Add a process to begin.";
  if (process.state === "Deadlocked") {
    return `Terminating ${process.id} breaks its cycle and releases all its resources. Other cycles may remain.`;
  }
  if (process.state === "Waiting") {
    return `${process.id} is waiting for ${process.pending}. It cannot request or release resources until its turn.`;
  }
  if (!resource) return "Add a resource to request it.";
  if (resource.owner === process.id) {
    return resource.queue.length
      ? `Releasing ${resource.id} transfers it to ${resource.queue[0]}, the first waiter.`
      : `${process.id} owns ${resource.id}. Releasing it makes it available.`;
  }
  if (resource.owner) return `${resource.id} belongs to ${resource.owner}. A request will queue ${process.id}.`;
  return `${resource.id} is available for immediate allocation.`;
}

function renderControls() {
  const p = view.processes.find(row => row.id === $("process").value);
  const r = view.resources.find(row => row.id === $("resource").value);
  const blocked = p?.state !== "Ready";
  const recovery = p?.state === "Deadlocked";
  $("request").disabled = blocked || !r || r.owner === p.id;
  $("release").disabled = blocked || !r || r.owner !== p.id;
  $("terminate").disabled = !p;
  $("terminate").innerHTML = icon("stop") + (recovery ? `Recover · Terminate ${p.id}` : "Terminate Process");
  $("result").hidden = true;
  $("hint").textContent = selectionHint(p, r);
}

const metrics = [
  ["active", "Active processes", "cpu"], ["resources", "Total resources", "layers"],
  ["available", "Available", "check"], ["allocated", "Allocated", "box"],
  ["waiting", "Waiting", "clock"], ["deadlocked", "Deadlocked", "lock"]
];
function renderStats() {
  const s = view.stats;
  $("stats").innerHTML = metrics.map(([key, label, symbol]) =>
    `<div class="${key}"><dt>${icon(symbol)}${label}</dt><dd>${s[key]}</dd></div>`).join("");
  $("status").className = s.hasDeadlock ? "bad" : "good";
  $("status").innerHTML = s.hasDeadlock ? icon("alert") + "Deadlock detected" : icon("check") + "No deadlock";
}

function renderTables() {
  const empty = (n, label) => `<tr><td colspan="${n}">No ${label}</td></tr>`;
  const idCell = (id, disabled = false) => `<th scope="row"><button class="id" aria-label="Select ${id}" ${disabled ? "disabled" : ""}>${id}</button></th>`;
  $("pCount").textContent = view.processes.length;
  $("rCount").textContent = view.resources.length;
  $("processes").innerHTML = view.processes.map(p => `<tr>
    ${idCell(p.id, p.state === "Terminated")}<td><span class="state ${p.state}">${p.state}</span></td>
    <td>${p.held.join(", ") || "—"}</td><td>${p.pending || "—"}</td></tr>`).join("") || empty(4, "processes");
  $("resources").innerHTML = view.resources.map(r => `<tr>
    ${idCell(r.id)}<td>${r.owner || '<span class="Available">Available</span>'}</td>
    <td>${r.queue.join(" → ") || "—"}</td></tr>`).join("") || empty(3, "resources");
}

function renderLog() {
  const log = $("log");
  $("eventCount").textContent = view.events.length;
  $("order").querySelector("span").textContent = newest ? "Newest first" : "Oldest first";
  const events = newest ? [...view.events].reverse() : view.events;
  log.innerHTML = events.map(e => `<li class="${e.type}"><span>#${String(e.sequence).padStart(3, "0")}</span><b></b>${e.message}</li>`).join("") ||
    "<li>No events yet.</li>";
  // Keep the start of the selected order visible, including event #001.
  log.scrollTop = 0;
}

function renderConditions() {
  const holding = view.processes.filter(p => p.pending && p.held.length).map(p => p.id);
  const cycles = view.graph.cycles;
  const rows = [
    ["Mutual exclusion", "Each resource has a single instance and at most one owner.", "Fixed"],
    ["Hold and wait", holding.length ? holding.join(", ") + (holding.length === 1 ? " holds" : " hold") + " resources while waiting." : "No process holds a resource while waiting.", holding.length ? "Observed" : "Absent"],
    ["No preemption", "A live owner cannot have its resources taken away.", "Fixed"],
    ["Circular wait", cycles.length ? `${cycles.length} closed path${cycles.length > 1 ? "s" : ""} detected. Only cycle members are deadlocked.` : "No closed path. Waiting alone does not prove deadlock.", cycles.length ? "Detected" : "Absent"]
  ];
  $("conditions").innerHTML = rows.map(([title, detail, state], i) =>
    `<div><span class="num">${i+1}</span><div><strong>${title}</strong><p>${detail}</p></div><span class="tag ${state}">${state}</span></div>`).join("");
  $("cycles").hidden = !cycles.length;
  $("cycles").innerHTML = cycles.map((path, i) => `<div>Cycle ${i+1} · ${path.join(" → ")}</div>`).join("");
}

function plot() {
  drawGraph($("rag"), view, zoom);
  const svg = $("rag");
  svg.style.left = svg.style.top = zoom < 1 ? (1 - zoom) * 50 + "%" : "0";
  $("empty").hidden = view.graph.nodes.length > 0;
  $("minus").disabled = zoom <= 0.75;
  $("plus").disabled = zoom >= 4;
}

function render(pid, rid) {
  view = sim.snapshot();
  options($("process"), view.processes.filter(p => p.state !== "Terminated"), pid);
  options($("resource"), view.resources, rid);
  renderPlayback();
  renderControls();
  renderStats();
  renderTables();
  renderLog();
  renderConditions();
  plot();
  const latest = view.events.at(-1);
  if (latest?.type === "detection") {
    const remaining = view.graph.cycles.length;
    $("result").hidden = false;
    $("result").className = remaining ? "Detected" : "Available";
    $("result").textContent = remaining
      ? `DFS found ${remaining} cycle${remaining === 1 ? "" : "s"}. See the graph for paths.`
      : "DFS found no deadlock.";
  }
  $("feedback").textContent = view.events.at(-1)?.message || "";
}

// A manual edit leaves playback so future scripted commands cannot use stale IDs.
function edit(action) {
  try {
    const pid = $("process").value;
    const rid = $("resource").value;
    if (action === "terminate" && view.processes.some(p => p.id === pid && p.state === "Deadlocked")) action = "recover";
    let created;
    if (action === "addProcess" || action === "addResource") created = sim[action]();
    else if (action === "terminate" || action === "recover") sim[action](pid);
    else sim[action](pid, rid);
    pause();
    scenario = null;
    step = 0;
    $("preset").value = "custom";
    render(action === "addProcess" ? created : pid, action === "addResource" ? created : rid);
  } catch (error) {
    $("hint").textContent = $("feedback").textContent = error.message;
  }
}

for (const id of ["addProcess", "addResource", "request", "release", "terminate"]) {
  $(id).onclick = () => edit(id);
}
for (const id of ["process", "resource"]) {
  $(id).onchange = renderControls;
  const table = id === "process" ? "processes" : "resources";
  $(table).onclick = event => {
    const button = event.target.closest("button");
    if (button) {
      $(id).value = button.textContent;
      renderControls();
      $(id).focus();
    }
  };
}
$("detect").onclick = () => { sim.detect(); render(); };
$("preset").onchange = () => load($("preset").value);
$("restart").onclick = () => load($("preset").value);
$("reset").onclick = () => load("custom");
$("next").onclick = advance;
$("play").onclick = () => {
  if (timer) pause();
  else timer = setInterval(advance, 1400);
  renderPlayback();
};
$("order").onclick = () => { newest = !newest; renderLog(); };
function setZoom(value) {
  zoom = value;
  plot();
  const canvas = $("canvas");
  canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
  canvas.scrollTop = (canvas.scrollHeight - canvas.clientHeight) / 2;
}
$("minus").onclick = () => setZoom(zoom - 0.25);
$("plus").onclick = () => setZoom(zoom + 0.25);
$("fit").onclick = () => setZoom(1);
// Start one command before the three-process cycle closes.
const openingPreset = 3; // Preset indices start at zero.
load(openingPreset, presets[openingPreset].steps.length - 1);
