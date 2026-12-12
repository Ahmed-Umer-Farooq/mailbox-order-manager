// src/providers/google.provider.ts — mock Google mailbox provider.
import { MockMailboxProvider } from "./MailboxProvider";

export class GoogleMockProvider extends MockMailboxProvider {
  readonly name = "google";
}
