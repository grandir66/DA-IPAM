/**
 * L'account di Active Directory appartiene al computer, non a un suo indirizzo (Riccardo, 16/12/2026). Un computer ha più
 * righe in `hosts` (Wi-Fi, cavo, dock, VPN): `ad_computer_host` le elenca tutte, `ad_computers.host_id` è la principale.
 * Le scrive solo `ricollegaAccountAd` (collegamenti.ts). Qui stanno i pezzi di SQL per leggerle.
 */

/** Tutte le coppie (ad_id, host_id), da usare come tabella. */
export const AD_RIGHE = `(SELECT id AS ad_id, host_id FROM ad_computers WHERE host_id IS NOT NULL
  UNION SELECT ad_computer_id, host_id FROM ad_computer_host)`;

/** Gli id degli account del computer a cui appartiene l'host (un parametro solo, o un'espressione). */
export const adDiHost = (host = "?"): string => `(SELECT ad_id FROM ${AD_RIGHE} WHERE host_id = ${host})`;
