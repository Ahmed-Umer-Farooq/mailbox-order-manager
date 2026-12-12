// src/providers/index.ts — the only place that picks a provider implementation.
import type { Provider } from "@/generated/prisma/enums";
import { getEnv } from "@/lib/env";
import { GoogleMockProvider } from "./google.provider";
import type { MailboxProvider, MockProviderOptions } from "./MailboxProvider";
import { MicrosoftMockProvider } from "./microsoft.provider";

const providerClasses: Record<Provider, new (options: MockProviderOptions) => MailboxProvider> = {
  google: GoogleMockProvider,
  microsoft: MicrosoftMockProvider,
};

// One instance per provider, so its idempotency cache lasts as long as the process.
const instances = new Map<Provider, MailboxProvider>();

export function getProvider(name: Provider): MailboxProvider {
  let provider = instances.get(name);
  if (!provider) {
    const env = getEnv();
    provider = new providerClasses[name]({
      minMs: env.MOCK_PROVIDER_MIN_MS,
      maxMs: env.MOCK_PROVIDER_MAX_MS,
      failureRate: env.MOCK_PROVIDER_FAILURE_RATE,
    });
    instances.set(name, provider);
  }
  return provider;
}
