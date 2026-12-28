"use client";

import Link from "@/components/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { useSession } from "next-auth/react";
import { IstanzaCorrente } from "./tenant-switcher";
import { SelettoreProfilo, useTecnico } from "@/components/profili/profilo-tecnico";
import { useSidebar } from "./sidebar-context";
import { useGiri } from "./giri-context";
import {
  Activity,
  LayoutDashboard,
  MailX,
  MailWarning,
  AtSign,
  MailCheck,
  Network,
  Target,
  Scan,
  Key,
  LockKeyhole,
  Settings,
  ServerCog,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  Server,
  Package,
  Users,
  User,
  Link2,
  MapPin,
  FileKey,
  FolderTree,
  Building2,
  ClipboardList,
  Radar,
  Router,
  ShieldAlert,
  Siren,
  KeyRound,
  Workflow,
  ListOrdered,
  EthernetPort,
  BookOpen,
  ShieldCheck,
  Earth,
  Flame,
  Mail,
  MonitorSmartphone,
  ExternalLink,
  Bug,
  History,
  LayoutGrid,
  ShieldHalf,
  Globe,
  Wifi,
  PanelLeftClose,
  PanelLeftOpen,
  Lock,
  type LucideIcon,
  FileCode2,
  Plug,
  Tags,
  ArrowLeftRight,
  Radio,
  PlusCircle, UserX, Settings as IconaImpostazioni, Footprints, ShieldPlus, PackageCheck, Laptop, FileText, Play, CalendarClock, SlidersHorizontal,
  Boxes,
} from "lucide-react";
import { nomeSezione, voceAccesaDallaSezione } from "@/lib/menu/sezioni";
import { Suspense, useState, useEffect, useMemo, useRef } from "react";
import { UserMenu } from "./user-menu";
import { useUrlPerBrowser } from "./url-per-browser";
import { vociApplicativi, vociDatiaMon, type IconaVoce, type ModuloPerMenu } from "@/lib/modules/voci-applicativi";
import { motivoBlocco, presenzeDaModuli, type Presenze, type VoceCondizionata } from "@/lib/modules/voci-condizionate";
import { PRODOTTI_DA_ATTIVARE, hrefDaAttivare, type ChiaveDaAttivare } from "@/lib/modules/da-attivare";
import { AREE_SIEM } from "@/lib/siem/aree";
import { Button } from "@/components/ui/button";

type SubItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Inserisce un separatore visivo PRIMA di questa voce. */
  divider?: string;
  /** Console di un prodotto esterno: nuova scheda (gruppo Applicativi, 19/10). */
  esterno?: boolean;
  /** Numero rosso accanto alla voce (es. allarmi gravi della rete osservata). */
  badge?: number;
  /** Cosa conta il numero, per chi ci passa sopra; senza, «allarmi gravi da prendere in carico». */
  badgeTitolo?: string;
  /** Voce che dipende da un modulo (08/11): la regola sta in `voci-condizionate.ts`. */
  condizione?: VoceCondizionata;
  /** Motivo per cui la voce è grigia e non si apre; lo mette il menu dalla condizione. */
  bloccata?: string | null;
  /** Voce grigia ma apribile: la pagina non ha dati (09/12/2026, aree del SIEM senza eventi). Il testo è il perché. */
  vuota?: string;
};

const ICONE_APPLICATIVI: Record<IconaVoce, LucideIcon> = {
  ShieldCheck, Bug, History, MonitorSmartphone, Activity, ExternalLink,
  Settings: IconaImpostazioni, LayoutDashboard, PlusCircle,
};

// NIS2 (08/12/2026, Riccardo: «quello che adesso è l'inventario deve diventare un capitolo NIS2»; tavola
// docs/proposte/2026-12-08-tavola-apparati-asset-nis2): al posto del gruppo «Inventario». Asset è sotto Apparati,
// Ubicazioni sotto Assegnazione. «Inventario NIS2» è la stessa pagina degli asset nella vista NIS2.
const VISTA_NIS2 = "/inventory?vista=nis2";
const VISTA_ASSET = "/inventory?vista=completa";
const nis2SubItems: readonly SubItem[] = [
  { href: VISTA_NIS2, label: "Inventario NIS2", icon: ShieldCheck },
  { href: "/services", label: "Servizi NIS2", icon: Workflow },
  { href: "/inventory/licenses", label: "Licenze", icon: FileKey },
] as const;

// Rete in aree (Riccardo, 07/12/2026: «una parte estremamente troppo ricca per essere collassata su un'unica voce… sono
// aree che potrebbero essere sezionate in modo più efficace»; tavola docs/proposte/2026-12-07-tavola-menu-aree). Al posto
// di «Network» e «Network Services», sotto l'intestazione «Rete», cinque gruppi. Gli indirizzi delle pagine non cambiano.
// Storia di «Network»: 19/10 nasce il gruppo; 12/11 restava la prima pagina di ogni sezione, le altre in schede; 01/12 le
// pagine nascoste nelle schede salgono a menu («nascondere le cose in un tab le rende ancora più difficili»).

// Indirizzi: le subnet, quale MAC ha quale indirizzo e, col modulo `network_services`, DNS e DHCP (erano il gruppo
// «Network Services»; la sua Panoramica qui si chiama «Servizi DNS e DHCP»).
const indirizziSubItems: readonly SubItem[] = [
  { href: "/networks", label: "Subnet", icon: Network },
  // Era una scheda di Topologia fino al 01/12/2026: ha un dato suo (quale MAC con quale indirizzo).
  { href: "/arp-table", label: "Indirizzi e MAC", icon: ListOrdered },
];
const networkServicesSubItems: readonly SubItem[] = [
  { href: "/network-services", label: "Servizi DNS e DHCP", icon: ServerCog },
  { href: "/dns", label: "DNS", icon: Globe },
  { href: "/dhcp", label: "DHCP", icon: Wifi },
];

// Apparati: cosa c'è in rete e come cambia.
const apparatiSubItems: readonly SubItem[] = [
  // «Apparati» dal 12/11/2026 (Riccardo: «la voce discovery dovrebbe essere apparati o devices»): la pagina è l'elenco
  // degli oggetti, non l'azione di scoprirli. L'indirizzo resta /discovery.
  { href: "/discovery", label: "Apparati", icon: Radar },
  // Asset (08/12/2026): ogni apparato hardware ha il suo asset, si gestiscono insieme. Era la prima voce di «Inventario».
  { href: VISTA_ASSET, label: "Asset", icon: Package },
  // Gli hypervisor con le loro macchine virtuali. Nata «Macchine» sotto Collegamenti; Riccardo, 16/12/2026: «deve chiamarsi
  // Hypervisor ed essere dentro alla struttura dove sono gli apparati». L'indirizzo resta /macchine.
  { href: "/macchine", label: "Hypervisor", icon: Boxes },
  // «Agenti» (Riccardo, 16/12/2026, tavola approvata): client e server con utente, agenti di base e ultima volta visti.
  { href: "/agenti", label: "Agenti", icon: Laptop },
  // Prima era la scheda «Attribuzione» di Apparati: gli apparati classificati male, con la correzione proposta.
  { href: "/controllo-classificazione", label: "Classificazione", icon: Tags },
  { href: "/software", label: "Software", icon: Package },
  // Prima era una scheda di Apparati: cosa è cambiato in rete nel tempo. Il numero «da vedere» sta qui.
  { href: "/network-changes", label: "Cambiamenti", icon: History },
];

