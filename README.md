# Interactive Deadlock Simulator

Umm Al-Qura University, CS3608 Operating Systems, Assignment 2

**Extract the entire source ZIP, then open [index.html](index.html) in a modern browser.** No installation, build, server, account or internet connection is needed. Keep the folders together. Reloading starts a fresh example and discards the previous run.

The simulator shows how processes acquire resources, wait and sometimes form a circular dependency. It uses local HTML, CSS, JavaScript and SVG. The central question is whether a process on a waiting path can still make progress.

## Two guides inside the simulator

Select **Guide** in the top right. Playback pauses while you explore.

- **Interactive tour** highlights the seven dashboard regions — playback bar, counters, controls, graph, tables, event log and Coffman conditions. It opens automatically on a first visit; once finished or skipped it stays hidden until the site data is cleared. Choose **Start tour** to replay it, then **Next** or **Back**. Click the step number to jump to a region. The left and right arrow keys also navigate. Press **Esc** or the close button to exit. The tour leaves your processes, resources and history unchanged.
- **Illustrated PDF** has **View PDF** and **Download PDF**. The built-in reader shows the five pages rendered from the [original PDF](docs/visual-guide.pdf). Use the page arrows and zoom. Page 1 maps the seven regions; pages 2–5 picture and explain every button, sign, table column, log line and condition tag. **Text & GIF** opens the [accessible text version and 20-second replay](docs/visual-guide.html).

Keep the entire `docs/visuals` folder with the simulator. Its page images and encoded PDF allow offline viewing and saving even when a browser restricts local file downloads.

## One-minute demonstration

1. The opening scenario is at step 5 of 6. P1 holds R1 and waits for R2. P2 holds R2 and waits for R3. P3 owns R3 and can still act. The counters show **2 waiting, 0 deadlocked**.
2. Choose **Next Step**. P3 requests R1. Trace **P1 → R2 → P2 → R3 → P3 → R1 → P1**. The counters change to **0 waiting, 3 deadlocked**. All three are blocked, and the dashboard counts cycle members separately.
3. Choose **Detect Deadlock** to rerun the same check and record its result without changing ownership. Automatic detection already runs after each model change.
4. Select P1 and choose **Recover · Terminate P1**. P3 receives R1 and becomes Ready. P2 still waits for R3. The cycle is gone, although one process is still waiting.
5. Select P3 and R3, then choose **Release**. P2 receives R3. Both surviving processes are Ready.

## Controls and examples

- **Scenario** replaces the current run. The circular arrow restarts the selected scenario with its initial processes and resources. **Next Step** executes one command. **Auto Play** advances every 1.4 seconds. **Pause** and **Guide** stop the timer without discarding progress.
- **Reset** starts an empty run. Use **Add process** and **Add resource**. Select IDs in the menus or tables to request, release or terminate. A manual model edit stops playback and switches to Custom.
- **Graph** uses circles for processes and squares for resources. A solid blue arrow R → P denotes ownership. A dashed amber arrow P → R denotes a pending request. Red arrows and double outlines mark cycles, with the closed paths printed below. Zoom and Fit adjust the view.
- **Tables and log** show holdings, pending requests and FIFO order. Terminated rows remain for inspection but disappear from the active count and graph. The numbered log records individual changes. One command can generate several events.

| Scenario | Steps | What to predict |
| --- | ---: | --- |
| Normal execution | 4 | Both resources finish free. |
| Resource contention | 4 | P2 waits for R1. P1 can release it, so no cycle forms. |
| Two-process deadlock | 4 | P1 and P2 each request the other's resource. |
| Three-process deadlock | 6 | The last request closes the ring in the opening example. |
| Two independent deadlocks | 8 | Recovering P1 breaks only the P1/P2 cycle. P3 and P4 stay deadlocked. |
| Deadlock recovery | 7 | The first waiter gets R1 even though it is outside the cycle. |

### Why queue order matters

In **Deadlock recovery**, pause after step 5. P1 owns R1 and requests R2. P2 owns R2 and requests R1. P3 requested R1 before P2 did.

| Point | R1 owner | R1 queue, oldest first | Process states |
| --- | --- | --- | --- |
| Step 5 | P1 | P3, P2 | P1 and P2 Deadlocked, P3 Waiting |
| Step 6, recover P1 | P3 | P2 | P1 Terminated, P3 Ready, P2 Waiting |
| Step 7, release R1 | P2 | Empty | P1 Terminated, P2 and P3 Ready |

The loop is **P1 → R2 → P2 → R1 → P1**. Starting at P3 leads into that loop, but the path never returns to P3. Giving R1 directly to P2 on recovery would violate first-in, first-out (FIFO) order.

## Model and correctness

Each resource has one instance. Its record contains one owner or `null` and a FIFO queue. A Ready process may hold several resources. A request for a free resource succeeds immediately. Otherwise the process joins the queue and cannot issue another request or release a holding. The engine rejects duplicate IDs, self-requests, duplicate pending requests, non-owner releases and actions by terminated processes.

A voluntary release transfers ownership to the first waiter, if any. External termination first cancels the victim's pending request, then releases every holding through the same transfer routine. Recovery requires a cycle member. Termination removes that member's edges at the cost of losing the process. Detection runs again after all transfers.

