import { Suspense } from "react";
import { ScansioniVaClient } from "@/components/scansioni/scansioni-va-client";

export const metadata = {
  title: "Scansioni VA — DA-IPAM",
};

export default function ScansioniVaPage() {
  // `useSearchParams` (la scheda aperta) vuole un confine Suspense.
  return <Suspense fallback={null}><ScansioniVaClient /></Suspense>;
}
