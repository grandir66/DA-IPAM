---
percorso: /archivio
titolo: Password manager — le credenziali delle persone, sotto chiave
versione: 0.9.1376
aggiornata: 2026-12-02
---

## A cosa serve

È un archivio di password in formato KeePass **riservato alle persone**, separato dalle credenziali che DA-IPAM usa
per lavorare: scansioni e giri non lo leggono mai. Ad archivio chiuso non si vede nemmeno un titolo.

Si arriva da **Password manager** nel menu, sotto Credenziali e Controller di rete (dal 02/12/2026 è una voce sua:
è un prodotto a sé, che non dipende dal resto di DA-IPAM; dentro la pagina si chiama ancora «Archivio»). La voce la vede chiunque sia collegato, ma entra solo chi ha ricevuto
l'accesso. Il ruolo nell'installazione non conta: comanda chi possiede il **codice dell'amministratore dell'archivio**.
Nessuna schermata nel manuale.

## Le schede

Ad archivio aperto la pagina ha cinque schede: l'uso di tutti i giorni sta da solo, l'amministrazione a parte.

| Scheda | Cosa c'è |
|---|---|
| **Credenziali** | Le cassette e i loro gruppi, le voci, il dettaglio: cercare, leggere, aggiungere, cambiare, condividere. |
| **Cassette e membri** | Le cassette che vedi, **+ Nuova cassetta**, i membri della cassetta scelta. Chi è responsabile li cambia, gli altri li vedono soltanto. |
| **Accessi e codice** | Il **codice dell'amministratore** (si scrive una volta e si cancella da solo dopo 5 minuti), le persone con l'accesso, i membri della Comune, la sostituzione del codice e della chiave di recupero. |
| **Copie e importazione** | Le copie cifrate, **Scarica una copia**, l'importazione di un file KeePass nella cassetta scelta. |
| **Registro** | Chi ha aperto, letto, cambiato; la casella sopra filtra per persona, azione, voce o cassetta. |

Le caselle dei codici e delle password non si fanno riempire dal browser: si scrivono a mano (o si incollano).

## Crearlo (una volta sola)

Finché non esiste, la pagina dice «L'archivio non è ancora stato creato». Un amministratore dell'installazione preme
**Crea l'archivio** e inserisce il suo codice a 6 cifre. Compaiono, **una volta sola**, due valori da scrivere e
mettere al sicuro fuori da questa macchina:

- il **Codice dell'amministratore dell'archivio**: serve per dare, ridare e togliere l'accesso alle persone;
- la **Chiave di recupero delle copie**: è l'unica cosa che apre le copie cifrate, se la macchina si rompe.

Non stanno sul disco e nessuno potrà rileggerli. Si prosegue con **Li ho scritti e messi al sicuro**. Chi ha creato
l'archivio non ha per questo l'accesso: se lo deve dare col codice, come a chiunque.

## Aprire e chiudere

| Campo | Che cosa si scrive |
|---|---|
| **Password principale** | La propria, personale. La prima volta è quella provvisoria ricevuta da chi ha il codice dell'amministratore. |
| **Nuova password (14+)** | Compare solo se la password è provvisoria: sceglierne una nuova è obbligatorio per aprire. |
| **Il tuo codice a 6 cifre** | Quello della propria seconda verifica. |

**Apri per 10 minuti** apre. L'archivio si richiude da solo dopo 10 minuti senza gesti e comunque dopo un'ora;
**Chiudi ora** lo chiude subito.

## L'elenco delle voci

A sinistra le **cassette**, e sotto i gruppi della cassetta scelta (in fondo il **cestino**). **Cerca fra le voci**
guarda titolo, utente e indirizzo della cassetta scelta.

## Le cassette

Ogni voce sta in una cassetta, e una cassetta la vede solo chi ne è membro. Non è un divieto della pagina: ogni
cassetta ha la sua chiave, e la riceve solo chi è membro.

| Cassetta | Chi la vede |
|---|---|
| **Personale** (solo tua) | Solo tu. Nasce da sola alla prima apertura. Non ha membri. |
| **Comune** (di tutti) | Chi ha l'accesso all'archivio. I membri li decide chi ha il codice dell'amministratore. |
| **Condivise** | I membri scelti da chi è responsabile. **+ Nuova** ne crea una: chi la crea ne è responsabile. |

Il codice dell'amministratore dell'archivio può aprire tutte le cassette, personali comprese: è quello che permette di
ridare l'accesso a chi dimentica la password.

