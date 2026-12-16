/**
 * Active Directory / LDAP client per sincronizzazione computer, utenti e gruppi.
 * Usa ldapts (client LDAP puro TypeScript, compatibile con Next.js).
 */

import { Client, type ClientOptions, type SearchOptions } from "ldapts";
import {
  getAdIntegrationById,
  updateAdIntegration,
  upsertAdComputer,
  upsertAdUser,
  upsertAdGroup,
  upsertAdDhcpLease,
  upsertDhcpLease,
  upsertMacIpMapping,
  getNetworkDeviceByHost,
  syncIpAssignmentsForAllNetworks,
  type AdIntegration,
} from "@/lib/db";
import { schemaAssegnatariAdPresente, sostituisciDnsAd, segnaEsitoDnsAd } from "@/lib/db-tenant";
import { leggiDnsAd, type LetturaDnsAd } from "@/lib/ad/dns/lettura";
import { allineaAssegnatariDaAd, dbCliente, scriviCampiAdUtente } from "@/lib/assegnatari/db";
import { apparatoDhcpDelDc } from "@/lib/ad/apparato-dhcp";
import { accessoWinrmDelDc, credenzialeLdapDi } from "@/lib/ad/credenziale-ldap";
import type { runWinrmCommand } from "@/lib/devices/winrm-run";
import {
  isAccountEnabled,
  ldapStr,
  ldapTimestampToIso,
} from "@/lib/ad/ldap-utils";

/**
 * Risultato della sincronizzazione AD.
 */
export interface AdSyncResult {
  computers: number;
  users: number;
  groups: number;
  linked_hosts: number;
  dhcp_leases: number;
  /** Record DNS degli host letti dal DC (0 anche quando la lettura non è riuscita: l'errore è in `errors`). */
  dns_records: number;
  dns_resolved: number;
  hosts_created: number;
  hosts_enriched: number;
  errors: string[];
  duration_ms: number;
}

/**
 * Converte objectGUID (Buffer) in stringa UUID.
 */
function guidBufferToString(buf: Buffer | Uint8Array | undefined): string | null {
  if (!buf || buf.length !== 16) return null;
  const hex = Buffer.from(buf).toString("hex");
  const p1 = hex.slice(6, 8) + hex.slice(4, 6) + hex.slice(2, 4) + hex.slice(0, 2);
  const p2 = hex.slice(10, 12) + hex.slice(8, 10);
  const p3 = hex.slice(14, 16) + hex.slice(12, 14);
  const p4 = hex.slice(16, 20);
  const p5 = hex.slice(20, 32);
  return `${p1}-${p2}-${p3}-${p4}-${p5}`.toLowerCase();
}

/**
 * Estrae la prima OU dal distinguishedName (es. "OU=Workstations,DC=..." → "Workstations").
 */
function ouFromDn(dn: string): string | null {
  const match = dn.match(/OU=([^,]+)/i);
  return match ? match[1] : null;
}

/** StartTLS non è riuscito e chi chiama non vuole un bind in chiaro (`soloCifrato`): nessuna password è partita. */
export class BindInChiaroRifiutato extends Error {
  constructor() {
    super("Connessione LDAP non cifrata: bind in chiaro non permesso");
    this.name = "BindInChiaroRifiutato";
  }
}

/** Crea il client LDAP: quello vero, o uno finto nelle prove (niente rete). */
export type NuovoClientLdap = (opzioni: ClientOptions) => Client;

const clientLdapVero: NuovoClientLdap = (opzioni) => new Client(opzioni);

/**
 * Connette a LDAP e restituisce il client.
 * Esportato per AD Health extras (ldap-extras).
 *
 * L'account è la voce «Active Directory» dell'integrazione (tappa 2f, T24,
 * `credenziale-ldap.ts`); le colonne della riga solo per una riga mai
 * convertita. Senza account («Credenziale mancante») si lancia prima di
 * creare il client: nessun bind parte verso il DC.
 *
 * `soloCifrato`: se StartTLS fallisce niente bind in chiaro, si lancia
 * `BindInChiaroRifiutato`. Serve quando l'account è anche una voce Windows, che
 * è un amministratore: la sua password non deve viaggiare in chiaro in LAN.
 */
export async function connectLdap(
  integration: AdIntegration,
  nuovoClient: NuovoClientLdap = clientLdapVero,
  opzioni: { soloCifrato?: boolean } = {},
): Promise<Client> {
  const account = credenzialeLdapDi(integration);
  if (!account.ok) throw new Error(account.motivo);
  const { username, password } = account;

  const protocol = integration.use_ssl ? "ldaps" : "ldap";
  const url = `${protocol}://${integration.dc_host}:${integration.port}`;

  const client = nuovoClient({
    url,
    tlsOptions: integration.use_ssl
      ? { rejectUnauthorized: false }
      : undefined,
    connectTimeout: 15000,
    timeout: 60000,
  });

  // AD moderno (default da Windows Server 2019/2022 + patch LDAP signing /
  // channel binding) rifiuta i simple bind in chiaro con LDAP error 0x8
  // ("requires binds to turn on integrity checking"). Su connessione non-SSL
  // proviamo StartTLS per portare cifratura/integrità sul canale prima del
  // bind. Se il DC non espone un listener TLS/certificato, StartTLS fallisce e
  // si procede col bind in chiaro (comportamento legacy, compatibilità).
  if (!integration.use_ssl) {
    try {
      await client.startTLS({ rejectUnauthorized: false });
    } catch {
      if (opzioni.soloCifrato) {
        await client.unbind().catch(() => undefined);
        throw new BindInChiaroRifiutato();
      }
      // DC senza TLS/cert: fallback a bind in chiaro
    }
  }

  await client.bind(username, password);
  return client;
}

