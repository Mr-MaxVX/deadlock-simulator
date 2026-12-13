# Deadlock Simulator

Umm Al-Qura University — CS3608 Operating Systems, Assignment 2

Interactive web app that visualizes how processes acquire resources, wait, and
deadlock — with a live Resource Allocation Graph, detection and recovery.

**Live demo:** https://mr-maxvx.github.io/deadlock-simulator/

## Run it

Open `index.html` in any modern browser. No installation, server or internet
needed — keep all files together.

## Features

- **Resource Allocation Graph** — circle = process, square = resource.
  Solid arrow = allocation, dashed = request, red ring = deadlock cycle.
- **Six scenarios** — from normal execution to two independent deadlocks,
  played step-by-step or automatically.
- **Live detection** — a DFS cycle check runs after every change; the four
  Coffman conditions are tracked live with state tags.
- **Recovery** — terminate a cycle member and watch FIFO handoffs.
- **Guides** — a 7-step interactive tour (auto-starts on first visit) plus a
  5-page illustrated PDF feature reference. Press **Guide**, top right.
- **Event log & tables** — every action numbered, color-coded, and inspectable.

## Files

| Path | Responsibility |
| --- | --- |
| `index.html`, `styles.css` | Dashboard, controls, layout |
| `js/simulation.js` | Engine: processes, resources, queues, recovery |
| `js/deadlock.js` | DFS cycle detection |
| `js/graph.js` | SVG graph rendering |
| `js/app.js` | Scenarios, playback, UI wiring |
| `js/guide.js` | Interactive tour + PDF reader |
| `docs/` | Illustrated PDF guide (source + images) |
| `tests/` | Browser test page + Node audit script |

## Tests

Open `tests/test.html` — it should read **24/24 passed**.
Or in a POSIX shell:

```sh
cat js/deadlock.js js/simulation.js tests/tests.js | node
```

## Notes

Teaching model: single resource instances, no CPU scheduling or avoidance.
Reloading the page resets the run.
