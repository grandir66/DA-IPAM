# ADR 0048 — Honeypot distribuiti: DA-IPAM è la fonte, la sonda esegue

- **Data:** 2026-12-28
- **Stato:** Accettata (Riccardo, 28/12/2026: «Sì a tutto» sulla tavola `docs/proposte/2026-12-28-tavola-honeypot-distribuiti.html`)
- **Completa:** ADR 0046 (password provate sulle esche), ADR 0047 (sonda registrata con invito)

## Contesto

Dal 13/12 una sonda di traffico può presentare finti servizi in più VLAN. Gli indirizzi si scrivevano a mano sulla sonda, tutti con gli
stessi servizi, e in DA-IPAM non c'era un posto dove vederli insieme.

## Decisione

1. **DA-IPAM è la fonte.** L'elenco sta in `honeypot_distribuiti`. Ogni cambio si manda intero alla sonda e vale solo se la sonda dice di
   averlo applicato: altrimenti l'elenco torna com'era. Una sonda con honeypot già suoi si importa una volta sola, quando in elenco non ne ha.
2. **La sonda chiede alla rete se l'indirizzo è libero** (`arping -D`) prima di accenderlo: DA-IPAM non sa tutto quello che c'è in rete.
3. **Le password provate si cifrano sulla sonda** con una chiave pubblica di DA-IPAM (RSA-3072, OAEP con SHA-256). La privata sta in DA-IPAM,
   cifrata. La conservazione segue la scelta unica dell'ADR 0046: spenta di serie, solo amministratori, a scadenza.
4. **Una sonda si prepara con un comando a uso singolo**, come l'invito dell'ADR 0047, ma quel codice non può registrare una sonda nuova.

## Conseguenze

- Chi modifica `/etc/collector-esche.conf` a mano vede il suo cambio sostituito al primo salvataggio da DA-IPAM.
- Cambiare `ENCRYPTION_KEY` rende illeggibili anche le password raccolte dalle sonde.
- I finti servizi sono gli undici che la sonda sa fare da sola; quelli del solo OpenCanary restano sull'appliance.
- **Diventa difficile** avere due DA-IPAM che comandano gli honeypot della stessa sonda: vince l'ultimo che salva.
