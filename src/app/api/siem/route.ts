/**
 * GET /api/siem?vista=… — i dati delle pagine «SIEM» (05/12/2026, tavola `docs/proposte/2026-12-05-tavola-siem-wazuh.html`;
 * Riccardo: «creiamo un frontend utile senza passare da wazuh»). Sola lettura, per chiunque sia entrato; il cliente è
 * quello della sessione.
 *
 * Viste: `panoramica` (`periodo` = 24h | 7g | 30g), `area` (`id`, `voce`, `periodo`, `livello`, `cerca`, `pagina`),
 * `agenti`, `cve` (`modo` = programmi | cve, `gravita` = Critical,High…, `cerca`, `agente`, `cvss`, `pagina`).
 * Wazuh spento o senza indexer → 404 con il motivo (la pagina lo dice, non mostra zeri finti).
 */
import { collectSelfIdentity } from "@/lib/integrations/self-identity";
import { clausoleNostri } from "@/lib/siem/nostri";
import { clausolaPostaAltrui, dominiEsva } from "@/lib/siem/posta";
import { NextResponse } from "next/server";
import { dimenticaMemoriaBreve, inMemoria, memoriaBreve } from "@/lib/memoria-breve";
import { chiaveMenuSiem } from "@/lib/siem/menu";
import { getCurrentTenantCode } from "@/lib/db-tenant";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { createWazuhIndexerClient } from "@/lib/integrations/wazuh-indexer-api";
import { tenantDb } from "@/lib/integrations/wazuh-alerts-db";
import { AREE_SIEM, LIVELLO_NOTEVOLE, areaPerId, esclusiDi, filtroDi, gruppiDi, periodoPerId } from "@/lib/siem/aree";
import { SIGNIFICATO_TIPI } from "@/lib/siem/stormshield";
import { clausolaNascosti, corpoEventiArea, dettaglioEvento, corpoPanoramica, leggiEventi, leggiPanoramica, type EventoSiem } from "@/lib/siem/indexer";
import { corpoAttivita, corpoProcesso, INDICE_SYSMON, leggiProcesso, leggiRisposta, TIPI, type Attivita } from "@/lib/siem/sysmon";
import { aggiornaSysmon, computerSysmon } from "@/lib/siem/sysmon-visto";
import { corpoAnomalie, leggiAnomalie } from "@/lib/siem/anomalie";
import { agentiSiem, allarmiAperti, cveFiltrate, GRAVITA_CVE, hostPerAgente, hostPerIp, riepilogoCve, type GravitaCve } from "@/lib/siem/dati";

function sinceOre(ore: number): string {
  return new Date(Date.now() - ore * 3_600_000).toISOString();
}

