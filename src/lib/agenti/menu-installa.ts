/**
 * Menu col tasto destro sulle celle di «Agenti» (Riccardo, 17/12/2026, tavola approvata): installa UN modulo su UN
 * computer, con WinRM su Windows e SSH su Linux e macOS, solo con una credenziale già verificata su quel computer.
 * Qui le regole (pure) e le letture; il menu sta in `app/(dashboard)/agenti/menu-cella.tsx`.
 */
import type { Database } from "better-sqlite3";
import { hostConCredenzialeWinrmDb } from "@/lib/patch/credentials";
import type { IdAgente } from "./copertura";

type Famiglia = "windows" | "linux" | "macos";

/** Come si installa: la rotta e il corpo, oppure perché non si può da qui. */
export type Voce =
  | { si: true; via: "winrm" | "ssh"; url: string; corpo: Record<string, unknown>; coda?: boolean; serveAccesso?: "windows" | "ssh" }
  | { si: false; motivo: string };

const WINDOWS: Partial<Record<IdAgente, { url: string; coda?: boolean }>> = {
  wazuh: { url: "/api/patch/install-wazuh" },
  sysmon: { url: "/api/agenti/sysmon", coda: true },
  glpi: { url: "/api/patch/install-glpi-agent-choco" },
  choco: { url: "/api/patch/bootstrap" },
  mesh: { url: "/api/patch/install-meshagent-choco" },
};
const SSH: Partial<Record<IdAgente, "wazuh" | "glpi" | "mesh">> = { wazuh: "wazuh", glpi: "glpi", mesh: "mesh" };

export function vocePer(agente: IdAgente, famiglia: Famiglia | null, hostId: number, accesso: { winrm: boolean; ssh: boolean }): Voce {
  if (agente === "eset") return { si: false, motivo: "ESET si installa dalla sua console: non ancora da IPAM" };
  if (agente === "ad") return { si: false, motivo: "l'ingresso nel dominio si fa sul computer" };
  if (!famiglia) return { si: false, motivo: "sistema non letto: IPAM non sa come entrare" };
  if (famiglia === "windows") {
    const w = WINDOWS[agente];
    if (!w) return { si: false, motivo: "IPAM non sa installarlo su Windows" };
    // Senza accesso verificato il menu chiede la credenziale, la prova e poi installa (Riccardo, 18/12/2026).
    // Sysmon passa dalla sua coda, che sceglie da sé chi è pronto: lì la credenziale va prima verificata a parte.
    if (!accesso.winrm && w.coda) return { si: false, motivo: "manca un accesso Windows verificato su questo computer" };
    return { si: true, via: "winrm", url: w.url, corpo: w.coda ? { hostIds: [hostId] } : { hostId }, coda: w.coda, ...(accesso.winrm ? {} : { serveAccesso: "windows" as const }) };
  }
  const s = SSH[agente];
  if (!s) return { si: false, motivo: `IPAM non sa installarlo su ${famiglia === "macos" ? "macOS" : "Linux"}` };
  return { si: true, via: "ssh", url: "/api/patch/install-linux-ssh", corpo: { hostId, agent: s, platform: famiglia }, ...(accesso.ssh ? {} : { serveAccesso: "ssh" as const }) };
}

/** Computer con una credenziale verificata: WinRM (stessa regola della colonna «Accesso») e SSH. */
export function leggiAccessi(db: Database): { winrm: Set<number>; ssh: Set<number> } {
  const ssh = new Set(
    (db.prepare("SELECT DISTINCT host_id FROM host_credentials WHERE protocol_type = 'ssh' AND validated = 1").all() as Array<{ host_id: number }>).map((r) => r.host_id),
  );
  return { winrm: hostConCredenzialeWinrmDb(db, { soloVerificate: true }), ssh };
}

const PACCHETTI: Partial<Record<IdAgente, string[]>> = {
  wazuh: ["wazuh-agent"],
  sysmon: ["sysmon"],
  glpi: ["domarc-glpi-agent", "glpi-agent"],
  mesh: ["domarc-meshagent", "meshagent"],
};

export type UltimaOperazione = { id: number; stato: string; quando: string | null };

/** L'ultimo tentativo per computer e agente, chiave `hostId:agente`: il menu ne apre il registro. */
export function ultimeOperazioni(db: Database): Map<string, UltimaOperazione> {
  const righe = db
    .prepare("SELECT id, host_id, package_id, action, status, COALESCE(finished_at, started_at) AS quando FROM patch_operations WHERE action IN ('install', 'bootstrap') ORDER BY id")
    .all() as Array<{ id: number; host_id: number; package_id: string | null; action: string; status: string; quando: string | null }>;
  const fuori = new Map<string, UltimaOperazione>();
  for (const r of righe) {
    const agente = r.action === "bootstrap" ? "choco" : (Object.entries(PACCHETTI).find(([, p]) => p?.includes(r.package_id ?? ""))?.[0] ?? null);
    if (agente) fuori.set(`${r.host_id}:${agente}`, { id: r.id, stato: r.status, quando: r.quando });
  }
  return fuori;
}
