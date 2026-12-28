import { auth } from "@/lib/auth";
import { getServerTenantCode } from "@/lib/api-tenant";
import { withTenant, getNomiHostPerIp } from "@/lib/db-tenant";
import Link from "@/components/link";
import { Pannello, TempoRelativo, Vuoto } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AggiungiFidato } from "@/components/protezione/aggiungi-fidato";
import { AzioniBlocco } from "@/components/protezione/azioni-blocco";
import { CredenzialiEsche, type RigaCredenziale } from "@/components/protezione/credenziali-esche";
import { SogliePannello } from "@/components/protezione/soglie-pannello";
import { Segno, SoloAdmin } from "@/components/protezione/pezzi";
import { doveColNome, nomiHoneypot } from "@/lib/honeypot/archivio";
import { inElenco } from "@/lib/protezione/anteprima";
import { DURATE_BLOCCO } from "@/lib/protezione/blocco";
import { leggiStatoBloccoAuto } from "@/lib/protezione/blocco-auto";
import { bloccati as leggiBloccatiOra, escheInVigore, statoFiltro } from "@/lib/protezione/esecutore";
import { ESCHE, NOMI_ESCHE, eNomeEsca } from "@/lib/protezione/esche-elenco";
import { leggiCredenziali } from "@/lib/protezione/password-esche";
import { sogliaDi } from "@/lib/protezione/soglie";
import { leggiSoglie } from "@/lib/protezione/soglie-impostazioni";
import { maiBloccati } from "@/lib/protezione/mai-bloccati";
import { getNotificationConfig } from "@/lib/notifications/config";
import { eAdmin } from "@/lib/permessi/ruolo";
import { indirizziNostri } from "@/lib/protezione/tentativi-job";
import { NOME_FONTE, aggrega, leggiTentativi, nellaFinestra, picchi } from "@/lib/protezione/tentativi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tentativi di accesso — DA-IPAM" };

const GIORNI = 7;

