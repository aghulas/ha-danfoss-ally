/**
 * État de l'onglet « Journal » (contrat §8.7), gardé par le panneau : la liste, la saisie en
 * cours (elle survit à un changement d'onglet) et la comparaison ouverte. Une comparaison relit
 * l'historique, elle est lente : elle ne part que si l'utilisateur l'ouvre.
 */
import { type Draft, draftFields, draftProblem, lastValue } from "./journal";
import type { StringKey } from "./localize";
import type { HassLike, HeatingCircuit, JournalChange, JournalComparison } from "./types";
import {
  ScheduleCommandError,
  compareChange,
  deleteChange,
  fetchCircuits,
  fetchJournal,
  saveChange,
} from "./ws";

const codeOf = (err: unknown): string => (err instanceof ScheduleCommandError ? err.code : "unknown");

/** Bouton d'un réglage de la liste : le refus se dit à côté de lui. */
export type WritePlace = `${"days" | "delete"}:${string}`;

export class JournalSession {
  /** `null` tant que le journal n'est pas lu. */
  public changes: JournalChange[] | null = null;
  public circuits: HeatingCircuit[] = [];
  public draft: Draft | null = null;
  /** Ce qui manque à la saisie. */
  public problem: StringKey | null = null;
  /** Code d'erreur (§5.4) de la dernière lecture, puis de la dernière écriture. */
  public error: string | null = null;
  public writeError: string | null = null;
  /** Où l'écriture refusée a été demandée ; `null` : dans la saisie. */
  public writeErrorAt: WritePlace | null = null;
  public saving = false;
  /** Réglage dont la comparaison est ouverte. */
  public open: string | null = null;
  public comparison: JournalComparison | null = null;
  public comparisonError: string | null = null;
  public onChange?: () => void;

  private _hass?: HassLike;
  private _key: number | null = null;
  private _reads = 0;
  private _comparisons = 0;
  /** La comparaison ouverte est à relire quand l'onglet se montre. */
  private _stale = false;

  /** L'onglet donne ce qu'il a reçu du panneau ; ne relit que sur « Actualiser ». */
  public update(hass: HassLike, refreshKey: number): void {
    this._hass = hass;
    if (this._key !== refreshKey) {
      this._key = refreshKey;
      void this.load();
    } else if (this._stale) {
      void this._compare();
    }
  }

  /** Les volumes ont changé (§3.10) : la comparaison ouverte dit s'ils sont encore les mêmes. */
  public volumesChanged(): void {
    // Lente, elle attend que l'onglet se montre ; une lecture en cours ne compte plus.
    this._comparisons += 1;
    this.comparison = null;
    this.comparisonError = null;
    this._stale = true;
  }

  public async load(): Promise<void> {
    const hass = this._hass;
    if (!hass) {
      return;
    }
    const read = ++this._reads;
    this.error = null;
    this.onChange?.();
    try {
      const [changes, circuits] = await Promise.all([fetchJournal(hass), fetchCircuits(hass)]);
      if (read !== this._reads) {
        return;
      }
      this.changes = changes;
      this.circuits = circuits;
      const { draft } = this;
      if (draft && draft.id === null && draft.before === "" && draft.after === "") {
        // Saisie ouverte d'un autre onglet, avant que le journal ne soit lu.
        this.draft = { ...draft, before: lastValue(changes, draft) };
      }
      if (this.open !== null && !changes.some((c) => c.id === this.open)) {
        this.open = null;
      }
      // Un réglage ajouté, corrigé ou supprimé peut changer la comparaison des autres.
      void this._compare();
    } catch (err) {
      if (read === this._reads) {
        this.error = codeOf(err);
      }
    }
    this.onChange?.();
  }

  public edit(draft: Draft | null): void {
    this.draft = draft;
    this.problem = null;
    this.writeError = null;
    this.onChange?.();
  }

  public async save(): Promise<void> {
    const { draft } = this;
    if (!draft || !this._hass || this.saving) {
      return;
    }
    this.problem = draftProblem(draft);
    if (this.problem === null) {
      const saved = await this._write((hass) => this._store(hass, draft));
      // Une autre saisie a pu être ouverte pendant l'envoi : elle reste.
      if (saved && this.draft === draft) {
        this.draft = null;
      }
    }
    this.onChange?.();
  }

  public async remove(id: string): Promise<void> {
    if (await this._write((hass) => deleteChange(hass, id), `delete:${id}`)) {
      if (this.draft?.id === id) {
        this.draft = null;
      }
      this.onChange?.();
    }
  }

  /** Corrige un réglage sans passer par la saisie (jours écartés). */
  public async put(draft: Draft & { id: string }): Promise<void> {
    const { id, exclude } = draft;
    const saved = await this._write((hass) => this._store(hass, draft), `days:${id}`);
    if (saved && this.draft?.id === id) {
      // La saisie ouverte sur ce réglage ne doit pas remettre les jours écartés.
      this.draft = { ...this.draft, exclude };
    }
    this.onChange?.();
  }

  /** Réglage tel qu'il est enregistré : la liste est juste même si sa relecture tarde ou échoue. */
  private async _store(hass: HassLike, draft: Draft): Promise<void> {
    const stored = await saveChange(hass, draftFields(draft), draft.id ?? undefined);
    if (draft.id !== null && this.changes) {
      this.changes = this.changes.map((c) => (c.id === draft.id ? stored : c));
    }
  }

  /** Une écriture à la fois ; vrai si elle est faite. La liste est alors relue. */
  private async _write(
    send: (hass: HassLike) => Promise<unknown>,
    at: WritePlace | null = null,
  ): Promise<boolean> {
    if (!this._hass || this.saving) {
      return false;
    }
    this.saving = true;
    this.writeError = null;
    this.writeErrorAt = at;
    this.onChange?.();
    try {
      await send(this._hass);
    } catch (err) {
      this.writeError = codeOf(err);
      return false;
    } finally {
      this.saving = false;
    }
    void this.load();
    return true;
  }

  /** Ouvre la comparaison d'un réglage, ou la ferme. */
  public toggle(id: string): void {
    this.open = this.open === id ? null : id;
    void this._compare();
  }

  public retryComparison(): void {
    void this._compare();
  }

  private async _compare(): Promise<void> {
    const { open, _hass: hass } = this;
    const asked = ++this._comparisons;
    this._stale = false;
    this.comparison = null;
    this.comparisonError = null;
    this.onChange?.();
    if (open === null || !hass) {
      return;
    }
    try {
      const comparison = await compareChange(hass, open);
      if (asked === this._comparisons) {
        this.comparison = comparison;
      }
    } catch (err) {
      if (asked === this._comparisons) {
        this.comparisonError = codeOf(err);
      }
    }
    this.onChange?.();
  }
}
