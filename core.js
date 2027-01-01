"use strict";
/* Helpers and storage. Everything is kept on this phone, in localStorage.
   Text from messages, photos and Claude goes in as text nodes, never as HTML. */

const $ = (id) => document.getElementById(id);
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k in el && k !== "list") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
function toast(text, kind = "") {
  const t = h("div", { class: "toast " + kind }, text);
  $("toasts").append(t);
  while ($("toasts").children.length > 3) $("toasts").firstChild.remove();
  setTimeout(() => t.remove(), kind === "error" ? 6000 : 2400);
}
async function busy(button, work) {
  button.disabled = true;
  try { return await work(); } catch (e) { console.warn(e); toast(e.message || "משהו השתבש", "error"); } finally { button.disabled = false; }
}
function openDialog(...content) {
  const d = $("dialog");
  d.replaceChildren(...content);
  if (!d.open) d.showModal();
  return d;
}
function ask(text, yes = "אישור") {
  return new Promise((resolve) => {
    let result = false;
    const d = openDialog(h("h2", {}, text), h("div", { class: "row" },
      h("button", { class: "btn main", onclick: () => { result = true; d.close(); } }, yes),
      h("button", { class: "btn", onclick: () => d.close() }, "ביטול")));
    d.addEventListener("close", () => resolve(result), { once: true });
  });
}
const field = (label, input, wide) => h("label", { class: "field" + (wide ? " wide" : "") }, label, input);
const select = (options, value, props = {}) => {
  const s = h("select", props, Object.entries(options).map(([k, v]) => h("option", { value: k }, v)));
  s.value = value;
  return s;
};

/* -- dates (local, no UTC shifts) -- */
const KINDS = { homework: "שיעורי בית", test: "מבחן", project: "עבודה", other: "אחר" };
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const parseDay = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const validDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s || "") && iso(parseDay(s)) === s;
const daysLeft = (due) => Math.round((parseDay(due) - addDays(new Date(), 0)) / 864e5);
function dueText(t) {
  if (!t.due) return "ללא תאריך";
  const days = daysLeft(t.due);
  const near = days === 0 ? "היום" : days === 1 ? "מחר" : days < 0 ? "באיחור" : days < 7 ? "יום " + DAYS[parseDay(t.due).getDay()] : "";
  return [near, parseDay(t.due).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" }), t.time].filter(Boolean).join(", ");
}

/* -- storage -- */
/* The same app runs on a computer, where a few things differ. */
const PC = !/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
document.documentElement.classList.toggle("pc", PC);
const DEFAULTS = { theme: "holo", accent: "electric", sounds: true, city: "", box: null, voice_lang: "he-IL", study_minutes: 25, break_minutes: 5, reminder_hour: 17, sensitivity: 50, model: "claude-opus-5-6", speak: true };
const Store = (() => {
  const EMPTY = { tasks: [], chat: [], facts: [], notes: [], scores: {}, study: {}, timer: null, settings: {}, hint: true, progress: null, weather: null, playlists: [] };
  let data = { ...EMPTY };
  try { data = { ...EMPTY, ...JSON.parse(localStorage.getItem("shimi") || "{}") }; } catch (e) { console.warn(e); }
  if (!data.settings.voiced) Object.assign(data.settings, { speak: true, voiced: true });      // once: speaking was off by default before
  data.settings = { ...DEFAULTS, ...data.settings };
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function save() {
    try { localStorage.setItem("shimi", JSON.stringify(data)); }
    catch { toast("אין מקום לשמור במכשיר", "error"); }
  }
  /* Whatever the source (form, photo, Claude, backup file), a task ends up in this form. */
  function clean(t) {
    const title = String(t.title || "").trim().slice(0, 200);
    if (!title) throw new Error("חסרה כותרת למשימה");
    return { id: String(t.id || id()), title, subject: String(t.subject || "").slice(0, 60), kind: KINDS[t.kind] ? t.kind : "other",
      due: validDay(t.due) ? t.due : null, time: /^\d\d:\d\d$/.test(t.time || "") ? t.time : null, notes: String(t.notes || "").slice(0, 1000), done: !!t.done };
  }
  return {
    get data() { return data; },
    save,
    tasks: () => [...data.tasks].sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || (a.time || "99").localeCompare(b.time || "99")),
    putTask(t) {
      const task = clean(t), i = data.tasks.findIndex((x) => x.id === task.id);
      if (i >= 0) data.tasks[i] = task;
      else {
        if (data.tasks.some((x) => !x.done && x.title === task.title && x.due === task.due)) return null;   // already there
        data.tasks.push(task);
      }
      save();
      return task;
    },
    setDone(taskId, done) { const t = data.tasks.find((x) => x.id === taskId); if (t) { t.done = !!done; save(); if (done) Progress.event("task", taskId); } return t; },
    deleteTask(taskId) { data.tasks = data.tasks.filter((x) => x.id !== taskId); save(); },
    addChat(role, text) { data.chat.push({ role, text }); data.chat = data.chat.slice(-200); save(); },
    remember(text) { text = String(text).trim().slice(0, 400); if (text && !data.facts.some((f) => f.text === text)) { data.facts.push({ id: id(), text }); data.facts = data.facts.slice(-100); save(); } },
    forget(factId) { data.facts = data.facts.filter((f) => f.id !== factId); save(); },
    addNote(title, text) { data.notes.unshift({ id: id(), title: String(title).slice(0, 80), text: String(text).slice(0, 20000), day: iso(new Date()) }); data.notes = data.notes.slice(0, 60); save(); },
    deleteNote(noteId) { data.notes = data.notes.filter((n) => n.id !== noteId); save(); },
    addStudy(minutes, day = iso(new Date())) { if (minutes > 0) { data.study[day] = (data.study[day] || 0) + minutes; save(); Progress.event("study", minutes); } },
    set(changes) { Object.assign(data.settings, changes); save(); },
    backup: () => JSON.stringify({ app: "SHIMI", tasks: data.tasks, facts: data.facts, notes: data.notes, scores: data.scores, study: data.study, progress: data.progress, playlists: data.playlists }, null, 1),
    /* Adds to what is here; never replaces it. */
    restore(text) {
      let b;
      try { b = JSON.parse(text); } catch { throw new Error("הקובץ הזה לא גיבוי של SHIMI"); }
      if (b?.app !== "SHIMI" || !Array.isArray(b.tasks)) throw new Error("הקובץ הזה לא גיבוי של SHIMI");
      let n = 0;
      for (const t of b.tasks) if (!data.tasks.some((x) => x.id === t.id)) { try { data.tasks.push(clean(t)); n++; } catch { /* a broken row */ } }
      for (const f of b.facts || []) if (typeof f?.text === "string") this.remember(f.text);
      for (const x of b.notes || []) if (typeof x?.text === "string" && !data.notes.some((y) => y.text === x.text)) data.notes.push({ id: id(), title: String(x.title || "סיכום").slice(0, 80), text: x.text.slice(0, 20000), day: validDay(x.day) ? x.day : iso(new Date()) });
      for (const [k, v] of Object.entries(b.scores || {})) if (Number(v) > (data.scores[k] || 0)) data.scores[k] = Number(v);
      for (const [k, v] of Object.entries(b.study || {})) if (validDay(k) && Number(v) > (data.study[k] || 0)) data.study[k] = Number(v);
      for (const l of Array.isArray(b.playlists) ? b.playlists : []) { const c = Songs.clean(l); if (c.songs.length && !data.playlists.some((x) => x.id === c.id)) data.playlists.push(c); }
      const g = b.progress;
      if (Number.isFinite(g?.xp) && g.xp > (data.progress?.xp || 0) && Array.isArray(g.got) && Array.isArray(g.paid) && Array.isArray(g.claimed) && g.plays && g.count) data.progress = g;
      save();
      return n;
    },
    clear() { data = { ...EMPTY, tasks: [], chat: [], facts: [], notes: [], scores: {}, study: {}, playlists: [], settings: { ...DEFAULTS } }; localStorage.removeItem("shimi"); localStorage.removeItem("shimi-youtube-key"); this.key = ""; },
    get key() { return localStorage.getItem("shimi-key") || ""; },
    set key(v) { v ? localStorage.setItem("shimi-key", v) : localStorage.removeItem("shimi-key"); },
  };
})();

