/**
 * La presenza MeshCentral degli host di una vista, chiesta dal browser. `host-status` legge al più 1000 host per volta: si
 * chiede a blocchi fino in fondo. Fino al 26/12/2026 si chiedevano solo i primi 1000 e dal 1001° in poi gli host risultavano
 * «senza agente» anche con l'agente installato.
 */
export type MeshPresence = { present: boolean; nodeId?: string; conn?: number; syncedAt?: string } | null;

export const HOST_PER_RICHIESTA = 1000;

/** Un blocco che non risponde solleva: chi chiama tiene la mappa di prima, non «nessun agente». */
export async function leggiPresenzaMesh(
  ids: number[], chiedi: (url: string, init: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
): Promise<{ senzaAgente: boolean; mappa: Map<number, MeshPresence> }> {
  const mappa = new Map<number, MeshPresence>();
  let senzaAgente = false;
  for (let i = 0; i < ids.length; i += HOST_PER_RICHIESTA) {
    const blocco = ids.slice(i, i + HOST_PER_RICHIESTA);
    const r = await chiedi("/api/integrations/meshcentral/host-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ host_ids: blocco }),
    });
    if (!r.ok) throw new Error(`host-status: HTTP ${r.status}`);
    const j = (await r.json()) as { statuses?: Record<string, { mesh: MeshPresence } | null>; senzaAgente?: boolean };
    senzaAgente = j.senzaAgente === true;
    for (const id of blocco) mappa.set(id, j.statuses?.[id]?.mesh ?? null);
  }
  return { senzaAgente, mappa };
}
