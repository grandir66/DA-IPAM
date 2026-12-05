import Link from "@/components/link";
import { Pannello, TempoRelativo } from "@/components/shared/console";
import { RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Segno, SoloAdmin } from "@/components/protezione/pezzi";
import { SoloDa } from "@/components/protezione/solo-da";
import { indirizziUtenti } from "@/lib/accesso/indirizzi-utente";
import { eAdmin } from "@/lib/permessi/ruolo";
import { ultimiAccessi } from "@/lib/protezione/utenti-accessi";
import { leggiProtezione } from "../leggi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Utenti che possono entrare — DA-IPAM" };

export default async function UtentiProtezionePage() {
  const quadro = await leggiProtezione();
  if (!quadro) return <SoloAdmin />;
  const u = quadro.utenti;
  const admin = u.filter((x) => eAdmin(x.ruolo));
  const senzaSeconda = admin.filter((x) => !x.secondaVerifica).length;
  const elenchi = indirizziUtenti();
  const accessi = ultimiAccessi();
  return (
    <div className="space-y-3">
      <h1 className="sr-only">Utenti che possono entrare</h1>
      <div className="grid gap-3 xl:grid-cols-3">
        <RiquadroTestata titolo="Possono entrare" grande={`${conta(u.length, "utente", "utenti")}, ${conta(admin.length, "amministratore", "amministratori")}`}>
          <span className="text-muted-foreground">Creare un utente o cambiargli ruolo e password si fa in Impostazioni › Utenti.</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Amministratori senza seconda verifica" grande={`${senzaSeconda} su ${admin.length}`}>
          {senzaSeconda === 0 ? <span className={SEGNO_OK}>✓ nessuno entra con la sola password</span> : <span className={SEGNO_ATTENZIONE}>▲ entrano con la sola password</span>}
        </RiquadroTestata>
        <RiquadroTestata titolo="Legati a un indirizzo" grande={conta(u.filter((x) => (elenchi[String(x.id)] ?? []).length > 0).length, "utente", "utenti")}>
          <span className="text-muted-foreground">Con «Solo da» un utente entra solo dagli indirizzi scelti. NetBird/DA-Link passa sempre.</span>
        </RiquadroTestata>
      </div>
      <Pannello
        titolo="Chi può entrare"
        conteggio={u.length}
        sottotitolo="«Solo da» limita gli indirizzi da cui un utente entra; NetBird/DA-Link passa sempre. Vale con le porte interne chiuse."
        corpoClassName="p-0"
        azioni={
          <Link href="/settings?tab=utenti" className="inline-flex h-9 items-center rounded-lg border-2 border-foreground/60 px-3 text-sm font-semibold hover:bg-muted">
            Gestisci utenti (Impostazioni › Utenti)
          </Link>
        }
        piede="Creare un utente, cambiare ruolo e password si fa in Impostazioni › Utenti: un posto solo."
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Utente</TableHead>
              <TableHead>Ruolo</TableHead>
              <TableHead>Seconda verifica</TableHead>
              <TableHead>Ultimo accesso</TableHead>
              <TableHead>Da dove</TableHead>
              <TableHead>Solo da</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {u.map((x) => (
              <TableRow key={x.id}>
                <TableCell className="font-semibold">{x.nome}</TableCell>
                <TableCell>{x.ruolo}</TableCell>
                <TableCell>
                  {x.secondaVerifica ? <Segno tono="vuoto" segno="○">accesa</Segno> : eAdmin(x.ruolo) ? <Segno tono="avviso" segno="▲">spenta</Segno> : <Segno tono="vuoto" segno="–">spenta</Segno>}
                </TableCell>
                <TableCell>{x.ultimoAccesso ? <TempoRelativo data={x.ultimoAccesso} /> : <span className="text-muted-foreground">mai</span>}</TableCell>
                <TableCell className="font-mono text-[13px]">{accessi.get(x.nome)?.ip ?? <span className="font-sans text-muted-foreground">non registrato</span>}</TableCell>
                <TableCell><SoloDa utenteId={x.id} nome={x.nome} indirizzi={elenchi[String(x.id)] ?? []} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Pannello>
    </div>
  );
}
