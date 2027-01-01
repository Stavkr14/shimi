"use strict";


function go(name) {
  const left = page === "games" && name !== "games";
  const was = page;
  page = name;
  Quick.close();
  if (left) Games.leave();
  if (was === "holo" && name !== "holo") Holo.stop();
  if (Media.active) Media.list();
  if (Quiz.active && name !== "learn") Quiz.stop();
  for (const p of document.querySelectorAll(".page")) p.hidden = p.id !== "p-" + name;
  for (const b of document.querySelectorAll("nav button")) b.dataset.page === name ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  $("title").textContent = TITLES[name];
  document.body.dataset.page = name;
  if (name === "home") drawHome();
  if (name === "board") drawBoard();
  if (name === "learn") { drawStudy(); drawNotes(); }
  if (name === "settings") drawSettings();
  if (name === "hand") drawHand();
  if (name === "tools") Tools.draw();
  if (name === "progress") Progress.draw();
  if (name === "holo" && was !== "holo") Holo.start();
  if (["home", "chat", "hand"].includes(name)) Orb.run();
  if (name === "chat") $("chat").lastChild?.scrollIntoView({ block: "end" });
  Songs.place();
  HandPointer.sync();
  Control.settle();
}
/* The next screen lies to the left, as in a Hebrew book: a hand moving right pulls it in. */
function turn(step) { if (!ORDER.includes(page)) return go("home"); const i = ORDER.indexOf(page) + step; if (i >= 0 && i < ORDER.length) go(ORDER[i]); }
function openPlace(id) {
  if (Games.names[id]) { go("games"); Games.open(id); return true; }
  if (!TITLES[id]) return false;
  go(id);
  return true;
}

/* -- home -- */
function drawHome() {
  const open = Store.tasks().filter((t) => !t.done), now = open.filter((t) => t.due && daysLeft(t.due) <= 1), rows = (now.length ? now : open).slice(0, 3);
  $("hand-start").textContent = state.control ? "כבה שליטה ביד" : "הפעל שליטה ביד";
  $("hand-start").classList.toggle("main", !state.control);
  if (!state.control) $("hand-status").textContent = "";
  $("home-tasks").replaceChildren(h("div", { class: "row between" }, h("h3", {}, now.length ? "להיום ולמחר" : "מה הלאה"), h("button", { class: "btn small", onclick: () => go("board") }, "ללוח")),
    ...(rows.length ? rows.map(taskRow) : [h("p", { class: "muted" }, "אין משימות פתוחות.")]));
  drawLevel(); Tools.clock(); Tools.weather();
}
function drawLevel() {
  const s = Progress.summary(), left = Progress.challenges().length - Progress.data.claimed.length;
  $("level").replaceChildren(h("div", { class: "row between" }, h("b", {}, `רמה ${s.level}`), h("small", { class: "muted" }, left ? `${left} אתגרים מחכים היום` : "כל האתגרים הושלמו")), Progress.bar(s.part));
}
function drawHand() {
  const s = info.settings;
  $("hand-tools").replaceChildren(
    h("button", { class: "btn main block", onclick: () => Control.set(!state.control) }, state.control ? "כבה שליטה ביד" : "הפעל שליטה ביד"),
    h("div", { class: "panel" }, h("h3", {}, "כיול"), h("p", { class: "muted" }, s.box ? "הכיול שלך פעיל. הסמן מגיע לקצוות לפי התנועה שהראית." : "שבע שניות שבהן מזיזים את היד לכל הפינות הנוחות, והסמן מתאים את עצמו."), h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: () => Control.calibrate() }, s.box ? "כייל שוב" : "התחל כיול"), s.box && h("button", { class: "btn", onclick: () => { Store.set({ box: null }); drawHand(); } }, "בטל כיול"))),
    !s.box && h("div", { class: "panel" }, field("רגישות: כמה מעט צריך להזיז את היד", h("input", { type: "range", min: 0, max: 100, value: s.sensitivity, onchange: (e) => Store.set({ sensitivity: Number(e.target.value) }) }))) || "",
    h("button", { class: "btn block", onclick: () => $("guide").onclick() }, "כל המחוות"));
}
$("hand-start").onclick = () => Control.set(!state.control);
for (const b of document.querySelectorAll("[data-go]")) b.onclick = () => openPlace(b.dataset.go);
$("guide").onclick = () => {
  const row = (a, b) => h("div", { class: "guide-row" }, h("b", {}, a), h("span", {}, b));
  const d = openDialog(h("h2", {}, "מה היד יודעת לעשות"),
    row("להזיז את היד", "מזיז את הסמן"), row("צביטה", "לחיצה. צבוט והזז כדי לגרור ולצייר"), row("שתי צביטות", "על משימה: סמן שסיימת. בנגן: 10 שניות קדימה"),
    row("שתי אצבעות, למעלה ולמטה", "גלילה. בנגן: עוצמת הקול"), row("שתי אצבעות, לצדדים", "מעבר מסך. בנגן ובמצגת: הבא והקודם"), row("אגרוף סגור, לשנייה", "פותח תפריט עגול"), row("שתי אצבעות בצילום", "צילום אחרי שלוש שניות"),
    h("h3", { class: "gap" }, PC ? "מה אי אפשר כאן" : "מה האייפון לא מאפשר"), h("p", { class: "muted" }, PC ? "כאן השליטה ביד עובדת בתוך החלון הזה. לשליטה בעכבר של כל המחשב ובתוכנות אחרות יש את SHIMI הרגיל, עם הסמל שלו. קבוצות וואטסאפ לא נקראות מכאן לבד: מדביקים הודעות או מייצאים צ'אט. לבחירת קובץ ולהקלדה צריך עכבר ומקלדת." : "אף אפליקציה לא יכולה לשלוט ביד באפליקציות אחרות, כמו יוטיוב, ספוטיפיי או וואטסאפ, או בעוצמה הכללית של הטלפון. קריאה אוטומטית של קבוצות וואטסאפ גם לא אפשרית: מדביקים הודעות או מייצאים צ'אט. לבחירת קובץ, להקלדה ולשיתוף צריך מגע של אצבע. גם מצב הסוללה חסום לאתרים באייפון, ומכשירי בית חכם דורשים אפליקציה של היצרן."),
    h("div", { class: "row" }, h("button", { class: "btn main", onclick: () => d.close() }, "הבנתי")));
};

