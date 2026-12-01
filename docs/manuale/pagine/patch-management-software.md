---
percorso: /patch-management/software
titolo: Aggiornamenti, per programma — i programmi installati e quanti computer li hanno
versione: 0.9.1440
aggiornata: 2026-12-01
---

## A cosa serve

Elenca i **programmi installati** sui computer Windows, uno per riga e per versione, con quanti computer li hanno,
quante CVE portano e se si possono aggiornare da DA-IPAM. Serve a ragionare per programma: si apre un programma e lo
si aggiorna su tutti i computer insieme.

Si arriva dalla scheda **Per programma** in cima ad **Applicativi › Aggiornamenti**; le altre schede sono
[Per computer](pagine/patch-management.md), [Per CVE](pagine/patch-management-cve.md) e
[Operazioni fatte](pagine/patch-management-history.md). Fino al 01/12/2026 era la scheda «Software» dentro la
Panoramica. Le parti che si ripetono in tutte le pagine sono nelle [parti comuni dell'interfaccia](../INTERFACCIA.md).

## La riga dei comandi

- Quanti programmi ci sono nella pagina caricata.
- `icona:search` **Cerca il nome del programma…**: filtra mentre scrivi, su tutti i programmi.
- **Solo con CVE**: solo i programmi con vulnerabilità note.
- **Solo quelli che si aggiornano da qui**: solo i programmi che hanno un pacchetto Chocolatey.
- `tasto:refresh` **Aggiorna**: ricarica l'elenco.

## L'elenco

| Colonna | Che cosa dice |
|---|---|
| **Programma** | Il nome; un clic apre il [dettaglio del programma](pagine/patch-management-software-softwarekey.md). |
| **Versione** | La versione installata. |
| **Produttore** | Chi lo produce. |
| **Computer** | Su quanti computer è installato. |
| **CVE** | Quante vulnerabilità note porta; il trattino se nessuna. |
| **Pacchetto Chocolatey** | Il pacchetto che lo aggiorna, o **— non trovato**. |
| **Si aggiorna da qui** | **✓ sì** se DA-IPAM lo può aggiornare, **— no** se no. |

**Precedente** e **Successiva** cambiano pagina.

## Come si fa

- **Aggiornare Chrome su tutti i PC**: cerca «chrome», apri il programma e aggiornalo da lì.
- **Trovare cosa si può chiudere subito**: spunta **Solo con CVE** e **Solo quelli che si aggiornano da qui**.
- **Un programma non ha il pacchetto**: in [Per computer](pagine/patch-management.md), `tasto:sparkles` **Ricalcola le
  CVE**; se manca ancora, si fissa a mano nel
  [dettaglio del programma](pagine/patch-management-software-softwarekey.md).

## Da dove arrivano i dati

Dagli elenchi dei programmi dei computer Windows (scansione dei programmi di DA-IPAM e agente Wazuh), raccolti per
nome e versione.

## Se la pagina è vuota

**Nessun programma in elenco**: nessun computer Windows ha ancora un elenco dei programmi. Con filtri accesi, toglili.
