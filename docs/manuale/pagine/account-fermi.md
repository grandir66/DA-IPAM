---
percorso: /account-fermi
titolo: Account fermi — utenti e computer di AD da proporre per la pulizia
versione: 0.9.1563
aggiornata: 2026-12-14
---

## A cosa serve

Dove: menu **Dominio › Account fermi**. Solo per gli amministratori.

Elenca gli utenti e i computer di Active Directory che non entrano da più di 60 giorni (o 30, 90, 180: la soglia si sceglie in alto a destra), compresi quelli mai entrati, i più vecchi in cima. Serve a proporre la pulizia all'IT del cliente.

- **Stato**: ■ attivo è un account ancora abilitato, il primo da valutare; □ disattivo è già spento in AD.
- **Utenti e Computer**: due schede in alto, ognuna col suo conteggio.
- **In rete** (solo Computer): «▲ risponde a 10.x.x.x» vuol dire che il computer, fermo in AD, risponde ancora sulla rete nelle ultime 24 ore. Non va cancellato a occhi chiusi: forse è fuori dominio o usa un altro account.
- **Esporta CSV**: lo stesso elenco, con la soglia e il filtro scelti, da mandare al cliente.

La pagina non cambia niente in Active Directory: la cancellazione si fa lì. L'ultimo accesso è quello che legge la sincronizzazione di Active Directory (`lastLogonTimestamp`, che AD aggiorna con un ritardo fino a 14 giorni).
