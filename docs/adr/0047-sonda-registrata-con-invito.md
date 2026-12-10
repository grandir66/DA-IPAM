# ADR 0047 — La sonda si installa e si registra con un invito a uso singolo

**Stato:** Accepted
**Data:** 2026-12-10
**Autore:** Riccardo (decisioni) · scritto da Claude

## Contesto

Per aggiungere una sonda di traffico si installava il collector a mano e poi si ricopiavano in IPAM indirizzo,
gettone, gettone delle regole e impronta del certificato, quattro valori lunghi letti dal terminale. Riccardo,
10/12/2026 («sta roba perversa»): deve essere IPAM a generare il comando d'installazione e a fare tutto il lavoro.
Scelte sue: i dati si scelgono in IPAM, il collector si prende da IPAM, valgono sia il nodo Proxmox (crea la VM) sia
una Debian già pronta.

Il nodo e la sonda non hanno una sessione in IPAM: per parlare con lui servono rotte senza accesso, contro la regola
«l'auth è la prima cosa di ogni route».

## Decisione

Un amministratore crea dalla pagina `/traffico` un **invito**. IPAM risponde con un comando solo
(`curl -fsSk --pinnedpubkey … | bash`) che porta un codice. Dal solo codice si aprono **quattro rotte**, tutte sotto
`/api/traffico/sonde/invito/<codice>/`: `script`, `pacchetto`, `passo`, `registra`. Nient'altro.

- **Codice**: 12 caratteri da un alfabeto senza lettere ambigue (`crypto.randomInt`), circa 60 bit. Nel database del
  cliente (`traffico_inviti`) sta solo lo SHA-256. Vale 60 minuti e si usa una volta; «Annulla il codice» lo spegne
  subito. Il comando intero si vede solo nella risposta alla creazione.
- **Stesso 404** per codice sbagliato, scaduto, usato, annullato. Freno: 10 richieste al minuto per indirizzo su
  tutte e quattro le rotte, poi 429.
- **Il controllo d'ingresso** (`auth.config.ts`) lascia passare solo il prefisso `/api/traffico/sonde/invito/`. Le
  rotte che creano, elencano e annullano gli inviti (`/api/traffico/sonde/inviti`) restano con sessione, le scritture
  solo da amministratore.
- **Il nodo riconosce IPAM dalla chiave pubblica** del suo certificato, scritta nel comando (`--pinnedpubkey`). Il
  `-k` serve perché il certificato è autofirmato: curl lo rifiuterebbe prima di guardare la chiave, che resta
  verificata. L'impronta si legge da `TLS_CERT`, `IPAM_CERT_PUBBLICO` o dal certificato del proxy davanti a IPAM;
  senza nessuno dei tre il comando non si genera.
- **Registrazione**: la sonda manda impronta del proprio certificato e gettoni. IPAM la richiama all'indirizzo
  **scritto nell'invito**, mai a uno dichiarato dalla richiesta, e la salva solo se risponde con quell'impronta. Invito
  e collector si scrivono nella stessa transazione, che ricontrolla che l'invito sia ancora aperto. La risposta non
  riporta i gettoni.
- I dati dell'invito finiscono nello script fra apici, dopo una validazione stretta (nome con un insieme chiuso di
  caratteri, indirizzi IPv4, VLAN numeriche).

## Alternative scartate

- **Chiave SSH di IPAM sul nodo**: IPAM avrebbe un accesso da root permanente ai Proxmox dei clienti.
- **Gettone fisso d'installazione**: un segreto che non scade, uguale per tutte le sonde.
- **Registrazione senza richiamo**: chiunque abbia il codice potrebbe registrare un indirizzo qualsiasi.

## Conseguenze

- Aggiungere una sonda è un copia e incolla; niente valori da ricopiare.
- Esiste un secondo percorso aperto senza accesso, dopo `/vetrina/<chiave>` (ADR 0045). **Cosa diventa difficile**:
  ogni rotta nuova sotto `/api/traffico/sonde/invito/` nasce senza sessione, e deve passare da `conInvito` e dal
  freno; un prefisso più largo in `auth.config.ts` aprirebbe API vere.
- Chi legge il comando entro l'ora, prima che sia usato, può registrare una sonda a quell'indirizzo: per questo il
  codice scade, si usa una volta e IPAM richiama solo l'indirizzo dell'invito.
- IPAM deve poter raggiungere la sonda sulla porta 8477 e il nodo deve raggiungere IPAM in HTTPS.
- Il codice sta nell'indirizzo che curl chiama: resta nel registro degli accessi del proxy e, dentro la VM, in
  `/root/installa-sonda.sh`. Dopo la registrazione non vale più niente; prima vale al massimo un'ora.
- Il freno conta per indirizzo come lo dichiara il proxy (`X-Real-IP`). Chi raggiunge l'app senza passare dal proxy
  può aggirarlo; contro un codice da 60 bit il freno serve solo a limitare il rumore.
