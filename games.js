"use strict";
/* The games, played with the hand in front of the camera, or by touch. More are in arcade.js and arcade2.js. */

const Games = (() => {
  const C = { coral: "#ff7a59", aqua: "#5ad1c8", amber: "#ffc857", blue: "#93a8ff", pink: "#ff8fb8", text: "#eef2f5" };
  const COLORS = [C.coral, C.aqua, C.amber, C.blue];
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const stage = $("game-stage");
  let stop = null, current = null, myCamera = false;

  const score = (text) => { $("game-score").textContent = text; };
  function cover(title, text, button, action) {
    const c = h("div", { class: "cover" }, h("h2", {}, title), h("p", { class: "muted" }, text), h("button", { class: "btn main", onclick: () => { c.remove(); action(); } }, button));
    stage.append(c);
  }
  async function finish(points, text) {
    halt();
    const id = current;
    let best = false;
    try { best = await call("add_score", id, points); } catch (e) { console.warn(e); }
    if (current !== id) return;
    if (best) info.scores[id] = points;
    cover(best ? "שיא חדש!" : "סוף המשחק", text, "שחק שוב", () => start(id));
  }
  function halt() { if (stop) stop(); stop = null; HandPointer.onPinch = null; HandPointer.mute = false; document.body.classList.remove("ar"); }

  /* Canvas loop with the hand in canvas pixels. Waits while no hand is seen. */
  function canvasGame(frame, onDown, idle) {
    const canvas = h("canvas"), g = canvas.getContext("2d");
    stage.replaceChildren(canvas);
    const v = { g, w: 0, h: 0, x: 0, y: 0, t: 0 };
    const resize = () => {
      v.w = stage.clientWidth; v.h = stage.clientHeight;
      canvas.width = v.w * devicePixelRatio; canvas.height = v.h * devicePixelRatio;
      g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    };
    const place = () => { const r = canvas.getBoundingClientRect(); v.x = HandPointer.x - r.left; v.y = HandPointer.y - r.top; };
    resize(); v.x = v.w / 2; v.y = v.h / 2;
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    const wait = h("div", { class: "cover" }, h("h2", {}, "הרם יד מול המצלמה"), h("p", { class: "muted", role: "status" }));
    wait.hidden = true;
    stage.append(wait);
    HandPointer.onPinch = () => { place(); onDown?.(v); };
    let last = performance.now(), id = requestAnimationFrame(function loop(now) {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      wait.hidden = HandPointer.seen;
      const note = state.error || "או שחק באצבע על המסך";
      if (wait.lastChild.textContent !== note) wait.lastChild.textContent = note;
      if (!HandPointer.seen) { if (idle) { g.clearRect(0, 0, v.w, v.h); idle(v); } id = requestAnimationFrame(loop); return; }
      place(); v.t += dt;
      g.clearRect(0, 0, v.w, v.h);
      id = requestAnimationFrame(loop);
      frame(v, dt);
    });
    stop = () => { cancelAnimationFrame(id); observer.disconnect(); };
    return v;
  }
  function particles() {
    const list = [];
    return {
      burst(x, y, color, n = 14) { for (let i = 0; i < n; i++) list.push({ x, y, color, vx: rand(-260, 260), vy: rand(-300, 160), life: 0.6 }); },
      draw(g, dt) {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 700 * dt;
          if (p.life <= 0) { list.splice(i, 1); continue; }
          g.globalAlpha = p.life / 0.6; g.fillStyle = p.color;
          g.beginPath(); g.arc(p.x, p.y, 5, 0, 7); g.fill();
        }
        g.globalAlpha = 1;
      } };
  }
  function balloon(g, x, y, r, color) {
    g.strokeStyle = "#a0aeba"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x, y + r * 1.15); g.quadraticCurveTo(x + 9, y + r * 1.7, x, y + r * 2.2); g.stroke();
    g.fillStyle = color; g.beginPath(); g.ellipse(x, y, r, r * 1.15, 0, 0, 7); g.fill();
    g.fillStyle = "rgb(255 255 255 / .35)"; g.beginPath(); g.ellipse(x - r * .35, y - r * .45, r * .16, r * .28, .5, 0, 7); g.fill();
  }

  const games = {
    balloons: {
      name: "בלונים", text: "צבוט על הבלונים לפני שהם בורחים. 45 שניות.", color: C.coral,
      art(g, w, ht) { [[.2, .5, 26], [.42, .35, 32], [.66, .55, 24], [.84, .36, 28]].forEach(([x, y, r], i) => balloon(g, x * w, y * ht, r, COLORS[i])); },
      play() {
        const all = [], fx = particles();
        let points = 0, next = 0;
        canvasGame((v, dt) => {
          const left = 45 - v.t;
          if (left <= 0) return finish(points, `פוצצת בלונים בשווי ${points} נקודות.`);
          if (v.t > next) { next = v.t + rand(.35, .8); const r = rand(30, 52); all.push({ x: rand(60, v.w - 60), y: v.h + 80, r, speed: rand(90, 150) + v.t * 3, color: pick(COLORS), phase: rand(0, 6) }); }
          for (let i = all.length - 1; i >= 0; i--) {
            const b = all[i];
            b.y -= b.speed * dt;
            if (b.y < -120) { all.splice(i, 1); continue; }
            balloon(v.g, b.x + Math.sin(v.t * 2 + b.phase) * 14, b.y, b.r, b.color);
          }
          fx.draw(v.g, dt);
          score(`${points} נק', ${Math.ceil(left)} שנ'`);
        }, (v) => {
          for (let i = all.length - 1; i >= 0; i--) {
            const b = all[i], x = b.x + Math.sin(v.t * 2 + b.phase) * 14;
            if (Math.hypot(x - v.x, b.y - v.y) < b.r * 1.3) { points += Math.round(80 / b.r * 5); fx.burst(x, b.y, b.color); all.splice(i, 1); return; }
          }
        });
      },
    },
    slice: {
      name: "חותך הפירות", text: "הנף את היד דרך הפירות. לא לגעת בפצצות.", color: C.amber,
      art(g, w, ht) { g.font = "44px 'Apple Color Emoji', 'Segoe UI Emoji'"; g.textAlign = "center"; ["🍉", "🍊", "🍓"].forEach((f, i) => g.fillText(f, w * (.25 + i * .25), ht * (i === 1 ? .5 : .75))); g.strokeStyle = C.text; g.lineWidth = 3; g.beginPath(); g.moveTo(w * .08, ht * .85); g.lineTo(w * .92, ht * .2); g.stroke(); },
      play() {
        const all = [], fx = particles(), path = [];
        let points = 0, lives = 3, next = .6;
        canvasGame((v, dt) => {
          const g = v.g;
          if (v.t > next) {
            next = v.t + rand(.5, 1.15) * Math.max(.45, 1 - v.t / 120);
            const bomb = Math.random() < .16;
            all.push({ x: rand(v.w * .15, v.w * .85), y: v.h + 40, vx: rand(-70, 70), vy: -Math.sqrt(2 * 620 * v.h * rand(.55, .85)), bomb, face: bomb ? "💣" : pick(["🍉", "🍊", "🍓", "🍎", "🍍", "🥝"]), spin: rand(-3, 3), a: 0 });
          }
          path.push([v.x, v.y]); if (path.length > 9) path.shift();
          const a = path.at(-2) || path[0], b = path.at(-1), speed = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(dt, .001);
          g.font = "58px 'Apple Color Emoji', 'Segoe UI Emoji'"; g.textAlign = "center"; g.textBaseline = "middle";
          for (let i = all.length - 1; i >= 0; i--) {
            const f = all[i];
            f.vy += 620 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.a += f.spin * dt;
            // Distance from the fruit to the last piece of the hand's path.
            const len = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, k = len ? Math.max(0, Math.min(1, ((f.x - a[0]) * (b[0] - a[0]) + (f.y - a[1]) * (b[1] - a[1])) / len)) : 0;
            const near = Math.hypot(a[0] + k * (b[0] - a[0]) - f.x, a[1] + k * (b[1] - a[1]) - f.y) < 40;
            if (near && speed > 240) { all.splice(i, 1); fx.burst(f.x, f.y, f.bomb ? "#ffffff" : pick(COLORS), 20); f.bomb ? lives-- : points += 10; continue; }
            if (f.y > v.h + 90 && f.vy > 0) { all.splice(i, 1); if (!f.bomb) lives--; continue; }
            g.save(); g.translate(f.x, f.y); g.rotate(f.a); g.fillText(f.face, 0, 0); g.restore();
          }
          fx.draw(g, dt);
          g.lineCap = "round"; g.strokeStyle = C.text;
          for (let i = 1; i < path.length; i++) { g.lineWidth = i; g.beginPath(); g.moveTo(...path[i - 1]); g.lineTo(...path[i]); g.stroke(); }
          score(`${points} נק', ${"♥".repeat(Math.max(0, lives))}`);
          if (lives <= 0) finish(points, `צברת ${points} נקודות.`);
        });
      },
    },
    pong: {
      name: "פינג פונג", text: "הזז את היד למעלה ולמטה. הראשון ל-7 מנצח.", color: C.aqua,
      art(g, w, ht) { g.fillStyle = C.aqua; g.fillRect(w * .86, ht * .3, 9, 48); g.fillStyle = C.coral; g.fillRect(w * .1, ht * .45, 9, 48); g.fillStyle = C.text; g.beginPath(); g.arc(w * .5, ht * .45, 9, 0, 7); g.fill(); },
      play() {
        const ball = { x: 0, y: 0, vx: 0, vy: 0 };
        let me = 0, cpu = 0, cpuY = null, rally = 0, bestRally = 0;
        const serve = (v, dir) => Object.assign(ball, { x: v.w / 2, y: v.h / 2, vx: dir * v.w * .42, vy: rand(-.25, .25) * v.h });
        canvasGame((v, dt) => {
          const g = v.g, size = v.h * .22, wide = 14;
          if (cpuY === null) { cpuY = v.h / 2; serve(v, 1); }
          const meY = Math.max(size / 2, Math.min(v.h - size / 2, v.y));
          cpuY += Math.max(-v.h * .55 * dt, Math.min(v.h * .55 * dt, ball.y - cpuY));
          ball.x += ball.vx * dt; ball.y += ball.vy * dt;
          if (ball.y < 11 && ball.vy < 0 || ball.y > v.h - 11 && ball.vy > 0) ball.vy *= -1;
          const hit = (y, dir) => { ball.vx = dir * Math.min(Math.abs(ball.vx) * 1.06, v.w * 1.1); ball.vy += (ball.y - y) / size * v.h * .9; };
          if (ball.vx > 0 && ball.x > v.w - 40 && ball.x < v.w - 10 && Math.abs(ball.y - meY) < size / 2 + 10) { hit(meY, -1); bestRally = Math.max(bestRally, ++rally); }
          if (ball.vx < 0 && ball.x < 40 && ball.x > 10 && Math.abs(ball.y - cpuY) < size / 2 + 10) hit(cpuY, 1);
          if (ball.x > v.w + 20) { cpu++; rally = 0; serve(v, -1); }
          if (ball.x < -20) { me++; serve(v, 1); }
          g.setLineDash([10, 14]); g.strokeStyle = "#2c3946"; g.lineWidth = 3; g.beginPath(); g.moveTo(v.w / 2, 0); g.lineTo(v.w / 2, v.h); g.stroke(); g.setLineDash([]);
          g.fillStyle = C.aqua; g.beginPath(); g.roundRect(v.w - 34, meY - size / 2, wide, size, 7); g.fill();
          g.fillStyle = C.coral; g.beginPath(); g.roundRect(20, cpuY - size / 2, wide, size, 7); g.fill();
          g.fillStyle = C.text; g.beginPath(); g.arc(ball.x, ball.y, 11, 0, 7); g.fill();
          score(`אתה ${me}, מחשב ${cpu}`);
          if (me >= 7 || cpu >= 7) finish(me * 10 + bestRally, me > cpu ? `ניצחת ${me} מול ${cpu}!` : `המחשב ניצח ${cpu} מול ${me}.`);
        });
      },
    },
    memory: {
      name: "זיכרון", text: "צבוט על קלפים ומצא את תשעת הזוגות.", color: C.blue,
      art(g, w, ht) { for (let i = 0; i < 5; i++) { g.fillStyle = i === 1 || i === 3 ? C.blue : "#2f3e4e"; g.beginPath(); g.roundRect(w * (.1 + i * .17), ht * .28, w * .13, ht * .5, 7); g.fill(); } },
      play() {
        const faces = ["🚀", "🎸", "🐙", "🌵", "⚽", "🍕", "🦊", "🎧", "💎"], deck = [...faces, ...faces];
        for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
        let open = [], moves = 0, found = 0, timer = 0;
        const grid = h("div", { class: "cards" }, deck.map((face, i) => h("button", { class: "card", "aria-label": `קלף ${i + 1}`, onclick: (e) => {
          const card = e.currentTarget;
          if (open.length === 2 || card.classList.contains("up")) return;
          card.classList.add("up"); card.querySelector("span").textContent = face; card.setAttribute("aria-label", face);
          open.push({ card, face, i });
          if (open.length < 2) return;
          score(`${++moves} ניסיונות`);
          const pair = open;
          if (pair[0].face === pair[1].face) {
            pair.forEach((p) => p.card.classList.add("hit")); open = [];
            if (++found === 9) timer = setTimeout(() => finish(Math.max(10, 200 - (moves - 9) * 8), `מצאת הכול ב-${moves} ניסיונות.`), 700);
          } else timer = setTimeout(() => { pair.forEach((p) => { p.card.classList.remove("up"); p.card.querySelector("span").textContent = ""; p.card.setAttribute("aria-label", `קלף ${p.i + 1}`); }); open = []; }, 850);
        } }, h("i", {}, h("span")))));
        stage.replaceChildren(grid); score("0 ניסיונות");
        stop = () => clearTimeout(timer);
      },
    },
    rps: {
      name: "אבן, נייר ומספריים", text: "המצלמה רואה את היד שלך, אז כאן חייבים מצלמה. חמישה סיבובים.", color: C.coral,
      art(g, w, ht) { g.font = "44px 'Apple Color Emoji', 'Segoe UI Emoji'"; g.textAlign = "center"; ["✊", "✋", "✌️"].forEach((f, i) => g.fillText(f, w * (.25 + i * .25), ht * .65)); },
      async play() {
        const hands = { rock: "✊", paper: "✋", scissors: "✌️" }, shape = { fist: "rock", open: "paper", scroll: "scissors" };
        const beats = { rock: "scissors", paper: "rock", scissors: "paper" };
        const mine = h("div", { class: "hand" }, "✊"), theirs = h("div", { class: "hand" }, "✊"), line = h("p", { class: "call" });
        stage.replaceChildren(h("div", { class: "rps" }, h("div", {}, h("h2", {}, "אתה"), mine), h("div", {}, h("h2", {}, "המחשב"), theirs), line));
        let live = true, wins = 0, losses = 0;
        stop = () => { live = false; };
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let round = 1; round <= 5 && live;) {
          score(`אתה ${wins}, מחשב ${losses}`);
          while (live && !state.hand) { line.textContent = state.error || "הרם יד מול המצלמה"; await wait(200); }
          for (const word of ["אבן", "נייר", "מספריים"]) { if (!live) return; line.textContent = word; mine.textContent = theirs.textContent = "✊"; await wait(650); }
          line.textContent = "עכשיו!";
          // Give the hand a moment, then take the first clear shape.
          await wait(450);
          let me = null;
          for (let i = 0; i < 15 && live && !me; i++) { me = state.hand ? shape[state.pose] : null; if (!me) await wait(80); }
          if (!live) return;
          if (!me) { line.textContent = "לא זיהיתי אבן, נייר או מספריים. שוב"; await wait(1400); continue; }
          const cpu = pick(Object.keys(hands));
          mine.textContent = hands[me]; theirs.textContent = hands[cpu];
          if (me === cpu) line.textContent = "תיקו";
          else if (beats[me] === cpu) { wins++; line.textContent = "ניצחת בסיבוב!"; } else { losses++; line.textContent = "המחשב לקח את הסיבוב"; }
          round++;
          await wait(1600);
        }
        if (live) finish(wins * 20, `ניצחת ב-${wins} סיבובים והמחשב ב-${losses}.`);
      },
    },
  };

  Object.assign(games, {
    hoops: {
      name: "כדורסל", text: "צבוט על הכדור, הנף ושחרר לסל. 60 שניות.", color: C.amber,
      art(g, w, ht) { g.fillStyle = C.coral; g.beginPath(); g.arc(w * .3, ht * .65, 20, 0, 7); g.fill(); g.strokeStyle = C.text; g.lineWidth = 4; g.beginPath(); g.moveTo(w * .82, ht * .15); g.lineTo(w * .82, ht * .5); g.stroke(); g.strokeStyle = C.amber; g.beginPath(); g.moveTo(w * .66, ht * .45); g.lineTo(w * .8, ht * .45); g.stroke(); },
      play() {
        const R = 22, HALF = 42, fx = particles(), path = [];
        let ball = null, held = false, was = false, points = 0, hoop = null, streak = 0, idle = 0;
        const place = (v) => { ball = { x: v.w * .25, y: v.h * .72, vx: 0, vy: 0, free: false, scored: false }; held = false; idle = 0; };
        const move = (v) => { hoop = { x: rand(v.w * .58, v.w - HALF - 28), y: rand(v.h * .25, v.h * .48), half: HALF }; };
        canvasGame((v, dt) => {
          const g = v.g, left = 60 - v.t, down = HandPointer.down;
          if (!ball) { move(v); place(v); }
          if (left <= 0) return finish(points, `קלעת ${points} נקודות.`);
          path.push([v.t, v.x, v.y]); while (path.length && v.t - path[0][0] > .12) path.shift();
          if (down && !was && !ball.free && Math.hypot(v.x - ball.x, v.y - ball.y) < R * 2.6) held = true;
          if (held && !down) {
            const a = path[0], span = Math.max(v.t - a[0], .03), cap = v.h * 1.5;
            held = false; ball.free = true;
            ball.vx = Math.max(-cap, Math.min(cap, (v.x - a[1]) / span)); ball.vy = Math.max(-cap, Math.min(cap, (v.y - a[2]) / span));
          }
          was = down;
          if (held) { ball.x += (v.x - ball.x) * .6; ball.y += (v.y - ball.y) * .6; }
          if (ball.free) {
            // Small steps, so a fast ball can't jump through the rim.
            for (let i = 0; i < 4; i++) {
              const s = dt / 4, before = ball.y;
              ball.vy += v.h * 1.9 * s; ball.x += ball.vx * s; ball.y += ball.vy * s;
              for (const px of [hoop.x - hoop.half, hoop.x + hoop.half]) {
                const dx = ball.x - px, dy = ball.y - hoop.y, d = Math.hypot(dx, dy) || 1;
                if (d < R) { const into = (ball.vx * dx + ball.vy * dy) / d; ball.x = px + dx / d * R; ball.y = hoop.y + dy / d * R; if (into < 0) { ball.vx -= 1.6 * into * dx / d; ball.vy -= 1.6 * into * dy / d; } }
              }
              const board = hoop.x + hoop.half + 22;
              if (ball.vx > 0 && ball.x + R > board && ball.x < board && ball.y > hoop.y - 130 && ball.y < hoop.y + 20) { ball.x = board - R; ball.vx *= -.6; }
              if (!ball.scored && ball.vy > 0 && before < hoop.y && ball.y >= hoop.y && Math.abs(ball.x - hoop.x) < hoop.half - 8) { ball.scored = true; streak++; points += 2 + Math.min(streak - 1, 3); fx.burst(hoop.x, hoop.y + 20, C.amber, 26); }
            }
            idle += dt;
            if (ball.y > v.h + 60 || ball.x < -80 || ball.x > v.w + 80 || idle > 5) { if (ball.scored) move(v); else streak = 0; place(v); }
          }
          g.lineCap = "round"; g.strokeStyle = C.text; g.lineWidth = 7;
          g.beginPath(); g.moveTo(hoop.x + hoop.half + 22, hoop.y - 130); g.lineTo(hoop.x + hoop.half + 22, hoop.y + 20); g.stroke();
          g.strokeStyle = "rgb(238 242 245 / .5)"; g.lineWidth = 2;
          for (let i = 0; i <= 4; i++) { const x = hoop.x - hoop.half + i * hoop.half / 2; g.beginPath(); g.moveTo(x, hoop.y); g.lineTo(hoop.x + (x - hoop.x) * .6, hoop.y + 62); g.stroke(); }
          g.fillStyle = C.coral; g.beginPath(); g.arc(ball.x, ball.y, R, 0, 7); g.fill();
          g.strokeStyle = "#7a2f1a"; g.lineWidth = 2.5; g.beginPath(); g.arc(ball.x, ball.y, R, 0, 7); g.moveTo(ball.x - R, ball.y); g.lineTo(ball.x + R, ball.y); g.moveTo(ball.x, ball.y - R); g.lineTo(ball.x, ball.y + R); g.stroke();
          g.strokeStyle = C.amber; g.lineWidth = 8; g.beginPath(); g.moveTo(hoop.x - hoop.half, hoop.y); g.lineTo(hoop.x + hoop.half, hoop.y); g.stroke();
          fx.draw(g, dt);
          score(`${points} נק', ${Math.ceil(left)} שנ'`);
        });
      },
    },
    duel: {
      name: "פינג פונג לשניים", text: "שני שחקנים מול אותה מצלמה, יד אחת לכל אחד. בטלפון, נוח יותר לרוחב.", color: C.blue,
      art(g, w, ht) { g.font = "40px 'Apple Color Emoji', 'Segoe UI Emoji'"; g.textAlign = "center"; g.fillText("🤚", w * .16, ht * .62); g.fillText("✋", w * .84, ht * .62); g.fillStyle = C.text; g.beginPath(); g.arc(w * .5, ht * .5, 9, 0, 7); g.fill(); },
      play() {
        const ball = { x: 0, y: 0, vx: 0, vy: 0 }, sides = [{ y: null, points: 0, color: C.coral }, { y: null, points: 0, color: C.aqua }];
        let started = false, hold = 0;
        const serve = (v, dir) => { Object.assign(ball, { x: v.w / 2, y: v.h / 2, vx: dir * v.w * .36, vy: rand(-.25, .25) * v.h }); hold = 1; };
        canvasGame((v, dt) => {
          const g = v.g, size = v.h * .24, hands = HandPointer.hands;
          if (!started) { sides.forEach((s) => { s.y = v.h / 2; }); serve(v, Math.random() < .5 ? 1 : -1); started = true; }
          // With two hands the left one is the left player; a single hand plays its own half.
          const sorted = [...hands].sort((a, b) => a.x - b.x);
          const mine = sorted.length > 1 ? sorted : sorted.length ? (sorted[0].x < .5 ? [sorted[0], null] : [null, sorted[0]]) : [null, null];
          sides.forEach((s, i) => { if (mine[i]) s.y += (Math.max(size / 2, Math.min(v.h - size / 2, mine[i].y * v.h)) - s.y) * .45; });
          if (hands.length > 1) hold -= dt;                  // the ball waits for both players
          if (hold <= 0 && hands.length) { ball.x += ball.vx * dt; ball.y += ball.vy * dt; }
          if (ball.y < 12 && ball.vy < 0 || ball.y > v.h - 12 && ball.vy > 0) ball.vy *= -1;
          sides.forEach((s, i) => {
            const edge = i ? v.w - 34 : 34, toward = i ? ball.vx > 0 : ball.vx < 0;
            if (toward && Math.abs(ball.x - edge) < 18 && Math.abs(ball.y - s.y) < size / 2 + 10) { ball.vx = (i ? -1 : 1) * Math.min(Math.abs(ball.vx) * 1.06, v.w); ball.vy += (ball.y - s.y) / size * v.h * .8; }
          });
          if (ball.x > v.w + 20) { sides[0].points++; serve(v, -1); }
          if (ball.x < -20) { sides[1].points++; serve(v, 1); }
          g.setLineDash([10, 14]); g.strokeStyle = "#2c3946"; g.lineWidth = 3; g.beginPath(); g.moveTo(v.w / 2, 0); g.lineTo(v.w / 2, v.h); g.stroke(); g.setLineDash([]);
          sides.forEach((s, i) => { g.globalAlpha = mine[i] ? 1 : .4; g.fillStyle = s.color; g.beginPath(); g.roundRect(i ? v.w - 34 : 20, s.y - size / 2, 14, size, 7); g.fill(); });
          g.globalAlpha = 1; g.fillStyle = C.text; g.beginPath(); g.arc(ball.x, ball.y, 12, 0, 7); g.fill();
          if (hands.length < 2) { g.font = "600 20px system-ui"; g.textAlign = "center"; g.fillText("מחכים ליד שנייה", v.w / 2, 40); }
          score(`ימין ${sides[1].points}, שמאל ${sides[0].points}`);
          if (sides[0].points >= 7 || sides[1].points >= 7) finish(Math.max(sides[0].points, sides[1].points) * 10, sides[1].points > sides[0].points ? "השחקן הימני ניצח!" : "השחקן השמאלי ניצח!");
        });
        $("pointer").classList.add("off");
        const end = stop;
        stop = () => { end(); $("pointer").classList.remove("off"); };
      },
    },
    draw: {
      name: "ציור באוויר", text: "צבוט כדי לצייר, פתח כדי להרים את העט.", color: C.pink,
      art(g, w, ht) { g.lineWidth = 9; g.lineCap = "round"; COLORS.forEach((c, i) => { g.strokeStyle = c; g.beginPath(); g.moveTo(w * .12, ht * (.3 + i * .14)); g.bezierCurveTo(w * .35, ht * (i * .2 - .1), w * .6, ht * (.9 - i * .1), w * .88, ht * (.25 + i * .15)); g.stroke(); }); },
      play() {
        const paper = document.createElement("canvas"), pen = paper.getContext("2d");
        let color = C.coral, last = null, was = false, drawing = false;
        const v = canvasGame((v) => {
          const down = HandPointer.down;
          if (paper.width < v.w || paper.height < v.h) {       // the window grew: keep the picture
            const old = document.createElement("canvas");
            old.width = paper.width; old.height = paper.height;
            if (old.width && old.height) old.getContext("2d").drawImage(paper, 0, 0);
            paper.width = Math.max(paper.width, v.w); paper.height = Math.max(paper.height, v.h);
            if (old.width && old.height) pen.drawImage(old, 0, 0);
          }
          if (down && !was) { drawing = !document.elementFromPoint(HandPointer.x, HandPointer.y)?.closest("button"); last = null; }
          was = down;
          if (down && drawing) {
            pen.globalCompositeOperation = color ? "source-over" : "destination-out";
            pen.strokeStyle = color || "#000"; pen.lineWidth = color ? 9 : 46; pen.lineCap = pen.lineJoin = "round";
            pen.beginPath(); pen.moveTo(...(last || [v.x, v.y])); pen.lineTo(v.x + .1, v.y); pen.stroke();
            last = [v.x, v.y];
          }
          v.g.drawImage(paper, 0, 0);
        });
        score("");
        const pick = (value, label, style) => h("button", { "aria-label": label, "aria-pressed": String(color === value), style, onclick: (e) => { color = value; for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); } }, value ? "" : "מחק");
        stage.append(h("div", { class: "palette" }, Object.entries({ [C.coral]: "כתום", [C.aqua]: "טורקיז", [C.amber]: "צהוב", [C.blue]: "כחול", [C.text]: "לבן" }).map(([c, name]) => pick(c, name, `background:${c}`)), pick(null, "מחק"),
          h("button", { onclick: () => pen.clearRect(0, 0, paper.width, paper.height) }, "נקה"),
          h("button", { onclick: async () => {
            const out = document.createElement("canvas");
            out.width = v.w; out.height = v.h;
            const g = out.getContext("2d");
            g.fillStyle = "#0b1016"; g.fillRect(0, 0, v.w, v.h); g.drawImage(paper, 0, 0);
            if (await call("save_drawing", out.toDataURL("image/png"))) toast("הציור נשמר");
          } }, "שמור")));
      },
    },
  });

  const tools = { canvasGame, particles, finish, score, C, COLORS, rand, pick };
  const all = { ...ArcadeAR(tools), ...Arcade2(tools), ...Arcade(tools), ...games };

  function start(id) {
    halt();
    current = id;
    stage.replaceChildren();
    all[id].play();
  }
  function open(id) {
    halt();
    current = id;
    $("game-list").hidden = true; $("game-room").hidden = false;
    $("game-name").textContent = all[id].name;
    score("");
    stage.replaceChildren();
    Hand.players(id === "duel" || all[id].ar ? 2 : 1);
    if (!state.camera) { myCamera = true; call("set_camera", true); }
    cover(all[id].name, all[id].text, "התחל", () => start(id));
  }
  function list() {
    halt();
    current = null;
    Hand.players(1); Hand.flip(false);
    $("game-room").hidden = true; $("game-list").hidden = false;
    const tile = ([id, game]) => {
      const canvas = h("canvas", { width: 640, height: 260 }), g = canvas.getContext("2d");
      g.scale(2, 2); game.art(g, 320, 130);
      const best = info.scores[id];
      return h("button", { class: "game", style: `--c:${game.color}`, onclick: () => open(id) }, canvas, h("div", {}, h("b", {}, game.name, game.ar && h("span", { class: "ar-tag" }, "AR")), h("p", { class: "muted" }, game.text), h("span", { class: "best" }, id === "draw" ? "ציור חופשי" : best ? `השיא שלך: ${best}` : "עוד לא שיחקת")));
    }, every = Object.entries(all);
    $("game-list").replaceChildren(h("h3", {}, "משחקי AR, עם המצלמה"), ...every.filter(([, g]) => g.ar).map(tile), h("h3", {}, "כל שאר המשחקים"), ...every.filter(([, g]) => !g.ar).map(tile));
  }
  $("game-back").onclick = list;
  function leave() {
    list();
    if (myCamera && !state.control) call("set_camera", false);   // the games turned it on
    myCamera = false;
  }
  return { list, leave, open, names: Object.fromEntries(Object.entries(all).map(([id, g]) => [id, g.name])) };
})();
