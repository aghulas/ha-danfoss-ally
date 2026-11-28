import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { customElement, defineOnce } from "../src/define";

// The tests run in Node (no DOM): a minimal registry that throws on a second definition, as the
// browser's does.
class FakeRegistry {
  private readonly defined = new Map<string, unknown>();

  get(name: string): unknown {
    return this.defined.get(name);
  }

  define(name: string, cls: unknown): void {
    if (this.defined.has(name)) {
      throw new Error(`the name "${name}" has already been used with this registry`);
    }
    this.defined.set(name, cls);
  }
}

const First = class {} as unknown as CustomElementConstructor;
const Second = class {} as unknown as CustomElementConstructor;

const g = globalThis as unknown as { customElements?: unknown };
let saved: unknown;

beforeEach(() => {
  saved = g.customElements;
  g.customElements = new FakeRegistry();
});

afterEach(() => {
  g.customElements = saved;
});

describe("defineOnce", () => {
  it("defines a new name, then leaves it as is on a second load", () => {
    expect(defineOnce("danfoss-test", First)).toBe(true);
    expect(() => defineOnce("danfoss-test", Second)).not.toThrow();
    expect(defineOnce("danfoss-test", Second)).toBe(false);
    expect(customElements.get("danfoss-test")).toBe(First);
  });

  it("the decorator does not throw when the bundle is loaded twice", () => {
    expect(() => customElement("danfoss-test")(First)).not.toThrow();
    expect(() => customElement("danfoss-test")(Second)).not.toThrow();
    expect(customElements.get("danfoss-test")).toBe(First);
  });
});
