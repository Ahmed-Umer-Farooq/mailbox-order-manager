// src/providers/MailboxProvider.ts — the provider strategy (docs/CODE_RULES.md §7).
import type { Provider } from "@/generated/prisma/enums";

export type ProviderResult = { ok: true } | { ok: false; error: string };

export interface MailboxProvider {
  readonly name: Provider;
  createMailbox(input: { mailboxId: string; address: string }): Promise<ProviderResult>;
}

export interface MockProviderOptions {
  minMs: number;
  maxMs: number;
  /** Probability from 0 to 1 that one attempt fails. */
  failureRate: number;
  /** Returns a number in [0, 1). */
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Behaviour shared by the mocks: random delay, random failure, idempotency by mailboxId. */
export abstract class MockMailboxProvider implements MailboxProvider {
  abstract readonly name: Provider;

  // Holds in-flight attempts and successes. Failures are dropped so a retry really tries again.
  private readonly attempts = new Map<string, Promise<ProviderResult>>();

  constructor(private readonly options: MockProviderOptions) {}

  createMailbox({ mailboxId }: { mailboxId: string; address: string }): Promise<ProviderResult> {
    const existing = this.attempts.get(mailboxId);
    if (existing) return existing;

    const attempt = this.simulateCreate();
    this.attempts.set(mailboxId, attempt);
    const forget = (): void => {
      this.attempts.delete(mailboxId);
    };
    attempt.then((result) => {
      if (!result.ok) forget();
    }, forget);
    return attempt;
  }

  private async simulateCreate(): Promise<ProviderResult> {
    const { minMs, maxMs, failureRate, random = Math.random, sleep = wait } = this.options;
    await sleep(minMs + Math.floor(random() * (maxMs - minMs + 1)));
    if (random() < failureRate) {
      return { ok: false, error: `${this.name} mock provider could not create the mailbox` };
    }
    return { ok: true };
  }
}
