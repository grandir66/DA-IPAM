import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * `Link` di Next con il caricamento anticipato spento di serie (05/12/2026, Riccardo: «perché è così lenta
 * l'apertura della dashboard e di alcune pagine?»). Misurato sull'hub 533: la pagina Reti faceva costruire
 * al server 473 pagine in anticipo, una per collegamento della tabella, e la Dashboard 43. L'IPAM gira su
 * un solo processo: quelle pagine passavano davanti a quella chiesta (Reti 9 s con dati pronti in 0,8 s).
 * Chi vuole il caricamento anticipato lo chiede con `prefetch` esplicito.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