/* -- board -- */
let weekStart = null, filter = "open";
function drawBoard() {
  const tasks = Store.tasks(), today = iso(new Date());
  const first = weekStart ?? addDays(new Date(), -new Date().getDay()), short = (d) => d.toLocaleDateString("he-IL", { day: "numeric", month: "numeric" });
  $("week-name").textContent = `${short(first)} עד ${short(addDays(first, 6))}`;
  $("week").replaceChildren(...DAYS.map((name, i) => {
    const d = addDays(first, i), key = iso(d), due = tasks.filter((t) => t.due === key && !t.done);
    return h("button", { class: "day" + (key === today ? " today" : ""), "aria-label": `יום ${name} ${short(d)}, ${due.length} משימות`, onclick: () => openDay(key) },
      h("small", {}, i === 6 ? "ש'" : "אבגדהו"[i] + "'"), h("b", {}, d.getDate()), h("span", { class: "dots" }, due.slice(0, 3).map((t) => h("i", { class: "dot k-" + t.kind }))));
  }));
  const near = tasks.filter((t) => !t.done && t.due && [0, 1].includes(daysLeft(t.due)) && t.kind !== "other");
  $("soon").replaceChildren(...(near.length ? [h("div", { class: "panel soon" }, h("h3", {}, "מתקרב"), near.map((t) => h("p", {}, h("b", {}, daysLeft(t.due) ? "מחר: " : "היום: "), t.title)))] : []));
  const filters = { open: "פתוחות", homework: "שיעורי בית", test: "מבחנים", project: "עבודות", done: "הושלמו" };
  $("filters").replaceChildren(...Object.entries(filters).map(([k, v]) => h("button", { class: "btn small", "aria-pressed": String(filter === k), onclick: () => { filter = k; drawBoard(); } }, v)));
  const shown = tasks.filter((t) => filter === "done" ? t.done : !t.done && (filter === "open" || t.kind === filter));
  $("tasks").replaceChildren(...(shown.length ? shown.map(taskRow) : [h("p", { class: "empty" }, filter === "done" ? "עוד לא סיימת משימות." : "אין כאן משימות.")]));
}
function taskRow(t) {
  const late = !t.done && t.due && daysLeft(t.due) < 0;
  return h("div", { class: `task k-${t.kind}${t.done ? " done" : ""}${late ? " late" : ""}` },
    h("button", { class: "check", role: "checkbox", "aria-checked": String(t.done), "aria-label": "סיימתי: " + t.title, onclick: () => tick(t) }),
    h("button", { class: "task-text", "data-double": "", onclick: () => editTask(t), ontwice: () => tick(t) }, h("b", {}, t.title), h("small", {}, h("i", { class: "dot" }), [KINDS[t.kind], t.subject].filter(Boolean).join(", ")), h("small", { class: "when" }, dueText(t))));
}
const redraw = () => page === "home" ? drawHome() : drawBoard();
function tick(t) { Store.setDone(t.id, !t.done); if (t.done) toast("סומן כהושלם"); redraw(); }
function openDay(key) {
  const due = Store.tasks().filter((t) => t.due === key);
  if (!due.length) return editTask({ due: key });
  const d = openDialog(h("h2", {}, parseDay(key).toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long" })), due.map((t) => h("button", { class: `btn block k-${t.kind}`, onclick: () => editTask(t) }, h("i", { class: "dot" }), t.title)),
    h("div", { class: "row" }, h("button", { class: "btn main", onclick: () => editTask({ due: key }) }, "הוסף ליום הזה"), h("button", { class: "btn", onclick: () => d.close() }, "סגור")));
}
function editTask(t = {}) {
  const f = {
    title: h("input", { value: t.title || "", maxLength: 200, required: true }), subject: h("input", { value: t.subject || "", maxLength: 60 }), kind: select(KINDS, t.kind || "homework"),
    due: h("input", { type: "date", value: t.due || "" }), time: h("input", { type: "time", value: t.time || "" }), notes: h("textarea", { value: t.notes || "", maxLength: 1000 }) };
  const form = h("form", { onsubmit: (e) => {
    e.preventDefault();
    if (!f.title.value.trim()) return toast("כתוב מה צריך לעשות");
    const saved = Store.putTask({ id: t.id, done: t.done, ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value])) });
    if (!saved) toast("המשימה הזאת כבר בלוח");
    d.close(); redraw();
  } }, h("div", { class: "form" }, field("מה צריך לעשות", f.title, true), field("סוג", f.kind), field("מקצוע", f.subject), field("תאריך", f.due), field("שעה", f.time), field("הערות", f.notes, true)),
  h("div", { class: "row wrap" }, h("button", { class: "btn main" }, "שמור"), h("button", { type: "button", class: "btn", onclick: () => d.close() }, "ביטול"),
    t.id && t.due && h("button", { type: "button", class: "btn", onclick: () => calendar(t) }, "תזכורת ביומן"),
    t.id && h("button", { type: "button", class: "btn danger", onclick: async () => { if (await ask(`למחוק את "${t.title}"? אי אפשר לשחזר.`, "מחק")) { Store.deleteTask(t.id); redraw(); } } }, "מחק")));
  const d = openDialog(h("h2", {}, t.id ? "עריכת משימה" : "משימה חדשה"), form);
}
/* A web app can't wake a closed iPhone, but the Calendar can: an event with an alert on the day before. */
function icsFor(t) {
  const esc = (s) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
  const fold = (line) => { const out = []; let cur = "", n = 0; for (const c of line) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { out.push(cur); cur = " "; n = 1; } cur += c; n += b; } return [...out, cur].join("\r\n"); };
  const day = t.due.replaceAll("-", ""), after = iso(addDays(parseDay(t.due), 1)).replaceAll("-", "");
  // For an all-day event the alert counts from midnight.
  const before = 24 - info.settings.reminder_hour;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SHIMI//HE", "BEGIN:VEVENT", `UID:${t.id}@shimi`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`, `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${after}`,
    `SUMMARY:${esc(t.kind === "other" || t.title.includes(KINDS[t.kind]) ? t.title : `${KINDS[t.kind]}: ${t.title}`)}`, `DESCRIPTION:${esc([t.subject, t.time, t.notes].filter(Boolean).join("\n"))}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(t.title)}`, `TRIGGER:-PT${before}H`, "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
}
const calendar = (t) => shareFile(new Blob([icsFor(t)], { type: "text/calendar" }), "shimi.ics");

