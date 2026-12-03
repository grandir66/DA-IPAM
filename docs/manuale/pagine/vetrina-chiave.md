---
percorso: /vetrina/[chiave]
titolo: Dashboard senza accesso — i numeri della rete per uno schermo o per il cliente
versione: 0.9.1453
aggiornata: 2026-12-02
---

## A cosa serve

È la [Dashboard](pagine/dashboard.md) in versione da guardare e basta: si apre con un indirizzo che contiene una
chiave lunga, **senza nome e senza password**. Va bene per uno schermo a parete o da mandare al cliente. Mostra **solo
numeri**: nessun nome di macchina, di utente o di rete, nessun indirizzo, nessun collegamento e nessun pulsante. Si
ricarica da sola ogni 5 minuti.

In alto il codice del cliente e l'ora dei dati; sotto i riquadri scelti dall'amministratore, fra questi: **Numeri della
rete**, **Sicurezza** (solo i conti), e i riquadri dei moduli accesi (**ESET**, **ESVA**, **Aggiornamenti**, **VA**,
**DHCP**, **DatIA Mon** con le sole anomalie).

## Accenderla e darla a qualcuno (solo amministratori)

1. Nella [Dashboard](pagine/dashboard.md) premi **Senza accesso** (oppure **Componi** e poi
   **Dashboard senza accesso**).
2. Scegli i riquadri dalla **Libreria**: ci sono solo quelli fatti di numeri. **Salva la disposizione**.
3. Premi **Accendi**: se la chiave non c'è ancora viene creata, e compare l'indirizzo intero. **Copia** lo copia,
   **Apri** lo apre in un'altra scheda.
4. **Copialo subito**: l'indirizzo intero si vede **una volta sola**. DA-IPAM tiene solo un'impronta della chiave e non
   può più rimostrarla. Per avere di nuovo un indirizzo si preme **Cambia chiave**.

**Cambia chiave** rende inutile l'indirizzo di prima all'istante. **Spegni** chiude la pagina: chi la apre trova
«pagina non trovata». «aperta l'ultima volta» dice quando qualcuno l'ha guardata.

## Cosa vogliono dire i segni

- `✓ tutto regolare` nel riquadro DatIA Mon: nessuna anomalia aperta.
- «—» al posto di un numero: quel dato oggi non si sa (il modulo non risponde), non è zero.

## Se la pagina non si apre

- **Pagina non trovata**: è spenta, la chiave è sbagliata o è stata cambiata. È voluto che i tre casi si somiglino.
- **Troppi tentativi**: dallo stesso indirizzo sono arrivate troppe chiavi sbagliate; dopo 10 minuti si riprova.
- **«Nessun dato da mostrare»**: l'amministratore non ha ancora scelto i riquadri.

## Da dove arrivano i dati

Gli stessi conti della Dashboard e delle panoramiche dei moduli, letti a ogni apertura. Ogni accensione, spegnimento,
cambio di chiave o di disposizione finisce nel registro delle azioni con chi e quando (mai la chiave).