// Assegnazione (08/12/2026): chi usa un apparato e dove sta (Riccardo: «abbinare un oggetto a un utente letto da Active
// Directory… fa parte dell'assegnazione degli oggetti»; «anche la parte di ubicazioni ha a che vedere con gli apparati»).
// Abbinamenti e Assegnatari erano in Inventario, poi per un giorno in Apparati; gli indirizzi restano /inventory/….
const assegnazioneSubItems: readonly SubItem[] = [
  { href: "/inventory/abbinamenti", label: "Abbinamenti", icon: Link2 },
  { href: "/inventory/assignees", label: "Assegnatari", icon: User },
  { href: "/inventory/locations", label: "Ubicazioni", icon: MapPin },
];

// Collegamenti: com'è collegata la rete.
const collegamentiSubItems: readonly SubItem[] = [
  { href: "/topology", label: "Topologia", icon: Workflow },
  // «Porte degli switch» e non «Porte»: sotto Traffico c'è «Porte e servizi», che sono le porte TCP.
  { href: "/port-map", label: "Porte degli switch", icon: EthernetPort },
];

// Traffico: cosa passa in rete. Tre voci, una per fonte (Riccardo, 01/12/2026: «si potrebbe separare in voci dedicate»):
// scansioni di IPAM, collector e apparati, sonda sul trunk.
const trafficoSubItems: readonly SubItem[] = [
  { href: "/traffico", label: "Traffico", icon: ArrowLeftRight },
  { href: "/traffico/avvisi", label: "Avvisi di rete", icon: Siren },
  { href: "/traffico/regole", label: "Regole", icon: ListOrdered },
  // Solo amministratori (10/12/2026): passwords e comunità SNMP in chiaro, cifrate; si filtra in `trafficoItems`.
  { href: "/traffico/riservati", label: "Valori riservati", icon: LockKeyhole },
  { href: "/servizi-rete", label: "Porte e servizi", icon: Plug },
  { href: "/arp-table/trunk", label: "Rete rilevata", icon: Radio },
];

// Dominio (07/12/2026): Active Directory (era in Network) e Sicurezza del dominio (era in Sicurezza) in un gruppo solo.
// Dall'08/11 la Health di Active Directory è una scheda di «Sicurezza del dominio».
const dominioSubItems: readonly SubItem[] = [
  { href: "/active-directory", label: "Active Directory", icon: FolderTree },
  { href: "/sicurezza-dominio", label: "Sicurezza del dominio", icon: KeyRound },
  // «Account fermi» (Riccardo, 14/12/2026, tavola approvata): utenti e computer che non entrano da più di 60 giorni.
  { href: "/account-fermi", label: "Account fermi", icon: UserX },
];

// Credenziali (Riccardo, 07/12/2026: «servono in generale ai moduli comuni che vanno da ipam ad ad alla security… non deve
// finire tra i moduli»): sotto Sistema, accanto a Config. Supera il 01/12 («sono parte di network»).
/** Le pagine sotto /inventory che non sono la pagina degli asset (né la scheda di un asset). */
const ALTRE_DI_INVENTORY = ["/inventory/abbinamenti", "/inventory/assignees", "/inventory/locations", "/inventory/licenses"];

const credenzialiSubItems: readonly SubItem[] = [
  { href: "/credentials", label: "Credenziali", icon: Key },
  { href: "/controllers", label: "Controller di rete", icon: Router },
];

// ESVA (02/12/2026, Task V3; tavola del 02/12, oggetto 1): come ESET, un gruppo con quattro voci. C'è solo col modulo
// `esva` acceso per il cliente.
const esvaSubItems: readonly SubItem[] = [
  { href: "/esva", label: "Panoramica", icon: LayoutDashboard },
  { href: "/esva/fermati", label: "Messaggi fermati", icon: MailX },
  { href: "/esva/quarantena", label: "Quarantena", icon: MailWarning },
  { href: "/esva/domini", label: "Domini", icon: AtSign },
];

// Sicurezza (Riccardo, 19/10 sera): le viste di sicurezza in un gruppo solo. «Reti dal trunk»
// qui dal 25/10 (Riccardo): con i rilievi della sonda passiva è una pagina di sicurezza.
// Dall'08/11 (Riccardo) la Health di Active Directory è una scheda di «Sicurezza del dominio»:
// una voce sola, su tutte le installazioni. Vulnerabilità, Scansioni VA e Alert sicurezza
// diventano grigie senza il modulo che le alimenta (`condizione`).
const sicurezzaSubItems: readonly SubItem[] = [
  // Dal 12/11/2026 per domanda e non per motore: cosa c'è da sistemare, cosa ho lanciato, com'è esposta la rete.
  // «Scansioni» = le interne (il VA dall'Edge è una voce a sé dal 30/11/2026). «Rete» dal 01/12/2026 sta sotto Network, in tre voci.
  { href: "/vulnerabilities", label: "Findings", icon: ShieldAlert },
  { href: "/scans", label: "Scansioni", icon: Scan },
  // Esposizione verso internet (Riccardo, 01/12/2026): voce a sé, per tutti i router e firewall insieme, non nella scheda.
  { href: "/esposizione", label: "Esposizione", icon: Earth },
  // «Falle del momento» (Riccardo, 13/12/2026, tavola approvata): i server esposti alle vulnerabilità sfruttate adesso.
  { href: "/falle", label: "Falle del momento", icon: Flame },
  // «Rapporto settimanale» (Riccardo, 15/12/2026): tutti i moduli in una posta col peso dei problemi.
  { href: "/rapporto", label: "Rapporto settimanale", icon: Mail },
  // «Honeypot» (Riccardo, 01/12/2026: «anche se è inglese è più chiaro»; prima «Esche e tentativi»): qui resta chi prova a entrare. Il resto di Protezione (ADR 0041) riguarda
  // l'installazione e sta in fondo al menu, accanto a Impostazioni e Config.
  { href: "/protezione/tentativi", label: "Honeypot", icon: Footprints },
  // «Honeypot distribuiti» (Riccardo, 28/12/2026, tavola approvata): le macchine finte nelle reti, ospitate dalle sonde.
  { href: "/protezione/honeypot", label: "Honeypot distribuiti", icon: Target },
  // Endpoint (Wazuh): grigia senza il modulo che la alimenta (`condizione`).
  // Col SIEM acceso esce dal gruppo (07/12/2026): è la stessa pagina di SIEM → Allarmi.
  { href: "/security-alerts", label: "Alert sicurezza", icon: Siren, condizione: "alert_sicurezza" },
  // «Sicurezza del dominio» dal 07/12/2026 sta nel gruppo «Dominio», sotto Rete.
];

// ESET (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E4; tavola del 01/12, oggetto 1): un gruppo con cinque
// voci, perché ognuna ha un dato suo (le schede nascondono). C'è solo col modulo `eset` acceso per il cliente.
const esetSubItems: readonly SubItem[] = [
  { href: "/eset", label: "Panoramica", icon: LayoutDashboard },
  { href: "/eset/incidenti", label: "Incidenti e rilevamenti", icon: Siren },
  { href: "/eset/vulnerabilita", label: "Vulnerabilità", icon: Bug },
  { href: "/eset/patch", label: "Patch", icon: PackageCheck },
  { href: "/eset/macchine", label: "Macchine", icon: Laptop },
];

