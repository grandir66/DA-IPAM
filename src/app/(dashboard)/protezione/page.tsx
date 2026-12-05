import Link from "@/components/link";
import { BadgeGravita, Pannello } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { filtroAParole, Segno, SoloAdmin } from "@/components/protezione/pezzi";
import { NON_CONTROLLATI, type RigaStato } from "@/lib/protezione/stato";
import { leggiProtezione } from "./leggi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stato della protezione — DA-IPAM" };

const GRAVITA = { alta: "high", media: "medium", bassa: "low" } as const;

function Esito({ r }: { r: RigaStato }) {
  if (r.esito === "a_posto") return <Segno tono="vuoto" segno="○">{r.stato}</Segno>;
  if (r.esito === "non_so") return <Segno tono="vuoto" segno="?">{r.stato}</Segno>;
  return <Segno tono={r.gravita === "alta" ? "pieno" : "avviso"} segno={r.gravita === "alta" ? "■" : "▲"}>{r.stato}</Segno>;
}

export default async function StatoProtezionePage() {
  const quadro = await leggiProtezione();
  if (!quadro) return <SoloAdmin />;
  const quanti = (e: RigaStato["esito"]) => quadro.stato.filter((r) => r.esito === e).length;
  const gravi = quadro.stato.filter((r) => r.gravita === "alta").length;
  const aperte = quadro.porte?.filter((p) => p.raggiunge === "tutti").length;
  const seconda = quadro.stato.find((r) => r.chiave === "seconda");
  return (
    <div className="space-y-3">
      <h1 className="sr-only">Stato della protezione</h1>
      {/* Tre riquadri a parole (Riccardo, 02/12/2026, tavola di Honeypot e Protezione): lo stato del filtro si dice qui, una volta. */}
      <div className="grid gap-3 xl:grid-cols-3">
        <RiquadroTestata titolo="Filtro degli accessi" grande={filtroAParole(quadro.filtro)}>
          {quadro.filtro === "acceso" ? <span className={SEGNO_OK}>✓ installazione protetta</span> : (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={SEGNO_ATTENZIONE}>▲ {aperte == null ? "porte non lette" : conta(aperte, "porta aperta a tutti", "porte aperte a tutti")}</span>
              <Link href="/protezione/accessi" className={COLLEGAMENTO_TESTATA}>Chi può collegarsi ▸</Link>
            </span>
          )}
        </RiquadroTestata>
        <RiquadroTestata titolo="Da sistemare" grande={`${conta(quanti("da_sistemare"), "punto", "punti")} su ${quadro.stato.length}`}>
          <span className="text-muted-foreground">
            {gravi > 0 ? `${gravi} ${gravi === 1 ? "grave" : "gravi"}. ` : "Nessuno grave. "}Sono le prime righe dell&apos;elenco qui sotto.
            {quanti("non_so") > 0 && ` ${conta(quanti("non_so"), "controllo", "controlli")} non si ${quanti("non_so") === 1 ? "è potuto" : "sono potuti"} fare su questa macchina.`}
          </span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Amministratori e seconda verifica" grande={seconda?.esito === "a_posto" ? "Tutti la usano" : seconda ? `${seconda.stato.replace(/\badmin\b/, "amministratori")} seconda verifica` : "Non letto"}>
          {seconda?.esito === "a_posto" ? <span className={SEGNO_OK}>✓ nessuno entra con la sola password</span> : <Link href="/protezione/utenti" className={COLLEGAMENTO_TESTATA}>Utenti e seconda verifica ▸</Link>}
        </RiquadroTestata>
      </div>
      <Pannello
        titolo="Cosa è chiuso e cosa resta debole"
        conteggio={quadro.stato.length}
        sottotitolo="Ogni riga è calcolata su questa macchina adesso. Mai un valore segreto a schermo."
        corpoClassName="p-0"
        piede={`Non ancora controllati da questa pagina: ${NON_CONTROLLATI.join(" · ")}.`}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-56">Strato</TableHead>
              <TableHead className="w-60">Stato</TableHead>
              <TableHead>Cosa vuol dire</TableHead>
              <TableHead className="w-28">Gravità</TableHead>
              <TableHead className="w-96">Rimedio</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quadro.stato.map((r) => (
              <TableRow key={r.chiave}>
                <TableCell className="font-semibold">{r.strato}</TableCell>
                <TableCell><Esito r={r} /></TableCell>
                <TableCell className="whitespace-normal">{r.parole}</TableCell>
                <TableCell>{r.gravita ? <BadgeGravita gravita={GRAVITA[r.gravita]} /> : "—"}</TableCell>
                <TableCell className="whitespace-normal text-[13px]">
                  {r.rimedio?.href ? (
                    <Link href={r.rimedio.href} className="inline-flex h-9 items-center rounded-lg border-2 border-foreground/60 px-3 font-semibold hover:bg-muted">
                      {r.rimedio.testo}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{r.rimedio?.testo ?? ""}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Pannello>
    </div>
  );
}
