/* ══════════════════════════════════════════════════════════════════════
   CONSOLE RUNTIME
   Everything that moves on the site. The markup is rendered by React on the
   server; this file only adds behaviour to it.

   startChrome(): once per visit. Boot sequence, status strip, file-tree rail,
                  terminal, case report and screenshot dialogs, cursor, easter eggs.
   startPage():   on every page. Reveals, typed commands, hero, skills audit,
                  filters, career log, badges, contact form, case pages.
   Both return a cleanup function, so React can stop them cleanly.
   ══════════════════════════════════════════════════════════════════════ */
import { ICON_PATHS } from "./icons";

/* ───────────────────────── 0. HELPERS ───────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
const pad = (n, l = 2) => String(n).padStart(l, "0");
const nowTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const nowStamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${nowTime(d)}`;
const hms = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};
const prettyUrl = (u) => String(u).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ICON_PATHS.shield}</svg>`;
const isInternal = (href) => typeof href === "string" && href.startsWith("/") && !href.startsWith("//") && !/\.pdf($|\?)/.test(href);

/* localStorage can be blocked (private windows, sandboxed previews), so every access is guarded */
const store = {
  get(k) {
    try {
      return localStorage.getItem("secfolio:" + k);
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("secfolio:" + k, v);
    } catch (e) {
      /* storage blocked */
    }
  },
  del(k) {
    try {
      localStorage.removeItem("secfolio:" + k);
    } catch (e) {
      /* storage blocked */
    }
  },
};

/* One lifetime: every listener, timer, observer and loop started inside it stops on dispose() */
function scope() {
  const ac = new AbortController();
  const timers = new Set();
  const intervals = new Set();
  const observers = [];
  const cleanups = [];
  let alive = true;
  const sc = {
    signal: ac.signal,
    get alive() {
      return alive;
    },
    on(target, type, fn, opts) {
      if (target) target.addEventListener(type, fn, { ...(opts || {}), signal: ac.signal });
    },
    timeout(fn, ms) {
      const id = setTimeout(() => {
        timers.delete(id);
        if (alive) fn();
      }, ms);
      timers.add(id);
      return id;
    },
    interval(fn, ms) {
      const id = setInterval(() => {
        if (alive) fn();
      }, ms);
      intervals.add(id);
      return id;
    },
    observe(observer) {
      observers.push(observer);
      return observer;
    },
    defer(fn) {
      cleanups.push(fn);
    },
    sleep(ms) {
      return new Promise((resolve) => sc.timeout(resolve, ms));
    },
    dispose() {
      if (!alive) return;
      alive = false;
      ac.abort();
      timers.forEach(clearTimeout);
      intervals.forEach(clearInterval);
      observers.forEach((o) => o.disconnect());
      cleanups.splice(0).forEach((fn) => {
        try {
          fn();
        } catch (e) {
          /* already gone */
        }
      });
    },
  };
  return sc;
}

/* Shared state between the chrome (once per visit) and the current page */
const S = {
  data: null,
  navigate: (href) => {
    window.location.href = href;
  },
  reduced: false,
  finePointer: false,
  path: "/",
  lastPath: null,
  cwd: "~",
  activeSection: "",
  sectionListeners: new Set(),
  themeListeners: new Set(),
  C: { accent: "0 255 156", accent2: "255 176 32", alert: "255 59 92", mono: "monospace" },
  booted: null,
  openCase: () => false,
  term: null,
  T0: Date.now(),
};
const root = () => document.documentElement;
const rgb = (v, a = 1) => `rgb(${v} / ${a})`;
const NAME = () => (S.data && S.data.name) || "Your Name";
const HANDLE = () => (S.data && S.data.handle) || "user";
const caseNo = (i) => "#" + pad(i + 1, 3);

function refreshColors() {
  const cs = getComputedStyle(root());
  S.C.accent = cs.getPropertyValue("--accent-rgb").trim() || S.C.accent;
  S.C.accent2 = cs.getPropertyValue("--accent-2-rgb").trim() || S.C.accent2;
  S.C.alert = cs.getPropertyValue("--alert-rgb").trim() || S.C.alert;
  S.C.mono = cs.getPropertyValue("--font-mono").trim() || S.C.mono;
  S.themeListeners.forEach((fn) => fn());
}

/* Typed text. A line is a list of segments: "plain", ["text", "class"], or { t, c, href, cmd }. */
function segNode(seg) {
  if (typeof seg === "string") seg = { t: seg };
  else if (Array.isArray(seg)) seg = { t: seg[0], c: seg[1] };
  let node = null;
  if (seg.href) {
    node = document.createElement("a");
    node.href = seg.href;
    if (/^https?:/.test(seg.href)) {
      node.target = "_blank";
      node.rel = "noopener noreferrer";
    } else if (isInternal(seg.href)) {
      node.dataset.nav = "1";
    }
  } else if (seg.cmd) {
    node = document.createElement("button");
    node.type = "button";
    node.className = "t-cmd";
    node.dataset.cmd = seg.cmd;
  } else if (seg.c) {
    node = document.createElement("span");
  }
  const text = document.createTextNode("");
  if (node) {
    if (seg.c) node.classList.add(...seg.c.split(" "));
    node.appendChild(text);
  }
  return { node: node || text, text, full: String(seg.t) };
}
async function typeSegs(container, segs, perFrame = 2, sc) {
  const parts = segs.map(segNode);
  parts.forEach((p) => container.appendChild(p.node));
  if (S.reduced || perFrame === Infinity) {
    parts.forEach((p) => {
      p.text.data = p.full;
    });
    return;
  }
  for (const p of parts) {
    for (let i = 0; i < p.full.length; ) {
      if (sc && !sc.alive) {
        p.text.data = p.full;
        break;
      }
      i = Math.min(p.full.length, i + perFrame);
      p.text.data = p.full.slice(0, i);
      await nextFrame();
    }
  }
}

/* Decrypt effect: random glyphs resolve into the real text from left to right */
const GLYPHS = "!<>-_\\/[]{}=+*^?#$%&01XA";
function scramble(el, text, duration = 1100, sc) {
  if (S.reduced) {
    el.textContent = text;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const start = performance.now();
    const n = text.length;
    let last = 0;
    const tick = (now) => {
      if (sc && !sc.alive) {
        el.textContent = text;
        resolve();
        return;
      }
      const p = clamp((now - start) / duration, 0, 1);
      if (now - last > 34 || p === 1) {
        last = now;
        const k = Math.floor(p * n);
        let rest = "";
        for (let i = k; i < n; i++) rest += text[i] === " " ? " " : GLYPHS[(Math.random() * GLYPHS.length) | 0];
        el.innerHTML = esc(text.slice(0, k)) + (rest ? `<span class="scr">${esc(rest)}</span>` : "");
      }
      if (p < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
}

/* SHA-256 in plain JS. Used by the contact form and the terminal. */
function sha256(text) {
  if (!sha256.k) {
    sha256.k = [];
    sha256.h = [];
    for (let n = 2; sha256.k.length < 64; n++) {
      let prime = true;
      for (let i = 2; i * i <= n; i++)
        if (n % i === 0) {
          prime = false;
          break;
        }
      if (!prime) continue;
      if (sha256.h.length < 8) sha256.h.push((Math.sqrt(n) * 2 ** 32) | 0);
      sha256.k.push((Math.cbrt(n) * 2 ** 32) | 0);
    }
  }
  const K = sha256.k;
  const rotr = (v, n) => (v >>> n) | (v << (32 - n));
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bitLen >>> (i * 8)) & 255);
  const h = sha256.h.slice();
  const w = new Array(64);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => {
      h[i] = (h[i] + v) | 0;
    });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

let toastTimer = 0;
function toast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

/* ───────────────────────── 1. NAVIGATION STATE ───────────────────────── */
function isHome() {
  return S.path === "/";
}
function paintCwd() {
  const el = $("#cwdPath");
  if (el) el.textContent = S.cwd;
  if (S.term) S.term.paintPrompt();
}
function cwdForPath(path) {
  if (path === "/") return S.activeSection ? `~/${S.activeSection}` : "~";
  if (path === "/projects") return "~/projects";
  if (path.startsWith("/projects/")) return `~/projects/${path.split("/")[2] || ""}.md`;
  if (path === "/cv") return "~/cv.txt";
  if (path === "/posts") return "~/posts.log";
  return "~" + path;
}
function setActive(id) {
  if (id === S.activeSection) return;
  S.activeSection = id;
  $$("#tree a[data-sec]").forEach((a) => a.setAttribute("aria-current", String(a.dataset.sec === id)));
  S.cwd = cwdForPath(S.path);
  paintCwd();
  S.sectionListeners.forEach((fn) => fn(id));
}
function goTo(id) {
  const el = document.getElementById(id || "top");
  if (el) el.scrollIntoView({ behavior: S.reduced ? "auto" : "smooth", block: "start" });
}
/* Move to a home-page section: scroll when we are on the home page, navigate there otherwise */
function navSection(id) {
  if (isHome()) {
    setActive(id);
    goTo(id);
    return true;
  }
  S.navigate(id ? `/#${id}` : "/");
  return false;
}

/* ───────────────────────── 2. BOOT SEQUENCE ───────────────────────── */
function runBoot(sc) {
  const boot = $("#boot");
  const el = root();
  if (!boot || !el.classList.contains("booting")) {
    if (boot) boot.hidden = true;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let finished = false;
    const skip = $("#bootSkip");
    const finish = () => {
      if (finished) return;
      finished = true;
      store.set("boot", "1");
      boot.classList.add("done");
      el.classList.remove("booting");
      setTimeout(() => {
        boot.hidden = true;
      }, 650);
      resolve();
    };
    sc.defer(() => {
      if (!finished) resolve();
    });
    sc.on(
      document,
      "keydown",
      (e) => {
        if (finished) return;
        if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          finish();
        }
      },
      { capture: true },
    );
    sc.on(skip, "click", finish);
    if (skip) skip.focus({ preventScroll: true });

    (async () => {
      $("#bootHead").textContent = `SECURE BOOT 4.2  ::  host ${HANDLE()}-portfolio  ::  ${nowStamp()}`;
      const list = $("#bootLines");
      const prog = $("#bootProg");
      list.innerHTML = "";
      $("#bootGrant").classList.remove("show");
      const lines = (S.data && S.data.boot) || ["Initializing secure kernel"];
      const bar = (k) => {
        const n = Math.round(k * 28);
        prog.textContent = `[${"#".repeat(n)}${".".repeat(28 - n)}] ${Math.round(k * 100)}%`;
      };
      bar(0);
      for (let i = 0; i < lines.length && !finished && sc.alive; i++) {
        const li = document.createElement("li");
        li.innerHTML = '<span class="st">[ .. ]</span> <span class="bl"></span>';
        list.appendChild(li);
        await typeSegs($(".bl", li), [lines[i] + "..."], 3, sc);
        await sc.sleep(90 + Math.random() * 130);
        $(".st", li).innerHTML = '[ <span class="ok">OK</span> ]';
        bar((i + 1) / lines.length);
      }
      if (finished || !sc.alive) return;
      await sc.sleep(260);
      $("#bootGrant").classList.add("show");
      await sc.sleep(1150);
      finish();
    })();
  });
}

