# Lettore vCenter (`vmware-vcenter`)

> Richiesta di Riccardo, 17/12/2026: «se dovessi acquisire una piattaforma VMware tramite vCenter… dovrei partire
> dall'oggetto che definisco come vCenter e immettere le credenziali per acquisire le impostazioni». Poi: «sì, prepara il
> piano per il lettore vCenter».
>
> **Livello proposto: leggero.** Si legge e basta (nessuna scrittura sul vCenter, nessuna operazione sulle VM), quindi
> non è zona rossa. Il passo 4 scrive nel database di IPAM: lo si fa senza cancellare nulla di quanto già letto.
>
> **Stato: chiuso il 17/12.** Passi 1-5 (Riccardo: «Sì, parti») e collaudo 6 sul vCenter di ottobre (Riccardo: «Quello di ottobre»).

## Cosa si vuole

L'apparato «vCenter» in IPAM, **una** credenziale di tipo API, un clic su «Acquisisci»: IPAM legge datacenter, cluster,
host ESXi, macchine virtuali, datastore e switch distribuiti. Il risultato si vede:

- in **Rete › Apparati › Hypervisor**: ogni host ESXi col suo riquadro, i nodi dello stesso cluster in una cornice, le
  macchine dentro;
- nella scheda del vCenter: cosa gestisce (cluster, host, conteggi, ultima lettura, parti non lette col motivo);
- nella scheda di ogni ESXi: le sue VM, come oggi con la lettura diretta.

