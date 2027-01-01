/**
 * Choix et dernière analyse des onglets « Équilibrage » et « Loi d'eau » (contrat §8.5).
 *
 * Le panneau garde une seule session : les deux onglets montrent la même analyse, et ni l'un ni
 * l'autre ne la relance en y revenant. L'analyse relit l'enregistreur, elle est lente : elle ne
 * part que si un onglet est ouvert et si la demande a changé, une à la fois, et un échec n'est
 * retenté que sur demande.
 */
import {
  DEFAULT_CHOICE,
  type HeatingChoice,
  browserReady,
  buildRequest,
  forgetBrowserReady,
  usable,
  windowDays,
} from "./heating-request";
import type {
  FleetOverview,
  HassLike,
  HeatingAnalysis,
  HeatingCircuit,
  HeatingRequest,
} from "./types";
import { ScheduleCommandError, fetchCircuits, fetchHeatingAnalysis } from "./ws";

const codeOf = (err: unknown): string => (err instanceof ScheduleCommandError ? err.code : "unknown");

/** Ce que l'analyse porte : le circuit, ou les pièces ; pas la période ni les jours. */
const subject = (r: HeatingRequest): string => JSON.stringify([r.circuit, r.targets]);

export class HeatingSession {
  public choice: HeatingChoice = { ...DEFAULT_CHOICE, ready: browserReady() };
  /** `null` tant que les circuits ne sont pas lus. */
  public circuits: HeatingCircuit[] | null = null;
  public analysis: HeatingAnalysis | null = null;
  /** Code d'erreur (§5.4) de la dernière lecture. */
  public error: string | null = null;
  public busy = false;
  /** Jours proposés à la case à cocher : la période entière, même quand des jours sont donnés. */
  public calendar: string[] = [];
  /** Prévient l'onglet affiché ; absent quand aucun n'est ouvert. */
  public onChange?: () => void;

  private _hass?: HassLike;
  private _overview: FleetOverview | null = null;
  private _refreshKey = 0;
  private _circuitsKey: number | null = null;
  /** Demande de `analysis` ou de `error`. */
  private _doneKey = "";
  /** Change avec les volumes et les sondes : l'analyse affichée ne les suit plus. */
  private _volumes = 0;
  private _subject = "";
  /** Demande à laquelle `analysis` répond. */
  private _answered = "";
  private _running = false;

  /** L'onglet donne ce qu'il a reçu du panneau ; ne relit que si quelque chose a changé. */
  public update(hass: HassLike, overview: FleetOverview | null, refreshKey: number): void {
    this._hass = hass;
    this._overview = overview;
    this._refreshKey = refreshKey;
    void this._pump();
  }

  /** `saved` : Home Assistant garde autre chose qu'avant, la même demande n'a plus la même réponse. */
  public choose(choice: HeatingChoice, saved = false): void {
    if (saved || !choice.ready) {
      forgetBrowserReady();
    }
    this._volumes += saved ? 1 : 0;
    this.choice = choice;
    this._dropOther();
    this.onChange?.();
    void this._pump();
  }

  public retry(): void {
    if (this.error !== null) {
      this.error = null;
      this._doneKey = "";
      if (this.circuits === null) {
        this._circuitsKey = null;
      }
    }
    this.onChange?.();
    void this._pump();
  }

  /** Les volumes ont changé : la même demande n'a plus la même réponse. */
  public volumesChanged(): void {
    this._volumes += 1;
    void this._pump();
  }

  /** Les sondes de l'eau et du dehors ont changé : de même. */
  public probesChanged(): void {
    this.volumesChanged();
  }

  /** Demande des choix courants, `null` s'il en manque. */
  public request(): HeatingRequest | null {
    return buildRequest(this.choice, this.circuits ?? [], this._overview);
  }

  /**
   * L'analyse gardée répond à une autre demande (période, jours, heures…) : la nouvelle arrive, et ses
   * chiffres ne sont pas à montrer d'ici là. Une relecture de la même demande n'est pas concernée.
   */
  public get outdated(): boolean {
    return this.analysis !== null && JSON.stringify(this.request()) !== this._answered;
  }

  /** Jamais les chiffres d'un circuit sous le nom d'un autre. */
  private _dropOther(): void {
    const now = this.request();
    if (now === null || subject(now) !== this._subject) {
      this.analysis = null;
    }
  }

  private _key(request: HeatingRequest): string {
    // Le jour : rouvert le lendemain, l'onglet relit une fois, pour le jour de plus.
    return JSON.stringify([request, this._refreshKey, this._volumes, new Date().toDateString()]);
  }

  /** Lit ce qui manque, une demande après l'autre ; la dernière demandée gagne. */
  private async _pump(): Promise<void> {
    if (this._running) {
      return;
    }
    this._running = true;
    let read = false;
    try {
      while (this._hass && this.onChange) {
        if (this._circuitsKey !== this._refreshKey) {
          read = true;
          await this._readCircuits(this._hass, this._refreshKey);
          continue;
        }
        const request = this.circuits === null ? null : this.request();
        if (request === null) {
          if (this.circuits !== null) {
            this.analysis = null;
            this.error = null;
            this._doneKey = "";
          }
          break;
        }
        const key = this._key(request);
        if (key === this._doneKey) {
          break;
        }
        read = true;
        await this._readAnalysis(this._hass, request, key);
      }
    } finally {
      this._running = false;
      this.busy = false;
      if (read) {
        this.onChange?.();
      }
    }
  }

  private _start(): void {
    this.busy = true;
    this.error = null;
    this.onChange?.();
  }

  private async _readCircuits(hass: HassLike, key: number): Promise<void> {
    this._start();
    try {
      const circuits = await fetchCircuits(hass);
      const first = this.circuits === null;
      this.circuits = circuits;
      const gone =
        this.choice.circuit !== null && !circuits.some((c) => c.id === this.choice.circuit);
      if (first || gone) {
        const pick = circuits.find(usable) ?? circuits[0];
        this.choice = { ...this.choice, circuit: pick?.id ?? null };
      }
    } catch (err) {
      this.circuits = null;
      this.analysis = null;
      this.error = codeOf(err);
    }
    this._circuitsKey = key;
  }

  private async _readAnalysis(hass: HassLike, request: HeatingRequest, key: string): Promise<void> {
    this._dropOther();
    this._subject = subject(request);
    this._start();
    try {
      const analysis = await fetchHeatingAnalysis(hass, request);
      this.analysis = analysis;
      this._answered = JSON.stringify(request);
      const own = browserReady();
      if (analysis.ready_at && own) {
        // Home Assistant en garde une : elle remplace celle de ce navigateur.
        forgetBrowserReady();
        if (this.choice.ready === own) {
          this.choice = { ...this.choice, ready: undefined };
        }
      }
      if (!request.days) {
        this.calendar = windowDays(analysis.window);
      }
    } catch (err) {
      this.analysis = null;
      this.error = codeOf(err);
    }
    this._doneKey = key;
    // Un autre circuit a pu être choisi pendant la lecture.
    this._dropOther();
  }
}
