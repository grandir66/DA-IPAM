import { auth } from "@/lib/auth";
import { getServerTenantCode } from "@/lib/api-tenant";
import { getTenantDb } from "@/lib/db-tenant";
import Link from "@/components/link";
import { SoloAdmin } from "@/components/protezione/pezzi";
import { eAdmin } from "@/lib/permessi/ruolo";
import { componiAdesso, destinatari, rapportoAcceso, storico, type Invio } from "@/lib/rapporto/rapporto";
import { indirizzoIpam, nomeCliente } from "@/lib/rapporto/job";
import { ComandiRapporto } from "@/components/rapporto/comandi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rapporto settimanale — DA-IPAM" };

/**
 * Rapporto settimanale (Riccardo, 14-15/12/2026): l'anteprima è il rapporto vero, composto adesso dagli stessi
 * fatti che partono per posta il lunedì alle 7:00 (se acceso in Opzioni).
 */
export default async function RapportoPage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (!eAdmin(ruolo)) return <SoloAdmin />;
  const codice = await getServerTenantCode();
  const db = getTenantDb(codice);
  const acceso = rapportoAcceso(db);
  const dest = destinatari(db);
  const invii: Invio[] = storico(db);
  let html = "";
  let errore = "";
  try {
    html = (await componiAdesso(db, { cliente: nomeCliente(codice), url: indirizzoIpam() })).html;
  } catch (e) {
    errore = e instanceof Error ? e.message : String(e);
    console.error("[rapporto] anteprima non composta:", e);
  }
  const ora = (s: string) => new Date(s.replace(" ", "T") + "Z").toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-5 p-6">
      <div>
        <h1 className="text-xl font-semibold">Rapporto settimanale</h1>
        <p className="text-[13px] text-muted-foreground">
          {acceso ? "■ Acceso: parte il lunedì alle 7:00." : "● Spento: si accende in "}
          {!acceso && <Link href="/settings/opzioni#automatismo.rapporto_settimanale" className="underline">Opzioni › Rapporto settimanale</Link>}
          {" "}Per posta {dest.a.length ? `a ${dest.a.join(", ")}` : "— nessun destinatario: scrivilo qui sotto"}.
        </p>
      </div>

      <ComandiRapporto destinatari={dest.a.join(", ")} daNotifiche={dest.daNotifiche} />
      <div className="flex gap-3 text-[13px]">
        <a href="/api/rapporto?pdf=tecnico" className="rounded-md border px-3 py-1.5 hover:bg-muted">Scarica PDF tecnico</a>
        <a href="/api/rapporto?pdf=cliente" className="rounded-md border px-3 py-1.5 hover:bg-muted">Scarica PDF per il cliente</a>
      </div>

      {invii.length > 0 && (
        <table className="w-full max-w-[820px] text-[13px]">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1">Inviato</th><th>A</th><th>Esito</th></tr></thead>
          <tbody>
            {invii.map((i) => (
              <tr key={i.il} className="border-t">
                <td className="py-1">{ora(i.il)}</td>
                <td className="font-mono">{i.a.join(", ")}</td>
                <td>{i.ok ? "✓ inviato" : `■ ${i.esito}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="rounded-md border bg-white p-4">
        <div className="mb-3 text-[12px] text-muted-foreground">Anteprima della posta che partirebbe adesso; i due PDF vanno in allegato.</div>
        {errore ? <p className="text-[13px]">■ Rapporto non composto: {errore}</p> : <div dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    </div>
  );
}
