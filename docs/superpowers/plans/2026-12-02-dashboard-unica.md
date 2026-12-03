# Dashboard unica a riquadri, anche senza accesso

Data: 02/12/2026 · Livello: **leggero** per le tappe 1 e 2, **completo** per la tappa 3 (autenticazione).
Tavola: [`docs/superpowers/tavole/2026-12-02-dashboard-unica.html`](../tavole/2026-12-02-dashboard-unica.html) (oggetti 1-10).
Decisioni di Riccardo: `TASKS.md`, sezione «2026-12-02 — Dashboard unica a riquadri, anche senza accesso».

## Cosa si vuole

Riccardo (02/12): «uniformare la dashboard principale da quella che è per i clienti… inutile tenerne
due» · «moduli installabili in base alle esigenze per ogni lato applicativo» · «gestibili solo dagli
admin ma visualizzabili da tutti e se necessario anche senza autenticazione».

Le cinque decisioni («Sì a tutte»):

1. Resta la dashboard a riquadri di `/cliente`; la pagina fissa di oggi si spegne.
2. La compone solo l'amministratore, una per IPAM (per cliente/tenant, com'è già); gli altri la vedono uguale.
3. La dashboard senza accesso è una composizione a parte, scelta dall'amministratore; nasce spenta e vuota.
4. Si apre con un indirizzo che contiene una chiave lunga, rigenerabile.
5. Senza accesso solo numeri e grafici: niente nomi di macchine, utenti, indirizzi; niente collegamenti interni.

## Cosa c'è già (non rifare)

- Libreria: `src/lib/cliente/casa.ts` (`RIQUADRI_CASA`, 16 riquadri, griglia a 12 colonne, disposizione
  in `tenant_settings` chiave `cliente.casa`, `soloAmministratori`).
- Griglia e modalità «Componi»: `src/components/cliente/griglia-casa.tsx`; pagina `src/app/(cliente)/cliente/page.tsx`.
- La Dashboard di oggi: `src/app/(dashboard)/page.tsx`. I suoi riquadri sono **già tutti** nella libreria
  (stessi componenti, stessi conti di `src/lib/dashboard/dati.ts`).
- Moduli accesi: `src/lib/modules/registry.ts`, `enabledModules` nella sidebar.
- Conti di Findings senza i kernel non in uso: `src/lib/rilievi/gruppi.ts`, `getAggregatedVulnerabilities` in `src/lib/db-tenant.ts`.
- Ingresso: `src/proxy.ts` (matcher delle pagine protette), `src/lib/api-auth.ts`.

## Tappa 1 — Una dashboard sola (leggero)

- [x] 1.1 `/` mostra la casa a riquadri: stessi riquadri, stessa griglia, stessa disposizione salvata.
      I collegamenti «Apri →» dei riquadri portano alle pagine interne dell'IPAM per chi non è utente
      «Cliente», e alle pagine `/cliente/*` per l'utente «Cliente» (com'è oggi). Restano in testa
      «Configurazione guidata» e «Pulizia host» (solo amministratori). «Cosa richiede attenzione» resta
      nella colonna di destra.
- [x] 1.2 `/cliente` (la sola pagina casa) rimanda a `/`; le pagine `/cliente/reti`, `/apparati`,
      `/dominio`, `/da-sistemare`, `/log-sicurezza`, `/monitoring` restano dove sono. L'utente «Cliente»
      continua a vedere solo ciò che vedeva (niente riquadri `soloAmministratori`, niente menu tecnico):
      **verificare con una prova che i suoi diritti non si allargano**.
- [x] 1.3 Menu: una voce «Dashboard»; la voce «Vista cliente» sparisce. Il pulsante «Vista cliente» in
      testa alla Dashboard vecchia sparisce con lei.
- [x] 1.4 Via la pagina vecchia e i componenti che restano senza chi li usa (solo quelli; `rg` prima di togliere).
- [x] 1.5 Conti allineati a Findings (decisione 1 del 02/12 mattina): le CVE che stanno solo su kernel
      non in esecuzione escono da `sicurezza`, `daSistemare`, `rilieviRete` di `lib/dashboard/dati.ts`
      e dai report che contano le CVE (cercare dove: non passano da `lib/rilievi`). Una prova che
      confronta il numero della dashboard con quello di Findings sullo stesso dato finto.
- [x] 1.6 Guide `docs/manuale/pagine/` della Dashboard e della vista cliente, `CHANGELOG.md`, `TASKS.md`. Release su `dev`.

Verifica tappa 1: (`node --import tsx --test` di `casa-dashboard`, `conti`, `casa`, `gruppi`, `recinto`: 25 verdi; `tsc` e `eslint` sui file toccati puliti; non visto a schermo). Scostamento 1.2: `/cliente` rimanda a `/` solo chi non è utente «Cliente»; l'utente «Cliente» resta in `/cliente` (il recinto lo rimanda lì da `/`: con un rinvio per tutti girerebbe in tondo, e aprirgli `/` gli allargherebbe i diritti). 1.3: nel menu la voce «Vista cliente» non c'era già più; tolto il pulsante. 1.5: dashboard e Findings usavano già le stesse barre (`barreReteDiSerie`); ora `barrePerRete` salta anche l'host fermo dentro una riga mista. I «report» che contano le CVE fuori da `lib/rilievi`: il rapporto VA legge solo lo Scanner-Edge (`motore=edge`), niente kernel; restano fuori dalla regola `getAllHostsVulnSummary` (Discovery, ha la sua regola `kernelSuperati`) e le pagine Aggiornamenti.

