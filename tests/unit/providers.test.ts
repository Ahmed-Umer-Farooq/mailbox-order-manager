import { describe, expect, it, vi } from "vitest";
import { GoogleMockProvider } from "@/providers/google.provider";
import { MicrosoftMockProvider } from "@/providers/microsoft.provider";

const input = { mailboxId: "mailbox-1", address: "mbx1-abc@acme.com" };

/** Each attempt draws two numbers: one for the delay, one for the failure. */
function sequence(...values: number[]): () => number {
  return () => {
    const next = values.shift();
    if (next === undefined) throw new Error("random() called more often than expected");
    return next;
  };
}

function options(random: () => number) {
  return {
    minMs: 100,
    maxMs: 200,
    failureRate: 0.2,
    random,
    sleep: vi.fn<(ms: number) => Promise<void>>(async () => {}),
  };
}

describe("mock providers", () => {
  it.each([
    [0, 100],
    [0.999999, 200],
  ])("random %d sleeps %d ms, inside [minMs, maxMs]", async (draw, ms) => {
    const config = options(sequence(draw, 0.9));

    await new GoogleMockProvider(config).createMailbox(input);

    expect(config.sleep).toHaveBeenCalledExactlyOnceWith(ms);
  });

  it("fails below failureRate and succeeds from it upwards", async () => {
    const provider = new MicrosoftMockProvider(options(sequence(0, 0.19, 0, 0.2)));

    await expect(provider.createMailbox(input)).resolves.toEqual({
      ok: false,
      error: "microsoft mock provider could not create the mailbox",
    });
    await expect(provider.createMailbox({ ...input, mailboxId: "mailbox-2" })).resolves.toEqual({
      ok: true,
    });
  });

  it("caches a success: a repeat call does not create again", async () => {
    const config = options(sequence(0, 0.9));
    const provider = new GoogleMockProvider(config);

    await provider.createMailbox(input);
    await expect(provider.createMailbox(input)).resolves.toEqual({ ok: true });

    expect(config.sleep).toHaveBeenCalledOnce();
  });

  it("shares one attempt between concurrent calls for a mailbox", async () => {
    const config = options(sequence(0, 0.9));
    const provider = new GoogleMockProvider(config);

    const results = await Promise.all([
      provider.createMailbox(input),
      provider.createMailbox(input),
    ]);

    expect(results).toEqual([{ ok: true }, { ok: true }]);
    expect(config.sleep).toHaveBeenCalledOnce();
  });

  it("does not cache a failure, so an admin retry really tries again", async () => {
    const config = options(sequence(0, 0, 0, 0.9));
    const provider = new GoogleMockProvider(config);

    await expect(provider.createMailbox(input)).resolves.toMatchObject({ ok: false });
    await expect(provider.createMailbox(input)).resolves.toEqual({ ok: true });

    expect(config.sleep).toHaveBeenCalledTimes(2);
  });

  it("does not cache a rejected attempt", async () => {
    const config = options(sequence(0, 0, 0.9));
    config.sleep.mockRejectedValueOnce(new Error("network down"));
    const provider = new GoogleMockProvider(config);

    await expect(provider.createMailbox(input)).rejects.toThrow("network down");
    await expect(provider.createMailbox(input)).resolves.toEqual({ ok: true });
  });
});
