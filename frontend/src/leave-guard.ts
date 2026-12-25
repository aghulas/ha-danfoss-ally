/**
 * Garde des modifications non enregistrées (contrat §8.2) : demande avant de les perdre.
 *
 * Tant qu'un éditeur est ouvert :
 * - les clics sur un lien interne sont vus avant Home Assistant (sa barre latérale comprise) ;
 * - l'API Navigation du navigateur, quand il l'a, prévient AVANT tout autre changement d'adresse
 *   dans la page et permet de l'annuler : bouton retour, navigation lancée par du code de HA.
 * La fermeture et le rechargement de la page restent à `beforeunload`, dans l'éditeur.
 *
 * Sans l'API Navigation, le bouton retour n'est vu qu'une fois l'adresse changée : `popstate`
 * arrive d'abord à Home Assistant, qui a déjà remplacé la page. Le panneau demande alors pour ses
 * propres pages (`_followRoute`) ; quitter le panneau ainsi ne peut pas être retenu.
 */
export interface LeaveGuard {
  /** Il y a quelque chose à perdre. */
  readonly unsaved: boolean;
  question(): string;
  /** Abandonne les modifications (l'utilisateur vient de l'accepter). */
  discard(): void;
}

const guards = new Set<LeaveGuard>();

let staying = false;

/** Change l'adresse pour RESTER sur la page de l'éditeur : l'utilisateur vient de répondre. */
export function withoutAsking(change: () => void): void {
  staying = true;
  try {
    change();
  } finally {
    staying = false;
  }
}

/** Ce qui sert ici de l'API Navigation, absente des types de TypeScript et de certains navigateurs. */
interface NavigateEvent extends Event {
  destination: { url: string; sameDocument: boolean };
}
const navigation = (): EventTarget | undefined =>
  (globalThis as { navigation?: EventTarget }).navigation;

/**
 * Peut-on partir ? Sans rien à perdre, oui, sans question. Sinon demande une fois ; oui abandonne
 * les modifications, donc personne ne redemande ensuite. `only` : cet éditeur-là seulement.
 */
export function confirmLeave(only?: LeaveGuard): boolean {
  const unsaved = (only ? [only] : [...guards]).filter((g) => g.unsaved);
  const first = unsaved[0];
  if (!first) {
    return true;
  }
  if (globalThis.confirm?.(first.question()) === false) {
    return false;
  }
  unsaved.forEach((g) => g.discard());
  return true;
}

export function holdLeave(guard: LeaveGuard): void {
  if (guards.size === 0 && typeof window !== "undefined") {
    window.addEventListener("click", onClick, true);
    navigation()?.addEventListener("navigate", onNavigate);
  }
  guards.add(guard);
}

export function releaseLeave(guard: LeaveGuard): void {
  if (guards.delete(guard) && guards.size === 0 && typeof window !== "undefined") {
    window.removeEventListener("click", onClick, true);
    navigation()?.removeEventListener("navigate", onNavigate);
  }
}

/** Lien qui quitte la page dans le même onglet, sans la recharger (sinon : `beforeunload`). */
function leavingLink(ev: MouseEvent): boolean {
  if (ev.defaultPrevented || ev.button > 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) {
    return false;
  }
  const link = ev
    .composedPath()
    .find((n): n is HTMLAnchorElement => (n as Element).tagName === "A" && (n as Element).hasAttribute("href"));
  return (
    link !== undefined &&
    (!link.target || link.target === "_self") &&
    !link.hasAttribute("download") &&
    link.origin === location.origin &&
    link.pathname !== location.pathname
  );
}

function onClick(ev: MouseEvent): void {
  if (leavingLink(ev) && !confirmLeave()) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }
}

/**
 * Adresse sur le point de changer sans recharger la page (sinon : `beforeunload`). Même chemin
 * (fenêtre de HA que le retour referme, `?edit=1`) : rien à demander.
 */
function onNavigate(event: Event): void {
  const ev = event as NavigateEvent;
  if (
    !staying &&
    ev.cancelable &&
    ev.destination.sameDocument &&
    new URL(ev.destination.url).pathname !== location.pathname &&
    !confirmLeave()
  ) {
    ev.preventDefault();
  }
}
