/**
 * Scheda «Pianificate e ultime» della voce VA (30/11/2026): per ogni rete cosa è pianificato, cosa gira adesso e
 * com'è finita l'ultima scansione. Sola lettura: i dati sono quelli che la pagina ha già letto da Edge; si cambia
 * dalle schede «Nuova scansione».
 */
import { useEffect, useState } from "react";
import Link from "@/components/link";
import { fetchJson } from "@/lib/fetch-json";
import type { RigaRegistroPiani } from "@/lib/vuln/registro-piani";
import { Pannello, TesseraNumero, Vuoto } from "@/components/shared/console";
import { dataOra } from "@/lib/hosts/pulizia-testi";
import type { ReteScansione } from "@/lib/vuln/scansioni-va-regole";
import { daGuardare, parolaCopertura } from "@/lib/vuln/copertura-va";
import { Stato } from "./stato-va";

/** Lo stato come lo scrive Edge, in parole nostre; uno sconosciuto si mostra com'è. */
const ESITI: Record<string, string> = { completed: "riuscita", done: "riuscita", failed: "fallita", error: "fallita", running: "in corso", pending: "in attesa", cancelled: "annullata", stopped: "fermata" };

function adesso(r: ReteScansione) {
  if (r.sonda === "errore") return <Stato tono="avviso">▲ Edge non ha risposto</Stato>;
  if (r.attivita === "in_corso") return <Stato tono="in_corso">▶ In corso</Stato>;
  if (r.attivita === "in_coda") return <Stato tono="spento">● In coda</Stato>;
  return <span className="text-muted-foreground">—</span>;
}

/** Se la rete ha la scansione che doveva avere: lo decide IPAM, non la sonda. */
function copertura(r: ReteScansione) {
  const c = r.copertura;
  if (!c) return <span className="text-muted-foreground">—</span>;
  if (c.stato === "bloccata") return <Stato tono="errore">✕ Bloccata{r.blocco ? `: ${r.blocco.motivo}` : ""}</Stato>;
  if (c.stato === "scaduta") return <Stato tono="errore">✕ Scaduta: manca il giro del {dataOra(c.ultimoPrevisto)}</Stato>;
  if (c.stato === "fallita") return <Stato tono="avviso">▲ Ultima fallita{r.ultimaVaErrore ? `: ${r.ultimaVaErrore}` : ""}</Stato>;
  if (c.stato === "ok") return <Stato tono="ok">✓ A posto</Stato>;
  return <span className="text-muted-foreground">{parolaCopertura(c.stato)}</span>;
}

const AZIONI: Record<string, { parola: string; tono: "ok" | "avviso" | "spento" | "errore" }> = {
  creata: { parola: "● Creata", tono: "spento" },
  cambiata: { parola: "▲ Cambiata", tono: "avviso" },
  sospesa: { parola: "✕ Sospesa", tono: "errore" },
  tolta: { parola: "✕ Tolta", tono: "errore" },
  riaccesa: { parola: "✓ Riaccesa", tono: "ok" },
  sbloccata: { parola: "✓ Rete sbloccata", tono: "ok" },
};

