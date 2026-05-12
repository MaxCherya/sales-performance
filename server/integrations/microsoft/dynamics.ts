import { logger } from "../../logger.js";
import type { MicrosoftClient } from "./auth.js";

const API_PATH = "/api/data/v9.2";

export interface DynamicsActivityRow {
  activityid: string;
  activitytypecode: string;
  subject: string | null;
  _ownerid_value: string | null;
  scheduledstart: string | null;
  scheduledend: string | null;
  actualdurationminutes: number | null;
  statuscode: number | null;
  statecode: number | null;
  _regardingobjectid_value: string | null;
  _regardingobjectid_value_type: string | null;
  modifiedon: string;
}

export interface DynamicsOpportunityRow {
  opportunityid: string;
  name: string | null;
  statecode: number;
  statuscode: number | null;
  estimatedvalue: number | null;
  actualvalue: number | null;
  _ownerid_value: string | null;
  _customerid_value: string | null;
  _customerid_value_type: string | null;
  createdon: string | null;
  actualclosedate: string | null;
  estimatedclosedate: string | null;
  modifiedon: string;
}

export interface DynamicsContactRow {
  contactid: string;
  firstname: string | null;
  lastname: string | null;
  fullname: string | null;
  emailaddress1: string | null;
  telephone1: string | null;
  telephone2: string | null;
  mobilephone: string | null;
  _parentcustomerid_value: string | null;
  _ownerid_value: string | null;
  modifiedon: string;
}

export interface DynamicsLeadRow {
  leadid: string;
  subject: string | null;
  fullname: string | null;
  firstname: string | null;
  lastname: string | null;
  companyname: string | null;
  emailaddress1: string | null;
  telephone1: string | null;
  mobilephone: string | null;
  statecode: number | null;
  statuscode: number | null;
  _ownerid_value: string | null;
  createdon: string | null;
  modifiedon: string;
}

export interface DynamicsAccountRow {
  accountid: string;
  name: string | null;
  telephone1: string | null;
  telephone2: string | null;
  telephone3: string | null;
  _primarycontactid_value: string | null;
  _ownerid_value: string | null;
  modifiedon: string;
}

export interface DynamicsSystemUserRow {
  systemuserid: string;
  fullname: string | null;
  internalemailaddress: string | null;
  domainname: string | null;
  isdisabled: boolean;
  azureactivedirectoryobjectid: string | null;
}

const DEFAULT_HEADERS: Record<string, string> = {
  "OData-MaxVersion": "4.0",
  "OData-Version": "4.0",
  "Content-Type": "application/json",
  "If-None-Match": "null",
  Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue,*"',
};