/* ───────────────────────── 3. CHROME: STRIP, RAIL, CLOCK ───────────────────────── */
function initStrip(sc) {
  const bar = $("#scanBar");
  const label = $("#scanLabel");
  let queued = false;
  const update = () => {
    queued = false;
    const max = root().scrollHeight - innerHeight;
    const p = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
    const pct = Math.round(p * 100);
    if (bar) bar.style.transform = `scaleX(${p})`;
    if (label) label.textContent = pct >= 100 ? "Scan complete: 100%" : `Scanning... ${pct}%`;
  };
  sc.on(
    window,
    "scroll",
    () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  sc.on(window, "resize", update);
  S.updateScan = update;
  update();

  /* File-tree drawer on tablets and phones */
  const rail = $("#rail");
  const scrim = $("#railScrim");
  const btn = $("#menuBtn");
  const setRail = (open) => {
    if (!rail) return;
    rail.classList.toggle("open", open);
    if (scrim) scrim.hidden = !open;
    if (btn) {
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? "Close section menu" : "Open section menu");
    }
  };
  sc.on(btn, "click", () => setRail(!rail.classList.contains("open")));
  sc.on(scrim, "click", () => setRail(false));
  sc.on(rail, "click", (e) => {
    if (e.target.closest("a, button")) setRail(false);
  });
  sc.on(document, "keydown", (e) => {
    if (e.key === "Escape" && rail && rail.classList.contains("open")) {
      setRail(false);
      if (btn) btn.focus();
    }
  });

  /* Session details in the rail */
  const sess = $("#sessId");
  if (sess) sess.textContent = "0x" + ((Math.random() * 0xffff) | 0).toString(16).toUpperCase().padStart(4, "0");
  sc.interval(() => {
    const up = $("#sessUp");
    if (up) up.textContent = hms(Date.now() - S.T0);
    const live = $("#liveLine .ts");
    if (live) live.textContent = `[${nowStamp()}]`;
  }, 1000);
}

/* Links created by the runtime (terminal output, report dialog) go through the Next.js router */
function initInternalLinks(sc) {
  sc.on(document, "click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[data-nav]") : null;
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const href = a.getAttribute("href");
    if (!isInternal(href)) return;
    e.preventDefault();
    const dlg = a.closest("dialog");
    if (dlg && dlg.open) dlg.close();
    S.navigate(href);
  });
  sc.on(document, "click", (e) => {
    const b = e.target instanceof Element ? e.target.closest("[data-open-case]") : null;
    if (b) S.openCase(+b.dataset.openCase);
  });
  sc.on(document, "click", (e) => {
    const b = e.target instanceof Element ? e.target.closest("[data-open-term]") : null;
    if (b && S.term) S.term.open();
  });
}

/* ───────────────────────── 4. CASE REPORT DIALOG ───────────────────────── */
function initReport(sc) {
  const dlg = $("#report");
  if (!dlg) return;
  const close = () => {
    if (dlg.open && dlg.close) dlg.close();
    else dlg.removeAttribute("open");
    root().classList.remove("modal-open");
  };
  S.openCase = (i) => {
    const p = S.data && S.data.projects[i];
    if (!p) return false;
    let n = 0;
    const sec = (title, body) => {
      n += 1;
      return `<section class="report-sec"><h4>${n}.0 ${esc(title)}</h4>${body}</section>`;
    };
    $("#reportMeta").innerHTML = `<span>CASE ${esc(p.no)}</span><span class="status ${esc(p.statusClass)}">${esc(p.status)}</span><span>${esc(p.tags.join(", ").toLowerCase())}</span>`;
    $("#reportTitle").textContent = p.title;
    const cover = p.cover
      ? `<figure class="report-cover${p.cover.position === "contain" ? " fit-contain" : ""}"><img src="${esc(p.cover.src)}" alt="${esc(p.cover.alt)}" width="${p.cover.width}" height="${p.cover.height}" loading="lazy" decoding="async"></figure>`
      : "";
    $("#reportBody").innerHTML =
      cover +
      sec("Objective", `<p>${esc(p.objective)}</p>`) +
      (p.approach ? sec("Approach", `<p>${esc(p.approach)}</p>`) : "") +
      sec("Tools", `<ul class="chips">${p.tech.map((t) => `<li class="chip">${esc(t)}</li>`).join("")}</ul>`) +
      sec(p.resultsTitle, `<ul class="findings">${p.results.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`);
    const actions = p.links
      .map((l) => `<a class="btn" href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">${icon("code")} ${esc(l.label)}</a>`)
      .concat(`<a class="btn btn-primary" href="/projects/${esc(p.slug)}" data-nav="1">${icon("file")} Read the full case file</a>`);
    $("#reportActions").innerHTML = actions.join("");
    $("#reportFoot").textContent = `Filed by ${NAME()}`;
    if (!dlg.open) {
      if (dlg.showModal) dlg.showModal();
      else dlg.setAttribute("open", "");
    }
    $("#reportBody").scrollTop = 0;
    root().classList.add("modal-open");
    return true;
  };
  sc.on(dlg, "close", () => root().classList.remove("modal-open"));
  sc.on($("#reportClose"), "click", close);
  sc.on(dlg, "click", (e) => {
    if (e.target === dlg) close();
  });
  sc.defer(() => {
    close();
    S.openCase = () => false;
  });
}

/* ───────────────────────── 5. SCREENSHOT VIEWER ───────────────────────── */
const viewer = { list: [], index: 0 };
function initViewer(sc) {
  const dlg = $("#viewer");
  if (!dlg) return;
  const img = $("#viewerImage");
  const show = (i) => {
    const n = viewer.list.length;
    if (!n) return;
    viewer.index = (i + n) % n;
    const item = viewer.list[viewer.index];
    img.src = item.src;
    img.alt = item.alt;
    img.width = item.width;
    img.height = item.height;
    img.classList.toggle("tall", item.height > item.width * 1.4);
    $("#viewerCaption").textContent = item.caption || item.alt;
    $("#viewerCount").textContent = `evidence ${viewer.index + 1} / ${n}`;
    $("#viewerOpen").href = item.src;
    $("#viewerPrev").hidden = n < 2;
    $("#viewerNext").hidden = n < 2;
  };
  viewer.open = (i) => {
    show(i);
    if (!dlg.open) {
      if (dlg.showModal) dlg.showModal();
      else dlg.setAttribute("open", "");
    }
    root().classList.add("modal-open");
  };
  const close = () => {
    if (dlg.open && dlg.close) dlg.close();
    root().classList.remove("modal-open");
  };
  sc.on(dlg, "close", () => root().classList.remove("modal-open"));
  sc.on($("#viewerClose"), "click", close);
  sc.on($("#viewerPrev"), "click", () => show(viewer.index - 1));
  sc.on($("#viewerNext"), "click", () => show(viewer.index + 1));
  sc.on(dlg, "click", (e) => {
    if (e.target === dlg || e.target === $("#viewerStage")) close();
  });
  sc.on(dlg, "keydown", (e) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      show(viewer.index + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      show(viewer.index - 1);
    }
  });
  sc.defer(close);
}

