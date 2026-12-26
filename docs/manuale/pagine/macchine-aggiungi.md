---
percorso: /macchine/aggiungi
titolo: Aggiungi hypervisor — collegare un vCenter, un ESXi o un Proxmox
versione: 0.9.1637
aggiornata: 2026-12-26
---

## A cosa serve

Dove: menu **Rete › Apparati › Hypervisor**, pulsante **+ Aggiungi hypervisor**. Solo per gli amministratori.

Collega un hypervisor a IPAM in una pagina sola: si scrive dov'è e con quale utente si entra, si prova il collegamento e
si crea. Dopo la prima lettura le sue macchine virtuali compaiono nella pagina [Hypervisor](macchine.md).

## I cinque passi

1. **Cosa è**: **VMware vCenter** (tutti gli host e le macchine del vCenter), **VMware ESXi** (un host da solo) o
   **Proxmox VE** (un nodo o un cluster). La scelta mette da sola la porta giusta.
2. **Dove è**: indirizzo (IP o nome) e porta: 443 per VMware, 8006 per Proxmox. Il **Nome** è facoltativo: se resta
   vuoto si usa l'indirizzo.
3. **Accesso**: utente e password. Basta un utente di sola lettura: IPAM legge e non cambia niente. Per Proxmox, un
   utente senza `@` vale come `utente@pam`.
4. **Collegamento**: **Collegati** prova tre cose in fila (rete, certificato, login) e si ferma alla prima che non va.
   **✓** riuscita, **✕** non riuscita col motivo, **○** non ancora provata.
5. **Crea e leggi**: si accende solo quando i tre passi sono riusciti. Crea l'apparato con il suo accesso e avvia la
   prima lettura, poi torna alla pagina Hypervisor.

Cambiando tipo, indirizzo, porta, utente o password il collegamento va riprovato.

## Il certificato autofirmato

Con VMware, se il certificato è autofirmato, compare un riquadro con la sua **impronta SHA256**. Va confrontata con
quella che mostra il browser aprendo il vCenter o l'ESXi (lucchetto › certificato › SHA-256): se è uguale si preme
**È lui, fidati** e la prova riparte da sola. Se è diversa non si conferma: a quell'indirizzo sta rispondendo qualcos'altro.

Con Proxmox il certificato si mostra, ma non chiede conferma.

## Se non riesce

- **Rete**: IPAM non arriva a quell'indirizzo su quella porta. Va aperta la strada sul firewall, o la porta è sbagliata.
- **Login**: utente o password rifiutati, oppure l'utente non può leggere. Il motivo è scritto nella riga.
- **«la prima lettura non è partita»**: l'apparato c'è, la lettura si lancia con **Aggiorna** dalla sua scheda.