// SIEM (Riccardo, 05/12/2026: «le sottovoci sono top insieme agli allarmi… creiamo un frontend utile senza passare da
// wazuh»): Panoramica, Allarmi (la pagina di prima) e una voce per area (`lib/siem/aree.ts`). Tavola del 05/12.
const ICONE_AREE_SIEM: Record<string, LucideIcon> = {
  agenti: Laptop, vulnerabilita: Bug, attivita: Activity, sicurezza: ShieldCheck, ndr: Radar, accessi: KeyRound, vpn: Lock, "file-server": FolderTree,
  microsoft365: Building2, posta: MailCheck, backup: History, applicativi: LayoutGrid, firewall: ShieldHalf, rete: Network,
};
// Le aree senza eventi negli ultimi 30 giorni sono grigie (09/12/2026, Riccardo: «Grigie col dato in memoria»): il
// conto lo tiene in memoria il server, `/api/siem?vista=menu` non legge l'indexer.
function vociSiem(vuote: ReadonlySet<string>): SubItem[] {
  return [
    { href: "/siem", label: "Panoramica", icon: LayoutDashboard },
    { href: "/security-alerts", label: "Allarmi", icon: Siren },
    ...AREE_SIEM.map((a, i) => ({
      href: `/siem/${a.id}`, label: a.nome, icon: ICONE_AREE_SIEM[a.id] ?? ShieldCheck,
      ...(i === 0 ? { divider: "Aree" } : {}),
      ...(vuote.has(a.id) ? { vuota: "nessun evento negli ultimi 30 giorni" } : {}),
    })),
  ];
}

// VA (Riccardo, 02/12/2026: le schede diventano voci): i dati, la gestione delle scansioni e la configurazione sono
// cose diverse e stanno ognuna in una voce. Le tre voci di gestione sono la stessa pagina col suo `?tab=`.
const VA_SCANSIONI = "/vulnerabilities/scansioni";
const VA_CONFIGURAZIONE = "/settings/moduli/edge";
const vaSubItems: readonly SubItem[] = [
  { href: `${VA_SCANSIONI}/rapporto`, label: "Rapporto", icon: FileText },
  { href: `${VA_SCANSIONI}?tab=device`, label: "Nuova scansione", icon: Play },
  { href: `${VA_SCANSIONI}?tab=piano`, label: "Pianificate e ultime", icon: CalendarClock },
  { href: `${VA_SCANSIONI}?tab=registro`, label: "Registro impianti", icon: ClipboardList },
  { href: VA_CONFIGURAZIONE, label: "Configurazione", icon: SlidersHorizontal },
];

const ITEM_BASE =
  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors";
const ITEM_ACTIVE = "bg-sidebar-primary text-sidebar-primary-foreground";
const ITEM_INACTIVE =
  "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";

