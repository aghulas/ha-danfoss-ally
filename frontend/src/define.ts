/**
 * `@customElement` qui tolère un second chargement du bundle.
 *
 * Après une mise à jour de l'intégration, un onglet déjà ouvert garde l'ancien bundle et
 * importe le nouveau (autre `?v=`) : les deux modules veulent définir les mêmes éléments, et le
 * second `customElements.define` lève « the name … has already been used with this registry »,
 * ce qui interrompt le reste du module. Ici, un nom déjà défini est laissé tel quel : l'onglet
 * garde l'ancienne version jusqu'au rechargement, sans erreur.
 */
type ElementClass = CustomElementConstructor;

export function defineOnce(tagName: string, cls: ElementClass): boolean {
  if (customElements.get(tagName) !== undefined) {
    return false;
  }
  customElements.define(tagName, cls);
  return true;
}

/** Remplace `@customElement` de Lit (décorateurs « experimental » du projet). */
export const customElement =
  (tagName: string) =>
  (cls: ElementClass): void => {
    defineOnce(tagName, cls);
  };
