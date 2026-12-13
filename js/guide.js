"use strict";

// The tour reads the paused dashboard. It never issues simulation commands.
(function setupGuides() {
  const menu = $("help");
  const tour = $("tour");
  const reader = $("reader");
  const card = $("tourCard");
  const highlight = $("highlight");
  const seenKey = "deadlock-simulator.tourSeen";
  let steps, current, originalScroll;
  let page = 1;

  // Browsers can ignore the download attribute on file:// links. Load a
  // packaged data URL once so students can save the same PDF without a server.
  const pdfAsset = document.createElement("script");
  pdfAsset.src = "docs/visuals/guide-download.js";
  pdfAsset.onload = () => {
    for (const link of document.querySelectorAll(".download")) link.href = guidePdfUrl;
  };

  function openGuides() {
    if (!pdfAsset.isConnected) document.head.append(pdfAsset);
    pause();
    renderPlayback();
    menu.showModal();
  }
  $("guide").onclick = openGuides;
  $("closeHelp").onclick = () => menu.close();

  // One step per screen region, ordered top to bottom and left to right.
  // Numbers and examples still come from the paused run.
  function tourSteps() {
    const { graph, stats } = view;
    const cycles = graph.cycles.length;
    const steps = [
      [".toolbar", "Playback bar", "Choose one of six worked examples, restart it, then move forward with Next Step or run Auto Play (one command every 1.4 seconds). The progress bar tracks the script; Reset clears everything for a custom run."],
      ["#stats", "Live counters", "Six counters summarise the run. Available plus Allocated always equals Total resources. Waiting queues outside a cycle; Deadlocked counts cycle members only — zero Available alone proves nothing. " +
        `Right now: ${stats.active} active, ${stats.waiting} waiting, ${stats.deadlocked} deadlocked.`],
      [".controls", "Controls", "Add processes and resources, then pick a pair to Request or Release. Terminate Process is the external recovery that breaks a cycle, and Detect Deadlock runs a manual check. The hint below the buttons explains why one is disabled."],
      [".graph", "Resource Allocation Graph", "Circles are processes, squares are resources. Solid arrows point to owners; dashed arrows point to requested resources. A red cycle marks the deadlock — use the corner buttons to zoom out, zoom in and fit the graph. " +
        (cycles ? `${cycles} cycle${cycles === 1 ? " is" : "s are"} marked right now.` : "No cycle is marked right now.")],
      ["aside", "Process and resource tables", "Held and Request show what each process owns and needs. Owner and the FIFO queue show who holds a resource and who gets it next — first in, first out. Click any ID to select it in Controls."],
      [".lower section:first-child", "Event Log", "Every request, allocation, wait, release, detection and recovery is recorded as a numbered event. Toggle Newest first / Oldest first to replay how a dependency chain formed."],
      [".lower section:last-child", "Coffman Conditions", "Deadlock needs all four conditions at once. Mutual exclusion and No preemption are fixed rules here; Hold and wait and Circular wait are evaluated live — a detected circular wait is the proof."]
    ];
    return steps.filter(([selector]) => document.querySelector(selector).getClientRects().length);
  }

  function showStep(index) {
    current = index;
    const [, title, description] = steps[index];
    $("stepLabel").textContent = `Step ${index + 1} of ${steps.length}`;
    $("jumpStep").value = index;
    $("tourTitle").textContent = title;
    $("tourText").textContent = description;
    $("tourBack").disabled = index === 0;
    $("tourNext").innerHTML = index === steps.length - 1 ? "Finish" + icon("check") : "Next" + icon("forward");
    if (!index && document.activeElement === $("tourBack")) $("tourNext").focus();
    card.scrollTop = 0;
    positionTour();
  }

  // Prefer a side panel. On narrow screens scroll the target into the space
  // above or below the card. The transparent cutout leaves the actual UI visible.
  function positionTour() {
    if (!tour.open) return;
    const target = document.querySelector(steps[current][0]);
    const w = tour.clientWidth, h = tour.clientHeight;
    const pad = 12, gap = 20;
    const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
    let rect = target.getBoundingClientRect();
    const right = w - rect.right, left = rect.left;
    const side = Math.max(left, right) >= 318 + gap + pad;
    card.style.width = Math.min(372, side ? Math.max(left, right) - gap - pad : w - 2 * pad) + "px";
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let x, y;

    if (side) {
      if (rect.top < pad || rect.bottom > h - pad) target.scrollIntoView({ block: "center" });
      rect = target.getBoundingClientRect();
      x = right >= left ? rect.right + gap : rect.left - gap - cw;
      y = clamp(rect.top + (rect.height - ch) / 2, pad, h - ch - pad);
    } else {
      // Near the bottom of the document, place the card above the highlight.
      const above = rect.top >= ch + gap + pad &&
        (rect.bottom + gap + ch > h - pad || rect.top > h / 2);
      const low = above ? pad + ch + gap : pad;
      const high = above ? h - pad : h - ch - gap - pad;
      const offset = clamp(rect.top, low, high - rect.height);
      window.scrollBy(0, Math.round(rect.top - offset));
      rect = target.getBoundingClientRect();
      x = clamp(rect.left + (rect.width - cw) / 2, pad, w - cw - pad);
      y = rect.bottom + gap + ch <= h - pad + 1
        ? rect.bottom + gap : Math.max(pad, rect.top - gap - ch);
      if (rect.top < y + ch && rect.bottom > y) {
        y = rect.top < h - rect.bottom ? h - ch - pad : pad;
      }
    }

    const top = Math.max(4, rect.top - 5, !side && y < rect.top ? y + ch + 8 : 0);
    const bottom = Math.min(h - 4, rect.bottom + 5, !side && y >= rect.top ? y - 8 : h);
    const start = Math.max(4, rect.left - 5);
    Object.assign(highlight.style, {
      left: start + "px", top: top + "px",
      width: Math.min(w - 4, rect.right + 5) - start + "px",
      height: Math.max(1, bottom - top) + "px"
    });
    card.style.left = x + "px";
    card.style.top = y + "px";
  }

  function startTour() {
    pause();
    renderPlayback();
    if (menu.open) menu.close();
    originalScroll = window.scrollY;
    steps = tourSteps();
    $("jumpStep").replaceChildren(...steps.map(([, title], i) => new Option(`${i+1}. ${title}`, i)));
    tour.showModal();
    showStep(0);
  }
  function endTour() {
    tour.close();
    // Finishing, skipping or exiting the tour stops the automatic replay
    // until the site data is cleared.
    try { localStorage.setItem(seenKey, "yes"); } catch {}
    window.scrollTo(0, originalScroll);
    $("guide").focus({ preventScroll: true });
  }
  function nextStep() {
    if (current === steps.length - 1) endTour();
    else showStep(current + 1);
  }
  $("startTour").onclick = startTour;
  $("tourMenu").onclick = () => { endTour(); openGuides(); };
  $("closeTour").onclick = endTour;
  $("tourNext").onclick = nextStep;
  $("tourBack").onclick = () => showStep(current - 1);
  $("jumpStep").onchange = event => showStep(Number(event.target.value));
  tour.oncancel = event => { event.preventDefault(); endTour(); };
  tour.onkeydown = event => {
    if (event.target === $("jumpStep")) return;
    if (event.key === "ArrowRight") nextStep();
    if (event.key === "ArrowLeft" && current > 0) showStep(current - 1);
  };
  window.addEventListener("resize", positionTour);

  // These eight offline images are rendered directly from the downloadable PDF.
  // They also work when the browser has no built-in PDF viewer.
  const pages = ["Dashboard overview", "Playback bar & counters", "Controls & graph", "Tables & event log", "Coffman conditions"];
  function showPage(number) {
    page = number;
    $("guidePage").src = `docs/visuals/pages/guide-${page}.png`;
    $("guidePage").alt = pages[page - 1] + ". Use Text & GIF for a full text version.";
    $("pageNumber").textContent = `Page ${page} of ${pages.length}`;
    $("prevPage").disabled = page === 1;
    $("nextPage").disabled = page === pages.length;
    if (document.activeElement === $("prevPage") && page === 1) $("nextPage").focus();
    if (document.activeElement === $("nextPage") && page === pages.length) $("prevPage").focus();
    $("pageViewport").scrollTo(0, 0);
  }
  function setPageZoom(large) {
    $("pageViewport").classList.toggle("zoomed", large);
    $("pageZoom").innerHTML = large ? icon("fit") + "Fit page" : icon("plus") + "Zoom in";
  }
  $("viewPdf").onclick = () => {
    menu.close();
    setPageZoom(false);
    showPage(1);
    reader.showModal();
  };
  $("pageZoom").onclick = () => setPageZoom(!$("pageViewport").classList.contains("zoomed"));
  $("prevPage").onclick = () => showPage(page - 1);
  $("nextPage").onclick = () => showPage(page + 1);
  $("backToGuides").onclick = () => { reader.close(); openGuides(); };
  $("closeReader").onclick = () => reader.close();
  reader.onkeydown = event => {
    if (event.target === $("pageViewport") && event.target.classList.contains("zoomed")) return;
    if (event.key === "ArrowRight" && page < pages.length) showPage(page + 1);
    if (event.key === "ArrowLeft" && page > 1) showPage(page - 1);
  };

  if (location.hash === "#tour") {
    startTour();
    // Reload should reopen the normal dashboard after this one-time preview.
    history.replaceState(null, "", location.href.split("#")[0]);
  } else {
    // First visit: walk through the seven regions automatically. Later
    // visits skip it because endTour has already recorded seenKey. The
    // ?notour parameter suppresses the tour for screenshots and demos.
    let seen = false;
    try { seen = Boolean(localStorage.getItem(seenKey)); } catch {}
    if (!seen && !new URLSearchParams(location.search).has("notour")) startTour();
  }
})();
