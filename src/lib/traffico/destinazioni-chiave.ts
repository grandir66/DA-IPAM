/** La chiave del riassunto delle destinazioni di una coppia con un capo «fuori dalla rete» (05/12/2026).
 * Modulo puro: lo usano il server (`insieme.ts`) e la pagina. */
export const chiaveDestinazioni = (interno: string, proto: number, porta: number): string => `${interno}|${proto}|${porta}`;
