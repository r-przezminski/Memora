import { Global, Inject, Module } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { ENV, type Env } from '../config/env.js';

// Wysyłka poczty. SMTP (w devie Mailpit, http://localhost:8025) albo skrzynka w pamięci,
// z której testy e2e odczytują linki weryfikacyjne i resetu hasła.

export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export class MemoryMailer implements Mailer {
  readonly outbox: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.outbox.push(message);
  }

  /** Ostatnia wiadomość do adresata (testy). */
  lastTo(to: string): MailMessage | undefined {
    return [...this.outbox].reverse().find((m) => m.to.toLowerCase() === to.toLowerCase());
  }
}

export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(
    host: string,
    port: number,
    private readonly from: string,
  ) {
    this.transport = createTransport({ host, port, secure: false });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, ...message });
  }
}

export const MAILER = Symbol('MAILER');

@Global()
@Module({
  providers: [
    {
      provide: MAILER,
      inject: [ENV],
      useFactory: (env: Env): Mailer =>
        env.MAIL_TRANSPORT === 'memory'
          ? new MemoryMailer()
          : new SmtpMailer(env.SMTP_HOST, env.SMTP_PORT, env.MAIL_FROM),
    },
  ],
  exports: [MAILER],
})
export class MailModule {
  constructor(@Inject(MAILER) readonly mailer: Mailer) {}
}
