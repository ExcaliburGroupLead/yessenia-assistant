import { expect, test } from "vitest";
import { signInEndpoint, restrictHttp } from "./outbound";

test("studio permits only the Google identity exchange and verification certificates", () => {
  expect(
    signInEndpoint(new URL("https://oauth2.googleapis.com/token"), "POST")
  ).toBe(true);
  expect(
    signInEndpoint(new URL("https://www.googleapis.com/oauth2/v1/certs"), "GET")
  ).toBe(true);
  for (const target of [
    "https://www.googleapis.com/calendar/v3/freeBusy",
    "https://www.googleapis.com/gmail/v1/users/me/messages/send",
    "https://oauth2.googleapis.com/token?redirect=x",
    "https://oauth2.googleapis.com.example.test/token",
    "https://api.stripe.com/v1/charges",
    "https://api.twilio.com/2010-04-01/Accounts",
    "https://api.resend.com/emails",
  ])
    expect(signInEndpoint(new URL(target), "POST")).toBe(false);
});

test("the installed Google OAuth client can reach the stub through the restricted HTTPS path", async () => {
  const { default: https } = await import("node:https");
  const { default: http } = await import("node:http");
  const { syncBuiltinESMExports } = await import("node:module");
  const { google } = await import("googleapis");
  const original = {
    get: https.get,
    request: https.request,
    httpGet: http.get,
    httpRequest: http.request,
    fetch: globalThis.fetch,
  };
  const hits: string[] = [];
  try {
    https.request = ((input: URL | string) => {
      hits.push(new URL(input).href);
      throw new Error("Synthetic transport reached");
    }) as typeof https.request;
    restrictHttp();
    const oauth = new google.auth.OAuth2(
      "fake-id",
      "fake-secret",
      "https://example.test/callback"
    );
    await expect(oauth.getToken("fixture")).rejects.toThrow();
    await expect(oauth.getFederatedSignonCertsAsync()).rejects.toThrow();
    expect(hits).toContain("https://oauth2.googleapis.com/token");
    expect(hits).toContain("https://www.googleapis.com/oauth2/v1/certs");
    const count = hits.length;
    expect(() =>
      https.request("https://www.googleapis.com/oauth2/v1/certs", {
        path: "/calendar/v3/freeBusy",
      })
    ).toThrow(/disabled/);
    await expect(
      fetch("https://www.googleapis.com/calendar/v3/freeBusy")
    ).rejects.toThrow(/disabled/);
    expect(hits).toHaveLength(count);
  } finally {
    https.get = original.get;
    https.request = original.request;
    http.get = original.httpGet;
    http.request = original.httpRequest;
    globalThis.fetch = original.fetch;
    syncBuiltinESMExports();
  }
}, 15000);
