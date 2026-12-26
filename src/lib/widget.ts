import { parseCourseTitle } from "./courses";

/* ------------------------------------------------------------------------------------------
 * Widget iPhone (app Scriptable) : forme des données renvoyées par GET /api/widget,
 * et script à coller dans Scriptable. Module neutre : utilisé par la route et par la page Réglages.
 * ---------------------------------------------------------------------------------------- */

export type WidgetPayload = {
  at: string;
  sessions: { course: string; kind: string | null; eval: boolean; room: string; start: string; end: string; cancelled: boolean; roomChanged: boolean }[];
  tasks: { title: string; course: string; due: string }[];
  todo: { title: string; course: string }[];
};

type Raw = {
  at?: unknown;
  sessions?: { title?: unknown; location?: unknown; start?: unknown; end?: unknown; cancelled?: unknown; roomChanged?: unknown }[];
  tasks?: { title?: unknown; course?: unknown; due?: unknown }[];
  todo?: { title?: unknown; course?: unknown }[];
};

const text = (v: unknown) => (typeof v === "string" ? v : "");
const iso = (v: unknown) => new Date(text(v)).toISOString();

/** Résultat de widget_data() → réponse de l'API. Les enseignants ne sortent pas du serveur. */
export function toWidgetPayload(raw: Raw): WidgetPayload {
  return {
    at: iso(raw.at),
    sessions: (raw.sessions ?? []).map((s) => {
      const p = parseCourseTitle(text(s.title));
      return {
        course: p.course,
        kind: p.kind,
        eval: p.isEvaluation,
        room: p.room ?? text(s.location),
        start: iso(s.start),
        end: iso(s.end),
        cancelled: s.cancelled === true,
        roomChanged: s.roomChanged === true,
      };
    }),
    tasks: (raw.tasks ?? []).map((t) => ({ title: text(t.title), course: text(t.course), due: iso(t.due) })),
    todo: (raw.todo ?? []).map((t) => ({ title: text(t.title), course: text(t.course) })),
  };
}

/**
 * Script Scriptable personnel (adresse du site + jeton). Il affiche le cours en cours et le suivant
 * (nom, heure, local), puis les tâches de demain ; sans tâche demain, ce qui reste à faire.
 * Pas de gabarit `${}` dans le script lui-même : seules les 2 constantes du début sont injectées.
 */
export function widgetScript(origin: string, token: string): string {
  return `// Horaire HELMO : widget pour l'app Scriptable.
// Ce script contient ta clé personnelle : ne le partage pas. Tu peux la désactiver dans Réglages.
const SITE = ${JSON.stringify(origin)};
const TOKEN = ${JSON.stringify(token)};
` + SCRIPT_BODY;
}