export async function GET(request: Request) {
  const session = await requireAuth();
  if (isAuthError(session)) return session;
  const q = new URL(request.url).searchParams;
  const vista = q.get("vista") ?? "panoramica";
  return withTenantFromSession(async () => {
    const cfg = getWazuhConfig();
    if (!cfg.enabled) {
      return NextResponse.json({ error: "Wazuh non è collegato per questo cliente: si collega da Impostazioni → Moduli → Wazuh." }, { status: 404 });
    }
    const db = tenantDb();
    const indexer = cfg.indexerUrl
      ? createWazuhIndexerClient({ url: cfg.indexerUrl, username: cfg.indexerUsername, password: cfg.indexerPassword, verifyTls: cfg.indexerVerifyTls })
      : null;

    // Il menu (09/12): solo la memoria riempita dal preriscaldamento, nessuna lettura dell'indexer.
    if (vista === "menu") return NextResponse.json({ vuote: inMemoria<string[] | null>(chiaveMenuSiem(getCurrentTenantCode() ?? "")) ?? null });

    if (vista === "agenti") return NextResponse.json(agentiSiem(db));

    if (vista === "cve") {
      const gravita = (q.get("gravita") ?? "Critical,High").split(",").filter((g): g is GravitaCve => (GRAVITA_CVE as readonly string[]).includes(g));
      const agente = q.get("agente");
      const filtro = {
        vista: q.get("modo") === "cve" ? ("cve" as const) : ("programmi" as const),
        gravita,
        cerca: (q.get("cerca") ?? "").slice(0, 100),
        agente: agente && /^\d{1,6}$/.test(agente) ? agente : null,
        cvssMin: Math.min(10, Math.max(0, Number(q.get("cvss") ?? "0") || 0)),
        pagina: Math.max(0, Math.min(1000, Number(q.get("pagina") ?? "0") || 0)),
      };
      return NextResponse.json({ riepilogo: riepilogoCve(db), filtro, ...cveFiltrate(db, filtro) });
    }

    const periodo = periodoPerId(q.get("periodo"));
    const dalle = sinceOre(periodo.ore);
    // Gli eventi che partono da IPAM e dall'Edge non si mostrano (07/12/2026): stessa identità delle sonde di Sicurezza.
    // Fuori anche la posta ESVA degli altri clienti (07/12: «Sì, per dominio»).
    const nostri = [...clausoleNostri(collectSelfIdentity(db)), clausolaPostaAltrui(dominiEsva(db))];

    if (vista === "panoramica") {
      // I due conti sul database (agenti con le loro CVE, riepilogo delle vulnerabilità) leggono tutta `wazuh_vuln`:
      // 1,7 s a processo fermo sull'hub 533 (07/12/2026). Cambiano solo con la sincronizzazione: si tengono 2 minuti.
      const cliente = getCurrentTenantCode() ?? "";
      const { riepilogo: agenti } = await memoriaBreve(`siem-agenti:${cliente}`, 120_000, () => agentiSiem(db));
      const cve = await memoriaBreve(`siem-cve:${cliente}`, 120_000, () => riepilogoCve(db));
      const base = { periodo: periodo.id, aree: AREE_SIEM.map(({ id, nome, descrizione, fonte, voci }) => ({ id, nome, descrizione, fonte, voci: voci.map(({ id: v, nome: n }) => ({ id: v, nome: n })) })), agenti, cve, allarmiAperti: allarmiAperti(db) };
      if (!indexer) return NextResponse.json({ ...base, eventi: null, erroreEventi: "Indexer di Wazuh non configurato: si mostrano solo agenti e vulnerabilità." });
      // Anomalie (06/12): sempre ultime 24 ore contro i 14 giorni prima, qualunque sia il periodo scelto. Una lettura
      // fallita non toglie il resto della pagina.
      // Le due letture dell'indexer (1,9 s sull'hub 533) si tengono un minuto per cliente e periodo (07/12/2026): chi
      // riapre la pagina la trova subito, e si rileggono a risposta mandata. Un errore non si tiene.
      const chiavePanoramica = `siem-panoramica:${getCurrentTenantCode() ?? ""}:${periodo.id}`;
      const { ora, pan, ano } = await memoriaBreve(chiavePanoramica, 60_000, async () => {
        const ora = new Date();
        const da = sinceOre(periodo.ore);
        const [pan, ano] = await Promise.allSettled([indexer.aggregaAlert(corpoPanoramica(da, periodo.intervallo, nostri)), indexer.aggregaAlert(corpoAnomalie(ora, nostri))]);
        if (pan.status === "rejected" || ano.status === "rejected") setTimeout(() => dimenticaMemoriaBreve(chiavePanoramica), 0);
        return { ora, pan, ano };
      });
      const motivo = (r: PromiseRejectedResult) => `Indexer di Wazuh non letto: ${r.reason instanceof Error ? r.reason.message : "errore"}`;
      const anomalie = ano.status === "fulfilled" ? leggiAnomalie(ano.value, ora) : null;
      const erroreAnomalie = ano.status === "rejected" ? motivo(ano) : undefined;
      if (pan.status === "rejected") return NextResponse.json({ ...base, eventi: null, erroreEventi: motivo(pan), anomalie, erroreAnomalie });
      return NextResponse.json({ ...base, eventi: leggiPanoramica(pan.value), anomalie, erroreAnomalie });
    }

    // «Attività dei computer» (17/12/2026): gli eventi di Sysmon, dal loro indice. `host` è il computer di IPAM.
    if (vista === "attivita" || vista === "processo") {
      if (!indexer) return NextResponse.json({ error: "Indexer di Wazuh non configurato: gli eventi non si possono leggere." }, { status: 404 });
      const perAgente = hostPerAgente(db);
      const conHost = (a: Attivita) => ({ ...a, host: perAgente.get(a.agenteId) ?? null });
      try {
        if (vista === "processo") {
          const agente = q.get("agente") ?? "", processo = q.get("processo") ?? "";
          if (!/^\d{1,6}$/.test(agente) || !/^\{[\w-]{1,60}\}$/.test(processo)) return NextResponse.json({ error: "programma non indicato" }, { status: 400 });
          return NextResponse.json({ righe: leggiProcesso(await indexer.cercaIndice(INDICE_SYSMON, corpoProcesso(agente, processo, sinceOre(30 * 24)))).map(conHost) });
        }
        await aggiornaSysmon(db);
        const computer = computerSysmon(db);
        const scelto = computer.find((c) => String(c.hostId ?? c.agenti[0]) === q.get("computer"));
        const tipo = TIPI.find((t) => t.id === q.get("tipo"))?.id ?? "programmi";
        const pagina = Number(q.get("pagina") ?? "0") || 0;
        const r = leggiRisposta(await indexer.cercaIndice(INDICE_SYSMON, corpoAttivita({ dalle, tipo, agenti: scelto?.agenti ?? null, cerca: (q.get("cerca") ?? "").slice(0, 100), pagina })));
        return NextResponse.json({ periodo: periodo.id, tipo, computer: computer.map(({ hostId, nome, agenti, in24h }) => ({ id: String(hostId ?? agenti[0]), nome, in24h })), conti: r.conti, righe: r.righe.map(conHost) });
      } catch (e) {
        return NextResponse.json({ error: `Indexer di Wazuh non letto: ${e instanceof Error ? e.message : "errore"}` }, { status: 502 });
      }
    }

    if (vista === "area") {
      const area = areaPerId(q.get("id") ?? "");
      if (!area || area.fonte !== "eventi") return NextResponse.json({ error: "area sconosciuta" }, { status: 400 });
      if (!indexer) return NextResponse.json({ error: "Indexer di Wazuh non configurato: gli eventi non si possono leggere." }, { status: 404 });
      const voce = q.get("voce");
      const livello = Math.max(0, Math.min(16, Number(q.get("livello") ?? "0") || 0));
      try {
        const r = leggiEventi(await indexer.aggregaAlert(corpoEventiArea({ gruppi: gruppiDi(area, voce), escludiGruppi: esclusiDi(area, voce), dalle, livelloMin: livello, cerca: (q.get("cerca") ?? "").slice(0, 200), pagina: Number(q.get("pagina") ?? "0") || 0, nascondi: q.get("tutti") === "1" ? null : clausolaNascosti(area), nostri, voci: area.voci, passo: periodo.intervallo, soglia: area.soglia, filtroVoce: filtroDi(area, voce), importanti: area.importanti?.filtro ?? null, tipiStormshield: area.voci.some((v) => v.tessera), tunnelSdwan: area.voci.some((v) => v.id === "pa-tunnel") })));
        const perAgente = hostPerAgente(db);
        const perIp = hostPerIp(db, [...r.eventi, ...r.importanti.eventi].map((e) => e.ip).filter((x): x is string => !!x));
        const conHost = <E extends EventoSiem>(e: E) => ({ ...e, host: (e.ip ? perIp.get(e.ip) : undefined) ?? (e.agenteId ? perAgente.get(e.agenteId) : undefined) ?? null });
        const eventi = r.eventi.map(conHost);
        const importanti = { n: r.importanti.n, soglia: area.importanti ? null : (area.soglia ?? LIVELLO_NOTEVOLE), testo: area.importanti?.testo ?? null, eventi: r.importanti.eventi.map(conHost) };
        const messaggi = r.messaggi.map((m) => ({ ...m, significato: SIGNIFICATO_TIPI[m.tipo] ?? null }));
        return NextResponse.json({ periodo: periodo.id, area: { id: area.id, nome: area.nome, descrizione: area.descrizione, voci: area.voci.map(({ id, nome, tessera }) => ({ id, nome, ...(tessera ? { tessera } : {}) })), nascosti: area.nascosti?.nome ?? null }, voce, livello, ...r, eventi, importanti, messaggi });
      } catch (e) {
        return NextResponse.json({ error: `Indexer di Wazuh non letto: ${e instanceof Error ? e.message : "errore"}` }, { status: 502 });
      }
    }

    // Dettaglio di un evento al clic sulla riga (10/12/2026): il testo ricevuto da Wazuh e i campi del decoder, che la
    // tabella non mostra (Palo Alto: «critical event.» per tutti, il testo vero stava solo qui).
    if (vista === "evento") {
      const id = (q.get("id") ?? "").slice(0, 200);
      if (!id) return NextResponse.json({ error: "id mancante" }, { status: 400 });
      if (!indexer) return NextResponse.json({ error: "Indexer di Wazuh non configurato." }, { status: 404 });
      try {
        const r = await indexer.aggregaAlert({ size: 1, query: { ids: { values: [id] } }, _source: ["timestamp", "full_log", "rule.id", "rule.level", "rule.description", "rule.groups", "agent.name", "location", "decoder.name", "data"] });
        const doc = ((r.hits as { hits?: Array<{ _source?: Record<string, unknown> }> } | undefined)?.hits ?? [])[0]?._source;
        if (!doc) return NextResponse.json({ error: "Evento non trovato: forse l'indice è già stato ruotato." }, { status: 404 });
        return NextResponse.json(dettaglioEvento(doc));
      } catch (e) {
        return NextResponse.json({ error: `Indexer di Wazuh non letto: ${e instanceof Error ? e.message : "errore"}` }, { status: 502 });
      }
    }

    return NextResponse.json({ error: "vista sconosciuta" }, { status: 400 });
  });
}
