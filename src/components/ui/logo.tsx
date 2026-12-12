// src/components/ui/logo.tsx — implemented in Prompt 6, see CLAUDE.md / docs/CODE_RULES.md
import Image from "next/image";
import logoMark from "../../../docs/brand/logo-mark.svg";

export function Logo({ size = 32 }: { size?: number }): React.JSX.Element {
  // TODO(Prompt 6): hover animation (an SVG inside <img> gets no hover) and wordmark.
  return <Image src={logoMark} alt="Mailbox Order Manager" width={size} height={size} />;
}
