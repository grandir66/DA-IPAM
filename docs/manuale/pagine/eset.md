---
percorso: /eset, /eset/incidenti, /eset/vulnerabilita, /eset/patch, /eset/macchine
titolo: Endpoint Security — quello che ESET vede sulle postazioni del cliente
versione: 0.9.1465
aggiornata: 2026-12-03
---

## A cosa serve

Mostra quello che **ESET**, l'antivirus delle postazioni, sa del cliente: incidenti e rilevamenti, vulnerabilità dei
programmi, patch mancanti o fallite, e quali macchine sono protette.

È **sola lettura**. Chiudere un incidente, applicare una patch o cambiare una politica si fa dalla console ESET.

La voce «Endpoint Security» è nel menu solo se il modulo ESET è acceso per il cliente. Ha cinque pagine:
**Panoramica**, **Incidenti e rilevamenti**, **Vulnerabilità**, **Patch**, **Macchine**.

## Da dove arrivano i dati {#dati}

IPAM non parla con ESET: legge la copia che gli passa **DA-Link** e ne tiene lo storico, un giorno alla volta. Dove un
numero non si sa (modulo di ESET spento, nessuna lettura riuscita) la pagina lo dice a parole e non mostra uno zero.

## Panoramica {#panoramica}

In cima i riquadri di «Cosa guardare adesso»: incidenti aperti, vulnerabilità, patch mancanti e le macchine per cui
ESET segnala attenzione richiesta. Ogni riquadro porta alla sua pagina.

Sotto, «Andamento nel tempo»: una fotografia al giorno tenuta in IPAM. Un giorno senza lettura riuscita resta vuoto,
non vale zero; il grafico si disegna dal secondo giorno registrato.

## Incidenti e rilevamenti {#incidenti}

Gli incidenti di ESET e i rilevamenti degli ultimi 90 giorni, dal più recente. Si filtra per gravità e si cerca per
nome, macchina, indirizzo o utente. Un clic sulla riga apre il dettaglio; quello completo sta nella console ESET.

## Vulnerabilità {#vulnerabilita}

Le vulnerabilità per programma, dalle più diffuse. I filtri mostrano solo le alte e critiche, quelle sfruttate
(elenco KEV) o quelle senza patch. Un clic sul programma apre le CVE e le macchine.

Le trova il **patch management di ESET**: se non è attivo sul cliente la pagina lo dice, e le vulnerabilità non si
sanno (non sono zero).

## Patch {#patch}

Le patch mancanti, prima quelle di sicurezza e poi le più diffuse, e quelle che ESET ha provato ad applicare negli
ultimi 30 giorni senza riuscirci. Un clic sulla riga mostra le macchine. Si applicano dalla console ESET.

## Macchine {#macchine}

Le macchine viste da ESET, con stato della protezione, ultimo contatto e ultima scansione; i filtri mostrano quelle
con problemi o che non si sentono da 7 giorni.

In fondo, «Host senza ESET»: postazioni, portatili, server e macchine virtuali che IPAM vede in rete e a cui non è
agganciata nessuna macchina ESET. Se una di queste ha ESET, va abbinata a mano in Findings.