/**
 * Sincronizza tutti i dati da Active Directory.
 */
/** Il DB del cliente se c'è il contesto e lo schema degli assegnatari; altrimenti null e la sync va avanti come prima. */
function dbAssegnatariOppureNull(): ReturnType<typeof dbCliente> | null {
  try {
    const d = dbCliente();
    return schemaAssegnatariAdPresente(d) ? d : null;
  } catch {
    return null;
  }
}

export async function syncActiveDirectory(integrationId: number): Promise<AdSyncResult> {
  const started = Date.now();
  const result: AdSyncResult = {
    computers: 0,
    users: 0,
    groups: 0,
    linked_hosts: 0,
    dhcp_leases: 0,
    dns_records: 0,
    dns_resolved: 0,
    hosts_created: 0,
    hosts_enriched: 0,
    errors: [],
    duration_ms: 0,
  };

  const integration = getAdIntegrationById(integrationId);
  if (!integration) {
    result.errors.push("Integrazione non trovata");
    result.duration_ms = Date.now() - started;
    return result;
  }

  let client: Client | null = null;
  try {
    client = await connectLdap(integration);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    result.errors.push(`Connessione LDAP fallita: ${msg}`);
    updateAdIntegration(integrationId, {
      last_sync_at: new Date().toISOString(),
      last_sync_status: `Errore: ${msg}`,
    });
    result.duration_ms = Date.now() - started;
    return result;
  }

  const baseDn = integration.base_dn;

  // ═══════════════════════════════════════════════════════════════
  // Sync Computers
  // ═══════════════════════════════════════════════════════════════
  try {
    const computerOpts: SearchOptions = {
      scope: "sub",
      filter: "(&(objectCategory=computer)(objectClass=computer))",
      attributes: [
        "objectGUID",
        "sAMAccountName",
        "dNSHostName",
        "displayName",
        "distinguishedName",
        "operatingSystem",
        "operatingSystemVersion",
        "lastLogonTimestamp",
        "userAccountControl",
        "description",
        "whenCreated",
      ],
      paged: { pageSize: 500 },
      timeLimit: 120,
    };

    const { searchEntries: computers } = await client.search(baseDn, computerOpts);

    for (const entry of computers) {
      try {
        const objectGuid = guidBufferToString(entry.objectGUID as Buffer);
        if (!objectGuid) continue;

        const samAccountName = ldapStr(entry.sAMAccountName) ?? "";
        const dnsHostName = ldapStr(entry.dNSHostName);
        const displayName = ldapStr(entry.displayName);
        const distinguishedName = ldapStr(entry.distinguishedName) ?? "";
        const operatingSystem = ldapStr(entry.operatingSystem);
        const operatingSystemVersion = ldapStr(entry.operatingSystemVersion);
        const lastLogonAt = ldapTimestampToIso(entry.lastLogonTimestamp as string);
        const enabled = isAccountEnabled(entry.userAccountControl as string);

        upsertAdComputer(integrationId, {
          object_guid: objectGuid,
          sam_account_name: samAccountName,
          dns_host_name: dnsHostName,
          display_name: displayName,
          distinguished_name: distinguishedName,
          operating_system: operatingSystem,
          operating_system_version: operatingSystemVersion,
          last_logon_at: lastLogonAt,
          enabled,
          ou: ouFromDn(distinguishedName),
          raw_data: JSON.stringify(entry),
        });
        result.computers++;
      } catch (err) {
        result.errors.push(`Computer sync error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    result.errors.push(`Computer search error: ${err instanceof Error ? err.message : String(err)}`);
  }

  // ═══════════════════════════════════════════════════════════════
  // Sync Users
  // ═══════════════════════════════════════════════════════════════
  try {
    const userOpts: SearchOptions = {
      scope: "sub",
      filter: "(&(objectClass=user)(objectCategory=person)(!(objectClass=computer)))",
      attributes: [
        "objectGUID",
        "sAMAccountName",
        "userPrincipalName",
        "displayName",
        "mail",
        "department",
        "title",
        "userAccountControl",
        "lastLogonTimestamp",
        "lastLogon",
        "pwdLastSet",
        "memberOf",
        "telephoneNumber",
        "whenCreated",
        // Assegnatari da AD (piano 2026-10-23, passo 2): nome e cognome separati e i recapiti per l'importazione.
        "givenName",
        "sn",
        "mobile",
        "company",
        "manager",
        "employeeID",
        "physicalDeliveryOfficeName",
      ],
      paged: { pageSize: 500 },
      timeLimit: 120,
    };

    const { searchEntries: users } = await client.search(baseDn, userOpts);
    const dbAssegnatari = dbAssegnatariOppureNull();

    for (const entry of users) {
      try {
        const objectGuid = guidBufferToString(entry.objectGUID as Buffer);
        if (!objectGuid) continue;

        const samAccountName = ldapStr(entry.sAMAccountName) ?? "";
        const userPrincipalName = ldapStr(entry.userPrincipalName);
        const displayName = ldapStr(entry.displayName);
        const email = ldapStr(entry.mail);
        const department = ldapStr(entry.department);
        const title = ldapStr(entry.title);
        const phone = ldapStr(entry.telephoneNumber);
        const distinguishedNameUser = ldapStr(entry.distinguishedName) ?? "";
        const enabled = isAccountEnabled(entry.userAccountControl as string);
        // Prefer replicated lastLogonTimestamp over DC-local lastLogon
        const lastLogonAt =
          ldapTimestampToIso(entry.lastLogonTimestamp as string) ??
          ldapTimestampToIso(entry.lastLogon as string);
        const passwordLastSetAt = ldapTimestampToIso(entry.pwdLastSet as string);

        upsertAdUser(integrationId, {
          object_guid: objectGuid,
          sam_account_name: samAccountName,
          user_principal_name: userPrincipalName,
          display_name: displayName,
          email,
          department,
          title,
          phone,
          ou: ouFromDn(distinguishedNameUser),
          enabled,
          last_logon_at: lastLogonAt,
          password_last_set_at: passwordLastSetAt,
          raw_data: JSON.stringify(entry),
        });
        if (dbAssegnatari) {
          scriviCampiAdUtente(dbAssegnatari, integrationId, objectGuid, {
            given_name: ldapStr(entry.givenName),
            surname: ldapStr(entry.sn),
            mobile: ldapStr(entry.mobile),
            company: ldapStr(entry.company),
            manager_dn: ldapStr(entry.manager),
            employee_id: ldapStr(entry.employeeID),
            office: ldapStr(entry.physicalDeliveryOfficeName),
          });
        }
        result.users++;
      } catch (err) {
        result.errors.push(`User sync error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    result.errors.push(`User search error: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Gli assegnatari importati da AD riprendono dati e stato (disattivato → da riassegnare). Un errore qui non ferma la sync.
  try {
    const d = dbAssegnatariOppureNull();
    if (d) allineaAssegnatariDaAd(d, integrationId);
  } catch (err) {
    result.errors.push(`Assegnatari da AD: ${err instanceof Error ? err.message : String(err)}`);
  }

  // ═══════════════════════════════════════════════════════════════
  // Sync Groups
  // ═══════════════════════════════════════════════════════════════
  try {
    const groupOpts: SearchOptions = {
      scope: "sub",
      filter: "(objectClass=group)",
      attributes: [
        "objectGUID",
        "sAMAccountName",
        "displayName",
        "description",
        "distinguishedName",
        "groupType",
        "member",
      ],
      paged: { pageSize: 500 },
      timeLimit: 120,
    };

    const { searchEntries: groups } = await client.search(baseDn, groupOpts);

    for (const entry of groups) {
      try {
        const objectGuid = guidBufferToString(entry.objectGUID as Buffer);
        if (!objectGuid) continue;

        const samAccountName = ldapStr(entry.sAMAccountName) ?? "";
        const displayName = ldapStr(entry.displayName);
        const description = ldapStr(entry.description);
        const distinguishedName = ldapStr(entry.distinguishedName) ?? "";
        const groupType = entry.groupType ? parseInt(String(entry.groupType), 10) : null;

        upsertAdGroup(integrationId, {
          object_guid: objectGuid,
          sam_account_name: samAccountName,
          display_name: displayName,
          description,
          distinguished_name: distinguishedName,
          group_type: isNaN(groupType ?? NaN) ? null : groupType,
          member_guids: null,
        });
        result.groups++;
      } catch (err) {
        result.errors.push(`Group sync error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    result.errors.push(`Group search error: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Chiudi connessione LDAP
  try {
    await client.unbind();
  } catch {
    // Ignora errori di chiusura
  }

  // ═══════════════════════════════════════════════════════════════
  // DNS forward lookup: risolve IP per computer con dns_host_name
  // ma senza ip_address (né da LDAP né da DHCP già acquisito)
  // ═══════════════════════════════════════════════════════════════
  try {
    const { getDb: getDbDns } = await import("@/lib/db");
    const dbDns = getDbDns();
    const { promises: dnsP } = await import("dns");

    const forDns = dbDns.prepare(`
      SELECT object_guid, dns_host_name
      FROM ad_computers
      WHERE integration_id = ? AND dns_host_name IS NOT NULL AND ip_address IS NULL
    `).all(integrationId) as Array<{ object_guid: string; dns_host_name: string }>;

    for (const comp of forDns) {
      try {
        const addrs = await dnsP.resolve4(comp.dns_host_name);
        if (addrs[0]) {
          dbDns.prepare("UPDATE ad_computers SET ip_address = ? WHERE integration_id = ? AND object_guid = ?")
            .run(addrs[0], integrationId, comp.object_guid);
          result.dns_resolved++;
        }
      } catch { /* hostname non risolvibile */ }
    }
  } catch (err) {
    result.errors.push(`DNS lookup error: ${err instanceof Error ? err.message : String(err)}`);
  }

  // ═══════════════════════════════════════════════════════════════
  // Sync DHCP leases (opzionale: richiede winrm_credential_id)
  // ═══════════════════════════════════════════════════════════════
  if (integration.winrm_credential_id) {
    try {
      result.dhcp_leases = await syncAdDhcpLeases(integration);
    } catch (err) {
      result.errors.push(`DHCP sync error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // DNS di AD in sola lettura (17/11/2026). Collegamento suo: quello della
  // sincronizzazione a questo punto può essere già chiuso. Un guasto qui non
  // ferma utenti e computer, e non svuota i record letti l'ultima volta.
  // ═══════════════════════════════════════════════════════════════
  try {
    result.dns_records = await syncAdDns(integration);
  } catch (err) {
    result.errors.push(`DNS di AD: ${err instanceof Error ? err.message : String(err)}`);
  }

  // ═══════════════════════════════════════════════════════════════
  // Link computers to existing hosts + crea/arricchisce host IPAM
  // ═══════════════════════════════════════════════════════════════
  try {
    const linkResult = await linkComputersToHosts(integrationId);
    result.linked_hosts = linkResult.linked;
    result.hosts_created = linkResult.created;
    result.hosts_enriched = linkResult.enriched;
  } catch (err) {
    result.errors.push(`Host linking error: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    syncIpAssignmentsForAllNetworks();
  } catch (err) {
    result.errors.push(`IP assignment sync: ${err instanceof Error ? err.message : String(err)}`);
  }

  // ═══════════════════════════════════════════════════════════════
  // Update integration status
  // ═══════════════════════════════════════════════════════════════
  result.duration_ms = Date.now() - started;
  const dhcpPart = result.dhcp_leases > 0 ? `, ${result.dhcp_leases} lease DHCP` : "";
  const dnsPart = result.dns_resolved > 0 ? `, ${result.dns_resolved} IP risolti via DNS` : "";
  const hostPart = (result.hosts_created > 0 || result.hosts_enriched > 0)
    ? `, ${result.hosts_created} host creati, ${result.hosts_enriched} arricchiti`
    : "";
  const statusMsg = result.errors.length > 0
    ? `Completato con ${result.errors.length} errori`
    : `Completato: ${result.computers} computer, ${result.users} utenti, ${result.groups} gruppi${dhcpPart}${dnsPart}${hostPart}`;

  updateAdIntegration(integrationId, {
    last_sync_at: new Date().toISOString(),
    last_sync_status: statusMsg,
    computers_count: result.computers,
    users_count: result.users,
    groups_count: result.groups,
    dhcp_leases_count: result.dhcp_leases,
  });

  return result;
}

/**
 * Sincronizza lease DHCP da Windows Server via WinRM+PowerShell, con la voce
 * Windows dell'AD e la sua porta (tappa 2f, T24; prima 5985 fissa). `esegui`
 * è il comando WinRM: quello vero, o uno finto nelle prove.
 */
/**
 * Legge zone e record DNS degli host dal DC e li mette in archivio. Sola lettura verso il DC.
 * Se una partizione dà errore, o nessuna si legge, l'archivio resta quello di prima e l'errore
 * si scrive nello stato: una lettura fallita non deve sembrare «DNS vuoto».
 */
export async function syncAdDns(integration: AdIntegration, connetti: typeof connectLdap = connectLdap): Promise<number> {
  let lettura: LetturaDnsAd;
  try {
    const client = await connetti(integration);
    try {
      lettura = await leggiDnsAd(client, integration.base_dn);
    } finally {
      await client.unbind().catch(() => undefined);
    }
  } catch (err) {
    segnaEsitoDnsAd(integration.id, err instanceof Error ? err.message : String(err));
    throw err;
  }
  if (lettura.errori.length > 0 || lettura.partizioniLette === 0) {
    const motivo = lettura.errori.length > 0 ? lettura.errori.join("; ") : "nessuna partizione DNS trovata sul DC (DNS non integrato in Active Directory?)";
    segnaEsitoDnsAd(integration.id, motivo);
    throw new Error(motivo);
  }
  sostituisciDnsAd(integration.id, lettura.zone, lettura.voci);
  segnaEsitoDnsAd(integration.id, null);
  return lettura.voci.length;
}

export async function syncAdDhcpLeases(integration: AdIntegration, esegui?: typeof runWinrmCommand): Promise<number> {
  const run = esegui ?? (await import("@/lib/devices/winrm-run")).runWinrmCommand;
  const { getDb } = await import("@/lib/db");

  if (!integration.winrm_credential_id) return 0;
  // La voce Windows dell'AD, con la sua porta (tappa 2f, T24): prima 5985 fissa.
  const accesso = accessoWinrmDelDc(integration.winrm_credential_id);
  if (!accesso.ok) throw new Error(accesso.motivo);
  const { username, password, port } = accesso;
  const host = integration.dc_host;
  const realm = integration.domain || "";

  // v0.2.659: trova/crea un network_device "DHCP server" per il DC, così
  // possiamo popolare anche `dhcp_leases` (tabella unificata UI) oltre a
  // `ad_dhcp_leases`. Senza source_device_id la UNIQUE constraint non
  // permette l'UPSERT per i lease Windows. Dalla 2e (T20) nasce col binding
  // WinRM d'archivio, non con la colonna: `apparatoDhcpDelDc`.
  let windowsDhcpDeviceId: number | null = null;
  try {
    const esisteva = getNetworkDeviceByHost(integration.dc_host) != null;
    windowsDhcpDeviceId = apparatoDhcpDelDc(integration);
    if (!esisteva && windowsDhcpDeviceId != null) console.info(`[ad-client] creato l'apparato #${windowsDhcpDeviceId} per il DHCP Windows di «${integration.name}»`);
  } catch (e) {
    console.warn(`[ad-client] impossibile trovare/creare network_device DHCP: ${(e as Error).message}`);
  }

  // v0.2.658 audit bug 2R: ConvertTo-Json di PowerShell serializza `ScopeId`
  // e `IPAddress` come OGGETTI .NET annidati (con campo `IPAddressToString`),
  // non come stringhe. Il codice precedente faceva `scope.ScopeId ?? ""` e
  // otteneva `[object Object]` → skip di TUTTI i scope → 0 lease sincronizzati.
  // Fix: flattening lato PowerShell con Select-Object (calculated properties)
  // così i campi arrivano già come stringhe semplici.

  // Recupera scopes con campi appiattiti.
  // v0.2.659: aggiungo LeaseDuration (TotalSeconds) per calcolare last_seen
  // come (LeaseExpiryTime - LeaseDuration) sui singoli lease.
  const scopesJson = await run(
    host, port, username, password,
    `Get-DhcpServerv4Scope | Select-Object @{N='ScopeId';E={$_.ScopeId.IPAddressToString}}, Name, @{N='SubnetMask';E={$_.SubnetMask.IPAddressToString}}, @{N='State';E={$_.State.ToString()}}, @{N='LeaseDurationSeconds';E={[int]$_.LeaseDuration.TotalSeconds}} | ConvertTo-Json -Compress`,
    true,
    realm
  );

  let scopes: Array<{ ScopeId: string; Name?: string; State?: string; LeaseDurationSeconds?: number }> = [];
  try {
    const raw = JSON.parse(scopesJson);
    scopes = Array.isArray(raw) ? raw : [raw];
  } catch {
    throw new Error(`Risposta DHCP scopes non valida: ${scopesJson.substring(0, 200)}`);
  }

  const db = getDb();
  let total = 0;

  for (const scope of scopes) {
    const scopeId = String(scope.ScopeId ?? "").trim();
    const scopeName = scope.Name ?? null;
    const leaseDurationSec = typeof scope.LeaseDurationSeconds === "number" ? scope.LeaseDurationSeconds : null;
    if (!scopeId) continue;
    // Skip scope inattivi per non sprecare cicli
    if (scope.State && String(scope.State).toLowerCase() === "inactive") continue;

    let leasesJson: string;
    try {
      // v0.2.658 audit bug 2R: anche i lease hanno IPAddress come oggetto.
      // Calculated properties per estrarre stringhe pulite.
      leasesJson = await run(
        host, port, username, password,
        `Get-DhcpServerv4Lease -ScopeId "${scopeId}" | Select-Object @{N='IPAddress';E={$_.IPAddress.IPAddressToString}}, ClientId, HostName, @{N='AddressState';E={$_.AddressState.ToString()}}, @{N='LeaseExpiryTime';E={if($_.LeaseExpiryTime){$_.LeaseExpiryTime.ToString('o')}else{$null}}}, Description | ConvertTo-Json -Compress`,
        true,
        realm
      );
    } catch {
      continue; // scope senza lease attivi
    }

    let leases: Array<Record<string, unknown>> = [];
    try {
      const raw = JSON.parse(leasesJson);
      leases = Array.isArray(raw) ? raw : [raw];
    } catch {
      continue;
    }

    for (const lease of leases) {
      try {
        // IPAddress ora arriva come stringa pura grazie al flattening PS.
        // Defensive: gestisco anche eventuale oggetto residuo per compat.
        const ipRaw = lease.IPAddress;
        const ip = typeof ipRaw === "string"
          ? ipRaw.trim()
          : (ipRaw && typeof ipRaw === "object" && "IPAddressToString" in ipRaw
              ? String((ipRaw as { IPAddressToString: string }).IPAddressToString).trim()
              : "");
        const mac = String(lease.ClientId ?? lease.MACAddress ?? "").trim().toLowerCase().replace(/-/g, ":");
        if (!ip || !mac) continue;

        // Converti scadenza
        let leaseExpires: string | null = null;
        const expRaw = lease.LeaseExpiryTime ?? lease.ExpiryTime;
        if (expRaw) {
          try {
            // PowerShell DateTime: "/Date(ms)/" o ISO
            const ms = typeof expRaw === "string" && expRaw.startsWith("/Date(")
              ? parseInt(expRaw.slice(6, -2), 10)
              : NaN;
            leaseExpires = isNaN(ms) ? String(expRaw) : new Date(ms).toISOString();
          } catch { /* ignora */ }
        }

        // v0.2.659: last_seen = LeaseExpiryTime - LeaseDuration (approssimazione
        // del lease start = quando il client ha ottenuto/rinnovato il lease).
        // Per reservation inattive (LeaseExpiryTime=null) resta null →
        // l'UI lo mostra come "—" e il filtro "solo attivi" lo nasconde.
        let lastSeen: string | null = null;
        if (leaseExpires && leaseDurationSec && leaseDurationSec > 0) {
          try {
            const expMs = Date.parse(leaseExpires);
            if (!isNaN(expMs)) {
              lastSeen = new Date(expMs - leaseDurationSec * 1000).toISOString();
            }
          } catch { /* ignora */ }
        }

        const hostname = String(lease.HostName ?? lease.ClientId ?? "").trim() || null;
        const addressState = String(lease.AddressState ?? "").trim() || null;
        const description = String(lease.Description ?? "").trim() || null;

        upsertAdDhcpLease(integration.id, {
          scope_id: scopeId,
          scope_name: scopeName,
          ip_address: ip,
          mac_address: mac,
          hostname,
          lease_expires: leaseExpires,
          address_state: addressState,
          description,
          last_seen: lastSeen,
        });

        // v0.2.659: popola anche la tabella unificata `dhcp_leases` per i lease
        // Windows, così appaiono nella UI principale (insieme a Mikrotik) e
        // arricchiscono `mac_ip_mapping` → host. status mappato da AddressState:
        // ActiveReservation/Active → "bound", *Reservation → "static", altri → null.
        if (windowsDhcpDeviceId) {
          const statusMap =
            addressState === "Active" ? "bound" :
            addressState === "ActiveReservation" ? "bound" :
            addressState === "InactiveReservation" ? "expired" :
            addressState === "Released" ? "expired" :
            addressState === "Declined" ? "declined" : null;
          const isReservation = addressState?.includes("Reservation") ?? false;
          upsertDhcpLease({
            source_type: "windows",
            source_device_id: windowsDhcpDeviceId,
            source_name: integration.name,
            server_name: integration.dc_host,
            scope_id: scopeId,
            scope_name: scopeName,
            ip_address: ip,
            mac_address: mac,
            hostname,
            status: statusMap,
            lease_expires: leaseExpires,
            description,
            dynamic_lease: isReservation ? 0 : 1,
            last_seen: lastSeen,
          });

          // Arricchimento: registra il mapping MAC↔IP da DHCP così i workflow
          // di host discovery possono collegare hostname/vendor a IP dinamici.
          try {
            upsertMacIpMapping({
              mac,
              ip,
              source: "dhcp",
              source_device_id: windowsDhcpDeviceId,
              hostname: hostname ?? undefined,
            });
          } catch { /* ignora errori singolo mapping */ }
        }

        // Aggiorna ip_address su ad_computers per correlazione
        if (lease.HostName) {
          const hn = String(lease.HostName).toLowerCase().trim();
          db.prepare(`UPDATE ad_computers SET ip_address = ? WHERE integration_id = ? AND (LOWER(dns_host_name) LIKE ? OR LOWER(sam_account_name) = ?) AND ip_address IS NULL`)
            .run(ip, integration.id, `${hn}%`, hn.replace(/\$$/, ""));
        }

        total++;
      } catch { /* ignora singolo lease */ }
    }
  }

  return total;
}

/**
 * Collega computer AD agli host IPAM, arricchisce i dati esistenti e crea nuovi host
 * se l'IP è noto (da DNS/DHCP) e cade in una subnet gestita.
 */
async function linkComputersToHosts(integrationId: number): Promise<{ linked: number; created: number; enriched: number }> {
  const { getDb, linkAdComputerToHost: linkHost, updateHostIfExists, getNetworkContainingIp } = await import("@/lib/db");
  const db = getDb();
  const { AD_ANCORA_ELENCATO, collegabile, indiceAd, sciogliCollegamentiAd } = await import("./collegamenti");
  sciogliCollegamentiAd(db);
  const indice = indiceAd(db);
  let linked = 0;
  const created = 0;
  let enriched = 0;
  const linkedHostIds: number[] = [];

  const computers = db
    .prepare(`SELECT id, object_guid, dns_host_name, sam_account_name, ip_address,
                     display_name, operating_system
              FROM ad_computers c WHERE integration_id = ? AND host_id IS NULL AND ${AD_ANCORA_ELENCATO("c")}`)
    .all(integrationId) as Array<{
      id: number; object_guid: string; dns_host_name: string | null;
      sam_account_name: string; ip_address: string | null;
      display_name: string | null; operating_system: string | null;
    }>;

  for (const comp of computers) {
    try {
      const dnsHostName = comp.dns_host_name?.toLowerCase() ?? "";
      const samName = comp.sam_account_name.replace(/\$$/, "").toLowerCase();
      const shortDns = dnsHostName.split(".")[0];

      type HostRow = { id: number; ip: string; hostname: string | null; hostname_source: string | null; custom_name: string | null; dns_forward: string | null; dns_reverse: string | null; os_info: string | null };

      // 1. Cerca per hostname/dns nei host IPAM
      let host: HostRow | undefined = (dnsHostName || samName) ? db.prepare(`
        SELECT id, ip, hostname, hostname_source, custom_name, dns_forward, dns_reverse, os_info FROM hosts
        WHERE LOWER(hostname) = ? OR LOWER(hostname) = ? OR LOWER(hostname) = ?
           OR LOWER(dns_forward) LIKE ? OR LOWER(dns_reverse) LIKE ?
        LIMIT 1
      `).get(dnsHostName || samName, samName, shortDns || samName, dnsHostName ? `%${dnsHostName}%` : samName, dnsHostName ? `%${dnsHostName}%` : samName) as HostRow | undefined : undefined;

      // 2. Cerca per IP (da DNS lookup o DHCP)
      if (!host && comp.ip_address) {
        host = db.prepare("SELECT id, ip, hostname, hostname_source, custom_name, dns_forward, dns_reverse, os_info FROM hosts WHERE ip = ? LIMIT 1")
          .get(comp.ip_address) as HostRow | undefined;
      }

      // 3. Cerca per MAC (da ad_dhcp_leases — Windows Server DHCP)
      if (!host && (dnsHostName || samName)) {
        const dhcpLease = db.prepare(`
          SELECT mac_address FROM ad_dhcp_leases
          WHERE integration_id = ? AND hostname IS NOT NULL
            AND (LOWER(hostname) LIKE ? OR LOWER(hostname) LIKE ? OR LOWER(hostname) LIKE ?)
          LIMIT 1
        `).get(integrationId, `${dnsHostName}%`, `${samName}%`, `${shortDns}%`) as { mac_address: string } | undefined;
        if (dhcpLease?.mac_address) {
          host = db.prepare("SELECT id, ip, hostname, hostname_source, custom_name, dns_forward, dns_reverse, os_info FROM hosts WHERE LOWER(mac) = ? LIMIT 1")
            .get(dhcpLease.mac_address.toLowerCase()) as HostRow | undefined;
        }
      }

      // 4. Cerca per MAC (da mac_ip_mapping — DHCP MikroTik e altri)
      if (!host && (dnsHostName || samName)) {
        const mipLease = db.prepare(`
          SELECT mac_normalized FROM mac_ip_mapping
          WHERE source = 'dhcp' AND hostname IS NOT NULL
            AND (LOWER(hostname) = ? OR LOWER(hostname) = ? OR LOWER(hostname) = ?
                 OR LOWER(hostname) LIKE ? OR LOWER(hostname) LIKE ?)
          ORDER BY last_seen DESC LIMIT 1
        `).get(samName, dnsHostName, shortDns, `${samName}.%`, `${shortDns}.%`) as { mac_normalized: string } | undefined;
        if (mipLease?.mac_normalized) {
          host = db.prepare(`
            SELECT id, ip, hostname, hostname_source, custom_name, dns_forward, dns_reverse, os_info FROM hosts
            WHERE LOWER(mac) = ? OR LOWER(REPLACE(mac, ':', '')) = LOWER(REPLACE(?, ':', ''))
            LIMIT 1
          `).get(mipLease.mac_normalized, mipLease.mac_normalized) as HostRow | undefined;
        }
      }

      // Trovato, ma è un altro computer (indirizzo riassegnato, server rinominato): niente collegamento né ripiego per IP.
      if (host && !collegabile(comp, host, indice)) continue;

      // OS string per enrich/create. Fase 4: l'euristica server_windows/workstation
      // (da os_info) è stata rimossa — un solo scrittore (attribution v2).
      // L'evidenza "ad" emessa da emitEvidenceFromSignals (dimension category,
      // claim compute.server/compute.workstation da questo stesso operating_system)
      // la sostituisce nella fusione.
      const osRaw = comp.operating_system ?? "";
      const hostname = comp.dns_host_name ?? comp.sam_account_name.replace(/\$$/, "");

      if (host) {
        // ── Host trovato: collega e arricchisce ──────────────────────────
        linkHost(integrationId, comp.object_guid, host.id);

        const updates: Record<string, string> = {};
        if (osRaw && (!host.os_info || host.os_info === "unknown")) updates.os_info = osRaw;
        // AD è la fonte più affidabile per hostname: sovrascrive SEMPRE
        if (hostname) { updates.hostname = hostname; updates.hostname_source = "ad"; }

        if (Object.keys(updates).length > 0) {
          const setClause = Object.keys(updates).map((k) => `${k} = ?`).join(", ");
          db.prepare(`UPDATE hosts SET ${setClause}, updated_at = datetime('now') WHERE id = ?`)
            .run(...Object.values(updates), host.id);
          enriched++;
        }

        linked++;
        linkedHostIds.push(host.id);
      } else if (comp.ip_address) {
        // ── AD ha un IP ma IPAM non ha l'host: aggiorna solo se esiste ──
        // AD è una fonte PASSIVA (computer rimangono in AD anche se spenti/dismessi):
        // non creiamo host da AD. Il primo scan ICMP/discovery li creerà; al successivo
        // AD sync verranno linkati. Evita di re-introdurre host cancellati dall'utente.
        const network = getNetworkContainingIp(comp.ip_address);
        if (network) {
          const updated = updateHostIfExists({
            network_id: network.id,
            ip: comp.ip_address,
            hostname,
            hostname_source: "ad",
            os_info: osRaw || undefined,
          });
          if (updated) {
            linkHost(integrationId, comp.object_guid, updated.id);
            linked++;
            enriched++;
            linkedHostIds.push(updated.id);
          }
        }
      }
    } catch { /* errore su singolo computer, continua */ }
  }

  // Attribution v2 (fase 1, parallel-run): rifusione evidenze sugli host linkati/arricchiti
  const { recomputeAttributionSafe } = await import("@/lib/attribution/recompute");
  for (const id of linkedHostIds) recomputeAttributionSafe(id, "scan");

  return { linked, created, enriched };
}

/**
 * Test connessione LDAP senza sincronizzare.
 */
export async function testAdConnection(integrationId: number): Promise<{ success: boolean; message: string }> {
  const integration = getAdIntegrationById(integrationId);
  if (!integration) {
    return { success: false, message: "Integrazione non trovata" };
  }

  let client: Client | null = null;
  try {
    client = await connectLdap(integration);

    // Verifica base DN
    const { searchEntries: baseEntries } = await client.search(integration.base_dn, {
      scope: "base",
      filter: "(objectClass=*)",
      attributes: ["distinguishedName"],
    });
    const dn = baseEntries[0]?.distinguishedName ?? integration.base_dn;

    // Conta computer e utenti (paginato, timeLimit ridotto per velocità)
    let computerCount = 0;
    let userCount = 0;
    try {
      const { searchEntries: comps } = await client.search(integration.base_dn, {
        scope: "sub",
        filter: "(&(objectCategory=computer)(objectClass=computer))",
        attributes: ["objectGUID"],
        paged: { pageSize: 5 },
        timeLimit: 8,
      });
      computerCount = comps.length;
    } catch { /* ignora */ }
    try {
      const { searchEntries: usrs } = await client.search(integration.base_dn, {
        scope: "sub",
        filter: "(&(objectClass=user)(objectCategory=person)(!(objectClass=computer)))",
        attributes: ["objectGUID"],
        paged: { pageSize: 5 },
        timeLimit: 8,
      });
      userCount = usrs.length;
    } catch { /* ignora */ }

    // Ignora errori di unbind (connessione già chiusa dal server dopo le probing searches)
    try { await client.unbind(); } catch { /* ignora */ }

    const objectsInfo = (computerCount === 0 && userCount === 0)
      ? " — nessun oggetto trovato (verifica Base DN o permessi dell'utente LDAP)"
      : ` — trovati ≥${computerCount} computer, ≥${userCount} utenti`;

    return {
      success: true,
      message: `Connesso a ${integration.dc_host}, DN: ${dn}${objectsInfo}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);

    // Diagnosi ECONNRESET / ECONNREFUSED: quasi sempre LDAPS non configurato sul DC
    if (msg.includes("ECONNRESET") || msg.includes("ECONNREFUSED") || msg.includes("ETIMEDOUT")) {
      const proto = integration.use_ssl ? "LDAPS" : "LDAP";
      const hint = integration.use_ssl
        ? `Connessione ${proto} su porta ${integration.port} rifiutata dal DC. Probabilmente LDAPS non è abilitato (richiede AD Certificate Services o un certificato SSL sul DC). Prova a disabilitare SSL e usare la porta 389 (LDAP plain).`
        : `Connessione ${proto} su porta ${integration.port} rifiutata. Verifica che il DC sia raggiungibile e che la porta non sia bloccata da firewall.`;
      return { success: false, message: hint };
    }

    // Diagnosi credenziali non valide (LDAP error 49 / data 52e)
    if (msg.includes("52e") || msg.includes("data 52e") || msg.includes("AcceptSecurityContext") || msg.includes("Invalid credentials") || msg.includes("0x31")) {
      return {
        success: false,
        message: `Credenziali non valide (errore AD 52e). Verifica username e password. Formati accettati: "DOMINIO\\utente", "utente@dominio.local", oppure il DN completo "CN=utente,CN=Users,DC=dominio,DC=local".`,
      };
    }

    // Diagnosi account bloccato/scaduto (data 775 = account locked, 532 = password scaduta)
    if (msg.includes("data 775") || msg.includes("775:")) {
      return { success: false, message: "Account bloccato sul DC. Sblocca l'account in Active Directory Users and Computers." };
    }
    if (msg.includes("data 532") || msg.includes("532:")) {
      return { success: false, message: "Password scaduta per l'account di servizio. Reimposta la password sul DC." };
    }

    // Diagnosi LDAP signing / channel binding (error 0x8 strongerAuthRequired):
    // il DC rifiuta i bind in chiaro e richiede SSL/TLS sul canale.
    if (
      msg.includes("requires binds to turn on integrity checking") ||
      msg.includes("DSID-0C09035C") ||
      msg.includes("0000202B") ||
      /\bCode:\s*0x8\b/.test(msg)
    ) {
      return {
        success: false,
        message:
          "Il Domain Controller richiede LDAP signing/channel binding e rifiuta i bind in chiaro. Abilita SSL (LDAPS, porta 636) per questa integrazione. In alternativa l'app tenta automaticamente StartTLS sulla porta 389, ma serve comunque un certificato LDAPS valido sul DC (AD Certificate Services).",
      };
    }

    return { success: false, message: msg };
  }
}
