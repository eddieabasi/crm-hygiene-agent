import type { LLMProvider, LLMRequest, StructuredCompletion } from "@/integrations/llm/provider";

export type MockHandler = (user: string) => unknown;

export class MockLLMProvider implements LLMProvider {
  readonly id = "mock";
  readonly model = "mock-hygiene";
  calls: LLMRequest<unknown>[] = [];

  constructor(private handler: MockHandler) {}

  async completeStructured<T>(request: LLMRequest<T>): Promise<StructuredCompletion<T>> {
    this.calls.push(request);
    const started = Date.now();
    const data = request.schema.parse(this.handler(request.user));
    return {
      data,
      raw: JSON.stringify(data),
      model: this.model,
      provider: this.id,
      latencyMs: Date.now() - started,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }
}

export function taskOf(user: string): string {
  return /<task>([\w-]+)<\/task>/.exec(user)?.[1] ?? "";
}

export function dataOf<T>(user: string): T {
  const match = /<data>([\s\S]*?)<\/data>/.exec(user);
  if (!match?.[1]) throw new Error("Mock LLM payload missing <data>.");
  return JSON.parse(match[1]) as T;
}