async function pagedGet<T>(
  client: MicrosoftClient,
  baseUrl: string,
  initialPath: string,
  headers: Record<string, string> = {},
): Promise<T[]> {
  const all: T[] = [];
  let url: string | null = `${baseUrl}${initialPath}`;
  let safety = 0;
  while (url && safety < 100) {
    safety += 1;
    const res = await client.fetch("dynamics", url, {
      headers: { ...DEFAULT_HEADERS, ...headers },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Dynamics GET ${url} → ${res.status}: ${text.slice(0, 400)}`);
    }
    const body = (await res.json()) as { value: T[]; "@odata.nextLink"?: string };
    all.push(...(body.value ?? []));
    url = body["@odata.nextLink"] ?? null;
  }
  return all;
}

function entityTypeFromValue(rawType: string | null | undefined): string | null {
  if (!rawType) return null;
  // Dynamics annotates lookup fields with the navigation entity name, e.g. "account" or "contact".
  return rawType.toLowerCase();
}

export async function listActivities(
  client: MicrosoftClient,
  modifiedSince?: Date,
): Promise<DynamicsActivityRow[]> {
  const base = client.dynamicsBaseUrl + API_PATH;
  const filters = [
    "activitytypecode eq 'phonecall' or activitytypecode eq 'email' or activitytypecode eq 'appointment' or activitytypecode eq 'task'",
  ];
  if (modifiedSince) {
    filters.push(`modifiedon ge ${modifiedSince.toISOString()}`);
  }
  const params = new URLSearchParams({
    $select:
      "activityid,activitytypecode,subject,_ownerid_value,scheduledstart,scheduledend,actualdurationminutes,statuscode,statecode,_regardingobjectid_value,modifiedon",
    $filter: filters.join(" and "),
    $top: "5000",
  });
  return pagedGet<DynamicsActivityRow>(client, base, `/activitypointers?${params.toString()}`);
}

export async function listOpportunities(
  client: MicrosoftClient,
  modifiedSince?: Date,
): Promise<DynamicsOpportunityRow[]> {
  const base = client.dynamicsBaseUrl + API_PATH;
  const params = new URLSearchParams({
    $select:
      "opportunityid,name,statecode,statuscode,estimatedvalue,actualvalue,_ownerid_value,_customerid_value,createdon,actualclosedate,estimatedclosedate,modifiedon",
    $top: "5000",
  });
  if (modifiedSince) {
    params.set("$filter", `modifiedon ge ${modifiedSince.toISOString()}`);
  }
  return pagedGet<DynamicsOpportunityRow>(client, base, `/opportunities?${params.toString()}`);
}

export async function listContacts(client: MicrosoftClient): Promise<DynamicsContactRow[]> {
  const base = client.dynamicsBaseUrl + API_PATH;
  const params = new URLSearchParams({
    $select:
      "contactid,firstname,lastname,fullname,emailaddress1,telephone1,telephone2,mobilephone,_parentcustomerid_value,_ownerid_value,modifiedon",
    $top: "5000",
  });
  return pagedGet<DynamicsContactRow>(client, base, `/contacts?${params.toString()}`);
}

export async function listLeads(client: MicrosoftClient): Promise<DynamicsLeadRow[]> {
  const base = client.dynamicsBaseUrl + API_PATH;
  const params = new URLSearchParams({
    $select:
      "leadid,subject,fullname,firstname,lastname,companyname,emailaddress1,telephone1,mobilephone,statecode,statuscode,_ownerid_value,createdon,modifiedon",
    $top: "5000",
  });
  return pagedGet<DynamicsLeadRow>(client, base, `/leads?${params.toString()}`);
}

export async function listAccounts(client: MicrosoftClient): Promise<DynamicsAccountRow[]> {
  const base = client.dynamicsBaseUrl + API_PATH;
  const params = new URLSearchParams({
    $select:
      "accountid,name,telephone1,telephone2,telephone3,_primarycontactid_value,_ownerid_value,modifiedon",
    $top: "5000",
  });
  return pagedGet<DynamicsAccountRow>(client, base, `/accounts?${params.toString()}`);
}

export async function listSystemUsers(
  client: MicrosoftClient,
): Promise<DynamicsSystemUserRow[]> {
  const base = client.dynamicsBaseUrl + API_PATH;
  const params = new URLSearchParams({
    $select:
      "systemuserid,fullname,internalemailaddress,domainname,isdisabled,azureactivedirectoryobjectid",
    $filter: "isdisabled eq false",
    $top: "5000",
  });
  return pagedGet<DynamicsSystemUserRow>(client, base, `/systemusers?${params.toString()}`);
}

/**
 * Pings the Web API with a tiny query. Used by the connect endpoint to verify
 * the credentials + application user setup BEFORE we persist anything.
 */
export async function pingDynamics(client: MicrosoftClient): Promise<void> {
  const base = client.dynamicsBaseUrl + API_PATH;
  const res = await client.fetch("dynamics", `${base}/WhoAmI`, {
    headers: DEFAULT_HEADERS,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Dynamics WhoAmI → ${res.status}: ${text.slice(0, 400)}`);
  }
  logger.debug({}, "dynamics_ping_ok");
}

/** Pulls the entity-name annotation off a Dynamics lookup value, if present. */
export function lookupEntityType(
  obj: Record<string, unknown>,
  field: string,
): string | null {
  const annotation = obj[`${field}@Microsoft.Dynamics.CRM.lookuplogicalname`];
  if (typeof annotation === "string") return entityTypeFromValue(annotation);
  return null;
}

/** Reads a formatted-value annotation, useful for display strings. */
export function lookupFormatted(
  obj: Record<string, unknown>,
  field: string,
): string | null {
  const v = obj[`${field}@OData.Community.Display.V1.FormattedValue`];
  return typeof v === "string" ? v : null;
}
