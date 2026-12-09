import { parsePhoneNumberFromString } from "libphonenumber-js";
import { severityFor } from "@/settings/defaults";
import {
  countryToRegion,
  daysBetween,
  emailDomain,
  hostFromWebsite,
  isGenericEmailDomain,
  normalizeCountry,
  normalizeDomain,
  normalizeName,
  normalizeState,
  parseHubspotDate,
  prop,
  similarity,
  titleCaseName,
} from "@/lib/text";
import type {
  DetectorHit,
  Evidence,
  HubSpotRecord,
  HygieneSettings,
  MatchType,
  ObjectType,
  PropertyChange,
} from "@/types/domain";

const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const LIFECYCLE_RANK: Record<string, number> = {
  subscriber: 0,
  lead: 1,
  marketingqualifiedlead: 2,
  salesqualifiedlead: 3,
  opportunity: 4,
  customer: 5,
  evangelist: 6,
  other: 7,
};

export interface DetectorInput {
  companies: HubSpotRecord[];
  contacts: HubSpotRecord[];
  settings: HygieneSettings;
  now?: Date;
}

type EvidenceDraft = Omit<Evidence, "id" | "findingId" | "runId">;

function evidence(
  source: string,
  field: string,
  value: unknown,
  note: string,
  observedAt: string,
): EvidenceDraft {
  return { source, field, value, note, observedAt };
}

function change(
  objectType: ObjectType,
  objectId: string,
  property: string,
  before: string | null,
  after: string | null,
): PropertyChange {
  return { objectType, objectId, property, before, after };
}

function modifiedMap(records: HubSpotRecord[]): Record<string, string | null> {
  return Object.fromEntries(records.map((record) => [record.id, record.updatedAt]));
}

function blank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join(":");
}

function normalizePhone(raw: string, country: string | null): string | null {
  const region = countryToRegion(country);
  const parsed = parsePhoneNumberFromString(raw, region);
  if (!parsed?.isValid()) return null;
  return parsed.number;
}