const SCRIPT_BODY = String.raw`
const TZ = "Europe/Brussels";
const BG = new Color("#0F1B2D"), CARD = new Color("#1C2A40"), INK = new Color("#E6E9EF"), GRAY = new Color("#E6E9EF", 0.7), AMBER = new Color("#F2B84B");
const fm = FileManager.local(), CACHE = fm.joinPath(fm.documentsDirectory(), "horaire-helmo.json");
const fmt = (o) => new Intl.DateTimeFormat("fr-BE", Object.assign({ timeZone: TZ }, o));
const dayOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d); // "AAAA-MM-JJ"
const hm = (d) => fmt({ hour: "2-digit", minute: "2-digit" }).format(d);
const wd = (d) => fmt({ weekday: "short" }).format(d);
const shortRoom = (r) => (r || "").replace(/\s*\(CO\)/g, "").trim() || "Local ?";

async function load() {
  const req = new Request(SITE + "/api/widget");
  req.headers = { Authorization: "Bearer " + TOKEN };
  req.timeoutInterval = 15;
  try {
    const data = await req.loadJSON();
    const status = req.response.statusCode;
    if (status === 401) return { error: "Clé désactivée : recrée le widget dans Réglages." };
    if (status !== 200) throw new Error("HTTP " + status);
    fm.writeString(CACHE, JSON.stringify(data));
    return { data };
  } catch (e) {
    // Hors ligne : on garde les dernières données reçues.
    if (fm.fileExists(CACHE)) return { data: JSON.parse(fm.readString(CACHE)), old: true };
    return { error: "Pas de connexion." };
  }
}

function view(data, now) {
  const today = dayOf(now), tomorrow = dayOf(new Date(Date.parse(today + "T12:00:00Z") + 864e5));
  const live = data.sessions.map((s) => Object.assign({}, s, { a: new Date(s.start), b: new Date(s.end) }))
    .filter((s) => !s.cancelled && s.b > now);
  const cur = live.find((s) => s.a <= now) || null, ahead = live.filter((s) => s.a > now);
  const tag = (s) => (s === cur ? "Fin " + hm(s.b) : dayOf(s.a) === today ? "À " + hm(s.a)
    : dayOf(s.a) === tomorrow ? "Demain " + hm(s.a) : wd(s.a) + " " + hm(s.a));
  const dated = data.tasks.filter((t) => dayOf(new Date(t.due)) >= today);
  const tom = dated.filter((t) => dayOf(new Date(t.due)) === tomorrow);
  const upcoming = dated.concat(data.todo);
  return { cur, first: cur || ahead[0] || null, then: cur ? ahead[0] : ahead[1], tag, tom, upcoming,
    list: tom.length ? tom : upcoming, label: tom.length ? "Demain · " + tom.length : "À faire",
    nextChange: live.map((s) => (s.a > now ? s.a : s.b)).sort((x, y) => x - y)[0] };
}

function line(stack, str, size, color, weight, lines) {
  const t = stack.addText(str);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "semibold" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines || 1;
  t.minimumScaleFactor = 0.8;
  return t;
}

function course(stack, s, v, big) {
  const c = stack.addStack();
  c.layoutVertically();
  line(c, v.tag(s) + (s.roomChanged ? "  ⚠ local changé" : ""), 12, GRAY);
  line(c, s.course, big ? 15 : 14, INK, "semibold", 2);
  line(c, shortRoom(s.room), big ? 17 : 15, AMBER, "bold");
}

function tasks(stack, v, max) {
  const c = stack.addStack();
  c.layoutVertically();
  line(c, v.label, 13, GRAY, "semibold");
  c.addSpacer(4);
  if (!v.list.length) line(c, "Rien à faire", 14, INK, "semibold");
  v.list.slice(0, max).forEach((t) => { line(c, "○ " + t.title, 13, INK, "", 2); c.addSpacer(3); });
}

// Une séance de la vue semaine : heure, cours, local. Évaluation = fond ambre.
function block(col, s) {
  const ev = s.eval && !s.cancelled, ink = ev ? BG : INK, dim = ev ? BG : GRAY;
  const b = col.addStack();
  b.setPadding(3, 4, 3, 2);
  b.cornerRadius = 5;
  b.backgroundColor = ev ? AMBER : CARD;
  const t = b.addStack();
  t.layoutVertically();
  b.addSpacer();
  line(t, s.cancelled ? "Annulé" : hm(s.a), 9, dim, "semibold");
  line(t, s.course, 9, ink, ev ? "semibold" : "", 2).minimumScaleFactor = 0.7;
  line(t, shortRoom(s.room), 9, dim);
}

// Paramètre « 3 » (grand widget) : la semaine en colonnes. Le week-end : la semaine suivante.
function week(w, data, now) {
  const today = dayOf(now), noon = (k, n) => new Date(Date.parse(k + "T12:00:00Z") + n * 864e5);
  const dow = noon(today, 0).getUTCDay();
  const monday = dayOf(noon(today, dow === 0 ? 1 : dow === 6 ? 2 : 1 - dow));
  const all = data.sessions.map((s) => Object.assign({}, s, { a: new Date(s.start), b: new Date(s.end) }));
  const n = all.some((s) => dayOf(s.a) === dayOf(noon(monday, 5))) ? 6 : 5;
  w.setPadding(10, 10, 10, 10);
  // Pas de largeur calculée : elle dépend de l'appareil (iPhone, iPad). Chaque ligne finit par un
  // Spacer, donc toutes les colonnes sont aussi flexibles et iOS leur donne la même largeur.
  const head = w.addStack();
  line(head, "Semaine du " + fmt({ day: "numeric", month: "long" }).format(noon(monday, 0)), 13, INK, "bold");
  head.addSpacer();
  w.addSpacer(6);
  const row = w.addStack();
  row.spacing = 4;
  row.topAlignContent();
  for (let i = 0; i < n; i++) {
    const d = noon(monday, i), key = dayOf(d), day = all.filter((s) => dayOf(s.a) === key);
    const col = row.addStack();
    col.layoutVertically();
    col.spacing = 4;
    const label = col.addStack();
    line(label, fmt({ weekday: "short", day: "numeric" }).format(d), 10, key === today ? AMBER : GRAY, "semibold");
    label.addSpacer();
    day.slice(0, 5).forEach((s) => block(col, s));
    if (day.length > 5) line(col, "+" + (day.length - 5), 10, GRAY);
    if (!day.length) line(col, "—", 10, GRAY);
  }
}

function build(res, family) {
  const w = new ListWidget();
  w.backgroundColor = BG;
  w.url = SITE;
  const now = new Date();
  if (res.error) { line(w, "Horaire HELMO", 15, INK, "bold"); w.addSpacer(6); line(w, res.error, 13, GRAY, "", 3); return w; }
  const v = view(res.data, now);
  // Prochaine mise à jour : au prochain début ou fin de cours, au plus tard dans 30 min.
  w.refreshAfterDate = new Date(Math.min(v.nextChange ? v.nextChange.getTime() + 60000 : Infinity, now.getTime() + 30 * 60000));

  // Paramètre du widget : « 2 » = le cours d'après (écran verrouillé), « 3 » = la semaine (grand format).
  const param = String(args.widgetParameter || "").trim();
  if (param === "3" && (family === "large" || family === "extraLarge")) { week(w, res.data, now); w.addSpacer(); return w; }
  const one = param === "2" ? v.then : v.first;
  if (family === "accessoryInline") { line(w, one ? hm(one.a) + " · " + shortRoom(one.room) : "Pas de cours prévu", 12, INK); return w; }
  if (family === "accessoryCircular") { line(w, one ? shortRoom(one.room) : "—", 14, INK, "bold"); return w; }
  if (family === "accessoryRectangular") {
    if (!one) { line(w, "Pas de cours prévu", 13, INK, "semibold"); return w; }
    line(w, v.tag(one), 13, INK, "semibold"); line(w, one.course, 13, INK); line(w, shortRoom(one.room), 13, INK);
    return w;
  }

  const rows = [v.first, v.then].filter(Boolean);
  if (family === "small") {
    if (v.first) course(w, v.first, v, false); else line(w, "Pas de cours prévu", 15, INK, "semibold", 2);
    w.addSpacer();
    line(w, v.tom.length ? "Demain : " + v.tom.length + (v.tom.length > 1 ? " tâches" : " tâche") : v.upcoming.length ? "À faire : " + v.upcoming[0].title : "Rien à faire", 12, GRAY, "", 2);
  } else if (family === "medium") {
    const h = w.addStack();
    const left = h.addStack();
    left.layoutVertically();
    if (!rows.length) line(left, "Pas de cours prévu", 15, INK, "semibold", 2);
    rows.forEach((s, i) => { if (i) left.addSpacer(8); course(left, s, v, false); });
    h.addSpacer(12);
    tasks(h, v, 3);
  } else {
    if (!rows.length) line(w, "Pas de cours prévu", 17, INK, "semibold");
    rows.forEach((s) => { course(w, s, v, true); w.addSpacer(10); });
    if (v.tom.length && v.upcoming[0]) { line(w, "Prochaine tâche", 12, GRAY); line(w, v.upcoming[0].title, 14, INK, "semibold", 2); w.addSpacer(10); }
    tasks(w, v, family === "extraLarge" ? 10 : 5);
  }
  w.addSpacer();
  if (res.old) line(w, "Hors ligne · données du " + fmt({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(res.data.at)), 10, GRAY);
  return w;
}

const result = await load();
const widget = build(result, config.widgetFamily || "medium");
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
`;
