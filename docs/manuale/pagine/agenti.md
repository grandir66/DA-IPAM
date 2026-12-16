---
percorso: /agenti
titolo: Agenti — chi non ha le parti di base
versione: 0.9.1582
aggiornata: 2026-12-16
---

## A cosa serve

Dove: menu **Apparati › Agenti**. Solo per gli amministratori.

Elenca client e server, di qualunque sistema, con l'utente, gli agenti installati e l'ultima volta che il computer è stato visto. Chi ha più mancanze sta in cima.

- **Riquadri in alto**: quanti computer sono senza quell'agente. Un clic filtra la tabella; un altro clic toglie il filtro.
- **✓ attivo**: l'agente si è sentito negli ultimi 7 giorni.
- **◐ fermo da N g**: è installato, ma non si sente da più di 7 giorni. «Mai sentito» vuol dire registrato e mai collegato.
- **✕ manca**: nessuna traccia di quell'agente per questo computer.
- **? …**: non si sa, col motivo. Succede con Chocolatey quando il computer non risponde a WinRM o non è mai stato provato.
- **– non richiesto**: su quel sistema la mancanza non si segnala. Wazuh e GLPI si pretendono ovunque, ESET e Chocolatey su Windows, MeshCentral mai.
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

La pagina legge solo dati che IPAM ha già: non si collega ai computer e non installa niente. Un agente di cui l'installazione non riceve dati non ha colonna.

## Un computer, una riga

Un computer che cambia indirizzo, rete o dock resta una riga sola: accanto all'indirizzo di adesso, **+N IP** dice su quanti
altri è stato visto (passa il mouse per leggerli). Si riconosce dal nome, dal seriale e dalle schede di rete lette dagli
agenti; senza agente, dallo stesso MAC. Sotto un nome che non distingue («mac») compare il seriale, o il MAC.

Un Mac o un telefono **senza agente** che entra in un'altra rete si presenta con un altro MAC e lo stesso nome di tutti gli
altri: lì IPAM non può sapere che è lo stesso, e resta una riga a parte finché non gli si installa un agente o gli si dà un nome.
