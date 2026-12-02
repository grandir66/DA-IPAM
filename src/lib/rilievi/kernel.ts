/**
 * Un kernel Linux installato ma non avviato (Riccardo, 02/12/2026: «kernel di Linux, che casomai non sono attivi, sono
 * presenti senza essere stati rimossi e vengono visualizzati come se fossero un disastro»).
 *
 * Un pacchetto del kernel porta la versione nel nome (`linux-image-6.8.0-117-generic`); l'agente Wazuh dice quale
 * kernel gira (`wazuh_os.release`, per esempio `6.8.0-147-generic`). Se le due versioni sono diverse, quel pacchetto è
 * un kernel rimasto sul disco: le sue CVE si chiudono togliendolo, non sono un server esposto. Modulo puro.
 */
const PACCHETTO_KERNEL = /^(?:linux-(?:image|headers|modules|modules-extra|tools)(?:-unsigned)?|pve-kernel|proxmox-kernel)-/i;
/** `6.8.0-147`, `6.1.0-18`, `6.8.12-4`: la parte della versione che nome del pacchetto e kernel avviato hanno in comune. */
const VERSIONE_KERNEL = /\d+\.\d+\.\d+-\d+/;

/**
 * Vero solo quando si sa: il pacchetto è un kernel con la versione nel nome, il kernel avviato è noto, e sono diversi.
 * In ogni altro caso (pacchetto senza versione nel nome, host senza agente, kernel avviato ignoto) è falso: nel dubbio
 * la CVE resta fra quelle da sistemare.
 */
/** Il pacchetto è un kernel Linux con la versione nel nome (l'unico caso in cui si può dire se gira). */
export function ePacchettoKernel(etichettaPacchetto: string | null | undefined): boolean {
  const nome = (etichettaPacchetto ?? "").trim().split(/\s+/)[0] ?? "";
  return PACCHETTO_KERNEL.test(nome) && VERSIONE_KERNEL.test(nome.replace(PACCHETTO_KERNEL, ""));
}

export function kernelNonAvviato(etichettaPacchetto: string | null | undefined, kernelAvviato: string | null | undefined): boolean {
  const nome = (etichettaPacchetto ?? "").trim().split(/\s+/)[0] ?? "";
  if (!PACCHETTO_KERNEL.test(nome)) return false;
  const delPacchetto = VERSIONE_KERNEL.exec(nome.replace(PACCHETTO_KERNEL, ""))?.[0];
  const avviato = VERSIONE_KERNEL.exec(kernelAvviato ?? "")?.[0];
  return !!delPacchetto && !!avviato && delPacchetto !== avviato;
}