Fatto quando: `/` e la vecchia `/cliente` mostrano la stessa casa; nessuna voce «Vista cliente»; tsc e
lint puliti; prove mirate verdi.

## Tappa 2 — Un riquadro per modulo (leggero)

- [x] 2.1 `RiquadroCasa` prende due campi: `modulo?: string` (chiave del registro: il riquadro esiste
      solo col modulo acceso) e `gruppo: "rete" | "sicurezza" | "moduli"`.
- [x] 2.2 Sette riquadri nuovi, ognuno tre numeri e «Apri →» alla pagina del modulo: **ESET, ESVA,
      Aggiornamenti, VA, DHCP, DatIA Mon, Honeypot**. I numeri si prendono dalle funzioni che già
      alimentano la testata o la panoramica di ogni modulo (es. `panoramicaEsva`): **niente query nuove
      se ne esiste una**, niente N+1. Se un modulo non ha tre numeri sensati già calcolati, se ne
      mettono meno e lo si scrive nel rapporto. DatIA Mon: si legge soltanto, **non si toccano i file
      sotto `/zabbix`** (sono di un'altra sessione). DNS: solo se ha già una panoramica con numeri.
      **DatIA Mon** (Riccardo, 02/12: «una dashboard importante è quella di DatIA Mon che merita una pagina
      dedicata, che è quella del cruscotto, e sulla dashboard principale sarà solo come indicazione sintetica
      delle anomalie»): solo le anomalie (aperte, gravi; ✓ «tutto regolare» a zero), niente apparati né
      grafici né host; «Apri →» al cruscotto che esiste già, che non si tocca.
- [x] 2.3 Modulo spento: il riquadro non si rende (nessun buco nella griglia) anche se è nella
      disposizione salvata; nella libreria di «Componi» compare in grigio con «Modulo spento ·
      Accendilo in Moduli» (collegamento a `/settings/moduli`).
- [x] 2.4 Libreria di «Componi» raggruppata: Rete · Sicurezza · Moduli.
- [x] 2.5 Guide, `CHANGELOG.md`, `TASKS.md`. Release su `dev`.

Verifica tappa 2: `node --import tsx --test` di `casa-moduli`, `moduli`, `casa`, `casa-dashboard`: 15 verdi; `tsc` pulito, `eslint` sui file toccati pulito; `copertura` rossa solo per `/eset*` ed `/esposizione` (nota, non mia). Non visto a schermo. Scostamenti: `gruppo` è facoltativo nel tipo (la libreria del cruscotto di DatIA Mon, `monitoring-riquadri.ts`, non si tocca), ma una prova chiede che ogni riquadro della casa lo abbia; DatIA Mon ed esche non sono moduli del registro: chiavi `zabbix` (pannello nel menu) ed `esche` (esche accese), con `accensione` alla loro pagina; Honeypot solo amministratori (la sua pagina lo è); DHCP legge il bridge con un tetto di 3 s; DNS non fatto (nessuna panoramica coi numeri).

Fatto quando: con un modulo acceso il suo riquadro è offerto e si rende; spento, non si rende; prova
sulla regola del modulo spento.

## Tappa 3 — Dashboard senza accesso (COMPLETO: zona rossa, autenticazione)

Regole strette, tutte con una prova **vista fallire** prima del codice:

- [x] 3.1 Stato in `tenant_settings`: `casa.vetrina.accesa` (assente = spenta), `casa.vetrina.disposizione`
      (assente = vuota), `casa.vetrina.chiave_hash`. La chiave è di 32 byte casuali (`crypto.randomBytes`),
      in base64url; **nel database sta solo l'hash** (SHA-256), il confronto è a tempo costante
      (`timingSafeEqual`). La chiave intera si vede una volta, quando viene creata o cambiata (decisione
      diversa dalla tavola, oggetto 8: lì si leggeva «si vede intera solo qui»; con l'hash non si può
      rileggere, si rigenera. Scriverlo nel rapporto perché Riccardo lo confermi).
- [x] 3.2 Pagina `/vetrina/[chiave]` fuori dal gruppo `(dashboard)`: nessun menu, nessun collegamento,
      nessun pulsante; titolo col codice del cliente; si ricarica ogni 5 minuti (`setInterval` con
      cleanup). Il tenant si ricava **dalla chiave** (cercando l'hash fra i tenant), mai da un parametro.
      Spenta, chiave sbagliata, chiave di prima del cambio: **404 identico** in tutti e tre i casi.
- [x] 3.3 `src/proxy.ts`: si apre **solo** il percorso `/vetrina/`; nessuna API nuova pubblica. I dati
      li legge la pagina sul server (Server Component), così non esiste un endpoint da chiamare con la
      chiave. Prova: con la chiave giusta ogni `/api/*` continua a rispondere 401.
- [x] 3.4 Ogni `RiquadroCasa` dichiara `senzaAccesso?: true` solo se ha una forma **fatta di soli
      numeri**. La pagina rende i riquadri con un componente a parte che riceve **solo numeri ed
      etichette fisse** (tipo `{ etichetta: string; valore: number | string }[]` costruito sul server da
      un elenco chiuso): non riusa i componenti interni, così un nome non può uscire per sbaglio.
      Ammessi all'inizio: Numeri della rete, Sicurezza (solo conti), e i riquadri dei moduli della
      tappa 2. Esclusi: Transizioni, Accessi per utente e «da dove», Apparati nuovi, Importanti spenti,
      Subnet, Per rete, Certificati, Sistemi, Disponibilità, Moduli. Prova: la pagina resa su dati finti
      con nomi, indirizzi IP, MAC e utenti riconoscibili non contiene nessuno di quei valori.
- [x] 3.5 Freno ai tentativi: dopo 10 chiavi sbagliate in 10 minuti dallo stesso indirizzo, 429 per 10
      minuti (in memoria basta). Nessuna chiave nei log.
- [x] 3.6 Gestione (solo amministratori, `requireAdmin()`): in «Componi» il selettore «Dashboard di
      tutti / Dashboard senza accesso»; pannello con interruttore, «Copia», «Apri», «Cambia chiave»,
      «aperta l'ultima volta». Accendere, spegnere e cambiare chiave finiscono nel registro delle azioni
      (chi, quando; mai la chiave).
- [x] 3.7 `robots`: `noindex` sulla pagina. Intestazioni: niente cache condivisa.
- [x] 3.8 ADR in `docs/adr/` (una pagina senza accesso in un prodotto dove «l'auth è la prima cosa di
      ogni route»: perché, confini, cosa diventa difficile). Guida, `CHANGELOG.md`, `TASKS.md`,
      `CONTEXT.md` (trappola: il percorso aperto nel matcher). Release su `dev`: **nasce spenta**,
      nessuno la accende.

Prove viste rosse (02/12, prima del codice, su moduli finti che lanciavano «da scrivere»): `lib/vetrina/__tests__/chiave.test.ts` 6/6 rosse (3.1, 3.2), `percorso.test.ts` 2/2 rosse (3.3; la seconda per il motivo vero: `/vetrina/<chiave>` oggi rimanda al login), `riquadri.test.ts` 3/3 rosse (3.4), `freno.test.ts` 3/3 rosse (3.5). Poi verdi: 14/14 (`node --import tsx --test src/lib/vetrina/__tests__/*.test.ts`). Cancello a fine tappa 3, una volta (log in scratchpad, esiti dal codice di uscita): `npm run lint` 0 (dopo un solo fix: `Date.now()` nel render della pagina, regola `react-hooks/purity`), `npx tsc --noEmit` 0, `npm test` 1: 8807 prove, 8795 verdi, 3 saltate, 8 rosse **nessuna di questo lavoro**: `copertura` (`/eset*`, `/esposizione`, nota), `rotte-censite` e `finestra` (`POST /api/devices/dns`, nota in TASKS), `schedulazioni/elenco` (`traffico/job`), tre di `eventi-dc/raccolta`, il tempo di bcrypt in `accesso-locale` (misura di tempo), il TODO CDP di G10.

Scostamenti: 3.1 la chiave si vede una volta sola (deciso nel piano, da confermare da Riccardo; la tavola diceva «si vede intera solo qui»). 3.3 il percorso si apre nel controllo d'ingresso (`authorized` di `auth.config.ts`, dove passano già `/setup` e `/api/health`) e non togliendolo dal `matcher` di `src/proxy.ts`: così il 429 del freno lo dà lo stesso controllo; il `matcher` non cambia. 3.4 Honeypot non è ammesso senza accesso (i suoi numeri sono dell'installazione e solo per amministratori). 3.5 il 429 lo dà il controllo d'ingresso, gli errori li conta la pagina, con lo stato su `globalThis`; se un giorno girassero in processi diversi, un indirizzo fermo riceverebbe 404 (la pagina non prova comunque la chiave). 3.6 il registro delle azioni è un file JSONL nuovo (`audit/vetrina-*.jsonl`): un registro generale delle azioni nel database non c'è. La conferma prima di «Cambia chiave» è un `window.confirm`.

Fatto quando: tutte le prove di 3.1-3.5 viste rosse e poi verdi; `npm run lint && npx tsc --noEmit`
puliti; il cancello intero **una volta**, a fine tappa 3.

## Fuori dal piano

- Accendere la dashboard senza accesso su un IPAM vero: lo decide Riccardo.
- Push su `main`: mai. Le appliance dei clienti la ricevono con la promozione dalla UI.
- Guardare le pagine a schermo sull'IPAM di Domarc: lo fa la sessione principale dopo «Aggiorna».

## Consuntivo

(da scrivere a piano chiuso: fatto · mancante · scostamenti · consigli)