/* ───────────────────────── 6. TERMINAL ───────────────────────── */
function confetti() {
  if (S.reduced) return;
  const cv = $("#confetti");
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = innerWidth;
  const H = innerHeight;
  const cols = [S.C.accent, S.C.accent2, "255 255 255"];
  cv.hidden = false;
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const parts = Array.from({ length: 150 }, () => ({
    x: W / 2 + rand(-80, 80),
    y: H * 0.66,
    vx: rand(-10, 10),
    vy: rand(-19, -7),
    g: rand(0.24, 0.4),
    s: rand(5, 11),
    rot: rand(0, 6.28),
    vr: rand(-0.25, 0.25),
    col: pick(cols),
    ch: Math.random() < 0.45 ? pick(["0", "1"]) : "",
  }));
  const t0 = performance.now();
  const step = (t) => {
    const k = (t - t0) / 3200;
    ctx.clearRect(0, 0, W, H);
    if (k >= 1) {
      cv.hidden = true;
      return;
    }
    for (const p of parts) {
      p.vy += p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.99;
      p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = rgb(p.col, Math.min(1, (1 - k) * 1.6));
      if (p.ch) {
        ctx.font = `600 ${Math.round(p.s + 7)}px ${S.C.mono}`;
        ctx.fillText(p.ch, 0, 0);
      } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function setTheme(red) {
  root().classList.toggle("redteam", red);
  const mode = $("#sessMode");
  if (mode) mode.textContent = red ? "red team" : "blue team";
  const level = $("#threatLevel");
  if (level) level.textContent = red ? "red team engaged" : "threat level: low";
  refreshColors();
}

function captureFlag(quiet) {
  const badge = $("#flagBadge");
  if (badge) badge.hidden = false;
  const strip = $("#stripFlag");
  if (strip) strip.hidden = false;
  store.set("flag", "1");
  if (!quiet) {
    toast("You found the flag!");
    confetti();
  }
}

function initTerminal(sc) {
  const el = $("#term");
  const out = $("#termOut");
  const input = $("#termInput");
  const form = $("#termForm");
  const fab = $("#termFab");
  const cursor = $("#termCursor");
  const ps1 = $("#termPs1");
  const cwdEl = $("#termCwd");
  const chips = $("#termChips");
  if (!el || !out || !input) return null;
  const P = S.data;
  const FLAG_B64 = (P && P.flagBase64) || "";
  const SECTIONS = P.sections.map((s) => s.id);
  const history = [];
  let hIdx = -1;
  let draft = "";
  let greeted = false;
  let lastFocus = null;
  let navHint = false;
  let chain = Promise.resolve();
  const wait = (ms) => (S.reduced ? Promise.resolve() : sc.sleep(ms));
  const caseFile = (i) => `case-${pad(i + 1, 3)}-${P.projects[i].slug}.md`;
  const badgeFile = (b) => `${slug(b.code)}.badge`;
  out.innerHTML = "";

  function paintPrompt() {
    ps1.innerHTML = `<span>${esc(S.cwd)}</span> $`;
    cwdEl.textContent = S.cwd;
  }
  function updateCursor() {
    cursor.style.setProperty("--pos", input.selectionStart == null ? input.value.length : input.selectionStart);
    cursor.style.setProperty("--scroll", input.scrollLeft);
  }

  /* Print one line. Lines stream fast, like real terminal output. */
  async function print(segs, cls, instant) {
    if (typeof segs === "string") segs = [segs];
    const div = document.createElement("div");
    div.className = "tl" + (cls ? " " + cls : "");
    out.appendChild(div);
    const len = segs.reduce((n, s) => n + String(typeof s === "string" ? s : Array.isArray(s) ? s[0] : s.t).length, 0);
    await typeSegs(div, segs, instant ? Infinity : Math.max(10, Math.ceil(len / 2)), sc);
    out.scrollTop = out.scrollHeight;
  }
  const kv = (k, v) => print([[k.padEnd(11), "dim"], v]);

  async function nav(id) {
    const stayed = navSection(id);
    if (stayed && !navHint && innerWidth <= 640) {
      navHint = true;
      await print("The page scrolled behind this window. Type exit to see it.", "dim");
    }
  }
  async function go(href) {
    if (S.path !== href) S.navigate(href);
  }

  /* The site is the filesystem: home sections are directories, pages are files */
  function listing(dir, all) {
    const items = [];
    if (!dir) {
      if (all) items.push({ n: ".flag.enc", cmd: "cat .flag.enc" });
      SECTIONS.forEach((s) => items.push({ n: s + "/", dir: true, cmd: "cd " + s }));
      ["about.txt", "contact.txt", "cv.txt", "posts.log", "cv.pdf"].forEach((f) => items.push({ n: f, cmd: "cat " + f }));
    } else if (dir === "projects") {
      P.projects.forEach((_, i) => items.push({ n: caseFile(i), cmd: "cat " + caseFile(i) }));
    } else if (dir === "certs") {
      P.certifications.forEach((b) => items.push({ n: badgeFile(b), cmd: "cat " + badgeFile(b) }));
    } else {
      items.push({ n: "README.md", cmd: "cat README.md" });
    }
    return items;
  }

  async function contactLines() {
    const c = P.contact || {};
    if (c.email) await print([["email      ", "dim"], { t: c.email, href: "mailto:" + c.email }]);
    if (c.linkedin) await print([["linkedin   ", "dim"], { t: prettyUrl(c.linkedin), href: c.linkedin }]);
    if (c.github) await print([["github     ", "dim"], { t: prettyUrl(c.github), href: c.github }]);
    await print([["cv         ", "dim"], { t: "cv.pdf", href: P.resumeUrl }]);
  }
  async function caseText(i) {
    const p = P.projects[i];
    await print([[`CASE ${caseNo(i)}  ${p.title}`, "hl"], `  [${p.status}]`]);
    await print(p.summary);
    await kv("objective", p.objective);
    await kv("tools", p.tech.join(", "));
    for (const r of p.results) await print([["[+] ", "ok"], r]);
    await print(["Report: ", { t: `open ${i + 1}`, cmd: `open ${i + 1}` }, "   Full case file: ", { t: `/projects/${p.slug}`, href: `/projects/${p.slug}` }], "dim");
  }
  function decode(str) {
    try {
      const txt = atob(str.replace(/^['"]|['"]$/g, ""));
      return print(txt, "ok").then(() => (btoa(txt) === FLAG_B64 ? print("That looks like a flag. Hand it in with: submit <flag>", "dim") : null));
    } catch (e) {
      return print("base64: invalid input", "err");
    }
  }
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    return d[a.length][b.length];
  }

  const H = HANDLE();
  const HELP = [
    ["about", "Bio and key facts"],
    ["research", "Research interests and what I am looking for"],
    ["skills", "Skill audit"],
    ["projects", "Case files (open <n> for a report)"],
    ["experience", "Career log"],
    ["certs", "Certifications"],
    ["community", "Community roles"],
    ["contact", "Ways to reach me"],
    ["cv", "Open the CV page"],
    ["posts", "Open the LinkedIn posts"],
    ["resume", "Download my CV as a PDF"],
    null,
    ["ls", "List this directory (ls -a shows hidden files)"],
    ["cd <dir>", "Move to a section; cd .. goes home"],
    ["cat <file>", "Print a file"],
    ["pwd", "Print the working directory"],
    null,
    ["whoami", "Who is who"],
    ["nmap portfolio", "Scan this site"],
    [`ping ${H}`, "Check that I respond"],
    [`ssh recruiter@${H}`, "Open a priority channel"],
    ["sudo hire-me", "Recommended"],
    null,
    ["history", "Commands you have run"],
    ["clear", "Clear the screen"],
    ["theme red", "Switch sides (theme green to switch back)"],
    ["exit", "Close the terminal"],
  ];

  const commands = {
    async help() {
      await print("Available commands. Tab completes, the arrow keys recall history.", "dim");
      for (const row of HELP) {
        if (!row) {
          await print("");
          continue;
        }
        const [name, desc] = row;
        const runnable = !/[<>]/.test(name);
        await print(["  ", runnable ? { t: name, cmd: name } : [name, "hl"], " ".repeat(Math.max(2, 24 - name.length)), [desc, "dim"]]);
      }
    },
    async whoami() {
      await print([["visitor", "hl"], "  uid=1001, read-only guest"]);
      await print(["You are looking at ", [NAME(), "hl"], `, ${P.currentRole}.`]);
      await print(P.tagline, "dim");
    },
    async about() {
      await print([[NAME(), "hl"], `  ${P.titles[0]}`]);
      for (const t of P.bio) await print(t);
      await kv("location", `${P.location}, ${P.timezone}`);
      if (P.study) await kv("study", P.study);
      await kv("focus", P.focus.join(", "));
      await kv("speaks", P.languages.join(", "));
      await nav("about");
    },
    async research() {
      for (const r of P.research) await print([["[*] ", "ok"], [r.title, "hl"], `  ${r.body}`]);
      await print([[P.goal.title, "hl"]]);
      await print(P.goal.body, "dim");
      await nav("research");
    },
    async skills() {
      for (const s of P.skills) {
        const n = Math.round(clamp(+s.share, 0, 100) / 5);
        await print([["[PASS] ", "ok"], s.name.padEnd(16), ["█".repeat(n) + "░".repeat(20 - n), "ok"], ` ${s.share}%  (${s.count} projects)`]);
      }
      for (const g of P.toolGroups) await kv(slug(g.title).slice(0, 10), g.items.join(", "));
      await nav("skills");
    },
    async projects() {
      for (let i = 0; i < P.projects.length; i++) {
        const p = P.projects[i];
        await print([
          { t: caseNo(i), cmd: `open ${i + 1}` },
          "  ",
          [p.title.padEnd(26), "hl"],
          [`[${p.status}]`.padEnd(11), p.status === "PUBLIC" ? "ok" : "dim"],
          [p.tags.join(", ").toLowerCase(), "dim"],
        ]);
      }
      await print("Run open <n> for the report, for example open 1.", "dim");
      if (isHome()) await nav("projects");
      else await go("/projects");
    },
    async open(args) {
      const i = parseInt(args[0], 10) - 1;
      if (!P.projects[i]) return print(`open: no case ${args[0] || ""}. Cases run from 1 to ${P.projects.length}.`, "warn");
      await print(`Opening case ${caseNo(i)}: ${P.projects[i].title}`, "dim");
      S.openCase(i);
    },
    async experience() {
      for (const x of P.experience) await print([[`[${x.date}] `, "dim"], x.line]);
      await nav("experience");
    },
    async certs() {
      for (const b of P.certifications) await print([[String(b.code).padEnd(8), "hl"], `${b.name}, ${b.issuer} `, [`(${b.year})`, "dim"]]);
      await nav("certs");
    },
    async community() {
      for (const c of P.community) await print([[c.role, "hl"], `, ${c.organization} `, [`(${c.period})`, "dim"]]);
      await nav("community");
    },
    async contact() {
      await contactLines();
      await nav("contact");
    },
    async cv() {
      await print(["Opening ", { t: "~/cv.txt", href: "/cv" }], "dim");
      await go("/cv");
    },
    async posts() {
      await print(["Opening ", { t: "~/posts.log", href: "/posts" }], "dim");
      await go("/posts");
    },
    async resume() {
      await print(["Downloading CV: ", { t: "cv.pdf", href: P.resumeUrl }]);
      const a = document.createElement("a");
      a.href = P.resumeUrl;
      a.download = "";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
    async ls(args) {
      const flags = args.filter((a) => a.startsWith("-")).join("");
      const target = args.find((a) => !a.startsWith("-"));
      const dir = target ? target.replace(/^~\/?|\/$/g, "") : isHome() ? S.activeSection : "";
      if (dir && !SECTIONS.includes(dir)) return print(`ls: ${target}: No such directory`, "err");
      const items = listing(dir, flags.includes("a"));
      if (flags.includes("l")) {
        for (const it of items) await print([[it.dir ? "drwxr-xr-x  " : "-rw-r--r--  ", "dim"], [`${H}  `, "dim"], { t: it.n, cmd: it.cmd, c: it.dir ? "" : "hl" }]);
      } else {
        await print(items.flatMap((it) => [{ t: it.n, cmd: it.cmd, c: it.dir ? "" : "hl" }, "   "]));
      }
    },
    async cd(args) {
      const d = (args[0] || "~").replace(/^~\/?|^\.\/|\/$/g, "");
      if (!d || d === ".." || d === "/") return nav("");
      if (!SECTIONS.includes(d)) return print(`cd: ${args[0]}: No such directory. Run ls to see the sections.`, "err");
      await nav(d);
    },
    async pwd() {
      await print(P.home + S.cwd.replace(/^~/, ""));
    },
    async cat(args) {
      const f = (args[0] || "").replace(/^\.\/|^~\//, "");
      if (!f) return print("cat: name a file, for example cat about.txt", "warn");
      if (f === "about.txt") {
        for (const t of P.bio) await print(t);
        return;
      }
      if (f === "contact.txt") return contactLines();
      if (f === "cv.txt") return commands.cv();
      if (f === "posts.log") return commands.posts();
      if (f === "cv.pdf") return print("cv.pdf is a binary file. Run resume to download it.", "dim");
      if (f === ".flag.enc") {
        await print(FLAG_B64, "warn");
        return print("Encoded, not encrypted. Decode it, then run: submit <flag>", "dim");
      }
      if (f === "/etc/passwd") {
        await print("root:x:0:0:root:/root:/usr/sbin/nologin");
        await print(`${H}:x:1000:1000:${NAME()}:${P.home}:/bin/zsh`);
        return print("recruiter:x:1001:1001:VIP guest:/home/recruiter:/bin/hire");
      }
      if (f === "/etc/shadow") return print("cat: /etc/shadow: Permission denied", "err");
      if (f === "README.md") return print(`This directory is the ${S.activeSection || "home"} section of the page behind this window.`, "dim");
      const base = f.split("/").pop();
      const ci = P.projects.findIndex((_, i) => caseFile(i) === base || `${P.projects[i].slug}.md` === base);
      if (ci >= 0) return caseText(ci);
      const b = P.certifications.find((x) => badgeFile(x) === base);
      if (b) return print([[b.code, "hl"], `  ${b.name}, ${b.issuer} (${b.year})`]);
      return print(`cat: ${f}: No such file. Run ls to see what is here.`, "err");
    },
    async nmap(args) {
      const target = args.find((a) => !a.startsWith("-"));
      if (!target) return print("nmap: no target given. Try nmap portfolio", "warn");
      await print(`Starting Nmap 7.95 at ${nowStamp().slice(0, 16)}`, "dim");
      await wait(550);
      await print(`Nmap scan report for ${target} (10.13.37.1)`);
      await print("Host is up (0.00042s latency).", "dim");
      await print("PORT       STATE      SERVICE", "hl");
      const rows = [
        ["22/tcp", "open", "ssh", "contact"],
        ["80/tcp", "open", "about", "about"],
        ["443/tcp", "open", "case-files", "projects"],
        ["3306/tcp", "filtered", "mysql", ""],
        ["8080/tcp", "open", "skill-audit", "skills"],
        ["8443/tcp", "open", "badges", "certs"],
        ["8888/tcp", "open", "research-lab", "research"],
      ];
      for (const [port, st, svc, sec] of rows) {
        await wait(110);
        await print([port.padEnd(11), [st.padEnd(11), st === "open" ? "ok" : "warn"], sec ? { t: svc, cmd: "cd " + sec } : [svc, "dim"]]);
      }
      await print("Nmap done: 1 IP address (1 host up) scanned in 1.37 seconds", "dim");
    },
    async ping(args) {
      const host = args[0] || H;
      await print(`PING ${host} (10.13.37.1) 56(84) bytes of data.`);
      for (let i = 1; i <= 4; i++) {
        await wait(380);
        await print(`64 bytes from ${host} (10.13.37.1): icmp_seq=${i} ttl=64 time=${rand(0.2, 0.9).toFixed(2)} ms`);
      }
      await print(`--- ${host} ping statistics ---`, "dim");
      await print(["4 packets transmitted, 4 received, ", ["0% packet loss", "ok"], "."]);
    },
    async ssh(args) {
      const target = args[0] || `recruiter@${H}`;
      const user = target.includes("@") ? target.split("@")[0] : "guest";
      await print(`Connecting to ${H}.sec port 22...`, "dim");
      await wait(450);
      await print(`Host key fingerprint: SHA256:${btoa(sha256(H).slice(0, 32)).slice(0, 43)}`, "dim");
      await wait(350);
      if (user === "root") return print("Permission denied: root login is disabled on this host, as it should be.", "err");
      await print(["Authenticating ", [user, "hl"], "... ", ["accepted (publickey)", "ok"]]);
      await wait(300);
      await print(`Welcome, ${user}. Priority channel open:`, "ok");
      await contactLines();
      await nav("contact");
    },
    async history() {
      for (let i = 0; i < history.length; i++) await print([[String(i + 1).padStart(4) + "  ", "dim"], history[i]]);
    },
    async clear() {
      out.innerHTML = "";
    },
    async date() {
      await print(new Date().toString());
    },
    async uptime() {
      await print(`session up ${hms(Date.now() - S.T0)}, 1 visitor, load average: 0.07, 0.03, 0.01`);
    },
    async echo(args) {
      await print(args.join(" ").replace(/^['"]|['"]$/g, ""));
    },
    async base64(args) {
      if (args[0] !== "-d" && args[0] !== "--decode") return print("Usage: base64 -d <string>", "warn");
      if (!args[1]) return print("base64: nothing to decode", "warn");
      await decode(args[1]);
    },
    async submit(args) {
      const guess = args.join(" ").trim();
      if (!guess) return print("Usage: submit flag{...}", "warn");
      let ok = false;
      try {
        ok = btoa(guess) === FLAG_B64;
      } catch (e) {
        ok = false;
      }
      if (!ok) return print("Wrong flag. Keep digging: ls -a is a good start.", "err");
      await print("Flag accepted. You found it!", "ok");
      captureFlag(false);
    },
    async theme(args) {
      const t = (args[0] || "").toLowerCase();
      if (t !== "red" && t !== "green" && t !== "blue") return print("Usage: theme red  or  theme green", "warn");
      setTheme(t === "red");
      await print(t === "red" ? "Red team mode engaged. Scope: this page only." : "Back to blue team. Shields up.", t === "red" ? "err" : "ok");
    },
    async reboot() {
      await print("Rebooting...", "dim");
      store.del("boot");
      setTimeout(() => location.reload(), 400);
    },
    async rm() {
      await print("Nice try. This incident has been logged.", "err");
    },
    async exit() {
      close();
    },
  };
  commands.flag = commands.submit;
  commands.quit = commands.logout = commands.exit;
  commands.cls = commands.clear;
  commands.home = () => nav("");
  commands.redteam = () => commands.theme(["red"]);
  commands.vim = commands.vi = commands.nano = commands.emacs = () => print("Editor wars are out of scope for this engagement.", "dim");
  commands.man = () => print("No manual here. Run help instead.", "dim");

  async function sudo(args) {
    const rest = args.join(" ").toLowerCase();
    if (!rest) return print("Usage: sudo <command>", "warn");
    if (/^hire[-_ ]?me\b/.test(rest)) {
      await print("[sudo] password for visitor: ********", "dim");
      await wait(420);
      await print("Access granted. Privilege escalated to: hiring manager", "ok");
      confetti();
      await print("Good call. Here is where to send the offer:");
      await contactLines();
      return;
    }
    if (/^rm\b/.test(rest)) return commands.rm();
    await print("visitor is not in the sudoers file. This incident will be reported.", "err");
  }

  /* Commands run one after another, so fast typists never lose input while output is still streaming */
  function run(raw) {
    chain = chain.then(() => exec(raw)).catch(() => {});
    return chain;
  }
  async function exec(raw) {
    raw = String(raw).trim();
    await print([[`${S.cwd} $ `, "p"], raw], "echo", true);
    if (!raw) return;
    if (history[history.length - 1] !== raw) history.push(raw);
    hIdx = -1;
    draft = "";
    out.setAttribute("aria-busy", "true");
    try {
      const piped = raw.match(/^echo\s+(.+?)\s*\|\s*base64\s+(?:-d|--decode)$/);
      const [name, ...args] = raw.split(/\s+/);
      const key = name.toLowerCase();
      if (piped) await decode(piped[1]);
      else if (key === "sudo") await sudo(args);
      else if (Object.prototype.hasOwnProperty.call(commands, key)) await commands[key](args);
      else {
        const near = Object.keys(commands).find((k) => lev(k, key) <= (key.length >= 4 ? 2 : 1));
        await print(
          [`${name}: command not found. `, near ? "Did you mean " : "Run ", { t: near || "help", cmd: near || "help" }, near ? "?" : " to see what works."],
          "warn",
        );
      }
    } catch (err) {
      await print("The command hit an unexpected error. Try it again.", "err");
    }
    out.setAttribute("aria-busy", "false");
    out.scrollTop = out.scrollHeight;
  }

  /* Tab completion: commands first, then arguments that make sense for the command */
  function complete() {
    const v = input.value;
    const parts = v.split(/\s+/);
    const last = parts[parts.length - 1];
    let pool;
    if (parts.length === 1) pool = [...Object.keys(commands), "sudo"];
    else {
      const head = parts[0].toLowerCase();
      pool =
        head === "cd" || head === "ls"
          ? [...SECTIONS, ".."]
          : head === "cat"
            ? listing(isHome() ? S.activeSection : "", true)
                .filter((i) => !i.dir)
                .map((i) => i.n)
            : head === "sudo"
              ? ["hire-me"]
              : head === "nmap"
                ? ["portfolio"]
                : head === "ping"
                  ? [H]
                  : head === "ssh"
                    ? [`recruiter@${H}`]
                    : head === "theme"
                      ? ["red", "green"]
                      : head === "open"
                        ? P.projects.map((_, i) => String(i + 1))
                        : head === "base64"
                          ? ["-d"]
                          : [];
    }
    const hits = pool.filter((x) => x.startsWith(last)).sort();
    if (!hits.length) return;
    let fill = hits[0];
    if (hits.length > 1) {
      while (!hits.every((h) => h.startsWith(fill))) fill = fill.slice(0, -1);
      print(hits.join("   "), "dim");
    } else fill += " ";
    parts[parts.length - 1] = fill;
    input.value = parts.join(" ");
    updateCursor();
  }

  async function greet() {
    const sess = $("#sessId");
    await print([["SecureShell 4.2", "hl"], `  session ${sess ? sess.textContent : "0x0000"}, read-only guest access`]);
    await print(
      ["Type ", { t: "help", cmd: "help" }, " to list commands, or try ", { t: "nmap portfolio", cmd: "nmap portfolio" }, " and ", { t: "sudo hire-me", cmd: "sudo hire-me" }, "."],
      "dim",
    );
    await print("");
  }

  function syncKeyboard() {
    const vv = window.visualViewport;
    if (!vv) return;
    el.style.setProperty("--kb", Math.max(0, innerHeight - vv.height - vv.offsetTop) + "px");
    out.scrollTop = out.scrollHeight;
  }
  function open() {
    if (!el.hidden) {
      input.focus();
      return;
    }
    lastFocus = document.activeElement;
    el.hidden = false;
    fab.hidden = true;
    fab.setAttribute("aria-expanded", "true");
    paintPrompt();
    if (!greeted) {
      greeted = true;
      greet();
    }
    if (S.finePointer) input.focus({ preventScroll: true });
    updateCursor();
    syncKeyboard();
  }
  function close() {
    if (el.hidden) return;
    el.hidden = true;
    fab.hidden = false;
    fab.setAttribute("aria-expanded", "false");
    if (lastFocus && document.contains(lastFocus) && lastFocus !== document.body) lastFocus.focus({ preventScroll: true });
    else fab.focus({ preventScroll: true });
  }
  const toggle = () => (el.hidden ? open() : close());

  paintPrompt();
  chips.innerHTML = ["help", "about", "research", "projects", "nmap portfolio", "sudo hire-me", "ls -a", "contact", "clear", "exit"]
    .map((c) => `<button type="button" data-cmd="${c}">${c}</button>`)
    .join("");

  sc.on(form, "submit", (e) => {
    e.preventDefault();
    const v = input.value;
    input.value = "";
    updateCursor();
    run(v);
  });
  sc.on(input, "keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (!history.length) return;
      e.preventDefault();
      if (hIdx === -1) {
        if (e.key === "ArrowDown") return;
        draft = input.value;
        hIdx = history.length;
      }
      hIdx = clamp(hIdx + (e.key === "ArrowUp" ? -1 : 1), 0, history.length);
      input.value = hIdx === history.length ? draft : history[hIdx];
      if (hIdx === history.length) hIdx = -1;
      requestAnimationFrame(() => {
        input.setSelectionRange(input.value.length, input.value.length);
        updateCursor();
      });
    } else if (e.key === "Tab" && input.value.trim() && !e.shiftKey) {
      e.preventDefault();
      complete();
    } else if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      out.innerHTML = "";
    } else if (e.ctrlKey && e.key.toLowerCase() === "c" && input.selectionStart === input.selectionEnd) {
      e.preventDefault();
      print([[`${S.cwd} $ `, "p"], input.value + "^C"], "echo", true);
      input.value = "";
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
    requestAnimationFrame(updateCursor);
  });
  ["input", "keyup", "click", "focus", "select", "scroll"].forEach((ev) => sc.on(input, ev, updateCursor));

  sc.on(el, "click", (e) => {
    const b = e.target.closest("[data-cmd]");
    if (b) {
      run(b.dataset.cmd);
      if (S.finePointer) input.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest("a, button, input") || String(getSelection())) return;
    input.focus({ preventScroll: true });
  });
  sc.on($("#termClose"), "click", close);
  sc.on(fab, "click", open);
  sc.on(document, "keydown", (e) => {
    if (e.ctrlKey && !e.altKey && !e.metaKey && (e.key === "`" || e.code === "Backquote")) {
      e.preventDefault();
      toggle();
    }
  });
  if (window.visualViewport) {
    sc.on(window.visualViewport, "resize", syncKeyboard);
    sc.on(window.visualViewport, "scroll", syncKeyboard);
  }
  sc.defer(() => {
    if (!el.hidden) {
      el.hidden = true;
      fab.hidden = false;
    }
  });
  return { open, close, run, paintPrompt };
}

/* ───────────────────────── 7. CURSOR, MAGNETIC BUTTONS, COPY, EASTER EGGS ───────────────────────── */
function initCursor(sc) {
  if (!S.finePointer || S.reduced) return;
  const ring = $("#curRing");
  const dot = $("#curDot");
  if (!ring || !dot) return;
  let x = -100;
  let y = -100;
  let rx = -100;
  let ry = -100;
  let raf = 0;
  let shown = false;
  root().classList.add("has-cursor");
  const show = (on) => {
    ring.classList.toggle("on", on);
    dot.classList.toggle("on", on);
  };
  const loop = () => {
    rx += (x - rx) * 0.24;
    ry += (y - ry) * 0.24;
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    raf = Math.abs(x - rx) + Math.abs(y - ry) > 0.1 && sc.alive ? requestAnimationFrame(loop) : 0;
  };
  sc.on(
    window,
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      x = e.clientX;
      y = e.clientY;
      if (!shown) {
        shown = true;
        rx = x;
        ry = y;
        show(true);
      }
      dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (!raf) raf = requestAnimationFrame(loop);
      const t = e.target instanceof Element ? e.target : null;
      const overText = !!(t && t.closest("input, textarea"));
      ring.classList.toggle("lock", !!(t && t.closest("a, button, .badge, label")));
      ring.style.visibility = dot.style.visibility = overText ? "hidden" : "";
    },
    { passive: true },
  );
  sc.on(root(), "mouseleave", () => {
    shown = false;
    show(false);
  });
  sc.on(window, "pointerdown", () => ring.classList.add("down"));
  sc.on(window, "pointerup", () => ring.classList.remove("down"));
  sc.defer(() => {
    cancelAnimationFrame(raf);
    root().classList.remove("has-cursor");
    show(false);
  });
}

function initMagnets(sc) {
  if (!S.finePointer || S.reduced) return;
  let current = null;
  const reset = (b) => {
    b.style.setProperty("--bx", "0px");
    b.style.setProperty("--by", "0px");
  };
  sc.on(
    document,
    "pointermove",
    (e) => {
      const b = e.target instanceof Element ? e.target.closest(".btn") : null;
      if (current && current !== b) reset(current);
      current = b;
      if (!b) return;
      const r = b.getBoundingClientRect();
      b.style.setProperty("--bx", `${((e.clientX - r.left) / r.width - 0.5) * 10}px`);
      b.style.setProperty("--by", `${((e.clientY - r.top) / r.height - 0.5) * 8}px`);
    },
    { passive: true },
  );
}

function initCopy(sc) {
  sc.on(document, "click", async (e) => {
    const b = e.target instanceof Element ? e.target.closest("[data-copy]") : null;
    if (!b) return;
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      toast("Copied to clipboard");
    } catch (err) {
      const link = b.parentElement.querySelector("a");
      if (link) {
        const r = document.createRange();
        r.selectNodeContents(link);
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
      }
      toast("Address selected. Press Ctrl + C to copy it.");
    }
  });
}

function initEggs(sc) {
  const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  let k = 0;
  sc.on(document, "keydown", (e) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    k = key === KONAMI[k] ? k + 1 : key === KONAMI[0] ? 1 : 0;
    if (k < KONAMI.length) return;
    k = 0;
    const red = !root().classList.contains("redteam");
    setTheme(red);
    toast(red ? "Red team mode engaged. Scope: this page only." : "Back to blue team. Shields up.");
  });

  if (!window.__consoleGreeted) {
    window.__consoleGreeted = true;
    const art = [
      "    .-------.",
      "   /  .---.  \\",
      "   |  |   |  |",
      " .-'--'---'--'-.",
      " |    .---.    |",
      " |    | o |    |     " + NAME(),
      " |    '-|-'    |     " + ((S.data && S.data.titles[0]) || ""),
      " '-------------'",
      "",
    ].join("\n");
    try {
      console.log("%c" + art, "color:#00ff9c;font-family:monospace;font-size:12px;line-height:1.25");
      console.log("%cYou opened the console. Good instinct.", "color:#00ff9c;font:600 14px monospace");
      console.log(
        "%cThere is a flag hidden on this site. Start in the terminal (Ctrl + `) with:  ls -a\nThen decode what you find and run:  submit <flag>",
        "color:#94a5a3;font:12px monospace",
      );
    } catch (e) {
      /* console unavailable */
    }
  }

  if (store.get("flag")) captureFlag(true);

  /* Tab title while the visitor is away */
  let saved = "";
  sc.on(document, "visibilitychange", () => {
    if (document.hidden) {
      saved = document.title;
      document.title = `Session locked | ${NAME()}`;
    } else if (saved) {
      document.title = saved;
    }
  });
}

/* ───────────────────────── 8. PAGE: REVEALS, TYPED COMMANDS, ACTIVE SECTION ───────────────────────── */
async function typeCmd(p, sc) {
  const out = $(".cmd-text", p);
  const text = p.dataset.cmd;
  if (!out) return;
  out.textContent = "";
  p.classList.add("typed");
  if (S.reduced) {
    out.textContent = text;
    return;
  }
  const caret = document.createElement("span");
  caret.className = "caret";
  caret.setAttribute("aria-hidden", "true");
  p.appendChild(caret);
  sc.defer(() => {
    out.textContent = text;
    caret.remove();
  });
  for (let i = 1; i <= text.length; i++) {
    if (!sc.alive) return;
    out.textContent = text.slice(0, i);
    await sc.sleep(18 + Math.random() * 26);
  }
  await sc.sleep(500);
  caret.remove();
}

function initReveals(sc) {
  const reveals = $$("#main .reveal");
  if (!("IntersectionObserver" in window) || root().hasAttribute("data-fallback")) {
    reveals.forEach((el) => el.classList.add("in"));
    $$("#main .cmd").forEach((p) => p.classList.add("typed"));
    return;
  }
  const io = sc.observe(
    new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.add("in");
          io.unobserve(e.target);
          $$("[data-scramble]", e.target).forEach((b) => scramble(b, b.dataset.scramble, 900, sc));
        }),
      { threshold: 0.1, rootMargin: "0px 0px -5% 0px" },
    ),
  );
  reveals.forEach((el) => io.observe(el));

  const cmdIO = sc.observe(
    new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            cmdIO.unobserve(e.target);
            typeCmd(e.target, sc);
          }
        }),
      { threshold: 0.8 },
    ),
  );
  $$("#main .cmd").forEach((p) => {
    if (p.classList.contains("typed")) return;
    cmdIO.observe(p);
  });
}