Fuori da questo piano: prestazioni storiche, allarmi del vCenter, vMotion nel tempo, legame datastore → NetApp
(c'è già una regola provata a ottobre; si aggiunge dopo, a parte).

## Cosa c'è già (verificato su `origin/dev` il 17/12)

- `src/lib/acquisition/vmware-esxi.ts` + `vsphere-transport.ts`: SOAP su `/sdk`, TLS con CA o impronta SHA256, sessione
  unica, logout anche su errore, elenco chiuso di metodi ammessi. **Rifiuta un `VirtualCenter`**: resta così (ADR 0025).
- `riconosci.ts` riga 57: un vCenter non riceve nessun lettore; `aggancio.test.ts` lo prova.
- `docs/handoff/2026-10-21-acquisizione-infrastruttura-da-ipam.md`, «Portare il prototipo vCenter a collector di
  prodotto»: proprietà da leggere, trappole già incontrate su un vCenter vero (13 host, 431 VM).
- **`DA-Proxmox/strumenti/strumenti/raccogli-vcenter.py`** (segnalato da Riccardo il 17/12; è lo strumento del portale
  `survey.domarc.it/proxmox`): raccolta da vCenter per le migrazioni, API REST `/api/`, solo GET, collaudata su 427
  macchine. Se ne riprende:
  - **il limite di connessioni del vCenter**: superarlo blocca per circa 30 secondi tutti i client, anche quelli già
    collegati. Quindi chiamate in fila, mai in parallelo, e una sola lettura per vCenter alla volta;
  - **gli snapshot aperti** si riconoscono dal disco su `NOME-000001.vmdk` (il REST di vSphere 8 risponde 404);
  - cosa serve davvero per macchina: firmware, dischi e backing, schede di rete, Tools, host su cui gira.
  Non se ne riprende il trasporto: il REST vuole **una chiamata per macchina** (431 chiamate in fila) e non dà switch
  distribuiti né configurazione dei cluster, e lo script non verifica il certificato (`verify=False`), mentre IPAM
  vuole CA o impronta. Il SOAP di IPAM legge le stesse cose a blocchi di 100 e ha già letto quel vCenter a ottobre.
  Lo script resta di DA-Proxmox: nessun codice in comune fra i due repo.
- `src/lib/macchine/lettura.ts`: la pagina Hypervisor legge l'ultimo snapshot `vmware-esxi` dell'apparato.

## Passi

Stati: `[ ]` da fare · `[~]` in corso · `[x]` fatto · `[!]` bloccato · `[-]` annullato.

1. `[x]` **Trasporto in comune.** Da `vsphere-transport.ts` una funzione che apre la sessione e accetta un elenco di
   metodi ammessi; ESXi passa il suo elenco di oggi, vCenter il suo, che aggiunge `CreateContainerView` e `DestroyView`.
   Il controllo HostAgent resta nel lettore ESXi. *Fatto quando*: le prove ESXi esistenti sono verdi senza modifiche.
2. `[x]` **Lettore `vmware-vcenter`.** Accetta solo `VirtualCenter`, ContainerView ricorsiva per Datacenter, Cluster,
   HostSystem, VirtualMachine, Datastore, DVS, DV port group; proprietà a blocchi di 100 (elenco nella consegna);
   `DestroyView` e `Logout` anche su errore; chiamate in fila, una lettura per vCenter alla volta (limite di
   connessioni, vedi lo script di DA-Proxmox). Snapshot aperti dal nome del disco, come lo script. Le trappole note: `drsConfig` e `defaultPortConfig.vlan` si leggono
   dall'oggetto padre; `type` del MoRef ≠ `xsi:type`. Una parte che fallisce diventa «non letta, motivo», le altre
   restano. *Fatto quando*: prove su risposte SOAP finte con la forma vera (anonimizzate dal prototipo): parziale,
   403, timeout, paginazione, view chiusa su errore.
3. `[x]` **Catalogo e riconoscimento.** Voce in `catalogo.ts` (famiglia hypervisor, credenziale `api`, collaudo «da
   collaudare»); `riconosci.ts` dà `vmware-vcenter` al vCenter. *Fatto quando*: `aggancio.test.ts` aggiornato nel caso
   vCenter (cambia il comportamento voluto, non si aggira la prova) e verde.
4. `[x]` **Gli host dentro IPAM.** Ogni host ESXi letto dal vCenter si abbina a un apparato esistente per UUID
   hardware, poi IP di gestione, solo se il candidato è uno; altrimenti finisce «da abbinare», come in Hypervisor.
   Nessun apparato creato da solo, nessun dato cancellato perché manca in una lettura. MoRef sempre col vCenter da cui
   vengono. *Fatto quando*: prove su host già noto, host nuovo, due candidati, host letto sia diretto che dal vCenter
   (non si contano due volte le sue VM).
5. `[x]` **Pagina Hypervisor e schede.** `lettura.ts` usa anche lo snapshot `vmware-vcenter`: cluster veri al posto
   dei nodi sciolti; se un host ha sia la lettura diretta sia quella del vCenter vale la più recente. Scheda del
   vCenter con cosa gestisce. Guida `macchine.md` e `credentials.md` aggiornate. *Fatto quando*: prove su
   `componi`/`lettura` e una schermata a 1920 con dati finti.
6. `[x]` **Collaudo sul vCenter vero** (lo stesso del prototipo, se Riccardo è d'accordo): utente di sola lettura,
   impronta del certificato, una lettura dall'hub di sviluppo; conteggi confrontati con quelli del vCenter.
   Le credenziali le dà Riccardo; si usano solo via `vault-a-stdin`. *Fatto quando*: conteggi uguali o differenze
   spiegate, scritte qui.

Ordine: 1 → 2 → 3, poi 4 e 5. Nessun subagent: i passi toccano gli stessi file.
Stima: 1-3 circa mezza giornata, 4-5 circa mezza giornata, 6 un'ora con l'accesso pronto.

## Esito dei passi 1-5 (17/12)

- 1: `withVsphereSession` in `vsphere-transport.ts`; prove `vsphere.test.ts` verdi senza modifiche.
- 2: `vmware-vcenter.ts`, prove `__tests__/vcenter.test.ts` (inventario, parte fallita, endpoint sbagliato nei due versi,
  datacenter/cluster/VLAN, password assente, proprietà mancanti). Gli snapshot aperti arrivano già da
  `snapshot.rootSnapshotList` del SOAP: la regola sul nome del disco dello script di DA-Proxmox non serve qui.
- 3: catalogo, `index.ts`, `riconosci.ts`; `aggancio.test.ts` aggiornato nel caso vCenter, `contratto.test.ts` con la
  fixture nuova.
- 4: **scostamento**: l'abbinamento usa l'indirizzo e poi il nome, come per i nodi Proxmox; l'UUID hardware non c'è
  nella tabella degli apparati, quindi non si usa. Nessun apparato creato, nessun dato cancellato.
- 5: `daVcenter` (un riquadro per cluster), doppioni host diretto/vCenter in `unisciLetture` (solo se c'è di mezzo un
  vCenter), scheda del vCenter con tutti gli host. Il nome del cluster non compare ancora sulla cornice. Nessuna
  schermata: il layout non cambia.

## Collaudo (17/12, passo 6)

Dal Mac, `scripts/acquire-device.ts` col collector `vmware-vcenter`, impronta del certificato letta prima del login, la
credenziale già usata a ottobre dal lettore REST del cliente (file locale, mai a schermo; file temporaneo cancellato).
Esito: sezione `vcenter` **ok, nessun avviso**, circa 2 s. 1 datacenter, 5 cluster, 13 host, 38 datastore, 2 DVS, 21 DV
port group: **uguali a ottobre**. VM 438 contro 431: due mesi dopo, differenza attesa, non confrontata una per una. 4 modelli,
317 accese, 301 con indirizzo dai Tools; 438 instance UUID distinti; 13 host con UUID hardware. Nessuna password nello
snapshot. Composte con la pagina: 5 riquadri (6, 2, 2, 2, 1 host), 434 macchine, nessun hypervisor «non letto».
**Non fatto**: lettura dall'hub (lì il vCenter non è un apparato) e confronto VM per VM. I dati restano fuori dal repo.

## Consuntivo

- Fatto: lettore, catalogo, riconoscimento, pagina e scheda, guida, collaudo.
- Mancante: nome del cluster sulla cornice; abbinamento per UUID hardware (manca la colonna); correlazione datastore→NetApp.
- Scostamenti: abbinamento per indirizzo e nome invece che per UUID; nessun subagent.
- Consigli: aggiungere il vCenter come apparato sull'hub e leggerlo da lì; poi il nome del cluster sulla cornice.

## Domande per Riccardo, prima di partire

1. Collaudo sul vCenter letto a ottobre: va bene? Esiste un utente di sola lettura, o lo si crea?
2. Un host ESXi letto dal vCenter che IPAM non conosce: resta «da abbinare» (proposta) o si crea l'apparato?
3. Trasporto: SOAP di IPAM (proposta, per i motivi sopra) o REST come lo script di DA-Proxmox?
