"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CredentialFormDialog, caricaStatoModifica } from "@/components/credentials/credential-form-dialog";
import { haPorta, statoNuovo, type StatoModulo, type VoceArchivio } from "@/lib/credentials/modulo";
import { CRED_TYPE_OPTIONS } from "@/lib/credential-protocol-map";
import { DEFAULT_PORTS } from "@/lib/credentials/porte";
import type { UsiCredenziale } from "@/lib/credentials/usi";
import { fetchJson } from "@/lib/fetch-json";
import { LoadError } from "@/components/shared/load-error";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import type { EsitiCredenziali } from "@/lib/credentials/esiti";
import { DirittiAccount } from "@/components/credentials/diritti-account";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { WinRMSetupGuideDialog } from "@/components/shared/winrm-setup-guide-dialog";
import { useEAdmin } from "@/hooks/use-e-admin";

type Credential = VoceArchivio;

/** Porta proposta nella prova di connessione (la stessa di DEFAULT_PORTS). */
const PORTA_PROVA: Record<string, number> = {
  ssh: DEFAULT_PORTS.ssh,
  snmp: DEFAULT_PORTS.snmp,
  snmp_v3: DEFAULT_PORTS.snmp,
  windows: DEFAULT_PORTS.winrm,
};

/** Tipi che la prova di connessione su un host sa provare. */
const TIPI_CON_PROVA = new Set(["ssh", "snmp", "snmp_v3", "windows"]);

type Caricamento = { fase: "caricamento" } | { fase: "pronto" } | { fase: "errore"; messaggio: string };

/** La voce aperta nella finestra degli usi: gli usi arrivano da GET /api/credentials/[id]. */
type FinestraUsi =
  | { stato: "chiusa" }
  | { stato: "caricamento"; voce: Credential }
  | { stato: "pronta"; voce: Credential; usi: UsiCredenziale; totale: number }
  | { stato: "errore"; voce: Credential; messaggio: string };

/** Su quanti oggetti la voce è entrata e su quanti l'ultima prova è fallita: lo scrivono i giri, qui si legge. */
function EsitoProve({ esito }: { esito: { funziona: number; fallita: number } | undefined }) {
  if (!esito || (esito.funziona === 0 && esito.fallita === 0)) return <span className="text-[13px] text-muted-foreground">mai provata</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {esito.funziona > 0 && <span className={SEGNO_OK}>✓ entra su {esito.funziona.toLocaleString("it-IT")}</span>}
      {esito.fallita > 0 && <span className={SEGNO_ATTENZIONE}>▲ fallita su {esito.fallita.toLocaleString("it-IT")}</span>}
    </span>
  );
}