/* Suggested tasks, checked by the user before they go on the board. */
function showFound(found, box, how) {
  if (!found.length) return box.replaceChildren(h("p", { class: "empty" }, "לא נמצאו משימות. " + how));
  const rows = found.map((t) => {
    const f = { title: h("input", { value: t.title, "aria-label": "כותרת" }), kind: select(KINDS, t.kind, { "aria-label": "סוג" }), due: h("input", { type: "date", value: validDay(t.due) ? t.due : "", "aria-label": "תאריך" }) };
    const use = h("input", { type: "checkbox", checked: true, "aria-label": "הוסף" });
    return { f, t, use, el: h("div", { class: "found" }, use, f.title, f.kind, f.due) };
  });
  box.replaceChildren(h("p", { class: "muted" }, how + " בדוק לפני שמוסיפים."), ...rows.map((r) => r.el), h("button", { class: "btn main block", onclick: () => {
    let n = 0;
    for (const r of rows) if (r.use.checked && r.f.title.value.trim() && Store.putTask({ ...r.t, title: r.f.title.value, kind: r.f.kind.value, due: r.f.due.value })) n++;
    toast(n ? `נוספו ${n} משימות` : "לא נוספו משימות"); box.replaceChildren(); $("dialog").close(); go("board");
  } }, "הוסף ללוח"));
}
$("from-whatsapp").onclick = () => {
  const text = h("textarea", { class: "tall", placeholder: "הדבק כאן הודעות", "aria-label": "הודעות" }), box = h("div");
  const show = (t) => showFound(Extract.current(Extract.parseChat(t)), box, "זוהה במכשיר לפי מילות מפתח.");
  let latest = "";
  const digest = h("button", { class: "btn", onclick: () => {
    const all = text.value.trim() || latest;
    if (!all) return toast("הדבק קודם הודעות או בחר קובץ");
    busy(digest, async () => {
      if (!Store.key) throw new Error("לסיכום צריך מפתח Claude. אפשר להוסיף אותו בהגדרות");
      box.replaceChildren(h("p", { class: "empty" }, "מסכם..."));
      try { box.replaceChildren(answerBox("סיכום הודעות הכיתה", await Claude.digest(all.slice(-40000)))); } catch (e) { box.replaceChildren(); throw e; }
    });
  } }, "סכם הודעות");
  const file = h("input", { type: "file", accept: ".txt,.zip,text/plain,application/zip", class: "unseen", onchange: async () => {
    const f = file.files[0];
    if (!f) return;
    try { latest = /\.zip$/i.test(f.name) ? await Extract.readZip(await f.arrayBuffer()) : await f.text(); show(latest); } catch (e) { toast(e.message, "error"); }
    file.value = "";
  } });
  const d = openDialog(h("h2", {}, "משימות מוואטסאפ"), h("p", { class: "muted" }, "העתק הודעות והדבק, או ייצא צ'אט: שם הצ'אט > ייצוא צ'אט > ללא מדיה > שמירה בקבצים. חיפוש המשימות נעשה במכשיר. \"סכם הודעות\" שולח אותן ל-Claude."), text,
    h("div", { class: "row wrap" }, h("button", { class: "btn main", onclick: () => text.value.trim() ? show(text.value) : toast("הדבק קודם הודעות") }, "מצא משימות"), h("label", { class: "btn" }, "קובץ צ'אט", file), digest, h("button", { class: "btn", onclick: () => d.close() }, "סגור")), box);
};

