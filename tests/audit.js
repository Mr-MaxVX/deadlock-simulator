"use strict";

// Optional Node.js audit. See README for the command. The simulator never loads this file.
const assert = require("node:assert/strict");
const processes = ["P1", "P2", "P3", "P4"];
const resources = ["R1", "R2", "R3"];
const totals = { configurations: 0, withDeadlock: 0, recoveries: 0, terminations: 0, releases: 0 };

// Generate all assignments, including null for no owner or no pending request.
function* assignments(keys, choices, index = 0, row = {}) {
  if (index === keys.length) {
    yield { ...row };
    return;
  }
  for (const choice of [null, ...choices]) {
    row[keys[index]] = choice;
    yield* assignments(keys, choices, index + 1, row);
  }
}

function build(owners, pending) {
  const sim = createSimulation();
  for (const p of processes) sim.addProcess(p);
  for (const r of resources) sim.addResource(r);
  for (const r of resources) if (owners[r]) sim.request(owners[r], r);
  // One fixed queue order per graph. The main suite separately permutes arrival order.
  for (const p of processes) if (pending[p]) sim.request(p, pending[p]);
  return sim;
}

function verify(view, owners, pending, victim = null) {
  // Independent of DFS: collapse each P → R → owner into a process dependency.
  // Warshall's algorithm finds every reachable process, allowing one more
  // intermediate vertex per pass. Only a nonempty path back to self proves a cycle.
  const reach = {};
  for (const p of processes) {
    reach[p] = {};
    for (const q of processes) reach[p][q] = owners[pending[p]] === q;
  }
  for (const via of processes) {
    for (const p of processes) {
      for (const q of processes) {
        if (reach[p][via] && reach[via][q]) reach[p][q] = true;
      }
    }
  }

  const rows = processes.map(id => ({
    id, held: resources.filter(r => owners[r] === id), pending: pending[id],
    state: id === victim ? "Terminated" : reach[id][id] ? "Deadlocked" : pending[id] ? "Waiting" : "Ready"
  }));
  assert.deepEqual(view.processes, rows);
  assert.deepEqual(view.resources, resources.map(id => ({
    id, owner: owners[id], queue: processes.filter(p => pending[p] === id)
  })));
  const count = state => rows.filter(p => p.state === state).length;
  const allocated = resources.filter(r => owners[r]).length;
  assert.deepEqual(view.stats, {
    active: processes.length - count("Terminated"), ready: count("Ready"),
    waiting: count("Waiting"), deadlocked: count("Deadlocked"),
    resources: resources.length, available: resources.length - allocated, allocated,
    hasDeadlock: count("Deadlocked") > 0
  });

  const expected = [];
  for (const r of resources) {
    // An owner in a cycle can also hold resources outside that cycle.
    const inCycle = processes.some(p => pending[p] === r && reach[p][p]);
    if (owners[r]) expected.push([r, owners[r], "allocation", inCycle]);
  }
  for (const p of processes) {
    if (pending[p]) expected.push([p, pending[p], "request", reach[p][p]]);
  }
  const edges = view.graph.edges.map(e => [e.from, e.to, e.type, e.inCycle]);
  assert.deepEqual(edges.sort(), expected.sort());
  const cycleEdges = expected.filter(edge => edge[3]);
  const members = view.graph.nodes.filter(n => n.inCycle).map(n => n.id);
  assert.deepEqual(members.sort(), cycleEdges.map(edge => edge[0]).sort());

  const traversed = [];
  for (const path of view.graph.cycles) {
    assert.equal(path[0], path.at(-1));
    assert.equal(new Set(path).size, path.length - 1);
    for (let i = 1; i < path.length; i++) traversed.push([path[i - 1], path[i]]);
  }
  assert.deepEqual(traversed.sort(), cycleEdges.map(edge => edge.slice(0, 2)).sort());
  return rows;
}

// Predict a single transition using the original arrival order, independently
// of the engine's queue implementation. Rebuild the run for each alternative.
function checkAction(owners, pending, process, release = null) {
  const sim = build(owners, pending);
  const next = { ...owners };
  const waiting = { ...pending };
  const pid = process.id;
  if (release) {
    sim.release(pid, release);
    totals.releases++;
  } else {
    waiting[pid] = null;
    if (process.state === "Deadlocked") {
      sim.recover(pid);
      totals.recoveries++;
    } else {
      sim.terminate(pid);
      totals.terminations++;
    }
  }
  for (const r of resources) {
    if (owners[r] !== pid || (release && release !== r)) continue;
    const first = processes.find(p => waiting[p] === r);
    next[r] = first || null;
    if (first) waiting[first] = null;
  }
  verify(sim.snapshot(), next, waiting, release ? null : pid);
}

for (const owners of assignments(resources, processes)) {
  for (const pending of assignments(processes, resources)) {
    // A request cannot remain pending on a free resource or one's own holding.
    if (processes.some(p => pending[p] && (!owners[pending[p]] || owners[pending[p]] === p))) continue;
    const rows = verify(build(owners, pending).snapshot(), owners, pending);
    totals.configurations++;
    if (rows.some(p => p.state === "Deadlocked")) totals.withDeadlock++;
    for (const row of rows) {
      checkAction(owners, pending, row);
      if (row.state === "Ready") {
        for (const r of row.held) checkAction(owners, pending, row, r);
      }
    }
  }
}
assert.equal(totals.configurations, 8021);
console.log("All configurations and transitions matched.", totals);