export default function CredentialsPage() {
  // da-vault: «Mostra password» solo per gli admin e solo con un interruttore del vault acceso.
  const eAdmin = useEAdmin();
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [caricamento, setCaricamento] = useState<Caricamento>({ fase: "caricamento" });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [statoModulo, setStatoModulo] = useState<StatoModulo>(() => statoNuovo());
  // v0.2.649: guida WinRM, aperta dal test non riuscito di una voce Windows.
  const [winrmGuideOpen, setWinrmGuideOpen] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [testCredId, setTestCredId] = useState<number | null>(null);
  const [testHost, setTestHost] = useState("");
  const [testPort, setTestPort] = useState("");
  const [finestraUsi, setFinestraUsi] = useState<FinestraUsi>({ stato: "chiusa" });
  const [eliminando, setEliminando] = useState(false);
  // Testata (01/12/2026): dove le voci entrano e dove no, e il filtro sulle voci che nessuno usa.
  const [esiti, setEsiti] = useState<EsitiCredenziali | null>(null);
  const [soloNonUsate, setSoloNonUsate] = useState(false);
  const [senzaAccessoAperto, setSenzaAccessoAperto] = useState(false);
  // Voce Windows di cui si guardano i diritti: il dettaglio sta sotto l'elenco, non in una finestra.
  const [voceDiritti, setVoceDiritti] = useState<Credential | null>(null);
  const dettaglioDiritti = useRef<HTMLDivElement>(null);

  // no-store: la GET ha una cache di 60 s, e dopo una modifica o
  // un'eliminazione l'elenco (e la colonna «Usata da») tornerebbe com'era.
  const fetchCredentials = useCallback(async () => {
    void fetchJson<EsitiCredenziali>("/api/credentials/esiti", { cache: "no-store" }).then((r) => { if (r.ok) setEsiti(r.data); });
    const esito = await fetchJson<Credential[]>("/api/credentials", { cache: "no-store" });
    if (esito.ok) {
      setCredentials(esito.data);
      setCaricamento({ fase: "pronto" });
    } else {
      setCaricamento({ fase: "errore", messaggio: esito.message });
    }
  }, []);

  useEffect(() => {
    void fetchCredentials();
  }, [fetchCredentials]);

  /** Gli usi della voce, letti al momento: la colonna può essere vecchia di qualche secondo. */
  const apriUsi = async (c: Credential) => {
    setFinestraUsi({ stato: "caricamento", voce: c });
    const esito = await fetchJson<VoceArchivio & { usi: UsiCredenziale }>(`/api/credentials/${c.id}`, { cache: "no-store" });
    if (esito.ok) {
      setFinestraUsi({ stato: "pronta", voce: c, usi: esito.data.usi, totale: esito.data.usi_totale });
    } else {
      setFinestraUsi({ stato: "errore", voce: c, messaggio: esito.message });
    }
  };

  const elimina = async (c: Credential): Promise<void> => {
    setEliminando(true);
    try {
      const esito = await fetchJson<unknown>(`/api/credentials/${c.id}`, { method: "DELETE" });
      if (esito.ok) {
        toast.success("Credenziale eliminata");
        setFinestraUsi({ stato: "chiusa" });
      } else if (esito.status === 409) {
        // Nel frattempo qualcuno l'ha messa in uso: si mostra dove.
        await apriUsi(c);
      } else {
        toast.error(`Credenziale non eliminata: ${esito.message}`);
      }
    } finally {
      setEliminando(false);
      void fetchCredentials();
    }
  };

  /** D8 = (a): una voce in uso non si elimina; «Elimina» mostra dove è usata. */
  const handleDelete = async (c: Credential) => {
    if (c.usi_totale > 0) {
      await apriUsi(c);
      return;
    }
    if (!confirm(`Eliminare la credenziale «${c.name}»?`)) return;
    await elimina(c);
  };

  const openEdit = async (c: Credential) => {
    setStatoModulo(await caricaStatoModifica(c));
    setDialogOpen(true);
  };

  const apriDiritti = (c: Credential) => {
    setVoceDiritti(c);
    // Il dettaglio compare sotto l'elenco: si porta in vista dopo il disegno.
    requestAnimationFrame(() => dettaglioDiritti.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const openCreate = () => {
    setStatoModulo(statoNuovo());
    setDialogOpen(true);
  };

  const openTestDialog = (c: Credential) => {
    setTestCredId(c.id);
    setTestHost("");
    const defaultPort = c.port ?? PORTA_PROVA[c.credential_type] ?? null;
    setTestPort(defaultPort != null ? String(defaultPort) : "");
    setTestDialogOpen(true);
  };

  const handleTest = async () => {
    if (!testCredId || !testHost.trim()) {
      toast.error("Inserisci l'indirizzo IP o hostname");
      return;
    }
    setTestingId(testCredId);
    try {
      const body: { host: string; port?: number } = { host: testHost.trim() };
      const portNum = parseInt(testPort, 10);
      if (!isNaN(portNum) && portNum > 0) body.port = portNum;
      const res = await fetch(`/api/credentials/${testCredId}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || "Test riuscito");
        setTestDialogOpen(false);
      } else {
        // v0.2.649: per credenziali windows con errori WinRM tipici, mostra
        // un'azione "Guida" che apre il dialog con i fix specifici.
        const errMsg = String(data.error || "Test fallito");
        const testedCred = credentials.find((c) => c.id === testCredId);
        const isWinrmError = testedCred?.credential_type === "windows" && /AUTH_REJECTED|TCP_TIMEOUT|KERBEROS_FAILED|KERBEROS_ONLY|401|5985/i.test(errMsg);
        if (isWinrmError) {
          toast.error(errMsg, {
            duration: 8000,
            action: {
              label: "Guida WinRM",
              onClick: () => setWinrmGuideOpen(true),
            },
          });
        } else {
          toast.error(errMsg);
        }
      }
    } catch {
      toast.error("Errore nel test");
    } finally {
      setTestingId(null);
    }
  };

  const nonUsate = credentials.filter((c) => c.usi_totale === 0).length;
  const inUso = credentials.length - nonUsate;
  const mostrate = soloNonUsate ? credentials.filter((c) => c.usi_totale === 0) : credentials;

  return (
    <div className="space-y-4">
      {/* Il nome lo dice già il menu: il titolo resta per i lettori di schermo. */}
      <h1 className="sr-only">Credenziali</h1>
      {/* Testata a parole (Riccardo, 01/12/2026, tavola di Credenziali). Prima: titolo, descrizione, «Elenco
          credenziali» e un'altra riga, la stessa cosa detta tre volte, e niente che dicesse quali voci funzionano. */}
      <div className="grid gap-3 xl:grid-cols-2">
        <RiquadroTestata titolo="Credenziali in archivio" grande={caricamento.fase === "pronto" ? `${inUso.toLocaleString("it-IT")} di ${credentials.length.toLocaleString("it-IT")} in uso` : "—"}>
          {caricamento.fase !== "pronto" ? null : nonUsate === 0 && !soloNonUsate ? (
            <span className={SEGNO_OK}>✓ Tutte servono a qualcosa</span>
          ) : (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={SEGNO_ATTENZIONE}>▲ {conta(nonUsate, "non usata da nessuno", "non usate da nessuno")}</span>
              <button type="button" className={COLLEGAMENTO_TESTATA} aria-pressed={soloNonUsate} onClick={() => setSoloNonUsate((v) => !v)}>
                {soloNonUsate ? "✕ Mostra tutte" : "Mostra solo queste ▸"}
              </button>
            </span>
          )}
        </RiquadroTestata>
        <RiquadroTestata titolo="Dove nessuna credenziale entra" grande={esiti ? conta(esiti.senzaAccessoTotale, "oggetto", "oggetti") : "—"}>
          {esiti && esiti.senzaAccessoTotale === 0 ? (
            <span className={SEGNO_OK}>✓ Dove è stata provata una credenziale, almeno una entra</span>
          ) : esiti ? (
            <span>
              <span className="text-muted-foreground">Hanno una credenziale assegnata, ma l&apos;ultima prova è fallita e nessun&apos;altra entra.</span>{" "}
              <button type="button" className={COLLEGAMENTO_TESTATA} onClick={() => setSenzaAccessoAperto(true)}>Quali ▸</button>
            </span>
          ) : null}
        </RiquadroTestata>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <p className="text-sm">
            <span className="font-semibold">{soloNonUsate ? "Solo le credenziali non usate" : conta(credentials.length, "credenziale", "credenziali")}</span>
            <span className="ml-2 text-muted-foreground">Una voce in uso non si elimina e non cambia tipo: «Usata da» dice dove serve.</span>
          </p>
          {eAdmin && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4 mr-2" />
              Nuova credenziale
            </Button>
          )}
          <CredentialFormDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            stato={statoModulo}
            opzioniTipo={CRED_TYPE_OPTIONS}
            onSaved={() => void fetchCredentials()}
          />
          <Dialog open={testDialogOpen} onOpenChange={(open) => { setTestDialogOpen(open); if (!open) setTestCredId(null); }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Prova la credenziale su un apparato</DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                Inserisci l&apos;indirizzo IP o hostname del dispositivo su cui provare le credenziali.
              </p>
              <div className="space-y-4">
                <div>
                  <Label>IP o hostname</Label>
                  <Input
                    value={testHost}
                    onChange={(e) => setTestHost(e.target.value)}
                    placeholder="es. 192.168.1.1"
                  />
                </div>
                <div>
                  <Label>Porta (opzionale)</Label>
                  <Input
                    value={testPort}
                    onChange={(e) => setTestPort(e.target.value)}
                    placeholder="SSH: 22, SNMP: 161, WinRM: 5985"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setTestDialogOpen(false)}>
                    Annulla
                  </Button>
                  <Button onClick={handleTest} disabled={!testHost.trim() || testingId !== null}>
                    {testingId ? "Prova in corso…" : "Prova"}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent>
          {caricamento.fase === "caricamento" ? (
            <p className="text-muted-foreground">Caricamento...</p>
          ) : caricamento.fase === "errore" ? (
            <LoadError what="le credenziali" message={caricamento.messaggio} onRetry={() => void fetchCredentials()} />
          ) : credentials.length === 0 ? (
            <p className="text-muted-foreground">Nessuna credenziale.{eAdmin && <> Clicca &quot;Nuova credenziale&quot; per aggiungerne una.</>}</p>
          ) : (
            <Table fissa>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Utente</TableHead>
                  <TableHead>Porta</TableHead>
                  <TableHead>Usata da</TableHead>
                  <TableHead>Esito delle prove</TableHead>
                  {eAdmin && <TableHead className="w-[360px]"><span className="sr-only">Azioni</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {mostrate.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell>{c.etichetta}</TableCell>
                    <TableCell className="text-muted-foreground">{c.ha_username ? "●●●●●●●●" : "—"}</TableCell>
                    <TableCell className={c.port != null ? "font-mono" : "text-muted-foreground"}>
                      {/* Controller e AD hanno la porta nella loro configurazione, non nella voce. */}
                      {c.port ?? (haPorta(c.credential_type) ? "standard" : "—")}
                    </TableCell>
                    <TableCell>
                      {c.usi_totale > 0 ? (
                        <button
                          type="button"
                          className="tabular-nums font-medium underline underline-offset-2"
                          onClick={() => void apriUsi(c)}
                          title="Dove è usata"
                        >
                          {c.usi_totale}
                        </button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell><EsitoProve esito={esiti?.perVoce[c.id]} /></TableCell>
                    {eAdmin && <TableCell>
                      <div className="flex gap-1.5">
                        {c.credential_type === "windows" && (
                          <Button
                            variant={voceDiritti?.id === c.id ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => apriDiritti(c)}
                            title="Cosa può fare questo account e cosa va abilitato"
                          >
                            <ShieldCheck className="h-4 w-4 mr-1" />
                            Diritti
                          </Button>
                        )}
                        {TIPI_CON_PROVA.has(c.credential_type) && (
                          <Button variant="outline" size="sm" onClick={() => openTestDialog(c)} disabled={testingId === c.id} title="Prova la credenziale su un apparato a scelta">
                            {testingId === c.id ? "…" : "Prova"}
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => void openEdit(c)}>Modifica</Button>
                        <Button variant="outline" size="sm" onClick={() => void handleDelete(c)} title={c.usi_totale > 0 ? "In uso: mostra dove" : undefined}>
                          {c.usi_totale > 0 ? "Dove è usata" : "Elimina"}
                        </Button>
                      </div>
                    </TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {voceDiritti && (
        <div ref={dettaglioDiritti} className="scroll-mt-4">
          <DirittiAccount
            key={voceDiritti.id}
            voce={{ id: voceDiritti.id, name: voceDiritti.name, etichetta: voceDiritti.etichetta }}
            onChiudi={() => setVoceDiritti(null)}
          />
        </div>
      )}

      <Dialog open={finestraUsi.stato !== "chiusa"} onOpenChange={(open) => { if (!open) setFinestraUsi({ stato: "chiusa" }); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          {finestraUsi.stato !== "chiusa" && (
            <>
              <DialogHeader>
                <DialogTitle>Dove è usata «{finestraUsi.voce.name}»</DialogTitle>
              </DialogHeader>
              {finestraUsi.stato === "caricamento" && <p className="text-muted-foreground">Caricamento...</p>}
              {finestraUsi.stato === "errore" && (
                <LoadError what="gli usi della credenziale" message={finestraUsi.messaggio} onRetry={() => void apriUsi(finestraUsi.voce)} />
              )}
              {finestraUsi.stato === "pronta" && (
                <ElencoUsi
                  usi={finestraUsi.usi}
                  totale={finestraUsi.totale}
                  eliminando={eliminando}
                  puoEliminare={eAdmin}
                  onElimina={() => void elimina(finestraUsi.voce)}
                />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* v0.2.649: guida WinRM apribile dal form credenziali (type=windows) */}
      <Dialog open={senzaAccessoAperto} onOpenChange={setSenzaAccessoAperto}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader><DialogTitle>Dove nessuna credenziale entra</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            Hanno almeno una credenziale assegnata, l&apos;ultima prova è fallita e nessun&apos;altra è riuscita. Apri la scheda per vedere quali credenziali ha e riprovarle.
          </p>
          <div className="max-h-[60vh] overflow-y-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>IP</TableHead><TableHead>Ultimo errore</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {(esiti?.senzaAccesso ?? []).map((o) => (
                  <TableRow key={`${o.tipo}:${o.id}`}>
                    <TableCell className="font-medium">{o.nome}</TableCell>
                    <TableCell className="font-mono text-[13px]">{o.ip ?? "—"}</TableCell>
                    <TableCell className="max-w-96 truncate text-[13px] text-muted-foreground" title={o.errore ?? undefined}>{o.errore?.split("\n")[0] ?? "—"}</TableCell>
                    <TableCell><Link className={COLLEGAMENTO_TESTATA} href={o.tipo === "host" ? `/hosts/${o.id}` : `/devices/${o.id}`}>Apri ▸</Link></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {esiti && esiti.senzaAccessoTotale > esiti.senzaAccesso.length && (
              <p className="mt-2 text-sm text-muted-foreground">+ altri {esiti.senzaAccessoTotale - esiti.senzaAccesso.length}</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <WinRMSetupGuideDialog open={winrmGuideOpen} onOpenChange={setWinrmGuideOpen} />
    </div>
  );
}

/** Gli usi di una voce, per tipo; con zero usi la voce si può eliminare da qui. */
function ElencoUsi({
  usi,
  totale,
  eliminando,
  puoEliminare,
  onElimina,
}: {
  usi: UsiCredenziale;
  totale: number;
  eliminando: boolean;
  puoEliminare: boolean;
  onElimina: () => void;
}) {
  if (totale === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm">{puoEliminare ? "Non è più in uso: si può eliminare." : "Non è più in uso."}</p>
        {usi.scansioniSoftware > 0 && (
          <p className="text-[13px] text-muted-foreground">
            È servita a {usi.scansioniSoftware} {usi.scansioniSoftware === 1 ? "scansione software passata" : "scansioni software passate"}: la storia resta, senza la credenziale.
          </p>
        )}
        {puoEliminare && (
          <div className="flex justify-end">
            <Button variant="destructive" onClick={onElimina} disabled={eliminando}>
              <Trash2 className="h-4 w-4 mr-2" />
              Elimina
            </Button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-4 text-sm">
      <p>Per eliminarla, o cambiarle tipo, toglila prima da qui.</p>
      {usi.apparati.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-medium">Apparati</h3>
          <ul className="space-y-0.5">
            {usi.apparati.map((a) => (
              <li key={`${a.id}-${a.come}`}>
                <Link href={`/devices/${a.id}`} className="underline underline-offset-2">{a.nome}</Link>
                <span className="text-muted-foreground"> · {a.come === "binding" ? "credenziale dell'apparato" : "campo credenziale della scheda"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {usi.reti.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-medium">Reti</h3>
          <ul className="space-y-0.5">
            {usi.reti.map((r) => (
              <li key={r.id}>
                <Link href={`/networks/${r.id}`} className="underline underline-offset-2">{r.nome}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {usi.host > 0 && (
        <p>
          <span className="font-medium">Host:</span> {usi.host} (credenziali validate o rilevate sull&apos;host)
        </p>
      )}
      {usi.controller.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-medium">Controller</h3>
          <ul className="space-y-0.5">
            {usi.controller.map((c) => (
              <li key={c.id}>{c.nome}</li>
            ))}
          </ul>
        </section>
      )}
      {usi.ad.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-medium">Active Directory</h3>
          <ul className="space-y-0.5">
            {usi.ad.map((a) => (
              <li key={`${a.id}-${a.come}`}>
                <Link href="/active-directory" className="underline underline-offset-2">{a.nome}</Link>
                <span className="text-muted-foreground"> · {a.come === "ldap" ? "account LDAP" : "WinRM e DHCP"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {usi.proxmox > 0 && (
        <p>
          <span className="font-medium">Host Proxmox:</span> {usi.proxmox}
        </p>
      )}
    </div>
  );
}