**Condividere una voce** vuol dire spostarla: nel dettaglio, **Condividi** chiede la cassetta di arrivo e **Sposta qui**
la porta lì. La voce resta una sola; lo storico delle versioni non la segue. Per condividerla con una o due persone si
crea una cassetta con loro.

Su una cassetta in **solo lettura** si leggono i segreti ma non si aggiunge, cambia o cancella niente.

| Colonna | Che cosa dice |
|---|---|
| **Titolo**, **Utente**, **Gruppo** | Quello che si è scritto nella voce. I segreti non compaiono mai in elenco. |
| **Tipo** | Il tipo di accesso: Web, SSH, API, Chiave SSH, Nota sicura. |
| **Indirizzo** | Per Web e API l'indirizzo, per SSH l'host. Se si può aprire è un link (↗) che apre il servizio in una scheda nuova; per SSH apre il Terminale con `ssh://`. |
| **Segni** | ▲ **password corta** (meno di 10 caratteri) o **uguale a un'altra** voce. La password non viene mostrata. |

**+ Aggiungi voce** apre il modulo. Prima si sceglie il **Tipo di accesso**, poi compaiono i suoi campi:

| Tipo | Campi | Segreti |
|---|---|---|
| **Web** | Indirizzo, Utente | Password (con **Genera**), 2FA |
| **SSH** | Host, Porta, Utente | Password, Chiave privata (**Da file**), Passphrase della chiave, 2FA |
| **API** | Indirizzo, Chiave (id) | Token, Secret key |
| **Chiave SSH** | Chiave pubblica (**Da file**) | Chiave privata (**Da file**), Passphrase |
| **Nota sicura** | — | Testo |

In modifica un segreto lasciato vuoto resta quello di prima. **+ Campo in più** aggiunge altri segreti (un PIN, una
risposta di sicurezza). Le voci create prima dei tipi sono «Web».

**La 2FA del servizio.** Nel campo **2FA** si incolla il link `otpauth://…` o il segreto che il servizio mostra sotto
il codice QR; **Dal QR** lo legge da un'immagine del QR (funziona in Chrome ed Edge). Si salva sempre come link
`otpauth://`, lo stesso formato di KeePassXC, KeeWeb e Keepass2Android. Avvertenza: password e 2FA nello stesso
archivio diventano un fattore solo per chi apre l'archivio. Va bene per gli account di servizio condivisi; per gli
account personali importanti la 2FA resta meglio sul telefono.

## Il dettaglio di una voce

Un clic sulla riga apre il dettaglio a destra. I segreti restano nascosti:

- **Mostra 30 s**: fa vedere quel segreto per trenta secondi;
- **Copia**: lo mette negli appunti senza mostrarlo.
- **Codice 2FA**: per la 2FA mostra il codice del momento, diviso in due gruppi, con i secondi che restano; sparisce
  quando scade. **Copia il codice** lo mette negli appunti; **Copia il segreto** copia il link `otpauth://` (per
  portarlo su un telefono). Il codice lo calcola DA-IPAM: il segreto non arriva al browser.

In cima al dettaglio, accanto al tipo, **Apri il servizio ↗** (o **Apri in SSH ↗**) apre l'indirizzo della voce.

Ogni «Mostra» e ogni «Copia» lascia una riga nel registro, col nome di chi l'ha fatto.

