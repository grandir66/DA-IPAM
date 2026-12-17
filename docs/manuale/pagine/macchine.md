---
percorso: /macchine
titolo: Hypervisor — quali macchine virtuali ci sono e su quale hypervisor
versione: 0.9.1598
aggiornata: 2026-12-16
---

## A cosa serve

Dove: menu **Rete › Apparati › Hypervisor**.

Un riquadro per ogni hypervisor (Proxmox, VMware ESXi, Windows con Hyper-V) e dentro le sue macchine virtuali e i
container LXC, con l'indirizzo e cosa fanno. I nodi dello stesso cluster Proxmox stanno in una cornice sola.

## Un vCenter

La strada corta: **+ Aggiungi hypervisor** in questa pagina. Una pagina sola: si sceglie vCenter, ESXi o Proxmox, si scrivono indirizzo, utente e password, **Collegati** prova rete, certificato e login (per un certificato autofirmato si conferma l'impronta con **È lui, fidati**), poi **Crea e leggi**. Quello che segue è la strada lunga, dalla scheda.

Un vCenter si legge come un apparato: marca **VMware**, tipologia prodotto **vCenter Server**. Nella sua scheda, tab
**Gestione › Credenziali**, gli si assegna **una** credenziale di tipo API (un utente del vCenter di sola lettura). Se il
certificato è autofirmato, nello stesso riquadro **Impronta del certificato**: **Leggi l'impronta** (solo la stretta di
mano TLS, nessun login), si confronta col certificato del vCenter, poi **Conferma questa impronta**. Senza impronta IPAM
verifica la catena del certificato e un autofirmato non si legge. Se il certificato cambia, la lettura si ferma finché non
si conferma l'impronta nuova. Poi lo si legge con **Aggiorna**. IPAM legge tutti gli host ESXi, le loro macchine
virtuali, i datastore, i cluster e gli switch distribuiti, senza cambiare niente. Lo stesso riquadro vale per un host ESXi
letto direttamente.

- Ogni **cluster** del vCenter è una cornice, ogni host fuori cluster ha il suo riquadro.
- Un host già in IPAM si riconosce dall'indirizzo, poi dal nome. Un host che IPAM non conosce resta nel riquadro col suo
  nome, ma **non** si crea un apparato da solo.
- Un host letto **sia** diretto **sia** dal vCenter compare una volta, con la lettura più recente; le macchine non si
  contano due volte.
- La scheda del vCenter mostra tutti gli host e tutte le macchine in un elenco.

- **Riquadri in alto**: macchine accese sul totale, hypervisor letti sul totale, macchine da guardare.
- **Accese / Tutte / Da guardare** e la ricerca per nome, indirizzo o VLAN filtrano i riquadri.
- **Raggruppa**: per hypervisor, per VLAN o per funzione.
- **▶** accesa, **■** spenta. Le spente stanno raccolte in fondo al nodo: «apri» le mostra.
- **Esporta**: l'elenco in CSV.

## Da guardare

Bordo tratteggiato e **▲**, col motivo:

- **senza agente**: l'hypervisor non sa che indirizzo ha la macchina;
- **rete isolata**: il suo indirizzo non sta in nessuna subnet di IPAM, quindi nessuna scansione ci arriva;
- **da abbinare**: IPAM non sa quale apparato è.

Le macchine spente non finiscono mai qui. Un hypervisor riconosciuto ma non letto ha un riquadro suo, col motivo.

## Una macchina

Un clic apre a destra dove sta, indirizzo, VLAN, CPU, RAM, dischi, cosa fa e **Se si ferma**: quante altre macchine
accese stanno sullo stesso nodo e quali servizi del catalogo NIS2 toccano.

- **Apri la scheda** e **Trova nella Mappa** portano all'apparato abbinato.
- **Abbina** (solo amministratori): si cerca l'apparato giusto e lo si sceglie. La scelta a mano vince su quella automatica
  e si può togliere.

IPAM abbina da solo per indirizzo, poi per scheda di rete, poi per nome, e solo se il risultato è uno. **≈** vuol dire
che l'indirizzo viene dall'abbinamento: l'hypervisor non l'ha dato.

## Cosa non si legge

- **Hyper-V** dà solo nome e stato: CPU, RAM, dischi e indirizzo risultano «non letto».
- **Proxmox**: CPU in uso e «accesa da» compaiono solo se il nodo è letto anche dalla raccolta dettagliata.
- **vCenter**: il nome del cluster non compare ancora sulla cornice; prestazioni storiche, allarmi e spostamenti delle
  macchine nel tempo non si leggono.
- I container Docker e Podman non si leggono ancora.

La pagina mostra ciò che IPAM ha già letto: non si collega agli hypervisor. La data della lettura è nel pannello a destra.
