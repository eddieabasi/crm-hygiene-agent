import { WebClient } from "@slack/web-api";
import type { KnownBlock } from "@slack/web-api";

export interface SlackMessage {
  channel: string;
  text: string;
  blocks: KnownBlock[];
  ts?: string;
}

export interface SlackClient {
  readonly mode: "live" | "mock";
  postMessage(message: SlackMessage): Promise<{ channel: string; ts: string }>;
  updateMessage(message: SlackMessage & { ts: string }): Promise<{ channel: string; ts: string }>;
}

export class MockSlackClient implements SlackClient {
  readonly mode = "mock" as const;
  messages: SlackMessage[] = [];

  async postMessage(message: SlackMessage) {
    const ts = `${this.messages.length + 1}.000`;
    this.messages.push({ ...message, ts });
    return { channel: message.channel, ts };
  }

  async updateMessage(message: SlackMessage & { ts: string }) {
    const index = this.messages.findIndex((item) => item.ts === message.ts);
    if (index >= 0) this.messages[index] = message;
    else this.messages.push(message);
    return { channel: message.channel, ts: message.ts };
  }
}

export class LiveSlackClient implements SlackClient {
  readonly mode = "live" as const;
  private client: WebClient;

  constructor(token: string) {
    this.client = new WebClient(token);
  }

  async postMessage(message: SlackMessage) {
    const result = await this.client.chat.postMessage({
      channel: message.channel,
      text: message.text,
      blocks: message.blocks,
    });
    return { channel: String(result.channel ?? message.channel), ts: String(result.ts ?? "") };
  }

  async updateMessage(message: SlackMessage & { ts: string }) {
    const result = await this.client.chat.update({
      channel: message.channel,
      ts: message.ts,
      text: message.text,
      blocks: message.blocks,
    });
    return { channel: String(result.channel ?? message.channel), ts: String(result.ts ?? message.ts) };
  }
}
