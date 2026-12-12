import { describe, expect, it } from "vitest";
import { loginSchema } from "@/validation/auth.schemas";
import {
  createOrderSchema,
  idempotencyKeySchema,
  listOrdersQuerySchema,
  orderIdParams,
} from "@/validation/order.schemas";

const order = { domain: "acme.com", provider: "google", mailboxCount: 5 };

describe("createOrderSchema", () => {
  it("normalizes the domain", () => {
    const parsed = createOrderSchema.parse({ ...order, domain: "  Mail.ACME.co.UK " });

    expect(parsed.domain).toBe("mail.acme.co.uk");
  });

  it.each([
    "https://acme.com",
    "acme.com/path",
    "acme.com:443",
    "user@acme.com",
    "acme",
    "acme.c",
    "acme.123",
    "acme.com.",
    "acme..com",
    "-acme.com",
    "acme-.com",
    "ac me.com",
    "acme_inc.com",
    `${"a".repeat(64)}.com`,
    `${"a.".repeat(126)}com`,
    "",
  ])("rejects the domain %j", (domain) => {
    expect(createOrderSchema.safeParse({ ...order, domain }).success).toBe(false);
  });

  it("accepts the longest domain: 63-character labels, 253 in total", () => {
    const label = "a".repeat(63);
    const domain = [label, label, label, "b".repeat(57), "com"].join(".");

    expect(domain).toHaveLength(253);
    expect(createOrderSchema.safeParse({ ...order, domain }).success).toBe(true);
  });

  it.each([1, 50])("accepts mailboxCount %j", (mailboxCount) => {
    expect(createOrderSchema.safeParse({ ...order, mailboxCount }).success).toBe(true);
  });

  it.each(["10", 1.5, 0, 51, -1, null, undefined, Number.NaN])(
    "rejects mailboxCount %j",
    (mailboxCount) => {
      expect(createOrderSchema.safeParse({ ...order, mailboxCount }).success).toBe(false);
    },
  );

  it.each(["status", "userId", "id"])("rejects the unknown key %s", (key) => {
    expect(createOrderSchema.safeParse({ ...order, [key]: "ACTIVE" }).success).toBe(false);
  });

  it("rejects an unknown provider", () => {
    expect(createOrderSchema.safeParse({ ...order, provider: "Google" }).success).toBe(false);
  });
});

describe("id and key schemas", () => {
  it("accept any 8-4-4-4-12 UUID and nothing else", () => {
    const nonRfcUuid = "11111111-1111-1111-1111-111111111111";

    expect(idempotencyKeySchema.safeParse(nonRfcUuid).success).toBe(true);
    expect(orderIdParams.safeParse({ id: nonRfcUuid }).success).toBe(true);
    for (const bad of [null, "", "abc", `${nonRfcUuid} `, "1".repeat(32)]) {
      expect(idempotencyKeySchema.safeParse(bad).success).toBe(false);
      expect(orderIdParams.safeParse({ id: bad }).success).toBe(false);
    }
  });
});

describe("listOrdersQuerySchema", () => {
  it.each([undefined, "", "0", "-1", "1.5", "abc", "Infinity", "1e400"])(
    "treats page %j as 1",
    (page) => {
      expect(listOrdersQuerySchema.parse({ page }).page).toBe(1);
    },
  );

  it("keeps a valid page", () => {
    expect(listOrdersQuerySchema.parse({ page: "3" }).page).toBe(3);
  });

  it("rejects an unknown status or provider instead of ignoring it", () => {
    expect(listOrdersQuerySchema.safeParse({ status: "DONE" }).success).toBe(false);
    expect(listOrdersQuerySchema.safeParse({ provider: "yahoo" }).success).toBe(false);
  });

  it("drops pageSize, which the client cannot set", () => {
    expect(listOrdersQuerySchema.parse({ pageSize: "100000" })).toEqual({ page: 1 });
  });
});

describe("loginSchema", () => {
  it("trims and lowercases the email but leaves the password alone", () => {
    expect(loginSchema.parse({ email: " Admin@ACME.com ", password: " Pw " })).toEqual({
      email: "admin@acme.com",
      password: " Pw ",
    });
  });

  it.each([
    { email: "not-an-email", password: "x" },
    { email: "a@acme.com", password: "" },
    { email: "a@acme.com", password: "x".repeat(201) },
    { email: "a@acme.com", password: "x", role: "ADMIN" },
  ])("rejects %j", (body) => {
    expect(loginSchema.safeParse(body).success).toBe(false);
  });
});
