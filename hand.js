"use strict";
/* The hand: front camera -> 21 points -> shape, pointer and pinches.
   Runs on the phone; no picture is stored or sent. */

const HandMath = (() => {
  const PINCH_ON = .26, PINCH_OFF = .40;
  /* lm: 21 [x, y] in a mirrored image, 0..1. Returns the shape and thumb-to-index distance in palm sizes. */
  function classify(lm, aspect) {
    const d = (a, b) => Math.hypot((lm[a][0] - lm[b][0]) * aspect, lm[a][1] - lm[b][1]);
    const palm = Math.max(d(0, 9), d(5, 17) * 1.2, 1e-4);
    const out = (tip, pip) => d(tip, 0) > d(pip, 0) * 1.12;
    const fingers = [out(8, 6), out(12, 10), out(16, 14), out(20, 18)].map(Number).join("");
    const thumb = d(4, 17) > d(3, 17) * 1.12 && d(4, 5) > palm * .45;
    // In a fist the thumb also touches the index finger, but there the fingertip is back near the palm.
    const pinch = d(8, 0) > d(5, 0) * 1.12 ? d(4, 8) / palm : 9;
    const pose = { "0000": thumb ? "move" : "fist", 1000: thumb ? "move" : "one", 1100: "scroll", 1110: "three", 1111: "open" }[fingers] || "move";
    return { pose, pinch, count: [...fingers].filter((f) => f === "1").length + (thumb && pinch > PINCH_ON ? 1 : 0) };
  }
  const anchor = (lm) => [(lm[5][0] + lm[9][0]) / 2, (lm[5][1] + lm[9][1]) / 2];   // knuckles stay steady in a pinch

  /* One Euro filter: steady when the hand is still, quick when it moves. */
  function euro(minCutoff = 1.8, beta = 6) {
    let x = null, dx = 0, last = 0;
    const alpha = (cutoff, dt) => { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };
    const f = (v, t) => {
      if (x === null) { x = v; last = t; return v; }
      const dt = Math.max(t - last, .001);
      last = t;
      dx += alpha(1, dt) * ((v - x) / dt - dx);
      x += alpha(minCutoff + beta * Math.abs(dx), dt) * (v - x);
      return x;
    };
    f.reset = () => { x = null; dx = 0; };
    return f;
  }

  function tracker() {
    const fx = euro(), fy = euro();
    let pos = null, from = null, off = [0, 0], down = false, drag = false, pose = "none", next = "none", since = 0;
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const t = {
      margin: .21, box: null,
      map: (p) => t.box ? [clamp((p[0] - t.box[0]) / (t.box[2] - t.box[0])), clamp((p[1] - t.box[1]) / (t.box[3] - t.box[1]))] : p.map((v) => clamp((v - t.margin) / (1 - 2 * t.margin))),
      lost() { fx.reset(); fy.reset(); pos = null; off = [0, 0]; down = drag = false; pose = next = "none"; },
      /* Returns {x, y, down, pinched, pose}; pinched is true once, when a pinch starts. */
      update(lm, now, aspect) {
        const c = classify(lm, aspect), m = t.map(anchor(lm)), raw = [fx(m[0], now), fy(m[1], now)];
        const was = down;
        down = c.pinch < (down ? PINCH_OFF : PINCH_ON);
        const pinched = down && !was;
        if (!pos) pos = raw;
        if (pinched) { from = pos; drag = false; }
        // A pinch holds the pointer still until the hand clearly moves, then drags without a jump.
        if (down && !drag && Math.hypot(raw[0] + off[0] - from[0], raw[1] + off[1] - from[1]) > .035) { drag = true; off = [pos[0] - raw[0], pos[1] - raw[1]]; }
        if (!down || drag) { off = off.map((v) => v * .88); pos = [clamp(raw[0] + off[0]), clamp(raw[1] + off[1])]; }
        const shape = c.pinch < PINCH_OFF ? "pinch" : c.pose;
        if (shape !== next) { next = shape; since = now; }
        if (now - since >= .12) pose = next;
        return { x: pos[0], y: pos[1], down, pinched, pose };
      },
    };
    return t;
  }
  return { classify, anchor, tracker, PINCH_OFF };
})();

