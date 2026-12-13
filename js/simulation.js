"use strict";

function createSimulation() {
  const processes = new Map();
  const resources = new Map();
  const events = [];
  let nextProcess = 1;
  let nextResource = 1;
  let graph = analyzeDeadlocks(processes, resources);
  let cycleSources = new Set();

  function log(type, message) {
    events.push({ sequence: events.length + 1, type, message });
  }

  function check(manual = false) {
    graph = analyzeDeadlocks(processes, resources);
    const sources = new Set(graph.edges.filter(e => e.inCycle).map(e => e.from));
    // The same cycle can be entered at different vertices. Compare membership
    // rather than printed paths. An intact cycle cannot change its own edges.
    const changed = sources.size !== cycleSources.size ||
      [...sources].some(id => !cycleSources.has(id));
    cycleSources = sources;
    if (manual || changed) {
      const label = manual ? "Manual check" : "Automatic check";
      const paths = graph.cycles.map(path => path.join(" → "));
      log("detection", paths.length
        ? `${label} found deadlock: ${paths.join(" | ")}.`
        : `${label} found no deadlock.`);
    }
  }

  function validateId(id, prefix, records) {
    if (typeof id !== "string" || id[0] !== prefix ||
        !/^[1-9][0-9]*$/.test(id.slice(1)) || !Number.isSafeInteger(Number(id.slice(1)))) {
      throw new Error(`Use an ID such as ${prefix}1 with a positive integer.`);
    }
    if (records.has(id)) throw new Error(`${id} already exists.`);
  }

  function addProcess(id = "P" + nextProcess) {
    validateId(id, "P", processes);
    processes.set(id, { terminated: false });
    while (processes.has("P" + nextProcess)) nextProcess++;
    log("creation", `Created process ${id}.`);
    check();
    return id;
  }

  function addResource(id = "R" + nextResource) {
    validateId(id, "R", resources);
    resources.set(id, { owner: null, queue: [] });
    while (resources.has("R" + nextResource)) nextResource++;
    log("creation", `Created resource ${id}.`);
    check();
    return id;
  }

  function activeProcess(pid) {
    const process = processes.get(pid);
    if (!process) throw new Error("Unknown process.");
    if (process.terminated) throw new Error(`${pid} has terminated.`);
    return process;
  }

  function validateAction(pid, rid) {
    activeProcess(pid);
    const resource = resources.get(rid);
    if (!resource) throw new Error("Unknown resource.");
    for (const [id, item] of resources) {
      if (item.queue.includes(pid)) throw new Error(`${pid} is already waiting for ${id}.`);
    }
    return resource;
  }

  function grant(pid, rid, resource) {
    resource.owner = pid;
    log("allocation", `Allocated ${rid} to ${pid}.`);
  }

  function request(pid, rid) {
    const resource = validateAction(pid, rid);
    if (resource.owner === pid) throw new Error(`${pid} already owns ${rid}.`);
    log("request", `${pid} requested ${rid}.`);
    if (resource.owner === null) {
      grant(pid, rid, resource);
    } else {
      resource.queue.push(pid);
      log("waiting", `${pid} is waiting for ${rid}, held by ${resource.owner}.`);
    }
    check();
  }

  // Both voluntary release and external termination use the same FIFO handoff.
  function handoff(rid, resource) {
    log("release", `${resource.owner} released ${rid}.`);
    resource.owner = null;
    if (resource.queue.length) grant(resource.queue.shift(), rid, resource);
  }

  function release(pid, rid) {
    const resource = validateAction(pid, rid);
    if (resource.owner !== pid) throw new Error(`${pid} does not own ${rid}.`);
    handoff(rid, resource);
    check();
  }

  function terminate(pid) {
    const process = activeProcess(pid);
    process.terminated = true;
    log("termination", `Terminated ${pid}.`);
    // Remove the victim's pending request before handing off any holdings.
    for (const [rid, resource] of resources) {
      const index = resource.queue.indexOf(pid);
      if (index !== -1) {
        resource.queue.splice(index, 1);
        log("cancellation", `Cancelled ${pid}'s request for ${rid}.`);
      }
    }
    for (const [rid, resource] of resources) {
      if (resource.owner === pid) handoff(rid, resource);
    }
    check();
  }

  function recover(pid) {
    activeProcess(pid);
    if (!cycleSources.has(pid)) throw new Error(`${pid} is not deadlocked.`);
    log("recovery", `Breaking a cycle by terminating ${pid}.`);
    terminate(pid);
  }

  function detect() {
    check(true);
    return structuredClone(graph.cycles);
  }

  function reset() {
    processes.clear();
    resources.clear();
    events.length = 0;
    nextProcess = nextResource = 1;
    cycleSources.clear();
    check();
  }

  function snapshot() {
    // Build the display records from ownership and queues in one pass.
    const rows = new Map();
    for (const [id, process] of processes) {
      rows.set(id, { id, held: [], pending: null, state: process.terminated ? "Terminated" : "Ready" });
    }
    const resourceRows = [];
    let allocated = 0;
    for (const [id, { owner, queue }] of resources) {
      resourceRows.push({ id, owner, queue: [...queue] });
      if (owner !== null) {
        rows.get(owner).held.push(id);
        allocated++;
      }
      for (const pid of queue) {
        const row = rows.get(pid);
        row.pending = id;
        row.state = cycleSources.has(pid) ? "Deadlocked" : "Waiting";
      }
    }

    const processRows = [...rows.values()];
    const count = state => processRows.filter(row => row.state === state).length;
    const stats = {
      active: processes.size - count("Terminated"),
      ready: count("Ready"),
      waiting: count("Waiting"),
      deadlocked: count("Deadlocked"),
      resources: resources.size,
      available: resources.size - allocated,
      allocated,
      hasDeadlock: graph.cycles.length > 0
    };
    return {
      processes: processRows, resources: resourceRows, stats,
      graph: structuredClone(graph), events: structuredClone(events)
    };
  }

  return { addProcess, addResource, request, release, terminate, recover, detect, reset, snapshot };
}
