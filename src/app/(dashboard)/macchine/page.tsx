import { PaginaMacchine } from "@/components/macchine/pagina-macchine";

export const metadata = { title: "Macchine — DA-IPAM" };

/** «Macchine» (Riccardo, 16/12/2026, tavola approvata): quali macchine virtuali girano, su quale hypervisor e cosa fanno. */
export default function MacchinePage() {
  return (
    <div>
      <h1 className="sr-only">Macchine</h1>
      <PaginaMacchine />
    </div>
  );
}