export function detectIssues(input: DetectorInput): DetectorHit[] {
  const now = input.now ?? new Date();
  const observedAt = now.toISOString();
  const companies = input.companies;
  const contacts = input.contacts;
  const settings = input.settings;
  const companyById = new Map(companies.map((company) => [company.id, company]));
  const hits: DetectorHit[] = [];

  const push = (hit: Omit<DetectorHit, "severity"> & { severity?: DetectorHit["severity"] }) => {
    hits.push({
      ...hit,
      severity: settings.severityOverrides[hit.issueType] ?? hit.severity ?? severityFor(hit.issueType, settings),
    });
  };

  for (const company of companies) {
    const missing = settings.requiredFields.company.filter((field) => blank(prop(company, field)));
    if (missing.length > 0) {
      push({
        issueType: "missing_required_field",
        objectType: "company",
        objectIds: [company.id],
        detector: "required_fields",
        detected: { missing, name: prop(company, "name") },
        evidence: missing.map((field) =>
          evidence("hubspot", field, prop(company, field), `Required company property ${field} is empty.`, observedAt),
        ),
        suggestedChanges: [],
        matchType: null,
        expectedModifiedAt: modifiedMap([company]),
      });
    }
    if (blank(prop(company, "hubspot_owner_id"))) {
      push(ownerHit("company", company, observedAt, settings.defaultOwnerId));
    }
    for (const hit of formattingHits("company", company, observedAt)) push(hit);
    const phone = prop(company, "phone");
    if (phone) {
      const phoneHit = phoneHitFor("company", company, phone, observedAt);
      if (phoneHit) push(phoneHit);
    }
    const domain = normalizeDomain(prop(company, "domain"));
    const websiteHost = hostFromWebsite(prop(company, "website"));
    if (domain && websiteHost && domain !== websiteHost) {
      push({
        issueType: "domain_mismatch",
        objectType: "company",
        objectIds: [company.id],
        detector: "domain_website",
        detected: { domain, websiteHost, website: prop(company, "website") },
        evidence: [
          evidence("hubspot", "domain", domain, "Stored company domain.", observedAt),
          evidence("hubspot", "website", prop(company, "website"), "Website host disagrees with domain.", observedAt),
        ],
        suggestedChanges: [change("company", company.id, "domain", prop(company, "domain"), websiteHost)],
        matchType: null,
        expectedModifiedAt: modifiedMap([company]),
      });
    }
    const stale = staleHit("company", company, settings.staleAfterDays, now, observedAt);
    if (stale) push(stale);
  }

  const domainGroups = new Map<string, HubSpotRecord[]>();
  for (const company of companies) {
    const domain = normalizeDomain(prop(company, "domain"));
    if (!domain) continue;
    domainGroups.set(domain, [...(domainGroups.get(domain) ?? []), company]);
  }
  const pairedCompanies = new Set<string>();
  for (const [domain, group] of domainGroups) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const left = group[i];
        const right = group[j];
        if (!left || !right) continue;
        pairedCompanies.add(pairKey(left.id, right.id));
        push(duplicateCompanyHit(left, right, "exact_domain", domain, observedAt));
      }
    }
  }
  for (let i = 0; i < companies.length; i += 1) {
    for (let j = i + 1; j < companies.length; j += 1) {
      const left = companies[i];
      const right = companies[j];
      if (!left || !right) continue;
      const key = pairKey(left.id, right.id);
      if (pairedCompanies.has(key)) continue;
      const leftName = normalizeName(prop(left, "name"));
      const rightName = normalizeName(prop(right, "name"));
      if (!leftName || !rightName) continue;
      if (similarity(leftName, rightName) >= settings.duplicateNameThreshold) {
        push(duplicateCompanyHit(left, right, "fuzzy_name", leftName, observedAt));
      }
    }
  }

  for (const contact of contacts) {
    const missing = settings.requiredFields.contact.filter((field) => blank(prop(contact, field)));
    if (missing.length > 0) {
      push({
        issueType: "missing_required_field",
        objectType: "contact",
        objectIds: [contact.id],
        detector: "required_fields",
        detected: { missing, email: prop(contact, "email") },
        evidence: missing.map((field) =>
          evidence("hubspot", field, prop(contact, field), `Required contact property ${field} is empty.`, observedAt),
        ),
        suggestedChanges: [],
        matchType: null,
        expectedModifiedAt: modifiedMap([contact]),
      });
    }
    const email = prop(contact, "email");
    if (email && !EMAIL_RE.test(email)) {
      push({
        issueType: "invalid_email_format",
        objectType: "contact",
        objectIds: [contact.id],
        detector: "email_syntax",
        detected: { email, reason: "syntax" },
        evidence: [evidence("hubspot", "email", email, "Email failed the syntax check.", observedAt)],
        suggestedChanges: [],
        matchType: null,
        expectedModifiedAt: modifiedMap([contact]),
      });
    } else if (email) {
      const domain = emailDomain(email);
      if (domain && settings.disposableEmailDomains.includes(domain)) {
        push({
          issueType: "invalid_email_format",
          objectType: "contact",
          objectIds: [contact.id],
          severity: "low",
          detector: "disposable_domain",
          detected: { email, reason: "disposable", domain },
          evidence: [evidence("hubspot", "email", email, `Domain ${domain} is on the disposable list.`, observedAt)],
          suggestedChanges: [],
          matchType: null,
          expectedModifiedAt: modifiedMap([contact]),
        });
      }
    }
    const phone = prop(contact, "phone");
    if (phone) {
      const phoneHit = phoneHitFor("contact", contact, phone, observedAt);
      if (phoneHit) push(phoneHit);
    }
    if (blank(prop(contact, "hubspot_owner_id"))) {
      push(ownerHit("contact", contact, observedAt, settings.defaultOwnerId));
    }
    for (const hit of formattingHits("contact", contact, observedAt)) push(hit);
    const stale = staleHit("contact", contact, settings.staleAfterDays, now, observedAt);
    if (stale) push(stale);

    const associated = contact.associations.companies
      .map((id) => companyById.get(id))
      .filter((company): company is HubSpotRecord => Boolean(company));
    if (associated.length === 0) {
      const orphan = orphanHit(contact, companies, settings, observedAt);
      if (orphan) push(orphan);
    } else {
      const companyName = prop(contact, "company");
      const primary = associated[0];
      if (primary && companyName) {
        const score = similarity(normalizeName(companyName), normalizeName(prop(primary, "name")));
        if (score < 0.8) {
          push({
            issueType: "conflicting_values",
            objectType: "contact",
            objectIds: [contact.id, primary.id],
            detector: "company_name_conflict",
            detected: { contactCompany: companyName, associatedCompany: prop(primary, "name"), score },
            evidence: [
              evidence("hubspot", "company", companyName, "Name stored on the contact.", observedAt),
              evidence("hubspot", "associated_company.name", prop(primary, "name"), "Name of the associated company.", observedAt),
            ],
            suggestedChanges: [
              change("contact", contact.id, "company", companyName, prop(primary, "name")),
            ],
            matchType: null,
            expectedModifiedAt: modifiedMap([contact, primary]),
          });
        }
      }
      if (primary) {
        const contactStage = prop(contact, "lifecyclestage").toLowerCase();
        const companyStage = prop(primary, "lifecyclestage").toLowerCase();
        const contactRank = LIFECYCLE_RANK[contactStage];
        const companyRank = LIFECYCLE_RANK[companyStage];
        if (
          contactStage &&
          companyStage &&
          contactRank !== undefined &&
          companyRank !== undefined &&
          Math.abs(contactRank - companyRank) >= 2
        ) {
          push({
            issueType: "inconsistent_lifecycle",
            objectType: "contact",
            objectIds: [contact.id, primary.id],
            detector: "lifecycle_rank",
            detected: { contactStage, companyStage, contactRank, companyRank },
            evidence: [
              evidence("hubspot", "lifecyclestage", contactStage, "Contact lifecycle stage.", observedAt),
              evidence("hubspot", "company.lifecyclestage", companyStage, "Associated company lifecycle stage.", observedAt),
            ],
            suggestedChanges: [
              change("contact", contact.id, "lifecyclestage", prop(contact, "lifecyclestage"), companyStage),
            ],
            matchType: null,
            expectedModifiedAt: modifiedMap([contact, primary]),
          });
        }
      }
    }
  }

  const seenContactPairs = new Set<string>();
  const addContactPair = (left: HubSpotRecord, right: HubSpotRecord, matchType: MatchType, signal: string) => {
    const key = pairKey(left.id, right.id);
    if (seenContactPairs.has(key)) return;
    seenContactPairs.add(key);
    push({
      issueType: "duplicate_contact",
      objectType: "contact",
      objectIds: [left.id, right.id],
      detector: "duplicate_contact",
      detected: {
        signal,
        leftEmail: prop(left, "email"),
        rightEmail: prop(right, "email"),
        leftName: `${prop(left, "firstname")} ${prop(left, "lastname")}`.trim(),
        rightName: `${prop(right, "firstname")} ${prop(right, "lastname")}`.trim(),
      },
      evidence: [
        evidence("hubspot", "email", prop(left, "email"), `Contact ${left.id} email.`, observedAt),
        evidence("hubspot", "email", prop(right, "email"), `Contact ${right.id} email.`, observedAt),
        evidence("detector", "match", signal, `Duplicate signal: ${signal}.`, observedAt),
      ],
      suggestedChanges: [change("contact", right.id, "__merge_into", right.id, left.id)],
      matchType,
      expectedModifiedAt: modifiedMap([left, right]),
    });
  };

  const emailGroups = new Map<string, HubSpotRecord[]>();
  const phoneGroups = new Map<string, HubSpotRecord[]>();
  for (const contact of contacts) {
    const email = prop(contact, "email").toLowerCase();
    if (email && EMAIL_RE.test(email)) emailGroups.set(email, [...(emailGroups.get(email) ?? []), contact]);
    const phone = normalizePhone(prop(contact, "phone"), prop(contact, "country") || null);
    if (phone) phoneGroups.set(phone, [...(phoneGroups.get(phone) ?? []), contact]);
  }
  for (const [email, group] of emailGroups) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const left = group[i];
        const right = group[j];
        if (left && right) addContactPair(left, right, "exact_email", `email:${email}`);
      }
    }
  }
  for (const [phone, group] of phoneGroups) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const left = group[i];
        const right = group[j];
        if (left && right) addContactPair(left, right, "exact_phone", `phone:${phone}`);
      }
    }
  }
  for (let i = 0; i < contacts.length; i += 1) {
    for (let j = i + 1; j < contacts.length; j += 1) {
      const left = contacts[i];
      const right = contacts[j];
      if (!left || !right) continue;
      if (seenContactPairs.has(pairKey(left.id, right.id))) continue;
      const leftName = normalizeName(`${prop(left, "firstname")} ${prop(left, "lastname")}`);
      const rightName = normalizeName(`${prop(right, "firstname")} ${prop(right, "lastname")}`);
      if (!leftName || !rightName || similarity(leftName, rightName) < settings.duplicateNameThreshold) continue;
      const sameCompany =
        normalizeName(prop(left, "company")) !== "" &&
        normalizeName(prop(left, "company")) === normalizeName(prop(right, "company"));
      const sharedAssociation = left.associations.companies.some((id) => right.associations.companies.includes(id));
      if (sameCompany || sharedAssociation) {
        addContactPair(left, right, "fuzzy_name", `name:${leftName}`);
      }
    }
  }

  return hits;
}