function initSpy(sc) {
  if (!isHome()) {
    $$("#tree a[data-sec]").forEach((a) => a.setAttribute("aria-current", "false"));
    S.activeSection = "";
    return;
  }
  const ids = S.data.sections.map((s) => s.id);
  const spy = sc.observe(
    new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) setActive(e.target.id === "top" ? "" : e.target.id);
        }),
      { rootMargin: "-45% 0px -54% 0px" },
    ),
  );
  ["top", ...ids].forEach((id) => {
    const el = document.getElementById(id);
    if (el) spy.observe(el);
  });
  sc.defer(() => {
    S.activeSection = "";
    $$("#tree a[data-sec]").forEach((a) => a.setAttribute("aria-current", "false"));
  });
}

/* ───────────────────────── 9. HERO: NAME, TYPED TITLES, NETWORK GRAPH ───────────────────────── */
async function typeLoop(el, items, sc) {
  if (S.reduced || items.length < 2) {
    el.textContent = items[0] || "";
    return;
  }
  for (let i = 0; sc.alive; i++) {
    const t = items[i % items.length];
    for (let k = 1; k <= t.length && sc.alive; k++) {
      el.textContent = t.slice(0, k);
      await sc.sleep(46 + Math.random() * 44);
    }
    await sc.sleep(1800);
    for (let k = t.length; k >= 0 && sc.alive; k--) {
      el.textContent = t.slice(0, k);
      await sc.sleep(20);
    }
    await sc.sleep(280);
  }
}

