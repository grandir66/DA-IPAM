/**
 * Valori riservati, dati per la pagina (10/12/2026, passo S9): `mostra_recenti` conta SOLO i «Mostra» riusciti dell'utente
 * nella finestra (gli stessi che decidono il limite), `ultima_accensione` dice da quando e da chi.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/riservati-pagina.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { dbTraffico } from "@/lib/traffico/lettura";
import { MOSTRA_MASSIMI, riepilogoPagina } from "@/lib/traffico/riservati";

const T = "TRAFFRIS1210PAG";
after(() => { closeTenantDb(T); deleteTenantDatabase(T); closeHubDb(); });

test("riepilogoPagina: conta i «Mostra» riusciti dell'utente nella finestra, non gli altri", async () => {
  await withTenant(T, async () => {
    const d = dbTraffico();
    assert.deepEqual(riepilogoPagina(d, 7), { mostra_recenti: 0, mostra_massimo: MOSTRA_MASSIMI, ultima_accensione: null });
    const ins = d.prepare(`INSERT INTO traffico_riservati_richieste (quando, azione, utente_id, utente_nome, motivo, esito, tipo, client, server, porta, impronta, errore)
      VALUES (datetime('now', ?), ?, ?, ?, 'motivo di prova', ?, '', '', '', 0, '', '')`);
    ins.run("-1 hours", "accensione", 3, "uno@example.test", "riuscita");
    ins.run("-30 minutes", "accensione", 4, "due@example.test", "riuscita");
    ins.run("-5 minutes", "mostra", 7, "me@example.test", "riuscita");
    ins.run("-2 minutes", "mostra", 7, "me@example.test", "riuscita");
    ins.run("-1 minutes", "mostra", 7, "me@example.test", "fallita");   // fallita: non conta
    ins.run("-1 minutes", "mostra", 8, "altro@example.test", "riuscita"); // un altro utente
    ins.run("-20 minutes", "mostra", 7, "me@example.test", "riuscita");  // fuori finestra
    const r = riepilogoPagina(d, 7);
    assert.equal(r.mostra_recenti, 2);
    assert.equal(r.ultima_accensione?.utente_nome, "due@example.test");
    assert.equal(riepilogoPagina(d, 8).mostra_recenti, 1);
  });
});
