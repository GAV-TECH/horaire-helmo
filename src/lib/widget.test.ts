import { describe, expect, it } from "vitest";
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
      course: "Thermodynamique", kind: "évaluation", room: "401 (CO)-413 (CO)",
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
});