/** Voce di menu singola: icona + label. In modalità collassata (desktop) mostra solo l'icona. */
function NavItem({
  href,
  icon: Icon,
  label,
  active,
  collapsed,
  onNavigate,
  badgeCount,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  active: boolean;
  collapsed: boolean;
  onNavigate: () => void;
  badgeCount?: number;
}) {
  const hasBadge = badgeCount != null && badgeCount > 0;
  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      className={cn(
        ITEM_BASE,
        "relative",
        active ? ITEM_ACTIVE : ITEM_INACTIVE,
        collapsed && "md:justify-center md:px-0"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className={cn("flex-1", collapsed && "md:hidden")}>{label}</span>
      {hasBadge && (
        <>
          <span
            className={cn(
              "ml-auto inline-flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1",
              collapsed && "md:hidden"
            )}
          >
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
          {collapsed && (
            <span className="hidden md:block absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />
          )}
        </>
      )}
    </Link>
  );
}

/** Intestazione del menu («Dati istanza», «Rete», «Sicurezza», «Gestione», «Sistema»); sparisce a menu compresso. */
function Intestazione({ testo, collapsed }: { testo: string; collapsed: boolean }) {
  return (
    <div className={cn("pt-3 pb-1 px-3", collapsed && "md:hidden")}>
      <div className="border-t border-sidebar-border pt-2">
        <p className="text-[10px] uppercase tracking-wider text-sidebar-foreground/40 font-semibold">{testo}</p>
      </div>
    </div>
  );
}

/**
 * Voce grigia (08/11, Riccardo): manca il modulo che la alimenta. Doppio segnale, testo spento e
 * lucchetto; non si clicca; il motivo nel suggerimento e per i lettori di schermo.
 */
// Le sei pagine di Protezione, in tre blocchi (Riccardo, 02/12/2026): prima erano sei schede sotto una voce sola. Le
// esche e chi ha provato a entrare stanno sotto Sicurezza («Honeypot»), con gli stessi indirizzi di `/protezione/…`.
const protezioneSubItems: readonly SubItem[] = [
  { href: "/protezione", label: "Stato della protezione", icon: ShieldCheck, divider: "Com'è messa" },
  { href: "/protezione/accessi", label: "Chi può collegarsi", icon: KeyRound, divider: "Chi entra" },
  { href: "/protezione/utenti", label: "Utenti e seconda verifica", icon: Users },
  { href: "/protezione/porte", label: "Porte presentate", icon: Plug, divider: "Cosa espone" },
  { href: "/protezione/moduli", label: "Moduli e container", icon: Package },
  { href: "/protezione/sistemi", label: "Sistemi remoti", icon: Globe },
];
const E_DI_PROTEZIONE = (percorso: string): boolean => protezioneSubItems.some((v) => v.href === percorso);

function GruppoProtezione({ pathname, collapsed, onNavigate }: { pathname: string; collapsed: boolean; onNavigate: () => void }) {
  const [aperto, setAperto] = useState(() => E_DI_PROTEZIONE(pathname));
  return (
    <NavGroup icon={ShieldCheck} label="Protezione" items={protezioneSubItems} open={aperto || E_DI_PROTEZIONE(pathname)} setOpen={setAperto} collapsed={collapsed} isActive={(href) => pathname === href} onNavigate={onNavigate} />
  );
}

const E_DI_CREDENZIALI = (percorso: string): boolean => credenzialiSubItems.some((v) => percorso.startsWith(v.href));

function GruppoCredenziali({ pathname, collapsed, onNavigate }: { pathname: string; collapsed: boolean; onNavigate: () => void }) {
  const [aperto, setAperto] = useState(() => E_DI_CREDENZIALI(pathname));
  return (
    <NavGroup icon={Key} label="Credenziali" items={credenzialiSubItems} open={aperto || E_DI_CREDENZIALI(pathname)} setOpen={setAperto} collapsed={collapsed} isActive={(href) => pathname.startsWith(href)} onNavigate={onNavigate} />
  );
}

interface PropVociImpostazioni { pathname: string; isAdmin: boolean; collapsed: boolean; onNavigate: () => void }

function VociImpostazioni({ tab, pathname, isAdmin, collapsed, onNavigate }: PropVociImpostazioni & { tab: string | null }) {
  // Anche le pagine di Config che non stanno sotto /settings («IP esclusi», dal 01/12/2026) accendono la loro voce.
  const nome = nomeSezione(pathname, tab);
  const sezione = pathname.startsWith("/settings") ? nome ?? "Impostazioni" : nome === "Config" || nome === "Impostazioni" ? nome : null;
  return (
    <>
      <NavItem href="/settings" icon={Settings} label="Impostazioni" active={sezione === "Impostazioni"} collapsed={collapsed} onNavigate={onNavigate} />
      {isAdmin && (
        <NavItem href="/settings?tab=scansione" icon={ClipboardList} label="Config" active={sezione === "Config"} collapsed={collapsed} onNavigate={onNavigate} />
      )}
      {/* Credenziali e Controller di rete: qui dal 07/12/2026 (Riccardo), prima in Network. Servono a tutti i moduli. */}
      <GruppoCredenziali pathname={pathname} collapsed={collapsed} onNavigate={onNavigate} />
      {/* Protezione dell'installazione: qui dal 01/12/2026 (Riccardo), prima era sotto Sicurezza. Solo amministratori. */}
      {isAdmin && <GruppoProtezione pathname={pathname} collapsed={collapsed} onNavigate={onNavigate} />}
    </>
  );
}

function VociImpostazioniConTab(p: PropVociImpostazioni) {
  return <VociImpostazioni {...p} tab={useSearchParams()?.get("tab") ?? null} />;
}

/**
 * Modulo non attivo (Riccardo, 05/12/2026: «visualizzati 'greyed' per invogliare alla sottoscrizione»): resta al suo
 * posto, testo spento, bordo tratteggiato e scritta «da attivare» (doppio segnale). Si clicca e apre la pagina del
 * modulo da attivare. Diversa da `VoceBloccata`, che dice cosa manca a una cosa già comprata.
 */
function VoceDaAttivare({ chiave, icon: Icon, active, collapsed, onNavigate }: { chiave: ChiaveDaAttivare; icon: LucideIcon; active: boolean; collapsed: boolean; onNavigate: () => void }) {
  const nome = PRODOTTI_DA_ATTIVARE[chiave].nome;
  return (
    <Link
      href={hrefDaAttivare(chiave)}
      onClick={onNavigate}
      title={`${nome}: modulo da attivare`}
      aria-label={`${nome}: modulo da attivare`}
      className={cn(
        "my-0.5 flex items-center gap-2.5 rounded-md border border-dashed border-sidebar-foreground/30 px-2.5 py-1.5 text-sm text-sidebar-foreground/55 hover:text-sidebar-foreground/80",
        active && "border-solid text-sidebar-foreground/80",
        collapsed && "md:justify-center md:px-0",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className={cn("flex-1", collapsed && "md:hidden")}>{nome}</span>
      <span className={cn("rounded border border-sidebar-foreground/30 px-1.5 text-[11px] leading-5", collapsed && "md:hidden")}>da attivare</span>
    </Link>
  );
}

function VoceBloccata({ label, icon: Icon, motivo }: { label: string; icon: LucideIcon; motivo: string }) {
  return (
    <div
      role="link"
      aria-disabled="true"
      aria-label={`${label}: non disponibile. ${motivo}`}
      title={motivo}
      className="flex items-center gap-2.5 px-2.5 py-2 rounded-md text-sm text-sidebar-foreground/40 cursor-not-allowed select-none"
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="flex-1">{label}</span>
      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </div>
  );
}

/** Lista di sottovoci (riusata sia inline sia nel flyout). */
function SubList({
  items,
  isActive,
  onNavigate,
}: {
  items: readonly SubItem[];
  isActive: (href: string) => boolean;
  onNavigate: () => void;
}) {
  // Attiva solo la voce più precisa: su /patch-management/cve non anche «Panoramica»
  // (/patch-management), su /inventory/assignees non anche «Asset» (19/10).
  const migliore = items
    .filter((i) => !i.esterno && !i.bloccata && isActive(i.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const perBrowser = useUrlPerBrowser();
  return (
    <>
      {items.map((item) => (
        <div key={`${item.href}|${item.label}`}>
          {item.divider && (
            <div className="pt-2 pb-1 px-2.5">
              <p className="text-[10px] uppercase tracking-wider text-sidebar-foreground/40 font-semibold">
                {item.divider}
              </p>
            </div>
          )}
          {item.bloccata ? (
            <VoceBloccata label={item.label} icon={item.icon} motivo={item.bloccata} />
          ) : item.esterno ? (
            <a
              href={perBrowser(item.href)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onNavigate}
              title={`${item.label} (si apre in una scheda nuova)`}
              className={cn("flex items-center gap-2.5 px-2.5 py-2 rounded-md text-sm transition-colors", ITEM_INACTIVE)}
            >
              <item.icon className="h-3.5 w-3.5 shrink-0" />
              {item.label}
            </a>
          ) : (
            <Link
              href={item.href}
              onClick={onNavigate}
              title={item.vuota ? `${item.label}: ${item.vuota}` : undefined}
              className={cn(
                "flex items-center gap-2.5 px-2.5 py-2 rounded-md text-sm transition-colors",
                item.href === migliore ? ITEM_ACTIVE : ITEM_INACTIVE,
                item.vuota && item.href !== migliore && "text-sidebar-foreground/45"
              )}
            >
              <item.icon className="h-3.5 w-3.5 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {/* Doppio segnale (Riccardo è daltonico): testo spento e il trattino «vuota». */}
              {item.vuota && <span className="text-[11px] italic text-sidebar-foreground/45">vuota</span>}
              {item.badge != null && item.badge > 0 && (
                <span
                  title={`${item.badge} ${item.badgeTitolo ?? "allarmi gravi da prendere in carico"}`}
                  className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#8E1B20] px-1 text-[13px] font-bold leading-none text-white"
                >
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              )}
            </Link>
          )}
        </div>
      ))}
    </>
  );
}

/**
 * Gruppo collassabile. Espanso: toggle inline con chevron.
 * Collassato (desktop): solo icona + flyout al hover con le sottovoci.
 * Su mobile resta sempre l'espansione inline (collapsed non si applica).
 *
 * Tastiera (analisi del 19/10, F06): da collassato il flyout dipendeva solo dal
 * mouse; Invio cambiava `open`, ma il ramo inline è nascosto su desktop e le
 * sottovoci restavano invisibili. Ora Invio/Spazio aprono e chiudono il flyout,
 * Tab ci entra (sta subito dopo il pulsante), Escape lo chiude e torna al pulsante,
 * e si chiude quando il fuoco esce dal gruppo.
 */
function NavGroup({
  icon: Icon,
  label,
  items,
  open,
  setOpen,
  collapsed,
  isActive,
  onNavigate,
  bloccato,
}: {
  icon: LucideIcon;
  label: string;
  items: readonly SubItem[];
  /** Gruppo grigio (08/11): manca il modulo che lo alimenta; non si apre, mostra il motivo. */
  bloccato?: string | null;
  open: boolean;
  setOpen: (fn: (o: boolean) => boolean) => void;
  collapsed: boolean;
  isActive: (href: string) => boolean;
  onNavigate: () => void;
}) {
  const anyActive = items.some((d) => isActive(d.href));
  const btnRef = useRef<HTMLButtonElement>(null);
  // Flyout in position:fixed (sfugge al clip orizzontale di nav overflow-y-auto).
  const [flyout, setFlyout] = useState<{ top: number; left: number } | null>(null);

  const showFlyout = () => {
    if (!collapsed) return;
    const el = btnRef.current;
    if (!el || typeof window === "undefined" || window.innerWidth < 768) return; // solo desktop
    const r = el.getBoundingClientRect();
    setFlyout({ top: r.top, left: r.right });
  };
  const hideFlyout = () => setFlyout(null);
  const flyoutDesktop = () => collapsed && typeof window !== "undefined" && window.innerWidth >= 768;

  if (bloccato) {
    return (
      <div className="pt-1">
        <div
          role="button"
          aria-disabled="true"
          aria-label={`${label}: non disponibile. ${bloccato}`}
          title={collapsed ? `${label}: ${bloccato}` : bloccato}
          className={cn(
            ITEM_BASE,
            "w-full text-sidebar-foreground/40 cursor-not-allowed select-none",
            collapsed && "md:justify-center md:px-0"
          )}
        >
          <span className={cn(collapsed && "md:hidden")}>
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <Icon className="h-4 w-4 shrink-0" />
          <span className={cn("flex-1 text-left", collapsed && "md:hidden")}>{label}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="pt-1 relative"
      onMouseEnter={showFlyout}
      onMouseLeave={hideFlyout}
      onKeyDown={(e) => {
        if (e.key === "Escape" && flyout) {
          e.stopPropagation();
          hideFlyout();
          btnRef.current?.focus();
        }
      }}
      onBlur={(e) => {
        if (flyout && !e.currentTarget.contains(e.relatedTarget as Node | null)) hideFlyout();
      }}
    >
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          if (flyoutDesktop()) {
            if (flyout) hideFlyout();
            else showFlyout();
            return;
          }
          setOpen((o) => !o);
        }}
        aria-expanded={flyoutDesktop() ? flyout !== null : open}
        aria-haspopup={collapsed ? "menu" : undefined}
        title={collapsed ? label : undefined}
        className={cn(
          ITEM_BASE,
          "w-full",
          anyActive ? "bg-sidebar-primary/20 text-sidebar-foreground" : ITEM_INACTIVE,
          collapsed && "md:justify-center md:px-0"
        )}
      >
        <span className={cn(collapsed && "md:hidden")}>
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
        <Icon className="h-4 w-4 shrink-0" />
        <span className={cn("flex-1 text-left", collapsed && "md:hidden")}>{label}</span>
      </button>

      {/* Espansione inline (mobile sempre; desktop solo se NON collassato) */}
      {open && (
        <div
          className={cn(
            "ml-4 mt-1 space-y-0.5 border-l border-sidebar-border pl-2",
            collapsed && "md:hidden"
          )}
        >
          <SubList items={items} isActive={isActive} onNavigate={onNavigate} />
        </div>
      )}

      {/* Flyout al hover (solo desktop collassato), fixed per non essere clippato */}
      {collapsed && flyout && (
        <div
          style={{ position: "fixed", top: flyout.top, left: flyout.left }}
          className="z-50 pl-2"
        >
          <div className="min-w-[210px] rounded-lg bg-sidebar border border-sidebar-border shadow-xl p-2 space-y-0.5">
            <p className="px-2.5 pt-1 pb-1.5 text-[10px] uppercase tracking-wider text-sidebar-foreground/40 font-semibold">
              {label}
            </p>
            <SubList items={items} isActive={isActive} onNavigate={() => { hideFlyout(); onNavigate(); }} />
          </div>
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const { collapsed, toggle } = useSidebar();
  const { inCorso } = useGiri();
  const tecnico = useTecnico();
  const userRole = (session?.user as { role?: string } | undefined)?.role;
  const isSuperadmin = userRole === "superadmin";
  const isAdmin = isSuperadmin || userRole === "admin";
  const tenantCode = (session?.user as { tenantCode?: string } | undefined)?.tenantCode;
  const tenants = ((session?.user as Record<string, unknown>)?.tenants ?? []) as Array<{ code: string; name: string }>;
  const currentTenantName = tenantCode === "__ALL__"
    ? "Tutte le istanze"
    : tenants.find((t) => t.code === tenantCode)?.name ?? tenantCode ?? "";

  const [mobileOpen, setMobileOpen] = useState(false);
  // Si apre il gruppo della pagina in cui sei (07/12/2026, come prima per Network).
  const suPagina = (items: readonly SubItem[]) => items.some((d) =>
    voceAccesaDallaSezione(pathname, d.href) ?? (d.href === "/arp-table" ? pathname === d.href : pathname.startsWith(d.href)));
  const [indirizziOpen, setIndirizziOpen] = useState(() => suPagina(indirizziSubItems) || suPagina(networkServicesSubItems));
  const [apparatiOpen, setApparatiOpen] = useState(() => suPagina(apparatiSubItems));
  const [collegamentiOpen, setCollegamentiOpen] = useState(() => suPagina(collegamentiSubItems));
  const [trafficoOpen, setTrafficoOpen] = useState(() => suPagina(trafficoSubItems));
  const [dominioOpen, setDominioOpen] = useState(() => suPagina(dominioSubItems));
  const [sicurezzaOpen, setSicurezzaOpen] = useState(() =>
    ["/vulnerabilities", "/scans", "/falle", "/rapporto", "/protezione/esche", "/protezione/tentativi", "/protezione/honeypot", "/esposizione"].some((h) => pathname.startsWith(h))
  );
  const [vaOpen, setVaOpen] = useState(() => pathname.startsWith(VA_SCANSIONI) || pathname === VA_CONFIGURAZIONE);
  const [esetOpen, setEsetOpen] = useState(() => pathname.startsWith("/eset"));
  const [esvaOpen, setEsvaOpen] = useState(() => pathname.startsWith("/esva"));
  const [siemOpen, setSiemOpen] = useState(() => pathname.startsWith("/siem"));
  const [assegnazioneOpen, setAssegnazioneOpen] = useState(() => assegnazioneSubItems.some((d) => pathname.startsWith(d.href)));
  const [nis2Open, setNis2Open] = useState(() =>
    pathname.startsWith("/services") || pathname.startsWith("/inventory/licenses") || (pathname === "/inventory" && searchParams.get("vista") === "nis2"));
  const [allarmiRete, setAllarmiRete] = useState(0);
  // Cambiamenti da vedere (14/11/2026): il numero accanto ad «Apparati», al posto di quello della vecchia voce Anomalie.
  const [cambiamenti, setCambiamenti] = useState(0);
  const apparatiItems = useMemo<SubItem[]>(
    () => apparatiSubItems.map((v) => (v.href === "/network-changes" ? { ...v, badge: cambiamenti, badgeTitolo: "cambiamenti da vedere" } : v)),
    [cambiamenti],
  );
  // Gli allarmi della sonda sul trunk: il numero segue la voce «Rete rilevata».
  const trafficoItems = useMemo<SubItem[]>(
    () => trafficoSubItems
      .filter((v) => isAdmin || v.href !== "/traffico/riservati")
      .map((v) => (v.href === "/arp-table/trunk" ? { ...v, badge: allarmiRete } : v)),
    [allarmiRete, isAdmin],
  );
  // Edge, NIS2 e Wazuh per le voci grigie (08/11); null = non ancora letti: niente grigio.
  const [presenze, setPresenze] = useState<Presenze | null>(null);
  const sicurezzaItemsBase = useMemo<SubItem[]>(
    () => sicurezzaSubItems.map((v) => ({
      ...v,
      ...(v.condizione ? { bloccata: motivoBlocco(v.condizione, presenze) } : {}),
    })),
    [presenze],
  );
  // Moduli abilitati: fonte unica = registry (/api/modules). Ogni voce di menu
  // dei moduli compare SOLO se il modulo è enabled per il tenant.
  const [enabledModules, setEnabledModules] = useState<Set<string>>(new Set());
  const [moduliMenu, setModuliMenu] = useState<ModuloPerMenu[]>([]);
  const daAttivare = moduliMenu.length > 0;
  // Col SIEM acceso «Alert sicurezza» esce dal gruppo: la stessa pagina è SIEM → Allarmi (07/12/2026).
  const sicurezzaItems = useMemo<SubItem[]>(
    () => (enabledModules.has("wazuh") ? sicurezzaItemsBase.filter((v) => v.href !== "/security-alerts") : sicurezzaItemsBase),
    [sicurezzaItemsBase, enabledModules],
  );
  const indirizziItems = useMemo<SubItem[]>(
    () => (enabledModules.has("network_services") ? [...indirizziSubItems, ...networkServicesSubItems] : [...indirizziSubItems]),
    [enabledModules],
  );
  // Pannello Zabbix (passo 7.4): fuori dal catalogo dei moduli, in menu solo se acquistato, configurato e acceso.
  const [pannelloZabbix, setPannelloZabbix] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const applicativiItems = useMemo<SubItem[]>(
    () => vociApplicativi(moduliMenu, pannelloZabbix).map((v) => ({ href: v.href, label: v.label, icon: ICONE_APPLICATIVI[v.icona], divider: v.divider, esterno: v.esterno })),
    [moduliMenu, pannelloZabbix],
  );
  const [areeSiemVuote, setAreeSiemVuote] = useState<ReadonlySet<string>>(() => new Set());
  const siemSubItems = useMemo(() => vociSiem(areeSiemVuote), [areeSiemVuote]);
  const wazuhAcceso = enabledModules.has("wazuh");
  useEffect(() => {
    if (!wazuhAcceso) { setAreeSiemVuote(new Set()); return; }
    fetch("/api/siem?vista=menu", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { vuote?: string[] | null } | null) => setAreeSiemVuote(new Set(d?.vuote ?? [])))
      .catch(() => { /* nessuna voce grigia */ });
  }, [wazuhAcceso, tenantCode]);
  // DATIA MON (Riccardo, 13/11/2026): il monitoraggio ha il suo gruppo, al posto di Zabbix dentro Applicativi.
  const datiaMonItems = useMemo<SubItem[]>(
    () => vociDatiaMon(pannelloZabbix, isAdmin).map((v) => ({ href: v.href, label: v.label, icon: ICONE_APPLICATIVI[v.icona] })),
    [pannelloZabbix, isAdmin],
  );
  const [datiaMonOpen, setDatiaMonOpen] = useState(() => ["/zabbix", "/cliente/monitoring"].some((h) => pathname.startsWith(h)));
  // Le console si aprono in una scheda nuova: nessuna pagina interna tiene il gruppo aperto.
  const [applicativiOpen, setApplicativiOpen] = useState(false);

  useEffect(() => {
    if (!tenantCode || tenantCode === "__ALL__") {
      setEnabledModules(new Set());
      setModuliMenu([]);
      setPannelloZabbix(false);
      setPresenze(null);
      return;
    }
    fetch("/api/modules", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { modules?: ModuloPerMenu[]; pannelli?: { zabbix?: boolean } } | null) => {
        const mods = d?.modules ?? [];
        setPannelloZabbix(d?.pannelli?.zabbix === true);
        setEnabledModules(new Set(mods.filter((m) => m.enabled).map((m) => m.key)));
        setModuliMenu(mods);
        setPresenze(d ? presenzeDaModuli(mods) : null);
      })
      .catch(() => { /* moduli off come default */ });
  }, [tenantCode]);

  useEffect(() => {
    const fetchUnacked = () => {
      fetch("/api/cambiamenti")
        .then((r) => r.ok ? r.json() : null)
        .then((data: { daVedere?: number } | null) => {
          if (data?.daVedere != null) setCambiamenti(data.daVedere);
        })
        .catch(() => { /* non critico */ });
      fetch("/api/trunk/rilievi?conteggio=1")
        .then((r) => r.ok ? r.json() : null)
        .then((data: { allarmiAlti?: number } | null) => {
          if (data?.allarmiAlti != null) setAllarmiRete(data.allarmiAlti);
        })
        .catch(() => { /* non critico */ });
    };
    fetchUnacked();
    intervalRef.current = setInterval(fetchUnacked, 60_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, []);

  // Una voce con la query (es. /active-directory?tab=health) vale solo con quella query.
  const attivaConQuery = (href: string) => {
    const [p, q] = href.split("?");
    return pathname === p && new URLSearchParams(q).get("tab") === searchParams.get("tab");
  };
  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    // Le voci di VA: «Nuova scansione» vale per i suoi due modi (e per la pagina senza `tab`), le altre per la loro scheda.
    if (href.startsWith(`${VA_SCANSIONI}?`)) {
      if (pathname !== VA_SCANSIONI) return false;
      const aperta = searchParams.get("tab");
      const voce = new URLSearchParams(href.split("?")[1]).get("tab");
      return voce === (aperta === "piano" || aperta === "registro" ? aperta : "device");
    }
    if (href === VA_CONFIGURAZIONE) return pathname === VA_CONFIGURAZIONE;
    // Asset e Inventario NIS2 sono la stessa pagina: decide `?vista=`; la scheda di un asset accende «Asset».
    if (href === VISTA_NIS2) return pathname === "/inventory" && searchParams.get("vista") === "nis2";
    if (href === VISTA_ASSET) {
      if (!pathname.startsWith("/inventory") || ALTRE_DI_INVENTORY.some((h) => pathname.startsWith(h))) return false;
      return pathname !== "/inventory" || searchParams.get("vista") !== "nis2";
    }
    if (href.includes("?")) return attivaConQuery(href);
    // Dentro una sezione (lib/menu/sezioni.ts) si accende solo la sua prima pagina: su «Tabella ARP», Topologia.
    const dallaSezione = voceAccesaDallaSezione(pathname, href);
    if (dallaSezione !== null) return dallaSezione;
    // «Panoramica» di ESET è la radice del gruppo: si accende solo su sé stessa.
    if (href === "/eset") return pathname === "/eset";
    if (href === "/esva") return pathname === "/esva";
    if (href === "/siem") return pathname === "/siem";
    // Su Scansioni VA non si accende anche «Vulnerabilità».
    if (href === "/vulnerabilities" && pathname.startsWith("/vulnerabilities/scansioni")) return false;
    // Sulle Reti dal trunk non si accende anche «Tabella ARP».
    if (href === "/arp-table" && pathname.startsWith("/arp-table/trunk")) return false;
    // «Traffico» è la pagina madre: su «Avvisi di rete» e «Regole» (sue sorelle nel menu) non si accende.
    if (href === "/traffico") return pathname === "/traffico";
    return pathname.startsWith(href);
  };
  const closeMobile = () => setMobileOpen(false);

  const nav = (
    <>
      {/* Testata (Riccardo, 23/10): logo piccolo, nome e «Comprimi» in una riga, sotto l'utente
          (nel suo menu anche «Esci»). Prima logo grande in alto e tema, comprimi, utente, esci in un blocco in fondo. */}
      <div className="shrink-0 border-b border-sidebar-border">
        <div className={cn("flex items-center gap-2 h-12 pl-14 pr-2 md:pl-4", collapsed && "md:flex-col md:h-auto md:py-3 md:px-0")}>
          <img
            src="/logo-white.png"
            alt="Domarc"
            className={cn("h-6 w-auto object-contain", collapsed && "md:hidden")}
          />
          {/* A menu compresso solo il simbolo (Riccardo, 23/10): il logo intero a 44 px non si leggeva. */}
          <img
            src="/simbolo-domarc.png"
            alt="Domarc"
            className={cn("h-6 w-6 object-contain", collapsed ? "hidden md:block" : "hidden")}
          />
          <span className={cn("w-px h-5 bg-sidebar-border", collapsed && "md:hidden")} />
          <span title="IP Address Management" className={cn("flex-1 truncate font-semibold text-sidebar-foreground", collapsed && "md:hidden")}>
            DA-IPAM
          </span>
          {/* Con il bordo perché si veda che è un comando, non un ornamento (Riccardo, 23/10). */}
          <button
            type="button"
            onClick={toggle}
            title={collapsed ? "Espandi menu" : "Comprimi menu"}
            aria-label={collapsed ? "Espandi menu" : "Comprimi menu"}
            className="hidden md:grid h-8 w-8 shrink-0 place-items-center rounded-md border border-sidebar-border text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>
        <div className={cn("px-2 pb-2", collapsed && "md:px-0")}>
          <UserMenu compresso={collapsed} />
          {/* Su quale istanza si lavora; la scelta è in Impostazioni → Istanza (Riccardo, 23/10). */}
          {/* Installazione «tecnico» (ADR 0037): il profilo si cambia da qui, con un clic. */}
          {tecnico
            ? <SelettoreProfilo compresso={collapsed} onNavigate={closeMobile} />
            : <IstanzaCorrente compresso={collapsed} onNavigate={closeMobile} />}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1 min-h-0">

        {/* ═══ GESTIONE ISTANZE (solo superadmin) ═══ */}
        {/* «URL dell'hub» è in Impostazioni → Sistema dal 23/10 (Riccardo: quasi inutile qui). */}
        {isSuperadmin && (
          <NavItem href="/tenants" icon={Building2} label={tecnico ? "Profili" : "Istanze"} active={isActive("/tenants")} collapsed={collapsed} onNavigate={closeMobile} />
        )}
        {/* Installazione «tecnico»: il prompt per il Claude Code del PC (Riccardo, 09/11). Altrove la rotta dà 404. */}
        {tecnico && (
          <NavItem href="/estrazione-apparati" icon={FileCode2} label="Estrazione apparati" active={isActive("/estrazione-apparati")} collapsed={collapsed} onNavigate={closeMobile} />
        )}

        {/* ═══ SEPARATORE DATI ISTANZA (nascosto se collassato); la scelta è in Impostazioni ═══ */}
        {currentTenantName && (
          <div className={cn("pt-3 pb-1 px-3", collapsed && "md:hidden")}>
            <div className="border-t border-sidebar-border pt-2">
              <p className="text-[10px] uppercase tracking-wider text-sidebar-foreground/40 font-semibold">
                Dati istanza
              </p>
            </div>
          </div>
        )}

        {/* ═══ VOCI DIPENDENTI DAL TENANT ═══ */}

        {/* Dashboard */}
        <NavItem href="/" icon={LayoutDashboard} label="Dashboard" active={pathname === "/"} collapsed={collapsed} onNavigate={closeMobile} />

        {/* ═══ RETE (07/12/2026): «Network» e «Network Services» divisi in cinque gruppi ═══ */}
        <Intestazione testo="Rete" collapsed={collapsed} />
        <NavGroup icon={Network} label="Indirizzi" items={indirizziItems} open={indirizziOpen} setOpen={setIndirizziOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
        {/* Senza il modulo DNS e DHCP: la voce «da attivare» al posto delle tre voci, come prima. */}
        {!enabledModules.has("network_services") && daAttivare && <VoceDaAttivare chiave="network_services" icon={ServerCog} active={isActive(hrefDaAttivare("network_services"))} collapsed={collapsed} onNavigate={closeMobile} />}
        <NavGroup icon={Radar} label="Apparati" items={apparatiItems} open={apparatiOpen} setOpen={setApparatiOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
        <NavGroup icon={Link2} label="Assegnazione" items={assegnazioneSubItems} open={assegnazioneOpen} setOpen={setAssegnazioneOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
        <NavGroup icon={Workflow} label="Collegamenti" items={collegamentiSubItems} open={collegamentiOpen} setOpen={setCollegamentiOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
        <NavGroup icon={ArrowLeftRight} label="Traffico" items={trafficoItems} open={trafficoOpen} setOpen={setTrafficoOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
        <NavGroup icon={FolderTree} label="Dominio" items={dominioSubItems} open={dominioOpen} setOpen={setDominioOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />

        {/*
          Voce "Dispositivi" non in sidebar: l'entrypoint unico per host/device
          è Discovery (filtri rapidi per Server/Hypervisor/Client/Router/Switch/Firewall
          previsti in Fase 2). Le pagine /devices/[classification] restano per ora
          come gestione dettagliata; verranno sostituite da azioni inline in Fase 3.
        */}

        {/* ═══ SICUREZZA (07/12/2026) ═══ */}
        <Intestazione testo="Sicurezza" collapsed={collapsed} />
        {/* Sicurezza (Riccardo, 19/10 sera): Findings, Scansioni, Esposizione, Honeypot, Alert sicurezza */}
        <NavGroup icon={ShieldHalf} label="Sicurezza" items={sicurezzaItems} open={sicurezzaOpen} setOpen={setSicurezzaOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
        {/* VA (Riccardo, 30/11/2026): pacchetto separato, voce a sé allo stesso livello di Network e Sicurezza; grigia senza
            Edge. Tolta per errore il 01/12 spostando Credenziali, rimessa il 02/12. */}
        {motivoBlocco("scansioni_va", presenze)
          ? <VoceBloccata label="VA" icon={Bug} motivo={motivoBlocco("scansioni_va", presenze) ?? ""} />
          : <NavGroup icon={Bug} label="VA" items={isAdmin ? vaSubItems : vaSubItems.filter((i) => i.href !== VA_CONFIGURAZIONE)} open={vaOpen} setOpen={setVaOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />}
        {/* I prodotti (Riccardo, 05/12/2026): acceso → le sue pagine; non attivo → voce «da attivare» verso la sua pagina
            di presentazione, per farlo conoscere. Finché i moduli non sono letti (`moduliMenu` vuoto) non si mostra
            nessuna voce «da attivare», per non farle lampeggiare. */}
        {enabledModules.has("eset")
          ? <NavGroup icon={ShieldPlus} label="Endpoint Security" items={esetSubItems} open={esetOpen} setOpen={setEsetOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
          : daAttivare && <VoceDaAttivare chiave="eset" icon={ShieldPlus} active={isActive(hrefDaAttivare("eset"))} collapsed={collapsed} onNavigate={closeMobile} />}
        {enabledModules.has("esva")
          ? <NavGroup icon={MailCheck} label="Mail Security" items={esvaSubItems} open={esvaOpen} setOpen={setEsvaOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
          : daAttivare && <VoceDaAttivare chiave="esva" icon={MailCheck} active={isActive(hrefDaAttivare("esva"))} collapsed={collapsed} onNavigate={closeMobile} />}
        {/* SIEM (Wazuh): Panoramica, Allarmi e una voce per area (05/12/2026). */}
        {enabledModules.has("wazuh")
          ? <NavGroup icon={Siren} label="SIEM" items={siemSubItems} open={siemOpen} setOpen={setSiemOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
          : daAttivare && <VoceDaAttivare chiave="wazuh" icon={Siren} active={isActive(hrefDaAttivare("wazuh"))} collapsed={collapsed} onNavigate={closeMobile} />}
        {/* Edge: con la sonda il prodotto si usa da «VA»; senza, la voce «da attivare». */}
        {!enabledModules.has("edge") && daAttivare && <VoceDaAttivare chiave="edge" icon={Radar} active={isActive(hrefDaAttivare("edge"))} collapsed={collapsed} onNavigate={closeMobile} />}
        {/* ═══ GESTIONE (07/12/2026): i moduli ═══ */}
        <Intestazione testo="Gestione" collapsed={collapsed} />
        {/* DATIA MON: monitoraggio (Zabbix), pagina del cliente, aggiunta apparati e configurazione. */}
        {datiaMonItems.length > 0
          ? <NavGroup icon={Activity} label="DatIA Mon" items={datiaMonItems} open={datiaMonOpen} setOpen={setDatiaMonOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />
          : daAttivare && <VoceDaAttivare chiave="zabbix" icon={Activity} active={isActive(hrefDaAttivare("zabbix"))} collapsed={collapsed} onNavigate={closeMobile} />}
        {/* Aggiornamenti: fuori da «Applicativi» dal 02/12/2026 (Riccardo), voce di primo livello col modulo installato. */}
        {enabledModules.has("patch_management")
          ? <NavItem href="/patch-management" icon={PackageCheck} label="Aggiornamenti" active={isActive("/patch-management")} collapsed={collapsed} onNavigate={closeMobile} />
          : daAttivare && <VoceDaAttivare chiave="patch_management" icon={PackageCheck} active={isActive(hrefDaAttivare("patch_management"))} collapsed={collapsed} onNavigate={closeMobile} />}
        {/* Controllo remoto (MeshCentral): voce di primo livello dal 05/12/2026 (Riccardo: «è una opzione e va promossa a
            menù»), solo col modulo acceso; prima stava da solo dentro «Applicativi». */}
        {enabledModules.has("meshcentral") && <NavItem href="/rmm" icon={MonitorSmartphone} label="Controllo remoto" active={isActive("/rmm")} collapsed={collapsed} onNavigate={closeMobile} />}
        {/* L'archivio delle password è un prodotto a sé (Riccardo, 01/12/2026), modulo opzionale dal 02/12/2026: finché i
            moduli non sono letti la voce resta, per non farla lampeggiare a chi la usa. */}
        {(moduliMenu.length === 0 || enabledModules.has("password_manager"))
          ? <NavItem href="/archivio" icon={LockKeyhole} label="Password manager" active={isActive("/archivio")} collapsed={collapsed} onNavigate={closeMobile} />
          : <VoceDaAttivare chiave="password_manager" icon={LockKeyhole} active={isActive(hrefDaAttivare("password_manager"))} collapsed={collapsed} onNavigate={closeMobile} />}
        {/* NIS2 (08/12/2026, era «Inventario») — la voce "Servizi NIS2" compare solo se il modulo è abilitato */}
        <NavGroup icon={ShieldCheck} label="NIS2" bloccato={motivoBlocco("inventario", presenze)} items={enabledModules.has("nis2_inventory") ? nis2SubItems : nis2SubItems.filter((i) => i.href !== "/services")} open={nis2Open} setOpen={setNis2Open} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />

        {/* Network Services: dal 07/12/2026 DNS e DHCP stanno nel gruppo «Indirizzi», sotto Rete. */}
        {/* Console esterne: era «Applicativi» (19/10); dal 05/12/2026 «Controllo remoto» è di primo livello e qui restano le
            sole console dei prodotti, che si aprono in una scheda nuova. Senza console il gruppo non c'è. */}
        {applicativiItems.length > 0 && <NavGroup icon={LayoutGrid} label="Console esterne" bloccato={motivoBlocco("applicativi", presenze)} items={applicativiItems} open={applicativiOpen} setOpen={setApplicativiOpen} collapsed={collapsed} isActive={isActive} onNavigate={closeMobile} />}


        {/* Anomalie: dal 14/11/2026 (Riccardo) è una scheda di Apparati, accanto a Cambiamenti (`lib/menu/sezioni.ts`). */}

        {/* Active Directory: dal 07/12/2026 nel gruppo «Dominio», sotto Rete */}

        {/* Manuale in-app: viewer markdown dei doc in /docs */}
        <NavItem href="/manual" icon={BookOpen} label="Manuale" active={isActive("/manual")} collapsed={collapsed} onNavigate={closeMobile} />

        {/* ═══ SEPARATORE SISTEMA (nascosto se collassato) ═══ */}
        <Intestazione testo="Sistema" collapsed={collapsed} />

        {/* In esecuzione (05/11): la bacheca di quello che sta girando, col numero accanto */}
        <NavItem href="/in-esecuzione" icon={Activity} label="In esecuzione" active={isActive("/in-esecuzione")} collapsed={collapsed} onNavigate={closeMobile} badgeCount={inCorso} />

        {/* Impostazioni (globale) */}
        {/* Impostazioni e Config (Riccardo, 14/11, ADR 0038): le generali per tutti, la configurazione tecnica solo per
            gli admin. Stanno sulla stessa pagina e si distinguono dal `?tab=`, che vuole un confine Suspense. */}
        <Suspense fallback={<VociImpostazioni tab={null} pathname={pathname} isAdmin={isAdmin} collapsed={collapsed} onNavigate={closeMobile} />}>
          <VociImpostazioniConTab pathname={pathname} isAdmin={isAdmin} collapsed={collapsed} onNavigate={closeMobile} />
        </Suspense>

      </nav>

    </>
  );

  return (
    <>
      {/* Mobile toggle */}
      <Button
        variant="ghost"
        size="icon"
        className="fixed top-3 left-3 z-50 md:hidden bg-sidebar text-sidebar-foreground"
        onClick={() => setMobileOpen(!mobileOpen)}
      >
        {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </Button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed left-0 top-0 h-screen w-64 bg-sidebar text-sidebar-foreground flex flex-col z-40 transition-[transform,width] duration-200",
          "md:translate-x-0",
          collapsed ? "md:w-16" : "md:w-64",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        )}
      >
        {nav}
      </aside>
    </>
  );
}