/** Chi ha cambiato le pianificazioni e chi ha sbloccato una rete (03/12/2026): quando, chi, com'era, com'è. */
function ChiHaCambiato() {
  const [righe, setRighe] = useState<RigaRegistroPiani[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  useEffect(() => {
    void fetchJson<{ righe: RigaRegistroPiani[] }>("/api/vulnerabilities/scansioni/registro-piani").then((r) => {
      if (r.ok) setRighe(r.data.righe); else setErrore(r.message);
    });
  }, []);
  return (
    <Pannello titolo="Chi ha cambiato cosa" conteggio={righe?.length} sottotitolo="Ogni pianificazione creata, cambiata, sospesa o tolta, e ogni rete sbloccata. Parte dal 03/12/2026: i cambi di prima non ci sono." corpoClassName="p-0">
      {errore ? (
        <div className="p-3"><Stato tono="avviso">▲ {errore}</Stato></div>
      ) : !righe || righe.length === 0 ? (
        <div className="p-3"><Vuoto titolo={righe ? "Nessun cambio registrato" : "Leggo…"} testo="Qui compare chi cambia una pianificazione o sblocca una rete." /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Quando</th>
                <th className="px-3 py-2 font-medium">Rete</th>
                <th className="px-3 py-2 font-medium">Cosa</th>
                <th className="px-3 py-2 font-medium">Chi</th>
                <th className="px-3 py-2 font-medium">Prima</th>
                <th className="px-3 py-2 font-medium">Dopo</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => {
                const a = AZIONI[r.azione] ?? { parola: r.azione, tono: "spento" as const };
                return (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap">{dataOra(r.at)}</td>
                    <td className="px-3 py-2">{r.network_id != null ? <Link href={`/networks/${r.network_id}`} className="hover:underline">{r.rete}</Link> : r.rete}</td>
                    <td className="px-3 py-2"><Stato tono={a.tono}>{a.parola}</Stato></td>
                    <td className="px-3 py-2 font-semibold">{r.chi}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.prima ?? "niente"}</td>
                    <td className="px-3 py-2">{r.dopo ?? "niente"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Pannello>
  );
}

export function PianificateEUltime({ reti }: { reti: ReteScansione[] }) {
  // Prima ciò che gira, poi ciò che è pianificato, poi le altre per ultima scansione più recente.
  const peso = (r: ReteScansione) => (daGuardare(r.copertura?.stato) ? -1 : r.attivita ? 0 : r.piano ? 1 : 2);
  const ordinate = [...reti].sort((a, b) => peso(a) - peso(b) || (b.ultimaVa ?? "").localeCompare(a.ultimaVa ?? "") || a.nome.localeCompare(b.nome, "it"));
  const pianificate = reti.filter((r) => r.piano).length;
  const inCorso = reti.filter((r) => r.attivita).length;
  const mai = reti.filter((r) => r.sonda !== "errore" && !r.ultimaVa).length;
  const guasti = reti.filter((r) => daGuardare(r.copertura?.stato)).length;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <TesseraNumero titolo="Reti" valore={reti.length} />
        <TesseraNumero titolo="Bloccate, scadute o fallite" valore={guasti} />
        <TesseraNumero titolo="Pianificate" valore={pianificate} />
        <TesseraNumero titolo="In corso o in coda" valore={inCorso} />
        <TesseraNumero titolo="Mai scansionate" valore={mai} />
      </div>
      <Pannello titolo="Reti" conteggio={reti.length} sottotitolo="Pianificazione, stato di adesso e ultima scansione di ogni rete." corpoClassName="p-0">
        {reti.length === 0 ? (
          <div className="p-3"><Vuoto titolo="Nessuna rete" testo="Le reti si aggiungono dalla pagina Reti." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Rete</th>
                  <th className="px-3 py-2 font-medium">Indirizzi</th>
                  <th className="px-3 py-2 font-medium">Pianificazione</th>
                  <th className="px-3 py-2 font-medium">Adesso</th>
                  <th className="px-3 py-2 font-medium">Ultima scansione</th>
                  <th className="px-3 py-2 font-medium">Esito</th>
                  <th className="px-3 py-2 font-medium">Ultima buona</th>
                  <th className="px-3 py-2 font-medium">Prossima prevista</th>
                  <th className="px-3 py-2 font-medium">Stato</th>
                </tr>
              </thead>
              <tbody>
                {ordinate.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-3 py-2"><Link href={`/networks/${r.id}`} className="hover:underline">{r.nome}</Link></td>
                    <td className="px-3 py-2 font-mono">{r.cidr}</td>
                    <td className="px-3 py-2">{r.piano ? `${r.piano.modo === "finestra" ? "A finestra" : "A orario"}: ${r.piano.testo}` : <span className="text-muted-foreground">Nessuna</span>}</td>
                    <td className="px-3 py-2">{adesso(r)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.sonda === "errore" ? "non si sa" : r.ultimaVa ? dataOra(r.ultimaVa) : "mai"}</td>
                    <td className="px-3 py-2">{r.ultimaVaStato ? ESITI[r.ultimaVaStato.toLowerCase()] ?? r.ultimaVaStato : "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.copertura?.ultimaBuona ? `${dataOra(r.copertura.ultimaBuona)} · ${r.copertura.giorniDallaBuona} g fa` : "mai"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.copertura?.prossimoPrevisto ? dataOra(r.copertura.prossimoPrevisto) : "—"}</td>
                    <td className="px-3 py-2">{copertura(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Pannello>
      <ChiHaCambiato />
    </>
  );
}
