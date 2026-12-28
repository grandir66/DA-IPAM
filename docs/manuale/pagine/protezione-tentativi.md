---
percorso: /protezione/tentativi
titolo: Chi ha provato a entrare — tentativi, soglie e blocchi
versione: 0.9.1537
aggiornata: 2026-12-09
---

## A cosa serve

Raccoglie in un elenco solo **chi ha provato a entrare senza riuscirci**: dalla pagina di accesso di DA-IPAM, da SSH,
dal filtro degli accessi e dalle [Esche](pagine/protezione-esche.md). Da qui si regolano le **soglie** di avviso e di
blocco, si vede chi è **bloccato**, si scrivono i **fidati** e, se lo si accende, si leggono **nome e password provati
sulle esche**.

Si arriva da **Sicurezza › Honeypot**, che si apre su questa pagina, **Chi ha provato a entrare**; accanto, staccata, la
scheda [Esche](pagine/protezione-esche.md). Solo amministratori. Nessuna schermata nel manuale.

## I tre riquadri in alto

- **Tentativi negli ultimi 7 giorni**: quanti, quanti oggi e da quanti indirizzi.
- **Bloccati adesso**: quanti indirizzi sono bloccati. Sotto: ▲ quanti sono **sopra la soglia adesso**, oppure quanti
  l'**hanno superata negli ultimi 7 giorni**, e se il blocco automatico è acceso o spento.
- **Esche accese**: quante, con il collegamento alla scheda Esche.

## Soglie, avvisi e blocco automatico

Una riga per strada (**Pagina web**, **SSH**, **Filtro di rete**, **Esche**), con cosa si conta e due numeri:

| Campo | Che cosa fa |
|---|---|
| **Avviso da** | Da quanti tentativi dello stesso indirizzo, dentro la finestra, parte l'avviso. |
| **Blocco automatico da** | Da quanti tentativi l'indirizzo viene bloccato da solo. Si scrive solo a blocco acceso. |
| **Finestra** | In quanti minuti si contano i tentativi (di serie 10). |
| **Avvisi: accesi / spenti** | Accende o spegne gli avvisi dei tentativi. Accanto si legge il canale (email, webhook) o «▲ nessun canale acceso: non partono»: i canali si configurano in **Impostazioni › Notifiche**. |
| **Blocco automatico: acceso / spento** | Di serie spento. Acceso, chi supera la soglia di blocco finisce da solo fra i bloccati. |
| **dura** | **finché non lo sblocco io** (resta anche dopo un riavvio), **24 ore** o **7 giorni**. |
| **Conserva le password provate sulle esche** | Di serie spento. Acceso, nome e password provati sulle esche di OpenCanary si conservano cifrati per i giorni scritti accanto. |

Niente cambia finché non si preme **Salva**; le soglie nuove valgono dal giro dopo (due minuti).

**Cosa blocca il blocco**: tutto ciò che arriva da quell'indirizzo verso questa macchina (pagina, SSH, esche), non solo
le esche. **Chi non viene mai bloccato da solo**: questa macchina e i suoi container, il collegamento di gestione
(NetBird/DA-Link), il gateway, i «sempre ammessi» del filtro, i fidati e ogni indirizzo da cui qualcuno è entrato in
DA-IPAM negli ultimi 30 giorni.

## Bloccati e Fidati

- **Bloccati**: gli indirizzi bloccati. Sotto ognuno: **automatico** (quando, perché, fino a quando) oppure **a mano**
  (quanto manca). **Sblocca** lo libera subito: i tentativi fatti prima non lo fanno ribloccare.
- **Fidati (mai bloccati)**: gli indirizzi e le reti che non vengono mai bloccati (i nostri scanner, il monitoraggio).
  Si scrivono a mano nel campo in fondo, **Aggiungi**; **Togli da «mai bloccati»** li toglie. Gli avvisi per loro
  partono lo stesso.

## Chi ha provato a entrare

