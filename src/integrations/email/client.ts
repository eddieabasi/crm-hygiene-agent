import { Resend } from "resend";

export interface EmailMessage {
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  fromName?: string;
}

export interface EmailClient {
  readonly mode: "live" | "mock";
  send(message: EmailMessage): Promise<{ id: string }>;
}

export class MockEmailClient implements EmailClient {
  readonly mode = "mock" as const;
  sent: EmailMessage[] = [];

  async send(message: EmailMessage) {
    this.sent.push(message);
    return { id: `email_${this.sent.length}` };
  }
}

export class LiveEmailClient implements EmailClient {
  readonly mode = "live" as const;
  private resend: Resend;

  constructor(
    apiKey: string,
    private from: string,
  ) {
    this.resend = new Resend(apiKey);
  }

  async send(message: EmailMessage) {
    const from = message.fromName ? `${message.fromName} <${this.from}>` : this.from;
    const result = await this.resend.emails.send({
      from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      replyTo: message.replyTo,
    });
    if (result.error) throw new Error(result.error.message);
    return { id: result.data?.id ?? "resend" };
  }
}
