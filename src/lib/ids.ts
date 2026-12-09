import { createHash, randomUUID } from "node:crypto";

export function newId(): string {
  return randomUUID();
}

export function stableId(prefix: string, ...parts: string[]): string {
  const hash = createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 20);
  return `${prefix}_${hash}`;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