Una riga per strada e indirizzo, negli ultimi 7 giorni.

| Colonna | Che cosa dice |
|---|---|
| **Indirizzo** | Da dove è arrivato il tentativo. |
| **Chi è** | Il nome in inventario, «questa macchina», «un container di questa macchina» o «sconosciuto». |
| **Da dove ha provato** | **Pagina web**, **SSH**, **Filtro di rete** o **Esca**. |
| **Dove** | «questa appliance», oppure il nome dell'[honeypot](pagine/protezione-honeypot.md) toccato e il suo indirizzo. |
| **Tentativi** | Quanti, nei 7 giorni. |
| **Nomi provati** | I nomi utente usati. |
| **Porte** | Le porte toccate. |
| **Primo**, **Ultimo** | Il primo e l'ultimo tentativo. |
| **Il più in N min** | Il momento peggiore: quanti tentativi nella finestra più piena, e quando. |
| **Stato** | ■ **bloccato**, ▲ **sopra soglia adesso**, ▲ **ha superato la soglia** (nei 7 giorni, adesso è fermo), ○ **sotto soglia**, ● **nostro, non conta**. |
| **Azioni** | **Blocca** con una durata, **Sblocca**, **Non bloccare mai**. |

## Credenziali provate sulle esche

Compare pieno solo se **Conserva le password** è acceso e le esche le fa OpenCanary, o ci sono [honeypot distribuiti](pagine/protezione-honeypot.md). Una riga per tentativo: **Quando**,
**Indirizzo**, **Chi è**, **Esca**, **Programma** (la versione del client SSH, il browser), **Nome**, **Password**.

Le password sono nascoste (pallini e lunghezza). **Mostra le password** le fa vedere in chiaro: ogni apertura viene
scritta nel registro della protezione, con chi l'ha fatta. **Nascondi** le toglie dallo schermo.

Fra le password provate può esserci quella vera di una persona che ha sbagliato macchina: per questo stanno cifrate, le
vede solo un amministratore e si cancellano da sole dopo i giorni scelti. Dal login vero di DA-IPAM e dall'SSH vero non
si conserva mai nessuna password.

## Come si fa

- **Far partire un avviso prima o dopo**: cambia **Avviso da** nella riga della strada e **Salva**.
- **Bloccare da solo chi insiste**: accendi **Blocco automatico**, scegli le soglie e la durata, **Salva**.
- **Liberare un indirizzo bloccato**: **Sblocca** in **Bloccati**.
- **Non far bloccare mai un nostro sistema**: scrivilo in **Fidati** e **Aggiungi**, oppure **Non bloccare mai** sulla
  sua riga.
- **Vedere con che nome e password ha provato qualcuno**: accendi **Conserva le password**, **Salva**; da lì in poi le
  righe compaiono in **Credenziali provate sulle esche**; **Mostra le password** per leggerle.

## Cosa vogliono dire i segni

- ■ **bloccato**.
- ▲ **sopra soglia adesso**: ha superato la soglia di avviso dentro la finestra.
- ▲ **ha superato la soglia**: l'ha superata negli ultimi 7 giorni; adesso è fermo.
- ○ **sotto soglia**.
- ● **nostro, non conta**: la macchina stessa o un suo container.

## Da dove arrivano i dati

I login falliti della pagina, il registro di SSH, gli indirizzi scartati dal filtro e i contatti con le esche, raccolti
ogni due minuti; quelli con gli honeypot delle sonde ogni cinque. Le password, solo dalle esche di OpenCanary e dagli honeypot
distribuiti, e solo se accese.

## Se la pagina è vuota

**Nessun tentativo negli ultimi 7 giorni**: è il caso migliore. Se accanto ad **Avvisi** c'è «▲ nessun canale acceso»,
gli avvisi non partono finché non si accende un canale in Impostazioni › Notifiche. Se **Blocco automatico** non si
può accendere, DA-IPAM non gira su un'appliance che permette il blocco.
