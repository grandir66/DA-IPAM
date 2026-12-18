"use client";

/**
 * Tasto destro su una cella di «Agenti» (Riccardo, 17/12/2026, tavola approvata, oggetti 1-5): installa quel modulo
 * su quel computer, oppure dice perché non si può; apre il registro dell'ultimo tentativo. Le regole stanno in
 * `lib/agenti/menu-installa.ts`; il server rifà i suoi controlli (amministratore, credenziale verificata).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HostActionModal, type HostActionOperation } from "@/components/patch/host-action-modal";
import type { UltimaOperazione, Voce } from "@/lib/agenti/menu-installa";

export function MenuCella({ hostId, hostLabel, ip, agente, voce, ultima, children }: {
  hostId: number;
  /** Indirizzo su cui provare la credenziale chiesta dal menu. */
  ip: string;
  hostLabel: string;
  agente: string;
  voce: Voce;
  ultima: UltimaOperazione | null;
  children: ReactNode;
}) {
  const [aperto, setAperto] = useState(false);
  const [occupato, setOccupato] = useState(false);
  const [ops, setOps] = useState<HostActionOperation[]>([]);
  const [titolo, setTitolo] = useState("");
  const dentro = useRef<HTMLSpanElement>(null);
  // Credenziale chiesta quando manca un accesso verificato (Riccardo, 18/12/2026): una dell'archivio o una nuova.
  const [chiede, setChiede] = useState(false);
  const [voci, setVoci] = useState<Array<{ id: number; name: string; credential_type: string }>>([]);
  const [scelta, setScelta] = useState<string>("nuova");
  const [nuova, setNuova] = useState({ utente: "", segreto: "" });
  const [errore, setErrore] = useState<string | null>(null);
  const tipo = voce.si ? voce.serveAccesso : undefined;

  async function apriRichiesta() {
    setChiede(true);
    setErrore(null);
    const r = await fetch("/api/credentials", { cache: "no-store" });
    const tutte = (await r.json().catch(() => [])) as Array<{ id: number; name: string; credential_type: string }>;
    const adatte = Array.isArray(tutte) ? tutte.filter((v) => v.credential_type === tipo || (tipo === "windows" && v.credential_type === "ad")) : [];
    setVoci(adatte);
    setScelta(adatte[0] ? String(adatte[0].id) : "nuova");
  }

  /** Crea la voce se nuova, la prova su questo computer (la prova la registra come verificata), poi installa. */
  async function provaEInstalla() {
    setOccupato(true);
    setErrore(null);
    try {
      let id = Number(scelta);
      if (scelta === "nuova") {
        if (!nuova.utente.trim() || !nuova.segreto) throw new Error("Scrivi utente e password");
        const c = await fetch("/api/credentials", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: `${tipo === "ssh" ? "SSH" : "Windows"} ${hostLabel}`, credential_type: tipo, auth_method: "password", username: nuova.utente.trim(), password: nuova.segreto }) });
        const cd = (await c.json().catch(() => null)) as { id?: number; error?: string } | null;
        if (!c.ok || typeof cd?.id !== "number") throw new Error(cd?.error ?? "Credenziale non salvata");
        id = cd.id;
      }
      const t = await fetch(`/api/credentials/${id}/test`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ host: ip }) });
      const td = (await t.json().catch(() => null)) as { success?: boolean; error?: string } | null;
      if (!td?.success) throw new Error(`La credenziale non entra in ${hostLabel}: ${td?.error ?? `HTTP ${t.status}`}`);
      setNuova({ utente: "", segreto: "" });
      setChiede(false);
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Prova non riuscita");
      setOccupato(false);
      return;
    }
    setOccupato(false);
    await installa();
  }
  const router = useRouter();

  useEffect(() => {
    if (!aperto) return;
    const chiudi = (e: Event) => { if (!dentro.current?.contains(e.target as Node)) { setAperto(false); setChiede(false); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAperto(false); };
    document.addEventListener("mousedown", chiudi);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", chiudi); document.removeEventListener("keydown", esc); };
  }, [aperto]);

  async function installa() {
    if (!voce.si) return;
    setOccupato(true);
    try {
      const r = await fetch(voce.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(voce.corpo) });
      const d = (await r.json().catch(() => null)) as { operationId?: number; accodati?: number; error?: string } | null;
      if (!r.ok) throw new Error(d?.error ?? `HTTP ${r.status}`);
      setAperto(false);
      if (typeof d?.operationId === "number") {
        setTitolo(`Installa ${agente} — ${hostLabel}`);
        setOps([{ operationId: d.operationId, hostId, hostLabel }]);
      } else {
        toast.success(`${agente} su ${hostLabel}: in coda`);
        router.refresh();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Installazione non partita");
    } finally {
      setOccupato(false);
    }
  }

  function registro() {
    if (!ultima) return;
    setAperto(false);
    setTitolo(`Ultimo tentativo di ${agente} — ${hostLabel}`);
    setOps([{ operationId: ultima.id, hostId, hostLabel }]);
  }

  const riga = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px]";
  return (
    <span ref={dentro} className="relative inline-block" onContextMenu={(e) => { e.preventDefault(); setAperto(true); }} title="Tasto destro: installa o vedi l'ultimo tentativo">
      {children}
      {aperto && (
        <span role="menu" className="absolute left-0 top-full z-30 mt-1 block w-80 rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
          <span className="block px-2 py-1 text-[13px] text-muted-foreground">{agente} su {hostLabel}{voce.si ? ` · via ${voce.via === "winrm" ? "WinRM" : "SSH"}` : ""}</span>
          {voce.si ? (
            chiede ? (
              <span className="block space-y-1.5 px-2 py-1.5 text-[13px]">
                <span className="block text-muted-foreground">Nessun accesso {tipo === "ssh" ? "SSH" : "Windows"} verificato: IPAM prova la credenziale su {hostLabel} ({ip}) e, se entra, installa.</span>
                <select value={scelta} onChange={(e) => setScelta(e.target.value)} aria-label="Credenziale" className="w-full rounded border bg-card px-2 py-1">
                  {voci.map((v) => <option key={v.id} value={String(v.id)}>{v.name}</option>)}
                  <option value="nuova">Nuova credenziale…</option>
                </select>
                {scelta === "nuova" && (
                  <>
                    <input value={nuova.utente} onChange={(e) => setNuova({ ...nuova, utente: e.target.value })} placeholder={tipo === "ssh" ? "root" : "DOMINIO\\utente"} aria-label="Utente" autoComplete="off" className="w-full rounded border bg-card px-2 py-1" />
                    <input type="password" value={nuova.segreto} onChange={(e) => setNuova({ ...nuova, segreto: e.target.value })} placeholder="Password" aria-label="Password" autoComplete="new-password" className="w-full rounded border bg-card px-2 py-1" />
                  </>
                )}
                {errore && <span role="alert" className="block font-medium text-red-700 dark:text-red-300">✕ {errore}</span>}
                <span className="flex gap-2">
                  <button type="button" disabled={occupato} onClick={provaEInstalla} className="rounded-md border border-primary bg-primary px-3 py-1 font-semibold text-primary-foreground disabled:opacity-60">{occupato ? "Prova in corso…" : "Prova e installa"}</button>
                  <button type="button" onClick={() => setChiede(false)} className="rounded-md border px-3 py-1 hover:bg-muted">Annulla</button>
                </span>
              </span>
            ) : (
              <button type="button" role="menuitem" disabled={occupato} onClick={voce.serveAccesso ? apriRichiesta : installa} className={`${riga} font-medium hover:bg-muted disabled:opacity-60`}>
                ⬇ {occupato ? "Avvio…" : `Installa ${agente}`}{voce.serveAccesso && <span className="ml-auto text-[12px] font-normal text-muted-foreground">chiede la credenziale</span>}
              </button>
            )
          ) : (
            <span className={`${riga} text-muted-foreground`}>✕ {voce.motivo}</span>
          )}
          {ultima && (
            <button type="button" role="menuitem" onClick={registro} className={`${riga} hover:bg-muted`}>
              ☰ Ultimo tentativo ({ultima.stato})
            </button>
          )}
          <a role="menuitem" href={`/hosts/${hostId}`} className={`${riga} hover:bg-muted`}>↗ Apri la scheda</a>
        </span>
      )}
      {ops.length > 0 && <HostActionModal open onClose={() => { setOps([]); router.refresh(); }} title={titolo} operations={ops} />}
    </span>
  );
}
