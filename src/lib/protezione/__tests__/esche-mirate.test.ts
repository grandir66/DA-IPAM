/**
 * Esche mirate sulle vulnerabilità recenti (Riccardo, 13/12/2026: NemesIIS, PHP e Java «dell'ultimo periodo»).
 * Si prova solo il riconoscimento della FORMA della richiesta: nessun codice d'attacco, né qui né nel servizio.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { tentativoDaEvento } from "../tentativi";

type Segno = (p: string, r: { prima: string; testa: string; corpo: string; lungo: number; http2: boolean }) => string | undefined;
const carica = async () => (await import(path.join(process.cwd(), "scripts/esche/da-ipam-esche.mjs"))) as { segnoRichiesta: Segno; DIALOGHI: Record<string, unknown>; ESCHE: Record<string, unknown> };
const r = (prima: string, testa = "", corpo = "", lungo = 0, http2 = false) => ({ prima, testa: `${prima}\r\n${testa}`, corpo, lungo, http2 });

test("IIS: percorso lungo = NemesIIS, HTTP/2 = IIS2Bleed, /owa = Exchange, richiesta normale = niente", async () => {
  const { segnoRichiesta } = await carica();
  assert.match(segnoRichiesta("iis", r(`GET /${"a".repeat(280)} HTTP/1.1`, "Host: x\r\n")) ?? "", /NemesIIS.*senza User-Agent/);
  assert.match(segnoRichiesta("iis", r("PRI * HTTP/2.0", "", "", 0, true)) ?? "", /IIS2Bleed/);
  assert.match(segnoRichiesta("iis", r("GET /owa/auth/logon.aspx HTTP/1.1")) ?? "", /OWA/);
  assert.equal(segnoRichiesta("iis", r("GET / HTTP/1.1", "Host: x\r\nUser-Agent: curl\r\n")), undefined);
});

test("PHP e Java: corpo enorme = PHP2Shell, Base64 lunghissimo = Java4Shell", async () => {
  const { segnoRichiesta } = await carica();
  assert.match(segnoRichiesta("php", r("POST /index.php HTTP/1.1", "Content-Length: 5000000\r\n", "", 5_000_000)) ?? "", /PHP2Shell/);
  assert.equal(segnoRichiesta("php", r("GET /index.php?id=3 HTTP/1.1")), undefined);
  assert.match(segnoRichiesta("java", r("POST /api HTTP/1.1", "", "QUFB".repeat(200))) ?? "", /Java4Shell/);
  assert.equal(segnoRichiesta("java", r("GET / HTTP/1.1")), undefined);
});

test("il sito finto risponde come IIS e scrive il segno; il segno arriva nei tentativi", async () => {
  const { DIALOGHI } = await carica();
  const d = DIALOGHI.iis as { apri: () => { stato: unknown }; ricevi: (s: unknown, b: Buffer) => { manda?: string; segno?: string } };
  const esito = d.ricevi(d.apri().stato, Buffer.from(`GET /${"b".repeat(260)} HTTP/1.1\r\nHost: x\r\n\r\n`));
  assert.match(esito.manda ?? "", /Server: Microsoft-IIS\/10\.0/);
  assert.match(esito.segno ?? "", /NemesIIS/);
  const t = tentativoDaEvento(JSON.stringify({ il: "2026-12-13T10:00:00.000Z", esca: "iis", porta: 8088, indirizzo: "192.0.2.9", segno: esito.segno }));
  assert.match(t?.cosa ?? "", /^esca iis: NemesIIS/);
});
