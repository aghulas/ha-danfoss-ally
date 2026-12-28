/** Programme modifié et pas enregistré : demander avant chaque sortie. Données synthétiques. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DanfossAllyPanel } from "../src/panel";
import { DanfossAllyRoomCard } from "../src/room-card";
import { DanfossAllyScheduleCard } from "../src/schedule-card";
import type { HassLike } from "../src/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Internals = any;

const PATH = "/danfoss-ally-cloud/room/1";
const empty = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
const hass = {
  language: "en",
  callWS: async () => {
    throw new Error("rien à lire");
  },
} as unknown as HassLike;

let listeners: Record<string, Set<(ev: Internals) => void>>;
let ask: ReturnType<typeof vi.fn>;
let pushState: ReturnType<typeof vi.fn>;
let opened: Internals[];

beforeEach(() => {
  listeners = {};
  opened = [];
  ask = vi.fn(() => false);
  pushState = vi.fn((_s: unknown, _t: string, url: string) => {
    (globalThis as Internals).location.pathname = new URL(url, "http://ha.test").pathname;
  });
  const add = (type: string, cb: (ev: Internals) => void) => (listeners[type] ??= new Set()).add(cb);
  const remove = (type: string, cb: (ev: Internals) => void) => listeners[type]?.delete(cb);
  vi.stubGlobal("addEventListener", add);
  vi.stubGlobal("removeEventListener", remove);
  vi.stubGlobal("window", {
    addEventListener: add,
    removeEventListener: remove,
    dispatchEvent: vi.fn(),
    scrollTo: vi.fn(),
  });
  vi.stubGlobal("location", { pathname: PATH, href: `http://ha.test${PATH}`, origin: "http://ha.test" });
  vi.stubGlobal("history", { state: { root: true }, pushState });
  vi.stubGlobal("navigation", { addEventListener: add, removeEventListener: remove });
  vi.stubGlobal("confirm", ask);
});

afterEach(() => {
  opened.forEach((card) => card._editing && card._leaveEdit(false)); // la garde est commune au module
  vi.unstubAllGlobals();
});

function editor(embedded = false): Internals {
  const el: Internals = new DanfossAllyScheduleCard();
  el.embedded = embedded;
  el.setConfig({ room_id: "1" });
  el.hass = hass;
  el._info = { version: "0", local_enabled: false, is_admin: true };
  el._schedule = { target: { type: "room", id: "1" }, name: "Salle 1", comfort: 21, setback: 16, days: empty };
  el.beginEdit();
  opened.push(el);
  return el;
}

const modify = (el: Internals): void => {
  el._draft = { ...el._draft, mon: [{ start: "08:00", end: "12:00" }] };
};

const fire = (type: string, ev: Internals): void => listeners[type]?.forEach((cb) => cb(ev));

function click(href: string, more: object = {}): Internals {
  const url = new URL(href, "http://ha.test");
  const link = {
    tagName: "A",
    target: "",
    origin: url.origin,
    pathname: url.pathname,
    hasAttribute: (name: string) => name === "href",
  };
  const ev = {
    button: 0,
    composedPath: () => [{ tagName: "SPAN" }, link],
    preventDefault: vi.fn(),
    stopImmediatePropagation: vi.fn(),
    ...more,
  };
  fire("click", ev);
  return ev;
}

/** Le navigateur prévient avant de changer d'adresse (bouton retour, `pushState` de HA). */
function leaveTo(pathname: string, more: object = {}): Internals {
  const ev = {
    cancelable: true,
    destination: { url: `http://ha.test${pathname}`, sameDocument: true },
    preventDefault: vi.fn(),
    ...more,
  };
  fire("navigate", ev);
  return ev;
}

