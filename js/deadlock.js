"use strict";

// Every vertex has at most one successor: a pending request or a single owner.
// This lets us follow a DFS branch iteratively without a recursive call stack.
function analyzeDeadlocks(processes, resources) {
  const nodes = [];
  const edges = [];
  const successor = new Map();

  function addEdge(from, to, type) {
    successor.set(from, to);
    edges.push({ from, to, type });
  }

  for (const [id, process] of processes) {
    if (!process.terminated) nodes.push({ id, type: "process" });
  }
  for (const [id, resource] of resources) {
    nodes.push({ id, type: "resource" });
    if (resource.owner !== null) addEdge(id, resource.owner, "allocation");
    for (const waiter of resource.queue) addEdge(waiter, id, "request");
  }

  const cycles = [];
  const members = new Set();
  const finished = new Set(); // Black. Unseen vertices are white.

  for (const { id } of nodes) {
    if (finished.has(id)) continue;
    const path = [];
    const position = new Map(); // Gray vertices and their indices in this path.
    let current = id;

    while (current !== undefined && !finished.has(current)) {
      if (position.has(current)) {
        // Discard any prefix that leads into the cycle, then close the path.
        const cycle = path.slice(position.get(current));
        for (const vertex of cycle) members.add(vertex);
        cycles.push([...cycle, current]);
        break;
      }
      position.set(current, path.length);
      path.push(current);
      current = successor.get(current);
    }
    for (const vertex of path) finished.add(vertex);
  }

  for (const node of nodes) node.inCycle = members.has(node.id);
  // A cycle member's only outgoing edge must be the one on its cycle.
  for (const edge of edges) edge.inCycle = members.has(edge.from);
  return { nodes, edges, cycles };
}
