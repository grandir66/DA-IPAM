---
percorso: /siem/[area]
titolo: SIEM, un'area — gli eventi di un tipo, con filtri ed elenco
versione: 0.9.1612
aggiornata: 2026-12-17
---

## A cosa serve

È la pagina di **un'area** del [SIEM](pagine/siem.md): per esempio Accessi, VPN, Microsoft 365, Firewall. Si apre
dalla tessera dell'area nella Panoramica (**Apri l'area →**) o dal menu SIEM. È sola lettura.

## Le aree di eventi

Valgono per tutte le aree tranne Agenti, Vulnerabilità e Attività dei computer.

- In alto si sceglie il periodo: **24 ore**, **7 giorni** (di serie) o **30 giorni**.
- **Tutta l'area** o una delle **voci** (per esempio in Accessi: Riusciti, Falliti, Fuori orario, Fine settimana, Amministratori)
  filtrano l'elenco. Con la ricerca e il livello minimo (7, 10 o 12) si restringe ancora.
- **Eventi**: l'elenco, dal più recente, a pagine da 100: quando, livello, evento, host di IPAM, IP, utente e oggetto.
  Non ci sono gli eventi che partono da IPAM e dall'Edge. Dove l'evento non si lega a un host, la colonna Host dice chi
  l'ha mandato (l'apparato per i syslog, la sonda LECS, ESET).

Di fianco all'elenco:

- **Rilievi importanti**: gli ultimi eventi dalla soglia dell'area in su, col numero totale. **Vedi tutti** filtra
  l'elenco su quel livello.
- **Andamento per tipo**: una riga per voce dell'area, con l'andamento e il totale. Un clic mostra solo quel tipo.
- **Agenti con più eventi** e **Regole più frequenti** dicono da dove viene il grosso degli eventi; un clic cerca quello.

Nell'area **NDR ed EDR** (sonde di rete LECS e antivirus ESET) le voci sono rilevamenti, casi, anomalie, reti OT, stato
delle sonde, ESET e altri NDR; i rilievi importanti partono dal livello 7.

Nell'area **Posta** il gateway antispam ESVA filtra la posta di più clienti: si vedono solo gli eventi dei domini ESVA
di questo cliente, e senza domini non se ne vede nessuno.

Alcune aree nascondono di serie gli eventi di routine. In VPN, per esempio, le rinegoziazioni dei tunnel IPsec sono
nascoste e restano visibili le cadute e i fallimenti. La casella **Mostra anche le …** li fa ricomparire.

Se la pagina dice «Nessun evento», Wazuh non ha ricevuto eventi di quell'area nel periodo: o il sistema non manda log,
o non è collegato. «Eventi non aggiornati» vuol dire che l'indexer di Wazuh non ha risposto: restano gli ultimi letti.

## Agenti

In alto i filtri **Tutti**, **Scollegati**, **Senza host**, **Versione vecchia**, **Mai collegati**, ognuno col suo
numero, e la ricerca per nome, IP, host o sistema. Gli agenti Wazuh del cliente, uno per riga: stato, nome dell'agente, host di IPAM a cui è legato, sistema, versione,
ultimo contatto, allarmi aperti e CVE critiche e alte.

## Attività dei computer

Cosa hanno fatto i Windows su cui c'è Sysmon (si installa da [Agenti](pagine/agenti.md)). Gli eventi restano 30 giorni.

- **Programmi avviati**, **Connessioni**, **Nomi cercati**, **Avvio automatico**: un tipo alla volta, col numero di eventi.
- Si sceglie il computer e il periodo (di serie 24 ore). La ricerca guarda programma, comando, utente, nome e indirizzo.
- **▲ da guardare** segna i comandi che un utente di solito non dà: PowerShell con un comando in codice, un documento di Office che apre un interprete di comandi, la cancellazione delle copie di Windows. È un segnale da leggere, non un verdetto.
- Un clic su una riga mostra il comando intero, cosa ha fatto quel programma dopo l'avvio e il collegamento alla scheda del computer.

I siti aperti dal browser non sono fra le connessioni, perché sarebbero la gran parte: si trovano in **Nomi cercati**.

## Vulnerabilità

Le CVE viste dagli agenti Wazuh. Di serie si vedono **solo critiche e alte, raggruppate per programma**: aggiornare un
programma chiude tutte le sue CVE. I pulsanti in alto passano da **Per programma** a **Per CVE**, accendono o spengono le gravità
(**Critiche**, **Alte**, **Medie**, **Basse**) e scelgono il CVSS minimo (**Ogni CVSS**, **CVSS 7+**, **CVSS 9+**). Un clic
su un programma mostra le sue CVE.
