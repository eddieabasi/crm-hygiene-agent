import { Client } from "@notionhq/client";

function text(content: string) {
  return [{ type: "text" as const, text: { content } }];
}

async function main() {
  const auth = process.env.NOTION_API_KEY;
  const parent = process.env.NOTION_PARENT_PAGE_ID;
  if (!auth || !parent) {
    throw new Error("Missing environment variables: NOTION_API_KEY, NOTION_PARENT_PAGE_ID");
  }
  const notion = new Client({ auth });
  const databases = [
    {
      env: "NOTION_AUDIT_DB_ID",
      title: "CRM Hygiene Audit Log",
      properties: {
        Event: { title: {} },
        "Run ID": { rich_text: {} },
        Actor: { select: { options: [{ name: "system" }, { name: "agent" }, { name: "user" }] } },
        Object: { rich_text: {} },
        Action: { rich_text: {} },
        Result: { rich_text: {} },
        Timestamp: { date: {} },
        "Trace Link": { url: {} },
      },
    },
    {
      env: "NOTION_PROPOSALS_DB_ID",
      title: "CRM Hygiene Proposals",
      properties: {
        Proposal: { title: {} },
        "Proposal ID": { rich_text: {} },
        "Issue Type": { select: { options: [{ name: "missing_required_field" }, { name: "duplicate_contact" }, { name: "duplicate_company" }] } },
        Object: { rich_text: {} },
        Diff: { rich_text: {} },
        Confidence: { number: { format: "number" as const } },
        Severity: { select: { options: [{ name: "low" }, { name: "medium" }, { name: "high" }] } },
        Routing: { select: { options: [{ name: "auto_execute" }, { name: "needs_approval" }, { name: "blocked" }, { name: "no_action" }] } },
        Status: { select: { options: [{ name: "pending_approval" }, { name: "approved" }, { name: "rejected" }, { name: "executed" }, { name: "dry_run" }] } },
        Approver: { rich_text: {} },
        Reasoning: { rich_text: {} },
        "Trace Link": { url: {} },
      },
    },
    {
      env: "NOTION_EVIDENCE_DB_ID",
      title: "CRM Hygiene Evidence",
      properties: {
        Evidence: { title: {} },
        Finding: { rich_text: {} },
        Source: { select: { options: [{ name: "hubspot" }, { name: "detector" }, { name: "hubspot_unavailable" }] } },
        Field: { rich_text: {} },
        Value: { rich_text: {} },
        "Observed At": { date: {} },
        Proposal: { rich_text: {} },
      },
    },
  ];

  for (const database of databases) {
    const existing = process.env[database.env];
    if (existing) {
      console.log(`${database.env} already set (${existing}). Skipping.`);
      continue;
    }
    const created = await notion.databases.create({
      parent: { type: "page_id", page_id: parent },
      title: text(database.title),
      initial_data_source: { properties: database.properties as never },
    });
    console.log(`${database.env}=${created.id}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
