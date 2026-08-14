import { prisma } from "../server/db.js";
import { decryptJson } from "../server/crypto.js";
import {
  MicrosoftClient,
  type MicrosoftCredentials,
} from "../server/integrations/microsoft/auth.js";

async function main() {
  const argOrg = process.argv[2];
  const rows = await prisma.integration.findMany({
    where: { provider: "MICROSOFT" },
    select: { organizationId: true, encryptedCredentials: true, status: true },
  });
  const row = argOrg
    ? rows.find((r) => r.organizationId === argOrg)
    : rows.find((r) => r.status === "CONNECTED");
  if (!row) {
    console.error("no connected MICROSOFT integration");
    process.exit(1);
  }
  const creds = decryptJson<MicrosoftCredentials>(
    Buffer.from(row.encryptedCredentials),
  );
  const client = new MicrosoftClient(creds);

  // Optional: pass a specific meeting id as the second arg.
  const meetingId = process.argv[3];
  const meeting = meetingId
    ? await prisma.microsoftMeeting.findFirst({
        where: { id: meetingId, organizationId: row.organizationId },
        select: {
          organizerObjectId: true,
          organizerUpn: true,
          subject: true,
          joinWebUrl: true,
        },
      })
    : await prisma.microsoftMeeting.findFirst({
        where: { organizationId: row.organizationId },
        orderBy: { startTime: "desc" },
        select: {
          organizerObjectId: true,
          organizerUpn: true,
          subject: true,
          joinWebUrl: true,
        },
      });
  if (!meeting || !meeting.joinWebUrl) {
    console.error("no meeting with joinWebUrl");
    process.exit(1);
  }

  console.log(`Meeting: "${meeting.subject}"`);
  console.log(`Organizer: ${meeting.organizerUpn} (${meeting.organizerObjectId})`);
  console.log(`joinWebUrl (stored): ${meeting.joinWebUrl.slice(0, 90)}…`);
  console.log();

  // TEST — exact $filter=JoinWebUrl (what our route does).
  console.log("─── TEST 1: $filter=JoinWebUrl eq '<url>' (as-stored) ───");
  {
    const url =
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(meeting.organizerObjectId)}/onlineMeetings` +
      `?$filter=JoinWebUrl eq '${meeting.joinWebUrl.replace(/'/g, "''")}'` +
      `&$select=id,joinWebUrl,subject,startDateTime`;
    const r = await client.fetch("graph", url);
    console.log(`HTTP ${r.status}`);
    if (r.ok) {
      const b = (await r.json()) as { value?: Array<{ id: string; joinWebUrl: string; subject?: string | null }> };
      console.log(`  results: ${b.value?.length ?? 0}`);
      if (b.value?.[0]) {
        console.log(`  ✓ ${b.value[0].subject ?? "(no subject)"}  id=${b.value[0].id.slice(0, 60)}…`);
      }
    } else {
      console.log("  ✗ " + (await r.text()).slice(0, 300));
    }
  }

  // TEST 2 — try decoded joinWebUrl (some Graph tenants store the decoded form)
  console.log();
  console.log("─── TEST 2: same $filter but with URL-decoded value ───");
  {
    const decoded = decodeURIComponent(meeting.joinWebUrl);
    const url =
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(meeting.organizerObjectId)}/onlineMeetings` +
      `?$filter=JoinWebUrl eq '${decoded.replace(/'/g, "''")}'` +
      `&$select=id,joinWebUrl,subject,startDateTime`;
    const r = await client.fetch("graph", url);
    console.log(`HTTP ${r.status}`);
    if (r.ok) {
      const b = (await r.json()) as { value?: Array<{ id: string; joinWebUrl: string }> };
      console.log(`  results: ${b.value?.length ?? 0}`);
      if (b.value?.[0]) {
        console.log(`  ✓ id=${b.value[0].id.slice(0, 60)}…`);
        console.log(`  Graph-stored joinWebUrl: ${b.value[0].joinWebUrl.slice(0, 200)}`);
      }
    } else {
      console.log("  ✗ " + (await r.text()).slice(0, 300));
    }
  }

  // TEST 3 — trim to the base meetup-join path (drops the ?context= query
  // string that Graph sometimes doesn't preserve).
  console.log();
  console.log("─── TEST 3: base URL without ?context= tail ───");
  {
    const trimmed = meeting.joinWebUrl.split("?")[0]!;
    const url =
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(meeting.organizerObjectId)}/onlineMeetings` +
      `?$filter=startswith(JoinWebUrl, '${trimmed.replace(/'/g, "''")}')` +
      `&$select=id,joinWebUrl,subject,startDateTime`;
    const r = await client.fetch("graph", url);
    console.log(`HTTP ${r.status}`);
    if (r.ok) {
      const b = (await r.json()) as { value?: Array<{ id: string; joinWebUrl: string }> };
      console.log(`  results: ${b.value?.length ?? 0}`);
      if (b.value?.[0]) {
        console.log(`  ✓ id=${b.value[0].id.slice(0, 60)}…`);
        console.log(`  Graph-stored: ${b.value[0].joinWebUrl.slice(0, 200)}`);
      }
    } else {
      console.log("  ✗ " + (await r.text()).slice(0, 400));
    }
  }

  // TEST 4 — full transcript path if TEST 1 succeeded.
  console.log();
  console.log("─── TEST 4: list transcripts + recordings ───");
  {
    const url =
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(meeting.organizerObjectId)}/onlineMeetings` +
      `?$filter=JoinWebUrl eq '${meeting.joinWebUrl.replace(/'/g, "''")}'&$select=id`;
    const r = await client.fetch("graph", url);
    if (!r.ok) {
      console.log(`  ✗ can't resolve onlineMeeting first (HTTP ${r.status})`);
    } else {
      const b = (await r.json()) as { value?: Array<{ id: string }> };
      const om = b.value?.[0];
      if (!om) {
        console.log(`  ✗ onlineMeeting lookup returned no results`);
      } else {
        const tr = await client.fetch(
          "graph",
          `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(meeting.organizerObjectId)}/onlineMeetings/${encodeURIComponent(om.id)}/transcripts`,
        );
        console.log(`  transcripts endpoint: HTTP ${tr.status}`);
        if (tr.ok) {
          const tb = (await tr.json()) as { value?: unknown[] };
          console.log(`  transcript count: ${tb.value?.length ?? 0}`);
          if ((tb.value?.length ?? 0) === 0) {
            console.log(`  → meeting exists but was NOT transcribed by Teams (need transcription enabled + started during the meeting)`);
          } else {
            console.log(`  ✓ transcripts available — Wave 2 fully working for this meeting`);
          }
        } else {
          console.log(`  ✗ ${(await tr.text()).slice(0, 300)}`);
        }

        const rec = await client.fetch(
          "graph",
          `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(meeting.organizerObjectId)}/onlineMeetings/${encodeURIComponent(om.id)}/recordings`,
        );
        console.log(`  recordings endpoint: HTTP ${rec.status}`);
        if (rec.ok) {
          const rb = (await rec.json()) as { value?: unknown[] };
          console.log(`  recording count: ${rb.value?.length ?? 0}`);
        }
      }
    }
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
