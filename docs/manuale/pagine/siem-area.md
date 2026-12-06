---
percorso: /siem/[area]
titolo: SIEM, un'area — gli eventi di un tipo, con filtri ed elenco
versione: 0.9.1489
aggiornata: 2026-12-06
---

## A cosa serve

È la pagina di **un'area** del [SIEM](pagine/siem.md): per esempio Accessi, VPN, Microsoft 365, Firewall. Si apre
dalla tessera dell'area nella Panoramica (**Apri l'area →**) o dal menu SIEM. È sola lettura.

## Le aree di eventi

Valgono per tutte le aree tranne Agenti e Vulnerabilità.

- In alto si sceglie il periodo: **24 ore**, **7 giorni** (di serie) o **30 giorni**.
- **Tutta l'area** o una delle **voci** (per esempio in Accessi: Riusciti, Falliti, Fuori orario, Fine settimana, Amministratori)
  filtrano l'elenco. Con la ricerca e il livello minimo (7, 10 o 12) si restringe ancora.
- **Regole più frequenti** e **Agenti con più eventi** dicono da dove viene il grosso degli eventi.
- **Eventi**: l'elenco, dal più recente, a pagine da 100: quando, livello, evento, host di IPAM, IP, utente e oggetto.

Alcune aree nascondono di serie gli eventi di routine. In VPN, per esempio, le rinegoziazioni dei tunnel IPsec sono
nascoste e restano visibili le cadute e i fallimenti. La casella **Mostra anche le …** li fa ricomparire.

Se la pagina dice «Nessun evento», Wazuh non ha ricevuto eventi di quell'area nel periodo: o il sistema non manda log,
o non è collegato. «Eventi non aggiornati» vuol dire che l'indexer di Wazuh non ha risposto: restano gli ultimi letti.

## Agenti

In alto i filtri **Tutti**, **Scollegati**, **Senza host**, **Versione vecchia**, **Mai collegati**, ognuno col suo
numero, e la ricerca per nome, IP, host o sistema. Gli agenti Wazuh del cliente, uno per riga: stato, nome dell'agente, host di IPAM a cui è legato, sistema, versione,
ultimo contatto, allarmi aperti e CVE critiche e alte.

## Vulnerabilità

Le CVE viste dagli agenti Wazuh. Di serie si vedono **solo critiche e alte, raggruppate per programma**: aggiornare un
programma chiude tutte le sue CVE. I pulsanti in alto passano da **Per programma** a **Per CVE**, accendono o spengono le gravità
(**Critiche**, **Alte**, **Medie**, **Basse**) e scelgono il CVSS minimo (**Ogni CVSS**, **CVSS 7+**, **CVSS 9+**). Un clic
su un programma mostra le sue CVE.