const Hand = (() => {
  const video = $("cam"), box = $("cam-box"), track = HandMath.tracker();
  let model = null, worker = null, waiting = false, failures = 0, loading = null, stream = null, lock = null, run = 0, hands = 1, steer = null, back = false;

  /* The worker keeps games smooth. Where it can't run, the same model runs on the page itself. */
  function startWorker() {
    return new Promise((resolve, reject) => {
      const w = new Worker("hand-worker.js"), timer = setTimeout(() => stop("timeout"), 90000);
      const stop = (why) => { clearTimeout(timer); w.terminate(); reject(new Error(why)); };
      w.onerror = (e) => stop(e.message);
      w.onmessage = ({ data }) => {
        if (data.failed) return stop(data.failed);
        clearTimeout(timer);
        w.onerror = (e) => { console.warn(e.message); dropWorker(); };
        w.onmessage = ({ data: d }) => {
          waiting = false;
          if (d.error) { console.warn(d.error); if (++failures > 5) dropWorker(); return; }
          failures = 0;
          if (d.id === run) read(d.found, d.now / 1000, d.aspect);
        };
        resolve(w);
      };
      w.postMessage({ start: hands, now: performance.now() });
    });
  }
  function dropWorker() { worker?.terminate(); worker = null; waiting = false; canWork = false; loading = null; if (state.camera) load().catch(console.warn); }
  let canWork = typeof Worker === "function" && typeof OffscreenCanvas === "function" && typeof createImageBitmap === "function";
  function load() {
    loading ??= (async () => {
      if (canWork) { try { worker = await startWorker(); worker.postMessage({ hands }); return; } catch (e) { console.warn("worker:", e.message); canWork = false; } }
      const { FilesetResolver, HandLandmarker } = await import("./vendor/vision_bundle.mjs");
      const files = await FilesetResolver.forVisionTasks(new URL("vendor/wasm", document.baseURI).href);
      model = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: "vendor/hand_landmarker.task", delegate: "CPU" }, runningMode: "VIDEO", numHands: hands });
    })().catch((e) => { loading = null; throw e; });
    return loading;
  }
  const ERRORS = { NotAllowedError: PC ? "אין אישור למצלמה. אפשר אותה בהגדרות האתר בדפדפן, ובהגדרות Windows > פרטיות > מצלמה" : "אין אישור למצלמה. בהגדרות האייפון חפש Chrome או Safari, אפשר מצלמה ופתח שוב", NotFoundError: "לא נמצאה מצלמה", NotReadableError: PC ? "המצלמה בשימוש בתוכנה אחרת. אם SHIMI הרגיל פתוח, סגור אותו" : "המצלמה בשימוש באפליקציה אחרת" };

  async function camera(on) {
    const id = ++run;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null; steer = null; video.srcObject = null; box.hidden = true;
    lock?.release().catch(() => {}); lock = null;
    track.lost();
    Object.assign(state, { camera: on, hand: false, pose: "none", error: "", points: [] });
    HandPointer.lost();
    if (!on) return;
    try {
      state.error = "מפעיל את המצלמה...";
      if (!navigator.mediaDevices) throw new Error("המצלמה עובדת רק בכתובת מאובטחת (https)");
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: back ? "environment" : "user", width: { ideal: 640 }, height: { ideal: 480 } } });
      if (id !== run) return s.getTracks().forEach((t) => t.stop());
      stream = s; video.srcObject = s; box.hidden = false;
      await video.play();
      navigator.wakeLock?.request("screen").then((l) => { if (id === run) lock = l; else l.release(); }, () => {});   // hands-free: keep the screen on
      state.error = model || worker ? "" : "טוען את זיהוי היד. בפעם הראשונה זה לוקח קצת זמן...";
      await load();
      if (id !== run) return;
      state.error = "";
      requestAnimationFrame(() => loop(id, -1));
    } catch (e) {
      if (id !== run) return;
      console.warn(e);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null; box.hidden = true; state.camera = false;
      state.error = ERRORS[e.name] || (e.message?.startsWith("המצלמה") ? e.message : "זיהוי היד לא נטען. בדוק את החיבור לאינטרנט ונסה שוב");
    }
  }
  function loop(id, seen) {
    if (id !== run) return;
    if (!waiting && video.currentTime !== seen && video.videoWidth) {
      seen = video.currentTime;
      const now = performance.now();
      const aspect = video.videoWidth / video.videoHeight;
      if (worker) {
        waiting = true;
        createImageBitmap(video).then((picture) => { if (worker) worker.postMessage({ picture, now, aspect, id }, [picture]); else picture.close(); }, (e) => { waiting = false; console.warn(e); if (++failures > 5) dropWorker(); });
      } else if (model) { try { read(model.detectForVideo(video, now).landmarks, now / 1000, aspect); } catch (e) { console.warn(e); } }
    }
    requestAnimationFrame(() => loop(id, seen));
  }
  function read(found, now, aspect) {
    const all = found.map((lm) => lm.map((p) => [back ? p.x : 1 - p.x, p.y]));       // the front camera works like a mirror
    state.points = all; state.aspect = aspect;
    HandArt.draw($("bones"), all, aspect);
    if (!all.length) { state.hand = false; state.pose = "none"; steer = null; track.lost(); HandPointer.lost(); return; }
    const far = (lm) => { const a = HandMath.anchor(lm); return Math.hypot(a[0] - steer[0], a[1] - steer[1]); };
    if (steer) all.sort((a, b) => far(a) - far(b));                    // stay with the same hand
    steer = HandMath.anchor(all[0]);
    state.fingers = HandMath.classify(all[0], aspect).count;
    track.box = back ? null : info.settings.box;
    track.margin = .09 + .24 * info.settings.sensitivity / 100;
    const p = track.update(all[0], now, aspect);
    state.hand = true; state.pose = p.pose;
    HandPointer.hand(p, all.map((lm) => { const [x, y] = track.map(HandMath.anchor(lm)); return { x, y }; }));
  }
  function players(n) { if (n !== hands) { hands = n; worker?.postMessage({ hands: n }); model?.setOptions({ numHands: n }); } }

  /* iOS freezes the camera in the background. Switch it off, and back on when returning. */
  let resume = false;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { resume = state.camera; if (resume) camera(false); } else if (resume) { resume = false; camera(true); }
  });
  /* A sharper picture while taking photos. */
  const sharp = (on) => stream?.getVideoTracks()[0]?.applyConstraints(on ? { width: { ideal: 1280 }, height: { ideal: 960 } } : { width: { ideal: 640 }, height: { ideal: 480 } }).catch(() => {});
  /* The back camera, for a room with virtual things in it. */
  function flip(on) { if (on !== back) { back = on; if (state.camera) camera(true); } }
  return { camera, players, read, sharp, video, flip, get back() { return back; }, get smooth() { return !!worker; } };
})();

