import { prisma } from "../server/db.js";
import { decryptJson } from "../server/crypto.js";
import {
  MicrosoftClient,
  type MicrosoftCredentials,
} from "../server/integrations/microsoft/auth.js";

// Application permissions the current integration already relies on.
const CURRENT_ROLES = [
  { name: "User.Read.All", purpose: "list enabled Entra users" },
  { name: "Calendars.Read", purpose: "read calendar events for meetings" },
  { name: "Reports.Read.All", purpose: "per-user email counts" },
];

// Application permissions needed to add transcripts (Wave 2).
const TRANSCRIPT_ROLES = [
  {
    name: "OnlineMeetings.Read.All",
    purpose: "resolve a calendar event to its onlineMeeting id",
  },
  {
    name: "OnlineMeetingTranscript.Read.All",
    purpose: "list + download transcript VTT",
  },
  {
    name: "OnlineMeetingArtifact.Read.All",
    purpose: "attendance reports (nice-to-have)",
  },
  {
    name: "OnlineMeetingRecording.Read.All",
    purpose: "download the meeting recording (optional)",
  },
];

interface TokenClaims {
  roles?: string[];
  app_displayname?: string;
  appid?: string;
  tid?: string;
  aud?: string;
}

function decodeJwt(token: string): TokenClaims {
  const parts = token.split(".");
  if (parts.length < 2) return {};
  const payload = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
  const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
  try {
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
  } catch {
    return {};
  }
}

function line(char = "─", n = 60) {
  return char.repeat(n);
}

