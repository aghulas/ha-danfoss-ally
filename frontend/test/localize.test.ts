import { describe, expect, it } from "vitest";

import { numberText, t } from "../src/localize";

const fr = { language: "fr" } as never;
const en = { language: "en" } as never;

describe("nombres", () => {
  it("le séparateur décimal suit la langue, dans les textes aussi", () => {
    expect(numberText(fr, 13.1)).toBe("13,1");
    expect(numberText(en, 13.1)).toBe("13.1");
    expect(t(fr, "degree", { value: 13.1 })).toBe("13,1 °C");
    expect(t(en, "degree", { value: 13.1 })).toBe("13.1 °C");
  });

  it("arrondit, sans zéro inutile ni « -0 »", () => {
    expect(numberText(fr, 16.65)).toBe("16,7");
    expect(numberText(fr, 20)).toBe("20");
    expect(numberText(fr, -0.04)).toBe("0");
    expect(numberText(fr, null)).toBe("–");
    expect(t(fr, "head_valve", { value: 1500 })).toContain("1500");
  });
});

describe("pluriels", () => {
  it("accorde avec le nombre, zéro au singulier en français", () => {
    expect([0, 1, 2].map((n) => t(fr, "room_faults_n", { n }))).toEqual(["0 défaut", "1 défaut", "2 défauts"]);
    expect([0, 1, 2].map((n) => t(en, "room_faults_n", { n }))).toEqual(["0 faults", "1 fault", "2 faults"]);
    expect([1, 4].map((n) => t(fr, "nav_heads_n", { n }))).toEqual(["1 tête", "4 têtes"]);
    expect([1, 2].map((n) => t(fr, "room_low_battery_n", { n }))).toEqual([
      "1 batterie faible",
      "2 batteries faibles",
    ]);
    expect(t(fr, "rooms_linked", { n: 1 })).toBe("1 pièce liée");
  });

  it("un compte écrit en texte (« 1/3 ») garde sa forme", () => {
    expect(t(fr, "gateway_online", { n: "1/3" })).toBe("1/3 en ligne");
  });
});