/* -- assistant -- */
function bubble(text, cls = "") { const b = h("div", { class: "bubble " + cls }, text); $("chat").append(b); b.scrollIntoView({ block: "end" }); return b; }
function welcome() {
  $("chat").replaceChildren();
  bubble(Store.key ? "היי, אני ג'רוויס. אני יכול לנהל משימות, להפעיל טיימר ולענות על שיעורי בית." : "היי, אני ג'רוויס! כרגע אני מבין פקודות פשוטות, למשל \"תוסיף מבחן באנגלית ביום רביעי\", ופותר חשבון ומשוואות. לשיחה חופשית הוסף מפתח Claude בהגדרות.");
}
/* iPhones let a page speak later only if its voice was started by a touch. */
function wakeVoice() {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const first = new SpeechSynthesisUtterance(" "); first.volume = 0; speechSynthesis.speak(first);
}
let spoken = [];                                       // kept, or some browsers drop a sentence halfway
function hush() { spoken = []; window.speechSynthesis?.cancel(); if (Orb.mode === "speaking") Orb.set("idle"); }
function speak(text, asked = false) {
  if (!asked && !info.settings.speak || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const lang = /[א-ת]/.test(text) ? "he-IL" : "en-US", voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-").startsWith(lang.slice(0, 2)) || lang === "he-IL" && v.lang.startsWith("iw"));
  const parts = (text.match(/[^.!?\n]+(?:[.!?]+(?=\s|$)|\n|$|[.!?])/g) || [text]).map((s) => s.trim()).filter((s) => /[\p{L}\d]/u.test(s));
  const mine = spoken = parts.map((p) => { const u = new SpeechSynthesisUtterance(p); u.lang = lang; if (voice) u.voice = voice; return u; });
  const show = text.slice(0, 160), end = () => { if (spoken === mine && Orb.mode === "speaking") Orb.set("idle", show); };
  mine.forEach((u, i) => { u.onstart = () => { if (spoken === mine) Orb.set("speaking", show); }; u.onerror = end; if (i === mine.length - 1) u.onend = end; speechSynthesis.speak(u); });
}
let chatting = false;
$("chat-form").onsubmit = (e) => { e.preventDefault(); const text = $("chat-input").value.trim(); if (text && !chatting) { wakeVoice(); $("chat-input").value = ""; converse(text); } };
/* aloud: the question was spoken, so the answer is too. */
async function converse(text, aloud = false) {
  if (chatting) return;
  chatting = true;
  bubble(text, "me");
  const wait = bubble("חושב...", "wait");
  Orb.set("thinking");
  Store.addChat("user", text);
  try { const r = await Claude.chat(text); Store.addChat("assistant", r); wait.remove(); bubble(r); Orb.set("idle", r.slice(0, 160)); speak(r, aloud); }
  catch (err) { wait.textContent = err.message; Orb.set("idle", err.message); }
  chatting = false;
}
/* Talking to the assistant. Safari may allow this in the browser and not from the Home Screen; the keyboard's own microphone always works. */
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
let listening = null;
$("mic").onclick = $("talk").onclick = () => {
  if (listening) return listening.stop();
  if (chatting) return;
  if (Orb.mode === "speaking") return hush();          // a tap while it talks makes it stop
  wakeVoice();
  const other = () => { Orb.set("idle"); if (page !== "chat") go("chat"); toast("כאן מדברים דרך המיקרופון של המקלדת"); $("chat-input").focus(); };
  if (!Speech) return other();
  Songs.pause();
  const r = listening = new Speech();
  let heard = "";
  r.lang = info.settings.voice_lang; r.interimResults = true;
  r.onresult = (e) => { heard = [...e.results].map((x) => x[0].transcript).join(" "); $("chat-input").value = heard; Orb.set("listening", heard); };
  r.onerror = (e) => { heard = ""; if (e.error === "no-speech") toast("לא שמעתי. נסה שוב"); else if (e.error !== "aborted") other(); };
  r.onend = () => { listening = null; $("mic").setAttribute("aria-pressed", "false"); $("chat-input").value = ""; if (heard.trim()) converse(heard.trim(), true); else if (Orb.mode === "listening") Orb.set("idle"); };
  Orb.set("listening");
  $("mic").setAttribute("aria-pressed", "true");
  try { r.start(); } catch { r.onend(); other(); }
};
$("chat-reset").onclick = () => { Claude.reset(); welcome(); };
$("memory").onclick = () => {
  const facts = Store.data.facts, input = h("input", { maxLength: 400, placeholder: "למשל: אני בכיתה ח", "aria-label": "משהו לזכור" });
  const again = () => $("memory").onclick();
  const d = openDialog(h("h2", {}, "מה אני זוכר עליך"), facts.length ? facts.map((f) => h("div", { class: "fact" }, h("span", {}, f.text), h("button", { class: "btn small danger", onclick: () => { Store.forget(f.id); Claude.reset(); again(); } }, "שכח"))) : h("p", { class: "muted" }, "עוד לא שמרתי פרטים עליך."),
    h("form", { class: "row", onsubmit: (e) => { e.preventDefault(); Store.remember(input.value); Claude.reset(); again(); } }, input, h("button", { class: "btn main" }, "זכור")),
    h("p", { class: "muted" }, "נשמר במכשיר. עם מפתח Claude, זה נשלח אליו יחד עם השיחה."),
    h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: () => d.close() }, "סגור"), h("button", { class: "btn danger", onclick: async () => { if (await ask("למחוק את כל מה שאני זוכר ואת כל השיחות? אי אפשר לשחזר.", "מחק הכול")) { Object.assign(Store.data, { facts: [], chat: [] }); Store.save(); Claude.reset(); welcome(); } } }, "מחק הכול")));
};

