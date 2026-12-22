import { describe, expect, it, vi } from "vitest";
import { toWidgetPayload, widgetScript } from "./widget";

// Données fictives (enseignants et locaux inventés).
describe("toWidgetPayload", () => {
  it("sépare cours, type et local, sans les enseignants", () => {
    const p = toWidgetPayload({
      at: "2027-01-04T05:00:00+00:00",
      sessions: [
        { title: "Thermodynamique - évaluation / DUPONT - MARTIN / 401 (CO)-413 (CO)", location: null, start: "2027-01-04T07:15:00+00:00", end: "2027-01-04T09:15:00+00:00", cancelled: false, roomChanged: true },
        { title: "Réunion perso", location: "Bibliothèque", start: "2027-01-04T12:00:00+00:00", end: "2027-01-04T13:00:00+00:00", cancelled: true, roomChanged: false },
      ],
      tasks: [{ title: "Rapport", course: "Physique", due: "2027-01-05T10:00:00+00:00" }],
      todo: [{ title: "Lire le chapitre 3", course: "" }],
    });
    expect(p.at).toBe("2027-01-04T05:00:00.000Z");
    expect(p.sessions[0]).toEqual({
      course: "Thermodynamique", kind: "évaluation", eval: true, room: "401 (CO)-413 (CO)",
      start: "2027-01-04T07:15:00.000Z", end: "2027-01-04T09:15:00.000Z", cancelled: false, roomChanged: true,
    });
    expect(JSON.stringify(p)).not.toContain("DUPONT");
    // Pas de local dans le titre : celui du champ LOCATION.
    expect(p.sessions[1]).toMatchObject({ course: "Réunion perso", room: "Bibliothèque", cancelled: true });
    expect(p.tasks).toEqual([{ title: "Rapport", course: "Physique", due: "2027-01-05T10:00:00.000Z" }]);
    expect(p.todo).toEqual([{ title: "Lire le chapitre 3", course: "" }]);
  });

  it("accepte des listes absentes", () => {
    expect(toWidgetPayload({ at: "2027-01-04T05:00:00Z" })).toMatchObject({ sessions: [], tasks: [], todo: [] });
  });
});

describe("widgetScript", () => {
  it("injecte l'adresse et le jeton, et reste du JavaScript valide", () => {
    const s = widgetScript("https://exemple.test", "abc\"def");
    expect(s).toContain('const SITE = "https://exemple.test";');
    expect(s).toContain('const TOKEN = "abc\\"def";');
    // Scriptable autorise await au niveau du script : on le compile dans une fonction async.
    expect(() => new Function(`return (async () => {\n${s}\n})`)).not.toThrow();
  });

  it("paramètre 3 en grand format : la semaine en colonnes, évaluation en couleur", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-06T10:00:00Z")); // un mercredi
    try {
      const data = toWidgetPayload({
        at: "2027-01-06T09:00:00Z",
        sessions: [
          { title: "Construction en béton : théorie / X / 401 (CO)", start: "2027-01-04T07:15:00Z", end: "2027-01-04T09:15:00Z" },
          { title: "Physique - évaluation / X / 202 (CO)", start: "2027-01-06T12:00:00Z", end: "2027-01-06T14:00:00Z" },
        ],
      });
      const widget = await runScript(data, "large", "3");
      const texts = allTexts(widget);
      expect(texts).toContain("Semaine du 4 janvier");
      expect(texts).toContain("Construction en béton");
      const evalBlock = findStack(widget, (st) => allTexts(st).includes("Physique") && st.backgroundColor);
      expect(evalBlock?.backgroundColor?.hex).toBe("#F2B84B");
      // Sans paramètre : le cours en cours / suivant, pas la semaine.
      expect(allTexts(await runScript(data, "large", ""))).not.toContain("Semaine du 4 janvier");
    } finally {
      vi.useRealTimers();
    }
  });
});

// --- Faux Scriptable : assez pour exécuter le script et lire l'arbre du widget. ---
type Node = { texts: string[]; children: Node[]; backgroundColor?: { hex: string } };

function stack(): Node & Record<string, unknown> {
  const n: Node & Record<string, unknown> = {
    texts: [], children: [],
    addText(str: string) { n.texts.push(str); return {}; },
    addStack() { const c = stack(); n.children.push(c); return c; },
    addSpacer() {}, layoutVertically() {}, topAlignContent() {}, setPadding() {},
  };
  return n;
}

const allTexts = (n: Node): string[] => [...n.texts, ...n.children.flatMap(allTexts)];
const findStack = (n: Node, ok: (n: Node) => unknown): Node | undefined =>
  n.children.map((c) => findStack(c, ok)).find(Boolean) ?? (ok(n) ? n : undefined);

async function runScript(data: unknown, family: string, param: string): Promise<Node> {
  let out: Node | undefined;
  const globals = {
    ListWidget: function () { return stack(); },
    Color: function (hex: string) { return { hex }; },
    Font: { systemFont: () => ({}), boldSystemFont: () => ({}), semiboldSystemFont: () => ({}) },
    Size: function (w: number, h: number) { return { w, h }; },
    Device: { screenSize: () => ({ width: 390 }) },
    FileManager: { local: () => ({ joinPath: () => "", documentsDirectory: () => "", writeString() {}, fileExists: () => false }) },
    Request: function () { return { response: { statusCode: 200 }, loadJSON: async () => data }; },
    args: { widgetParameter: param },
    config: { widgetFamily: family, runsInWidget: true },
    Script: { setWidget: (w: Node) => { out = w; }, complete() {} },
  };
  const run = new Function(...Object.keys(globals), `return (async () => {\n${widgetScript("https://exemple.test", "t")}\n})()`);
  await run(...Object.values(globals));
  return out!;
}
