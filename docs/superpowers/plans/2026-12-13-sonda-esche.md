# Sonda esche separata da DA-IPAM — piano (livello leggero)

> Riccardo, 13/12/2026: «svincolare OpenCanary e altri honeypot da DA-IPAM generando delle macchine specifiche che
> possano essere distribuite anche su più VLAN o un'unica macchina con più IP VLAN visibili». Approvato col piano
> delle esche mirate («Sì, parti»; la sonda come ruolo del pacchetto della sonda di traffico: risposta «sì» alla
> domanda 3).

## Scelte

- **Stesso pacchetto della sonda di traffico** (`collector-traffico/`), ruolo nuovo `--esche`: installabile da solo
  (`installa.sh --solo-esche [nome]`) o insieme al mirror. Stesso gettone, stessa API HTTPS (porta 8477), stessa
  registrazione verso IPAM (`registra-da-ipam.sh`). Niente codice in comune con l'appliance: i file delle esche
  (`scripts/esche/da-ipam-esche.mjs`, `scripts/esche/opencanary/`) si copiano nel pacchetto al momento della
  costruzione, e una prova ne confronta l'impronta con l'originale.
- **Porte vere**: sulla sonda 80, 443, 445, 3389, 22 sono libere. Le esche ascoltano sulle porte alte come
  sull'appliance; la tabella nftables le porta dalle porte vere, **per ogni indirizzo esca**.
- **Più VLAN**: `/etc/collector-esche.conf` elenca gli indirizzi esca, uno per riga
  `vlan=<id> indirizzo=<ip/cidr> nome=<come si presenta>`. Il pacchetto crea le sottointerfacce 802.1q
  (systemd-networkd) sulla scheda in trunk; senza `vlan=` l'indirizzo va sulla scheda principale. In alternativa
  una VM per VLAN, con un indirizzo solo: stesso pacchetto, stessa configurazione.
- **Mai uscire**: le sottointerfacce esca non hanno gateway né rotte; rispondono solo nella loro rete. Nessun
  servizio vero (SSH di gestione, API) ascolta sugli indirizzi esca: nftables li ammette solo sull'indirizzo di
  gestione.
- **Eventi a IPAM**: il collector raccoglie i file `eventi-*.jsonl` delle esche in una tabella con `seq` e li dà a
  `GET /v1/esche?dopo=<seq>`, come le altre letture. IPAM li legge col cursore nel giro dei tentativi e li scrive
  nel suo registro dei tentativi con la sonda d'origine e l'indirizzo esca toccato. «Chi ha provato a entrare»
  mostra la colonna «Dove» (appliance o nome della sonda).
- **Configurazione da IPAM**: la scheda Esche, per una sonda, scrive le esche accese e gli indirizzi con
  `PUT /v1/esche/scelte` (gettone di scrittura), come le regole di Suricata. L'applicatore root sulla sonda
  rigenera esche, OpenCanary e nftables.
- **Dal 28/12/2026** si gestiscono dalla pagina «Honeypot distribuiti» (tavola `docs/proposte/2026-12-28-tavola-honeypot-distribuiti.html`):
  ogni indirizzo ha nome e finti servizi suoi, IPAM è la fonte, il riquadro «Dove stanno le esche» è tolto.
- **Le esche sull'appliance restano** finché una sonda non è provata dal cliente.

## Passi

- [x] 1. Collector (`collector/esche.py`, `tests/test_esche.py` verdi): tabella `esche_eventi`, raccolta dai file, `GET /v1/esche`; prove in `collector-traffico/tests`.
- [x] 2. Installatore (`esche/installa-esche.sh`, `esche-rete.sh prova` provato; non ancora su una VM vera) `--esche` / `--solo-esche`: Node e OpenCanary, servizi, `/etc/collector-esche.conf`,
      sottointerfacce 802.1q, nftables per indirizzo; prova a vuoto dell'installatore.
- [x] 3. Applicatore (`collector.esche applica`, prove con riavvio riuscito e fallito) e `PUT /v1/esche/scelte` (gettone di scrittura), stato letto dall'API.
- [x] 4. IPAM: lettura, riquadro «Dove stanno le esche» e colonna «Dove» (prove `esche-sonda.test.ts` verdi; pagina non vista resa) col cursore nel giro dei tentativi, origine «sonda», colonna «Dove» in «Chi ha provato a
      entrare»; scheda Esche con la scelta della sonda (tavola da mostrare prima: cambia l'interfaccia).
- [x] 5. Banco (13/12: DA-COLLECTOR-PX01, snapshot `pre-esche-20261213` su DA-PX-01, scheda `net2` trunk VLAN 4 e 20, esche su 192.168.4.249 e 192.168.20.249; 5 contatti dall'hub e dal Mac arrivati in IPAM con `dove` e la VLAN giusta): una VM sonda su PX-NAS (sonde libere 533/79993) con due VLAN, colpita da fuori; snapshot prima.

## Rischi

- Un indirizzo esca con gateway farebbe della sonda un punto di passaggio: le sottointerfacce nascono senza rotte,
  e una prova lo controlla sull'output della configurazione generata.
- Due copie del servizio delle esche (appliance e sonda) che divergono: la prova d'impronta fallisce al rilascio.
