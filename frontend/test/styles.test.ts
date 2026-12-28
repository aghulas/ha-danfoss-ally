/** Lisibilité : contrastes et tailles calculés sur les styles, avec les thèmes par défaut de HA. */
import { describe, expect, it } from "vitest";

import { cardSharedStyles } from "../src/card-shared";
import { heatingStyles } from "../src/heating-styles";
import { DanfossAllyVolumes } from "../src/heating-volumes";
import { DanfossAllyJournal } from "../src/heating-journal";
import { panelStyles } from "../src/panel-styles";
import { roomHistoryStyles } from "../src/room-history-styles";

type Theme = Record<string, string>;
const status: Theme = {
  "--warning-color": "#ffa600",
  "--error-color": "#db4437",
  "--success-color": "#43a047",
  "--info-color": "#039be5",
  "--primary-color": "#009ac7",
  "--text-primary-color": "#ffffff",
};
const THEMES: Record<string, Theme> = {
  clair: {
    ...status,
    "--primary-text-color": "#141414",
    "--secondary-text-color": "#5e5e5e",
    "--disabled-text-color": "#bdbdbd",
    "--card-background-color": "#ffffff",
    "--secondary-background-color": "#e5e5e5",
  },
  sombre: {
    ...status,
    "--primary-text-color": "#e1e1e1",
    "--secondary-text-color": "#9b9b9b",
    "--disabled-text-color": "#6f6f6f",
    "--card-background-color": "#1c1c1c",
    "--secondary-background-color": "#282828",
  },
};

/** Dernière valeur d'une propriété pour un sélecteur exact, hors `@media`. */
function declared(css: string, selector: string, property: string): string | undefined {
  let found: string | undefined;
  for (const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (selectors!.split(",").some((s) => s.trim() === selector)) {
      const value = body!.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${property}:`));
      found = value?.slice(property.length + 1).trim() ?? found;
    }
  }
  return found;
}

function rgb(value: string, theme: Theme): number[] {
  const mix = /^color-mix\(in srgb, (.+) (\d+)%, (.+)\)$/.exec(value);
  if (mix) {
    const [a, b] = [rgb(mix[1]!, theme), rgb(mix[3]!, theme)];
    const part = Number(mix[2]) / 100;
    return a.map((x, i) => x * part + b[i]! * (1 - part));
  }
  const variable = /^var\((--[\w-]+)(?:, (.+))?\)$/.exec(value);
  if (variable) {
    return rgb(theme[variable[1]!] ?? variable[2]!, theme);
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
  if (!hex) {
    throw new Error(`couleur non lue : ${value}`);
  }
  const full = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join("") : hex[1]!;
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
}

function luminance(color: number[]): number {
  const [r, g, b] = color.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const panel = panelStyles.cssText;
const card = cardSharedStyles.cssText;
const CARD = "var(--card-background-color)";
// [styles, sélecteur, sélecteur dont il hérite]
const LABELS: [string, string, string][] = [
  [panel, ".flag", ".flag"],
  ...["ok", "warn", "bad", "hot"].map((k): [string, string, string] => [panel, `.flag.${k}`, ".flag"]),
  ...["holiday", "warn"].map((k): [string, string, string] => [panel, `.tag.${k}`, ".tag"]),
  [panel, ".toggle.on", ".refresh"],
  [panel, ".relay-offline .relay-state", ".relay"],
  [panel, ".relay-rooms", ".relay"],
  [panel, ".stat-value", ".stat"],
  [panel, ".stat-label", ".stat"],
  [panel, ".ent-off .ent-state", ".ent-row"],
  [panel, ".crumb-link", ".crumbs"],
  ...["ok", "warn", "off"].map((k): [string, string, string] => [card, `.pill.${k}`, ".pill"]),
  [card, ".btn.primary", ".btn"],
  [card, ".banner.error", ".banner"],
  [card, ".reload", ".reload"],
];

describe.each(Object.entries(THEMES))("contraste des textes, thème %s", (_name, theme) => {
  it.each(LABELS)("%#. %s%s : au moins 4,5", (css, selector, parent) => {
    const color = declared(css, selector, "color") ?? declared(css, parent, "color")!;
    const back = declared(css, selector, "background") ?? declared(css, parent, "background") ?? CARD;
    const seen = back === "none" ? CARD : back;
    expect(contrast(rgb(color, theme), rgb(seen, theme))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("tailles", () => {
  it("aucun texte sous 12 px, avec la base de 14 px de Home Assistant", () => {
    for (const css of [panel, card]) {
      for (const [, size] of css.matchAll(/font-size: ([^;]+);/g)) {
        const floor = /^max\((\d+)px/.exec(size!);
        const px = floor ? Number(floor[1]) : Number(/^([\d.]+)rem$/.exec(size!)![1]) * 14;
        expect(px, size).toBeGreaterThanOrEqual(12);
      }
    }
  });
});

describe("styles partagés de l'historique", () => {
  it("rien n'y change les lignes du tableau d'Équilibrage (`tr.head`)", () => {
    expect(roomHistoryStyles.cssText).not.toMatch(/(^|[\s,])(\.head|\.heads|tr)[\s,{]/);
  });
});

describe("choix de la pièce", () => {
  it("44 px au moins au doigt, après la règle de base", () => {
    const at = panel.lastIndexOf("(pointer: coarse)");
    const touch = panel.slice(at);
    expect(panel.lastIndexOf("min-height: 36px")).toBeLessThan(at);
    expect(touch).toMatch(/\.room-picker select,\s+\.room-step,[^{}]*\{[^}]*min-height: 44px/);
    expect(touch).toMatch(/\.room-step \{\s+min-width: 44px/);
  });
});

describe("cibles tactiles de l'historique et des onglets Équilibrage, Loi d'eau et Journal", () => {
  const journal = DanfossAllyJournal.styles[2]!.cssText;
  /** Règles du bloc tactile, et ce qui le précède : à égalité, la dernière règle gagne. */
  function touch(css: string): { before: string; block: string } {
    const at = css.indexOf("@media (max-width: 600px), (pointer: coarse) {");
    expect(at).toBeGreaterThan(0);
    const block = /\{((?:[^{}]*\{[^{}]*\})*)/.exec(css.slice(at))![1]!;
    return { before: css.slice(0, at), block };
  }
  it.each([
    [roomHistoryStyles.cssText, ["select", "button", "summary"]],
    [heatingStyles.cssText, [".choices label", ".reading a", ".heads a"]],
    [journal, [".kinds label", ".fields input", ".fields select", "textarea"]],
    [DanfossAllyVolumes.styles[2]!.cssText, [".name input"]],
  ])("%#. 44 px au moins, après les règles de base", (css, selectors) => {
    const { before, block } = touch(css);
    for (const selector of selectors) {
      expect(declared(block, selector, "min-height"), selector).toBe("44px");
      expect(css.slice(before.length + block.length)).not.toMatch(/min-height: (?!44px)/);
    }
  });
});

describe("repères du programme", () => {
  it("un trait de 1 px toutes les 6 heures, pas une bande", () => {
    const track = /\.track \{[^}]*\}/.exec(card)![0];
    expect(track).toContain("background-size: 25% 100%");
    // Les pourcentages du dégradé se comptent sur un motif de 6 h, pas sur la journée.
    const stops = [...track.matchAll(/(transparent|rgba\([^)]*\)) (calc\([^)]*\)|[\d.]+%?)/g)].map((m) => m[2]);
    expect(stops).toEqual(["0", "calc(100% - 1px)", "calc(100% - 1px)", "100%"]);
  });
});
