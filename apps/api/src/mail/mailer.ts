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

export interface SmtpOptions {
  readonly host: string;
  readonly port: number;
  /** true = TLS od początku (port 465); false = STARTTLS, gdy serwer go oferuje (587). */
  readonly secure: boolean;
  readonly user?: string | undefined;
  readonly password?: string | undefined;
  /** Wymagaj STARTTLS (produkcja: bez wysyłki otwartym tekstem). */
  readonly requireTls: boolean;
}

export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(
    options: SmtpOptions,
    private readonly from: string,
  ) {
    this.transport = createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure,
      requireTLS: options.requireTls,
      ...(options.user ? { auth: { user: options.user, pass: options.password ?? '' } } : {}),
    });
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
          : new SmtpMailer(
              {
                host: env.SMTP_HOST,
                port: env.SMTP_PORT,
                secure: env.SMTP_SECURE,
                user: env.SMTP_USER,
                password: env.SMTP_PASSWORD,
                requireTls: env.NODE_ENV === 'production' && !env.SMTP_SECURE,
              },
              env.MAIL_FROM,
            ),
    },
  ],
  exports: [MAILER],
})
export class MailModule {
  constructor(@Inject(MAILER) readonly mailer: Mailer) {}
}