function initHero(sc) {
  const hero = $("#top");
  const nameEl = $("#heroName span");
  if (!hero || !nameEl) return;
  const typed = $("#typed");
  (S.booted || Promise.resolve()).then(() => {
    if (!sc.alive) return;
    scramble(nameEl, NAME(), 1300, sc);
    if (typed) typeLoop(typed, S.data.titles, sc);
  });
  sc.defer(() => {
    nameEl.textContent = NAME();
    if (typed) typed.textContent = S.data.titles[0] || "";
  });
  initNet(sc, hero);
}

/* Network graph: nodes drift, link when close, lean away from the pointer; now and then one
   lights up as a threat and is "contained". Paused when the hero is off screen. */
function initNet(sc, hero) {
  const cv = $("#net");
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const LINK = 150;
  const mouse = { x: -9999, y: -9999 };
  const C = S.C;
  let W = 0;
  let H = 0;
  let nodes = [];
  let packets = [];
  let running = false;
  let onScreen = true;
  let raf = 0;
  let tPrev = 0;
  let nextHot = 1800;
  let nextPacket = 500;

  function resize() {
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const widthChanged = Math.abs(r.width - W) > 1;
    W = r.width;
    H = r.height;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (widthChanged || !nodes.length) {
      const n = Math.round(clamp((W * H) / 9500, 26, 120));
      nodes = Array.from({ length: n }, () => ({ x: rand(0, W), y: rand(0, H), vx: rand(-0.16, 0.16), vy: rand(-0.16, 0.16), r: rand(1, 2.1), hot: 0 }));
      packets = [];
    }
    draw(0);
  }
  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    if (dt)
      for (const n of nodes) {
        n.x += n.vx * dt * 0.06;
        n.y += n.vy * dt * 0.06;
        const dx = n.x - mouse.x;
        const dy = n.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 22500 && d2 > 1) {
          const d = Math.sqrt(d2);
          const f = (1 - d / 150) * 0.7;
          n.x += (dx / d) * f;
          n.y += (dy / d) * f;
        }
        if (n.x < -20) n.x = W + 20;
        else if (n.x > W + 20) n.x = -20;
        if (n.y < -20) n.y = H + 20;
        else if (n.y > H + 20) n.y = -20;
        if (n.hot > 0) n.hot = Math.max(0, n.hot - dt / 2600);
      }
    ctx.lineWidth = 1;
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < LINK * LINK) {
          ctx.strokeStyle = rgb(C.accent, (1 - Math.sqrt(d2) / LINK) * 0.3);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    for (const n of nodes) {
      const d = Math.hypot(n.x - mouse.x, n.y - mouse.y);
      if (d < 190) {
        ctx.strokeStyle = rgb(C.accent, (1 - d / 190) * 0.5);
        ctx.beginPath();
        ctx.moveTo(n.x, n.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.stroke();
      }
    }
    for (const n of nodes) {
      if (n.hot > 0) {
        const col = n.hot > 0.45 ? C.alert : C.accent;
        ctx.strokeStyle = rgb(col, Math.min(1, n.hot * 2) * 0.7);
        ctx.beginPath();
        ctx.arc(n.x, n.y, 5 + (1 - n.hot) * 16, 0, 6.283);
        ctx.stroke();
        ctx.fillStyle = rgb(col, 0.95);
        ctx.beginPath();
        ctx.arc(n.x, n.y, 2.6, 0, 6.283);
        ctx.fill();
      } else {
        ctx.fillStyle = rgb(C.accent, 0.7);
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, 6.283);
        ctx.fill();
      }
    }
    for (const p of packets) {
      const x = p.a.x + (p.b.x - p.a.x) * p.t;
      const y = p.a.y + (p.b.y - p.a.y) * p.t;
      ctx.fillStyle = rgb(C.accent, 1 - Math.abs(p.t - 0.5) * 1.4);
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, 6.283);
      ctx.fill();
    }
  }
  function spawnPacket() {
    const a = pick(nodes);
    let best = null;
    let bd = LINK * LINK;
    for (const b of nodes) {
      if (b === a) continue;
      const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
      if (d2 < bd && Math.random() < 0.6) {
        best = b;
        bd = d2;
      }
    }
    if (best) packets.push({ a, b: best, t: 0, dur: rand(500, 900) });
  }
  function loop(t) {
    if (!sc.alive) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(50, t - (tPrev || t));
    tPrev = t;
    if ((nextHot -= dt) <= 0) {
      pick(nodes).hot = 1;
      nextHot = rand(2600, 5200);
    }
    if ((nextPacket -= dt) <= 0) {
      spawnPacket();
      nextPacket = rand(300, 800);
    }
    packets = packets.filter((p) => (p.t += dt / p.dur) < 1);
    draw(dt);
  }
  function sync() {
    const want = onScreen && !document.hidden && !S.reduced && sc.alive;
    if (want && !running) {
      running = true;
      tPrev = 0;
      raf = requestAnimationFrame(loop);
    } else if (!want && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  }

  sc.on(hero, "pointermove", (e) => {
    const r = cv.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  });
  sc.on(hero, "pointerleave", () => {
    mouse.x = mouse.y = -9999;
  });
  if ("ResizeObserver" in window) sc.observe(new ResizeObserver(resize)).observe(cv);
  else sc.on(window, "resize", resize);
  if ("IntersectionObserver" in window)
    sc.observe(
      new IntersectionObserver((es) => {
        onScreen = es[0].isIntersecting;
        sync();
      }),
    ).observe(hero);
  sc.on(document, "visibilitychange", sync);
  const repaint = () => {
    if (!running) draw(0);
  };
  S.themeListeners.add(repaint);
  sc.defer(() => {
    S.themeListeners.delete(repaint);
    cancelAnimationFrame(raf);
    running = false;
  });
  resize();
  sync();
}