/* The hand as lines and dots, live. */
const HandArt = (() => {
  const LINES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
  /* hands: lists of 21 [x, y] in canvas pixels. */
  function lines(g, hands, size) {
    g.lineCap = g.lineJoin = "round";
    for (const [n, lm] of hands.entries()) {
      g.strokeStyle = n ? "#ffc857" : "#5ad1c8"; g.lineWidth = size * 1.6;
      for (const line of LINES) { g.beginPath(); line.forEach((i) => g.lineTo(...lm[i])); g.stroke(); }
      for (let i = 0; i < 21; i++) { g.fillStyle = i === 4 || i === 8 ? "#ff7a59" : "#eef2f5"; g.beginPath(); g.arc(...lm[i], size * (i % 4 || !i ? 1.4 : 2.4), 0, 7); g.fill(); }
    }
  }
  function paint(g, hands, aspect, x, y, w, ht) {
    const tall = Math.min(ht, w / aspect), wide = tall * aspect, x0 = x + (w - wide) / 2, y0 = y + (ht - tall) / 2;
    lines(g, hands.map((lm) => lm.map((p) => [x0 + p[0] * wide, y0 + p[1] * tall])), Math.max(1.5, tall / 90));
  }
  function draw(canvas, hands, aspect = 1) {
    const w = canvas.clientWidth, ht = canvas.clientHeight, k = devicePixelRatio;
    if (!w) return;
    if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(ht * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(ht * k); }
    const g = canvas.getContext("2d");
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, ht);
    paint(g, hands, aspect, 0, 0, w, ht);
  }
  return { draw, paint, lines };
})();

/* Where the hand (or a finger on the game itself) points on the screen, and what its gestures do.
   Pinch: press. Two fingers up: move up and down to scroll, sideways to change screen.
   A page can take the gestures over by setting HandPointer.gestures = { pinch, double, swipe, scroll }. */
