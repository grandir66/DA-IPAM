import { Fragment } from "react";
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
import { FALLE_SEGUITE, RIMEDIO_FALLA, fallaDiCve, leggiServerEsposti, type ServerEsposto } from "@/lib/falle/falle-del-momento";
import { GIORNI_NUOVE, leggiNuove, leggiSeguite, type Nuova, type Seguita } from "@/lib/falle/nuove";
import { PulsanteSegui } from "@/components/falle/pulsante-segui";
import { leggiApparati, type ApparatoFalla } from "@/lib/falle/apparati";
import { PulsanteVerifica } from "@/components/falle/pulsante-verifica";
import { leggiVerifiche, type Verifica } from "@/lib/falle/verifica/verifica";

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
  let verifiche = new Map<number, Verifica>();
  let apparati: ApparatoFalla[] = [];
  let nuove: Nuova[] = [];
  let seguite: Seguita[] = [];
  let erroreNuove = false;
  const codice = await getServerTenantCode();
  try {
    righe = withTenant(codice, () => leggiServerEsposti());
    verifiche = withTenant(codice, () => leggiVerifiche());
    apparati = withTenant(codice, () => leggiApparati());
  } catch (e) {
    console.error("[falle] server esposti non letti:", e);
  }
  try {
    [nuove, seguite] = withTenant(codice, () => [leggiNuove(), leggiSeguite()] as const);
  } catch (e) {
    erroreNuove = true;
    console.error("[falle] nuove dell'ultimo periodo non lette:", e);
  }
  const iis = righe.filter((r) => r.iis).length;
  const colpiti = righe.filter((r) => ["colpito", "senza_correzione", "da_riavviare"].includes(verifiche.get(r.hostId)?.esito ?? "")).length;
  const conTracce = righe.filter((r) => verifiche.get(r.hostId)?.gravita === "grave").length;
  const verificati = righe.filter((r) => verifiche.has(r.hostId)).length;
  const vecchi = righe.filter((r) => r.vecchio).length;
  const tentativi = leggiTentativi(7, adesso, 500_000).filter((t) => t.fonte === "esca" && ESCHE_MIRATE.test(t.cosa));
  const daQuanti = new Set(tentativi.map((t) => t.indirizzo ?? "")).size;
  const ora = adesso.toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Falle del momento</h1>
      <p className="text-[13px] text-muted-foreground">Vulnerabilità sfruttate in queste settimane · aggiornato {ora}</p>
      <div className="grid gap-3 xl:grid-cols-4">
        <RiquadroTestata titolo="Rischio oggi" grande={verificati === 0 ? "Non verificato" : `${colpiti} ${colpiti === 1 ? "server colpito" : "server colpiti"}`}>
          <span className="text-muted-foreground">{verificati === 0 ? "Premi «Verifica adesso» sui server qui sotto." : `${conTracce === 0 ? "nessuno" : conTracce} con tracce · ${verificati} di ${righe.length} verificati`}</span>
        </RiquadroTestata>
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
      <div id="server-esposti" className="scroll-mt-4" />
      <Pannello titolo="Server esposti" conteggio={righe.length} sottotitolo="Ordinati per gravità. «Verifica adesso» chiede prima a ESET e Wazuh, poi legge il server in sola lettura con l'accesso Windows o SSH già provato: patch installate e tracce di compromissione.">
        {righe.length === 0 ? <Vuoto titolo="Nessun server esposto fra quelli visti" testo="Le sonde non hanno visto IIS, PHP, Tomcat o FortiManager, né Windows 2012." /> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Server</TableHead><TableHead>Cosa espone</TableHead><TableHead>Falle che lo riguardano</TableHead><TableHead>Vulnerabilità trovate</TableHead><TableHead>Esito della verifica</TableHead><TableHead>Acceso</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((r) => (
                <Fragment key={r.hostId}>
                <TableRow className={verifiche.get(r.hostId) ? "border-b-0" : undefined}>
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
                  <CellaEsito r={r} v={verifiche.get(r.hostId)} />
                  <TableCell className="text-[13px] text-muted-foreground">{acceso(r.vistoHost ?? "", adesso)}</TableCell>
                </TableRow>
                {verifiche.get(r.hostId) && <RigaDettaglio v={verifiche.get(r.hostId)!} />}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
      <Pannello titolo="Apparati di rete" conteggio={apparati.length} sottotitolo="Dalla versione che l'IPAM ha già letto: nessun accesso in più agli apparati.">
        {apparati.length === 0 ? <Vuoto titolo="Nessun MikroTik o FortiManager" testo="Fra gli apparati registrati non ce ne sono." /> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Apparato</TableHead><TableHead>Falla</TableHead><TableHead>Versione</TableHead><TableHead>Esito</TableHead><TableHead>Come risolvere</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {apparati.map((a) => {
                const e = ESITI[a.verdetto.esito];
                return (
                  <TableRow key={`${a.deviceId}-${a.falla}`}>
                    <TableCell className="text-[13px]"><Link href={`/devices/${a.deviceId}`} className="font-semibold hover:underline">{a.nome}</Link><span className="block text-muted-foreground">{a.ip}</span></TableCell>
                    <TableCell className="text-[13px]">{a.falla}</TableCell>
                    <TableCell className="text-[13px]">{a.versione ?? "—"}{a.letta && <span className="block text-muted-foreground">letta il {a.letta.slice(0, 10)}</span>}</TableCell>
                    <TableCell className="text-[13px]"><Segno tono={e.tono} segno={e.segno}>{e.testo}</Segno>{a.verdetto.esito === "non_si_sa" && <span className="block text-muted-foreground">{a.verdetto.motivo}</span>}</TableCell>
                    <TableCell className="text-[13px]">{a.verdetto.rimedio ?? "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>
      <Pannello titolo="Vulnerabilità seguite" conteggio={FALLE_SEGUITE.length + seguite.length}>
        <Table>
          <TableHeader>
            <TableRow><TableHead>Vulnerabilità</TableHead><TableHead>Cosa colpisce</TableHead><TableHead>Sfruttata dal</TableHead><TableHead>Esca che la riconosce</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {seguite.map((s) => (
              <TableRow key={s.cve}>
                <TableCell className="text-[13px]"><span className="font-semibold">{s.kev?.nome ?? s.nome ?? s.cve}</span> <span className="font-mono text-muted-foreground">{s.cve}</span></TableCell>
                <TableCell className="text-[13px]">
                  {[s.kev?.produttore, s.kev?.prodotto].filter(Boolean).join(" ") || "—"}
                  <Macchine nomi={s.nomi} />
                </TableCell>
                <TableCell className="text-[13px]">{s.kev?.dataAggiunta ?? "—"}</TableCell>
                <TableCell className="text-[13px]"><PulsanteSegui cve={s.cve} nome={s.nome} seguita /></TableCell>
              </TableRow>
            ))}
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
      <Pannello titolo="Nuove dell'ultimo periodo" conteggio={nuove.length}
        sottotitolo={`Entrate negli ultimi ${GIORNI_NUOVE} giorni nell'elenco di CISA delle vulnerabilità sfruttate (KEV), con EPSS ed Exploit-DB: si aggiorna ogni mattina.`}>
        {erroreNuove ? <Vuoto titolo="Elenco non letto" testo="L'archivio degli exploit non si è aperto: vedi il registro del servizio." />
          : nuove.length === 0 ? <Vuoto titolo="Nessuna voce nuova" testo="L'archivio degli exploit è vuoto o non è stato scaricato: Vulnerabilità › Aggiorna ora." /> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead className="w-[26%]">Vulnerabilità</TableHead><TableHead>Quanto è sfruttata</TableHead><TableHead>Nella tua rete</TableHead><TableHead>Come risolvere (CISA)</TableHead><TableHead /></TableRow>
            </TableHeader>
            <TableBody>
              {nuove.map((n) => (
                <TableRow key={n.cve}>
                  <TableCell className="align-top text-[13px]">
                    <span className="block font-semibold">{n.produttore || n.prodotto ? [n.produttore, n.prodotto].filter(Boolean).join(" · ") : "prodotto non ancora letto"}</span>
                    {tipoFalla(n) && <span className="block">{tipoFalla(n)}</span>}
                    <span className="block font-mono text-[12px] text-muted-foreground">{n.cve}</span>
                  </TableCell>
                  <TableCell className="align-top text-[13px]">
                    <span className="block font-semibold">■ sfruttata dal {n.dataAggiunta}</span>
                    {n.ransomware && <span className="block font-semibold">■ usata dai ransomware</span>}
                    {n.epss != null && <span className="block">EPSS {Math.round(n.epss * 100)}%</span>}
                    {n.edb > 0 && <span className="block">▲ {conta(n.edb, "exploit pubblico", "exploit pubblici")}</span>}
                  </TableCell>
                  <TableCell className="align-top text-[13px]"><Macchine nomi={n.nomi} /></TableCell>
                  <TableCell className="min-w-[320px] align-top whitespace-normal text-[13px]">
                    {fallaDiCve(n.cve) ? (<>
                      <span className="block">{RIMEDIO_FALLA[fallaDiCve(n.cve)!.id]}</span>
                      <a href="#server-esposti" className="block font-semibold hover:underline">Esito per ogni server ▸</a>
                    </>) : <span className="block">{azioneCisa(n.azione)}</span>}
                    {n.scadenza && <span className="block text-muted-foreground">CISA chiede di farlo entro il {n.scadenza}</span>}
                    <a href={`https://nvd.nist.gov/vuln/detail/${n.cve}`} target="_blank" rel="noreferrer" className="block hover:underline">Scheda NVD ▸</a>
                  </TableCell>
                  <TableCell className="align-top text-[13px]">{n.fallaFissa ? <span className="block text-muted-foreground">Già seguita<br />{n.fallaFissa}</span> : <PulsanteSegui cve={n.cve} nome={n.nome} seguita={n.seguita} />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}

const ESITI: Record<string, { tono: "pieno" | "avviso" | "vuoto"; segno: string; testo: string }> = {
  colpito: { tono: "pieno", segno: "■", testo: "colpito" },
  senza_correzione: { tono: "pieno", segno: "■", testo: "senza patch" },
  da_riavviare: { tono: "avviso", segno: "▲", testo: "da riavviare" },
  corretto: { tono: "vuoto", segno: "✓", testo: "corretto" },
  non_riguarda: { tono: "vuoto", segno: "✓", testo: "non riguarda" },
  non_si_sa: { tono: "avviso", segno: "?", testo: "non si sa" },
};

function CellaEsito({ r, v }: { r: ServerEsposto; v: Verifica | undefined }) {
  const e = v ? ESITI[v.esito] : null;
  const quando = v ? new Date(v.verificataIl.replace(" ", "T") + "Z").toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <TableCell className="whitespace-nowrap text-[13px]">
      {e ? <Segno tono={e.tono} segno={e.segno}>{e.testo}</Segno>
        : r.stato === "senza_patch" ? <Segno tono="pieno" segno="■">senza patch</Segno> : <Segno tono="avviso" segno="?">da verificare</Segno>}
      <span className="mt-1 block"><PulsanteVerifica hostId={r.hostId} gia={!!v} /></span>
      {quando && <span className="block text-muted-foreground">ultima {quando}</span>}
    </TableCell>
  );
}

/** Il tipo di falla dal nome CISA, senza ripetere produttore e prodotto («BerriAI LiteLLM Path Traversal…» → «Path Traversal…»). */
function tipoFalla(n: { nome: string | null; produttore: string | null; prodotto: string | null }): string | null {
  let s = n.nome ?? "";
  for (const p of [n.produttore, n.prodotto]) if (p && s.toLowerCase().startsWith(p.toLowerCase())) s = s.slice(p.length).trim();
  s = s.replace(/\s*Vulnerability$/i, "").trim();
  return s || null;
}

/** L'azione di CISA in breve: la frase fissa «Apply mitigations per vendor instructions…» diventa una riga in italiano. */
function azioneCisa(a: string | null): string {
  if (!a) return "—";
  if (/^apply mitigations/i.test(a)) return "Applicare le correzioni del produttore; se non ci sono, smettere di usare il prodotto.";
  return a;
}

function Voci({ testo }: { testo: string | null }) {
  return (<>
    {(testo ?? "").split("\n").filter(Boolean).map((x, k) => {
      const i = x.indexOf(": ");
      return i > 0 && i < 30
        ? <span key={k} className="block"><span className="font-semibold">{x.slice(0, i)}: </span>{x.slice(i + 2)}</span>
        : <span key={k} className="block">{x}</span>;
    })}
  </>);
}

/** Sotto la riga del server, a tutta larghezza: perché (una riga per falla), tracce, come risolvere. */
function RigaDettaglio({ v }: { v: Verifica }) {
  return (
    <TableRow className="bg-muted/30 hover:bg-muted/30">
      <TableCell colSpan={6} className="pt-0 text-[13px]">
        <div className="grid gap-4 pt-2 xl:grid-cols-3">
          <div><span className="block text-[12px] uppercase tracking-wide text-muted-foreground">Perché</span><Voci testo={v.motivo} /></div>
          <div><span className="block text-[12px] uppercase tracking-wide text-muted-foreground">Tracce</span>
            {!v.tracce ? <span className="text-muted-foreground">non lette</span> : v.frasi.length === 0 ? "nessuna"
              : v.frasi.map((f) => <span key={f} className={f.startsWith("■") ? "block font-semibold" : "block"}>{f}</span>)}
          </div>
          <div><span className="block text-[12px] uppercase tracking-wide text-muted-foreground">Come risolvere</span>{v.rimedio ? <Voci testo={v.rimedio} /> : <span className="text-muted-foreground">niente da fare</span>}</div>
        </div>
      </TableCell>
    </TableRow>
  );
}

/** Le macchine della rete che hanno la CVE, per nome, collegate alla loro scheda. */
function Macchine({ nomi }: { nomi: { hostId: number | null; nome: string }[] }) {
  if (nomi.length === 0) return <span className="text-muted-foreground">nessuna vista</span>;
  return (<>
    <span className="block font-semibold">■ {conta(nomi.length, "macchina", "macchine")}</span>
    {nomi.slice(0, 8).map((m) => m.hostId
      ? <Link key={`${m.hostId}`} href={`/hosts/${m.hostId}`} className="block hover:underline">{m.nome}</Link>
      : <span key={m.nome} className="block">{m.nome}</span>)}
    {nomi.length > 8 && <span className="block text-muted-foreground">e altre {nomi.length - 8}</span>}
  </>);
}
