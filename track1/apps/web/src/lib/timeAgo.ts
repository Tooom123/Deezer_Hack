/** « il y a 8 min » : la pastille de temps des listes (soirées, titres, moments). */
export function timeAgo(ts: number, now: number = Date.now()): string {
  const sec = Math.max(0, Math.round((now - ts) / 1000));
  if (sec < 45) return "à l'instant";
  const min = Math.round(sec / 60);
  if (min < 60) return `il y a ${min} min`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `il y a ${days} j`;
  return shortDate(ts);
}

/** « 28 nov. » */
export function shortDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(
      new Date(ts),
    );
  } catch {
    return "";
  }
}

/** « sam. 28 nov. » : la date d'une soirée sous son titre. */
export function nightDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

/** « 23:41 » : l'heure à laquelle un titre a démarré. */
export function clockTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(
      new Date(ts),
    );
  } catch {
    return "";
  }
}

/** « 1:05 » : compte à rebours du moment photo. */
export function countdown(msLeft: number): string {
  const sec = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** « Inès, Lucas +3 » : les prénoms d'une soirée, sans soi-même. */
export function namesLabel(names: string[], max = 2): string {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} +${rest}` : shown.join(", ");
}
