"use client";

// src/components/orders/login-form.tsx — email + password sign-in (docs/UI_UX.md §9).
import { LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ErrorAlert } from "@/components/ui/error-alert";
import { Input } from "@/components/ui/input";
import type { UserDto } from "@/domain/types";
import type { Role } from "@/generated/prisma/enums";
import { ApiError, apiFetch, toMessage } from "./api";

export interface LoginFormProps {
  /** Where each role goes after signing in. */
  homePaths: Record<Role, string>;
}

/** Empty fields only; the API validates the rest. */
function findMissing(email: string, password: string): Partial<Record<string, string>> {
  const errors: Partial<Record<string, string>> = {};
  if (!email.trim()) errors.email = "Enter your email.";
  if (!password) errors.password = "Enter your password.";
  return errors;
}

export function LoginForm({ homePaths }: LoginFormProps): React.JSX.Element {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});

  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const missing = findMissing(email, password);
    setFieldErrors(missing);
    setError(null);
    if (Object.keys(missing).length > 0) return;

    setPending(true);
    try {
      const user = await apiFetch<UserDto>("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      // A full load so the header is rendered for the new session. Stays pending until it unloads.
      window.location.replace(homePaths[user.role]);
    } catch (caught) {
      setError(toMessage(caught));
      if (caught instanceof ApiError) setFieldErrors(caught.fieldErrors);
      setPending(false);
    }
  }

  return (
    // method="post" keeps the password out of the URL if the form is sent before hydration.
    <form method="post" noValidate onSubmit={(event) => void signIn(event)} className="flex flex-col gap-4">
      {error && <ErrorAlert message={error} />}
      <Input
        label="Email"
        type="email"
        name="email"
        autoComplete="username"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={fieldErrors.email}
      />
      <Input
        label="Password"
        type="password"
        name="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={fieldErrors.password}
      />
      <Button type="submit" variant="primary" icon={<LogIn />} loading={pending}>
        Sign in
      </Button>
    </form>
  );
}
