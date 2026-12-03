/**
 * Chi ha fatto la richiesta in corso, per i registri («chi ha cambiato cosa»). Lo mette `withTenantFromSession`
 * dalla sessione, lo legge chi scrive un registro: così un salvataggio lascia l'autore senza che ogni funzione
 * in mezzo se lo passi di mano. Fuori da una richiesta (job, avvio) non c'è nessuno: «sistema».
 */
import { AsyncLocalStorage } from "node:async_hooks";

const contesto = new AsyncLocalStorage<string>();

export function conAutore<T>(nome: string, fn: () => T): T {
  return contesto.run(nome, fn);
}

export function autoreCorrente(): string {
  return contesto.getStore() ?? "sistema";
}
