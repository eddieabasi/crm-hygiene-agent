const SECRET_KEY = /authorization|token|secret|password|api[-_]?key|access[-_]?token|cookie/i;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g;

export type PiiMode = "masked" | "full";

export function maskEmail(value: string): string {
  return value.replace(EMAIL, (email) => {
    const [user, domain] = email.split("@");
    if (!user || !domain) return "[email]";
    return `${user.slice(0, 1)}***@${domain}`;
  });
}

export function maskPhone(value: string): string {
  return value.replace(PHONE, (phone) => {
    const digits = phone.replace(/\D/g, "");
    const tail = digits.slice(-2);
    return `***-***-${tail.padStart(2, "*")}`;
  });
}

export function redactString(value: string, mode: PiiMode): string {
  if (mode === "full") return value;
  return maskPhone(maskEmail(value));
}

export function redact(value: unknown, mode: PiiMode = "masked", depth = 0): unknown {
  if (depth > 8) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value, mode);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, mode, depth + 1));
  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SECRET_KEY.test(key)) {
        output[key] = "[redacted]";
      } else {
        output[key] = redact(entry, mode, depth + 1);
      }
    }
    return output;
  }
  return String(value);
}