/* -- settings -- */
function look() {
  document.documentElement.dataset.theme = info.settings.theme; document.documentElement.dataset.accent = info.settings.accent;
  document.querySelector("meta[name=theme-color]").content = { light: "#f1f4f6", holo: "#040a14" }[info.settings.theme] || "#10151b";
  document.documentElement.style.setProperty("--orb", Progress.color());
}
function drawSettings() {
  const s = info.settings, set = (c) => { Store.set(c); look(); };
  const pick = (label, key, options) => field(label, select(options, s[key], { onchange: (e) => set({ [key]: e.target.value }) }));
  const number = (label, key, min, max) => field(label, h("input", { type: "number", inputMode: "numeric", min, max, value: s[key], onchange: (e) => { set({ [key]: Math.max(min, Math.min(max, Math.round(Number(e.target.value)) || min)) }); e.target.value = s[key]; drawTimer(); } }));
  const key = h("input", { type: "password", autocomplete: "off", dir: "ltr", placeholder: Store.key ? "שמור. הקלד כדי להחליף" : "sk-ant-..." });
  const restore = h("input", { type: "file", accept: ".json,application/json", class: "unseen", onchange: async () => { try { toast(`נוספו ${Store.restore(await restore.files[0].text())} משימות`); await Songs.reload(); } catch (e) { toast(e.message, "error"); } restore.value = ""; } });
  $("p-settings").replaceChildren(
    h("div", { class: "panel" }, h("h3", {}, "מראה"), h("div", { class: "form" }, pick("רקע", "theme", { holo: "הולוגרמה", dark: "כהה", light: "בהיר" }), pick("צבע", "accent", { electric: "כחול חשמלי", coral: "כתום", aqua: "טורקיז", blue: "כחול", amber: "צהוב", pink: "ורוד" }), field("צלילים", select({ yes: "כן", no: "לא" }, s.sounds ? "yes" : "no", { onchange: (e) => set({ sounds: e.target.value === "yes" }) })))),
    h("div", { class: "panel" }, h("h3", {}, "לימוד"), h("div", { class: "form" }, number("דקות לימוד", "study_minutes", 1, 120), number("דקות הפסקה", "break_minutes", 1, 60), number("שעת התזכורת ביומן, ביום שלפני", "reminder_hour", 0, 23))),
    h("button", { class: "btn block", onclick: () => go("hand") }, "שליטה ביד, רגישות וכיול"),
    h("div", { class: "panel" }, h("h3", {}, "עוזר AI"), h("form", { class: "form", onsubmit: (e) => { e.preventDefault(); if (!key.value.trim()) return; Store.key = key.value.trim(); Claude.reset(); welcome(); toast("המפתח נשמר"); drawSettings(); } }, field("מפתח Claude API", key, true), h("div", { class: "row wide" }, h("button", { class: "btn" }, "שמור מפתח"), Store.key && h("button", { type: "button", class: "btn danger", onclick: () => { Store.key = ""; Claude.reset(); welcome(); drawSettings(); } }, "מחק מפתח"))),
      h("div", { class: "form" }, pick("מודל", "model", Claude.MODELS), pick("שפת הדיבור", "voice_lang", { "he-IL": "עברית", "en-US": "English" }), field("הקראת תשובות", select({ no: "לא", yes: "כן" }, s.speak ? "yes" : "no", { onchange: (e) => set({ speak: e.target.value === "yes" }) }))),
      h("p", { class: "muted" }, "השימוש עולה כסף בחשבון ה-API שלך. המפתח נשמר במכשיר הזה בלי הצפנה, אז כדאי ליצור מפתח נפרד עם תקרת הוצאה נמוכה.")),
    h("div", { class: "panel" }, h("h3", {}, "הנתונים שלך"), h("p", { class: "muted" }, "הכול נשמר רק במכשיר הזה. גיבוי כולל משימות, סיכומים, זיכרון, שיאים ופלייליסטים, בלי המפתח."), h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: () => shareFile(new Blob([Store.backup()], { type: "application/json" }), `SHIMI-${iso(new Date())}.json`) }, "שמור גיבוי"), h("label", { class: "btn" }, "טען גיבוי", restore),
      h("button", { class: "btn danger", onclick: async () => { if (await ask("למחוק את כל המשימות, הסיכומים, השיחות, השיאים והמפתח? אי אפשר לשחזר.", "מחק הכול")) { Store.clear(); location.reload(); } } }, "מחק הכול"))));
}

