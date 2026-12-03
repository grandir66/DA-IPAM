/**
 * L'unico percorso che si apre senza accesso (tappa 3, 3.3; ADR 0045): la pagina `/vetrina/<chiave>`, con un solo
 * segmento dopo. Nessuna API: i dati li legge la pagina sul server. Pura, senza Next, la usa `auth.config.ts`.
 */
const VETRINA = /^\/vetrina\/[A-Za-z0-9_-]{1,64}$/;

export function percorsoVetrina(percorso: string): boolean {
  return VETRINA.test(percorso);
}