/* Hands a file to the iPhone's share sheet, or downloads it where there is none. Call from a tap. */
async function shareFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; if (e.name === "NotAllowedError") return toast("כדי לשמור או לשתף, לחץ באצבע"); }
  }
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const TITLES = { home: "SHIMI", board: "לוח לימודים", learn: "לימוד", games: "משחקים", media: "מדיה", songs: "שירים", chat: "ג'רוויס", settings: "הגדרות", hand: "שליטה ביד", holo: "הולוגרמה", tools: "כלים", progress: "הישגים ורמות" };
const PLACES = { home: ["בית", "מסך הבית", "home"], board: ["לוח", "לוח לימודים", "משימות", "מבחנים", "tasks", "school"], learn: ["לימוד", "לימודים", "טיימר", "עזרה בשיעורים", "homework", "study", "timer"], games: ["משחקים", "משחקי AR", "משחקי מציאות", "games"], songs: ["שירים", "פלייליסט", "מוזיקה", "songs", "music", "playlist"], media: ["מדיה", "מצגת", "סרטון", "מצלמה", "media"], chat: ["עוזר", "chat"], settings: ["הגדרות", "settings"], hand: ["כיול", "hand"], holo: ["הולוגרמה", "מציאות", "hologram"], tools: ["כלים", "מחשבון", "שעון עצר", "מזג אוויר", "לוח שנה", "tools", "calculator", "weather"], progress: ["הישגים", "רמות", "אתגרים", "פרסים", "achievements"] };
const ORDER = ["home", "board", "learn", "games", "media", "chat"];
let page = "home", state = { camera: false, control: false, hand: false, pose: "none", error: "", points: [], aspect: 1 };
const info = { settings: Store.data.settings, get scores() { return Store.data.scores; } };

/* The games came from the desktop app and ask for these by name. */
const API = {
  set_camera: (on) => { if (on || !state.control) return Hand.camera(on); },
  add_score(id, points) {
    const best = points > (Store.data.scores[id] || 0);
    if (best) { Store.data.scores[id] = points; Store.save(); }
    Progress.event("game", points, { id, best });
    return best;
  },
  async save_drawing(url) {
    const bytes = Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: "image/png" });
    // Sharing needs a real tap, and "שמור" may have been pinched.
    const d = openDialog(h("h2", {}, "הציור שלך"), h("img", { class: "page-photo", src: url, alt: "הציור" }), h("div", { class: "row" },
      h("button", { class: "btn main", onclick: () => shareFile(blob, "SHIMI.png") }, "שמור או שתף"), h("button", { class: "btn", onclick: () => d.close() }, "סגור")));
    return false;
  },
};
const call = async (name, ...args) => API[name](...args);
