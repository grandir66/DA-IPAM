import { auth } from "@/lib/auth";
import { getServerTenantCode } from "@/lib/api-tenant";
import { getTenantDb, withTenant } from "@/lib/db-tenant";
import Link from "@/components/link";
import { Pannello, Vuoto } from "@/components/shared/console";
import { RiquadroTestata } from "@/components/shared/riquadro-testata";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SoloAdmin } from "@/components/protezione/pezzi";
import { eAdmin } from "@/lib/permessi/ruolo";
import { AGENTI, GIORNI_FERMO, GIORNI_VISTI, conti, filtra, ms, nelPeriodo, ordina, type Computer, type Copertura, type StatoAgente } from "@/lib/agenti/copertura";
import { indirizzo, leggiFiltri, prossimoOrdine } from "@/lib/agenti/filtri";
import { leggiCopertura, leggiUtenti, type Utente } from "@/lib/agenti/lettura";
import { nomeSistema } from "@/lib/agenti/sistema";
import { leggiGruppiSysmon } from "@/lib/agenti/installa-sysmon-coda";
import { leggiGruppi, serverWazuh } from "@/lib/agenti/installa-wazuh-coda";
import type { Gruppi } from "@/lib/agenti/installa-wazuh";
import { InstallaSysmon } from "./installa-sysmon";
import { MenuCella } from "./menu-cella";
import { leggiCandidati, pianoDaAgenti, type Esito as EsitoAgente, type Rete } from "@/lib/hosts/da-agenti";
import { leggiAccessi, ultimeOperazioni, vocePer, type UltimaOperazione } from "@/lib/agenti/menu-installa";
import { InstallaWazuh } from "./installa-wazuh";
import { ComandiWazuh } from "./comandi-wazuh";
import { Testata } from "./testata";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agenti — DA-IPAM" };

/**
 * «Agenti» (Riccardo, 16/12/2026, tavola approvata, oggetti 1-8): client e server di ogni sistema, con utente, agenti di
 * base e ultima volta visti, per trovare chi non ha le parti basilari. Dal 17/12 «Installa Wazuh» (`installa-wazuh.tsx`) e «Installa Sysmon» (`installa-sysmon.tsx`).
 */

const TIPI = { client: "Client", server: "Server", vm: "VM" } as const;

function quando(v: string | null, adesso: number): string {
  const t = ms(v);
  if (t === null) return "mai";
  const giorno = (x: number) => new Date(x).toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
  const ora = new Date(t).toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
  if (giorno(t) === giorno(adesso)) return `oggi ${ora}`;
  if (giorno(t) === giorno(adesso - 86_400_000)) return `ieri ${ora}`;
  return `${giorno(t)} · ${Math.floor((adesso - t) / 86_400_000)} giorni fa`;
}