describe("garde de sortie", () => {
  it("rien de modifié : aucune question, sur aucune sortie", () => {
    const el = editor();
    click("/lovelace/0");
    leaveTo("/lovelace/0");
    fire("beforeunload", { preventDefault: () => expect.unreachable() });
    el.setConfig({ room_id: "2" });
    expect(ask).not.toHaveBeenCalled();
    expect(el._config.room_id).toBe("2");
  });

  it("un lien, même hors du panneau : un refus l'arrête, un accord ne redemande pas", () => {
    const el = editor();
    modify(el);
    const refused = click("/config/dashboard");
    expect(refused.preventDefault).toHaveBeenCalled();
    expect(refused.stopImmediatePropagation).toHaveBeenCalled();
    expect(el.unsaved).toBe(true);
    ask.mockReturnValue(true);
    expect(click("/config/dashboard").preventDefault).not.toHaveBeenCalled();
    expect(el._editing).toBe(false);
    leaveTo("/config/dashboard");
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("un lien qui ne quitte pas la page ne demande rien", () => {
    modify(editor());
    click(PATH);
    click("https://example.org/");
    click("/lovelace/0", { metaKey: true });
    expect(ask).not.toHaveBeenCalled();
  });

  it("bouton retour ou navigation par du code : un refus l'annule", () => {
    const el = editor();
    modify(el);
    expect(leaveTo("/lovelace/0").preventDefault).toHaveBeenCalled();
    expect(el.unsaved).toBe(true);
    ask.mockClear();
    leaveTo(PATH); // une fenêtre de Home Assistant que le retour referme : même chemin
    leaveTo("/autre", { destination: { url: "http://ha.test/autre", sameDocument: false } }); // `beforeunload`
    leaveTo("/lovelace/0", { cancelable: false }); // demander sans pouvoir retenir n'a pas de sens
    expect(ask).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    expect(leaveTo("/lovelace/0").preventDefault).not.toHaveBeenCalled();
    expect(el._editing).toBe(false);
  });

  it("fermeture ou rechargement : le navigateur demande", () => {
    modify(editor(true));
    const ev = { preventDefault: vi.fn(), returnValue: "" };
    fire("beforeunload", ev);
    expect(ev.preventDefault).toHaveBeenCalled();
  });

  it("l'édition finie, plus aucun écouteur ; détachée puis rattachée, la garde revient", () => {
    const el = editor();
    el.disconnectedCallback();
    expect(["click", "navigate", "beforeunload"].map((k) => listeners[k]!.size)).toEqual([0, 0, 0]);
    el._holdPage(); // ce que fait `connectedCallback`
    expect(listeners.navigate!.size).toBe(1);
    el.cancelEdit();
    expect(["click", "navigate", "beforeunload"].map((k) => listeners[k]!.size)).toEqual([0, 0, 0]);
  });

  it("annuler demande une fois, et un refus garde la saisie", () => {
    const el = editor();
    modify(el);
    el.cancelEdit();
    expect(el.unsaved).toBe(true);
    ask.mockReturnValue(true);
    el.cancelEdit();
    expect(el._editing).toBe(false);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("carte programme : changer de pièce refusé attend la fin de l'édition", () => {
    const el = editor();
    modify(el);
    el.setConfig({ room_id: "2" });
    el.setConfig({ room_id: "2" });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(el._config.room_id).toBe("1");
    expect(el.unsaved).toBe(true);
    ask.mockReturnValue(true);
    el.cancelEdit();
    expect(el._config.room_id).toBe("2");
  });

  it("carte pièce : changer de pièce demande pour l'éditeur imbriqué", () => {
    const card: Internals = new DanfossAllyRoomCard();
    card.setConfig({ room_id: "1" });
    const nested = editor(true);
    modify(nested);
    card._schedCard = nested;
    card._editing = true;
    card.setConfig({ room_id: "2" });
    expect(card._config.room_id).toBe("1");
    expect(nested.unsaved).toBe(true);
    ask.mockReturnValue(true);
    card.setConfig({ room_id: "3" });
    expect(card._config.room_id).toBe("3");
    expect(card._editing).toBe(false);
  });
});

describe("sortie pendant l'envoi", () => {
  /** Éditeur dont l'envoi attend `answer` ou `fail`. */
  function sending(embedded = false) {
    const el = editor(embedded);
    let answer: (job: unknown) => void = () => undefined;
    let fail: (err: unknown) => void = () => undefined;
    const answered = new Promise((resolve, reject) => {
      answer = resolve;
      fail = reject;
    });
    el.hass = { ...hass, callWS: () => answered };
    modify(el);
    const done = el._save();
    return { el, answer, fail, done };
  }
  const job = { job_id: "j", state: "sent" };

  it("la question dit que l'envoi continue, et l'édition ne se rouvre qu'après", async () => {
    const { el, answer, done } = sending();
    ask.mockReturnValue(true);
    click("/lovelace/0");
    expect(ask.mock.calls[0]![0]).toContain("is being sent");
    el.beginEdit();
    expect(el._editing).toBe(false);
    answer(job);
    await done;
    expect(el._schedule.days.mon).toEqual([{ start: "08:00", end: "12:00" }]);
    el.beginEdit();
    expect(el._editing).toBe(true);
    expect(el.unsaved).toBe(false);
  });

  it("un échec après la sortie se voit encore sur la carte", async () => {
    const { el, fail, done } = sending();
    ask.mockReturnValue(true);
    click("/lovelace/0");
    fail(new Error("perdu"));
    await done;
    expect(el._error).toBeTruthy();
    expect(el._editing).toBe(false);
  });

  it("carte pièce : le résultat tardif ne ferme pas l'éditeur suivant", () => {
    const made: Internals[] = [];
    vi.stubGlobal("document", {
      createElement: () => {
        const el: Internals = new EventTarget();
        el.setConfig = () => undefined;
        made.push(el);
        return el;
      },
    });
    const card: Internals = new DanfossAllyRoomCard();
    card.setConfig({ room_id: "1" });
    const close = (el: Internals, detail: object): void => {
      const ev: Internals = new Event("schedule-edit-close");
      ev.detail = detail;
      el.dispatchEvent(ev);
    };
    card._toggleEdit();
    close(made[0], { schedule: null, job: null });
    expect(card._editing).toBe(false);
    card._toggleEdit();
    close(made[0], { schedule: null, job, error: "échec" });
    expect(card._schedCard).toBe(made[1]);
    expect(card._editing).toBe(true);
    expect(card._job).toBe(job);
    expect(card._error).toBe("échec");
    close(made[1], { schedule: null, job: null });
    card.setConfig({ room_id: "2" });
    close(made[0], { error: "autre pièce" });
    expect(card._error).toBe("échec");
  });

  it("carte pièce : pas de nouvelle édition avant la réponse, puis l'ancienne erreur s'efface", () => {
    const made: Internals[] = [];
    vi.stubGlobal("document", {
      createElement: () => {
        const el: Internals = new EventTarget();
        el.setConfig = () => undefined;
        made.push(el);
        return el;
      },
    });
    const card: Internals = new DanfossAllyRoomCard();
    card.setConfig({ room_id: "1" });
    const close = (el: Internals, detail: object): void => {
      const ev: Internals = new Event("schedule-edit-close");
      ev.detail = detail;
      el.dispatchEvent(ev);
    };
    card._toggleEdit();
    made[0].saving = true;
    close(made[0], { schedule: null, job: null, saved: false });
    card._toggleEdit();
    expect(made).toHaveLength(1);
    close(made[0], { schedule: null, job: null, saved: false, error: "échec" });
    expect(card._error).toBe("échec");
    card._toggleEdit();
    expect(made).toHaveLength(2);
    expect(card._error).toBeNull();
    // Enregistré normalement : `saving` est encore vrai à l'événement, mais rien n'attend plus.
    made[1].saving = true;
    close(made[1], { schedule: null, job: null, saved: true });
    expect(card._sendingRoom).toBeNull();
    // Mode zone : la pièce de la carte a changé, l'éditeur se ferme sans laisser son programme.
    card._toggleEdit();
    card._config = { room_id: "2" };
    close(made[2], { schedule: { name: "Salle 1" }, job, saved: true });
    expect(card._editing).toBe(false);
    expect(card._schedule?.name).not.toBe("Salle 1");
    expect(card._job).not.toBe(job);
  });

  it("édition ouverte sur une carte déjà retirée : aucun écouteur ne reste", () => {
    const el: Internals = new DanfossAllyScheduleCard();
    Object.defineProperty(el, "isConnected", { value: false });
    el.setConfig({ room_id: "1" });
    el._info = { version: "0", local_enabled: false, is_admin: true };
    el._schedule = { days: empty };
    el.beginEdit();
    opened.push(el);
    expect(["click", "navigate", "beforeunload"].map((k) => listeners[k]?.size ?? 0)).toEqual([0, 0, 0]);
  });
});

describe("panneau — programme modifié", () => {
  function panel(): Internals {
    const el: Internals = new DanfossAllyPanel();
    el.hass = hass;
    el.route = { prefix: "/danfoss-ally-cloud", path: "/room/1" };
    el.willUpdate(new Map([["route", undefined]]));
    return el;
  }

  it("onglets et fil d'Ariane : un refus reste sur la page sans suivre le lien", () => {
    const el = panel();
    modify(editor(true));
    const ev = { preventDefault: vi.fn(), button: 0 };
    el._navigate("/balancing", ev);
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(el._path).toBe("/room/1");
    expect(pushState).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    el._navigate("/balancing", ev);
    expect(el._path).toBe("/balancing");
  });

  it("retour vu après coup (sans API Navigation) : un refus remet l'adresse", () => {
    const el = panel();
    const edited = editor(true);
    modify(edited);
    el.route = { prefix: "/danfoss-ally-cloud", path: "" };
    el.willUpdate(new Map([["route", undefined]]));
    expect(el._path).toBe("/room/1");
    // Le navigateur prévient aussi pour l'adresse remise : pas de seconde question.
    location.pathname = "/danfoss-ally-cloud";
    const asks: Internals[] = [];
    pushState.mockImplementation((_s: unknown, _t: string, url: string) => {
      asks.push(leaveTo(url));
      location.pathname = url;
    });
    el.renderRoot = { querySelector: () => null };
    el.updated(new Map());
    expect(location.pathname).toBe(PATH);
    expect(asks).toHaveLength(1);
    expect(asks[0].preventDefault).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(edited.unsaved).toBe(true);
  });

  it("la pièce disparaît d'une relecture : sa carte reste tant que rien n'est enregistré", () => {
    const el = panel();
    el._overview = { homes: [], totals: {} };
    el._roomCardId = "1";
    el._roomCard = { unsaved: true };
    const slots = (): boolean => JSON.stringify(el._renderRoomPage(el._overview, "1")).includes("room-card-slot");
    vi.stubGlobal("document", {});
    expect(slots()).toBe(true);
    el._roomCard = { unsaved: false };
    expect(slots()).toBe(false);
  });
});
