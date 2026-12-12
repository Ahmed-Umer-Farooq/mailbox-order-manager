"use client";

// src/components/ui/button.tsx — docs/UI_UX.md §6 and §7.
import { Check, Copy, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useToast } from "./toast";

export type ButtonVariant = "primary" | "secondary" | "ghost";

const BASE =
  "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-control border px-4 text-sm font-medium " +
  "transition-[background-color,color,border-color,box-shadow,transform,translate] duration-150 ease-out " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "border-accent-edge bg-accent text-ink not-disabled:hover:bg-accent-hover not-disabled:hover:shadow-hover " +
    "motion-safe:not-disabled:hover:-translate-y-px motion-safe:not-disabled:active:translate-y-0",
  secondary: "border-line-strong bg-surface text-brand-700 not-disabled:hover:bg-surface-muted",
  ghost: "border-transparent text-brand-700 not-disabled:hover:bg-surface-muted",
};

/** Sizes any lucide icon passed in: 20px, stroke 1.75. */
function IconSlot({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 [&>svg]:size-5 [&>svg]:[stroke-width:1.75]">
      {children}
    </span>
  );
}

interface ButtonStyleProps {
  /** Default "secondary". Use "primary" for the one main action of a screen. */
  variant?: ButtonVariant;
  /** A lucide icon element, shown left of the label. */
  icon?: ReactNode;
  /** A lucide icon element, shown right of the label (the "Next" chevron). */
  iconRight?: ReactNode;
}

export type ButtonProps = ComponentProps<"button"> &
  ButtonStyleProps & {
    /** Spinner replaces the icon, the label stays, the button is disabled. */
    loading?: boolean;
  };

export function Button({
  variant = "secondary",
  icon,
  iconRight,
  loading = false,
  disabled,
  type = "button",
  className = "",
  children,
  ...rest
}: ButtonProps): React.JSX.Element {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
    >
      {loading ? (
        <IconSlot>
          <Loader2 className="animate-spin motion-reduce:animate-none" />
        </IconSlot>
      ) : (
        icon && <IconSlot>{icon}</IconSlot>
      )}
      {children}
      {!loading && iconRight && <IconSlot>{iconRight}</IconSlot>}
    </button>
  );
}

export type ButtonLinkProps = ComponentProps<typeof Link> & ButtonStyleProps;

/** A next/link that looks like a button. Usable from Server Components. */
export function ButtonLink({
  variant = "secondary",
  icon,
  iconRight,
  className = "",
  children,
  ...rest
}: ButtonLinkProps): React.JSX.Element {
  return (
    <Link {...rest} className={`${BASE} ${VARIANTS[variant]} ${className}`}>
      {icon && <IconSlot>{icon}</IconSlot>}
      {children}
      {iconRight && <IconSlot>{iconRight}</IconSlot>}
    </Link>
  );
}

const COPIED_MS = 1500;

/** Icon-only "Copy ID" button with a tooltip on hover and keyboard focus. */
export function CopyIdButton({ value }: { value: string }): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy the ID. Try again.");
    }
  }

  return (
    <span className="group/copy relative inline-flex">
      <Button
        variant="ghost"
        aria-label="Copy ID"
        className="w-10 px-0!"
        icon={copied ? <Check /> : <Copy />}
        onClick={() => void copy()}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-control bg-brand-900 px-2 py-1 text-xs text-white group-hover/copy:visible group-has-focus-visible/copy:visible"
      >
        {copied ? "Copied" : "Copy ID"}
      </span>
    </span>
  );
}