/* ───────────────────────── 10. SKILLS: AUDIT RUN + RADAR ───────────────────────── */
function initSkills(sc) {
  const list = $("#auditList");
  if (!list) return;
  const rows = $$(".audit-row", list);
  const state = $("#auditState");
  const sum = $("#auditSum");
  const radar = $("#radar");
  rows.forEach((row) => {
    row.classList.remove("run", "done");
    $(".audit-tag", row).textContent = "[ -- ]";
    $(".audit-pct", row).textContent = "--";
  });
  if (sum) sum.textContent = "";
  let ran = false;
  async function run() {
    if (ran) return;
    ran = true;
    state.textContent = "scanning";
    state.className = "warn";
    for (const row of rows) {
      if (!sc.alive) return;
      const lvl = +row.dataset.level;
      const tag = $(".audit-tag", row);
      const pct = $(".audit-pct", row);
      row.classList.add("run");
      tag.textContent = "[SCAN]";
      if (!S.reduced) {
        const t0 = performance.now();
        const dur = 360;
        for (let k = 0; k < 1 && sc.alive; ) {
          k = clamp((performance.now() - t0) / dur, 0, 1);
          pct.textContent = Math.round(lvl * k) + "%";
          await nextFrame();
        }
      }
      pct.textContent = lvl + "%";
      row.classList.replace("run", "done");
      tag.textContent = "[PASS]";
    }
    state.textContent = "secure";
    state.className = "ok";
    await typeSegs(sum, ["> ", [`${rows.length}/${rows.length} checks passed`, "ok"], ", 0 vulnerabilities found\n> overall posture: ", ["SECURE", "ok"]], 2, sc);
  }
  if ("IntersectionObserver" in window) {
    const io = sc.observe(
      new IntersectionObserver(
        (es) =>
          es.forEach((e) => {
            if (!e.isIntersecting) return;
            io.unobserve(e.target);
            if (e.target === list) run();
            else if (radar) radar.classList.add("in");
          }),
        { threshold: 0.25 },
      ),
    );
    io.observe(list);
    if (radar) io.observe(radar);
  } else {
    run();
    if (radar) radar.classList.add("in");
  }
}

