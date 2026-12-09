import OpenAI from "openai";
import { z } from "zod";
import type { LLMProvider, LLMRequest, StructuredCompletion } from "@/integrations/llm/provider";

export class XaiProvider implements LLMProvider {
  readonly id = "xai";
  readonly model: string;
  private client: OpenAI;

  constructor(options: { apiKey: string; baseURL: string; model: string }) {
    this.model = options.model;
    this.client = new OpenAI({ apiKey: options.apiKey, baseURL: options.baseURL });
  }

  async completeStructured<T>(request: LLMRequest<T>): Promise<StructuredCompletion<T>> {
    const started = Date.now();
    const jsonSchema = z.toJSONSchema(request.schema);
    if (typeof jsonSchema === "object" && jsonSchema && "$schema" in jsonSchema) {
      delete (jsonSchema as { $schema?: string }).$schema;
    }
    let raw = "";
    let usage = { inputTokens: null as number | null, outputTokens: null as number | null, totalTokens: null as number | null };
    try {
      const completion = await this.client.chat.completions.create({
        model: this.model,
        temperature: 0,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: request.schemaName,
            strict: true,
            schema: jsonSchema as Record<string, unknown>,
          },
        },
      });
      raw = completion.choices[0]?.message?.content ?? "";
      usage = {
        inputTokens: completion.usage?.prompt_tokens ?? null,
        outputTokens: completion.usage?.completion_tokens ?? null,
        totalTokens: completion.usage?.total_tokens ?? null,
      };
    } catch {
      const completion = await this.client.chat.completions.create({
        model: this.model,
        temperature: 0,
        messages: [
          { role: "system", content: `${request.system}\nReturn only JSON matching the schema.` },
          { role: "user", content: request.user },
        ],
        response_format: { type: "json_object" },
      });
      raw = completion.choices[0]?.message?.content ?? "";
      usage = {
        inputTokens: completion.usage?.prompt_tokens ?? null,
        outputTokens: completion.usage?.completion_tokens ?? null,
        totalTokens: completion.usage?.total_tokens ?? null,
      };
    }
    const parsed = request.schema.parse(JSON.parse(raw));
    return {
      data: parsed,
      raw,
      model: this.model,
      provider: this.id,
      latencyMs: Date.now() - started,
      usage,
    };
  }
}
