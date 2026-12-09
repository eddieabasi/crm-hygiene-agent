import type { ZodType } from "zod";

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface StructuredCompletion<T> {
  data: T;
  raw: string;
  model: string;
  provider: string;
  latencyMs: number;
  usage: TokenUsage;
}

export interface LLMRequest<T> {
  system: string;
  promptVersion: string;
  user: string;
  schema: ZodType<T>;
  schemaName: string;
}

export interface LLMProvider {
  readonly id: string;
  readonly model: string;
  completeStructured<T>(request: LLMRequest<T>): Promise<StructuredCompletion<T>>;
}
