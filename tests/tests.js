"use strict";

(function runTests() {
  const results = [];
  let failures = 0;

  function test(name, run) {
    try {
      run();
      results.push("PASS  " + name);
    } catch (error) {
      failures++;
      results.push("FAIL  " + name + "\n" + error.message);
    }
  }

  function equal(actual, expected) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  }

  function rejects(sim, command, pattern) {
    const before = sim.snapshot();
    let message = "";
    try { command(); } catch (error) { message = error.message; }
    if (!pattern.test(message)) throw new Error("Unexpected validation result: " + message);
    equal(sim.snapshot(), before);
  }

  function setup(processes, resources) {
    const sim = createSimulation();
    for (let i = 0; i < processes; i++) sim.addProcess();
    for (let i = 0; i < resources; i++) sim.addResource();
    return sim;
  }

  function ring(sim, ids) {
    for (const i of ids) sim.request("P" + i, "R" + i);
    ids.forEach((i, index) => sim.request("P" + i, "R" + ids[(index + 1) % ids.length]));
  }

  const states = sim => sim.snapshot().processes.map(p => p.state);

  test("Empty simulation", () => {
    const view = createSimulation().snapshot();
    equal(view.graph, { nodes: [], edges: [], cycles: [] });
    equal(view.stats, { active: 0, ready: 0, waiting: 0, deadlocked: 0,
      resources: 0, available: 0, allocated: 0, hasDeadlock: false });
  });

  test("Ready process and available resource are isolated vertices", () => {
    const view = setup(1, 1).snapshot();
    equal(view.processes, [{ id: "P1", held: [], pending: null, state: "Ready" }]);
    equal(view.resources, [{ id: "R1", owner: null, queue: [] }]);
    equal(view.graph.nodes.map(n => n.id), ["P1", "R1"]);
    equal(view.graph.edges, []);
    equal(view.stats.available, 1);
  });

  test("Immediate allocation, multiple holdings and voluntary release", () => {
    const s = setup(1, 2);
    s.request("P1", "R1");
    s.request("P1", "R2");
    equal(s.snapshot().processes[0].held, ["R1", "R2"]);
    s.release("P1", "R1");
    equal(s.snapshot().resources.map(r => r.owner), [null, "P1"]);
    equal(s.snapshot().processes[0].held, ["R2"]);
  });

  test("Contention produces directed request and allocation edges without a cycle", () => {
    const s = setup(2, 1);
    s.request("P1", "R1");
    s.request("P2", "R1");
    equal(states(s), ["Ready", "Waiting"]);
    equal(s.snapshot().graph.edges, [
      { from: "R1", to: "P1", type: "allocation", inCycle: false },
      { from: "P2", to: "R1", type: "request", inCycle: false }
    ]);
    equal(s.snapshot().graph.cycles, []);
  });

  test("An acyclic chain can contain hold and wait", () => {
    const s = setup(3, 2);
    s.request("P2", "R1");
    s.request("P3", "R2");
    s.request("P1", "R1");
    s.request("P2", "R2");
    equal(states(s), ["Waiting", "Waiting", "Ready"]);
    equal(s.detect(), []);
  });

  test("Release automatically serves waiters in request order, independent of ID", () => {
    const s = setup(3, 1);
    for (const pid of ["P1", "P3", "P2"]) s.request(pid, "R1");
    equal(s.snapshot().resources[0].queue, ["P3", "P2"]);
    s.release("P1", "R1");
    equal(s.snapshot().resources[0], { id: "R1", owner: "P3", queue: ["P2"] });
    equal(states(s), ["Ready", "Waiting", "Ready"]);
    s.release("P3", "R1");
    equal(s.snapshot().resources[0], { id: "R1", owner: "P2", queue: [] });
    equal(s.snapshot().processes[1].pending, null);
  });

  test("Two-process cycle is detected automatically and confirmed manually", () => {
    const s = setup(2, 2);
    ring(s, [1, 2]);
    const before = s.snapshot();
    equal(before.graph.cycles, [["P1", "R2", "P2", "R1", "P1"]]);
    equal(before.graph.edges.filter(e => e.inCycle).length, 4);
    equal(states(s), ["Deadlocked", "Deadlocked"]);
    equal(before.events.at(-1).type, "detection");
    equal(s.detect(), before.graph.cycles);
    equal(s.snapshot().resources, before.resources);
    equal(s.snapshot().events.length, before.events.length + 1);
  });

  test("Three-process cycle has the correct closed path", () => {
    const s = setup(3, 3);
    ring(s, [1, 2, 3]);
    equal(s.snapshot().graph.cycles, [["P1", "R2", "P2", "R3", "P3", "R1", "P1"]]);
    equal(s.snapshot().stats.deadlocked, 3);
  });

  test("Recovery in one component preserves a second independent deadlock", () => {
    const s = setup(4, 4);
    ring(s, [1, 2]);
    ring(s, [3, 4]);
    equal(s.snapshot().graph.cycles.length, 2);
    s.recover("P1");
    equal(states(s), ["Terminated", "Ready", "Deadlocked", "Deadlocked"]);
    equal(s.snapshot().graph.cycles, [["P3", "R4", "P4", "R3", "P3"]]);
    equal(s.snapshot().stats.hasDeadlock, true);
    equal(s.snapshot().events.at(-1).message.includes("P3"), true);
  });

  test("DFS starting outside a cycle excludes its prefix and respects FIFO on recovery", () => {
    const s = setup(3, 2);
    s.request("P2", "R1");
    s.request("P3", "R2");
    s.request("P1", "R1");
    s.request("P2", "R2");
    s.request("P3", "R1");
    const view = s.snapshot();
    equal(view.graph.cycles, [["R1", "P2", "R2", "P3", "R1"]]);
    equal(view.graph.nodes.filter(n => !n.inCycle).map(n => n.id), ["P1"]);
    equal(view.graph.edges.filter(e => !e.inCycle).map(e => e.from), ["P1"]);
    equal(view.stats, { active: 3, ready: 0, waiting: 1, deadlocked: 2,
      resources: 2, available: 0, allocated: 2, hasDeadlock: true });
    rejects(s, () => s.recover("P1"), /not deadlocked/);
    s.recover("P2");
    equal(states(s), ["Ready", "Terminated", "Waiting"]);
    equal(s.snapshot().resources[0], { id: "R1", owner: "P1", queue: ["P3"] });
    equal(s.snapshot().stats.hasDeadlock, false);
    equal(s.snapshot().stats.active, 2);
  });

  test("Recovery removes the pending request and transfers every holding", () => {
    const s = setup(3, 3);
    s.request("P1", "R3");
    s.request("P3", "R3");
    ring(s, [1, 2]);
    s.recover("P1");
    const view = s.snapshot();
    equal(view.resources.map(r => r.owner), ["P2", "P2", "P3"]);
    equal(view.resources.map(r => r.queue), [[], [], []]);
    equal(view.processes[0], { id: "P1", held: [], pending: null, state: "Terminated" });
    equal(view.graph.nodes.some(n => n.id === "P1"), false);
    equal(view.graph.edges.some(e => e.from === "P1" || e.to === "P1"), false);
    equal(view.events.some(e => e.type === "recovery"), true);
  });

  test("Terminating a waiter preserves the order of surviving waiters", () => {
    const s = setup(4, 1);
    for (const p of ["P1", "P2", "P3", "P4"]) s.request(p, "R1");
    s.terminate("P3");
    equal(s.snapshot().resources[0].queue, ["P2", "P4"]);
    s.terminate("P1");
    equal(s.snapshot().resources[0], { id: "R1", owner: "P2", queue: ["P4"] });
  });

  test("Malformed, duplicate, unknown and retired IDs are rejected without mutation", () => {
    const s = setup(1, 1);
    for (const id of [null, 2, "P0", "P01", "P-1", "R2", "P1 "]) {
      rejects(s, () => s.addProcess(id), /ID/);
    }
    rejects(s, () => s.addResource("P2"), /ID/);
    rejects(s, () => s.addResource("R1"), /already exists/);
    rejects(s, () => s.request("P9", "R1"), /Unknown process/);
    rejects(s, () => s.request("P1", "R9"), /Unknown resource/);
    s.terminate("P1");
    rejects(s, () => s.addProcess("P1"), /already exists/);
    rejects(s, () => s.request("P1", "R1"), /terminated/);
    rejects(s, () => s.terminate("P1"), /terminated/);
  });

  test("Duplicate requests, blocked actions and non-owner releases are rejected", () => {
    const s = setup(2, 3);
    s.request("P1", "R1");
    s.request("P2", "R2");
    rejects(s, () => s.request("P1", "R1"), /already owns/);
    rejects(s, () => s.release("P1", "R2"), /does not own/);
    s.request("P1", "R2");
    rejects(s, () => s.request("P1", "R2"), /waiting/);
    rejects(s, () => s.request("P1", "R3"), /waiting/);
    rejects(s, () => s.release("P1", "R1"), /waiting/);
    s.request("P2", "R1");
    rejects(s, () => s.release("P2", "R2"), /waiting/);
  });

  test("Log entries are ordered and snapshots cannot mutate the engine", () => {
    const s = setup(2, 1);
    s.request("P1", "R1");
    s.request("P2", "R1");
    const view = s.snapshot();
    equal(view.events.map(e => e.type), ["creation", "creation", "creation",
      "request", "allocation", "request", "waiting"]);
    equal(view.events.map(e => e.sequence), [1, 2, 3, 4, 5, 6, 7]);
    view.resources[0].queue.pop();
    view.events[0].type = "changed";
    view.graph.edges.length = 0;
    equal(s.snapshot().resources[0].queue, ["P2"]);
    equal(s.snapshot().events[0].type, "creation");
    equal(s.snapshot().graph.edges.length, 2);
  });

  test("Reset clears cycles, ownership, events, queues and ID counters", () => {
    const s = setup(2, 2);
    ring(s, [1, 2]);
    s.reset();
    equal(s.snapshot(), createSimulation().snapshot());
    equal(s.addProcess(), "P1");
    equal(s.addResource(), "R1");
    equal(s.snapshot().events[0].sequence, 1);
  });

  test("A cycle owner's extra resource and a two-hop waiting chain stay outside the cycle", () => {
    const s = setup(4, 4);
    s.request("P3", "R1");
    s.request("P2", "R2");
    s.request("P1", "R2");
    s.request("P2", "R1");
    ring(s, [3, 4]);
    const graph = s.snapshot().graph;
    equal(states(s), ["Waiting", "Waiting", "Deadlocked", "Deadlocked"]);
    equal(graph.nodes.filter(n => n.inCycle).map(n => n.id), ["P3", "P4", "R3", "R4"]);
  });

  test("A queue head can terminate while blocked and pass its own holdings to a waiter", () => {
    const s = setup(4, 2);
    s.request("P1", "R1");
    s.request("P2", "R2");
    s.request("P4", "R2");
    s.request("P2", "R1");
    s.request("P3", "R1");
    s.terminate("P2");
    equal(s.snapshot().resources, [
      { id: "R1", owner: "P1", queue: ["P3"] },
      { id: "R2", owner: "P4", queue: [] }
    ]);
    s.release("P1", "R1");
    equal(s.snapshot().resources[0].owner, "P3");
    equal(states(s), ["Ready", "Terminated", "Ready", "Ready"]);
  });

  test("FIFO survives recovery with waiters on both sides of the victim", () => {
    const s = setup(5, 2);
    s.request("P1", "R1");
    s.request("P2", "R2");
    for (const pid of ["P5", "P1", "P3"]) s.request(pid, "R2");
    for (const pid of ["P4", "P2"]) s.request(pid, "R1");
    s.recover("P1");
    equal(s.snapshot().resources, [
      { id: "R1", owner: "P4", queue: ["P2"] },
      { id: "R2", owner: "P2", queue: ["P5", "P3"] }
    ]);
    equal(states(s), ["Terminated", "Waiting", "Waiting", "Ready", "Waiting"]);
    s.release("P4", "R1");
    s.release("P2", "R2");
    equal(s.snapshot().resources[1], { id: "R2", owner: "P5", queue: ["P3"] });
    equal(s.snapshot().stats.waiting, 1);
  });

  test("Three independent cycles can be resolved in a different order", () => {
    const s = setup(7, 7);
    ring(s, [1, 2]);
    ring(s, [3, 4, 5]);
    ring(s, [6, 7]);
    equal(s.snapshot().graph.cycles.length, 3);
    s.terminate("P4");
    equal(s.snapshot().stats.deadlocked, 4);
    equal(s.snapshot().stats.waiting, 1);
    s.recover("P7");
    equal(s.detect(), [["P1", "R2", "P2", "R1", "P1"]]);
    s.recover("P1");
    equal(s.snapshot().stats.hasDeadlock, false);
    equal(s.snapshot().stats.waiting, 1);
    equal(s.snapshot().stats.active, 4);
  });

  test("Removing the last owner frees every resource and leaves no process edges", () => {
    const s = setup(1, 2);
    s.request("P1", "R1");
    s.request("P1", "R2");
    s.terminate("P1");
    equal(s.snapshot().stats.available, 2);
    equal(s.snapshot().graph.edges, []);
    equal(s.snapshot().stats.active, 0);
    equal(s.addProcess(), "P2");
    s.request("P2", "R1");
    equal(s.snapshot().resources[0].owner, "P2");
  });

  test("All six arrival orders preserve FIFO after termination of the owner", () => {
    for (const order of ["234", "243", "324", "342", "423", "432"]) {
      const s = setup(4, 1);
      s.request("P1", "R1");
      for (const id of order) s.request("P" + id, "R1");
      s.terminate("P1");
      for (const id of order) {
        equal(s.snapshot().resources[0].owner, "P" + id);
        s.release("P" + id, "R1");
      }
      equal(s.snapshot().stats.available, 1);
    }
  });

  if (typeof document !== "undefined") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

    test("SVG waiting badge clears the allocation arrowhead", () => {
      const s = setup(3, 3);
      s.request("P1", "R2");
      s.request("P2", "R1");
      s.request("P1", "R1");
      drawGraph(svg, s.snapshot(), 1);
      const line = svg.querySelector('line[data-to="P1"]');
      const process = svg.querySelector('g[data-id="P1"]');
      const badge = process.querySelector("g");
      const center = process.transform.baseVal.getItem(0).matrix;
      const offset = badge.transform.baseVal.getItem(0).matrix;
      const dx = Number(line.getAttribute("x2")) - center.e - offset.e;
      const dy = Number(line.getAttribute("y2")) - center.f - offset.f;
      equal(Math.hypot(dx, dy) > 10, true);
    });

    test("SVG cycle styling excludes indirect waiters and clears after recovery", () => {
      const s = setup(3, 2);
      ring(s, [1, 2]);
      s.request("P3", "R1");
      drawGraph(svg, s.snapshot(), 1);
      equal(svg.querySelectorAll('line[marker-end="url(#arrow-deadlocked)"]').length, 4);
      equal(svg.querySelector('line[data-from="P3"]').getAttribute("marker-end"), "url(#arrow-request)");
      equal(svg.querySelector('line[data-from="P3"]').getAttribute("stroke-dasharray"), "7 5");
      s.recover("P1");
      drawGraph(svg, s.snapshot(), 1);
      equal(svg.querySelectorAll('line[marker-end="url(#arrow-deadlocked)"]').length, 0);
      equal(svg.querySelectorAll('[data-id="P1"]').length, 0);
      equal(svg.querySelector('line[data-from="R1"]').getAttribute("data-to"), "P2");
      s.reset();
      drawGraph(svg, s.snapshot(), 1);
      equal(svg.querySelectorAll("line, g[data-id]").length, 0);
    });
  }

  const report = [`${results.length - failures}/${results.length} passed`, ...results].join("\n");
  if (typeof document !== "undefined") document.getElementById("results").textContent = report;
  console.log(report);
  if (failures) throw new Error(`${failures} tests failed`);
})();
