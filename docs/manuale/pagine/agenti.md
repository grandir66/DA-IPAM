---
percorso: /agenti
titolo: Agenti — chi non ha le parti di base
versione: 0.9.1612
aggiornata: 2026-12-17
---

## A cosa serve

Dove: menu **Apparati › Agenti**. Solo per gli amministratori.

Elenca client e server, di qualunque sistema, con l'utente, gli agenti installati e l'ultima volta che il computer è stato visto. Chi ha più mancanze sta in cima.

- **Riquadri in alto**: quanti computer sono senza quell'agente. Un clic filtra la tabella; un altro clic toglie il filtro.
- **✓ attivo**: l'agente si è sentito negli ultimi 7 giorni.
- **◐ fermo da N g**: è installato, ma non si sente da più di 7 giorni. «Mai sentito» vuol dire registrato e mai collegato.
- **✕ manca**: nessuna traccia di quell'agente per questo computer.
- **? …**: non si sa, col motivo. Succede con Chocolatey quando il computer non risponde a WinRM o non è mai stato provato.
- **– non richiesto**: su quel sistema la mancanza non si segnala. Wazuh e GLPI si pretendono ovunque, ESET e Chocolatey su Windows, MeshCentral mai. Sysmon si mostra solo sui Windows e, se manca, non conta fra le mancanze.
- **Sistema**: vale nell'ordine un agente sentito di recente, ciò che IPAM ha accertato (Active Directory, WinRM, SSH), un agente fermo, la scansione. Col segno **≈** il sistema è dedotto dal nome o dalla rete: nessuno l'ha letto. Fermandosi col mouse si vede da dove viene.
- **Intestazioni**: restano ferme mentre si scorre. Un clic ordina per quella colonna, il secondo inverte, il terzo torna all'ordine di partenza. Sulle colonne degli agenti vengono prima le mancanze, poi i fermi.
- **Active Directory**: «nel dominio» se il computer ha un account in AD, «no» se è un Windows senza account, «fermo» se l'account non accede da più di 45 giorni, «disattivato» se è spento in AD. Il confronto è sul nome del computer. Chi è fuori dal dominio non conta fra le mancanze. La colonna c'è solo se IPAM legge un dominio.
- **Utente**: quello assegnato o abituale di Apparati; se non c'è, l'account con più accessi negli ultimi 30 giorni.
- **Visto**: la data più recente fra la rete e gli agenti, con chi l'ha data. Un portatile fuori ufficio resta così visibile.
- **Anche non visti da 30 giorni**: di serie la pagina li lascia fuori.
- **Esporta CSV**: lo stesso elenco, coi filtri scelti.

In fondo, **Agenti senza un computer in IPAM**: l'agente c'è, ma nessun computer ha quel nome o quel seriale.
L'indirizzo e il MAC non contano, perché cambiano con Wi-Fi, cavo, dock e VPN. Solo per le macchine virtuali vale anche la
scheda di rete virtuale. Un agente registrato due volte (PC rinominato o reinstallato) conta una volta: la registrazione viva.

Aprendola, la pagina legge solo dati che IPAM ha già: non si collega ai computer. Installa solo Wazuh e Sysmon, quando lo chiedi tu. Un agente di cui l'installazione non riceve dati non ha colonna.

## Installare Wazuh

Pulsante **Installa Wazuh…**, in alto a destra nella tabella. Le macchine senza Wazuh sono divise in tre gruppi:

- **Può farlo IPAM**: c'è una credenziale WinRM (Windows) o SSH (Linux, Mac) **già verificata** su quel computer. Spunta e premi **Installa su N computer**. IPAM non prova altre password e non usa l'account del dominio. Chi non si vede da più di 7 giorni non è spuntato.
- **Serve un comando**: uno per sistema, uguale per tutte le macchine. **Copia comando** e incollalo nel terminale (su Windows, PowerShell aperto come amministratore); **Scarica** dà lo stesso script in un file.
- **Esclusi**: il server di Wazuh.

Le macchine si fanno una alla volta e la finestra si può chiudere. L'esito è **✓ attivo in Wazuh** solo quando l'agente si è presentato al server. **◐ installato, non si è ancora sentito** diventa **✕ non arriva a Wazuh** dopo 10 minuti: di solito il computer non raggiunge il server sulle porte 1514 e 1515. Se non è riuscito c'è il motivo, con **Riprova** e **Registro**. Un utente SSH che non è root passa da `sudo`. Una macchina che accetta solo la chiave SSH si fa con una [credenziale a chiave](pagine/credentials.md#finestra): l'utente dev'essere root, o avere `sudo` senza password.

Niente parte da solo. Se DA-IPAM si riavvia durante un'installazione, le macchine in coda risultano non riuscite: premi **Riprova**.
Un Wazuh **fermo** non è fra questi: è già installato, va riavviato sul computer.

## Installare Sysmon

Sysmon è un componente di Microsoft che registra i programmi avviati, le connessioni, i nomi cercati e l'avvio automatico, con l'utente. Non registra il contenuto dei file né gli appunti. Gli eventi escono dall'agente Wazuh di quel computer e si leggono in [SIEM › Attività dei computer](pagine/siem-area.md).

Pulsante **Installa Sysmon…**, accanto a Installa Wazuh. I Windows senza Sysmon sono divisi in tre gruppi:

- **Può farlo IPAM**: Wazuh è acceso e c'è una credenziale WinRM già verificata. I client sono già spuntati, i server no. Su Windows 11 e Server 2025 aggiornati Sysmon è una funzione del sistema; sugli altri il computer lo scarica da Microsoft (serve Internet) e la firma viene controllata.
- **Serve un comando sul computer**: **Copia comando** e incollalo in PowerShell aperto come amministratore, oppure **Scarica**.
- **Prima serve Wazuh acceso**: senza, gli eventi resterebbero sul computer.

L'esito è **✓ attivo, gli eventi arrivano** solo quando ne è arrivato uno. Dopo 10 minuti senza eventi diventa **✕ non arrivano eventi**: controlla Wazuh su quel computer. L'installazione riavvia il servizio Wazuh, non il computer. Se Wazuh non riparte, la sua configurazione torna com'era.

## Un computer, una riga

Un computer che cambia indirizzo, rete o dock resta una riga sola: accanto all'indirizzo di adesso, **+N IP** dice su quanti
altri è stato visto (passa il mouse per leggerli). Si riconosce dal nome, dal seriale e dalle schede di rete lette dagli
agenti; senza agente, dallo stesso MAC. Sotto un nome che non distingue («mac») compare il seriale, o il MAC.

Un Mac o un telefono **senza agente** che entra in un'altra rete si presenta con un altro MAC e lo stesso nome di tutti gli
altri: lì IPAM non può sapere che è lo stesso, e resta una riga a parte finché non gli si installa un agente o gli si dà un nome.