/* ───────────────────────── 12. FILTERS: CASE FILES AND POSTS ───────────────────────── */
function initFilterSet(sc, { group, grid, itemSelector, search, stackChip, countEl, emptyEl, readUrl }) {
  if (!group || !grid) return;
  const items = $$(itemSelector, grid);
  const state = { cat: "All", query: "", stack: "" };
  let token = 0;
  const matches = (el) =>
    (state.cat === "All" || (el.dataset.cat || "").split(" ").includes(state.cat)) &&
    (!state.query || (el.dataset.search || el.textContent.toLowerCase()).includes(state.query)) &&
    (!state.stack || (el.dataset.stack || "").split("|").includes(state.stack));
  const finish = () => {
    const shown = items.filter((c) => !c.hidden).length;
    if (countEl) countEl.textContent = String(shown);
    if (emptyEl) emptyEl.hidden = shown > 0;
  };

  /* FLIP: leaving items fade, the rest slide to their new places */
  async function apply(animate = true) {
    const my = ++token;
    $$(".filter", group).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === state.cat)));
    if (!animate || S.reduced || !grid.animate) {
      items.forEach((c) => {
        c.hidden = !matches(c);
        c.classList.add("in");
      });
      finish();
      return;
    }
    const leaving = items.filter((c) => !c.hidden && !matches(c));
    await Promise.all(
      leaving.map((c) =>
        c
          .animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.94)" }], { duration: 170, easing: "ease-in", fill: "forwards" })
          .finished.catch(() => {}),
      ),
    );
    if (my !== token || !sc.alive) return;
    const before = new Map(items.filter((c) => !c.hidden && matches(c)).map((c) => [c, c.getBoundingClientRect()]));
    items.forEach((c) => {
      c.getAnimations().forEach((a) => a.cancel());
      c.hidden = !matches(c);
      c.classList.add("in");
    });
    items
      .filter((c) => !c.hidden)
      .forEach((c) => {
        const a = before.get(c);
        const b = c.getBoundingClientRect();
        if (a) {
          const dx = a.left - b.left;
          const dy = a.top - b.top;
          if (dx || dy) c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 440, easing: "cubic-bezier(.22,.8,.24,1)" });
        } else {
          c.animate([{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }], { duration: 340, easing: "ease-out" });
        }
      });
    finish();
  }

  sc.on(group, "click", (e) => {
    const b = e.target.closest(".filter");
    if (!b) return;
    state.cat = b.dataset.filter;
    apply(true);
  });
  if (search) {
    sc.on(search, "input", () => {
      state.query = search.value.trim().toLowerCase();
      apply(false);
    });
  }
  const setStack = (value) => {
    state.stack = (value || "").toLowerCase();
    if (stackChip) {
      stackChip.hidden = !state.stack;
      const name = $("#stackName", stackChip);
      if (name) name.textContent = value || "";
    }
  };
  if (stackChip) {
    sc.on(stackChip, "click", () => {
      setStack("");
      try {
        const url = new URL(location.href);
        url.searchParams.delete("stack");
        history.replaceState(history.state, "", url.pathname + url.search + url.hash);
      } catch (e) {
        /* ignore */
      }
      apply(true);
    });
  }
  if (readUrl) {
    try {
      const params = new URLSearchParams(location.search);
      const stack = params.get("stack");
      const tag = params.get("tag");
      if (stack) setStack(stack);
      if (tag && $$(".filter", group).some((b) => b.dataset.filter === tag)) state.cat = tag;
      if (stack || tag) apply(false);
    } catch (e) {
      /* ignore */
    }
  }
  finish();
}

function initCaseGrid(sc) {
  initFilterSet(sc, {
    group: $("#filters"),
    grid: $("#cases"),
    itemSelector: ".case",
    search: $("#caseSearch"),
    stackChip: $("#stackChip"),
    countEl: $("#caseCount"),
    emptyEl: $("#casesEmpty"),
    readUrl: S.path === "/projects",
  });
  initFilterSet(sc, { group: $("#postFilters"), grid: $("#postLog"), itemSelector: ".post" });
}