function ownerHit(
  objectType: ObjectType,
  record: HubSpotRecord,
  observedAt: string,
  defaultOwnerId: string | null,
): Omit<DetectorHit, "severity"> {
  const changes = defaultOwnerId
    ? [change(objectType, record.id, "hubspot_owner_id", prop(record, "hubspot_owner_id") || null, defaultOwnerId)]
    : [];
  return {
    issueType: "missing_owner",
    objectType,
    objectIds: [record.id],
    detector: "missing_owner",
    detected: { defaultOwnerId },
    evidence: [evidence("hubspot", "hubspot_owner_id", null, "Owner property is empty.", observedAt)],
    suggestedChanges: changes,
    matchType: null,
    expectedModifiedAt: modifiedMap([record]),
  };
}

function formattingHits(objectType: ObjectType, record: HubSpotRecord, observedAt: string): Array<Omit<DetectorHit, "severity">> {
  const fields = objectType === "contact" ? ["firstname", "lastname", "country", "state"] : ["name", "country", "state"];
  const changes: PropertyChange[] = [];
  const notes: EvidenceDraft[] = [];
  for (const field of fields) {
    const current = record.properties[field];
    if (blank(current) || current === null || current === undefined) continue;
    let next = current;
    if (field === "country") next = normalizeCountry(current) ?? current;
    else if (field === "state") next = normalizeState(current, prop(record, "country")) ?? current;
    else next = titleCaseName(current);
    if (next !== current) {
      changes.push(change(objectType, record.id, field, current, next));
      notes.push(evidence("detector", field, { before: current, after: next }, `Normalized ${field}.`, observedAt));
    }
  }
  if (changes.length === 0) return [];
  return [
    {
      issueType: "formatting_inconsistency",
      objectType,
      objectIds: [record.id],
      detector: "formatting",
      detected: { fields: changes.map((item) => item.property) },
      evidence: notes,
      suggestedChanges: changes,
      matchType: null,
      expectedModifiedAt: modifiedMap([record]),
    },
  ];
}

