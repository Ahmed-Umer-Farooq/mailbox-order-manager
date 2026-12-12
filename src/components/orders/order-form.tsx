"use client";

// src/components/orders/order-form.tsx — the create-order card (docs/UI_UX.md §9,
// docs/CODE_RULES.md §5).
import { Globe, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorAlert } from "@/components/ui/error-alert";
import { Input } from "@/components/ui/input";
import { MailboxCountStepper } from "@/components/ui/mailbox-count-stepper";
import { ProviderChoice } from "@/components/ui/provider-choice";
import { useToast } from "@/components/ui/toast";
import type { OrderDetailDto } from "@/domain/types";
import type { Provider } from "@/generated/prisma/enums";
import { ApiError, apiFetch, toMessage } from "./api";

type FieldErrors = Partial<Record<string, string>>;

interface FormError {
  message: string;
  /** The key belongs to an earlier, different order: point the user to the list. */
  keyReused: boolean;
}

const KEY_REUSED_MESSAGE =
  "An earlier attempt already created an order with different details. Check your orders first. " +
  "To create another order with these details, select Create order again.";

/** Only the checks that have no clear API message; the API validates everything. */
function findMissing(domain: string, provider: Provider | null, mailboxCount: number): FieldErrors {
  const errors: FieldErrors = {};
  if (!domain.trim()) errors.domain = "Enter a domain like acme.com.";
  if (!provider) errors.provider = "Choose a provider.";
  if (!Number.isInteger(mailboxCount) || mailboxCount < 1 || mailboxCount > 50) {
    errors.mailboxCount = "Enter a number from 1 to 50.";
  }
  return errors;
}

export function OrderForm(): React.JSX.Element {
  const router = useRouter();
  const toast = useToast();
  // One key per mount, sent again on every retry, so a lost response cannot create two orders.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [domain, setDomain] = useState("");
  const [provider, setProvider] = useState<Provider | null>(null);
  const [mailboxCount, setMailboxCount] = useState(5);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<FormError | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending) return;
    const missing = findMissing(domain, provider, mailboxCount);
    setFieldErrors(missing);
    setFormError(null);
    if (Object.keys(missing).length > 0) return;

    setPending(true);
    try {
      const order = await apiFetch<OrderDetailDto>("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ domain, provider, mailboxCount }),
      });
      toast.success("Order created.");
      // Stays pending until the detail page replaces the form.
      router.push(`/orders/${order.id}`);
    } catch (caught) {
      const keyReused = caught instanceof ApiError && caught.code === "IDEMPOTENCY_KEY_REUSED";
      const message = keyReused ? KEY_REUSED_MESSAGE : toMessage(caught);
      // The old key can never accept this body. A new one is used only if the user submits again.
      if (keyReused) setIdempotencyKey(crypto.randomUUID());
      if (caught instanceof ApiError) setFieldErrors(caught.fieldErrors);
      setFormError({ message, keyReused });
      toast.error(keyReused ? "An order was already created. Check your orders." : message);
      setPending(false);
    }
  }

  return (
    <form method="post" noValidate onSubmit={(event) => void submit(event)} className="max-w-2xl">
      <Card
        footer={
          <>
            <ButtonLink href="/orders" variant="ghost">
              Cancel
            </ButtonLink>
            <Button type="submit" variant="primary" icon={<Plus />} loading={pending}>
              Create order
            </Button>
          </>
        }
      >
        {formError && (
          <ErrorAlert
            message={formError.message}
            action={
              formError.keyReused ? (
                <Link href="/orders" className="text-sm font-medium underline">
                  View your orders
                </Link>
              ) : undefined
            }
          />
        )}
        <Input
          label="Domain"
          name="domain"
          icon={<Globe />}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          helperText="For example acme.com"
          disabled={pending}
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          error={fieldErrors.domain}
        />
        <ProviderChoice value={provider} onChange={setProvider} disabled={pending} error={fieldErrors.provider} />
        <MailboxCountStepper
          value={mailboxCount}
          onChange={setMailboxCount}
          disabled={pending}
          error={fieldErrors.mailboxCount}
        />
      </Card>
    </form>
  );
}
