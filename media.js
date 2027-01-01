"use strict";
/* Media by hand: a player for the user's own files, a slide show and photos with a gesture.
   Files stay on the phone. A web app can't reach other apps' players or the phone's volume. */

const Media = (() => {
  const stage = $("media-stage"), bar = $("media-bar"), hint = $("media-hint");
  let close = null;
  const self = { active: false, now: {} };              // now: what the assistant and the tests can press

  const icon = (name) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use"); s.setAttribute("class", "ico"); u.setAttribute("href", "#i-" + name); s.append(u); return s; };
  const control = (name, label, action, cls = "") => h("button", { class: "btn round " + cls, "aria-label": label, onclick: action }, icon(name));

  function room(title, tip, gestures) {
    $("media-list").hidden = true; $("media-room").hidden = false;
    $("media-name").textContent = title; hint.textContent = tip;
    stage.replaceChildren(); bar.replaceChildren();
    self.active = true; HandPointer.gestures = gestures; HandPointer.sync();
    if (!state.camera) Hand.camera(true);
  }
  function list() {
    close?.(); close = null; self.now = {};
    HandPointer.gestures = null; self.active = false;
    stage.replaceChildren(); bar.replaceChildren();
    $("media-room").hidden = true; $("media-list").hidden = false;
    HandPointer.sync(); Control.settle();
  }
  $("media-back").onclick = list;

  /* -- music and video -- */
  let audio = null;
  /* The sound goes through here for volume (iPhones ignore a page's own setting), the visualizer and DJ effects. */
  async function graphFor(el) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
      audio ??= new AudioContext();
      await Promise.race([audio.resume(), sleep(800)]);
      if (audio.state !== "running") throw new Error("no audio engine");
      const n = { gain: audio.createGain(), low: audio.createBiquadFilter(), high: audio.createBiquadFilter(), send: audio.createGain(), delay: audio.createDelay(1), again: audio.createGain(), analyser: audio.createAnalyser() };
      n.low.type = "lowpass"; n.low.frequency.value = 20000; n.high.type = "highpass"; n.high.frequency.value = 10;
      n.send.gain.value = 0; n.delay.delayTime.value = .28; n.again.gain.value = .5; n.analyser.fftSize = 256;
      audio.createMediaElementSource(el).connect(n.high).connect(n.low).connect(n.gain).connect(n.analyser).connect(audio.destination);
      n.low.connect(n.send).connect(n.delay).connect(n.again).connect(n.delay); n.delay.connect(n.gain);
      return { ...n, get: () => n.gain.gain.value, set: (v) => { n.gain.gain.value = v; } };
    } catch (e) {
      console.warn(e);
      el.volume = .5;
      const works = el.volume === .5; el.volume = 1;
      return works ? { get: () => el.volume, set: (v) => { el.volume = v; } } : null;
    }
  }
  function player(files) {
    const el = h("video", { class: "screen" }), name = h("p", { class: "now" }), fill = h("i"), line = h("div", { class: "progress", dir: "ltr" }, fill), level = h("span", { class: "muted volume" });
    el.playsInline = true;
    let i = 0, url = "", volume = null, started = false;
    const loud = (v) => { if (!volume) return; volume.set(Math.max(0, Math.min(1, v))); level.textContent = `עוצמה ${Math.round(volume.get() * 100)}%`; };
    const play = () => (audio?.resume(), el.play()).catch((e) => { console.warn(e); if (e.name === "NotAllowedError") toast(PC ? "לחץ על ניגון" : "לחץ על ניגון באצבע"); else if (e.name !== "AbortError") toast("אי אפשר לנגן את הקובץ הזה כאן", "error"); });
    const toggle = () => { if (!started) return toast("בפעם הראשונה לחץ על המסך באצבע"); el.paused ? play() : el.pause(); };
    const skip = (s) => { if (Number.isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration - .1, el.currentTime + s)); };
    const load = (n) => {
      i = (n + files.length) % files.length;
      URL.revokeObjectURL(url); url = URL.createObjectURL(files[i]); el.src = url;
      name.textContent = files.length > 1 ? `${files[i].name} (${i + 1} מתוך ${files.length})` : files[i].name;
      if (started) play();
    };
    const step = (n) => files.length > 1 ? load(i + n) : skip(n * 10);
    const usual = { pinch: toggle, double: () => skip(10), scroll: (d) => volume && loud(volume.get() + d * 1.6), swipe: step }, tip = "צביטה: ניגון ועצירה. שתי צביטות: 10 שניות קדימה. שתי אצבעות למעלה ולמטה: עוצמה, לצדדים: הקובץ הבא או הקודם.";
    room("ניגון", tip, usual);
    /* DJ: left and right filter the sound, up and down change the speed, a pinch adds echo. */
    let dj = false, mix = [.5, .5, false];
    const effect = (x, y, echo) => {
      mix = [x, y, echo];
      const t = audio.currentTime, a = Math.max(0, (.45 - x) / .45), b = Math.max(0, (x - .55) / .45), s = Math.abs(y - .5) < .1 ? 0 : (.5 - y - Math.sign(.5 - y) * .1) / .4;
      volume.low.frequency.setTargetAtTime(20000 * Math.pow(.012, a), t, .04); volume.high.frequency.setTargetAtTime(10 * Math.pow(350, b), t, .04); volume.send.gain.setTargetAtTime(echo ? .75 : 0, t, .03);
      el.playbackRate = 1 + s * (s > 0 ? .5 : .35);
    };
    const djMode = () => {
      if (!volume?.low) return toast(started ? "אפקטים לא זמינים בדפדפן הזה" : "קודם התחל לנגן");
      dj = !dj; djButton.setAttribute("aria-pressed", String(dj)); effect(.5, .5, false); el.preservesPitch = !dj;
      HandPointer.gestures = dj ? { pinch() {}, move: (g) => effect(g.x, g.y, g.down), lost: () => dj && effect(.5, .5, false) } : usual;
      hint.textContent = dj ? "יד לצדדים: סינון הצליל. למעלה ולמטה: מהירות. צביטה: הד." : tip;
    };
    const djButton = h("button", { class: "btn small", "aria-pressed": "false", onclick: djMode }, "מצב DJ"), canvas = h("canvas", { class: "screen visual" });
    let drawing = true, bins = null;
    requestAnimationFrame(function visual(now) {
      if (!drawing) return;
      requestAnimationFrame(visual);
      const w = canvas.clientWidth, ht = canvas.clientHeight, k = Math.min(2, devicePixelRatio), g = canvas.getContext("2d"), color = Progress.color();
      if (!w || document.hidden) return;
      if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(ht * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(ht * k); }
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, ht);
      if (volume?.analyser) { bins ??= new Uint8Array(volume.analyser.frequencyBinCount); volume.analyser.getByteFrequencyData(bins); }
      const R = Math.min(w, ht) * .22, bass = bins ? (bins[1] + bins[2] + bins[3]) / 765 : 0;
      g.strokeStyle = color; g.lineCap = "round"; g.lineWidth = 3.5;
      for (let i = 0; i < 64; i++) { const v = bins ? bins[2 + (i < 32 ? i : 63 - i) * 2] / 255 : 0, a = i / 64 * 2 * Math.PI + now / 9000, r0 = R * (1 + bass * .25), r1 = r0 + 5 + v * R * 1.1; g.globalAlpha = .45 + v * .55; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * r0, ht / 2 + Math.sin(a) * r0); g.lineTo(w / 2 + Math.cos(a) * r1, ht / 2 + Math.sin(a) * r1); g.stroke(); }
      g.globalAlpha = .25 + bass * .5; g.fillStyle = color; g.beginPath(); g.arc(w / 2, ht / 2, R * (.5 + bass * .4), 0, 7); g.fill(); g.globalAlpha = 1;
      if (dj) { g.lineWidth = 1.5; g.globalAlpha = .6; g.beginPath(); g.moveTo(mix[0] * w, 0); g.lineTo(mix[0] * w, ht); g.moveTo(0, mix[1] * ht); g.lineTo(w, mix[1] * ht); g.stroke(); g.globalAlpha = 1; g.fillStyle = "#ffffff"; g.font = "600 15px system-ui"; g.textAlign = "center"; g.fillText(`מהירות ${Math.round(el.playbackRate * 100)}%${mix[2] ? ", הד" : ""}`, w / 2, ht - 18); }
    });
    const main = control("play", "נגן", toggle, "main");
    const paint = () => { main.replaceChildren(icon(el.paused ? "play" : "pause")); main.setAttribute("aria-label", el.paused ? "נגן" : "עצור"); };
    el.onplay = el.onpause = paint;
    el.ontimeupdate = () => { fill.style.width = `${el.duration ? el.currentTime / el.duration * 100 : 0}%`; };
    el.onended = () => { if (files.length > 1) load(i + 1); };
    el.onloadedmetadata = () => stage.classList.toggle("sound-only", !el.videoWidth);
    /* The iPhone allows sound only after one real touch; from then on the hand is enough. */
    const start = h("button", { class: "cover", onclick: async (e) => {
      if (!e.isTrusted && !self.testing) return toast("בפעם הראשונה לחץ באצבע");
      start.remove(); started = true;
      const first = play();
      volume = await graphFor(el);
      level.textContent = volume ? "" : "עוצמה: בכפתורי המכשיר"; if (volume) loud(1);
      await first;
    } }, h("h2", {}, "לחץ כאן באצבע כדי להתחיל"), h("p", { class: "muted" }, "אחרי הלחיצה הזאת אפשר לשלוט רק עם היד."));
    stage.append(el, canvas, start);
    bar.append(name, line, h("div", { class: "row center" }, control("back", "אחורה", () => step(-1)), main, control("next", "קדימה", () => step(1))), h("div", { class: "row center" }, control("minus", "חלש יותר", () => volume && loud(volume.get() - .1), "small"), level, control("plus", "חזק יותר", () => volume && loud(volume.get() + .1), "small"), djButton));
    load(0);
    self.now = { toggle, skip, step, el, loud, djMode, get graph() { return volume; } };
    close = () => { drawing = false; if (navigator.audioSession) navigator.audioSession.type = "auto"; el.onpause = null; el.pause(); el.removeAttribute("src"); el.load(); URL.revokeObjectURL(url); stage.classList.remove("sound-only"); };
  }

  /* -- slides, from pictures -- */
  function slides(files) {
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), urls = sorted.map((f) => URL.createObjectURL(f)), img = h("img", { class: "screen", alt: "" }), count = h("b", { class: "score" });
    let i = 0;
    const show = (n) => { i = Math.max(0, Math.min(urls.length - 1, n)); img.src = urls[i]; img.alt = `שקופית ${i + 1}`; count.textContent = `${i + 1} מתוך ${urls.length}`; };
    room("מצגת", "שתי אצבעות ימינה: השקופית הבאה, שמאלה: הקודמת. הסמן משמש להצבעה.", { swipe: (d) => show(i + d) });
    img.onerror = () => toast("אי אפשר להציג את התמונה הזאת", "error");
    stage.append(img);
    bar.append(h("div", { class: "row center" }, control("back", "הקודמת", () => show(i - 1)), count, control("next", "הבאה", () => show(i + 1), "main")));
    show(0);
    self.now = { show, get index() { return i; } };
    close = () => urls.forEach((u) => URL.revokeObjectURL(u));
  }

  /* -- a photo with a gesture -- */
  function photo() {
    room("צילום במחווה", "הרם שתי אצבעות, החזק רגע, ויש שלוש שניות להתכונן.", {});
    const canvas = h("canvas", { class: "screen" }), count = h("div", { class: "count", role: "status" }), g = canvas.getContext("2d");
    let live = true, counting = false, since = 0, armed = true;
    document.body.classList.add("quiet");
    stage.append(canvas, count);
    const frame = () => {
      const v = Hand.video;
      if (!state.camera || !v.videoWidth) return false;
      if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) { canvas.width = v.videoWidth; canvas.height = v.videoHeight; }
      g.setTransform(-1, 0, 0, 1, canvas.width, 0); g.drawImage(v, 0, 0);
      return true;
    };
    async function shoot() {
      if (counting) return;
      counting = true; armed = false;
      for (const n of [3, 2, 1]) { count.textContent = n; await sleep(800); if (!live) return; }
      count.textContent = "";
      if (frame()) {
        const url = canvas.toDataURL("image/jpeg", .92), blob = await (await new Promise((r) => canvas.toBlob(r, "image/jpeg", .92)));
        const d = openDialog(h("h2", {}, "התמונה שלך"), h("img", { class: "page-photo", src: url, alt: "התמונה שצילמת" }), h("p", { class: "muted" }, "התמונה לא נשמרת עד שתלחץ באצבע על שמירה."), h("div", { class: "row wrap" }, h("button", { class: "btn main", onclick: () => shareFile(blob, "SHIMI.jpg") }, "שמור או שתף"), h("button", { class: "btn", onclick: () => d.close() }, "צלם שוב")));
      }
      counting = false;
    }
    let sharp = false;
    (function loop() {
      if (!live) return;
      const ready = frame();
      if (ready && !sharp) { sharp = true; Hand.sharp(true); }
      const v = state.hand && state.pose === "scroll", now = performance.now();
      if (!v) { armed = true; since = now; }
      if (v && armed && !counting && !$("dialog").open && now - since > 600) shoot();
      if (!counting) { const text = ready ? "" : state.error || "מפעיל את המצלמה..."; if (count.textContent !== text) count.textContent = text; }
      count.classList.toggle("big", counting);
      requestAnimationFrame(loop);
    })();
    bar.append(h("div", { class: "row center" }, h("button", { class: "btn main", onclick: shoot }, "צלם")));
    self.now = { shoot };
    close = () => { live = false; document.body.classList.remove("quiet"); Hand.sharp(false); };
  }

  const pickFiles = (input, open) => { input.onchange = () => { const files = [...input.files]; input.value = ""; if (files.length) open(files); }; };
  pickFiles($("pick-media"), player);
  pickFiles($("pick-slides"), slides);
  $("open-photo").onclick = photo;
  return Object.assign(self, { list, player, slides, photo });
})();
