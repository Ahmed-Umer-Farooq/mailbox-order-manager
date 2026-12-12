// src/providers/microsoft.provider.ts — mock Microsoft mailbox provider.
import { MockMailboxProvider } from "./MailboxProvider";

export class MicrosoftMockProvider extends MockMailboxProvider {
  readonly name = "microsoft";
}
