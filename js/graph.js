"use strict";

// Arrange alternating vertices around a ring. Rotate the resource order so
// the common P1 → R2 → P2 ... → R1 → P1 example follows the perimeter.
function drawGraph(svg, view, zoom) {
  const { nodes, edges } = view.graph;
  const people = nodes.filter(n => n.type === "process");
  const items = nodes.filter(n => n.type === "resource");
  if (items.length > 1) items.push(items.shift());
  const order = [];
  for (let i = 0; i < Math.max(people.length, items.length); i++) {
    if (people[i]) order.push(people[i]);
    if (items[i]) order.push(items[i]);
  }

  const width = Math.max(500, nodes.length * 66);
  const height = Math.max(300, nodes.length * 45);
  const locations = new Map();
  order.forEach((node, index) => {
    const angle = Math.PI + index * 2 * Math.PI / order.length;
    const single = order.length === 1;
    locations.set(node.id, {
      x: width / 2 + (single ? 0 : width / 2 - 61) * Math.cos(angle),
      y: height / 2 + (single ? 0 : height / 2 - 48) * Math.sin(angle),
      round: node.type === "process"
    });
  });

  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.style.width = svg.style.height = zoom * 100 + "%";
  const descriptions = edges.map(e => e.from + " to " + e.to + (e.inCycle ? " in cycle" : ""));
  svg.setAttribute("aria-label", `Allocation graph. Nodes: ${order.map(n => n.id).join(", ") || "none"}. Directed edges: ${descriptions.join(", ") || "none"}.`);

  function add(parent, name, attrs, text) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    parent.append(element);
    return element;
  }

  const defs = add(svg, "defs", {});
  for (const kind of ["allocation", "request", "deadlocked"]) {
    const marker = add(defs, "marker", {
      id: "arrow-" + kind, viewBox: "0 0 12 12", refX: 11, refY: 6,
      markerWidth: 12, markerHeight: 12, markerUnits: "userSpaceOnUse", orient: "auto"
    });
    add(marker, "path", { d: "M0 0 12 6 0 12 3 6Z", fill: "var(--" + kind + ")" });
  }

  for (const edge of edges) {
    const a = locations.get(edge.from);
    const b = locations.get(edge.to);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const dx = (b.x - a.x) / length;
    const dy = (b.y - a.y) / length;
    // Clip at the circle or square boundary so every arrowhead stays visible.
    const gap = point => (point.round ? 27 : 24 / Math.max(Math.abs(dx), Math.abs(dy))) + 5;
    const kind = edge.inCycle ? "deadlocked" : edge.type;
    add(svg, "line", {
      x1: a.x + dx * gap(a), y1: a.y + dy * gap(a),
      x2: b.x - dx * gap(b), y2: b.y - dy * gap(b),
      stroke: `var(--${kind})`, "stroke-width": 2.3,
      "stroke-dasharray": edge.type === "request" ? "7 5" : "none",
      "marker-end": `url(#arrow-${kind})`, "data-from": edge.from, "data-to": edge.to
    });
  }

  for (const node of order) {
    const { x, y, round } = locations.get(node.id);
    const row = round ? view.processes.find(p => p.id === node.id) : view.resources.find(r => r.id === node.id);
    const state = round ? row.state : row.owner ? "Allocated" : "Available";
    const color = node.inCycle ? "deadlocked" : state === "Waiting" ? "request" :
      state === "Available" ? "free" : "allocation";
    const group = add(svg, "g", { transform: `translate(${x} ${y})`, "data-id": node.id,
      style: `color:var(--${color})` });
    add(group, "title", {}, `${node.id} · ${state}${row.pending ? " for " + row.pending : ""}${row.owner ? " to " + row.owner : ""}`);
    function shape(extra, fill, stroke) {
      const size = 24 + extra;
      const attrs = round ? { r: 27 + extra } : { x: -size, y: -size, width: size * 2, height: size * 2, rx: 6 };
      add(group, round ? "circle" : "rect", { ...attrs, fill, stroke: "currentColor", "stroke-width": stroke });
    }
    if (node.inCycle) shape(4, "none", 1);
    shape(0, "color-mix(in srgb, currentColor 15%, #10151d)", 2);
    add(group, "text", { "text-anchor": "middle", y: 6, fill: "currentColor",
      "font-size": node.id.length > 3 ? 13 : 18, "font-weight": 650 }, node.id);
    if (state === "Waiting" || state === "Available") {
      // Edges run inside the ellipse. Put the waiting clock on its outer side
      // so it cannot cover an incoming allocation or an outgoing request.
      const angle = Math.atan2(y - height / 2, x - width / 2);
      const bx = round ? 28 * Math.cos(angle) : 20;
      const by = round ? 28 * Math.sin(angle) : -20;
      const badge = add(group, "g", { transform: `translate(${bx} ${by})` });
      add(badge, "circle", { r: 9, fill: "currentColor", stroke: "#10151d", "stroke-width": 2 });
      add(badge, "path", { d: state === "Waiting" ? "M0 -4V0L3 2" : "M-4 0L-1 3 4 -3",
        stroke: "#10151d", fill: "none", "stroke-width": 1.8 });
    }
  }
}
