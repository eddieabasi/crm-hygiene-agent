/**
 * Creates labeled HubSpot companies and contacts that exercise the hygiene
 * detectors. Safe to rerun: existing coverage records are reused by name or email.
 *
 * Usage: npx tsx scripts/seed-coverage-records.ts
 */

const token = process.env.HUBSPOT_ACCESS_TOKEN;
if (!token) {
  console.error("HUBSPOT_ACCESS_TOKEN is not set");
  process.exit(1);
}

type Props = Record<string, string>;

type HubSpotResponse = {
  message?: string;
  id?: string;
  results?: Array<{ id?: string }>;
};

async function hubspot(path: string, method = "GET", body?: unknown): Promise<{ status: number; data: HubSpotResponse | null }> {
  const response = await fetch(`https://api.hubapi.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: HubSpotResponse | null = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text.slice(0, 300) };
  }
  return { status: response.status, data };
}

async function findCompany(name: string): Promise<string | null> {
  const { status, data } = await hubspot("/crm/v3/objects/companies/search", "POST", {
    filterGroups: [{ filters: [{ propertyName: "name", operator: "EQ", value: name }] }],
    properties: ["name"],
    limit: 5,
  });
  if (status !== 200) throw new Error(`Company search failed (${status}): ${data?.message ?? ""}`);
  return data?.results?.[0]?.id ?? null;
}

async function findContact(email: string): Promise<string | null> {
  const { status, data } = await hubspot("/crm/v3/objects/contacts/search", "POST", {
    filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: email }] }],
    properties: ["email"],
    limit: 5,
  });
  if (status !== 200) throw new Error(`Contact search failed (${status}): ${data?.message ?? ""}`);
  return data?.results?.[0]?.id ?? null;
}

async function upsertCompany(key: string, properties: Props): Promise<string> {
  const existing = await findCompany(properties.name ?? key);
  if (existing) {
    console.log(`reuse company ${properties.name} ${existing}`);
    return existing;
  }
  const { status, data } = await hubspot("/crm/v3/objects/companies", "POST", { properties });
  if (status >= 300) throw new Error(`Create company ${properties.name} failed (${status}): ${data?.message ?? JSON.stringify(data).slice(0, 240)}`);
  if (!data?.id) throw new Error(`Create company ${properties.name} returned no id`);
  console.log(`create company ${properties.name} ${data.id}`);
  return data.id;
}

async function upsertContact(properties: Props): Promise<string> {
  const email = properties.email;
  if (email) {
    const existing = await findContact(email);
    if (existing) {
      console.log(`reuse contact ${email} ${existing}`);
      return existing;
    }
  }
  const { status, data } = await hubspot("/crm/v3/objects/contacts", "POST", { properties });
  if (status >= 300) {
    console.log(`skip contact ${email ?? properties.firstname}: ${status} ${data?.message ?? ""}`);
    return "";
  }
  if (!data?.id) {
    console.log(`skip contact ${email ?? properties.firstname}: create returned no id`);
    return "";
  }
  console.log(`create contact ${email ?? properties.firstname} ${data.id}`);
  return data.id;
}

async function associate(contactId: string, companyId: string): Promise<void> {
  if (!contactId || !companyId) return;
  const { status, data } = await hubspot(
    `/crm/v4/objects/contact/${contactId}/associations/default/company/${companyId}`,
    "PUT",
  );
  if (status >= 300) {
    console.log(`associate ${contactId} -> ${companyId} failed (${status}): ${data?.message ?? ""}`);
    return;
  }
  console.log(`associate ${contactId} -> ${companyId}`);
}

async function main() {
  const acme = await upsertCompany("acme", {
    name: "Coverage Acme Inc",
    domain: "coverage-acme.com",
    website: "https://www.coverage-acme.com",
    phone: "+14155552671",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
    city: "San Francisco",
  });
  const acmeDup = await upsertCompany("acme-dup", {
    name: "Coverage Acme Incorporated",
    domain: "coverage-acme.com",
    website: "https://coverage-acme.com",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
  });
  const beta = await upsertCompany("beta", {
    name: "  coverage beta labs  ",
    domain: "coverage-beta.com",
    website: "https://www.coverage-beta-site.com",
    phone: "4155552671",
    country: "usa",
    state: "california",
    lifecyclestage: "lead",
  });
  const northwind = await upsertCompany("northwind", {
    name: "Coverage Northwind Traders",
    domain: "coverage-northwind.com",
    website: "https://coverage-northwind.com",
    phone: "+12125550100",
    lifecyclestage: "customer",
    country: "United States",
    state: "NY",
  });
  const northwindFuzzy = await upsertCompany("northwind-fuzzy", {
    name: "Coverage Northwind Trader",
    domain: "coverage-northwind-fuzzy.com",
    website: "https://coverage-northwind-fuzzy.com",
    lifecyclestage: "customer",
    country: "United States",
    state: "NY",
  });
  const missing = await upsertCompany("missing", {
    name: "Coverage Missing Domain",
    lifecyclestage: "",
    country: "United States",
    state: "WA",
  });
  const orphanTarget = await upsertCompany("orphan-target", {
    name: "Coverage Orphan Target",
    domain: "coverage-orphan.com",
    website: "https://coverage-orphan.com",
    lifecyclestage: "lead",
    country: "United States",
    state: "CA",
  });
  const harborA = await upsertCompany("harbor-a", {
    name: "Coverage Harbor Labs",
    domain: "coverage-harbor-a.com",
    website: "https://coverage-harbor-a.com",
    lifecyclestage: "lead",
    country: "United States",
    state: "CA",
  });
  const harborB = await upsertCompany("harbor-b", {
    name: "Coverage Harbor Labs",
    domain: "coverage-harbor-b.com",
    website: "https://coverage-harbor-b.com",
    lifecyclestage: "lead",
    country: "United States",
    state: "CA",
  });
  const clean = await upsertCompany("clean", {
    name: "Coverage Clean Co",
    domain: "coverage-clean.com",
    website: "https://coverage-clean.com",
    phone: "+14155553000",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
  });

  const jane = await upsertContact({
    email: "jane.coverage@coverage-acme.com",
    firstname: "Jane",
    lastname: "Coverage",
    phone: "+14155550100",
    company: "Coverage Acme Inc",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
  });
  const janePhone = await upsertContact({
    email: "jane.phone@coverage-acme.com",
    firstname: "Janet",
    lastname: "Coverage",
    phone: "+14155550100",
    company: "Coverage Acme Inc",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
  });
  const janeFuzzy = await upsertContact({
    email: "jane.fuzzy@coverage-acme.com",
    firstname: "Jane",
    lastname: "Coverag",
    phone: "+14155550111",
    company: "Coverage Acme Inc",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
  });
  const bob = await upsertContact({
    email: "bob.coverage@gmail.com",
    firstname: "Bob",
    lastname: "Builder",
    company: "Coverage Acme Inc",
    phone: "+14155550199",
    lifecyclestage: "lead",
    country: "United States",
    state: "CA",
  });
  const sam = await upsertContact({
    email: "sam.coverage@coverage-orphan.com",
    firstname: "Sam",
    lastname: "Lee",
    phone: "+14155550222",
    lifecyclestage: "lead",
    country: "United States",
    state: "CA",
  });
  const ambiguous = await upsertContact({
    email: "harbor.coverage@gmail.com",
    firstname: "Harper",
    lastname: "Lane",
    company: "Coverage Harbor Labs",
    phone: "+14155550233",
    lifecyclestage: "lead",
    country: "United States",
    state: "CA",
  });
  const invalidEmail = await upsertContact({
    email: "not-an-email",
    firstname: "Pat",
    lastname: "Ng",
    phone: "+14155550333",
    company: "Coverage Northwind Traders",
    lifecyclestage: "lead",
    country: "United States",
    state: "NY",
  });
  const rita = await upsertContact({
    email: "rita.coverage@coverage-northwind.com",
    firstname: "Rita",
    lastname: "Lopez",
    phone: "(415) 555-0199",
    company: "Coverage Northwind Traders",
    country: "United States",
    lifecyclestage: "customer",
    state: "NY",
  });
  const missingContact = await upsertContact({
    email: "missing.coverage@coverage-northwind.com",
    firstname: "",
    lastname: "Fields",
    phone: "",
    company: "Coverage Northwind Traders",
    lifecyclestage: "",
    country: "United States",
    state: "NY",
  });
  const lifecycle = await upsertContact({
    email: "newlead.coverage@coverage-acme.com",
    firstname: "New",
    lastname: "Lead",
    phone: "+14155550444",
    company: "Coverage Acme Inc",
    lifecyclestage: "subscriber",
    country: "United States",
    state: "CA",
  });
  const format = await upsertContact({
    email: "alice.coverage@coverage-northwind.com",
    firstname: "  alice",
    lastname: "SMITH  ",
    phone: "+14155550555",
    company: "Coverage Northwind Traders",
    country: "usa",
    state: "new york",
    lifecyclestage: "customer",
  });
  const conflict = await upsertContact({
    email: "casey.coverage@coverage-acme.com",
    firstname: "Casey",
    lastname: "Ng",
    phone: "+14155550666",
    company: "Totally Different LLC",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
  });
  const disposable = await upsertContact({
    email: "temp.coverage@mailinator.com",
    firstname: "Temp",
    lastname: "User",
    phone: "+14155550999",
    company: "Coverage Northwind Traders",
    lifecyclestage: "lead",
    country: "United States",
    state: "NY",
  });
  const unparseablePhone = await upsertContact({
    email: "phone.coverage@coverage-northwind.com",
    firstname: "Phil",
    lastname: "Number",
    phone: "not-a-phone",
    company: "Coverage Northwind Traders",
    lifecyclestage: "customer",
    country: "United States",
    state: "NY",
  });
  const cleanContact = await upsertContact({
    email: "clean.coverage@coverage-clean.com",
    firstname: "Clean",
    lastname: "Record",
    phone: "+14155553001",
    company: "Coverage Clean Co",
    lifecyclestage: "customer",
    country: "United States",
    state: "CA",
  });

  await associate(jane, acme);
  await associate(janePhone, acme);
  await associate(janeFuzzy, acme);
  await associate(rita, northwind);
  await associate(missingContact, northwind);
  await associate(lifecycle, acme);
  await associate(format, northwind);
  await associate(conflict, acme);
  await associate(disposable, northwind);
  await associate(unparseablePhone, northwind);
  await associate(cleanContact, clean);
  if (invalidEmail) await associate(invalidEmail, northwind);

  console.log(JSON.stringify({
    companies: { acme, acmeDup, beta, northwind, northwindFuzzy, missing, orphanTarget, harborA, harborB, clean },
    contacts: { jane, janePhone, janeFuzzy, bob, sam, ambiguous, invalidEmail, rita, missingContact, lifecycle, format, conflict, disposable, unparseablePhone, cleanContact },
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
