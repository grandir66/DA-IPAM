---
percorso: /falle
titolo: Falle del momento — server esposti alle vulnerabilità sfruttate adesso
versione: 0.9.1559
aggiornata: 2026-12-13
---

## A cosa serve

Dice quali server dell'installazione sono esposti alle vulnerabilità sfruttate in queste settimane (NemesIIS,
PHP2Shell, Java4Shell e le altre in fondo alla pagina). È riservata agli **amministratori** e non fa prove nuove sulla
rete: legge i servizi che le sonde hanno già visto e il sistema operativo di ogni host.

## Cosa si vede {#voci}

- **Server IIS con ASP.NET**, **Windows 2012 e 2012 R2**, **Tentativi sulle esche mirate**: i tre numeri in testa.
  L'ultimo porta a «Chi ha provato a entrare».
- **Server esposti**: una riga per server, i più gravi in cima. **Cosa espone** è ciò che il server ha risposto (IIS,
  PHP, Tomcat, FortiManager, con la porta); **Falle che lo riguardano** sono le vulnerabilità di quel prodotto.
- **Stato**: ■ **senza patch** per i Windows 2012 e 2012 R2, che non ricevono più aggiornamenti; ▲ **da verificare**
  per tutti gli altri, perché da fuori le patch installate non si vedono.
- **Vulnerabilità seguite**: cosa colpisce ognuna, da quando è sfruttata e quale esca di Protezione › Esche la
  riconosce.

## Cosa fare

Su un server ▲ si controlla che siano installati gli aggiornamenti di dicembre (per IIS: quelli di .NET Framework e
quelli cumulativi di Windows, poi il riavvio). Un server ■ va tolto da internet o spostato su un Windows supportato.