async function probeOrg(row: {
  organizationId: string;
  encryptedCredentials: Uint8Array;
  status: string;
}) {
  const org = await prisma.organization.findUnique({
    where: { id: row.organizationId },
    select: { name: true, slug: true },
  });
  console.log(`\n${line("═")}`);
  console.log(`Org: ${org?.name ?? "(unknown)"}  [${row.organizationId}]`);
  console.log(`Integration status: ${row.status}`);

  let creds: MicrosoftCredentials;
  try {
    creds = decryptJson<MicrosoftCredentials>(Buffer.from(row.encryptedCredentials));
  } catch (err) {
    console.error(`  ✗ decrypt failed: ${err instanceof Error ? err.message : err}`);
    return;
  }

  console.log(`Tenant ID  : ${creds.tenantId}`);
  console.log(`Client ID  : ${creds.clientId}`);
  console.log(`Dynamics URL: ${creds.dynamicsUrl}`);

  const client = new MicrosoftClient(creds);

  let graphToken: string;
  try {
    graphToken = await client.getAccessToken("graph");
  } catch (err) {
    console.error(
      `\n  ✗ Graph token exchange failed: ${err instanceof Error ? err.message : err}`,
    );
    return;
  }

  const claims = decodeJwt(graphToken);
  const grantedRoles = new Set(claims.roles ?? []);
  const nameFromToken = claims.app_displayname ?? "(not present in token)";

  console.log(`\nApp registration display name (from token): ${nameFromToken}`);
  console.log(`  → In Azure Portal: App Registrations → search "${nameFromToken}"`);
  console.log(`  → or search by Application (client) ID: ${creds.clientId}`);

  console.log(`\nGranted application permissions (${grantedRoles.size} total):`);
  if (grantedRoles.size === 0) {
    console.log(`  (none — token has no roles claim; something is wrong)`);
  } else {
    for (const r of [...grantedRoles].sort()) console.log(`  ✓ ${r}`);
  }

  console.log(`\nCurrent-integration permissions:`);
  for (const p of CURRENT_ROLES) {
    console.log(
      `  ${grantedRoles.has(p.name) ? "✓" : "✗"} ${p.name.padEnd(38)} — ${p.purpose}`,
    );
  }

  console.log(`\nTranscript prerequisites (Wave 2):`);
  const missingTranscript: string[] = [];
  for (const p of TRANSCRIPT_ROLES) {
    const has = grantedRoles.has(p.name);
    if (!has) missingTranscript.push(p.name);
    console.log(`  ${has ? "✓" : "✗"} ${p.name.padEnd(38)} — ${p.purpose}`);
  }

  // Live look-up: app registration display name via Graph. Requires
  // Application.Read.All — informational only, we don't error if missing.
  try {
    const resp = await client.fetch(
      "graph",
      `https://graph.microsoft.com/v1.0/applications?$filter=appId eq '${creds.clientId}'&$select=id,appId,displayName,createdDateTime,signInAudience`,
    );
    if (resp.ok) {
      const body = (await resp.json()) as {
        value?: Array<{
          id: string;
          displayName: string;
          createdDateTime: string;
          signInAudience?: string;
        }>;
      };
      const app = body.value?.[0];
      if (app) {
        console.log(`\nApp registration (via Graph lookup):`);
        console.log(`  Display name : ${app.displayName}`);
        console.log(`  Object ID    : ${app.id}`);
        console.log(`  Created      : ${app.createdDateTime}`);
        if (app.signInAudience) console.log(`  Audience     : ${app.signInAudience}`);
      }
    } else {
      console.log(
        `\nApp-registration Graph lookup: HTTP ${resp.status} (needs Application.Read.All — non-blocking).`,
      );
    }
  } catch (err) {
    console.log(
      `\nApp-registration Graph lookup failed: ${err instanceof Error ? err.message : err}`,
    );
  }

  // Live look-up: does the Teams Application Access Policy allow this app to
  // read online meetings for a real user? A 200 (even with zero meetings)
  // confirms the policy is in place. A 403 confirms it is not.
  console.log(`\nProbing Teams Application Access Policy…`);
  if (!grantedRoles.has("OnlineMeetings.Read.All")) {
    console.log(
      `  ↷ skipped — OnlineMeetings.Read.All is not granted yet, so the policy check would be inconclusive.`,
    );
  } else {
    const oneUser = await prisma.microsoftUser.findFirst({
      where: { organizationId: row.organizationId, isEnabled: true },
      select: { msObjectId: true, upn: true },
    });
    if (!oneUser) {
      console.log(
        `  ↷ skipped — no synced MicrosoftUser rows to probe against. Run a user sync first.`,
      );
    } else {
      const probe = await client.fetch(
        "graph",
        `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(oneUser.msObjectId)}/onlineMeetings?$top=1`,
      );
      if (probe.ok) {
        console.log(
          `  ✓ HTTP ${probe.status} — Application Access Policy IS in place for ${oneUser.upn}.`,
        );
      } else {
        const text = await probe.text();
        console.log(
          `  ✗ HTTP ${probe.status} — likely missing Application Access Policy for ${oneUser.upn}.`,
        );
        console.log(`     Detail: ${text.slice(0, 300)}`);
      }
    }
  }

  // Summary + actionable next steps for this org.
  console.log(`\n${line("·")}`);
  console.log(`Verdict for org "${org?.name ?? row.organizationId}":`);
  if (missingTranscript.length === 0) {
    console.log(`  ✓ All Wave-2 permissions granted. If the policy probe above`);
    console.log(`    was ✓, transcripts should just work — build Wave 2 code.`);
  } else {
    console.log(`  ✗ Missing ${missingTranscript.length} application permission(s):`);
    for (const r of missingTranscript) console.log(`      • ${r}`);
    console.log(``);
    console.log(`  Fix (needs a tenant admin, not the app):`);
    console.log(
      `    1. Azure Portal → Microsoft Entra ID → App Registrations → open "${nameFromToken}"`,
    );
    console.log(`    2. API permissions → Add permission → Microsoft Graph → Application permissions`);
    console.log(`    3. Tick each missing permission above → Add permissions`);
    console.log(`    4. Click "Grant admin consent for <tenant>"`);
  }
  console.log(``);
  console.log(`  Then also grant the Teams Application Access Policy (once per tenant):`);
  console.log(`    Install-Module MicrosoftTeams -Scope CurrentUser`);
  console.log(`    Connect-MicrosoftTeams`);
  console.log(
    `    New-CsApplicationAccessPolicy -Identity SalesDashboardApp -AppIds "${creds.clientId}" -Description "Sales dashboard read"`,
  );
  console.log(`    Grant-CsApplicationAccessPolicy -PolicyName SalesDashboardApp -Global`);
  console.log(`      (use -Identity user@domain instead of -Global to limit scope)`);
}

async function main() {
  const rows = await prisma.integration.findMany({
    where: { provider: "MICROSOFT" },
    select: { organizationId: true, encryptedCredentials: true, status: true },
  });
  console.log(`Found ${rows.length} Microsoft integration(s).`);
  if (rows.length === 0) {
    console.log(`Nothing to probe — connect a Microsoft integration first.`);
    await prisma.$disconnect();
    return;
  }
  for (const row of rows) {
    try {
      await probeOrg({
        organizationId: row.organizationId,
        encryptedCredentials: row.encryptedCredentials,
        status: row.status,
      });
    } catch (err) {
      console.error(
        `\n✗ Unhandled error for org ${row.organizationId}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  await prisma.$disconnect();
  console.log(`\n${line("═")}`);
  console.log(`Done. Nothing was written or changed.`);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
