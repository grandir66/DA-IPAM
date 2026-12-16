---
percorso: /patch-management
titolo: Aggiornamenti, per computer — i computer Windows e le CVE dei loro programmi
versione: 0.9.1440
aggiornata: 2026-12-01
---

## A cosa serve

È il punto di partenza per **aggiornare i programmi sui computer Windows**. Elenca i computer di cui DA-IPAM ha
l'elenco dei programmi, con le vulnerabilità (CVE) che quei programmi portano. Da qui si entra nel dettaglio di un
computer per lanciare un'operazione: verificare Chocolatey, installarlo, aggiornare un programma. Gli aggiornamenti
passano da **Chocolatey**, con l'accesso Windows (**WinRM**).

Si arriva da **Aggiornamenti** nel menu; la voce c'è solo se il modulo è acceso. In cima c'è una fila
sola di schede: **Per computer** (questa), [Per programma](pagine/patch-management-software.md),
[Per CVE](pagine/patch-management-cve.md) e, staccata, [Operazioni fatte](pagine/patch-management-history.md). Le prime
tre sono tre modi di guardare lo stesso dato; la quarta è il registro di ciò che è stato lanciato. Schede, tabelle e
segni funzionano come nelle [parti comuni dell'interfaccia](../INTERFACCIA.md); qui c'è quello che la pagina ha di suo.

## I tre riquadri in cima {#testata}

Dicono a parole cosa funziona e cosa no.

- **Computer Windows seguiti**: quanti sono. Sotto, **✓ IPAM entra in tutti con l'accesso Windows (WinRM)**, oppure
  **▲ in N IPAM non entra**: su quelli non si può lanciare niente finché manca una credenziale Windows provata.
- **Elenco dei programmi vecchio**: quanti computer hanno l'elenco dei programmi letto da più di 30 giorni. È il
  numero più importante della pagina: programmi e CVE di una riga sono quelli letti quel giorno, non quelli di oggi.
  **Quali ▸** lascia in elenco solo quei computer; il pulsante **Letti da più di 30 giorni ✕** nella riga dei comandi
  torna a tutti.
- **Operazioni degli ultimi 7 giorni**: quante sono fallite sul totale, comprese quelle che partono da sole di notte.
  **Guarda ▸** apre [Operazioni fatte](pagine/patch-management-history.md) già filtrate sulle fallite della settimana.

## La riga dei comandi

- Quanti computer ci sono nella pagina caricata.
- `icona:search` **Cerca nome, IP, sistema…**: filtra mentre scrivi, su tutti i computer e non solo sulla pagina.
- **Tutti**, **Con critiche**, **Con critiche o alte**: lascia solo i computer che hanno CVE almeno di quella gravità.
- `tasto:sparkles` **Ricalcola le CVE** (solo amministratore): incrocia di nuovo le CVE con i programmi installati e
  cerca per ogni programma il pacchetto Chocolatey che lo aggiorna. Si lancia dopo una nuova lettura dei programmi o
  se mancano degli aggiornamenti; alla fine un messaggio dice quanti ne ha trovati.
- `tasto:refresh` **Aggiorna**: ricarica elenco e riquadri.

## L'elenco {#device}

| Colonna | Che cosa dice |
|---|---|
| **Computer** | Il nome, che apre il [dettaglio del computer](pagine/patch-management-device-hostid.md); sotto, il nome di rete se ne è stato dato uno a mano. |
| **IP**, **Sistema** | L'indirizzo e la versione di Windows (passa il mouse per leggerla intera). |
| **Programmi** | Quanti programmi ha l'elenco. |
| **Critiche**, **Alte**, **Medie**, **Basse** | Le CVE, una colonna per gravità. Un clic sull'intestazione ordina per quella colonna (la freccia ▼ dice qual è). |
| **Accesso** | **✓ entra** se DA-IPAM ha una credenziale Windows provata per quel computer, **▲ non entra** se no. L'account del dominio da solo non basta: va verificato su quel computer. |
| **Programmi letti** | Da quanto tempo è stato letto l'elenco dei programmi, dalla scansione o dall'agente Wazuh. **▲ N giorni fa** oltre i 30 giorni. |
| **Chocolatey** | L'ultima verifica di Chocolatey su quel computer: **✓ pronto**, **▲ verifica fallita**, **● mai verificato**. |

La casella a sinistra (solo amministratore) sceglie il computer per le azioni di gruppo; è spenta dove DA-IPAM non
entra. Sotto l'elenco **Precedente** e **Successiva** cambiano pagina.

### Le azioni su più computer

In fondo alla pagina resta sempre a vista la barra delle azioni di gruppo, con quanti computer hai scelto (al massimo
50 per volta).

- `tasto:rocket` **Prepara agli aggiornamenti (N)**: installa Chocolatey sui computer scelti. Serve prima di ogni
  aggiornamento.
- `tasto:wand` **Installa l'agente Wazuh (N)**: è spento se il manager Wazuh non è configurato (passa il mouse per
  leggere dove si configura).

Tutte e due aprono la [finestra dell'operazione](#finestra-operazione). Cambiano i computer: le lancia un
amministratore.

## La finestra dell'operazione {#finestra-operazione}

Ogni operazione lanciata (verifica, preparazione, installazione di Wazuh, aggiornamento) apre una finestra che la
segue computer per computer: per ognuno lo stato (in coda, in corso, riuscita, fallita, serve un riavvio, annullata),
il codice di uscita e, con **Output**, il registro in diretta. Se un computer chiede un riavvio, la finestra lo dice e
suggerisce di pianificarlo a mano. **Annulla rimanenti (N)** toglie dalla coda quelli non ancora partiti; **Chiudi**
chiude la finestra (l'operazione continua e resta in [Operazioni fatte](pagine/patch-management-history.md)).

## Come si fa

- **Vedere i computer più esposti**: **Con critiche**; l'ordine di serie mette in cima chi ne ha di più.
- **Sapere di quali computer non fidarsi**: riquadro **Elenco dei programmi vecchio**, **Quali ▸**.
- **Preparare dieci PC agli aggiornamenti**: spunta le righe con **✓ entra**, `tasto:rocket` **Prepara agli
  aggiornamenti**.
- **Aggiornare un programma su tutti i PC**: scheda [Per programma](pagine/patch-management-software.md), cercalo,
  aprilo e aggiornalo da lì.
- **Capire perché la preparazione notturna fallisce**: riquadro **Operazioni degli ultimi 7 giorni**, **Guarda ▸**,
  apri una riga e leggi il messaggio d'errore.

## Cosa vogliono dire i segni

- Numero su **fondo scuro**: CVE critiche. Su **fondo giallo**: alte. Senza fondo: medie e basse. Il trattino: nessuna.
- **✓** va bene, **▲** da guardare, **●** non si sa ancora.

## Da dove arrivano i dati

L'elenco dei programmi dei computer Windows viene dalla scansione dei programmi di DA-IPAM e dall'agente Wazuh; le CVE
da Wazuh e dallo Scanner-Edge. La data in **Programmi letti** è quella dell'ultima di queste letture. Le
operazioni partono da DA-IPAM verso il computer con l'accesso Windows.

## Se la pagina è vuota

**Nessun computer Windows da seguire**: compaiono solo i computer Windows di cui DA-IPAM ha l'elenco dei programmi.
Lancia la scansione dei programmi dalla scheda del computer, o verifica che l'agente Wazuh sia collegato. Se il modulo
non è installato, la pagina lo dice e rimanda a **Impostazioni › Moduli**.