The process table derives its simplified states from termination, cycle membership and queue membership. These states omit CPU scheduling.

- **Ready** can act. **Waiting** has a pending request outside a cycle. **Deadlocked** belongs to a cycle. **Terminated** has no holdings or pending requests.
- Active = Ready + Waiting + Deadlocked. Queued requests = Waiting + Deadlocked.
- Total resources = Available + Allocated. A free resource has no waiters after a command.

### Coffman conditions

| Condition | How to interpret it |
| --- | --- |
| Mutual exclusion | Fixed. Only one process can own a resource. |
| Hold and wait | Observed when a queued process already holds a resource. |
| No preemption | Fixed. The model cannot take a holding from a live process. External termination ends that process. |
| Circular wait | Observed when the detector finds a directed cycle. |

The first three can hold before the last request in the opening example. With one instance per resource and blocked owners unable to release normally, every member of a cycle waits on another member. This proves deadlock here. With interchangeable instances, another owner might release a usable instance.

### Detection algorithm

`analyzeDeadlocks` builds a directed Resource Allocation Graph (RAG). Each process has at most one pending request and each resource has at most one owner. Every vertex therefore has at most one outgoing edge. A successor map is enough for iterative depth-first search (DFS).

1. Start from every unvisited vertex, including disconnected components. An unseen vertex is white.
2. Record each vertex's index in the current path in `position`. Those vertices are gray. Follow the successor.
3. Reaching a gray vertex closes a cycle. Copy the path from its saved index and append the repeated vertex. This excludes any preceding waiters. A missing successor or a black vertex ends the walk without a new cycle.
4. Mark the entire path black in `finished`. Continue with the next unseen vertex. Distinct cycles cannot overlap under the one-successor rule. A member's only outgoing edge belongs to its cycle.

For **V** active process and resource vertices and **E** allocation and request edges, the graph and DFS use **O(V + E) time and space**. DFS bookkeeping alone uses O(V) space. Each vertex is finished once, and the cycle segments copied are disjoint. Scanning retained terminated records, copying event history and drawing the interface are additional costs.

## Source map

The browser loads the four classic scripts in order with `defer`. There are no imported modules, fetched scenario files or external libraries.

| Files | Responsibility |
| --- | --- |
| [index.html](index.html), [styles.css](styles.css) | Dashboard, controls, responsive layout and guide. |
| [js/deadlock.js](js/deadlock.js) | Pure graph construction, DFS, closed paths and membership flags. |
| [js/simulation.js](js/simulation.js) | Private process and resource maps, validation, queue transfers, recovery, event history and snapshots. |
| [js/graph.js](js/graph.js) | SVG shapes, arrows, badges and cycle highlighting. |
| [js/app.js](js/app.js) | Presets, playback timer, manual actions, selection hints and rendering. |
| [js/guide.js](js/guide.js) | In-app tour, keyboard navigation, page reader and offline PDF download. |
| [tests/test.html](tests/test.html), [tests/tests.js](tests/tests.js) | Browser runner for the engine and SVG checks. |
| [tests/audit.js](tests/audit.js) | Optional independent audit using Node.js built-in assertions. |

To follow one request in the code, start at `edit` or `runStep` in `app.js`. Both call `request` in the engine. It validates, grants or queues, then calls `check`. The detector produces the graph. Finally `render` takes one `snapshot()` and updates the dashboard. The engine and detector have no DOM dependencies.

## Tests and verification

Open [tests/test.html](tests/test.html) directly. The first line should read **24/24 passed**. Reload to repeat. For the optional terminal checks, run these commands from the project root in a POSIX shell with Node.js available.

```sh
cat js/deadlock.js js/simulation.js tests/tests.js | node
cat js/deadlock.js js/simulation.js tests/audit.js | node
```

Final checks on 10 December 2026 used offline Chrome 158 and Node.js 25.7.0.

| Check | Observed result |
| --- | --- |
| Local browser tests | 24/24 passed, including 22 engine tests and 2 SVG tests. |
| Engine alone in Node.js | The same 22 engine tests passed. |
| Dashboard in offline Chrome | All 33 preset steps matched engine snapshots. No external requests, failed loads or uncaught page errors were observed. |
| Independent reachability audit | All 8,021 configurations and 42,092 follow-up actions matched. |

The browser replay also checked keyboard activation, guide dismissal, the seven selection hints, pause, reset during playback, automatic completion, manual FIFO transfer and recovery with another cycle remaining. Automated replay used a temporary QA script. The browser test page contains the 24 regression tests only.

The separate audit collapses P → R → owner into a process dependency and computes reachability with Warshall's algorithm. A positive-length path back to the same process identifies a cycle member. This checks DFS by a different method. For four processes and three resources, 2,532 of 8,021 valid ownership and pending-request assignments contained a cycle. Separate runs checked 5,256 recoveries, 26,828 other terminations and 10,008 voluntary releases. The audit fixes queue order per graph. The engine suite separately checks all six orders of three waiters.

## Limits

This is a discrete teaching model. It omits CPU scheduling, multiple instances, timeouts, avoidance and automatic victim selection. Larger graphs can have crossing lines and small labels. Use zoom or consult the tables. The browser needs modern features such as `structuredClone` and native dialogs. Other browsers, screen readers and physical touch devices were not tested. The finite audit does not cover every possible simulation history.
