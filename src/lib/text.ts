const COMPANY_SUFFIX =
  /\b(incorporated|inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc)\b/g;

export function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) {
    const row = dp[i];
    if (row) row[0] = i;
  }
  const first = dp[0];
  if (first) {
    for (let j = 0; j < cols; j += 1) first[j] = j;
  }
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = (dp[i - 1]?.[j] ?? 0) + 1;
      const ins = (dp[i]?.[j - 1] ?? 0) + 1;
      const sub = (dp[i - 1]?.[j - 1] ?? 0) + cost;
      const row = dp[i];
      if (row) row[j] = Math.min(del, ins, sub);
    }
  }
  return dp[a.length]?.[b.length] ?? 0;
}

export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const max = Math.max(a.length, b.length);
  if (max === 0) return 1;
  return 1 - levenshtein(a, b) / max;
}

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(COMPANY_SUFFIX, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function titleCaseName(value: string): string {
  return collapseWhitespace(value)
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (lower === "llc" || lower === "inc") return word.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

export function normalizeDomain(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  const withoutProtocol = trimmed.replace(/^[a-z]+:\/\//, "");
  const host = withoutProtocol.split("/")[0]?.replace(/^www\./, "") ?? "";
  return host || null;
}

export function hostFromWebsite(website: string | null | undefined): string | null {
  if (!website?.trim()) return null;
  const raw = website.trim();
  try {
    const withProtocol = /^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`;
    return new URL(withProtocol).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return normalizeDomain(raw);
  }
}

export function emailDomain(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.lastIndexOf("@");
  if (at < 1 || at === email.length - 1) return null;
  return email.slice(at + 1).trim().toLowerCase();
}

export function parseHubspotDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  if (/^\d+$/.test(value)) {
    const date = new Date(Number(value));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function daysBetween(later: Date, earlier: Date): number {
  return (later.getTime() - earlier.getTime()) / 86_400_000;
}

const GENERIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "live.com",
  "msn.com",
]);

export function isGenericEmailDomain(domain: string | null): boolean {
  return domain !== null && GENERIC_EMAIL_DOMAINS.has(domain);
}

const US_STATES: Record<string, string> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
  "district of columbia": "DC",
};

const COUNTRIES: Record<string, string> = {
  us: "United States",
  usa: "United States",
  "u.s.": "United States",
  "u.s.a.": "United States",
  "united states": "United States",
  "united states of america": "United States",
  uk: "United Kingdom",
  "u.k.": "United Kingdom",
  "united kingdom": "United Kingdom",
  "great britain": "United Kingdom",
  canada: "Canada",
};

export function countryToRegion(country: string | null | undefined): "US" | "GB" | "CA" | undefined {
  const normalized = normalizeCountry(country);
  if (normalized === "United States") return "US";
  if (normalized === "United Kingdom") return "GB";
  if (normalized === "Canada") return "CA";
  return undefined;
}

export function normalizeCountry(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const key = collapseWhitespace(value).toLowerCase();
  return COUNTRIES[key] ?? titleCaseName(value);
}

export function normalizeState(
  value: string | null | undefined,
  country: string | null | undefined,
): string | null {
  if (!value?.trim()) return null;
  const trimmed = collapseWhitespace(value);
  if (normalizeCountry(country) !== "United States") return titleCaseName(trimmed);
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase();
  return US_STATES[trimmed.toLowerCase()] ?? titleCaseName(trimmed);
}

export function prop(record: { properties: Record<string, string | null> }, key: string): string {
  return record.properties[key]?.trim() ?? "";
}