const HandPointer = (() => {
  const p = { x: innerWidth / 2, y: innerHeight / 2, seen: false, down: false, hands: [], onPinch: null, gestures: null, mute: false, byTouch: false }, dot = $("pointer");
  let grip = null, pending = null, touched = false, target = null, last = -1e9, hovered = null, touching = false, on = false;
  /* In the hologram the real hand is on show and holds things, so there it presses no buttons. */
  const inHolo = () => page === "holo" && !Quick.shown && !$("dialog").open;
  const under = () => inHolo() || p.mute ? null : document.elementFromPoint(p.x, p.y)?.closest("button, a, select, input, textarea, label");
  const inGame = () => page === "games" && !$("game-room").hidden;
  let fist = 0, fistDone = false;
  const finger = () => toast(PC ? "כאן צריך לחיצה של עכבר" : "כאן האייפון דורש מגע של אצבע");
  /* Two quick pinches do the second action; one does the first, once it is clear that no other follows. */
  function twice(key, one, two) {
    if (pending?.key === key) { clearTimeout(pending.id); pending = null; two(); return; }
    if (pending) { clearTimeout(pending.id); pending.one(); }
    pending = { key, one, id: setTimeout(() => { pending = null; one(); }, 450) };
  }
  function press(el) {
    if (el.tagName === "LABEL") { if (el.control) press(el.control); return; }
    if (el.tagName === "SELECT") { el.selectedIndex = (el.selectedIndex + 1) % el.options.length; el.dispatchEvent(new Event("change", { bubbles: true })); return; }
    if (el.type === "range") { const r = el.getBoundingClientRect(), k = (r.right - p.x) / r.width; el.value = Number(el.min) + Math.max(0, Math.min(1, k)) * (el.max - el.min); el.dispatchEvent(new Event("change", { bubbles: true })); return; }
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT" && !["checkbox", "radio"].includes(el.type) || el.target === "_blank") return finger();
    if (el.dataset.double !== undefined) twice(el, () => el.click(), () => el.dispatchEvent(new Event("twice")));
    else el.click();
  }
  function scroller() {
    if ($("dialog").open) return $("dialog");
    for (let el = document.elementFromPoint(p.x, p.y); el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    return $("p-" + page);
  }
  function gesture(h) {
    const x = h.x * innerWidth, y = h.y * innerHeight;
    grip ??= { x, y, last: y, axis: null };
    const dx = x - grip.x, dy = y - grip.y;
    if (!grip.axis) {
      if (Math.abs(dy) > 26 && Math.abs(dy) > Math.abs(dx)) { grip.axis = "y"; grip.last = y; }
      else if (Math.abs(dx) > innerWidth * .26 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        grip.axis = "x";                                    // once, until the fingers change
        if (p.gestures) p.gestures.swipe?.(dx > 0 ? 1 : -1); else if (inHolo()) Holo.step(dx > 0 ? 1 : -1); else if (!$("dialog").open && !Quick.shown) turn(dx > 0 ? 1 : -1);
      }
    } else if (grip.axis === "y") {
      if (p.gestures) p.gestures.scroll?.((grip.last - y) / innerHeight); else scroller().scrollBy(0, (grip.last - y) * 2.2);
      grip.last = y;
    }
  }
  p.hand = (h, hands) => {
    if (!on || touching) return;
    touched = p.byTouch = false;
    if (h.pose === "scroll" && !inGame() && !Quiz.active) { last = performance.now(); p.seen = true; p.down = false; gesture(h); return; }
    grip = null;
    if (h.pose !== "fist") { fist = 0; fistDone = false; }
    else if (!inGame() && !Quiz.active && !p.gestures) { fist ||= performance.now(); if (!fistDone && performance.now() - fist > 900) { fistDone = true; Quick.open(); } }
    p.gestures?.move?.(h);
    target = [h.x * innerWidth, h.y * innerHeight];
    if (!p.seen) [p.x, p.y] = target;
    last = performance.now();
    p.seen = true; p.down = h.down; p.hands = hands;
    if (h.pinched) { const el = under(); if (el) press(el); else if (!p.gestures) p.onPinch?.(); else if (p.gestures.double) twice("page", p.gestures.pinch, p.gestures.double); else p.gestures.pinch?.(); }
  };
  p.lost = () => { grip = null; fist = 0; p.gestures?.lost?.(); if (!touching) { p.down = false; p.hands = []; } };
  function draw() {
    if (!on) return;
    if (!touching) {
      if (target) { p.x += (target[0] - p.x) * .55; p.y += (target[1] - p.y) * .55; }
      if (performance.now() - last > 350 && !touched) p.seen = false;
    }
    const home = $("dialog").open ? $("dialog") : document.body;      // an open dialog covers everything outside it
    if (dot.parentNode !== home) home.append(dot);
    dot.hidden = !p.seen || touching || touched || inHolo() || p.mute;
    dot.classList.toggle("pinch", p.down);
    dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
    const el = p.seen && !touching && !touched ? under() : null;
    if (el !== hovered) { hovered?.classList.remove("hover"); el?.classList.add("hover"); hovered = el; }
    requestAnimationFrame(draw);
  }
  p.sync = () => {
    const want = needsCamera() || state.control;
    if (want === on) return;
    on = want; p.seen = p.down = touched = false; grip = null;
    if (want) requestAnimationFrame(draw); else { dot.hidden = true; hovered?.classList.remove("hover"); hovered = null; }
  };
  /* Touch works too, for whoever can't or won't use the camera. */
  const stage = $("game-stage");
  const touch = (e) => { p.x = e.clientX; p.y = e.clientY; p.hands = [{ x: e.clientX / innerWidth, y: (e.clientY - stage.getBoundingClientRect().top) / stage.clientHeight }]; };
  stage.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; touching = touched = p.byTouch = p.seen = p.down = true; touch(e); p.onPinch?.(); });
  addEventListener("pointermove", (e) => { if (touching) touch(e); });
  const end = () => { if (!touching) return; touching = false; p.down = false; target = null; last = performance.now(); };
  addEventListener("pointerup", end); addEventListener("pointercancel", end);
  return p;
})();

