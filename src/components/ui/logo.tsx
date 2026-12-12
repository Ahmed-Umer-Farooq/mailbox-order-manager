// src/components/ui/logo.tsx — docs/brand/logo-mark.svg as a component, same geometry (docs/UI_UX.md §8).
// Hover styles are Tailwind utilities under a named group, so nothing leaks to other SVGs.

// The two brand-art colors that have no theme token; a token of this name would take over.
const EDGE = "var(--color-logo-edge, #1E6A7D)";
const ENVELOPE = "var(--color-logo-envelope, #67E8F9)";

const MOVE = "ease-out motion-safe:transition-[translate,scale] motion-safe:duration-[220ms]";
const FADE = "transition-opacity duration-[180ms] ease-out";

export interface LogoProps {
  /** Pixel size of the mark: 32 in the header, 48 on the login page. */
  size?: number;
  /** Adds "Mailbox Orders" in white and brand-200, for the dark header only. */
  wordmark?: boolean;
}

export function Logo({ size = 32, wordmark = false }: LogoProps): React.JSX.Element {
  return (
    <span className="group/logo inline-flex items-center gap-2">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 32 32"
        width={size}
        height={size}
        {...(wordmark ? { "aria-hidden": true } : { role: "img", "aria-label": "Mailbox Order Manager" })}
      >
        <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" className="fill-brand-900" style={{ stroke: EDGE }} />
        <g
          className={`[transform-origin:16px_16px] motion-safe:group-hover/logo:translate-y-px ${MOVE}`}
          fill="none"
          style={{ stroke: ENVELOPE }}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="7" y="11" width="18" height="12.5" rx="2.5" />
          <path className={`opacity-100 group-hover/logo:opacity-0 ${FADE}`} d="M8 12.2 L16 18 L24 12.2" />
          <path className={`opacity-0 group-hover/logo:opacity-100 ${FADE}`} d="M8 11.4 L16 5.8 L24 11.4" />
        </g>
        <circle
          className={`fill-accent stroke-brand-900 [transform-origin:24.5px_9.5px] motion-safe:group-hover/logo:scale-125 ${MOVE}`}
          cx="24.5"
          cy="9.5"
          r="3"
          strokeWidth="1.5"
        />
      </svg>
      {wordmark && (
        <span className="text-body font-semibold text-white">
          Mailbox <span className="font-medium text-brand-200">Orders</span>
        </span>
      )}
    </span>
  );
}
