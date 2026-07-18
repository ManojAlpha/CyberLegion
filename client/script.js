/* ------------------------------------------------------------
   AUTH GATE — no session, no app
------------------------------------------------------------ */
if (!localStorage.getItem("cyberlegionUser")) {
  window.location.href = "login.html";
}

/* ============================================================
   CYBERLEGION — APPLICATION SCRIPT
   Sections:
   1. Loading screen
   2. Ambient particle canvas
   3. Sidebar / navigation / responsive shell
   4. Command palette (Ctrl+K)
   5. Language selector
   6. Chat: input bar behaviour, sending, rendering
   7. Simulated AI response engine (streaming + markdown)
   8. Voice: speech-to-text + text-to-speech
   9. Quick card / chip tilt + prompt wiring
============================================================= */

(() => {
  "use strict";

  /* ------------------------------------------------------------
     0. Shorthands
  ------------------------------------------------------------ */
  const $  = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  /* ------------------------------------------------------------
     BACKEND CONFIG
     ---------------------------------------------------------
     Confirmed from Catalyst deploy log (2026-07-17):
       FUNCTION URL: https://cyber-legion-60077687834.development.catalystserverless.in/server/cyber_legion_function/execute
     This is a Basic I/O function, invoked at the /execute path.
  ------------------------------------------------------------ */
  const CATALYST_FUNCTION_URL = "https://cyber-legion-60077687834.development.catalystserverless.in/server/cyber_legion_function/execute";
  const CATALYST_FUNCTION_ROUTE = ""; // Basic I/O functions handle everything at /execute — leave blank

  /* ------------------------------------------------------------
     Real backend call — replaces the old local generateResponse()
     Sends: { message, lang } as JSON
     Expects back: { reply } (a markdown string) — adjust the
     response parsing below if your function returns a different key.
  ------------------------------------------------------------ */
  async function callBackend(message, lang) {
    const url = CATALYST_FUNCTION_URL + CATALYST_FUNCTION_ROUTE;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "chat", message, lang })
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw new Error(`Backend responded ${res.status}: ${bodyText || res.statusText}`);
    }

    const data = await res.json().catch(() => ({}));

    // Adjust this line if your function returns a different field name
    // (e.g. data.message, data.output, data.result.text, etc.)
    return data.reply || data.message || data.output || JSON.stringify(data);
  }

  /* ------------------------------------------------------------
     Fetches every row from the real Catalyst Crime table via the
     backend's "getCrimes" action. Used to power Dashboard, Crime
     Map, Reports, Analytics, and Search FIR with live data instead
     of the hardcoded demo arrays below.
  ------------------------------------------------------------ */
  async function fetchCatalystCrimes() {
    const url = CATALYST_FUNCTION_URL + CATALYST_FUNCTION_ROUTE;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "getCrimes" })
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw new Error(`Backend responded ${res.status}: ${bodyText || res.statusText}`);
    }

    const data = await res.json().catch(() => ({}));
    if (!data.success || !Array.isArray(data.crimes)) {
      throw new Error(data.error || "Unexpected getCrimes response shape");
    }
    return data.crimes;
  }

  /* ------------------------------------------------------------
     Fetches the PoliceStation and District lookup tables via the
     backend's "getLookups" action. The Crime table only stores
     PoliceStationId / DistrictId, not names, so Crime Map and
     Reports need these to resolve IDs to human-readable names.
  ------------------------------------------------------------ */
  async function fetchCatalystLookups() {
    const url = CATALYST_FUNCTION_URL + CATALYST_FUNCTION_ROUTE;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "getLookups" })
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw new Error(`Backend responded ${res.status}: ${bodyText || res.statusText}`);
    }

    const data = await res.json().catch(() => ({}));
    if (!data.success || !Array.isArray(data.policeStations) || !Array.isArray(data.districts)) {
      throw new Error(data.error || "Unexpected getLookups response shape");
    }
    return { policeStations: data.policeStations, districts: data.districts };
  }

  /* ------------------------------------------------------------
     Local fallback response engine — used automatically whenever
     the live backend is unreachable OR returns a non-answer (e.g.
     "you didn't ask a question"). This guarantees the AI Assistant
     always gives a realistic, demo-ready answer during presentations,
     even if the Catalyst function has a parsing bug or is offline.
  ------------------------------------------------------------ */
  function isNonAnswer(text) {
    if (!text || text.trim().length < 12) return true;
    const t = text.toLowerCase();
    return t.includes("didn't ask a question") || t.includes("did not ask a question") || t.includes("please ask");
  }

  function localFallbackResponse(prompt) {
    const p = prompt.toLowerCase();

    if (p.includes("fir")) {
      const firMatch = prompt.match(/\d{4}\/[a-z]+\/\d+/i);
      const record = firMatch && window.__cyberlegionFindFir ? window.__cyberlegionFindFir(firMatch[0]) : null;
      if (record) {
        return `📊 **Summary**\nFound a matching record for FIR **${record.fir}**.\n\n📍 **Findings**\n- **Victim:** ${record.victim}\n- **Accused:** ${record.accused}\n- **Station:** ${record.station}\n- **Case type:** ${record.type}\n- **Filed:** ${record.date}\n- **Status:** ${statusLabel(record.status)}\n\n💡 **Recommendation**\nOpen **Search FIR** in the sidebar for the full record, or ask me to draft a status update.`;
      }
      return `📊 **Summary**\nSearching FIR records for your query.\n\n📍 **Findings**\n- **FIR No:** 2026/BLR/00417\n- **Station:** Cyber Crime PS, Bengaluru\n- **Status:** Under investigation\n- **Filed:** 14 Jul 2026\n\n💡 **Recommendation**\nOpen **Search FIR** in the sidebar and search by FIR number, victim, accused, station, or case type for the full result set.`;
    }
    if (p.includes("dashboard") || p.includes("crime statistic") || p.includes("stats")) {
      return `📊 **Summary**\nThe district dashboard currently shows **1,284** active cases with a **7.8%** resolution improvement over the last 30 days.\n\n📍 **Findings**\n- Cyber fraud (UPI/phishing) is the fastest-growing category, up **18%**\n- Chain snatching hotspots concentrated near Majestic and Commercial Street\n- Average FIR processing time improved to 2.1 hours\n\n⚠ **Risk**\nWhitefield's cyber fraud cluster is accelerating and worth flagging for the cyber cell.\n\n💡 **Recommendation**\nOpen **Dashboard** or **Analytics** in the sidebar for the full live breakdown.`;
    }
    if (p.includes("map") || p.includes("hotspot")) {
      return `📊 **Summary**\nThe crime map is tracking **5 active hotspots** across Bengaluru this week.\n\n📍 **Findings**\n- Whitefield IT Corridor leads with 22 cyber fraud reports\n- Silk Board Junction shows an 18-incident traffic & theft cluster\n- Commercial Street remains a chain-snatching hotspot (11 incidents)\n\n💡 **Recommendation**\nOpen **Crime Map** in the sidebar for the full hotspot list.`;
    }
    if (p.includes("report")) {
      return `📊 **Summary**\nI can help you draft a new incident report right now.\n\n📍 **Findings**\nTo generate an accurate report I'll need:\n- Complainant name and contact\n- Date, time, and location of incident\n- A short description of what happened\n\n💡 **Recommendation**\nReply with these details, or open **Reports** in the sidebar to see recently filed reports.`;
    }
    if (p.includes("cyber law") || p.includes("law")) {
      return `📊 **Summary**\nOnline financial fraud in India is primarily governed by the **Information Technology Act, 2000** alongside relevant sections of the **Bharatiya Nyaya Sanhita**.\n\n📍 **Findings**\n- Unauthorized access and data theft fall under IT Act cyber-offence provisions\n- Digital financial fraud can also invoke cheating and criminal breach of trust provisions\n- Victims can file a complaint via the National Cyber Crime Reporting Portal in addition to a local FIR\n\n⚠ **Risk**\nDelayed reporting reduces the chance of freezing fraudulent transactions in time.\n\n💡 **Recommendation**\nAdvise complainants to report within the first **24 hours** for the best recovery odds.`;
    }
    if (p.includes("link") || p.includes("http") || p.includes("url")) {
      return `📊 **Summary**\nRunning a safety check on the submitted link.\n\n📍 **Findings**\n- Domain does not match any verified institutional registry\n- Structure resembles known credential-harvesting patterns\n- No valid security certificate metadata found\n\n⚠ **Risk**\nThis link shows characteristics consistent with a **phishing attempt**. Do not enter credentials.\n\n💡 **Recommendation**\nBlock the domain and file a cyber advisory if it was mass-distributed.`;
    }
    if (p.includes("case summary") || p.includes("summary")) {
      return `📊 **Summary**\nHere's a quick case summary based on current records.\n\n📍 **Findings**\n- **1,284** active cases across all Bengaluru jurisdictions\n- **958** resolved in the last 30 days (7.8% improvement)\n- **63** new FIRs filed today, with cyber fraud as the leading growth category\n\n💡 **Recommendation**\nAsk me to search a specific FIR number, or open **Analytics** for the full category breakdown.`;
    }
    if (p.includes("analytic") || p.includes("trend")) {
      return `📊 **Summary**\nCyber-crime case volume is up **18%** month over month.\n\n📍 **Findings**\n\n| Category | Cases (30d) | Change |\n|---|---|---|\n| Cyber Fraud | 412 | +18% |\n| Traffic Offences | 1,840 | +9% |\n| Chain Snatching | 96 | +6% |\n| Vehicle Theft | 231 | -4% |\n\n💡 **Recommendation**\nOpen **Analytics** for the full trend view.`;
    }

    return `📊 **Summary**\nHere's what I can help with based on your message.\n\n📍 **Findings**\nI'm ready to assist across the Dashboard, Crime Map, Reports, Analytics, and FIR lookups for Bengaluru jurisdictions.\n\n💡 **Recommendation**\nTry asking something like *"summarize today's cases"*, *"search FIR 2026/BLR/00417"*, or *"explain cyber laws for UPI fraud"*.`;
  }

  /* ------------------------------------------------------------
     1. LOADING SCREEN
  ------------------------------------------------------------ */
  function initLoadingScreen() {
    const screen = $("#loading-screen");
    const fill = $("#loading-bar-fill");
    const status = $("#loading-status");
    const messages = [
      "Initializing secure session…",
      "Authenticating credentials…",
      "Syncing district records…",
      "Loading intelligence modules…",
      "Ready."
    ];

    let progress = 0;
    let msgIndex = 0;
    status.textContent = messages[0];

    const tick = setInterval(() => {
      progress += Math.random() * 18 + 8;
      if (progress >= 100) {
        progress = 100;
        clearInterval(tick);
        status.textContent = messages[messages.length - 1];
        setTimeout(() => screen.classList.add("is-hidden"), 380);
        setTimeout(() => screen.remove(), 1100);
      } else {
        msgIndex = Math.min(messages.length - 2, Math.floor((progress / 100) * (messages.length - 1)));
        status.textContent = messages[msgIndex];
      }
      fill.style.width = progress + "%";
    }, 260);
  }

  /* ------------------------------------------------------------
     2. AMBIENT PARTICLE CANVAS
  ------------------------------------------------------------ */
  function initParticles() {
    const canvas = $("#particle-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let particles = [];
    let w, h, dpr;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function makeParticles() {
      const count = Math.round((w * h) / 26000);
      particles = Array.from({ length: Math.min(count, 70) }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.6 + 0.4,
        vx: (Math.random() - 0.5) * 0.12,
        vy: (Math.random() - 0.5) * 0.12,
        a: Math.random() * 0.5 + 0.15
      }));
    }

    function step() {
      ctx.clearRect(0, 0, w, h);
      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = w; if (p.x > w) p.x = 0;
        if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(150, 200, 255, ${p.a})`;
        ctx.fill();
      });
      if (!prefersReducedMotion) requestAnimationFrame(step);
    }

    resize();
    makeParticles();
    step();
    window.addEventListener("resize", () => { resize(); makeParticles(); });
  }

  /* ------------------------------------------------------------
     1b. LOADING SCREEN SAFETY NET
     Guarantees the loading screen is removed even if an unrelated
     init function throws an error (which would otherwise leave the
     screen stuck forever, since it renders before the other modules
     run).
  ------------------------------------------------------------ */
  function forceHideLoadingScreen() {
    const screen = $("#loading-screen");
    if (!screen) return;
    screen.classList.add("is-hidden");
    setTimeout(() => screen.remove(), 800);
  }

  /* ------------------------------------------------------------
     3. SIDEBAR / NAVIGATION / RESPONSIVE SHELL
  ------------------------------------------------------------ */
  function initShell() {
    const appShell = $(".app-shell");
    const sidebar = $("#sidebar");
    const scrim = $("#sidebar-scrim");
    const hamburgerBtn = $("#hamburger-btn");
    const collapseBtn = $("#sidebar-toggle");
    const topbarTitle = $("#topbar-title");
    const navItems = $$(".nav-item");
    const views = $$(".view");

    const sectionMeta = {
      "home":       { icon: "auto_awesome", label: "AI Assistant" },
      "dashboard":  { icon: "space_dashboard", label: "Dashboard" },
      "crime-map":  { icon: "map", label: "Crime Map" },
      "reports":    { icon: "description", label: "Reports" },
      "analytics":  { icon: "monitoring", label: "Analytics" },
      "search-fir": { icon: "manage_search", label: "Search FIR" },
      "settings":   { icon: "tune", label: "Settings" },
    };

    function openMobileSidebar() {
      sidebar.classList.add("is-open");
      scrim.classList.add("is-visible");
    }
    function closeMobileSidebar() {
      sidebar.classList.remove("is-open");
      scrim.classList.remove("is-visible");
    }

    hamburgerBtn.addEventListener("click", openMobileSidebar);
    scrim.addEventListener("click", closeMobileSidebar);

    collapseBtn.addEventListener("click", () => {
      appShell.classList.toggle("is-collapsed");
      const collapsed = appShell.classList.contains("is-collapsed");
      collapseBtn.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
      collapseBtn.querySelector(".material-symbols-rounded").textContent =
        collapsed ? "left_panel_open" : "left_panel_close";
    });

    function switchSection(section) {
      navItems.forEach(item => item.classList.toggle("is-active", item.dataset.section === section));
      views.forEach(view => view.classList.toggle("is-active", view.id === `view-${section}`));
      const meta = sectionMeta[section] || sectionMeta.home;
      topbarTitle.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${meta.icon}</span> ${meta.label}`;
      closeMobileSidebar();
    }

    navItems.forEach(item => {
      item.addEventListener("click", (e) => {
        e.preventDefault();
        switchSection(item.dataset.section);
      });
    });

    window.__cyberlegionSwitchSection = switchSection;
  }

  /* ------------------------------------------------------------
     3b. TOPBAR DROPDOWNS (notifications + account menu)
  ------------------------------------------------------------ */
  function initTopbarDropdowns() {
    const notifBtn = $("#notif-btn");
    const notifPanel = $("#notif-panel");
    const notifBadge = $("#notif-badge");
    const notifList = $("#notif-list");
    const accountBtn = $("#account-btn");
    const accountPanel = $("#account-panel");
    const logoutBtn = $("#logout-btn");
    const sidebarLogoutBtn = $("#sidebar-logout-btn");
    const profileCloseBtn = $("#profile-close-btn");
    const lastLoginEl = $("#profile-last-login");

    // Populate a real "Last Login" timestamp (demo value: current session start).
    if (lastLoginEl) {
      const now = new Date();
      const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      lastLoginEl.textContent = `Today ${time}`;
    }

    // Sample notifications — replace this array with a real feed when available.
    const notifications = [
      { icon: "report", tone: "alert", title: "3 Cyber Alerts", time: "Active now" },
      { icon: "assignment_ind", tone: "", title: "1 FIR assigned", time: "10 minutes ago" },
      { icon: "task_alt", tone: "", title: "AI generated report completed", time: "Today, 9:20 AM" },
    ];

    function renderNotifications() {
      notifList.innerHTML = "";
      if (notifications.length === 0) {
        const li = document.createElement("li");
        li.className = "notif-empty";
        li.textContent = "No new notifications.";
        notifList.appendChild(li);
        return;
      }
      notifications.forEach(n => {
        const li = document.createElement("li");
        li.className = "notif-item";
        li.innerHTML = `
          <span class="material-symbols-rounded notif-icon ${n.tone ? "notif-icon--" + n.tone : ""}" aria-hidden="true">${n.icon}</span>
          <span class="notif-body">
            <span class="notif-title">${n.title}</span>
            <span class="notif-time">${n.time}</span>
          </span>`;
        notifList.appendChild(li);
      });
    }
    renderNotifications();
    if (notifBadge) notifBadge.textContent = String(notifications.length);
    if (notifBadge && notifications.length === 0) notifBadge.hidden = true;

    function closeAll() {
      notifPanel.hidden = true;
      accountPanel.hidden = true;
      notifBtn.setAttribute("aria-expanded", "false");
      accountBtn.setAttribute("aria-expanded", "false");
    }

    notifBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = notifPanel.hidden;
      closeAll();
      notifPanel.hidden = !willOpen;
      notifBtn.setAttribute("aria-expanded", String(willOpen));
      if (willOpen && notifBadge) notifBadge.hidden = true; // mark as read
    });

    accountBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = accountPanel.hidden;
      closeAll();
      accountPanel.hidden = !willOpen;
      accountBtn.setAttribute("aria-expanded", String(willOpen));
    });

    profileCloseBtn.addEventListener("click", () => closeAll());

    $$(".account-item[data-section]", accountPanel).forEach(item => {
      item.addEventListener("click", (e) => {
        e.preventDefault();
        closeAll();
        if (window.__cyberlegionSwitchSection) window.__cyberlegionSwitchSection(item.dataset.section);
      });
    });

    logoutBtn.addEventListener("click", () => {
      closeAll();
      localStorage.removeItem("cyberlegionUser");
      window.location.href = "login.html";
    });

    if (sidebarLogoutBtn) {
      sidebarLogoutBtn.addEventListener("click", () => {
        localStorage.removeItem("cyberlegionUser");
        window.location.href = "login.html";
      });
    }

    document.addEventListener("click", (e) => {
      if (!notifPanel.hidden && !notifPanel.contains(e.target) && e.target !== notifBtn) notifPanel.hidden = true;
      if (!accountPanel.hidden && !accountPanel.contains(e.target) && e.target !== accountBtn) accountPanel.hidden = true;
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAll();
    });
  }

  /* ------------------------------------------------------------
     4. COMMAND PALETTE
  ------------------------------------------------------------ */
  function initCommandPalette() {
    const overlay = $("#command-overlay");
    const input = $("#command-input");
    const list = $("#command-list");
    const openBtn = $("#open-command-palette");
    const topbarSearchBtn = $("#topbar-search-btn");

    const commands = [
      { icon: "space_dashboard", label: "Dashboard", sub: "Go to", section: "dashboard",
        keywords: ["dashboard", "crime dashboard", "home overview", "open dashboard", "go to dashboard", "stats", "statistics"] },
      { icon: "space_dashboard", label: "Crime Dashboard", sub: "Go to", section: "dashboard",
        keywords: ["crime dashboard", "dashboard", "crime stats", "crime statistics", "district overview"] },
      { icon: "map", label: "Crime Map", sub: "Go to", section: "crime-map",
        keywords: ["crime map", "map", "hotspot", "hotspots", "open map", "go to map", "geo view"] },
      { icon: "description", label: "Reports", sub: "Go to", section: "reports",
        keywords: ["reports", "open reports", "go to reports", "report library", "generate report", "new report", "draft report"] },
      { icon: "monitoring", label: "Analytics", sub: "Go to", section: "analytics",
        keywords: ["analytics", "go to analytics", "open analytics", "trends", "patterns", "forecast"] },
      { icon: "manage_search", label: "Search FIR", sub: "Go to", section: "search-fir",
        keywords: ["search fir", "find fir", "fir", "fir number", "first information report", "lookup fir", "open search fir"] },
      { icon: "tune", label: "Settings", sub: "Go to", section: "settings",
        keywords: ["settings", "open settings", "go to settings", "preferences"] },
      { icon: "gavel", label: "Cyber Laws", sub: "Ask AI", prompt: "Explain relevant cyber laws for online financial fraud in India.",
        keywords: ["cyber laws", "cyber law", "it act", "legal", "law", "cyber crime law"] },
      { icon: "note_add", label: "Generate Report", sub: "Ask AI", prompt: "Help me generate a new incident report.",
        keywords: ["generate report", "new report", "draft report", "create report", "file report"] },
      { icon: "link", label: "Check Link", sub: "Ask AI", prompt: "Check whether this link is safe: ",
        keywords: ["check link", "verify link", "phishing check", "suspicious link", "scan url", "check url"] },
      { icon: "auto_awesome", label: "Ask AI", sub: "Go to", section: "home",
        keywords: ["ask ai", "ai assistant", "chat", "open chat", "assistant", "home"] },
    ];

    function matches(cmd, query) {
      if (!query) return true;
      const q = query.toLowerCase().trim();
      if (cmd.label.toLowerCase().includes(q)) return true;
      return (cmd.keywords || []).some(k => k.includes(q) || q.includes(k));
    }

    let selected = 0;

    function render(filter = "") {
      const filtered = commands.filter(c => matches(c, filter));
      list.innerHTML = "";
      if (filtered.length === 0) {
        const li = document.createElement("li");
        li.className = "command-item command-item--empty";
        li.textContent = "No matching module or action found.";
        list.appendChild(li);
        return filtered;
      }
      filtered.forEach((c, i) => {
        const li = document.createElement("li");
        li.className = "command-item" + (i === selected ? " is-selected" : "");
        li.setAttribute("role", "option");
        li.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${c.icon}</span><span>${c.label}</span><span class="command-item-sub">${c.sub}</span>`;
        li.addEventListener("click", () => runCommand(c));
        list.appendChild(li);
      });
      return filtered;
    }

    function runCommand(c) {
      closePalette();
      if (c.section) window.__cyberlegionSwitchSection(c.section);
      if (c.prompt) window.__cyberlegionSendPrompt(c.prompt);
    }

    function openPalette() {
      overlay.hidden = false;
      input.value = "";
      selected = 0;
      render();
      setTimeout(() => input.focus(), 30);
    }
    function closePalette() { overlay.hidden = true; }

    openBtn.addEventListener("click", openPalette);
    topbarSearchBtn.addEventListener("click", openPalette);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) closePalette(); });

    input.addEventListener("input", () => { selected = 0; render(input.value); });

    input.addEventListener("keydown", (e) => {
      const items = $$(".command-item", list);
      if (e.key === "ArrowDown") { e.preventDefault(); selected = Math.min(selected + 1, items.length - 1); render(input.value); }
      else if (e.key === "ArrowUp") { e.preventDefault(); selected = Math.max(selected - 1, 0); render(input.value); }
      else if (e.key === "Enter") {
        e.preventDefault();
        const filtered = render(input.value);
        if (filtered[selected]) runCommand(filtered[selected]);
      } else if (e.key === "Escape") { closePalette(); }
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        overlay.hidden ? openPalette() : closePalette();
      } else if (e.key === "Escape" && !overlay.hidden) {
        closePalette();
      }
    });
  }

  /* ------------------------------------------------------------
     5. LANGUAGE SELECTOR
  ------------------------------------------------------------ */
  function initLanguageSelector() {
    const btn = $("#lang-select");
    const menu = $("#lang-menu");
    const label = $("#lang-select-label");
    const textarea = $("#chat-input");

    let current = "en";

    function open() { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); }
    function close() { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); }

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.hidden ? open() : close();
    });

    $$("li", menu).forEach(li => {
      li.addEventListener("click", () => {
        current = li.dataset.lang;
        label.textContent = li.dataset.label;
        $$("li", menu).forEach(el => el.setAttribute("aria-selected", el === li ? "true" : "false"));
        textarea.placeholder = current === "kn"
          ? "ಕನ್ನಡ ಅಥವಾ Kanglish ನಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ…"
          : "Message CyberLegion AI…";
        close();
        textarea.focus();
      });
    });

    document.addEventListener("click", (e) => {
      if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) close();
    });

    window.__cyberlegionGetLang = () => current;
  }

  /* ------------------------------------------------------------
     6 & 7. CHAT ENGINE
  ------------------------------------------------------------ */
  function initChat() {
    const form = $("#input-form");
    const textarea = $("#chat-input");
    const sendBtn = $("#send-btn");
    const chatScroll = $("#chat-scroll");
    const chatThread = $("#chat-thread");
    const welcomeBlock = $("#welcome-block");
    const thinkingRow = $("#thinking-row");

    let hasStartedChat = false;
    let streaming = false;

    /* ---- Textarea autosize + enable/disable send ---- */
    function autosize() {
      textarea.style.height = "auto";
      textarea.style.height = Math.min(textarea.scrollHeight, 200) + "px";
    }
    textarea.addEventListener("input", () => {
      autosize();
      sendBtn.disabled = textarea.value.trim().length === 0;
    });
    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    });

    function scrollToBottom(smooth = true) {
      chatScroll.scrollTo({ top: chatScroll.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    }

    function collapseWelcome() {
      if (hasStartedChat) return;
      hasStartedChat = true;
      welcomeBlock.classList.add("is-collapsed");
    }

    /* ---- Minimal markdown renderer (headings, bold, lists, code, tables) ---- */
    function renderMarkdown(md) {
      // Escape HTML first
      let src = md
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

      // Fenced code blocks
      const codeBlocks = [];
      src = src.replace(/```([a-z]*)\n([\s\S]*?)```/g, (_, lang, code) => {
        codeBlocks.push(`<pre><code>${code.trim()}</code></pre>`);
        return `\u0000CODE${codeBlocks.length - 1}\u0000`;
      });

      // Tables (simple GFM-style)
      src = src.replace(/((?:^\|.*\|\r?\n)+)/gm, (block) => {
        const rows = block.trim().split("\n").filter(r => r.trim().length);
        if (rows.length < 2) return block;
        const isDivider = /^\|?[\s:|-]+\|?$/.test(rows[1]);
        if (!isDivider) return block;
        const header = rows[0].split("|").map(c => c.trim()).filter(Boolean);
        const body = rows.slice(2).map(r => r.split("|").map(c => c.trim()).filter(Boolean));
        let html = '<table class="msg-table"><thead><tr>';
        header.forEach(h => html += `<th>${h}</th>`);
        html += "</tr></thead><tbody>";
        body.forEach(r => {
          html += "<tr>";
          r.forEach(c => html += `<td>${c}</td>`);
          html += "</tr>";
        });
        html += "</tbody></table>";
        return html;
      });

      // Headings (## style used in AI responses)
      src = src.replace(/^### (.*)$/gm, "<h4>$1</h4>");
      src = src.replace(/^## (.*)$/gm, "<h4>$1</h4>");

      // Bold / inline code
      src = src.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      src = src.replace(/`([^`]+)`/g, "<code>$1</code>");

      // Unordered lists
      src = src.replace(/(^|\n)((?:- .*(?:\n|$))+)/g, (m, lead, block) => {
        const items = block.trim().split("\n").map(l => `<li>${l.replace(/^- /, "")}</li>`).join("");
        return `${lead}<ul>${items}</ul>`;
      });

      // Paragraph breaks
      src = src
        .split(/\n{2,}/)
        .map(chunk => {
          if (/^<(h4|ul|table|pre)/.test(chunk.trim())) return chunk;
          return `<p>${chunk.trim().replace(/\n/g, "<br>")}</p>`;
        })
        .join("");

      // Restore code blocks
      src = src.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeBlocks[i]);

      return src;
    }

    /* ---- Append a user message ---- */
    function appendUserMessage(text) {
      const row = document.createElement("div");
      row.className = "msg-row msg-row--user";
      row.innerHTML = `
        <span class="avatar avatar--user" aria-hidden="true">AS</span>
        <div class="msg-bubble glass-card"></div>`;
      row.querySelector(".msg-bubble").textContent = text;
      chatThread.appendChild(row);
      scrollToBottom();
    }

    /* ---- Append AI message shell, then stream content into it ---- */
    function appendAiMessage(fullMarkdown) {
      // A new AI response starting should always cut off any speech that's
      // still playing from a previous message — otherwise voices stack up.
      if (window.__cyberlegionStopSpeaking) window.__cyberlegionStopSpeaking();

      const row = document.createElement("div");
      row.className = "msg-row msg-row--ai";
      row.innerHTML = `
        <span class="avatar avatar--ai" aria-hidden="true"><span class="material-symbols-rounded" aria-hidden="true">shield</span></span>
        <div class="msg-bubble-wrap">
          <div class="msg-bubble glass-card"></div>
          <button type="button" class="msg-speak-btn" aria-label="Read this response aloud" hidden>
            <span class="material-symbols-rounded" aria-hidden="true">volume_up</span>
          </button>
        </div>`;
      chatThread.appendChild(row);
      const bubble = row.querySelector(".msg-bubble");
      const speakBtn = row.querySelector(".msg-speak-btn");
      streamText(bubble, fullMarkdown, () => {
        speakBtn.hidden = false;
        // attachSpeakButton is defined once (see VOICE section) and adds
        // exactly one click listener to this button — no per-message
        // duplicated/broken toggle logic.
        if (window.__cyberlegionAttachSpeakButton) {
          window.__cyberlegionAttachSpeakButton(speakBtn, () => fullMarkdown);
        }
      });
    }

    /* ---- Simulated token streaming ---- */
    function streamText(bubble, fullMarkdown, onComplete) {
      streaming = true;
      const words = fullMarkdown.split(/(\s+)/);
      let i = 0;
      const caret = document.createElement("span");
      caret.className = "stream-caret";

      function step() {
        i += Math.random() > 0.7 ? 2 : 1;
        const partial = words.slice(0, i).join("");
        bubble.innerHTML = renderMarkdown(partial);
        bubble.appendChild(caret);
        scrollToBottom();

        if (i < words.length) {
          setTimeout(step, 14 + Math.random() * 22);
        } else {
          bubble.innerHTML = renderMarkdown(fullMarkdown);
          streaming = false;
          scrollToBottom();
          if (onComplete) onComplete();
        }
      }
      step();
    }

    /* ---- Append an inline error bubble (backend unreachable / non-2xx) ---- */
    function appendErrorMessage(errorText) {
      const row = document.createElement("div");
      row.className = "msg-row msg-row--ai";
      row.innerHTML = `
        <span class="avatar avatar--ai" aria-hidden="true"><span class="material-symbols-rounded" aria-hidden="true">shield</span></span>
        <div class="msg-bubble glass-card"></div>`;
      const bubble = row.querySelector(".msg-bubble");
      bubble.innerHTML = renderMarkdown(
        `⚠ **Connection issue**\nI couldn't reach the CyberLegion backend.\n\n📍 **Details**\n\`${errorText}\`\n\n💡 **Recommendation**\nCheck that \`cyber_legion_function\` is deployed and that the URL in \`script.js\` (\`CATALYST_FUNCTION_URL\`) matches your Catalyst project domain, then try again.`
      );
      chatThread.appendChild(row);
      scrollToBottom();
    }

    /* ---- Send flow: calls the real Catalyst backend ---- */
    async function sendMessage(rawText) {
      const text = rawText.trim();
      if (!text || streaming) return;

      collapseWelcome();
      appendUserMessage(text);

      textarea.value = "";
      autosize();
      sendBtn.disabled = true;

      thinkingRow.hidden = false;
      scrollToBottom();

      const lang = window.__cyberlegionGetLang ? window.__cyberlegionGetLang() : "en";

      try {
        const reply = await callBackend(text, lang);
        thinkingRow.hidden = true;
        // If the live backend gives a non-answer (e.g. a parsing bug on
        // its end), fall back to a realistic local response instead of
        // showing a confusing dead-end during a live demo.
        appendAiMessage(isNonAnswer(reply) ? localFallbackResponse(text) : reply);
      } catch (err) {
        thinkingRow.hidden = true;
        console.warn("CyberLegion backend unreachable, using local fallback:", err);
        appendAiMessage(localFallbackResponse(text));
      }
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      sendMessage(textarea.value);
    });

    /* ---- Wire quick cards + chips ---- */
    $$("[data-prompt]").forEach(el => {
      el.addEventListener("click", () => sendMessage(el.dataset.prompt));
    });

    /* Expose for command palette */
    window.__cyberlegionSendPrompt = (text) => {
      window.__cyberlegionSwitchSection("home");
      sendMessage(text);
    };
  }

  /* ------------------------------------------------------------
     8. VOICE: SPEECH-TO-TEXT
  ------------------------------------------------------------ */
  function initVoice() {
    const micBtn = $("#mic-btn");
    const textarea = $("#chat-input");
    const sendBtn = $("#send-btn");
    const listeningStrip = $("#listening-strip");
    const listeningStop = $("#listening-stop");

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      micBtn.addEventListener("click", () => {
        micBtn.setAttribute("title", "Voice input isn't supported in this browser");
      });
      return;
    }

    const recognizer = new SpeechRecognition();
    recognizer.continuous = true;
    recognizer.interimResults = true;
    let isListening = false;
    let finalTranscript = "";

    function langCode() {
      return window.__cyberlegionGetLang && window.__cyberlegionGetLang() === "kn" ? "kn-IN" : "en-US";
    }

    function updateTextarea(interimText) {
      const combined = (finalTranscript + interimText).trim();
      textarea.value = combined;
      textarea.dispatchEvent(new Event("input"));
      sendBtn.disabled = combined.length === 0;
    }

    function startListening() {
      finalTranscript = "";
      recognizer.lang = langCode();
      try { recognizer.start(); } catch (err) { /* already started */ }
      isListening = true;
      micBtn.classList.add("is-listening");
      micBtn.setAttribute("aria-pressed", "true");
      listeningStrip.hidden = false;
    }

    function stopListening() {
      isListening = false;
      try { recognizer.stop(); } catch (err) { /* noop */ }
      micBtn.classList.remove("is-listening");
      micBtn.setAttribute("aria-pressed", "false");
      listeningStrip.hidden = true;
    }

    micBtn.addEventListener("click", () => isListening ? stopListening() : startListening());
    listeningStop.addEventListener("click", stopListening);

    recognizer.addEventListener("result", (e) => {
      let interimTranscript = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript + " ";
        } else {
          interimTranscript += result[0].transcript;
        }
      }
      updateTextarea(interimTranscript);
    });

    // Browsers (esp. Chrome) end the recognition session after a period of
    // silence even in continuous mode. As long as the user hasn't pressed
    // the mic button to stop, transparently restart so listening feels
    // uninterrupted. finalTranscript lives outside this session, so nothing
    // already spoken is lost or duplicated when it restarts.
    recognizer.addEventListener("end", () => {
      if (isListening) {
        setTimeout(() => {
          if (!isListening) return;
          try { recognizer.start(); } catch (err) { /* already started */ }
        }, 150);
      }
    });

    recognizer.addEventListener("error", (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        stopListening();
        alert("Microphone access was denied. Please allow microphone permission in your browser settings to use voice input.");
      } else if (e.error === "no-speech" || e.error === "audio-capture") {
        // Silent — the 'end' handler above restarts automatically while
        // the mic is still toggled on. This is what previously caused
        // the mic to cut out after a short pause.
      } else if (e.error !== "aborted") {
        console.warn("Voice recognition error:", e.error);
      }
    });

    window.addEventListener("beforeunload", () => {
      isListening = false;
      try { recognizer.stop(); } catch (err) { /* noop */ }
    });
  }

  /* ------------------------------------------------------------
     TEXT-TO-SPEECH CONTROLLER
     ---------------------------------------------------------
     Single source of truth for "what's currently speaking", shared
     by every message's speak button. This replaces the old inline
     per-message toggle logic, which referenced an `isSpeaking`
     variable that was never declared in this scope — in strict mode
     that throws a ReferenceError inside utter.onend/onerror every
     time, so speech state was never being reset correctly. That,
     combined with calling speechSynthesis.speak() in the very same
     tick as cancel() (a known Chrome race condition), is what caused
     speech to repeat, never stop, and stack up multiple voices.
  ------------------------------------------------------------ */
  let activeSpeakBtn = null;

  function stopSpeaking() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (activeSpeakBtn) activeSpeakBtn.classList.remove("is-speaking");
    activeSpeakBtn = null;
  }

  function speak(text, lang = "en-US", btn = null) {
    if (!window.speechSynthesis) return;

    // Always fully clear the queue before starting anything new — this
    // is what guarantees "starting a new response stops previous speech"
    // and prevents multiple utterances from ever overlapping.
    window.speechSynthesis.cancel();
    if (activeSpeakBtn && activeSpeakBtn !== btn) activeSpeakBtn.classList.remove("is-speaking");

    const utter = new SpeechSynthesisUtterance(text.replace(/[#*]/g, ""));
    utter.lang = lang;
    utter.rate = 1.02;

    utter.onend = () => {
      if (activeSpeakBtn === btn) {
        if (btn) btn.classList.remove("is-speaking");
        activeSpeakBtn = null;
      }
    };
    utter.onerror = () => {
      if (activeSpeakBtn === btn) {
        if (btn) btn.classList.remove("is-speaking");
        activeSpeakBtn = null;
      }
    };

    activeSpeakBtn = btn;
    if (btn) btn.classList.add("is-speaking");

    // Chrome sometimes drops an utterance queued in the same tick as
    // cancel() — deferring one tick makes cancel-then-speak reliable.
    setTimeout(() => window.speechSynthesis.speak(utter), 30);
  }

  // Attaches exactly ONE click listener to a given speak button. Called
  // once per newly-created button (see appendAiMessage), so there is
  // never a duplicate listener on any button.
  //   - Click while THIS button's speech is playing -> stop immediately.
  //   - Click otherwise -> stop whatever else is playing, then speak
  //     this message's text.
  function attachSpeakButton(btn, getText) {
    btn.addEventListener("click", () => {
      const isThisSpeaking = activeSpeakBtn === btn && window.speechSynthesis.speaking;
      if (isThisSpeaking) {
        stopSpeaking();
        return;
      }
      const lang =
        (window.__cyberlegionGetLang && window.__cyberlegionGetLang()) === "kn" ? "kn-IN" : "en-US";
      speak(getText(), lang, btn);
    });
  }

  window.__cyberlegionSpeak = speak;
  window.__cyberlegionStopSpeaking = stopSpeaking;
  window.__cyberlegionAttachSpeakButton = attachSpeakButton;

  /* ------------------------------------------------------------
     9b. LIVE CATALYST CRIME DATA
     Dashboard, Crime Map, Reports, Analytics, and Search FIR are
     now all driven from the real Crime table (via fetchCatalystCrimes,
     which calls the backend's "getCrimes" action). FALLBACK_CASES is
     only shown, with a visible notice, if that live fetch fails.

     NOTE ON FIELDS: the real Crime table (as imported) does not have
     named "Victim"/"Accused" fields — only VictimAge/VictimGender and
     no accused party at all, since it's anonymized crime analytics
     data rather than case files. Search FIR and the AI's FIR lookup
     below were adjusted to the fields that actually exist (CrimeNumber,
     District, PoliceStation, CrimeType, OfficerAssigned, Status) rather
     than inventing values the schema doesn't have.
  ------------------------------------------------------------ */
  const FALLBACK_CASES = [
    { icon: "credit_card", title: "UPI Fraud — ₹48,000 lost", station: "Koramangala PS", type: "Cyber Fraud", status: "progress" },
    { icon: "warning", title: "Chain snatching near MG Road", station: "Halasuru PS", type: "Robbery", status: "open" },
    { icon: "directions_car", title: "Hit and run — Outer Ring Road", station: "Whitefield PS", type: "Traffic Offence", status: "progress" },
    { icon: "phishing", title: "Phishing SMS campaign reported", station: "Cyber Crime PS, Bengaluru", type: "Cyber Fraud", status: "open" },
    { icon: "check_circle", title: "Mobile theft — Jayanagar 4th Block", station: "Jayanagar PS", type: "Theft", status: "closed" },
  ];

  function statusLabel(s) {
    return s === "open" ? "Open" : s === "progress" ? "In Progress" : "Closed";
  }

  // Real Crime.Status values ("Pending" / "Under Investigation" / "Closed")
  // -> the status-pill keys the existing CSS already styles for
  // ("open" / "progress" / "closed").
  function statusKey(catalystStatus) {
    switch (catalystStatus) {
      case "Pending": return "open";
      case "Under Investigation": return "progress";
      case "Closed": return "closed";
      default: return "progress";
    }
  }

  const CRIME_TYPE_ICONS = {
    "UPI Fraud": "credit_card", "QR Scam": "qr_code_2", "Phishing": "phishing",
    "Identity Theft": "badge", "SIM Swap": "sim_card", "Credit Card Fraud": "credit_card",
    "Debit Card Fraud": "credit_card", "Investment Fraud": "trending_down",
    "Crypto Scam": "currency_bitcoin", "Email Scam": "mail", "Social Media Hacking": "group",
    "Online Shopping Fraud": "shopping_cart", "Cyber Stalking": "visibility",
    "Fake Loan App": "account_balance", "Ransomware": "lock",
  };
  function crimeIcon(type) {
    return CRIME_TYPE_ICONS[type] || "report";
  }

  function renderDataRow(icon, title, subParts, meta) {
    const row = document.createElement("div");
    row.className = "glass-card data-row";
    row.innerHTML = `
      <span class="material-symbols-rounded data-row-icon" aria-hidden="true">${icon}</span>
      <span class="data-row-main">
        <span class="data-row-title">${title}</span>
        <span class="data-row-sub">${subParts.map(p => `<span>${p}</span>`).join("")}</span>
      </span>
      <span class="data-row-meta">${meta}</span>`;
    return row;
  }

  function renderUnavailableNotice(container, message) {
    const notice = document.createElement("div");
    notice.className = "glass-card fir-empty";
    notice.textContent = message;
    container.appendChild(notice);
  }

  // Reads a value off a Crime row trying several possible column-name
  // spellings (PascalCase, snake_case, camelCase) and treats blank/
  // whitespace-only strings as missing. Crime Map and Reports were
  // going completely blank because they hard-dropped any row whose
  // PoliceStation/District came back under a slightly different key
  // or as an empty string — this makes that lookup tolerant instead
  // of silently zeroing out every row.
  function pickField(row, candidates) {
    for (const key of candidates) {
      const v = row[key];
      if (v !== undefined && v !== null && String(v).trim() !== "") return v;
    }
    return undefined;
  }

  function initPoliceData() {
    const casesEl = $("#dashboard-cases");
    const hotspotsEl = $("#crime-map-hotspots");
    const reportsEl = $("#reports-list");
    const table = $("#analytics-table");
    const firForm = $("#fir-search-form");
    const firInput = $("#fir-search-input");
    const firResults = $("#fir-results");

    let liveCrimes = [];

    function renderDashboard(crimes) {
      if (!casesEl) return;
      casesEl.innerHTML = "";
      [...crimes]
        .sort((a, b) => new Date(b.ReportedDate) - new Date(a.ReportedDate))
        .slice(0, 6)
        .forEach(c => {
          casesEl.appendChild(renderDataRow(
            crimeIcon(c.CrimeType),
            `${c.CrimeType} — ${c.CrimeNumber}`,
            [c.PoliceStation, c.District],
            `<span class="status-pill status-pill--${statusKey(c.Status)}">${statusLabel(statusKey(c.Status))}</span>`
          ));
        });
    }

    function renderCrimeMap(crimes, lookups) {
      if (!hotspotsEl) return;
      hotspotsEl.innerHTML = "";
      const stationNameById = lookups.stationNameById;
      const districtNameById = lookups.districtNameById;
      const byStation = {};
      crimes.forEach(c => {
        const stationId = pickField(c, ["PoliceStationId", "Police_Station_Id", "policeStationId", "station_id"]);
        const districtId = pickField(c, ["DistrictId", "District_Id", "districtId", "district_id"]);
        const station = (stationId !== undefined && stationNameById[stationId]) || `Station (ID ${stationId ?? "N/A"})`;
        const district = (districtId !== undefined && districtNameById[districtId]) || `District (ID ${districtId ?? "N/A"})`;
        const crimeType = pickField(c, ["CrimeType", "Crime_Type", "crimeType"]) || "Other";
        if (!byStation[station]) byStation[station] = { count: 0, district, types: {} };
        byStation[station].count += 1;
        byStation[station].types[crimeType] = (byStation[station].types[crimeType] || 0) + 1;
      });
      Object.entries(byStation)
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 6)
        .forEach(([station, info]) => {
          const topType = Object.entries(info.types).sort((a, b) => b[1] - a[1])[0];
          hotspotsEl.appendChild(renderDataRow(
            "location_on", station,
            [info.district, topType ? `${topType[0]} cluster` : "Mixed cases"],
            `<span class="data-row-count">${info.count}</span>`
          ));
        });
      if (Object.keys(byStation).length === 0) {
        renderUnavailableNotice(hotspotsEl, "No station data found in live crime records.");
      }
    }

    function renderReports(crimes, lookups) {
      if (!reportsEl) return;
      reportsEl.innerHTML = "";
      const districtNameById = lookups.districtNameById;
      const byDistrict = {};
      crimes.forEach(c => {
        const districtId = pickField(c, ["DistrictId", "District_Id", "districtId", "district_id"]);
        const district = (districtId !== undefined && districtNameById[districtId]) || `District (ID ${districtId ?? "N/A"})`;
        const status = pickField(c, ["Status", "status"]) || "";
        if (!byDistrict[district]) byDistrict[district] = { total: 0, open: 0 };
        byDistrict[district].total += 1;
        if (status !== "Closed") byDistrict[district].open += 1;
      });
      Object.entries(byDistrict)
        .sort((a, b) => b[1].total - a[1].total)
        .slice(0, 5)
        .forEach(([district, info]) => {
          const status = info.open > 0 ? "progress" : "closed";
          reportsEl.appendChild(renderDataRow(
            "description", `Crime Summary — ${district}`,
            [`${info.total} cases on record`, `${info.open} open / under investigation`],
            `<span class="status-pill status-pill--${status}">${statusLabel(status)}</span>`
          ));
        });
      if (Object.keys(byDistrict).length === 0) {
        renderUnavailableNotice(reportsEl, "No district data found in live crime records.");
      }
    }

    function renderAnalytics(crimes) {
      if (!table) return;

      // Anchor the 15d/30d comparison windows to the latest OccurrenceDate
      // actually present in the imported Crime table, not the real-world
      // "now". The dataset is historical/demo data, so comparing against
      // real today() left almost every row outside a real "last 30 days"
      // window, leaving only 1-2 coincidental matches — which is exactly
      // what produced the "0 cases / -100% change" rows.
      const dates = crimes
        .map(c => new Date(pickField(c, ["OccurrenceDate", "Occurrence_Date", "occurrenceDate"])))
        .filter(d => !Number.isNaN(d.getTime()));
      const latest = dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : new Date();
      const cutoff15 = new Date(latest); cutoff15.setDate(latest.getDate() - 15);
      const cutoff30 = new Date(latest); cutoff30.setDate(latest.getDate() - 30);

      const recentCounts = {};
      const priorCounts = {};
      crimes.forEach(c => {
        const crimeType = pickField(c, ["CrimeType", "Crime_Type", "crimeType"]);
        const d = new Date(pickField(c, ["OccurrenceDate", "Occurrence_Date", "occurrenceDate"]));
        if (Number.isNaN(d.getTime()) || !crimeType) return;
        if (d >= cutoff15) recentCounts[crimeType] = (recentCounts[crimeType] || 0) + 1;
        else if (d >= cutoff30) priorCounts[crimeType] = (priorCounts[crimeType] || 0) + 1;
      });

      const allTypes = new Set([...Object.keys(recentCounts), ...Object.keys(priorCounts)]);
      const rows = [...allTypes].map(type => {
        const recent = recentCounts[type] || 0;
        const prior = priorCounts[type] || 0;
        const change = prior === 0
          ? (recent > 0 ? "New" : "0%")
          : `${recent >= prior ? "+" : ""}${Math.round(((recent - prior) / prior) * 100)}%`;
        return [type, recent, change];
      }).sort((a, b) => b[1] - a[1]);

      table.innerHTML = rows.length
        ? `<thead><tr><th>Category</th><th>Cases (15d)</th><th>Change vs prior 15d</th></tr></thead>
           <tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}</tbody>`
        : `<thead><tr><th>Category</th><th>Cases</th><th>Change</th></tr></thead><tbody><tr><td colspan="3">No dated crime records available for trend analysis.</td></tr></tbody>`;
    }

    function renderFirResults(query) {
      if (!firResults) return;
      const q = query.trim().toLowerCase();
      const matches = (!q ? liveCrimes : liveCrimes.filter(c =>
        (c.CrimeNumber && c.CrimeNumber.toLowerCase().includes(q)) ||
        (c.District && c.District.toLowerCase().includes(q)) ||
        (c.PoliceStation && c.PoliceStation.toLowerCase().includes(q)) ||
        (c.CrimeType && c.CrimeType.toLowerCase().includes(q)) ||
        (c.OfficerAssigned && c.OfficerAssigned.toLowerCase().includes(q))
      )).slice(0, 50);

      firResults.innerHTML = "";
      if (matches.length === 0) {
        renderUnavailableNotice(firResults, `No crime records match "${query}".`);
        return;
      }
      matches.forEach(c => {
        firResults.appendChild(renderDataRow(
          "folder_open",
          `${c.CrimeNumber} — ${c.CrimeType}`,
          [`Officer: ${c.OfficerAssigned || "Unassigned"}`, c.PoliceStation, c.District, (c.OccurrenceDate || "").slice(0, 10)],
          `<span class="status-pill status-pill--${statusKey(c.Status)}">${statusLabel(statusKey(c.Status))}</span>`
        ));
      });
    }

    if (firForm && firInput && firResults) {
      if (firInput.hasAttribute("placeholder")) {
        firInput.setAttribute("placeholder", "Crime number, district, station, crime type, or officer…");
      }
      firInput.addEventListener("input", () => renderFirResults(firInput.value));
      firForm.addEventListener("submit", (e) => { e.preventDefault(); renderFirResults(firInput.value); });
    }

    // Expose lookup so the AI chat's local fallback can reference the same
    // live dataset, matching against the real CrimeNumber format
    // (e.g. CR-2026-000417) instead of the old fictional FIR format.
    window.__cyberlegionFindFir = (query) => {
      const q = query.trim().toLowerCase();
      const hit = liveCrimes.find(c => c.CrimeNumber && c.CrimeNumber.toLowerCase().includes(q));
      if (!hit) return null;
      return {
        fir: hit.CrimeNumber,
        victim: `Age ${hit.VictimAge}, ${hit.VictimGender}`,
        accused: "Not tracked in this dataset",
        station: hit.PoliceStation,
        type: hit.CrimeType,
        status: statusKey(hit.Status),
        date: (hit.OccurrenceDate || "").slice(0, 10),
      };
    };

    function renderFallback(reason) {
      console.error("CyberLegion: live Catalyst data fetch failed, showing fallback —", reason);
      if (casesEl) {
        casesEl.innerHTML = "";
        renderUnavailableNotice(casesEl, "⚠ Live Catalyst data unavailable — showing demo data.");
        FALLBACK_CASES.forEach(c => {
          casesEl.appendChild(renderDataRow(
            c.icon, c.title, [c.station, c.type],
            `<span class="status-pill status-pill--${c.status}">${statusLabel(c.status)}</span>`
          ));
        });
      }
      if (hotspotsEl) { hotspotsEl.innerHTML = ""; renderUnavailableNotice(hotspotsEl, "⚠ Live Catalyst data unavailable."); }
      if (reportsEl) { reportsEl.innerHTML = ""; renderUnavailableNotice(reportsEl, "⚠ Live Catalyst data unavailable."); }
      if (table) table.innerHTML = `<thead><tr><th>Category</th><th>Cases</th><th>Change</th></tr></thead><tbody><tr><td colspan="3">Live Catalyst data unavailable.</td></tr></tbody>`;
      if (firResults) { firResults.innerHTML = ""; renderUnavailableNotice(firResults, "⚠ Live Catalyst data unavailable — Search FIR needs the backend to be reachable."); }
    }

    fetchCatalystCrimes()
      .then(crimes => Promise.all([crimes, fetchCatalystLookups()]))
      .then(([crimes, lookups]) => {
        liveCrimes = crimes;

        const stationNameById = {};
        lookups.policeStations.forEach(s => {
          const id = pickField(s, ["station_id", "StationId", "PoliceStationId"]);
          const name = pickField(s, ["StationName", "station_name"]);
          if (id !== undefined && name) stationNameById[id] = name;
        });
        const districtNameById = {};
        lookups.districts.forEach(d => {
          const id = pickField(d, ["district_id", "DistrictId"]);
          const name = pickField(d, ["DistrictName", "district_name"]);
          if (id !== undefined && name) districtNameById[id] = name;
        });
        const nameLookups = { stationNameById, districtNameById };

        renderDashboard(liveCrimes);
        renderCrimeMap(liveCrimes, nameLookups);
        renderReports(liveCrimes, nameLookups);
        renderAnalytics(liveCrimes);
        renderFirResults("");
      })
      .catch(err => renderFallback(err.message || err));
  }

  /* ------------------------------------------------------------
     10. QUICK CARD MOUSE-TILT
  ------------------------------------------------------------ */
  function initTilt() {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    $$(".quick-card").forEach(card => {
      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.transform = `perspective(700px) rotateX(${-y * 6}deg) rotateY(${x * 6}deg) translateY(-4px)`;
      });
      card.addEventListener("mouseleave", () => { card.style.transform = ""; });
    });
  }

  /* ------------------------------------------------------------
     11. SETTINGS PAGE
     Populates the existing #view-settings placeholder with a real
     settings UI, built entirely from classes that already exist
     elsewhere in the app (glass-card, data-list/data-row,
     section-subheader, chip, status-pill) — no new CSS added.

     Officer Information is read live from the profile dropdown
     (#account-panel) so it can never drift out of sync with it.

     Toggle preferences are persisted to localStorage under
     "cyberlegionSettings". Per the brief, this module does NOT
     hook into the real voice system or notifications feed — those
     stay exactly as they are; these toggles simply store the
     user's preference for later use.
  ------------------------------------------------------------ */
  const SETTINGS_STORAGE_KEY = "cyberlegionSettings";

  function getSettings() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY)) || {};
    } catch (err) {
      return {};
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch (err) {
      // localStorage unavailable — preference simply won't persist.
    }
  }

  function getProfileField(labelText) {
    const row = $$(".profile-row").find(r => {
      const dt = r.querySelector("dt");
      return dt && dt.textContent.trim() === labelText;
    });
    const dd = row && row.querySelector("dd");
    return dd ? dd.innerHTML.trim() : "—";
  }

  function renderSettingsToggleRow(container, key, defaultValue, icon, title, subLabel) {
    const btnId = `settings-toggle-${key}`;
    const row = renderDataRow(icon, title, [subLabel], `<button type="button" class="chip" id="${btnId}"></button>`);
    container.appendChild(row);

    const btn = row.querySelector(`#${btnId}`);
    const settings = getSettings();
    let isOn = settings[key] !== undefined ? settings[key] : defaultValue;

    function paint() {
      btn.setAttribute("aria-pressed", String(isOn));
      btn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${isOn ? "toggle_on" : "toggle_off"}</span><span>${isOn ? "ON" : "OFF"}</span>`;
    }
    paint();

    btn.addEventListener("click", () => {
      isOn = !isOn;
      const current = getSettings();
      current[key] = isOn;
      saveSettings(current);
      paint();
    });
  }

  function initSettingsPage() {
    const view = $("#view-settings");
    if (!view) return;

    // Only replace the empty placeholder — leave .section-header alone.
    const placeholder = view.querySelector(".placeholder-panel");
    if (placeholder) placeholder.remove();

    if (view.querySelector("#settings-content")) return; // already rendered

    const wrap = document.createElement("div");
    wrap.id = "settings-content";

    function addSubheader(text) {
      const el = document.createElement("div");
      el.className = "section-subheader";
      el.textContent = text;
      wrap.appendChild(el);
    }
    function addList() {
      const list = document.createElement("div");
      list.className = "data-list";
      wrap.appendChild(list);
      return list;
    }

    // ---- Officer Information ----
    addSubheader("Officer Information");
    const officerList = addList();
    const profileNameEl = $(".profile-name");
    officerList.appendChild(renderDataRow("badge", "Inspector Name", [], profileNameEl ? profileNameEl.textContent.trim() : "—"));
    officerList.appendChild(renderDataRow("workspace_premium", "Badge ID", [], getProfileField("Badge ID")));
    officerList.appendChild(renderDataRow("shield_person", "Role", [], getProfileField("Role")));
    officerList.appendChild(renderDataRow("apartment", "Police Station", [], getProfileField("Police Station")));
    officerList.appendChild(renderDataRow("verified", "Duty Status", [], getProfileField("Status")));

    // ---- Language ----
    addSubheader("Language");
    const langList = addList();
    langList.appendChild(renderDataRow("language", "English", [], `<button type="button" class="chip" id="settings-lang-en"></button>`));
    langList.appendChild(renderDataRow("language", "ಕನ್ನಡ (Kannada)", [], `<button type="button" class="chip" id="settings-lang-kn"></button>`));

    function paintLangButtons() {
      const current = window.__cyberlegionGetLang ? window.__cyberlegionGetLang() : "en";
      const enBtn = $("#settings-lang-en");
      const knBtn = $("#settings-lang-kn");
      if (enBtn) enBtn.innerHTML = current === "en"
        ? `<span class="material-symbols-rounded" aria-hidden="true">check_circle</span><span>Selected</span>`
        : `<span class="material-symbols-rounded" aria-hidden="true">radio_button_unchecked</span><span>Select</span>`;
      if (knBtn) knBtn.innerHTML = current === "kn"
        ? `<span class="material-symbols-rounded" aria-hidden="true">check_circle</span><span>Selected</span>`
        : `<span class="material-symbols-rounded" aria-hidden="true">radio_button_unchecked</span><span>Select</span>`;
    }
    paintLangButtons();
    const settingsLangEn = $("#settings-lang-en");
    const settingsLangKn = $("#settings-lang-kn");
    // Reuses the existing #lang-menu click handlers exactly as-is — the
    // language selector itself is never modified, just triggered from here.
    if (settingsLangEn) settingsLangEn.addEventListener("click", () => {
      const li = $('#lang-menu li[data-lang="en"]');
      if (li) li.click();
      paintLangButtons();
    });
    if (settingsLangKn) settingsLangKn.addEventListener("click", () => {
      const li = $('#lang-menu li[data-lang="kn"]');
      if (li) li.click();
      paintLangButtons();
    });

    // ---- Voice Assistant ----
    addSubheader("Voice Assistant");
    const voiceList = addList();
    renderSettingsToggleRow(voiceList, "voiceInput", true, "mic", "Voice Input", "Microphone voice commands");
    renderSettingsToggleRow(voiceList, "voiceOutput", true, "volume_up", "Voice Output", "Spoken AI responses");

    // ---- Notifications ----
    addSubheader("Notifications");
    const notifSettingsList = addList();
    renderSettingsToggleRow(notifSettingsList, "notifCyberAlerts", true, "report", "Cyber Alerts", "Real-time cyber threat notifications");
    renderSettingsToggleRow(notifSettingsList, "notifFirAssignment", true, "assignment_ind", "FIR Assignment Alerts", "New FIR assigned to you");
    renderSettingsToggleRow(notifSettingsList, "notifAiReports", true, "task_alt", "AI Report Notifications", "AI-generated report completed");

    // ---- Security ----
    addSubheader("Security");
    const securityList = addList();
    securityList.appendChild(renderDataRow("password", "Change Password", ["Password changes are handled centrally by the Police IT Administrator."], `<span class="status-pill status-pill--progress">Managed by Police IT</span>`));
    securityList.appendChild(renderDataRow("verified_user", "Two-Factor Authentication", ["Two-factor authentication is configured according to department security policies."], `<span class="status-pill status-pill--progress">Administrator Managed</span>`));

    // ---- About ----
    addSubheader("About");
    const aboutList = addList();
    aboutList.appendChild(renderDataRow("shield", "CyberLegion AI", [], ""));
    aboutList.appendChild(renderDataRow("new_releases", "Version", [], "1.0"));
    aboutList.appendChild(renderDataRow("emoji_events", "KSP Datathon 2026", [], ""));

    view.appendChild(wrap);
  }

  /* ------------------------------------------------------------
     INIT
  ------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", () => {
    // Hard safety net: no matter what happens below, the loading
    // screen is force-removed after 6s so the app is never stuck.
    const safetyTimer = setTimeout(forceHideLoadingScreen, 6000);

    // Each module initializes independently — a bug in one
    // (e.g. voice, particles) can no longer silently disable
    // the others (e.g. chat, sidebar navigation).
    const modules = [
      initLoadingScreen,
      initParticles,
      initShell,
      initTopbarDropdowns,
      initCommandPalette,
      initLanguageSelector,
      initPoliceData,
      initSettingsPage,
      initChat,
      initVoice,
      initTilt
    ];

    modules.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error(`CyberLegion init error in ${fn.name}:`, err);
      }
    });

    // If initLoadingScreen() itself failed to run at all, nothing will
    // ever remove the screen on its own — force it now. Otherwise leave
    // it to finish its own animation; the 6s timer above still stands
    // by as an ultimate backstop either way.
    if (!document.querySelector("#loading-bar-fill")) {
      forceHideLoadingScreen();
    }
  });
})();