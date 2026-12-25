/**
 * Relecture automatique du panneau (contrat §8.2) : quand et comment relire, sans Lit ni DOM
 * (hors `visibilitychange`). Une seule lecture à la fois, donc jamais une réponse ancienne par
 * dessus une plus récente ; rien tant que la page est masquée ; rien après `stop()`.
 *
 * Ne lit rien lui-même : le panneau lui donne `overview` et `rooms`, qui sortent de la mémoire de
 * Home Assistant. Ne jamais y brancher `schedule/get` : passé une heure, elle relit le cloud.
 */

/** Attente après un changement d'état : une rafale (une tête publie dix entités) = une lecture. */
export const SETTLE_MS = 2_000;
/** Écart minimal entre deux lectures automatiques, si les états changent sans arrêt. */
export const MIN_GAP_MS = 10_000;
/** Lecture de fond, même si rien ne change. */
export const PERIOD_MS = 120_000;
/** Nouvel essai après une lecture en échec. */
export const RETRY_MS = 30_000;
/** Au-delà, la lecture est tenue pour perdue, et sa réponse tardive est jetée. */
export const TIMEOUT_MS = 30_000;

const hidden = (): boolean => globalThis.document?.visibilityState === "hidden";

export class LiveReader<T> {
  private _started = false;
  private _timer: ReturnType<typeof setTimeout> | null = null;
  private _dueAt = Infinity;
  private _running: Promise<boolean> | null = null;
  private _next: Promise<boolean> | null = null;
  private _changed = false;
  private _lastStart = -Infinity;

  /**
   * `fetch` : une lecture. `apply` : reçoit son résultat (`null` : échec ou délai dépassé) et
   * dit si elle a réussi.
   */
  constructor(
    private readonly _fetch: () => Promise<T>,
    private readonly _apply: (result: T | null) => boolean,
  ) {}

  /** Lit tout de suite, puis relit seul jusqu'à `stop()`. */
  public start(): void {
    if (this._started) {
      return;
    }
    this._started = true;
    globalThis.document?.addEventListener?.("visibilitychange", this._onVisibility);
    void this.read();
  }

  public stop(): void {
    this._started = false;
    globalThis.document?.removeEventListener?.("visibilitychange", this._onVisibility);
    this._clear();
  }

  /** Un état suivi a changé : relire bientôt, une seule fois pour toute la rafale. */
  public changed(): void {
    if (this._running) {
      // La réponse en route a pu être préparée avant ce changement.
      this._changed = true;
      return;
    }
    this._arm(this._soon());
  }

  /** Relit maintenant ; pendant une lecture, en enchaîne une autre (une seule, partagée). */
  public read(): Promise<boolean> {
    if (this._running) {
      this._next ??= this._running.then(() => {
        this._next = null;
        return this._run();
      });
      return this._next;
    }
    return this._run();
  }

  private _run(): Promise<boolean> {
    this._clear();
    this._changed = false;
    this._lastStart = Date.now();
    this._running = this._once().then((ok) => {
      this._running = null;
      this._arm(this._changed ? this._soon() : ok ? PERIOD_MS : RETRY_MS);
      return ok;
    });
    return this._running;
  }

  private async _once(): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lost = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    });
    const result = await Promise.race([this._fetch().catch(() => null), lost]);
    clearTimeout(timer);
    return this._apply(result);
  }

  private _soon(): number {
    return Math.max(SETTLE_MS, this._lastStart + MIN_GAP_MS - Date.now());
  }

  /** Programme une lecture dans `delay` ms ; garde celle déjà prévue si elle vient plus tôt. */
  private _arm(delay: number): void {
    const dueAt = Date.now() + delay;
    if (!this._started || hidden() || dueAt >= this._dueAt) {
      return;
    }
    this._clear();
    this._dueAt = dueAt;
    this._timer = setTimeout(() => void this.read(), delay);
  }

  private _clear(): void {
    if (this._timer !== null) {
      clearTimeout(this._timer);
    }
    this._timer = null;
    this._dueAt = Infinity;
  }

  private readonly _onVisibility = (): void => {
    if (hidden()) {
      this._clear();
    } else {
      void this.read();
    }
  };
}
