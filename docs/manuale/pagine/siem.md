---
percorso: /siem
titolo: SIEM — gli eventi di Wazuh per area, legati agli host di IPAM
versione: 0.9.1532
aggiornata: 2026-12-08
---

## A cosa serve

È la console degli eventi che **Wazuh** raccoglie dai sistemi del cliente: server, PC, firewall, Microsoft 365,
backup, rete. Gli eventi sono divisi per **area** e legati agli host di IPAM. È **sola lettura**: regole, agenti e
risposte automatiche si gestiscono su Wazuh.

**Gli eventi dei nostri sistemi non ci sono**: quelli che partono dall'appliance IPAM, dallo Scanner-Edge o dai loro
account di servizio (gli stessi che Sicurezza riconosce come nostri; se ne aggiungono a mano nelle impostazioni di
Sicurezza). Non si contano nei numeri, nelle anomalie e nelle aree, e non compaiono negli elenchi.

Gli allarmi da prendere in carico, uno per uno, stanno in [Alert sicurezza](pagine/security-alerts.md). Qui si guarda
l'insieme: cosa è normale e cosa no.

## Il periodo

In alto si sceglie **24 ore**, **7 giorni** o **30 giorni**. Vale per i numeri e per le tessere delle aree; le anomalie
guardano sempre le ultime 24 ore. **Allarmi ›** apre [Alert sicurezza](pagine/security-alerts.md).

## Anomalie

In cima alla pagina, sei misure confrontate col solito: logon falliti, accessi riusciti, accessi fuori orario, VPN cadute o fallite,
collegamenti NetBird e allarmi critici del firewall (senza quelli di routine). Per ognuna si vedono le ultime 24 ore, il solito (la mediana dei
14 giorni prima, alla stessa ora) e l'andamento. Una misura è **anomala** quando arriva almeno al triplo del solito:
è segnata e va guardata; altrimenti porta «✓ nella norma».

Accanto, **Accessi sbagliati da sorgenti nuove**: gli IP e gli account con logon falliti nelle ultime 24 ore che nei
14 giorni prima non si erano mai visti. Se non si possono calcolare, la pagina dice «Anomalie non calcolate» e perché.

## I numeri

- **Allarmi da guardare**: gli allarmi aperti di sempre, senza quelli sulla salute degli agent e delle nostre sonde.
  Il clic apre Alert sicurezza.
- **Eventi notevoli**: gli eventi di livello 10 o più nel periodo, sul totale degli eventi. Non contano gli allarmi
  di routine del firewall (falsificazione d'indirizzo, DNS non corrispondente, versione SSL, protocolli ALPN, NTP
  rifiutato, e il riassunto «Active attack» che Wazuh ne ricava), che Wazuh marca critici tutti, né i logout e i login dell'utente di servizio `domarc` sugli apparati di
  rete: restano visibili nelle aree Firewall e Rete.
- **Agenti attivi**: quanti agenti Wazuh rispondono, su quanti ce ne sono, con l'avviso ✕ se qualcuno è scollegato.
  Il clic apre l'area Agenti.
- **CVE critiche**: le vulnerabilità critiche viste dagli agenti. Il clic apre l'area Vulnerabilità.
- **Aree con dati**: quante aree hanno ricevuto eventi. Un'area si accende da sola quando i suoi eventi arrivano.

## Le aree

Una tessera per area, con le sue voci e i conti del periodo. **Apri l'area →** porta alla sua pagina (vedi
[SIEM, un'area](pagine/siem-area.md)). Un'area senza eventi mostra **Cosa serve per collegarla →**: o il sistema non
manda log a Wazuh, o non è collegato.

Le aree: Agenti, Vulnerabilità, Attività dei computer, Sicurezza, NDR ed EDR, Accessi, VPN, File server, Microsoft 365, Posta, Backup, Applicativi,
Firewall, Rete.
