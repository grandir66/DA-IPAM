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

export function MenuCella({ hostId, hostLabel, agente, voce, ultima, children }: {
  hostId: number;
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
  const router = useRouter();

  useEffect(() => {
    if (!aperto) return;
    const chiudi = (e: Event) => { if (!dentro.current?.contains(e.target as Node)) setAperto(false); };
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
        <span role="menu" className="absolute left-0 top-full z-30 mt-1 block w-72 rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
          <span className="block px-2 py-1 text-[13px] text-muted-foreground">{agente} su {hostLabel}{voce.si ? ` · via ${voce.via === "winrm" ? "WinRM" : "SSH"}` : ""}</span>
          {voce.si ? (
            <button type="button" role="menuitem" disabled={occupato} onClick={installa} className={`${riga} font-medium hover:bg-muted disabled:opacity-60`}>
              ⬇ {occupato ? "Avvio…" : `Installa ${agente}`}
            </button>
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
