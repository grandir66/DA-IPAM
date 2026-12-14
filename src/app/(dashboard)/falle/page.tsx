import { auth } from "@/lib/auth";
import { getServerTenantCode } from "@/lib/api-tenant";
import { withTenant } from "@/lib/db-tenant";
import Link from "@/components/link";
import { Pannello, Vuoto } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, conta } from "@/components/shared/riquadro-testata";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Segno, SoloAdmin } from "@/components/protezione/pezzi";
import { eAdmin } from "@/lib/permessi/ruolo";
import { leggiTentativi } from "@/lib/protezione/tentativi";
import { FALLE_SEGUITE, leggiServerEsposti, type ServerEsposto } from "@/lib/falle/falle-del-momento";

export const dynamic = "force-dynamic";
export const metadata = { title: "Falle del momento — DA-IPAM" };

/**
 * «Falle del momento» (Riccardo, 13/12/2026, tavola approvata, oggetti 1-7): i server esposti alle vulnerabilità
 * sfruttate in queste settimane, dai dati che l'inventario ha già. Lo stato «aggiornato» non c'è: da fuori le patch
 * non si vedono, quindi resta «da verificare» (▲) salvo i Windows 2012, che una patch non l'hanno (■).
 */
const ESCHE_MIRATE = /^esca (iis|php|java|fortimanager)\b/;
const NOME_FALLA = new Map<string, string>(FALLE_SEGUITE.map((f) => [f.id, `${f.nome} (${f.cve})`]));

function quando(ultimo: string, adesso: Date): string {
  if (!ultimo) return "—";
  const giorni = Math.floor((adesso.getTime() - new Date(`${ultimo.replace(" ", "T")}Z`).getTime()) / 86_400_000);
  return giorni <= 0 ? "oggi" : giorni === 1 ? "ieri" : `${giorni} giorni fa`;
}

/** Se l'host risponde ancora: oltre un giorno senza risposta è «spento?», da non contare fra gli esposti di oggi. */
function acceso(ultimo: string, adesso: Date): string {
  if (!ultimo) return "mai visto";
  const ore = (adesso.getTime() - new Date(`${ultimo.replace(" ", "T")}Z`).getTime()) / 3_600_000;
  return ore <= 24 ? "sì" : `spento? (${quando(ultimo, adesso)})`;
}

export default async function FallePage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (!eAdmin(ruolo)) return <SoloAdmin />;
  const adesso = new Date();
  let righe: ServerEsposto[] = [];
  try {
    righe = withTenant(await getServerTenantCode(), () => leggiServerEsposti());
  } catch (e) {
    console.error("[falle] server esposti non letti:", e);
  }
  const iis = righe.filter((r) => r.iis).length;
  const vecchi = righe.filter((r) => r.vecchio).length;
  const tentativi = leggiTentativi(7, adesso, 500_000).filter((t) => t.fonte === "esca" && ESCHE_MIRATE.test(t.cosa));
  const daQuanti = new Set(tentativi.map((t) => t.indirizzo ?? "")).size;
  const ora = adesso.toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Falle del momento</h1>
      <p className="text-[13px] text-muted-foreground">Vulnerabilità sfruttate in queste settimane · aggiornato {ora}</p>
      <div className="grid gap-3 xl:grid-cols-3">
        <RiquadroTestata titolo="Server IIS con ASP.NET" grande={String(iis)}>
          <span className="text-muted-foreground">NemesIIS, IIS2Bleed: da aggiornare e riavviare.</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Windows 2012 e 2012 R2" grande={String(vecchi)}>
          <span className="text-muted-foreground">Senza più patch: da togliere da internet.</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Tentativi sulle esche mirate, 7 giorni" grande={tentativi.length === 0 ? "Nessuno" : `${tentativi.length.toLocaleString("it-IT")} da ${conta(daQuanti, "indirizzo", "indirizzi")}`}>
          <Link href="/protezione/tentativi" className={COLLEGAMENTO_TESTATA}>Chi ha provato a entrare ▸</Link>
        </RiquadroTestata>
      </div>
      <Pannello titolo="Server esposti" conteggio={righe.length} sottotitolo="Ordinati per gravità. Da fuori le patch non si vedono: «da verificare» va controllato sul server.">
        {righe.length === 0 ? <Vuoto titolo="Nessun server esposto fra quelli visti" testo="Le sonde non hanno visto IIS, PHP, Tomcat o FortiManager, né Windows 2012." /> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Server</TableHead><TableHead>Cosa espone</TableHead><TableHead>Falle che lo riguardano</TableHead><TableHead>Vulnerabilità trovate</TableHead><TableHead>Stato</TableHead><TableHead>Acceso</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((r) => (
                <TableRow key={r.hostId}>
                  <TableCell>
                    <Link href={`/hosts/${r.hostId}`} className="font-semibold hover:underline">{r.nome ?? r.ip}</Link>
                    <span className="block text-[13px] text-muted-foreground">{r.ip}{r.sistema ? ` · ${r.sistema}` : ""}</span>
                  </TableCell>
                  <TableCell className="text-[13px]">{r.espone.length ? r.espone.map((e) => <span key={e} className="block">{e}</span>) : "—"}</TableCell>
                  <TableCell className="text-[13px]">
                    {r.vecchio && <span className="block">Nessuna patch possibile</span>}
                    {r.falle.map((f) => <span key={f} className="block">{NOME_FALLA.get(f)}</span>)}
                  </TableCell>
                  <TableCell className="text-[13px]">
                    {!r.cve || r.cve.totale === 0 ? <span className="text-muted-foreground">nessuna trovata</span> : (<>
                      {r.cve.sfruttate > 0 && <span className="block font-semibold">■ {conta(r.cve.sfruttate, "sfruttata", "sfruttate")}</span>}
                      {r.cve.critiche > 0 && <span className="block font-semibold">▲ {conta(r.cve.critiche, "critica", "critiche")} (CVSS ≥ 9)</span>}
                      <span className="block text-muted-foreground">{r.cve.totale.toLocaleString("it-IT")} in tutto{r.cve.massimo != null ? ` · massimo ${r.cve.massimo}` : ""}</span>
                    </>)}
                  </TableCell>
                  <TableCell>{r.stato === "senza_patch" ? <Segno tono="pieno" segno="■">senza patch</Segno> : <Segno tono="avviso" segno="▲">da verificare</Segno>}</TableCell>
                  <TableCell className="text-[13px] text-muted-foreground">{acceso(r.vistoHost ?? "", adesso)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
      <Pannello titolo="Vulnerabilità seguite" conteggio={FALLE_SEGUITE.length}>
        <Table>
          <TableHeader>
            <TableRow><TableHead>Vulnerabilità</TableHead><TableHead>Cosa colpisce</TableHead><TableHead>Sfruttata dal</TableHead><TableHead>Esca che la riconosce</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {FALLE_SEGUITE.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="text-[13px]"><span className="font-semibold">{f.nome}</span> <span className="font-mono text-muted-foreground">{f.cve}</span></TableCell>
                <TableCell className="text-[13px]">{f.colpisce}</TableCell>
                <TableCell className="text-[13px]">{f.dal}</TableCell>
                <TableCell className="text-[13px]"><Link href="/protezione/esche" className="hover:underline">{f.esca}</Link></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Pannello>
    </div>
  );
}
