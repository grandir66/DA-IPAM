# ADR 0045 — Una pagina senza accesso: la dashboard «vetrina»

**Stato:** Accepted
**Data:** 2026-12-02
**Autore:** Riccardo (decisioni) · scritto da Claude

## Contesto

In DA-IPAM «l'auth è la prima cosa di ogni route» (regole 2 e 8 del repo e dell'ecosistema). Riccardo, 02/12/2026,
vuole la Dashboard «visualizzabile da tutti e se necessario anche senza autenticazione», per uno schermo a parete o da
mandare al cliente. Decisioni sue («Sì a tutte»): una composizione a parte, scelta dall'amministratore, che nasce
spenta e vuota; un indirizzo con una chiave lunga e rigenerabile; solo numeri e grafici, niente nomi di macchine,
utenti, indirizzi, niente collegamenti interni.

## Decisione

Si apre senza accesso **una sola pagina**, `/vetrina/<chiave>` (Server Component), e nessuna API.

- Il controllo d'ingresso (`auth.config.ts`, `authorized`) lascia passare solo `percorsoVetrina` (`/vetrina/` più un
  segmento di al più 64 caratteri base64url); ogni `/api/*` resta come prima. Prova: `lib/vetrina/__tests__/percorso.test.ts`.
- Chiave: 32 byte casuali (`crypto.randomBytes`) in base64url. Nel database del cliente (`tenant_settings`) sta solo
  lo SHA-256; confronto a tempo costante. La chiave intera si vede una volta, quando si crea o si cambia. «Cambia
  chiave» rende inutile l'indirizzo di prima all'istante.
- Il cliente si ricava dalla chiave, cercando il suo hash fra i clienti attivi: mai un parametro.
- Spenta, chiave sbagliata, chiave di prima: lo stesso 404. Dopo 10 chiavi sbagliate in 10 minuti dallo stesso
  indirizzo, 429 per 10 minuti (in memoria, `lib/vetrina/freno.ts`).
- La pagina rende con un componente a parte (`RiquadriVetrina`) che riceve solo numeri ed etichette fisse, da un
  elenco chiuso di riquadri (`AMMESSI_SENZA_ACCESSO` = quelli segnati `senzaAccesso`); un valore con lettere diventa «—».
- Accendere, spegnere, cambiare chiave e salvare la disposizione vanno nel registro `audit/vetrina-*.jsonl` (chi,
  quando, da dove, cliente; mai la chiave) **prima** di essere applicati. Solo amministratori.
- `noindex`, niente cache condivisa, `Referrer-Policy: no-referrer` su `/vetrina/:chiave` (`next.config.ts`).

## Alternative scartate

- **Libera in LAN, senza chiave** — scartata da Riccardo: chi è in rete non è per forza autorizzato.
- **Un endpoint JSON con la chiave e la pagina nel browser** — sarebbe un'API pubblica da difendere in più; con il
  Server Component non c'è niente da chiamare.
- **Riusare i componenti della Dashboard con un filtro** — un riquadro che oggi mostra solo numeri domani può
  mostrare un nome: il componente a parte con l'elenco chiuso lo impedisce per costruzione.
- **Chiave leggibile in chiaro per rivederla** — più comodo, ma chi legge il database (o un backup) la avrebbe.

## Conseguenze

### Positive

- Uno schermo a parete o un cliente vedono i numeri senza un utente; la pagina nasce spenta e nessuno la accende
  senza volerlo.

### Negative

- La chiave sta nell'indirizzo: finisce nei registri di nginx e nella cronologia del browser di chi la apre. Chi ha
  l'indirizzo vede i numeri finché la chiave non si cambia.
- Il 429 lo dà il controllo d'ingresso, gli errori li conta la pagina: condividono il freno su `globalThis` nello
  stesso processo. Se un domani girassero in processi diversi, l'indirizzo fermato riceverebbe 404 invece di 429
  (la pagina non prova comunque la chiave), non un accesso.
- Ogni apertura legge l'hash di tutti i clienti attivi: va bene per decine di clienti, non per migliaia.

### Cosa diventa difficile in futuro

- **Il percorso aperto nel controllo d'ingresso è una trappola**: chi aggiunge una pagina sotto `/vetrina/` o allarga
  la regola di `percorsoVetrina` apre una pagina senza accesso. Ogni riquadro nuovo «senza accesso» va aggiunto
  all'elenco chiuso di `lib/vetrina/riquadri.ts` con le sue etichette, e la prova `riquadri.test.ts` lo controlla.
- Un grafico vero (oggi solo numeri) richiede un componente nuovo che riceva serie di numeri, non i componenti interni.

## Aggiornamento del 06/12/2026

La disposizione a riquadri (`lib/vetrina/riquadri.ts`, `riquadri-vetrina.tsx`, la rotta `vetrina/disposizione`, il segno
`senzaAccesso` della libreria) è tolta: dal 05/12 la pagina è lo schermo fisso della tavola (`lib/vetrina/schermo.ts`,
`components/vetrina/schermo-ufficio.tsx`). Dove sopra si dice «riquadri.ts» e «riquadri.test.ts», oggi valgono
`schermo.ts` (freni `soloCifra`/`soloSerie`, etichette scritte nel codice) e `schermo.test.ts`. Chiave, percorso e
freno restano come sono.

## Riferimenti

- Piano `docs/superpowers/plans/2026-12-02-dashboard-unica.md`, tappa 3; tavola `docs/superpowers/tavole/2026-12-02-dashboard-unica.html` (oggetti 6-10).
- Prove: `src/lib/vetrina/__tests__/` (chiave, percorso, riquadri, freno).
- ADR 0002 (import statico di `db-tenant`).
