---
percorso: /vulnerabilities
titolo: Findings — cosa c'è da sistemare, un aggiornamento per riga
versione: 0.9.1532
aggiornata: 2026-12-08
---

## A cosa serve

Raccoglie **tutti i rilievi di sicurezza** trovati sulle reti dell'istanza, qualunque sia lo strumento che li ha
visti: le prove di DA-IPAM e della sonda (IPAM / Nety), le scansioni di vulnerabilità dell'Edge, Wazuh ed ESET. Un
rilievo è una CVE, un certificato scaduto, un servizio in chiaro, un allarme del trunk.

La pagina si apre su **Cosa aggiornare**: una riga per cosa da fare, non una riga per CVE. Un programma con migliaia
di CVE è una riga sola, qualunque versione sia installata, perché si chiude con un aggiornamento solo. Da qui si
decide cosa sistemare prima e si tiene traccia di cosa è già stato preso in carico.

Si arriva da **Sicurezza › Findings** nel menu. Compaiono solo i rilievi **critici, alti e medi** visti da una
scansione negli ultimi 30 giorni: i bassi, gli informativi e gli host non scansionati di recente restano fuori (lo
ricorda la riga sotto l'elenco). Ricerca, filtri, tabelle e pagine funzionano come altrove: vedi le
[parti comuni dell'interfaccia](../INTERFACCIA.md).

## Le viste {#viste}

In cima c'è una fila sola: cinque modi di guardare lo stesso dato e, staccata, una vista a parte.

- **Cosa aggiornare**: una riga per programma da aggiornare. È la vista da cui si lavora.
- **Per host**: una riga per host, dal più esposto.
- **Per rete**: una riga per rete, con sopra le barre delle cose da sistemare.
- **Per CVE**: una riga per rilievo, com'era la pagina fino al 01/12/2026. Serve per guardare una CVE precisa.
- **Tabella completa**: tutto, senza raggruppare: una riga per rilievo su una macchina (vedi [più sotto](#tabella)).
- **Potenziali, da verificare**: le CVE dedotte, non viste (vedi [più sotto](#potenziali)).

Ricerca e filtri restano gli stessi passando da una vista all'altra.

## I tre riquadri in cima {#testata}

Dicono a parole quanto c'è da fare e da dove cominciare.

- **Da sistemare**: quante cose da aggiornare ci sono e se qualcuna è già presa in carico (● nessuna, ▲ N ancora da
  rivedere, ✓ tutte). Accanto, quanti rilievi sono in tutto. Con un filtro acceso il titolo dice «con i filtri scelti».
- **Da fare per prime**: quante CVE sono **sfruttate attivamente** (la CISA le dà come usate davvero negli attacchi)
  e su quanti host; **Mostrale ▸** lascia in elenco solo quelle. Sotto, quanti aggiornamenti chiuderebbero da soli
  metà dei rilievi critici; **Quali ▸** apre «Cosa aggiornare» coi soli critici.
- **Da dove arrivano i dati**: **✓ numeri completi** se tutte le fonti rispondono, **▲ numeri parziali** col nome
  della fonte se una non risponde o è letta solo in parte. **ESET, exploit e fonti ▸** apre il dettaglio: quanti
  rilievi vede ogni fonte (la somma supera il totale quando la stessa CVE è vista da più fonti), le
  [macchine ESET da abbinare](#eset) e la data dei **dati sugli exploit** (CISA KEV, Exploit-DB, EPSS), che un
  amministratore riscarica con `tasto:refresh` **Aggiorna ora**.

## La riga dei comandi

- `icona:search` **Cerca programma, host, CVE…**: scrivi e premi **Invio**.
- **Sfruttate attivamente**: lascia solo i rilievi con una CVE sfruttata attivamente; un altro clic lo toglie.
- **Fonte**: da quale strumento arrivano i rilievi, col conteggio: tutte, **IPAM / Nety**, **Edge (VA)**, **Wazuh**,
  **ESET**.
- **Espandi tutto** (solo in «Per CVE»): apre il dettaglio di tutte le righe della pagina.
- **Lancia una scansione**: porta alle [Scansioni interne](pagine/scans.md).
- `tasto:filter` **Filtri**: apre il pannello dei filtri.
- `tasto:download` **Esporta** (in testa all'elenco): **Vulnerabilità critiche e alte, per host**, una riga per macchina
  con critiche, alte, sfruttate attivamente, exploit pubblici e le prime da guardare. È sempre questo report, qualunque
  vista tu abbia aperta; valgono la fonte, la ricerca e i filtri accesi. Solo amministratori ([Esporta](../INTERFACCIA.md#esporta)).

  ![Il pannello dei filtri](/manuale/vulnerabilities/filtri.png)

  **Exploit** (sfruttate attivamente, exploit pubblico), **Stato** (Da rivedere, In corso, Rivisto, Ignorato),
  **Sistema** (Windows, Linux, Apple, non noto). Ogni filtro acceso diventa un'etichetta con la sua `icona:x`. A
  destra i tre bollini di gravità col loro numero: un clic filtra su quella gravità.

## Cosa aggiornare {#cosa-aggiornare}

| Colonna | Che cosa dice |
|---|---|
| **Cosa fare** | «Aggiorna Google Chrome», «Aggiorna il kernel Linux in uso». |
| **Macchine** | Quante sono e i primi nomi, ognuno in un riquadro; «e altre N» apre la riga. Un clic su un nome apre la scheda dell'host. |
| **Versioni installate** | Quante versioni diverse del programma ci sono in giro. |
| **Sfruttate** | CVE sfruttate attivamente: da guardare una per una. |
| **Con exploit** | CVE con un exploit pubblico: da guardare una per una. |
| **Altre CVE** | Tutte le altre: si chiudono con l'aggiornamento e non si elencano. |
| **di cui critiche** | Quante di quelle sono critiche. |
| **A che punto** | **● da rivedere**, **▲ in corso** (con «N di M»), **✓ rivisto**. |

Un clic su un'intestazione ordina. `icona:chevron-right` apre la riga: le **macchine da sistemare**, una per riquadro con nome e
indirizzo; le CVE **da guardare una per una**, una per riquadro, con **Aprile ▸** che le apre in «Per CVE»; quante altre si chiudono aggiornando, con **Mostrale lo stesso ▸**; le
versioni installate; su quali host. Un amministratore ha in fondo alla riga **Prendi in carico**, che mette «In
corso» sui rilievi del gruppo ancora da rivedere.

### I kernel Linux non in uso {#kernel}

Un kernel vecchio rimasto installato non è un server vulnerabile: sull'host ne gira un altro. Si decide macchina per
macchina: dove una CVE sta **solo** su kernel installati ma non avviati, quella macchina compare nella riga a parte
**Togli i kernel Linux vecchi**, in fondo al software, e non in «Aggiorna il kernel Linux in uso». La stessa CVE può
quindi stare in tutte e due le righe, con macchine diverse. Una CVE che non tocca un kernel avviato su nessuna macchina
resta fuori dai numeri in cima. La regola vale solo dove c'è l'agente Wazuh, che dice quale kernel gira: senza quel
dato la macchina resta in «Aggiorna il kernel Linux in uso». Si chiudono togliendo i pacchetti.

In fondo all'elenco ci sono due righe che non sono un aggiornamento: **Vulnerabilità senza un pacchetto indicato**
(viste dall'Edge, senza un programma da aggiornare) e **Senza un aggiornamento da fare** (certificati, servizi,
allarmi). Si rivedono da «Per CVE».

## Per host e per rete

Le stesse righe, con le gravità in colonna: **Sfruttate**, **Con exploit**, **Critiche**, **Alte**, **Medie**, **A che
punto**. **Vedi le CVE ▸** apre «Per CVE» su quell'host o quella rete. In «Per rete», sopra l'elenco, una barra per
rete divisa per gravità: conta un pacchetto o un rilievo per host, non le singole CVE. Un clic su una rete filtra; un
secondo clic toglie il filtro.

## Per CVE {#per-cve}

- **A che punto**: ● Da rivedere, In corso, Rivisto, Ignorato.
- **CVE o rilievo**: il codice CVE o il titolo del problema.
- **Programma** e **Versione**: il programma vulnerabile e la versione installata, in due colonne.
- **Vista da**: le fonti che la vedono; la stessa CVE può arrivare da più fonti.
- **Gravità**: Critica, Alta, Media, con le tacche.
- **Probabilità d'uso**: la probabilità (EPSS) che la CVE venga sfruttata nei prossimi 30 giorni.
- **Dove**: l'host (e quanti altri) o la rete.
- **Vista**: quando è stata vista l'ultima volta.

Le colonne con `icona:arrow-up-down` si ordinano con un clic; di serie l'ordine è per gravità.

## Il dettaglio di una riga

`icona:chevron-right` all'inizio della riga apre il dettaglio (`icona:chevron-down` lo richiude):

- **A che punto**: lo stato del rilievo e una nota. Chi è in sola lettura li vede soltanto, con chi e quando li ha
  cambiati. Un amministratore sceglie lo stato con i pulsanti **Da rivedere**, ▲ **In corso**, ✓ **Rivisto**,
  **Ignorato** (si salva al clic), scrive nel campo **Cosa hai provato, cosa hai trovato** e preme **Salva la nota**. Lo stato è lo stesso che si vede in
  [Porte e servizi](pagine/servizi-rete.md) per i rilievi di una porta.
- **Prova**: cosa ha visto lo strumento (la risposta, la versione, il dettaglio tecnico).
- **Rimedio**: cosa fare per chiuderlo.
- **Host › Scheda host**: apre la scheda dell'host.

## Lavorare su più rilievi insieme

In «Per CVE» chi è amministratore vede una casella all'inizio di ogni riga. Spuntando delle righe (o la casella in
testa, che prende tutta la pagina) compare la barra **N selezionati · imposta stato:** con un pulsante per ogni stato
e **Deseleziona**. In «Cosa aggiornare» si lavora per riga, con **Prendi in carico**.

## Tabella completa {#tabella}

Tutti i rilievi in una tabella sola, **una riga per rilievo su una macchina**: una CVE su dieci macchine sono dieci
righe, ognuna col nome della sua. Serve quando si cerca una cosa precisa o si vuole incrociare programma, macchina e
gravità.

- **Cerca un valore qualunque**: programma, versione, nome o indirizzo della macchina, rete, codice della CVE, fonte,
  gravità. Cerca su tutte le righe, non sulla pagina caricata.
- **Tasto destro su una cella**: **Mostra solo questo valore**, **Nascondi questo valore**, **Copia il valore**; sotto,
  i collegamenti per aprire il programma in «Cosa aggiornare», la CVE in «Per CVE» o la scheda della macchina.
- I filtri accesi stanno in cima, un'etichetta per filtro: un clic li toglie uno per uno, **Togli i filtri** tutti.
- Un clic sulle intestazioni con `icona:arrow-up-down` ordina. Di serie: sfruttate attivamente in cima, poi per gravità.
- `tasto:download` **Esporta**: le righe filtrate, tutte le pagine, in PDF o CSV. Solo amministratori ([Esporta](../INTERFACCIA.md#esporta)).

Colonne: **Programma**, **Versione** (quella installata su quella macchina), **Macchina** (in un riquadro: un clic apre
la scheda), **IP**, **Rete**, **CVE o rilievo**, **Gravità**, **Sfruttata** (▲ sfruttata, exploit pubblico, o il
trattino), **Vista da**, **A che punto**, **Vista**. Accanto al titolo, quante righe ci sono; con un filtro acceso anche
«di N», il totale. Valgono i rilievi critici, alti e medi degli ultimi 30 giorni, come nelle altre viste.

## Macchine ESET da abbinare {#eset}

Se ESET conosce macchine che DA-IPAM non riesce ad agganciare a un host (nessun host con lo stesso nome o seriale, o
nome), nel dettaglio di **Da dove arrivano i dati** compare il collegamento **N macchine ESET da abbinare**, che apre
la finestra **Macchine ESET da abbinare**. Finché restano lì, i loro rilievi e il loro software non compaiono
nell'elenco. Per ogni macchina: **Macchina**, **Servizio**, **IP in ESET**, **Seriale**, **Perché non è agganciata**
e, nella colonna **Host**, il campo **IP o nome dell'host** con **Abbina**. **Riprova in automatico** rimette la
macchina nell'abbinamento automatico, **Non è fra gli host** la toglie dall'elenco. Sono azioni da amministratore.

## Potenziali, da verificare {#potenziali}

La vista staccata raccoglie in un posto solo le vulnerabilità **dedotte, non viste**:

- la spunta **Mostra nelle altre viste anche le potenziali calcolate dal software che ESET elenca**: le aggiunge
  all'elenco, ma restano fuori dai numeri in cima;
- la tabella **CVE potenziali**: CVE dedotte dalla versione che un servizio dichiara quando risponde, confrontata con
  l'archivio NVD. Sono da verificare e **non entrano nei report**. Colonne: **CVE**, **Gravità**, **CVSS**,
  **Prodotto dichiarato**, **Host**, **Exploit**, **EPSS**. L'archivio NVD si scarica ogni mattina; un amministratore
  ha `tasto:refresh` **Aggiorna NVD**.

## Come si fa

- **Partire dalle più urgenti**: riquadro **Da fare per prime**, **Mostrale ▸**.
- **Decidere cosa aggiornare per primo**: è la vista che si apre; in cima i programmi con CVE sfruttate attivamente.
  Un amministratore li assegna con **Prendi in carico**.
- **Vedere le CVE serie di un programma**: apri la sua riga, **Vedi ▸** accanto a «Da guardare una per una».
- **Vedere tutto di un server**: vista **Per host**, cerca il nome, **Vedi le CVE ▸**.
- **Sapere quali macchine hanno una certa CVE**: **Tabella completa**, scrivi il codice in **Cerca**.
- **Portare un elenco in riunione**: **Tabella completa**, tasto destro per filtrare, **Esporta**.
- **Portare in riunione i critici di una rete**: vista **Per rete**, clic sulla rete, poi il bollino **Critica**.
- **Chiudere un rilievo sistemato** (amministratore): in **Per CVE** apri la riga, ✓ **Rivisto**, scrivi cosa hai
  fatto e **Salva la nota**.
- **Guardare solo quello che ha visto l'Edge**: **Fonte › Edge (VA)**.

## Cosa vogliono dire i segni

- **▲** su fondo giallo nella colonna **Sfruttate**: CVE usate davvero negli attacchi. Numero su **fondo scuro**:
  critiche. Il trattino: nessuna.
- **● da rivedere**: nessuno l'ha ancora deciso. **▲ in corso**: qualcuno ci sta lavorando. **✓ rivisto**: deciso.
  **● non in uso**: i kernel non avviati.
- Tacche di gravità in «Per CVE»: **Critica** (quattro tacche), **Alta**, **Media**: conta il numero di tacche.

## Da dove arrivano i dati

Dalle scansioni interne di DA-IPAM e della sonda, dalle scansioni VA dell'Edge
([VA dall'Edge](pagine/vulnerabilities-scansioni.md)), da Wazuh e da ESET, se i moduli sono accesi. I dati sugli
exploit (CISA KEV, Exploit-DB, EPSS) si scaricano ogni giorno; lo scaricamento si spegne in Opzioni. Il kernel
avviato di un host Linux lo dice l'agente Wazuh.

## Se la pagina è vuota

Compare **Nessun rilievo**: serve almeno un giro di rete o una scansione VA. Si lancia da **Lancia una scansione**. I
certificati scaduti e gli allarmi del trunk compaiono da soli. Con filtri accesi la pagina dice «Nessun rilievo con
questi filtri»: toglili con la loro `icona:x` o cambia fonte.
