import { auth } from "@/lib/auth";
import { getServerTenantCode } from "@/lib/api-tenant";
import { withTenant } from "@/lib/db-tenant";
import Link from "@/components/link";
import { Pannello, Vuoto } from "@/components/shared/console";
import { RiquadroTestata } from "@/components/shared/riquadro-testata";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Segno, SoloAdmin } from "@/components/protezione/pezzi";
import { eAdmin } from "@/lib/permessi/ruolo";
import { SOGLIE, SOGLIA_PREDEFINITA, giorniFermo, leggiAccountAd, scegliFermi, vivoInRete, type AccountAd } from "@/lib/ad-fermi/account-fermi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Account fermi — DA-IPAM" };

/**
 * «Account fermi» (Riccardo, 14/12/2026, tavola approvata, oggetti 1-7): utenti e computer di AD che non entrano da più
 * di N giorni, da proporre per la pulizia. Solo lettura (oggetto 7): si propone, la cancellazione si fa in AD.
 */
const TIPI = [{ v: "", n: "tutti" }, { v: "utente", n: "utenti" }, { v: "computer", n: "computer" }] as const;

function giorniTesto(g: number | null): string {
  return g == null ? "mai" : g === 1 ? "ieri" : `${g.toLocaleString("it-IT")} giorni fa`;
}

export default async function AccountFermiPage({ searchParams }: { searchParams: Promise<{ giorni?: string; tipo?: string }> }) {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (!eAdmin(ruolo)) return <SoloAdmin />;
  const q = await searchParams;
  const soglia = SOGLIE.includes(Number(q.giorni) as (typeof SOGLIE)[number]) ? Number(q.giorni) : SOGLIA_PREDEFINITA;
  const tipo = q.tipo === "utente" || q.tipo === "computer" ? q.tipo : "";
  const adesso = new Date().getTime();
  let tutti: AccountAd[] = [];
  let errore = false;
  try {
    tutti = withTenant(await getServerTenantCode(), () => leggiAccountAd());
  } catch (e) {
    errore = true;
    console.error("[account-fermi] non letti:", e);
  }
  const fermi = scegliFermi(tutti, soglia, adesso);
  const righe = fermi.filter((a) => !tipo || a.tipo === tipo);
  const quanti = (t: string) => ({ fermi: fermi.filter((a) => a.tipo === t).length, tutti: tutti.filter((a) => a.tipo === t).length });
  const u = quanti("utente");
  const c = quanti("computer");
  const link = (g: number, t: string) => `/account-fermi?giorni=${g}${t ? `&tipo=${t}` : ""}`;

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Account fermi</h1>
      <div className="grid gap-3 xl:grid-cols-3">
        <RiquadroTestata titolo={`Utenti fermi da più di ${soglia} giorni`} grande={String(u.fermi)}>
          <span className="text-muted-foreground">su {u.tutti.toLocaleString("it-IT")} in Active Directory</span>
        </RiquadroTestata>
        <RiquadroTestata titolo={`Computer fermi da più di ${soglia} giorni`} grande={String(c.fermi)}>
          <span className="text-muted-foreground">su {c.tutti.toLocaleString("it-IT")} in Active Directory</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Soglia" grande={`${soglia} giorni`}>
          <span className="flex flex-wrap gap-x-3 text-[13px]">
            {SOGLIE.map((g) => <Link key={g} href={link(g, tipo)} className={g === soglia ? "font-semibold underline" : "hover:underline"}>{g}</Link>)}
            <span className="text-muted-foreground">·</span>
            {TIPI.map((t) => <Link key={t.v} href={link(soglia, t.v)} className={t.v === tipo ? "font-semibold underline" : "hover:underline"}>{t.n}</Link>)}
          </span>
        </RiquadroTestata>
      </div>
      <Pannello titolo="Da proporre per la pulizia" conteggio={righe.length}
        sottotitolo="Più vecchi in cima. «Risponde in rete» vuol dire che il computer è acceso: da non cancellare a occhi chiusi. La pulizia si fa in Active Directory."
        azioni={<a href={`/api/account-fermi?giorni=${soglia}${tipo ? `&tipo=${tipo}` : ""}`} className="rounded-md border px-3 py-1.5 text-[13px] hover:bg-muted">Esporta CSV</a>}>
        {errore ? <Vuoto titolo="Account non letti" testo="La lettura di Active Directory dal database non è riuscita: vedi il registro del servizio." />
          : tutti.length === 0 ? <Vuoto titolo="Nessun dato di Active Directory" testo="Collega Active Directory per vedere gli account." />
          : righe.length === 0 ? <Vuoto titolo={`Nessun account fermo da più di ${soglia} giorni`} testo="Tutti gli account sono entrati di recente." /> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Account</TableHead><TableHead>Tipo</TableHead><TableHead>Unità (OU)</TableHead><TableHead>Ultimo accesso</TableHead><TableHead>Stato</TableHead><TableHead>In rete</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((a) => (
                <TableRow key={`${a.tipo}:${a.nome}`}>
                  <TableCell>
                    <span className="font-semibold">{a.nome}</span>
                    {a.descrizione && <span className="block text-[13px] text-muted-foreground">{a.descrizione}</span>}
                  </TableCell>
                  <TableCell className="text-[13px]">{a.tipo}</TableCell>
                  <TableCell className="text-[13px]">{a.ou ?? "—"}</TableCell>
                  <TableCell className="text-[13px]">{giorniTesto(giorniFermo(a, adesso))}</TableCell>
                  <TableCell>{a.attivo ? <Segno tono="pieno" segno="■">attivo</Segno> : <span className="text-[13px] text-muted-foreground">□ disattivo</span>}</TableCell>
                  <TableCell className="text-[13px]">
                    {vivoInRete(a, adesso) ? (a.hostId ? <Link href={`/hosts/${a.hostId}`} className="font-semibold hover:underline">▲ risponde in rete</Link> : "▲ risponde in rete") : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