export default async function TentativiPage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (!eAdmin(ruolo)) return <SoloAdmin />;
  const adesso = new Date();
  // Senza tetto pratico: con 20.000 righe una scansione di un giorno (29.000 contatti) usciva tagliata (09/12/2026).
  const tentativi = leggiTentativi(GIORNI, adesso, 500_000);
  const soglie = leggiSoglie();
  const righe = aggrega(tentativi).slice(0, 300);
  const nostri = indirizziNostri();
  const sopra = (fonte: string, quanti: number): boolean => quanti >= sogliaDi(soglie.avviso, fonte);
  // «Adesso» = dentro la finestra; «ha superato» = in un momento qualunque dei 7 giorni (il picco).
  const caldi = new Set(nellaFinestra(tentativi, adesso, soglie.finestraMin).filter((a) => sopra(a.fonte, a.fonte === "filtro" ? a.porte.length : a.quanti)).map((a) => `${a.fonte}|${a.indirizzo ?? ""}`));
  const picco = picchi(tentativi, soglie.finestraMin);
  const credenziali = leggiCredenziali(soglie.passwordGiorni, adesso);
  let nomi = new Map<string, string | null>();
  let honeypot = new Map<string, string>();
  try {
    const tenant = await getServerTenantCode();
    honeypot = withTenant(tenant, () => nomiHoneypot());
    nomi = new Map(withTenant(tenant, () => getNomiHostPerIp([...new Set([...righe, ...credenziali].map((r) => r.indirizzo).filter((x): x is string => Boolean(x)))])).map((h) => [h.ip, h.nome]));
  } catch (e) {
    console.error("[protezione] nomi degli host non letti:", e);
  }
  const notifiche = getNotificationConfig();
  const canali = notifiche.enabled ? [notifiche.smtpEnabled ? "email" : null, notifiche.webhookEnabled ? "webhook" : null].filter(Boolean).join(" + ") : "";
  const oggi = adesso.toISOString().slice(0, 10);
  // I numeri in testata contano solo chi non è nostro: la macchina e i suoi container (lo Scanner-Edge che scansiona anche
  // l'IPAM) restano nell'elenco, segnati, ma non sono tentativi di qualcuno.
  const altrui = tentativi.filter((t) => !(t.indirizzo && nostri.has(t.indirizzo)));
  const deiNostri = tentativi.length - altrui.length;
  const diOggi = altrui.filter((t) => t.il.startsWith(oggi)).length;
  const tutteLeRighe = aggrega(altrui);
  const indirizzi = new Set(tutteLeRighe.map((r) => r.indirizzo ?? "")).size;
  const primo = [...tutteLeRighe].sort((x, y) => y.quanti - x.quanti)[0];
  const esche = escheInVigore();
  const bloccatiOra = await leggiBloccatiOra();
  const bloccato = new Set(bloccatiOra.map((b) => b.indirizzo));
  const mai = maiBloccati();
  const automatici = new Map(leggiStatoBloccoAuto().bloccati.map((b) => [b.indirizzo, b]));
  const filtro = await statoFiltro();
  const superate = righe.filter((r) => !(r.indirizzo && nostri.has(r.indirizzo)) && sopra(r.fonte, picco.get(`${r.fonte}|${r.indirizzo ?? ""}`)?.quanti ?? 0)).length;
  const giorno = (iso: string): string => new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  const righeCredenziali: RigaCredenziale[] = credenziali.map((c) => ({
    il: c.il,
    indirizzo: c.indirizzo,
    chi: c.indirizzo ? nomi.get(c.indirizzo) ?? null : null,
    esca: `${eNomeEsca(c.esca) ? ESCHE[c.esca].nome : c.esca}${c.porta !== undefined ? ` · ${c.porta}` : ""}${c.dove ? ` · ${honeypot.get(c.dove) ?? c.dove}` : ""}`,
    cliente: c.cliente ?? null,
    utente: c.utente ?? null,
    lunga: c.lunga,
    haPassword: Boolean(c.segreto),
  }));
  const durate = Object.keys(DURATE_BLOCCO);
  const tempo = (s: number | null): string => (s === null ? "" : s >= 86400 ? `${Math.round(s / 86400)} g` : s >= 3600 ? `${Math.round(s / 3600)} h` : `${Math.max(1, Math.round(s / 60))} min`);

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Tentativi di accesso</h1>
      {/* Tre riquadri a parole (Riccardo, 02/12/2026, tavola di Honeypot e Protezione): prima quattro etichette con numeri, e le
          esche accese si vedevano solo nell'altra scheda. */}
      <div className="grid gap-3 xl:grid-cols-3">
        <RiquadroTestata titolo="Tentativi negli ultimi 7 giorni" grande={`${altrui.length.toLocaleString("it-IT")}, oggi ${diOggi === 0 ? "nessuno" : diOggi.toLocaleString("it-IT")}`}>
          <span className="text-muted-foreground">
            {altrui.length === 0 ? "Nessuno da fuori ha provato a entrare." : `Da ${conta(indirizzi, "indirizzo", "indirizzi")}${primo && primo.quanti * 2 > altrui.length ? `: più della metà da ${primo.indirizzo ?? "uno non noto"}` : ""}.`}
            {deiNostri > 0 && ` Più ${deiNostri.toLocaleString("it-IT")} nostri, che non contano: questa macchina e i suoi container.`}
          </span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Bloccati adesso" grande={bloccatiOra.length === 0 ? "Nessuno" : conta(bloccatiOra.length, "indirizzo", "indirizzi")}>
          {caldi.size > 0 ? <span className={SEGNO_ATTENZIONE}>▲ {conta(caldi.size, "sopra la soglia", "sopra la soglia")} adesso</span>
            : superate > 0 ? <span className={SEGNO_ATTENZIONE}>▲ {superate === 1 ? "1 ha superato" : `${superate} hanno superato`} la soglia negli ultimi 7 giorni</span>
            : <span className={SEGNO_OK}>✓ nessuno sopra la soglia</span>}{" "}
          <span className="text-muted-foreground">Blocco automatico: {soglie.bloccoAuto ? "acceso" : "spento"}.</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Esche accese" grande={`${esche.accese.length} di ${NOMI_ESCHE.length}`}>
          <span className="text-muted-foreground">{esche.accese.length === 0 ? "Nessun finto servizio è presentato alla rete." : `${esche.accese.map((n) => ESCHE[n].nome).slice(0, 3).join(", ")}${esche.accese.length > 3 ? "…" : ""}.`}</span>{" "}
          <Link href="/protezione/esche" className={COLLEGAMENTO_TESTATA}>{esche.accese.length === NOMI_ESCHE.length ? "Vedi le esche ▸" : "Accendi le altre ▸"}</Link>
        </RiquadroTestata>
      </div>
      {/* Soglie regolabili, bloccati e fidati sempre in vista (Riccardo, 09/12/2026; tavola del 09/12, oggetti 2-4):
          prima le soglie erano una riga di testo in fondo e i due elenchi comparivano solo se non vuoti. */}
      <div className="grid gap-3 xl:grid-cols-12">
        <div className="xl:col-span-6"><SogliePannello iniziali={soglie} canali={canali} bloccoDisponibile={filtro.disponibile} /></div>
        <Pannello className="xl:col-span-3" titolo="Bloccati" conteggio={bloccatiOra.length} sottotitolo="Tutto ciò che arriva da qui viene scartato. Quelli automatici restano anche dopo un riavvio.">
          {bloccatiOra.length === 0 ? <p className="text-[13px] text-muted-foreground">Nessuno.</p> : (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {bloccatiOra.map((b) => {
                const auto = automatici.get(b.indirizzo);
                return (
                  <li key={b.indirizzo} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0">
                      <Segno tono="pieno" segno="■">{b.indirizzo}</Segno> <span className="text-[13px]">{nomi.get(b.indirizzo) ?? ""}</span>
                      <span className="block text-[13px] text-muted-foreground">
                        {auto ? `automatico · ${giorno(auto.dal)} · ${auto.motivo} · ${auto.fino === null ? "finché non lo sblocchi" : `fino al ${giorno(auto.fino)}`}` : `a mano${b.restano !== null ? ` · ancora ${tempo(b.restano)}` : ""}`}
                      </span>
                    </span>
                    <AzioniBlocco indirizzo={b.indirizzo} bloccato mai={false} durate={durate} />
                  </li>
                );
              })}
            </ul>
          )}
        </Pannello>
        <Pannello className="xl:col-span-3" titolo="Fidati (mai bloccati)" conteggio={mai.length} sottotitolo="Li scrivi tu, a mano. Non vengono mai bloccati; gli avvisi partono lo stesso.">
          {mai.length === 0 ? <p className="text-[13px] text-muted-foreground">Nessuno.</p> : (
            <ul className="max-h-60 space-y-1.5 overflow-y-auto">
              {mai.map((m) => (
                <li key={m} className="flex flex-wrap items-center justify-between gap-2">
                  <span><span className="font-mono">{m}</span> <span className="text-[13px]">{nomi.get(m) ?? ""}</span></span>
                  <AzioniBlocco indirizzo={m} bloccato={false} mai durate={durate} />
                </li>
              ))}
            </ul>
          )}
          <AggiungiFidato />
        </Pannello>
      </div>
      <Pannello
        titolo="Chi ha provato a entrare"
        conteggio={righe.length}
        sottotitolo="Una riga per strada e indirizzo, negli ultimi 7 giorni. Lo stato dice anche chi la soglia l'ha superata e adesso è fermo."
        corpoClassName="p-0"
      >
        {righe.length === 0 ? (
          <div className="p-3">
            <Vuoto titolo="Nessun tentativo negli ultimi 7 giorni" testo="Qui compaiono i login falliti della pagina, i tentativi su SSH e, a filtro acceso, gli indirizzi scartati. La raccolta gira ogni due minuti." />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Indirizzo</TableHead>
                <TableHead>Chi è</TableHead>
                <TableHead>Da dove ha provato</TableHead>
                <TableHead>Dove</TableHead>
                <TableHead>Tentativi</TableHead>
                <TableHead>Nomi provati</TableHead>
                <TableHead>Porte</TableHead>
                <TableHead>Primo</TableHead>
                <TableHead>Ultimo</TableHead>
                <TableHead>Il più in {soglie.finestraMin} min</TableHead>
                <TableHead>Stato</TableHead>
                <TableHead>Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((r) => {
                const nostro = r.indirizzo !== null && nostri.has(r.indirizzo);
                const nome = r.indirizzo ? nomi.get(r.indirizzo) : undefined;
                const chiave = `${r.fonte}|${r.indirizzo ?? ""}`;
                const p = picco.get(chiave);
                return (
                  <TableRow key={`${r.fonte}|${r.indirizzo ?? ""}`}>
                    <TableCell className="font-mono">{r.indirizzo ?? <span className="font-sans text-muted-foreground">non noto</span>}</TableCell>
                    <TableCell>{nostro ? (nostri.eContainer(r.indirizzo as string) ? "un container di questa macchina" : "questa macchina") : nome !== undefined ? nome ?? "sì, senza nome" : <span className="text-muted-foreground">sconosciuto</span>}</TableCell>
                    <TableCell>{NOME_FONTE[r.fonte]}</TableCell>
                    <TableCell className="text-[13px]">{r.dove.map((d) => <span key={d} className="block">{doveColNome(d, honeypot)}</span>)}</TableCell>
                    <TableCell className="font-mono font-semibold">{r.quanti}</TableCell>
                    <TableCell className="font-mono text-[13px]">{r.utenti.join(", ") || "—"}</TableCell>
                    <TableCell className="font-mono text-[13px]">{r.porte.slice(0, 8).join(" ") || "—"}{r.porte.length > 8 ? " …" : ""}</TableCell>
                    <TableCell><TempoRelativo data={r.primo} /></TableCell>
                    <TableCell><TempoRelativo data={r.ultimo} /></TableCell>
                    <TableCell className="font-mono text-[13px]">{p ? `${p.quanti.toLocaleString("it-IT")}${p.quanti > 1 ? ` · ${giorno(p.quando)}` : ""}` : "—"}</TableCell>
                    <TableCell>
                      {nostro ? <Segno tono="vuoto" segno="●">nostro, non conta</Segno> : r.indirizzo && bloccato.has(r.indirizzo) ? <Segno tono="pieno" segno="■">bloccato</Segno> : caldi.has(chiave) ? <Segno tono="avviso" segno="▲">sopra soglia adesso</Segno> : sopra(r.fonte, p?.quanti ?? 0) ? <Segno tono="avviso" segno="▲">ha superato la soglia</Segno> : <Segno tono="vuoto" segno="○">sotto soglia</Segno>}
                    </TableCell>
                    <TableCell>
                      {r.indirizzo && !nostro && <AzioniBlocco indirizzo={r.indirizzo} bloccato={bloccato.has(r.indirizzo)} mai={inElenco(r.indirizzo, mai)} durate={durate} />}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>
      {/* Riccardo, 09/12/2026: «vedere chi prova a entrare e con che sistema, utente e password» (tavola del 09/12, oggetto 6). */}
      <Pannello
        titolo="Credenziali provate sulle esche"
        conteggio={righeCredenziali.length}
        sottotitolo={soglie.password ? `Chi, con che servizio e programma, con quale nome e password. Cifrate, cancellate dopo ${soglie.passwordGiorni} giorni.` : "La conservazione è spenta: si accende qui sopra, in «Soglie, avvisi e blocco automatico»."}
        corpoClassName="p-0"
      >
        {righeCredenziali.length === 0 ? (
          <div className="p-3">
            <Vuoto titolo="Nessuna credenziale conservata" testo={soglie.password ? "Compaiono qui quando qualcuno prova un nome o una password su un'esca di OpenCanary o su un honeypot distribuito." : "Accendi «Conserva le password provate sulle esche» e salva: da lì in poi compaiono qui."} />
          </div>
        ) : <CredenzialiEsche righe={righeCredenziali} />}
      </Pannello>
    </div>
  );
}