function phoneHitFor(
  objectType: ObjectType,
  record: HubSpotRecord,
  phone: string,
  observedAt: string,
): Omit<DetectorHit, "severity"> | null {
  const normalized = normalizePhone(phone, prop(record, "country") || null);
  if (normalized && phone === normalized) return null;
  return {
    issueType: "invalid_phone_format",
    objectType,
    objectIds: [record.id],
    detector: "phone_e164",
    detected: { phone, normalized },
    evidence: [
      evidence(
        "detector",
        "phone",
        { before: phone, after: normalized },
        normalized ? "Phone can be normalized to E.164." : "Phone could not be parsed with the known country.",
        observedAt,
      ),
    ],
    suggestedChanges: normalized ? [change(objectType, record.id, "phone", phone, normalized)] : [],
    matchType: null,
    expectedModifiedAt: modifiedMap([record]),
  };
}

function staleHit(
  objectType: ObjectType,
  record: HubSpotRecord,
  staleAfterDays: number,
  now: Date,
  observedAt: string,
): Omit<DetectorHit, "severity"> | null {
  const dates = [prop(record, "notes_last_contacted"), prop(record, "hs_lastmodifieddate"), record.updatedAt ?? ""]
    .map((value) => parseHubspotDate(value))
    .filter((value): value is Date => value !== null);
  if (dates.length === 0) return null;
  const latest = dates.reduce((max, date) => (date > max ? date : max));
  const age = daysBetween(now, latest);
  if (age < staleAfterDays) return null;
  const subject = `Review stale ${objectType} ${record.id}`;
  return {
    issueType: "stale_record",
    objectType,
    objectIds: [record.id],
    detector: "staleness",
    detected: { ageDays: Math.floor(age), thresholdDays: staleAfterDays, latest: latest.toISOString() },
    evidence: [evidence("hubspot", "last_activity", latest.toISOString(), `No activity for ${Math.floor(age)} days.`, observedAt)],
    suggestedChanges: [change(objectType, record.id, "__task_subject", null, subject)],
    matchType: null,
    expectedModifiedAt: modifiedMap([record]),
  };
}