// Tutti gli stati sono badge della stessa forma (Riccardo, 17/12): verde pieno = c'è,
// bordo rosso su bianco = manca (più leggero del nero), giallo = fermo, grigio chiaro =
// non pertinente; «?» tratteggiato = non letto. Si distinguono anche per segno e bordo.
function Badge({ classe, segno, children, title }: { classe: string; segno: string; children: import("react").ReactNode; title?: string }) {
  return <span title={title} className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${classe}`}><span aria-hidden>{segno}</span>{children}</span>;
}

function Stato({ s, id }: { s: StatoAgente | undefined; id: string }) {
  if (!s) return null;
  if (s.stato === "attivo") return <Badge classe="bg-green-100 text-green-900 border border-green-300 dark:bg-green-900/40 dark:text-green-100" segno="✓">{id === "choco" ? "installato" : id === "ad" ? "nel dominio" : "attivo"}</Badge>;
  if (s.stato === "manca") return <Badge classe="bg-card text-red-800 border-2 border-red-500 dark:text-red-300" segno="✕">{id === "ad" ? "no" : "manca"}</Badge>;
  if (s.stato === "fermo") return <Badge classe="bg-yellow-200 text-yellow-950 border border-yellow-500" segno="◐">{s.disattivato ? "disattivato" : s.giorni === null ? "mai sentito" : `fermo da ${s.giorni} g`}</Badge>;
  if (s.stato === "ignoto") return <Badge classe="bg-muted/40 text-muted-foreground border border-dashed border-muted-foreground/50" segno="?">{s.motivo}</Badge>;
  return <Badge classe="bg-muted/60 text-muted-foreground/80 border border-transparent" segno="–">{s.motivo}</Badge>;
}

export default async function AgentiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (!eAdmin(ruolo)) return <SoloAdmin />;
  const f = leggiFiltri(await searchParams);
  const adesso = new Date().getTime();
  let c: Copertura | null = null;
  let utenti = new Map<number, Utente>();
  let g: Gruppi | null = null;
  let sysmonPronti = new Set<number>();
  let accessi = { winrm: new Set<number>(), ssh: new Set<number>() };
  let ultime = new Map<string, UltimaOperazione>();
  let perche = new Map<string, EsitoAgente>();
  try {
    const codice = await getServerTenantCode();
    const server = await serverWazuh();
    [c, utenti, g, sysmonPronti, accessi, ultime, perche] = withTenant(codice, () => {
      const db = getTenantDb(codice);
      // Perché un agente non ha un computer (18/12): stessa regola del giro che li fa nascere.
      const reti = db.prepare("SELECT id, cidr FROM networks").all() as Rete[];
      const esiti = new Map(pianoDaAgenti(leggiCandidati(db), reti, new Set(), new Set(), adesso).map((x) => [`${x.candidato.fonte}:${(x.candidato.nome ?? "").toLowerCase()}`, x]));
      const letta = leggiCopertura(db, adesso);
      return [letta, leggiUtenti(db), server ? leggiGruppi(db, letta, server, adesso) : null, new Set(leggiGruppiSysmon(db, letta, adesso).pronti.map((p) => p.hostId)), leggiAccessi(db), ultimeOperazioni(db), esiti] as const;
    });
  } catch (e) {
    console.error("[agenti] non letti:", e);
  }
  if (!c) return <Vuoto titolo="Agenti non letti" testo="La lettura dal database non è riuscita: vedi il registro del servizio." />;

  const comeSiFa = (id: number) => (g?.pronti.some((p) => p.hostId === id) ? "► può farlo IPAM" : g?.esclusi.find((e) => e.hostId === id)?.motivo ?? "→ serve un comando");
  const base = nelPeriodo(c.computer, f.tutti, adesso);
  const utente = (x: Computer) => x.hostIds.map((id) => utenti.get(id)).find((y) => y);
  const righe = ordina(filtra(base, f), f.ord ?? "", f.giu ?? false, (x) => utente(x)?.nome ?? null);
  const letti = c.letti;
  const colonne = AGENTI.filter((a) => letti.includes(a.id));
  const nonLetti = AGENTI.filter((a) => !letti.includes(a.id) && a.atteso.length > 0).map((a) => a.nome);
  const link = (cambia: Parameters<typeof indirizzo>[2]) => indirizzo("/agenti", f, cambia);
  const testate: Array<[string, string]> = [["nome", "Computer"], ["sistema", "Sistema"], ["tipo", "Tipo"], ["utente", "Utente"], ...colonne.map((a): [string, string] => [a.id, a.nome]), ["visto", "Visto"]];
  const scelta = (attiva: boolean) => attiva ? "rounded-md border border-primary bg-primary px-3 py-1 font-semibold text-primary-foreground" : "rounded-md border px-3 py-1 hover:bg-muted";
  const quanti = (t: string) => base.filter((x) => x.tipo === t).length;
  const perOs = (o: string) => base.filter((x) => (o === "ignoto" ? x.famiglia === null : x.famiglia === o)).length;

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Agenti</h1>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {colonne.filter((a) => a.atteso.length > 0).map((a) => {
          const n = conti(base, a.id);
          const scelto = f.manca === a.id;
          return (
            <Link key={a.id} href={link({ manca: scelto ? "" : a.id })} aria-pressed={scelto} className={scelto ? "rounded-xl ring-2 ring-foreground" : "rounded-xl hover:ring-2 hover:ring-foreground/40"}>
              <RiquadroTestata titolo={a.soloPresenza ? "Fuori dal dominio" : `Senza ${a.nome}`} grande={String(n.manca)}>
                <span className="text-muted-foreground">
                  su {n.attesi} {a.atteso.length === 1 ? "Windows" : "computer"}{n.fermo > 0 && <> · ◐ {n.fermo} fermi</>}{n.ignoto > 0 && <> · ? {n.ignoto} non si sa</>}
                </span>
              </RiquadroTestata>
            </Link>
          );
        })}
      </div>
      {nonLetti.length > 0 && <p className="text-[13px] text-muted-foreground">Senza dati su questa installazione, quindi senza colonna: {nonLetti.join(", ")}.</p>}

      <div className="flex flex-wrap items-center gap-2 text-[14px]">
        <Link href={link({ tipo: "" })} className={scelta(!f.tipo)}>Tutti {base.length}</Link>
        {(["client", "server", "vm"] as const).filter((t) => quanti(t) > 0).map((t) => <Link key={t} href={link({ tipo: f.tipo === t ? "" : t })} className={scelta(f.tipo === t)}>{t === "vm" ? "VM non lette" : TIPI[t]} {quanti(t)}</Link>)}
        <span className="mx-1 h-5 border-l" aria-hidden />
        {([["windows", "Windows"], ["linux", "Linux"], ["macos", "macOS"], ["ignoto", "Altro o non letto"]] as const).filter(([o]) => perOs(o) > 0).map(([o, n]) => <Link key={o} href={link({ os: f.os === o ? "" : o })} className={scelta(f.os === o)}>{n} {perOs(o)}</Link>)}
        <span className="mx-1 h-5 border-l" aria-hidden />
        <Link href={link({ manca: f.manca === "uno" ? "" : "uno" })} className={scelta(f.manca === "uno")}>Solo chi ha mancanze</Link>
        <Link href={link({ tutti: !f.tutti })} className={scelta(f.tutti)}>Anche non visti da {GIORNI_VISTI} giorni</Link>
        <form action="/agenti" className="ml-auto flex gap-2">
          {f.tipo && <input type="hidden" name="tipo" value={f.tipo} />}
          {f.os && <input type="hidden" name="os" value={f.os} />}
          {f.manca && <input type="hidden" name="manca" value={f.manca} />}
          {f.tutti && <input type="hidden" name="tutti" value="1" />}
          <input type="search" name="q" defaultValue={f.q} placeholder="Nome, indirizzo o sistema" aria-label="Cerca un computer" className="w-56 rounded-md border bg-card px-3 py-1" />
          {f.ord && <input type="hidden" name="ord" value={f.ord} />}
          {f.ord && f.giu && <input type="hidden" name="giu" value="1" />}
          <button type="submit" className="rounded-md border px-3 py-1 hover:bg-muted">Cerca</button>
        </form>
      </div>

      <Pannello titolo="Client e server" conteggio={righe.length}
        sottotitolo={`${f.ord ? "" : "Chi ha più mancanze in cima. "}Clic su un'intestazione per ordinare. ≈ sistema dedotto, non letto. ◐ fermo = installato, ma non si sente da più di ${GIORNI_FERMO} giorni (in Active Directory 45).`}
        azioni={<>{letti.includes("wazuh") && conti(base, "wazuh").manca > 0 && <InstallaWazuh />}{letti.includes("wazuh") && <ComandiWazuh />}{letti.includes("sysmon") && <InstallaSysmon />}<a href={indirizzo("/api/agenti", f)} className="rounded-md border px-3 py-1.5 text-[13px] hover:bg-muted">Esporta CSV</a></>}>
        {righe.length === 0 ? <Vuoto titolo="Nessun computer con questi filtri" testo="Togli un filtro per vederne altri." /> : (
          <Table fissa>
            <TableHeader>
              <TableRow>{testate.map(([id, nome]) => <Testata key={id} nome={nome} attiva={f.ord === id} giu={f.giu ?? false} href={link(prossimoOrdine(f, id))} />)}</TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((x) => {
                const u = utente(x);
                return (
                  <TableRow key={x.hostId}>
                    <TableCell><Link href={`/hosts/${x.hostId}`} className="font-semibold hover:underline">{x.nome}</Link>{x.nome !== x.ip && <span className="block font-mono text-[13px] text-muted-foreground">{x.ip}{x.altriIp.length > 0 && <span className="ml-1.5 cursor-help font-sans" title={`Stesso computer, altri indirizzi: ${x.altriIp.join(", ")}`}>+{x.altriIp.length} IP</span>}</span>}{x.segno && <span className="block text-[13px] text-muted-foreground">{x.segno}</span>}</TableCell>
                    <TableCell className="max-w-[240px] truncate text-[13px]" title={x.sistemaFonte ? `${x.sistema}, ${x.sistemaFonte}` : undefined}>{x.sistema ? <>{x.sistemaDedotto && "≈ "}{x.sistema}{x.sistemaDedotto && <span className="block text-muted-foreground">{x.sistemaFonte}</span>}</> : <span className="text-muted-foreground">? non letto</span>}</TableCell>
                    <TableCell className="text-[13px]">{TIPI[x.tipo]}</TableCell>
                    <TableCell className="text-[13px]">{u ? <>{u.nome}<span className="block text-muted-foreground">{u.come}</span></> : "—"}</TableCell>
                    {colonne.map((a) => <TableCell key={a.id}>{x.agenti[a.id] && x.agenti[a.id]?.stato !== "non_atteso" ? <MenuCella hostId={x.hostId} hostLabel={x.nome} ip={x.ip} agente={a.nome} voce={vocePer(a.id, x.famiglia, x.hostId, { winrm: x.hostIds.some((h) => accessi.winrm.has(h)), ssh: x.hostIds.some((h) => accessi.ssh.has(h)) })} ultima={x.hostIds.map((h) => ultime.get(`${h}:${a.id}`)).filter((u): u is UltimaOperazione => !!u).sort((p, q) => q.id - p.id)[0] ?? null}><Stato s={x.agenti[a.id]} id={a.id} /></MenuCella> : <Stato s={x.agenti[a.id]} id={a.id} />}{a.id === "wazuh" && g && x.famiglia && x.agenti.wazuh?.stato === "manca" && <span className="mt-0.5 block text-[13px] whitespace-nowrap text-muted-foreground">{comeSiFa(x.hostId)}</span>}{a.id === "sysmon" && x.agenti.sysmon?.stato === "attivo" && <span className="block text-[13px] whitespace-nowrap text-muted-foreground">ultimo evento {quando(x.agenti.sysmon.visto, adesso)}</span>}{a.id === "sysmon" && x.agenti.sysmon?.stato === "manca" && sysmonPronti.has(x.hostId) && <span className="mt-0.5 block text-[13px] whitespace-nowrap text-muted-foreground">► può farlo IPAM</span>}</TableCell>)}
                    <TableCell className="text-[13px] whitespace-nowrap">{quando(x.visto, adesso)}<span className="block text-muted-foreground">{x.vistoDa}</span></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>

      {c.orfani.length > 0 && (
        <Pannello titolo="Agenti senza un computer in IPAM" conteggio={c.orfani.length}
          sottotitolo="L'agente c'è, ma IPAM non ha il computer. Prima quelli su reti che IPAM non conosce: per vederli in IPAM va aggiunta la rete in Subnet. Chi è sentito da 30 giorni in una rete nota nasce da solo ogni mezz'ora.">
          <Table fissa>
            <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Agente</TableHead><TableHead>Indirizzo</TableHead><TableHead>Perché manca</TableHead><TableHead>Sistema</TableHead><TableHead>Ultimo contatto</TableHead></TableRow></TableHeader>
            <TableBody>
              {[...c.orfani].map((o) => ({ o, e: perche.get(`${o.agente}:${(o.nome ?? "").toLowerCase()}`) })).sort((x, y) => Number(y.e?.crea === false && y.e.perche === "fuori dalle reti") - Number(x.e?.crea === false && x.e.perche === "fuori dalle reti") || (y.o.visto ?? "").localeCompare(x.o.visto ?? "")).map(({ o, e }, i) => (
                <TableRow key={`${o.agente}:${o.nome}:${i}`}>
                  <TableCell className="font-semibold">{o.nome ?? "—"}</TableCell>
                  <TableCell className="text-[13px]">{AGENTI.find((a) => a.id === o.agente)?.nome}</TableCell>
                  <TableCell className="font-mono text-[13px]">{e?.candidato.ip ?? "—"}</TableCell>
                  <TableCell className="text-[13px]">{!e ? "—" : e.crea ? "nasce al prossimo giro" : e.perche === "fuori dalle reti" ? "rete non presente in IPAM" : e.perche === "fermo" ? "fermo da più di 30 giorni" : e.perche}</TableCell>
                  <TableCell className="text-[13px]">{nomeSistema(o.sistema) ?? "—"}</TableCell>
                  <TableCell className="text-[13px]">{quando(o.visto, adesso)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Pannello>
      )}
    </div>
  );
}