| Pulsante | Che cosa fa |
|---|---|
| **Modifica** | Riapre il modulo. Una password lasciata vuota resta quella di prima. |
| **Sposta** | Chiede il **Gruppo di destinazione** e sposta con **Sposta qui**. Lo storico delle versioni non segue la voce. |
| **Storico (n)** | Elenca le **Versioni di prima** (quando, titolo, utente, quali segreti c'erano, mai i valori). **Ripristina** rimette quella versione; quella di adesso va nello storico. |
| **Nel cestino** | Sposta la voce nel cestino. Da lì **Ripristina** la rimette nel gruppo da cui veniva. |
| **Cancella per sempre** | Solo dal cestino: la voce sparisce davvero. |

## Il riquadro «Membri»

Compare per la Comune e le condivise. Elenca chi è membro, col livello (**solo lettura** o **lettura e scrittura**) e se
è **responsabile**. Sta nella scheda **Cassette e membri** (per la Comune, in **Accessi e codice**, col codice). Il responsabile può:

- **Aggiungi o cambia un membro**: persona, livello, **responsabile**, poi **Salva**. Si aggiunge solo chi ha
  l'accesso all'archivio e l'ha aperto almeno una volta;
- **Togli**: la persona esce e la cassetta cambia chiave, così la sua chiave di prima non apre più niente;
- **Rinomina** ed **Elimina la cassetta** (solo vuota, cestino compreso).

## Il riquadro «Accessi»

Elenca chi ha l'accesso. Tutte le azioni chiedono il **Codice dell'amministratore**:

- **Dai o ridai l'accesso**: si sceglie la **Persona** e una **Password provvisoria (14+)** da consegnarle; alla prima
  apertura dovrà cambiarla. Serve anche a chi ha dimenticato la propria password;
- **Togli l'accesso**: quella persona non apre più;
- **Sostituisci il codice (il vecchio non varrà più)**: il codice nuovo si vede una volta sola;
- **Sostituisci la chiave di recupero**: le copie fatte da quel momento si aprono solo con la chiave nuova, anch'essa
  mostrata una volta sola.

## Il riquadro «Copie dell'archivio»

DA-IPAM fa da solo una **copia cifrata** a ogni apertura e a ogni modifica, e tiene le ultime 30. La copia si apre
solo con la chiave di recupero, che non sta su questa macchina. Il riquadro dice quante sono e quando è stata fatta
l'ultima; la stessa cosa compare nella riga «Copia dell'archivio» di
[Stato della protezione](pagine/protezione.md).

- **Scarica una copia**: si sceglie una **Frase per questo file (14+)** e si dà il proprio codice a 6 cifre;
  **Scarica il file .kdbx** consegna un file KeePass normale, che si apre con KeePassXC e quella frase, senza DA-IPAM.
  Chi scarica resta scritto nel registro;
- **Importa un file KeePass (.kdbx)**: si sceglie il **File .kdbx da importare** (fino a 5 MB e 2000 voci) e la
  **Password di quel file**; le voci entrano nel gruppo «importati», coi loro gruppi sotto. Il cestino del file non
  viene importato. Gli allegati non si importano. Le voci entrano nella cassetta scelta a sinistra.

## Il riquadro «Registro dell'archivio»

**Mostra il registro** elenca le ultime 300 righe degli ultimi 60 giorni: chi ha aperto, letto, cambiato, da quale
indirizzo. Non contiene mai un segreto e dalla pagina non si cancella.

## Come si fa

**Dare l'accesso a un collega.** Riquadro «Accessi» → **Dai o ridai l'accesso** → scegli la persona, scrivi una
password provvisoria e il codice dell'amministratore → consegnale la password a voce. Deve avere la seconda verifica
attiva sul suo utente.

**Un collega ha dimenticato la password.** Stessa strada: **Dai o ridai l'accesso** con una password provvisoria nuova.
Le voci non si perdono.

**La macchina si è rotta.** Serve un file delle copie (cartella `archivio-utenti-copie` nei dati di DA-IPAM, o il suo
salvataggio) e la chiave di recupero. Il ripristino lo fa un tecnico: rimette archivio e serrature com'erano, e ognuno
riapre con la password che aveva.

## Il secondo fattore per aprire l'archivio

Di serie, per aprire l'archivio servono la password principale e il codice a 6 cifre della verifica in due passaggi.
Nella scheda **Accessi e codice**, riquadro **Secondo fattore per aprire l'archivio**, chi ha il codice
dell'amministratore dell'archivio può cambiarlo:

- **Non chiederlo più**: da quel momento basta la password principale (chiede conferma);
- **Richiedi il codice a 6 cifre**: lo rimette.

Prima si scrive il codice dell'amministratore nel riquadro in cima alla scheda. Il ruolo in DA-IPAM non basta. Ogni
cambio va nel registro col nome di chi l'ha fatto; finché il secondo fattore non è richiesto, la pagina lo dice con un
avviso giallo e lo Stato della protezione lo segna da sistemare. Se lo si rimette, chi non ha la verifica in due
passaggi attiva non apre finché non la attiva (Impostazioni › Utenti): il riquadro dice chi sono.

Chi amministra la macchina può anche toglierlo con la riga `DA_ARCHIVIO_SENZA_SECONDO_FATTORE=1` nel file d'ambiente e
un riavvio: in quel caso dalla pagina non si rimette finché la riga c'è.

## Cosa non c'è

Gli allegati alle voci non ci sono. Se si perdono insieme il codice dell'amministratore e tutte le password
principali, l'archivio si recupera solo da una copia con la chiave di recupero; persa anche quella, non si recupera.