/* ───────────────────────── 13. CAREER LOG: LINES TYPE OUT ONE BY ONE ───────────────────────── */
const logSegs = new WeakMap();
function readSegments(line) {
  if (logSegs.has(line)) return logSegs.get(line);
  const segs = [];
  line.childNodes.forEach((n) => {
    if (n.nodeType === 3) segs.push(n.data);
    else if (n.nodeType === 1 && !n.classList.contains("caret")) segs.push([n.textContent, n.className]);
  });
  logSegs.set(line, segs);
  return segs;
}
function initLog(sc) {
  const lines = $$("#log .log-line");
  if (!lines.length) return;
  lines.forEach(readSegments);
  let queue = Promise.resolve();
  const type = async (line) => {
    if (!sc.alive) return;
    line.textContent = "";
    line.classList.add("typed");
    await typeSegs(line, readSegments(line), 3, sc);
    if (line.id === "liveLine") {
      const caret = document.createElement("span");
      caret.className = "caret";
      caret.setAttribute("aria-hidden", "true");
      line.appendChild(caret);
    }
  };
  if (!("IntersectionObserver" in window) || root().hasAttribute("data-fallback")) {
    lines.forEach((l) => l.classList.add("typed"));
    return;
  }
  const io = sc.observe(
    new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          queue = queue.then(() => type(e.target));
        }),
      { threshold: 0.9 },
    ),
  );
  lines.forEach((l) => {
    if (l.classList.contains("typed")) return;
    io.observe(l);
  });
  sc.defer(() => {
    lines.forEach((l) => {
      if (l.classList.contains("typed")) return;
      l.classList.add("typed");
    });
  });
}

/* ───────────────────────── 14. ACCESS BADGES: 3D TILT + HOLOGRAM ───────────────────────── */
function initBadges(sc) {
  if (S.reduced || !S.finePointer) return;
  $$(".badge-wrap").forEach((wrap) => {
    const b = $(".badge", wrap);
    sc.on(wrap, "pointermove", (e) => {
      const r = wrap.getBoundingClientRect();
      const x = clamp((e.clientX - r.left) / r.width, 0, 1);
      const y = clamp((e.clientY - r.top) / r.height, 0, 1);
      b.classList.add("tilting");
      b.style.setProperty("--ry", `${(x - 0.5) * 22}deg`);
      b.style.setProperty("--rx", `${(0.5 - y) * 18}deg`);
      b.style.setProperty("--mx", `${x * 100}%`);
      b.style.setProperty("--my", `${y * 100}%`);
    });
    sc.on(wrap, "pointerleave", () => {
      b.classList.remove("tilting");
      b.style.setProperty("--rx", "0deg");
      b.style.setProperty("--ry", "0deg");
    });
  });
}

/* ───────────────────────── 15. CONTACT: SECURE CHANNEL ───────────────────────── */
function initContact(sc) {
  const form = $("#contactForm");
  if (!form) return;
  const tx = $("#tx");
  const btn = $("#sendBtn");
  const state = $("#chanState");
  const c = S.data.contact || {};
  const fields = [
    ["f-name", "e-name", (v) => (v.trim() ? "" : "Add your name so I know who is writing.")],
    ["f-email", "e-email", (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? "" : "Add an email address I can reply to, like name@company.com.")],
    ["f-msg", "e-msg", (v) => (v.trim().length >= 10 ? "" : "Write a short message of at least 10 characters.")],
  ];
  const check = ([id, errId, test]) => {
    const inp = $("#" + id);
    const err = $("#" + errId);
    const msg = test(inp.value);
    err.textContent = msg;
    err.hidden = !msg;
    inp.closest(".field").classList.toggle("bad", !!msg);
    inp.setAttribute("aria-invalid", String(!!msg));
    return msg ? inp : null;
  };
  fields.forEach((f) =>
    sc.on($("#" + f[0]), "input", () => {
      if ($("#" + f[0]).closest(".field").classList.contains("bad")) check(f);
    }),
  );
  const line = async (segs, cls) => {
    const li = document.createElement("li");
    if (cls) li.className = cls;
    tx.appendChild(li);
    await typeSegs(li, segs, 3, sc);
  };
  const pause = (ms) => (S.reduced ? Promise.resolve() : sc.sleep(ms));

  sc.on(form, "submit", async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    const bad = fields.map(check).filter(Boolean);
    if (bad.length) {
      bad[0].focus();
      return;
    }
    const name = $("#f-name").value.trim();
    const email = $("#f-email").value.trim();
    const msg = $("#f-msg").value.trim();
    const digest = sha256(`${name}\n${email}\n${msg}`);
    btn.disabled = true;
    tx.hidden = false;
    tx.innerHTML = "";
    state.textContent = "handshake";
    state.className = "warn";
    await line(["> Encrypting message (AES-256-GCM)... ", ["done", "ok"]]);
    await pause(380);
    await line(["> Generating SHA-256 hash... ", [digest.slice(0, 32) + "…", "ok"]]);
    await pause(380);
    await line(["> Transmitting via secure channel..."]);
    await pause(480);
    if (!c.email) {
      await line([["✖ No contact address is configured. ", "err"], "Use one of the direct lines instead."]);
      state.textContent = "failed";
      state.className = "err";
      btn.disabled = false;
      return;
    }
    const a = document.createElement("a");
    a.href = `mailto:${c.email}?subject=${encodeURIComponent("Portfolio contact from " + name)}&body=${encodeURIComponent(`${msg}\n\n${name}\n${email}\n\nSHA-256: ${digest}`)}`;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    await line([["✔ Message packaged. ", "ok"], "Your mail client should open with it ready. Press send there to deliver it."]);
    await line(["  Nothing opened? Write to ", { t: c.email, href: `mailto:${c.email}` }, " directly."]);
    state.textContent = "ready to send";
    state.className = "ok";
    btn.disabled = false;
  });
}

/* ───────────────────────── 16. CASE FILE PAGES: SCREENSHOTS AND CONTENTS ───────────────────────── */
function initScreens(sc) {
  const links = $$("#main a[data-screen]");
  if (!links.length || !viewer.open) return;
  const list = links.map((a) => {
    const img = $("img", a);
    return {
      src: a.getAttribute("href"),
      alt: img ? img.alt : "",
      caption: a.dataset.caption || (img ? img.alt : ""),
      width: +a.dataset.width || 1600,
      height: +a.dataset.height || 1000,
    };
  });
  sc.on(document, "click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("#main a[data-screen]") : null;
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    viewer.list = list;
    viewer.open(links.indexOf(a));
  });
}

function initToc(sc) {
  const toc = $(".toc");
  if (!toc || !("IntersectionObserver" in window)) return;
  const links = $$("a[data-toc]", toc);
  const spy = sc.observe(
    new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (!e.isIntersecting) return;
          links.forEach((a) => a.setAttribute("aria-current", String(a.dataset.toc === e.target.id)));
        }),
      { rootMargin: "-30% 0px -60% 0px" },
    ),
  );
  $$(".dossier-sec").forEach((s) => spy.observe(s));
}

function initNotFound() {
  const el = $("#nfPath");
  if (!el) return;
  el.textContent = location.pathname;
  const cmd = $("#main .cmd");
  if (cmd) {
    cmd.dataset.cmd = `cd ${location.pathname}`;
    const text = $(".cmd-text", cmd);
    if (text) text.textContent = cmd.dataset.cmd;
  }
}

/* ───────────────────────── 17. ENTRY POINTS ───────────────────────── */
export function startChrome(options) {
  const sc = scope();
  const el = root();
  S.data = options.data;
  if (typeof options.navigate === "function") S.navigate = options.navigate;
  S.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  S.finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  S.path = location.pathname;
  const fallback = el.hasAttribute("data-fallback");
  if (!fallback) el.classList.add("js");
  const run = (fn) => {
    try {
      return fn(sc);
    } catch (err) {
      console.error("Portfolio console:", err);
      return null;
    }
  };
  refreshColors();
  run(initStrip);
  run(initInternalLinks);
  run(initReport);
  run(initViewer);
  S.term = run(initTerminal);
  run(initCursor);
  run(initMagnets);
  run(initCopy);
  run(initEggs);
  el.setAttribute("data-runtime", "ready");
  S.booted = fallback ? Promise.resolve() : run(runBoot) || Promise.resolve();
  if (!S.booted.then) S.booted = Promise.resolve();
  sc.defer(() => {
    S.term = null;
  });
  return () => sc.dispose();
}

export function startPage(options) {
  const sc = scope();
  const path = (options && options.path) || location.pathname;
  const first = S.lastPath === null;
  const changed = S.lastPath !== path;
  S.path = path;
  S.lastPath = path;
  if (!S.data) return () => sc.dispose();
  S.activeSection = "";
  S.cwd = cwdForPath(path);
  paintCwd();
  const run = (fn) => {
    try {
      fn(sc);
    } catch (err) {
      console.error("Portfolio console:", err);
    }
  };
  run(initNotFound);
  run(initReveals);
  run(initSpy);
  run(initHero);
  run(initSkills);
  run(initCaseGrid);
  run(initLog);
  run(initBadges);
  run(initContact);
  run(initScreens);
  run(initToc);
  if (S.updateScan) S.updateScan();
  const main = $("#main");
  if (!first && changed && main && main.animate && !S.reduced) {
    main.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 360, easing: "cubic-bezier(.22,.8,.24,1)" });
  }
  return () => sc.dispose();
}
