import { redirect } from "next/navigation";
import { Casa } from "@/components/cliente/casa";
import { casaDi } from "@/lib/cliente/casa";
import { contestoCliente } from "@/lib/cliente/contesto";

/**
 * La casa dell'utente «Cliente». Dal 02/12/2026 la stessa casa è la Dashboard di tutti in `/`: chi non è
 * utente «Cliente» viene rimandato là (anche «Componi»). L'utente «Cliente» resta qui, nel suo recinto,
 * con i collegamenti alle pagine di /cliente.
 */
export default async function CasaCliente({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const componi = (await searchParams).componi === "1";
  const c = await contestoCliente();
  const casa = casaDi(c.vistaCliente === true);
  if (casa !== "/cliente") redirect(componi ? `${casa}?componi=1` : casa);
  return <Casa c={c} dove="cliente" componi={false} />;
}