const needsCamera = () => page === "games" || page === "holo" || Quiz.active || Media.active;

/* Hand control on every screen, on and off. */
const POSES = { open: "יד פתוחה: הסמן זז", move: "הסמן זז", fist: "אגרוף", one: "אצבע אחת: הסמן זז", scroll: "שתי אצבעות: גלילה ומעבר מסך", three: "שלוש אצבעות", pinch: "צביטה: לחיצה" };
const Control = (() => {
  const handStatus = () => !state.camera ? "" : state.error || (state.hand ? POSES[state.pose] || "רואה את היד" : "הרם יד מול המצלמה");
  function show() {
    $("control").setAttribute("aria-pressed", String(state.control));
    $("control").setAttribute("aria-label", state.control ? "כבה שליטה ביד" : "הפעל שליטה ביד");
  }
  /* The camera is on only while something needs it. */
  function settle() { if (state.camera && !state.control && !needsCamera()) Hand.camera(false); }
  async function set(on) {
    state.control = on; show(); HandPointer.sync();
    if (page === "home") drawHome();
    if (page === "hand") drawHand();
    if (!on) return settle();
    if (!state.camera) await Hand.camera(true);
    if (!state.camera && state.control && !document.hidden) { toast(state.error || "המצלמה לא נפתחה", "error"); set(false); }
  }
  $("control").onclick = () => set(!state.control);
  setInterval(() => {
    const el = page === "home" ? $("hand-status") : page === "hand" ? $("hand-live") : null;
    if (!el || busyCal) return;
    const text = !state.control ? "" : handStatus() + (page === "hand" && state.hand ? `. אצבעות מורמות: ${state.fingers}` : "");
    if (el.textContent !== text) el.textContent = text;
  }, 150);
  /* Learns how far this hand comfortably moves. */
  let busyCal = false;
  async function calibrate() {
    if (busyCal) return;
    if (!state.control) await set(true);
    if (!state.control) return;
    busyCal = true;
    const el = $("hand-live"), xs = [], ys = [], until = performance.now() + 7000;
    while (performance.now() < until && page === "hand" && state.control) {
      el.textContent = `הזז את היד לכל הפינות שנוח לך להגיע אליהן: ${Math.ceil((until - performance.now()) / 1000)}`;
      if (state.hand && state.points[0]) { const a = HandMath.anchor(state.points[0]); xs.push(a[0]); ys.push(a[1]); }
      await sleep(50);
    }
    busyCal = false;
    if (page !== "hand" || !state.control) return;
    // The outer few readings are often slips.
    const ends = (v) => { v.sort((a, b) => a - b); const n = Math.floor(v.length * .04); return [v[n], v[v.length - 1 - n]]; };
    const [x0, x1] = xs.length > 30 ? ends(xs) : [0, 0], [y0, y1] = ys.length > 30 ? ends(ys) : [0, 0];
    if (x1 - x0 < .15 || y1 - y0 < .12) return toast("לא ראיתי מספיק תנועה. נסה שוב, עם תנועות גדולות יותר", "error");
    Store.set({ box: [x0, y0, x1, y1] }); toast("הכיול נשמר"); drawHand();
  }
  return { set, settle, show, calibrate };
})();