function duplicateCompanyHit(
  left: HubSpotRecord,
  right: HubSpotRecord,
  matchType: MatchType,
  signal: string,
  observedAt: string,
): Omit<DetectorHit, "severity"> {
  return {
    issueType: "duplicate_company",
    objectType: "company",
    objectIds: [left.id, right.id],
    detector: "duplicate_company",
    detected: { signal, leftName: prop(left, "name"), rightName: prop(right, "name"), domain: normalizeDomain(prop(left, "domain")) },
    evidence: [
      evidence("hubspot", "domain", normalizeDomain(prop(left, "domain")), `Company ${left.id} domain.`, observedAt),
      evidence("hubspot", "domain", normalizeDomain(prop(right, "domain")), `Company ${right.id} domain.`, observedAt),
      evidence("hubspot", "name", prop(left, "name"), `Company ${left.id} name.`, observedAt),
      evidence("hubspot", "name", prop(right, "name"), `Company ${right.id} name.`, observedAt),
    ],
    suggestedChanges: [change("company", right.id, "__merge_into", right.id, left.id)],
    matchType,
    expectedModifiedAt: modifiedMap([left, right]),
  };
}

function orphanHit(
  contact: HubSpotRecord,
  companies: HubSpotRecord[],
  settings: HygieneSettings,
  observedAt: string,
): (Omit<DetectorHit, "severity"> & { severity?: DetectorHit["severity"] }) | null {
  const domain = emailDomain(prop(contact, "email"));
  const domainMatches =
    domain && !isGenericEmailDomain(domain)
      ? companies.filter((company) => normalizeDomain(prop(company, "domain")) === domain)
      : [];
  if (domainMatches.length === 1) {
    const company = domainMatches[0];
    if (!company) return null;
    return {
      issueType: "orphaned_contact",
      objectType: "contact",
      objectIds: [contact.id, company.id],
      severity: "low",
      detector: "orphan_exact_domain",
      detected: { domain, companyId: company.id, companyName: prop(company, "name") },
      evidence: [
        evidence("hubspot", "email", prop(contact, "email"), "Contact email domain.", observedAt),
        evidence("hubspot", "company.domain", domain, `Matches company ${company.id}.`, observedAt),
      ],
      suggestedChanges: [change("contact", contact.id, "associatedcompanyid", null, company.id)],
      matchType: "exact_domain",
      expectedModifiedAt: modifiedMap([contact, company]),
    };
  }
  const wanted = normalizeName(prop(contact, "company"));
  if (!wanted) return null;
  const nameMatches = companies.filter((company) => similarity(wanted, normalizeName(prop(company, "name"))) >= settings.orphanNameThreshold);
  if (nameMatches.length === 0) return null;
  const matchType: MatchType = nameMatches.length === 1 ? "fuzzy_name" : "fuzzy_ambiguous";
  const company = nameMatches[0];
  return {
    issueType: "orphaned_contact",
    objectType: "contact",
    objectIds: company ? [contact.id, company.id] : [contact.id],
    detector: "orphan_company_name",
    detected: {
      contactCompany: prop(contact, "company"),
      candidates: nameMatches.map((item) => ({ id: item.id, name: prop(item, "name") })),
    },
    evidence: [
      evidence("hubspot", "company", prop(contact, "company"), "Company name on the contact.", observedAt),
      ...nameMatches.map((item) =>
        evidence("hubspot", "company.name", prop(item, "name"), `Candidate company ${item.id}.`, observedAt),
      ),
    ],
    suggestedChanges:
      matchType === "fuzzy_name" && company
        ? [change("contact", contact.id, "associatedcompanyid", null, company.id)]
        : [],
    matchType,
    expectedModifiedAt: modifiedMap(company ? [contact, company] : [contact]),
  };
}

export function latestActivity(record: HubSpotRecord): string | null {
  const dates = [prop(record, "notes_last_contacted"), prop(record, "hs_lastmodifieddate"), record.updatedAt ?? ""]
    .map((value) => parseHubspotDate(value))
    .filter((value): value is Date => value !== null);
  if (dates.length === 0) return null;
  return dates.reduce((max, date) => (date > max ? date : max)).toISOString();
}
