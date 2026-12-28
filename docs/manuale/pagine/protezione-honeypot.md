---
percorso: /protezione/honeypot
titolo: Honeypot distribuiti — macchine finte nelle reti
versione: 0.9.1641
aggiornata: 2026-12-28
---

## A cosa serve

Mette nelle reti delle **macchine finte**, con un nome e dei finti servizi credibili. Nessuno ha un motivo buono per
collegarsi: chi lo fa sta esplorando la rete, e compare in [Chi ha provato a entrare](pagine/protezione-tentativi.md).

Gli honeypot stanno sulle **sonde di traffico** (pagina [Traffico](pagine/traffico.md)): una sonda ne ospita fino a 32, anche
in VLAN diverse. Le [esche](pagine/protezione-esche.md) sono un'altra cosa: finti servizi su questa appliance.

Si arriva da **Sicurezza › Honeypot distribuiti**. Solo amministratori. Nessuna schermata nel manuale.

## I tre riquadri

- **Honeypot in rete**: quanti sono accesi, su quante sonde, e quanti non rispondono (▲).
- **Reti coperte**: in quante reti di DA-IPAM c'è un honeypot acceso.
- **Contatti negli ultimi 7 giorni**: quanti e da quanti indirizzi. Le scansioni di DA-IPAM non si contano.

## Il pannello «Honeypot»

Un clic su una riga apre gli ultimi 100 contatti ricevuti: quando, da chi, su quale finto servizio, con quale nome.

| Colonna | Che cosa dice |
|---|---|
| **Nome** | Il nome dato all'honeypot; compare anche nell'elenco degli IP. |
| **Rete**, **VLAN**, **Indirizzo** | Dove sta. |
| **Sembra** | A che cosa assomiglia: Server Windows, NAS, Sito web… |
| **Finti servizi** | Quanti ne presenta (l'elenco compare passando sopra col mouse). |
| **Sonda** | Chi lo ospita. |
| **Stato** | ● **acceso**, ○ **spento**, ▲ col motivo: vedi sotto. |
| **Ultimo contatto**, **Contatti (7 giorni)** | Quando e quante volte è stato toccato. |
| **Azioni** | **Modifica** (dentro c'è anche **Togli l'honeypot**), **Spegni** o **Accendi**. |

## Aggiungere un honeypot

**Aggiungi honeypot** apre il modulo; da **Reti senza honeypot**, **Metti un honeypot** lo apre già compilato.

1. **Rete**: DA-IPAM propone un indirizzo che non conosce come usato, la VLAN e la sonda che ci arriva.
2. **Sembra**: sceglie i finti servizi e propone un nome. Si possono cambiare tutti e due.
3. **Accendi**: la sonda chiede alla rete se l'indirizzo è libero, poi lo accende. Può volerci mezzo minuto.

Se l'indirizzo risulta usato da un'altra macchina, o la sonda non riesce, niente cambia e il modulo dice perché.

L'honeypot non ha gateway: risponde solo nella sua rete. L'indirizzo resta segnato come honeypot nell'elenco degli IP.

## Il pannello «Reti senza honeypot»

Le reti private di DA-IPAM dove non ce n'è uno acceso, con i dispositivi e le sonde che ci arrivano (quelle che negli
ultimi 14 giorni hanno visto indirizzi di quella rete). **serve una sonda** vuol dire che nessuna ci arriva.

## Il pannello «Sonde»

**Pronta** dice se la sonda può ospitare honeypot. **Prepara** dà un comando solo, da incollare una volta sulla sonda da
root: la porta alla versione di DA-IPAM e la prepara. Vale un'ora e si vede solo quando si genera. Alla sonda serve una scheda
di rete in più, attaccata alle reti; se manca, il comando si ferma e dice come aggiungerla.

Una sonda nuova nasce già pronta con la spunta **Ospita anche honeypot** in Traffico › **Aggiungi una sonda**.

## Cosa vogliono dire i segni

- ● **acceso**; ○ **spento**.
- ▲ **la sonda non risponde**: DA-IPAM non riesce a parlarle; l'honeypot può essere ancora acceso.
- ▲ **indirizzo già usato**: un'altra macchina ha preso lo stesso indirizzo.
- ▲ **la VLAN non arriva**: in dieci minuti non è passato nemmeno un pacchetto. Di solito la VLAN non è permessa sulla porta
  dello switch o sul bridge a cui è attaccata la sonda.
- ▲ **servizio fermo**: sulla sonda i finti servizi non girano.
- ▲ **non è sulla sonda**: la sonda non ha quell'indirizzo; **Spegni** e poi **Accendi** glielo rimanda.

## Le password provate

Si conservano solo se è acceso **Conserva le password** in [Chi ha provato a entrare](pagine/protezione-tentativi.md). La sonda
le cifra appena arrivano con una chiave che può solo cifrare: non le può rileggere. Le legge soltanto DA-IPAM, con le stesse
regole delle esche: solo amministratori, ogni apertura scritta nel registro, cancellate dopo i giorni scelti.

## Se la pagina è vuota

**Nessuna sonda**: gli honeypot stanno sulle sonde di traffico, se ne aggiunge una da Traffico. Se il pulsante **Aggiungi
honeypot** è spento, nessuna sonda è pronta: premi **Prepara** sulla sua riga.
