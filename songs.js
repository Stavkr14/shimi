"use strict";
/* Songs: search, playlists and a player. The same file serves the phone app and the computer app.
   Search and the 30 second samples come from Apple's public catalogue. Whole songs play only in
   YouTube's own player, so the song needs a YouTube link, or the user's own YouTube key. */

const Songs = (() => {
  const DESKTOP = typeof Store === "undefined", YT = "https://www.youtube-nocookie.com", MAX_LISTS = 40, MAX_SONGS = 300;
  /* What differs between the two apps: where things are kept and how a page opens. */
  const host = DESKTOP ? {
    load: () => call("get_playlists"), save: (l) => call("save_playlists", l), open: (url) => call("open_youtube", url),
    get key() { return !!info?.secrets.youtube_key; }, setKey: async (v) => { await call("save_secret", "youtube_key", v); await refreshInfo(); }, video: (q) => call("find_video", q),
  } : {
    load: async () => Store.data.playlists, save: async (l) => { Store.data.playlists = l; Store.save(); }, open: (url) => { window.open(url, "_blank", "noopener"); },
    get key() { return localStorage.getItem("shimi-youtube-key") || ""; }, setKey: async (v) => { v ? localStorage.setItem("shimi-youtube-key", v) : localStorage.removeItem("shimi-youtube-key"); },
    async video(q) {
      const r = await fetch("https://www.googleapis.com/youtube/v3/search?" + new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", maxResults: 1, q, key: this.key })), d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 400 ? "מפתח YouTube לא תקין" : "YouTube לא אישר את החיפוש. אולי נגמרה המכסה היומית");
      return d.items?.[0]?.id?.videoId || "";
    },
  };
  const ICONS = { play: "M8 5v14l11-7z", pause: "M8 5v14M16 5v14", next: "M7 6l9 6-9 6zM18 6v12", back: "M17 6l-9 6 9 6zM6 6v12", plus: "M12 5v14M5 12h14", more: "M6 12h.01M12 12h.01M18 12h.01", close: "M6 6l12 12M18 6L6 18", shuffle: "M4 7h3l9 10h4M4 17h3l3-3.300M13 10.300L16 7h4M18 4.500L20.500 7 18 9.500M18 14.500l2.500 2.500-2.500 2.500" };
  const icon = (name) => { const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path"); s.setAttribute("class", "ico"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICONS[name]); s.append(p); return s; };
  const round = (name, label, onclick, props = {}) => h("button", { type: "button", class: "btn round", "aria-label": label, onclick, ...props }, icon(name));
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* -- data -- */
  let lists = [], chosen = "", found = [];
  const text = (v, n) => String(v ?? "").trim().slice(0, n), safe = (v, ok) => { try { const u = new URL(v); return u.protocol === "https:" && ok.test(u.hostname) ? u.href : ""; } catch { return ""; } };
  function cleanSong(s) {
    const song = { id: text(s?.id, 40), title: text(s?.title, 160), artist: text(s?.artist, 120), art: safe(s?.art, /(^|\.)(mzstatic\.com|ytimg\.com)$/), preview: safe(s?.preview, /(^|\.)(itunes|mzstatic)(\.apple)?\.com$/), yt: /^[\w-]{11}$/.test(s?.yt || "") ? s.yt : "" };
    return song.id && song.title ? song : null;
  }
  const cleanList = (l) => ({ id: text(l?.id, 40) || newId(), name: text(l?.name, 60) || "פלייליסט", songs: (Array.isArray(l?.songs) ? l.songs : []).map(cleanSong).filter((s, i, all) => s && all.findIndex((x) => x?.id === s.id) === i).slice(0, MAX_SONGS) });
  const list = () => lists.find((l) => l.id === chosen) || lists[0];
  async function save() { try { await host.save(lists); } catch (e) { console.warn(e); } draw(); }
  const ready = (async () => {
    if (DESKTOP) await new Promise((r) => window.pywebview?.api ? r() : addEventListener("pywebviewready", r, { once: true }));
    try { lists = (await host.load() || []).map(cleanList); } catch (e) { console.warn(e); }
    if (!lists.length) lists = [{ id: newId(), name: "השירים שלי", songs: [] }];
    chosen = lists[0].id;
  })();

  /* -- search -- */
  const videoId = (t) => t.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/)?.[1] || "";
  async function catalogue(q) {
    // No "media" here: with it, Apple sends iPhones to the Music app instead of answering.
    const r = await fetch("https://itunes.apple.com/search?" + new URLSearchParams({ term: q, entity: "song", country: "IL", limit: 25 }));
    if (!r.ok) throw new Error("search " + r.status);
    return (await r.json()).results.filter((x) => x.kind === "song").map((x) => cleanSong({ id: "a" + x.trackId, title: x.trackName, artist: x.artistName, art: (x.artworkUrl100 || "").replace("100x100", "200x200"), preview: x.previewUrl })).filter(Boolean);
  }
  async function fromLink(id) {
    const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + id));
    if (!r.ok) throw new Error("link " + r.status);
    const d = await r.json();
    return cleanSong({ id: "y" + id, title: d.title, artist: d.author_name, art: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, yt: id });
  }
  let turn = 0, wait = 0;
  async function search(words) {
    clearTimeout(wait);
    if (words !== undefined) ui.input.value = words;
    const q = ui.input.value.trim().slice(0, 300), mine = ++turn, say = (t) => ui.found.replaceChildren(h("p", { class: "muted" }, t));
    if (q.length < 2) { found = []; return ui.found.replaceChildren(); }
    say("מחפש...");
    try {
      const link = videoId(q), result = link ? [await fromLink(link)] : await catalogue(q);
      if (mine !== turn) return;
      found = result;
      if (!found.length) return say("לא מצאתי. נסה את שם הזמר או כתיב אחר, או הדבק קישור מיוטיוב.");
      drawFound();
    } catch (e) { console.warn(e); if (mine === turn) say(videoId(q) ? "לא הצלחתי לפתוח את הקישור. אולי הסרטון פרטי או שאין אינטרנט." : "החיפוש לא הצליח. בדוק את החיבור לאינטרנט ונסה שוב."); }
  }

  /* -- player -- */
  let queue = [], at = -1, shuffle = false, run = 0, frame = null, frameReady = false, playing = false;
  const audio = new Audio();
  audio.preload = "none";
  const now = () => queue[at], onGames = () => page === "games" || page === "holo";
  const command = (func, ...args) => frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), YT);
  const wholeUrl = (s) => s.yt ? "https://www.youtube.com/watch?v=" + s.yt : "https://www.youtube.com/results?search_query=" + encodeURIComponent(`${s.title} ${s.artist}`);
  function paint(note) {
    const s = now();
    ui.player.hidden = !s;
    if (!s) return drawMarks();
    ui.name.textContent = s.title; ui.by.textContent = s.artist;
    if (note !== undefined) ui.note.textContent = note;
    ui.main.replaceChildren(icon(playing ? "pause" : "play")); ui.main.setAttribute("aria-label", playing ? "עצור" : "נגן");
    ui.art.hidden = !!s.yt || !s.art; if (!ui.art.hidden && ui.art.getAttribute("src") !== s.art) ui.art.src = s.art;
    ui.screen.hidden = !s.yt; ui.line.hidden = !!s.yt; ui.whole.hidden = !!s.yt;
    drawMarks();
  }
  const drawMarks = () => { for (const el of document.querySelectorAll("#p-songs [data-song]")) el.classList.toggle("playing", el.dataset.song === now()?.id); };
  function dropFrame() { frame?.remove(); frame = null; frameReady = false; }
  async function start(i, songs = queue) {
    const mine = ++run;
    queue = [...songs]; at = i; playing = false;
    const s = now();
    if (!s) return stop();
    audio.pause();
    if (!s.yt && host.key) {
      command("pauseVideo"); paint("מחפש את השיר המלא ביוטיוב...");
      try { const id = await host.video(`${s.title} ${s.artist}`); if (mine !== run) return; if (id) attach(s, id); } catch (e) { if (mine !== run) return; console.warn(e); if (!DESKTOP) toast(e.message, "error"); }
    }
    if (s.yt) return video(s);
    dropFrame();
    if (!s.preview) { paint("אין קטע להשמעה. אפשר לפתוח ביוטיוב."); return; }
    audio.src = s.preview; paint("קטע של 30 שניות");
    audio.play().catch((e) => { if (mine !== run || e.name === "AbortError") return; playing = false; paint(e.name === "NotAllowedError" ? "לחץ על ניגון" : "לא הצלחתי לנגן. בדוק את החיבור לאינטרנט"); });
  }
  function video(s) {
    paint("השיר המלא, מיוטיוב");
    if (frame && frameReady) return command("loadVideoById", s.yt);          // the same player goes on without another touch
    dropFrame();
    frame = h("iframe", { title: "נגן יוטיוב", allow: "autoplay; encrypted-media; picture-in-picture", referrerPolicy: "strict-origin-when-cross-origin", src: `${YT}/embed/${s.yt}?` + new URLSearchParams({ autoplay: 1, playsinline: 1, enablejsapi: 1, rel: 0, hl: "he", origin: location.origin }) });
    const own = frame;
    let tries = 0;
    (function hello() { if (frame !== own || frameReady || tries++ > 40) return; own.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT); setTimeout(hello, 250); })();
    ui.screen.replaceChildren(frame);
  }
  addEventListener("message", (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== YT) return;
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (!frameReady) { frameReady = true; command("addEventListener", "onStateChange"); command("addEventListener", "onError"); }
    if (m.event === "onStateChange") { const was = playing; playing = m.info === 1 || m.info === 3; if (was !== playing) paint(); if (m.info === 0) step(1, true); if (playing && onGames()) pause(); }
    if (m.event === "onError") { playing = false; paint("הסרטון הזה לא מורשה לניגון כאן. אפשר לפתוח אותו ביוטיוב."); ui.whole.hidden = false; }
  });
  audio.onplaying = () => { if (!now()?.yt) { playing = true; paint(); } };
  audio.onpause = () => { if (!now()?.yt) { playing = false; paint(); } };
  audio.onended = () => step(1, true);
  audio.onerror = () => { if (audio.getAttribute("src") && !now()?.yt) { playing = false; paint("לא הצלחתי לנגן את הקטע הזה"); } };
  audio.ontimeupdate = () => { ui.fill.style.width = `${audio.duration ? audio.currentTime / audio.duration * 100 : 0}%`; };
  function pause() { if (now()?.yt) command("pauseVideo"); else audio.pause(); }
  function toggle() { const s = now(); if (!s) return; if (playing) return pause(); if (s.yt && frame) command("playVideo"); else if (!s.yt && audio.getAttribute("src") && !audio.error) audio.play().catch(() => start(at)); else start(at); }
  /* ended: the song finished by itself, so the last one stops instead of starting over. */
  function step(n, ended = false) {
    if (!queue.length) return;
    if (shuffle && queue.length > 1) { let i; do i = Math.floor(Math.random() * queue.length); while (i === at); return start(i); }
    if (ended && at + n >= queue.length) { playing = false; return paint(); }
    start((at + n + queue.length) % queue.length);
  }
  function stop() { run++; queue = []; at = -1; playing = false; audio.pause(); audio.removeAttribute("src"); dropFrame(); paint(); }
  /* A found link is kept with the song, in every list that has it. */
  function attach(song, id) {
    song.yt = id;
    let kept = false;
    for (const s of [...lists.flatMap((l) => l.songs), ...found, ...queue]) if (s.id === song.id && s.yt !== id) { s.yt = id; kept = true; }
    if (kept || lists.some((l) => l.songs.includes(song))) save();
  }

  /* -- the page -- */
  const ui = {};
  function drawFound() { ui.found.replaceChildren(...found.map((s, i) => row(s, () => start(i, found), round("plus", `הוסף את ${s.title} לפלייליסט`, () => add(s))))); drawMarks(); }
  function row(s, play, ...buttons) {
    return h("div", { class: "song", "data-song": s.id }, h("button", { type: "button", class: "song-play", onclick: play, "aria-label": `נגן: ${s.title}, ${s.artist}` },
      s.art ? h("img", { src: s.art, alt: "", loading: "lazy" }) : h("i"), h("span", {}, h("b", {}, s.title), h("small", {}, s.artist + (s.yt ? " · שיר מלא" : "")))), ...buttons);
  }
  function draw() {
    const l = list();
    ui.lists.replaceChildren(...lists.map((x) => h("button", { type: "button", class: "btn small", "aria-pressed": String(x === l), onclick: () => { chosen = x.id; draw(); } }, `${x.name} (${x.songs.length})`)), h("button", { type: "button", class: "btn small", onclick: () => rename() }, "+ פלייליסט חדש"));
    ui.tools.replaceChildren(h("button", { type: "button", class: "btn main", disabled: !l.songs.length, onclick: () => start(shuffle ? Math.floor(Math.random() * l.songs.length) : 0, l.songs) }, "נגן הכול"),
      h("button", { type: "button", class: "btn", "aria-pressed": String(shuffle), onclick: () => { shuffle = !shuffle; draw(); } }, icon("shuffle"), "ערבוב"), h("button", { type: "button", class: "btn", onclick: () => rename(l) }, "שנה שם"),
      h("button", { type: "button", class: "btn danger", onclick: async () => { if (!await ask(`למחוק את הפלייליסט "${l.name}"? אי אפשר לשחזר.`, "מחק")) return; lists = lists.filter((x) => x !== l); if (!lists.length) lists = [{ id: newId(), name: "השירים שלי", songs: [] }]; chosen = lists[0].id; save(); } }, "מחק"));
    ui.songs.replaceChildren(...(l.songs.length ? l.songs.map((s, i) => row(s, () => start(i, l.songs), round("more", `אפשרויות: ${s.title}`, () => options(l, s)))) : [h("p", { class: "muted" }, "הפלייליסט ריק. חפש שיר למעלה ולחץ על הפלוס.")]));
    if (found.length) drawFound();
    drawMarks();
  }
  function rename(l, then) {
    if (!l && lists.length >= MAX_LISTS) return toast(`אפשר לשמור עד ${MAX_LISTS} פלייליסטים`);
    const name = h("input", { maxLength: 60, value: l?.name || "", placeholder: "למשל: שירים לאימון", "aria-label": "שם הפלייליסט" });
    const d = openDialog(h("h2", {}, l ? "שם חדש" : "פלייליסט חדש"), h("form", { onsubmit: (e) => {
      e.preventDefault();
      const n = name.value.trim();
      if (!n) return toast("כתוב שם");
      if (l) l.name = n; else { l = { id: newId(), name: n, songs: [] }; lists.push(l); chosen = l.id; }
      d.close(); then ? then(l) : save();
    } }, name, h("div", { class: "row" }, h("button", { class: "btn main" }, "שמור"), h("button", { type: "button", class: "btn", onclick: () => d.close() }, "ביטול"))));
    name.focus();
  }
  function put(l, s) {
    if (l.songs.some((x) => x.id === s.id)) return toast(`השיר כבר ב"${l.name}"`);
    if (l.songs.length >= MAX_SONGS) return toast(`עד ${MAX_SONGS} שירים בפלייליסט`);
    l.songs.push({ ...s }); save(); toast(`נוסף ל"${l.name}"`);
  }
  function add(s) {
    if (lists.length === 1) return put(lists[0], s);
    const d = openDialog(h("h2", {}, `לאן להוסיף את "${s.title}"?`), h("div", { class: "choices" }, lists.map((l) => h("button", { type: "button", class: "btn", onclick: () => { d.close(); put(l, s); } }, l.name))),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: () => rename(null, (l) => put(l, s)) }, "+ חדש"), h("button", { type: "button", class: "btn", onclick: () => d.close() }, "ביטול")));
  }
  function options(l, s) {
    const i = l.songs.indexOf(s), done = (fn) => () => { d.close(); fn(); }, move = (n) => done(() => { l.songs.splice(i, 1); l.songs.splice(i + n, 0, s); save(); });
    const d = openDialog(h("h2", {}, s.title), h("div", { class: "choices" },
      h("button", { type: "button", class: "btn", onclick: done(() => whole(s)) }, s.yt ? "החלף את הקישור ליוטיוב" : "חבר את השיר המלא מיוטיוב"),
      i > 0 && h("button", { type: "button", class: "btn", onclick: move(-1) }, "הזז למעלה"), i < l.songs.length - 1 && h("button", { type: "button", class: "btn", onclick: move(1) }, "הזז למטה"),
      lists.length > 1 && h("button", { type: "button", class: "btn", onclick: done(() => add(s)) }, "הוסף לפלייליסט אחר"),
      h("button", { type: "button", class: "btn danger", onclick: done(() => { l.songs.splice(i, 1); save(); }) }, "הסר מהפלייליסט")), h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: () => d.close() }, "סגור")));
  }
  /* The whole song: open YouTube, copy the link there, paste it here once. */
  function whole(s) {
    const link = h("input", { type: "url", dir: "ltr", maxLength: 300, placeholder: "https://youtu.be/...", "aria-label": "קישור מיוטיוב" });
    const d = openDialog(h("h2", {}, "השיר המלא"), h("p", { class: "muted" }, "1. פתח את יוטיוב ומצא את השיר. 2. לחץ שם על שיתוף והעתק את הקישור. 3. הדבק אותו כאן. מכאן והלאה השיר יתנגן מלא בתוך SHIMI."),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: () => host.open(wholeUrl({ ...s, yt: "" })) }, "פתח את יוטיוב")),
      h("form", { onsubmit: (e) => { e.preventDefault(); const id = videoId(link.value); if (!id) return toast("זה לא נראה כמו קישור לסרטון ביוטיוב", "error"); d.close(); attach(s, id); const i = queue.findIndex((x) => x.id === s.id); i >= 0 ? start(i) : start(0, [s]); } },
        h("div", { class: "row" }, link), h("div", { class: "row" }, h("button", { class: "btn main" }, "חבר ונגן"), h("button", { type: "button", class: "btn", onclick: () => d.close() }, "ביטול"))));
  }
  function keyPanel() {
    const key = h("input", { type: "password", autocomplete: "off", dir: "ltr", placeholder: host.key ? "שמור. הקלד כדי להחליף" : "AIza...", "aria-label": "מפתח YouTube" });
    const keep = async (v) => { try { await host.setKey(v); toast(v ? "המפתח נשמר" : "המפתח נמחק"); ui.key.replaceWith(ui.key = keyPanel()); } catch (e) { console.warn(e); } };
    return h("details", { class: "panel" }, h("summary", {}, host.key ? "שירים מלאים: מפתח YouTube מחובר" : "שירים מלאים בלחיצה אחת"), h("p", { class: "muted" }, "לא חובה. עם מפתח YouTube Data API, בחינם ובמכסה יומית של Google, SHIMI מוצא לבד את השיר המלא. יוצרים אותו ב-console.cloud.google.com עם חשבון Google. בלי מפתח אפשר להדביק קישור מיוטיוב לכל שיר."),
      h("form", { onsubmit: (e) => { e.preventDefault(); if (key.value.trim()) keep(key.value.trim()); } }, h("div", { class: "row" }, key, h("button", { class: "btn" }, "שמור"), host.key && h("button", { type: "button", class: "btn danger", onclick: () => keep("") }, "מחק"))));
  }
  function build() {
    ui.input = h("input", { type: "search", maxLength: 300, autocomplete: "off", enterKeyHint: "search", placeholder: "שם של שיר או זמר", "aria-label": "חיפוש שיר", oninput: () => { clearTimeout(wait); wait = setTimeout(search, 500); } });
    ui.found = h("div", { class: "songs", "aria-live": "polite" }); ui.lists = h("div", { class: "row wrap" }); ui.tools = h("div", { class: "row wrap" }); ui.songs = h("div", { class: "songs" }); ui.key = keyPanel();
    $("p-songs").replaceChildren(h("div", { class: "panel" }, h("h3", {}, "חיפוש שיר"), h("form", { class: "row", onsubmit: (e) => { e.preventDefault(); search(); } }, ui.input, h("button", { class: "btn main" }, "חפש")), ui.found,
      h("p", { class: "muted" }, "אפשר גם להדביק קישור מיוטיוב. החיפוש נשלח ל-Apple, והשירים המלאים מתנגנים בנגן של YouTube.")),
    h("div", { class: "panel" }, h("h3", {}, "הפלייליסטים שלי"), ui.lists, ui.tools, ui.songs), ui.key);
    ui.art = h("img", { alt: "" }); ui.screen = h("div", { class: "song-screen" }); ui.name = h("b"); ui.by = h("small"); ui.note = h("small", { role: "status" }); ui.fill = h("i"); ui.line = h("div", { class: "song-line", dir: "ltr" }, ui.fill);
    ui.main = round("play", "נגן", toggle); ui.main.classList.add("main");
    ui.whole = h("button", { type: "button", class: "btn small", onclick: () => now() && whole(now()) }, "השיר המלא");
    ui.player = h("div", { id: "song-player", role: "region", "aria-label": "נגן שירים", hidden: true }, ui.screen, h("div", { class: "song-bar" }, ui.art, h("div", { class: "song-now" }, ui.name, ui.by, ui.note), ui.whole),
      ui.line, h("div", { class: "song-buttons", dir: "ltr" }, round("back", "השיר הקודם", () => step(-1)), ui.main, round("next", "השיר הבא", () => step(1)), round("close", "סגור את הנגן", stop)));
    document.querySelector("main").after(ui.player);
  }
  build();
  ready.then(draw);

  return {
    search, stop, pause, start, whole,
    async reload() { lists = (await host.load() || []).map(cleanList); if (!lists.length) lists = [{ id: newId(), name: "השירים שלי", songs: [] }]; draw(); },
    async find(words) { await ready; go("songs"); await search(words); return found.slice(0, 5).map((s) => `${s.title}, ${s.artist}`); },
    /* Called on every move between screens. Games need the whole screen, and YouTube may not play hidden. */
    place() {
      document.body.classList.toggle("songs-hidden", onGames());
      if (onGames() || page === "media") pause();
      if (page === "songs") ready.then(() => { ui.key.replaceWith(ui.key = keyPanel()); draw(); });
    },
    clean: cleanList,
    get state() { return { lists, queue, at, playing, yt: !!frame, frameReady }; },
  };
})();
/* "תנגן את השיר ..." typed or spoken. */
const songAsked = (text) => text.match(/(?:^|\s)(?:ת?נגן|ת?שמיע|השמע|ת?חפש|ת?שים|ת?מצא|play|find|search)(?: for)?(?: לי)?(?: את)? (?:ה?שיר(?:ים)?|(?:the |a )?songs?)(?: של| by)? (.+?)[?!.]*$/i)?.[1];