/* -- start -- */
$("open-settings").onclick = () => go(page === "settings" ? "home" : "settings");
$("new-task").onclick = () => editTask({ due: iso(new Date()) });
$("week-prev").onclick = () => { weekStart = addDays(weekStart ?? addDays(new Date(), -new Date().getDay()), -7); drawBoard(); };
$("week-next").onclick = () => { weekStart = addDays(weekStart ?? addDays(new Date(), -new Date().getDay()), 7); drawBoard(); };
for (const b of document.querySelectorAll("nav button")) b.onclick = () => go(b.dataset.page);
/* The keyboard covers part of the page; keep the message box above it. */
function fit() {
  const v = visualViewport;
  const keyboard = innerHeight - v.height > 150;
  document.body.classList.toggle("typing", keyboard);
  document.body.style.height = keyboard ? v.height + "px" : "";
  if (keyboard) scrollTo(0, 0);
}
visualViewport?.addEventListener("resize", fit);
document.addEventListener("visibilitychange", () => { if (!document.hidden && ["home", "board"].includes(page)) redraw(); });

Object.setPrototypeOf(info.settings, null);
look();
welcome();
if (Store.data.chat.length) $("chat").replaceChildren(...Store.data.chat.slice(-40).map((m) => h("div", { class: "bubble " + (m.role === "user" ? "me" : "") }, m.text)));
Games.list();
Timer.tick();
go("home");
/* The browser and the Home Screen app keep separate data, so say it before tasks are added. */
if (!matchMedia("(display-mode: standalone)").matches && !navigator.standalone && !PC && Store.data.hint) {
  $("install").hidden = false;
  $("install").append(h("h3", {}, "הוסף למסך הבית"), h("p", {}, "ב-Chrome או ב-Safari: כפתור השיתוף > הוסף למסך הבית. עשה את זה לפני שמוסיפים משימות, כי האפליקציה במסך הבית שומרת נתונים בנפרד."), h("button", { class: "btn small", onclick: () => { Store.data.hint = false; Store.save(); $("install").hidden = true; } }, "הבנתי"));
}
navigator.storage?.persist?.();
navigator.serviceWorker?.register("sw.js").catch(console.warn);
