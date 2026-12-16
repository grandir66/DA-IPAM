import Link from "@/components/link";
import { TableHead } from "@/components/ui/table";

/** Intestazione che ordina: primo clic il verso utile, secondo clic l'altro, terzo l'ordine di partenza. */
export function Testata({ nome, attiva, giu, href }: { nome: string; attiva: boolean; giu: boolean; href: string }) {
  return (
    <TableHead aria-sort={attiva ? (giu ? "descending" : "ascending") : "none"}>
      <Link href={href} scroll={false} title={`Ordina per ${nome}`} className={attiva ? "inline-flex items-center gap-1 font-bold whitespace-nowrap underline underline-offset-4" : "inline-flex items-center gap-1 whitespace-nowrap hover:underline"}>
        {nome}<span aria-hidden className={attiva ? "" : "text-muted-foreground"}>{attiva ? (giu ? "▼" : "▲") : "↕"}</span>
      </Link>
    </TableHead>
  );
}
