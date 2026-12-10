# La sonda la installa e la registra IPAM — piano di esecuzione

> Si esegue in linea (una sessione che esegue i task in ordine) oppure con la skill
> `subagent-driven-development`. Le caselle tengono il conto.

**Obiettivo:** dalla pagina del traffico IPAM dà un comando solo; incollato su un nodo Proxmox (o su una Debian
pronta) crea la sonda, la installa e la sonda si registra da sola, gettone di scrittura compreso.
**Architettura:** IPAM crea un «invito» a uso singolo e a scadenza con i dati della sonda; due rotte aperte dal solo
codice dell'invito servono lo script e il pacchetto del collector e ricevono la registrazione. La sonda manda
indirizzo, impronta e i due gettoni; IPAM la richiama sull'impronta dichiarata prima di salvarla, poi le invia le regole.
**Spec:** richiesta di Riccardo del 10/12/2026 in `TASKS.md` («sta roba perversa»); tavola approvata il 10/12
(cinque oggetti: modulo, comando, avanzamento, elenco, registra a mano).
**Livello di controllo:** completo (tocca l'autenticazione: rotte senza sessione). Proposto il 10/12, da confermare.
**Stato:** in esecuzione (approvato da Riccardo il 10/12, livello completo) · **Ultimo aggiornamento:** 2026-12-10

## Vincoli globali

- Repo pubblico: negli esempi solo indirizzi di documentazione (`192.0.2.x`, `198.51.100.x`), nessun nome di cliente.
- Il codice dell'invito: 12 caratteri da un alfabeto senza caratteri ambigui (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`),
  generato con `crypto.randomInt`, scritto `XXXX-XXXX-XXXX`. Nel database solo il suo SHA-256. Vale 60 minuti.
- Un invito si usa una volta: la registrazione riuscita lo chiude nella stessa transazione che crea il collector.
- Le rotte aperte sono solo sotto `/api/traffico/sonde/invito/`. Nessun'altra rotta del traffico si apre. Ogni
  risposta a un codice sbagliato, scaduto, usato o annullato è la stessa: 404 senza dettagli.
- Freno ai tentativi: per indirizzo, 10 richieste al minuto su quelle rotte (`src/lib/rate-limit.ts`), poi 429.
- I gettoni della sonda non tornano mai in una risposta, non entrano nei log, non si scrivono in chiaro: stesso
  `encrypt` di `creaCollector`.
- La sonda si salva solo se risponde a `/v1/stato` sull'impronta che ha dichiarato (come la registrazione a mano).
  L'indirizzo dichiarato deve essere quello scritto nell'invito: una sonda non può registrare un altro indirizzo.
- Il comando porta l'impronta della chiave pubblica di IPAM (`curl --pinnedpubkey sha256//…`): lo script parla
  solo con quell'IPAM. Se IPAM non ha TLS proprio (`TLS_CERT` assente) il comando non si genera e la pagina lo dice.
- `withTenantFromSession` non c'è senza sessione: le rotte aperte risolvono il tenant dall'invito, cercandolo in
  ogni database (un'installazione ha un cliente solo; la funzione va comunque scritta così).
- Le prove esistenti non si modificano per farle passare.
- Sul nodo lo script non tocca VM esistenti e si ferma se l'id o l'indirizzo sono già usati.

## Casi da non dimenticare

| Caso | Task |
|---|---|
| Codice scaduto, già usato, annullato, sbagliato: stessa risposta, niente creato | 1, 2 |
| Due registrazioni insieme con lo stesso codice: ne passa una | 2 |
| La sonda dichiara un indirizzo diverso da quello dell'invito | 2 |
| L'installazione sul nodo fallisce a metà: l'invito resta aperto fino a scadenza, la pagina dice l'ultimo passo e l'errore | 3, 5 |
| Rete senza uscita verso Internet (pacchetti Debian, Zeek, regole): lo script lo dice prima di creare la VM | 4 |

## Passi

| ID | Stato | Passo | Agente | Dipende da | Fatto quando | Verifica |
|---|---|---|---|---|---|---|
| S1 | [x] | Inviti: tabella e funzioni | uno | — | prove verdi | `node --import tsx --test src/lib/traffico/__tests__/inviti.test.ts` |
| S2 | [x] | Rotte aperte e registrazione | uno | S1 | prove verdi, percorso aperto solo dove detto | prove di rotta + `auth-config` |
| S3 | [x] | Avanzamento dell'installazione | uno | S2 | la pagina legge i passi | prova di `passoInvito` |
| S4 | [x] | Script per il nodo e per la Debian | uno | S2 | `bash -n`, prova a vuoto, prova vera su un nodo nostro | sonda nuova registrata da sola |
| S5 | [x] | Pagina: modulo, comando, avanzamento, elenco | uno | S1-S3 | resa a 1920 uguale alla tavola | schermata |
| S6 | [x] | Revisione del ramo, documenti, ADR | revisore | S1-S5 | rilievi chiusi | cancello completo una volta |

### [x] Task 1 — Inviti: tabella e funzioni

**Verifica (10/12):** `node --import tsx --test src/lib/traffico/__tests__/inviti.test.ts` → prima rosso (modulo assente), poi 9 su 9; `lettura.test.ts` 10 su 10.

**File:** crea `src/lib/traffico/inviti.ts`, `src/lib/traffico/__tests__/inviti.test.ts`; modifica
`src/lib/traffico/schema.ts` (tabella), `src/lib/traffico/lettura.ts` (cancellazione dell'invito col collector).

Tabella `traffico_inviti`: `id`, `codice_hash TEXT UNIQUE`, `tipo` (`proxmox`|`debian`), `nome`, `indirizzo`
(con maschera, es. `192.0.2.10/24`), `gateway`, `vlan_fuori` (testo, numeri separati da spazio), `esportatori`
(indirizzi separati da virgola), `creato`, `scade`, `creato_da`, `stato` (`aperto`|`usato`|`annullato`),
`passo` (0-5), `errore`, `aggiornato`, `collector_id`.

**Interfacce:**

```ts
export interface DatiInvito { tipo: "proxmox" | "debian"; nome: string; indirizzo: string; gateway: string; vlan_fuori: number[]; esportatori: string[] }
export interface Invito extends DatiInvito { id: number; creato: string; scade: string; stato: "aperto" | "usato" | "annullato" | "scaduto"; passo: number; errore: string | null; collector_id: number | null }
export function creaInvito(d: DatiInvito, utente: string, adesso?: Date): { invito: Invito; codice: string }  // il codice esce solo qui
export function invitoDaCodice(codice: string, adesso?: Date): Invito | null   // null se non è «aperto» e non scaduto
export function elencoInviti(): Invito[]                                        // senza codice
export function annullaInvito(id: number): boolean
export function passoInvito(id: number, passo: number, errore?: string): void
export function chiudiInvito(db: Database, id: number, collectorId: number): boolean  // false se non era più aperto
```

Validazione in `creaInvito`: nome 1-80; indirizzo IPv4 con maschera 8-30; gateway IPv4 nella stessa rete; VLAN
1-4094; esportatori IPv4 singoli, al più 16. Il confronto del codice avviene sugli hash.

**Prove (viste fallire, livello completo):** codice valido trovato; scaduto, annullato, usato, sbagliato → `null`;
`chiudiInvito` due volte → la seconda `false`; il codice non compare in `elencoInviti`; validazioni rifiutate.

**Commit:** `Traffico: inviti a uso singolo per installare una sonda`.

### [x] Task 2 — Rotte aperte e registrazione

**Verifica (10/12):** `node --import tsx --test src/lib/traffico/__tests__/invito-rotte.test.ts` → prima rosso (moduli assenti), poi 12 su 12; `src/lib/__tests__/auth-config-redirect.test.ts` → la prova nuova prima rossa, poi 4 su 4; `npx tsc --noEmit` e `eslint` sui file nuovi puliti.

**File:** crea `src/app/api/traffico/sonde/invito/[codice]/script/route.ts`, `…/pacchetto/route.ts`,
`…/passo/route.ts`, `…/registra/route.ts`, `src/app/api/traffico/sonde/inviti/route.ts` (con sessione: crea, elenca),
`src/app/api/traffico/sonde/inviti/[id]/route.ts` (con sessione: annulla), `src/lib/traffico/invito-tenant.ts`,
le prove accanto; modifica `src/lib/auth.config.ts` (percorso aperto) e `src/lib/__tests__/auth-config-redirect.test.ts`
(prove nuove in coda).

- `invito-tenant.ts`: `conInvito<T>(codice, fn: (invito) => T)` cerca l'invito nei database dei tenant ed esegue
  `fn` nel contesto di quel tenant; nessuno trovato → `null`.
- `auth.config.ts`: accanto a `/api/integrations/inventory-agent/install/` aggiungere
  `pathname.startsWith("/api/traffico/sonde/invito/")`. La prova nuova asserisce che `/api/traffico/sonde/inviti`
  (con la «i») e `/api/traffico/collector` restano chiusi.
- `GET …/script`: testo `text/x-shellscript`, lo script del Task 4 coi dati dell'invito scritti in testa.
- `GET …/pacchetto`: `tar.gz` della cartella `collector-traffico/` dell'installazione (senza `tests/` e `banco/`).
- `POST …/passo` `{ passo: 1..4, errore?: string(≤300) }`: aggiorna l'avanzamento.
- `POST …/registra` `{ impronta, gettone, gettone_scrittura }`: l'indirizzo è quello dell'invito, porta 8477;
  `collectorGet(…, "/v1/stato")`; in una transazione `creaCollector` + `chiudiInvito`; se `chiudiInvito` dà `false`
  si annulla tutto e si risponde 404. Dopo: invio delle regole correnti alla sonda (la funzione usata da
  `/api/traffico/regole/invia`), il cui esito va nel passo 5 e non fa fallire la registrazione.
- `POST /api/traffico/sonde/inviti` (admin): crea e risponde `{ invito, comando }`; il comando è
  `curl -fsS --pinnedpubkey 'sha256//<impronta della chiave pubblica>' https://<host della richiesta>/api/traffico/sonde/invito/<codice>/script | bash`.
  L'impronta si calcola da `TLS_CERT` (`X509Certificate.publicKey`, DER SPKI, SHA-256, base64).

**Prove:** ogni rotta aperta con codice sbagliato, scaduto, usato → 404 identico; registrazione con collector finto
che risponde → collector creato con gettone di scrittura presente, invito `usato`; seconda registrazione → 404 e un
solo collector; collector che non risponde → 502, invito ancora aperto; freno a 10 al minuto → 429; le rotte con
sessione rifiutano chi non è admin.

**Commit:** `Traffico: la sonda si registra da sola con un invito`.

### [x] Task 3 — Avanzamento dell'installazione

**Verifica (10/12):** scritto insieme al Task 1; prove «avanzamento» e «situazione» in `inviti.test.ts`, verdi.

**File:** modifica `src/lib/traffico/inviti.ts` (testi dei passi), prove in `inviti.test.ts`.

Passi: 1 «Codice usato dal nodo», 2 «VM creata, copia attiva», 3 «Installa collector, Zeek e Suricata»,
4 «La sonda si registra da sola», 5 «IPAM la richiama e manda le regole». `passoInvito` non torna mai indietro;
un errore resta scritto accanto al passo in cui è nato. Un invito scaduto col passo fermo sotto il 4 si mostra
«non finita» con l'ultimo errore.

**Commit:** insieme al Task 2 o a sé.

### [x] Task 4 — Script per il nodo e per la Debian

Verifica (10/12): prova con l'IPAM finto 22 controlli su 22; **prova vera sul nodo di laboratorio PX-NAS** con un
invito creato sull'hub: il comando incollato (con `SI=1`) ha creato la VM 108 «sonda-prova-invito», l'ha installata
e la sonda si è registrata da sola. Sull'hub: invito «finita», passo 5 di 5; collector nuovo con primo contatto
entro 5 minuti, nessun errore, copertura 1.0, motore zeek. Niente copiato a mano.

**File:** crea `collector-traffico/proxmox/installa-da-ipam.sh` (modello che la rotta `script` riempie),
`collector-traffico/tests/prova-installa-da-ipam.sh`; modifica `collector-traffico/installa.sh` (opzione
`--registra`), `collector-traffico/README.md`.

Sul nodo Proxmox, in ordine, fermandosi al primo errore e dicendolo a IPAM con `…/passo`:

1. controlli: è un nodo Proxmox, è root, l'indirizzo non risponde ad ARP, c'è uscita verso `deb.debian.org`;
2. sceglie l'id libero (`pvesh get /cluster/nextid`), lo storage che tiene dischi e l'uplink: il bridge con più
   porte di VM e la sua scheda fisica; li **stampa e chiede conferma** (unica domanda; `SI=1` la salta);
3. scrive hookscript e `/etc/collector-mirror.conf` (solo se manca), scarica l'immagine cloud di Debian 13,
   crea la VM come in README «Su un nodo Proxmox» (2 vCPU, 4 GB, 16 GB, due schede) e la avvia → passo 2;
4. dentro la VM, via agente QEMU: scarica il pacchetto da IPAM con lo stesso `--pinnedpubkey`, lancia
   `installa.sh --registra <url dell'invito>` → passo 3;
5. `installa.sh --registra` a fine installazione manda impronta e gettoni a `…/registra` (i gettoni vanno a curl
   da un file con `--data @file`, mai in argomento) → passo 4.

Su una Debian pronta lo script salta 2-4 e chiede solo la scheda in copia.

**Prove:** `bash -n`; `prova-installa-da-ipam.sh` con un IPAM finto (server Python della prova) verifica: senza
`--pinnedpubkey` giusto non scarica; i gettoni non compaiono in `ps` né nel log; un errore manda il passo.
**Prova vera:** una sonda nuova su un nodo del laboratorio, registrata senza copiare niente a mano.

**Commit:** `Collector: installazione dal comando di IPAM`.

### [x] Task 5 — Pagina

**File:** crea `src/app/(dashboard)/traffico/aggiungi-sonda.tsx`; modifica
`src/app/(dashboard)/traffico/collector-controlli.tsx` (il pannello «Collector» diventa «Sonde», il modulo a mano
va in fondo, chiuso), `docs/manuale/pagine/` (pagina del traffico).

Come la tavola approvata il 10/12: (1) modulo con scelta Proxmox/Debian e i campi dell'invito; (2) comando con
«Copia», scadenza e «Annulla il codice»; (3) avanzamento a cinque passi, stato scritto a parole oltre al segno,
riletto ogni 5 secondi finché l'invito è aperto; (4) elenco con «in installazione»; (5) «Registra a mano» chiuso.
Il codice si vede solo nella risposta alla creazione: ricaricando la pagina il comando non c'è più e la pagina dice
di annullare e rifare. Riccardo è daltonico: forma e parola, non colore.

**Verifica:** `npx tsc --noEmit`; una schermata a 1920.
Verifica (10/12): `npx tsc --noEmit` ed `eslint` puliti; pagina aperta in locale a 1920 con un'installazione di prova: modulo, comando generato, avanzamento a cinque passi e riga «in attesa del comando» nell'elenco si vedono come nella tavola.

**Commit:** `Traffico: pagina «Aggiungi una sonda»`.

### [x] Task 6 — Revisione, documenti, rilascio su dev

Verifica (10/12): revisione del ramo **approvata**, nessun difetto alto o medio, tre rilievi bassi scritti nelle
Conseguenze dell'ADR 0047 (freno aggirabile solo saltando il proxy; `x-forwarded-host` creduto, innocuo perché il
pin fa fallire la connessione; il codice resta nei registri d'accesso e nella VM, inerte dopo l'uso). ADR,
`CONTEXT.md` §1, `CHANGELOG.md`, `TASKS.md` scritti. Cancello completo (`npm run lint && npx tsc --noEmit && npm run build`, col controllo del tracciamento): esito 0. Tutto su `dev`; `main` non toccato.

Una revisione del ramo (agente `reviewer`) sulle rotte aperte: cosa esce senza sessione, il freno, la
transazione, i log. ADR nuovo `docs/adr/0047-sonda-registrata-con-invito.md` (cosa diventa difficile: un invito
rubato entro l'ora registra una sonda falsa su quell'indirizzo; mitigazioni: uso singolo, indirizzo fissato,
richiamata sull'impronta, annullo). `CONTEXT.md` §1: seconda riga della «Trappola: un percorso aperto senza
accesso». `CHANGELOG.md`, `TASKS.md`. Cancello completo una volta, in sottofondo, prima del rilascio su `main`
(che decide Riccardo).

## Registro

- 10/12 — Task 1 e 3 chiusi insieme: `passoInvito` e i testi dei passi stanno nello stesso modulo. In più rispetto al piano: colonna `errore_passo` (il passo in cui è nato l'errore), un solo invito aperto per indirizzo, rifiuto se a quell'indirizzo c'è già una sonda, nome limitato a lettere, cifre, spazio, punto e trattino (finisce in uno script).
- 10/12 — Task 2 chiuso. La logica delle quattro rotte aperte sta in `src/lib/traffico/invito-rotte.ts` (le rotte sono un guscio): così le prove iniettano una sonda finta. Le prove stanno in `src/lib/traffico/__tests__/invito-rotte.test.ts`, non accanto alle rotte. In più: la registrazione accetta un `indirizzo` dichiarato e lo rifiuta se non è quello dell'invito; 409 se a quell'indirizzo c'è già una sonda; lo stato di Suricata letto alla richiamata si scrive subito, altrimenti l'invio delle regole la crederebbe senza Suricata.
- 10/12 — Task 4, script scritti: `proxmox/installa-da-ipam.sh` (nodo e Debian), `registra-da-ipam.sh` (la registrazione sta in un file a sé, così si prova senza una Debian), `installa.sh --registra`. `bash -n` e `shellcheck` puliti; `tests/prova-installa-da-ipam.sh` 22 controlli su 22 con un IPAM finto. Manca la prova vera.
- 10/12 — **Scostamento: il comando è `curl -fsSk --pinnedpubkey …`**, con `-k`. Il certificato di IPAM è autofirmato e senza `-k` curl lo rifiuta prima di guardare la chiave; con `-k` la chiave pubblica si controlla lo stesso (provato: a un server con un'altra chiave non arriva niente).
- 10/12 — **Scostamento: l'impronta non si legge solo da `TLS_CERT`.** Guardando l'hub e l'appliance di laboratorio prima della prova vera: nessuno dei due ha `TLS_CERT`, davanti a IPAM c'è il proxy `appliance-nginx` col certificato in `/opt/appliance-stack/nginx/cert/server.crt`, ed è quello che il nodo vede. Col piano com'era il comando non si sarebbe mai generato. Ora l'ordine è `TLS_CERT`, `IPAM_CERT_PUBBLICO`, il certificato del proxy; senza nessuno dei tre il comando non si genera (la regola resta).

- 10/12 — **Sospeso su richiesta di Riccardo (deve spegnere).** Fatti e in commit sul ramo `claude/sonda-da-ipam-439b3d` (worktree `.claude/worktrees/sonda-da-ipam-439b3d`), **non ancora su `dev`**: Task 1, 2, 3 e gli script del Task 4. Da dove ripartire:
  1. Task 5, non iniziato: `aggiungi-sonda.tsx` (hook `useInviti` + modulo, comando, avanzamento) e pannello «Sonde» in `collector-controlli.tsx`; stati con `STILE_STATO` di `src/components/shared/stile-stato-modulo`; guida `docs/manuale/pagine/traffico.md`; una schermata a 1920.
  2. `git push origin HEAD:dev` (con `npm run version:release -- --staged-only`), poi aspettare il proprio commit sull'hub `192.168.4.8`.
  3. Prova vera del Task 4 su PX-NAS (`192.168.99.1`): guardato il 10/12, storage `local` ha già gli snippets, `/etc/collector-mirror.conf` non c'è, uplink di `vmbr0` = `nic1`, gateway e DNS `192.168.99.254`, indirizzo libero visto: `192.168.99.232` (ricontrollare). Hub e nodo si raggiungono nei due versi. L'invito si crea dall'hub con l'utenza di `~/.config/da-ipam/hub-utenza-scrittura.txt`.
  4. Task 6: revisore, ADR 0047, `CONTEXT.md` §1, `CHANGELOG.md`, `TASKS.md`, cancello completo una volta, Consuntivo.
  Nel worktree `node_modules` è un collegamento a quello del repo principale (non va in commit).
- 10/12 — Ripreso. Tre cose scoperte pubblicando e provando sul vero: (1) la build dell'hub è morta per memoria
  (14 GB): `existsSync`/`readFileSync` con percorso variabile scritti in `invito-rotte.ts` facevano tracciare a
  Turbopack tutto il progetto, `data/` compresa; trappola già nota (`lib/percorsi.ts`), corretta passando dai suoi
  aiuti (nuovo `leggiFile`); il `postbuild` locale l'avrebbe fermata, ma il cancello era previsto solo alla fine.
  (2) L'immagine di Debian arriva con un reindirizzamento: mancava `-L`, lo script si è fermato da sé sull'impronta
  prima di creare la VM. (3) L'hub rimanda gli aggiornamenti se ha un giro in corso o se si è aggiornato da meno di
  due ore: usato «Aggiorna ora» (il segno in `data/`), solo a giri fermi.

## Consuntivo
### Fatto
- Inviti a uso singolo, quattro rotte aperte dal solo codice, registrazione con richiamo sull'impronta, script per
  nodo Proxmox e Debian pronta, pagina «Aggiungi una sonda», guida, ADR 0047. Tutto su `dev`.
- Provato sul vero: una sonda nuova su PX-NAS (VM 108) registrata da sola sull'hub e letta al primo giro.

### Mancante
- (Chiuso il 10/12) Strada «Debian già pronta» provata su una Debian 13 pulita in laboratorio: sonda registrata da sola. Restano non provati un mini PC fisico con una porta in mirror vera e VMware.
- VLAN da non copiare ed esportatori dei flussi: non usati nella prova vera (campi vuoti).
- (Chiuso il 10/12, Riccardo: «Sì, toglili») VM 108 di prova tolta da PX-NAS con la sua copia e i file dello script; collector di prova tolto dall'hub, invito compreso.
- Rilascio su `main`: lo decide Riccardo.

### Scostamenti dal piano
- L'impronta di IPAM si legge anche dal certificato del proxy, non solo da `TLS_CERT` (che hub e appliance non hanno).
- Il comando usa `curl -k --pinnedpubkey`: col certificato autofirmato serve `-k`, la chiave resta verificata.
- Tre correzioni dopo il primo push (vedi Registro): tracciamento della build, `-L` sull'immagine, più i rilasci.

### Consigli di sviluppo
- Provare la strada Debian su un mini PC fisico con una porta in mirror vera prima di darla a un cliente.
- Per i lavori che aggiungono letture di file sul server, lanciare la build locale prima del primo push: il controllo
  del tracciamento c'è già, ma gira solo con la build.
- Next.js 16.4.2 segnala alla build una vulnerabilità nota e chiede l'aggiornamento: da valutare a parte.
