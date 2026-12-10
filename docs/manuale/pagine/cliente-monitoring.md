---
percorso: /cliente/monitoring
titolo: DATIA MONITORING — il monitoraggio visto dal cliente
versione: 0.9.1532
aggiornata: 2026-12-08
---

## A cosa serve

Ti racconta **come stanno gli apparati controllati di continuo**: quanti funzionano, quanti sono fermi, la
disponibilità degli ultimi 30 giorni, gli incidenti, quanto si impiega a risolverli, i problemi aperti. I dati sono
riassunti per famiglia (Switch, Router, Wi-Fi, Storage e NAS, Host di virtualizzazione, Macchine virtuali, Server
Windows…). È una pagina della [vista cliente](pagine/cliente.md), in sola lettura. Si apre dal riquadro **DATIA
MONITORING** della pagina iniziale; il personale tecnico la apre anche da **DatIA Mon › Cruscotto** nel menu o
dal pulsante **DATIA MONITORING** della pagina [Zabbix](pagine/zabbix.md). C'è solo se il monitoraggio è acceso per te.

In cima, **← La tua rete** torna alla [pagina iniziale](pagine/cliente.md); accanto al titolo, quanti apparati sono sotto
controllo. Quando il centro ne dà l'indirizzo c'è anche **Apri in Grafana ↗**, che apre in un'altra scheda la dashboard
Grafana del cliente.

![La pagina DATIA MONITORING](/manuale/cliente-monitoring/pagina.png)

## I riquadri

- **La fascia in cima**: la frase di stato, per esempio «7 apparati fermi, 6 da tenere d'occhio», con sotto quanti
  funzionano e di quanti non si sa; accanto, i numeri del mese: **Disponibilità 30 giorni**, **Incidenti 30 giorni**,
  **Metà dei problemi si chiude entro** (il tempo di soluzione), **Prima scadenza di un certificato**, ognuno con il
  confronto con il mese prima. L'ora dell'ultima lettura è accanto al titolo della pagina.
- **Le famiglie**: una riga di riquadri stretti, uno per famiglia, con il segno dello stato («3 fermi di 9», «4 di 4»),
  due numeri propri della famiglia (porte attive, spazio usato, dischi a posto…) e i suoi **30 giorni**: un segmento
  per giorno, dal più vecchio a oggi. Chiaro: nessun fermo. Scuro: almeno un apparato non rispondeva. Un clic apre
  quella famiglia nel riquadro **Apparati**.
- **Apparati**: si apre su **Da guardare**, cioè gli apparati fermi e da tenere d'occhio di tutte le famiglie; quelli
  che funzionano non sono elencati, e **Mostra tutti** li apre. Le linguette in cima aprono una famiglia alla volta,
  con le sue misure; **Tutti** li elenca tutti.
- **Problemi aperti**: ogni problema con **Grave** o **Medio**, l'apparato, cosa succede, e sotto la famiglia, da
  quando e se qualcuno ci sta già lavorando (`icona:wrench` **Domarc ci sta lavorando**) o «non ancora preso in carico».
- **Disponibilità per giorno** e **Incidenti per settimana**: i grafici.
- **Apparati per stato** e **Spazio più pieno**.

In stampa, sotto i riquadri c'è una tabella per ogni famiglia con tutti gli apparati.

## Agire su un problema (solo amministratori) {#azioni}

Sotto ogni problema aperto, chi è amministratore ha tre pulsanti; il cliente non li vede e legge soltanto.

- **Prendi in carico** (finché non l'ha già fatto qualcuno).
- **Commenta**: scrivi cosa si sta facendo e premi **Scrivi**.
- **Chiudi**, poi **Sì, chiudi**. Vale solo dove Zabbix lo permette; se il guasto c'è ancora, il problema si riapre.

L'azione va in Zabbix, firmata «da DA-IPAM» col nome di chi l'ha fatta.

## Come si fa

- **Sapere subito se c'è qualcosa di fermo**: leggi la frase in cima.
- **Trovare quali apparati sono fermi**: **Apparati › Da guardare** li elenca tutti; oppure clic sulla famiglia con `icona:x` rosso.
- **Sapere se qualcuno se ne sta occupando**: **Problemi aperti**, cerca `icona:wrench` **Domarc ci sta lavorando**.
- **Controllare com'è andato il mese**: **Disponibilità 30 giorni** e i 30 giorni dentro il riquadro di ogni famiglia.
- **Evitare che scada un certificato**: **Prima scadenza di un certificato**.

## Cosa vogliono dire i segni

- `icona:check` verde: funziona. `icona:triangle-alert` giallo: attenzione. `icona:x` rosso: fermo. `icona:circle-help`
  grigio: non si sa.
- Nei problemi, **Grave** (rosso) e **Medio** (giallo).

## Comporre la pagina (solo per il personale tecnico) {#componi}

Il cliente non vede questa parte. **Componi questa pagina** mette la pagina in modifica: come nella
[pagina iniziale](pagine/cliente.md#componi) si spostano, si allargano, si alzano e si nascondono i riquadri, e in più
compare **Cosa vede il cliente**, dove si scelgono le famiglie e gli apparati da nascondere e il nome da mostrare al
cliente al posto di quello di Zabbix. Famiglie e apparati nascosti spariscono per il cliente anche da conti, problemi e
indicatori. **Salva la disposizione** scrive, **Annulla** esce.

## Da dove arrivano i dati

Dal centro di monitoraggio di Domarc, letto per la tua azienda: lo stesso dato della pagina [Zabbix](pagine/zabbix.md),
riassunto per famiglia.

## Se la pagina è vuota

Se il centro di monitoraggio non risponde, al posto dei riquadri c'è il motivo e l'ora dell'ultima lettura riuscita: la
pagina riprova da sola. Se la pagina ti riporta alla pagina iniziale, il monitoraggio non è acceso per te.
