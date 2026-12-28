import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  history: vi.fn(),
  watch: vi.fn(),
  message: vi.fn(),
  profile: vi.fn(),
  token: vi.fn(),
  auth: vi.fn(),
  credentials: vi.fn(),
  send: vi.fn(),
  mocked: vi.fn(),
  mockSend: vi.fn(),
}));
vi.mock("googleapis", () => ({
  google: {
    auth: {
      OAuth2: vi.fn(function () {
        return {
          generateAuthUrl: mocks.auth,
          getToken: mocks.token,
          setCredentials: mocks.credentials,
        };
      }),
    },
    gmail: vi.fn(() => ({
      users: {
        history: { list: mocks.history },
        messages: { get: mocks.message, send: mocks.send },
        getProfile: mocks.profile,
        watch: mocks.watch,
      },
    })),
  },
}));
vi.mock("./integrations/mock", () => ({
  isMessagingMocked: mocks.mocked,
  mockSend: mocks.mockSend,
}));
import {
  decodeGmailPushNotification,
  exchangeCodeForTokens,
  fetchGmailHistory,
  getGmailAuthUrl,
  sendEmail,
  setupGmailWatch,
} from "./integrations/gmail";
const id = "90071992547409931";
function msg(messageId = "a1", labels = ["INBOX"]) {
  return {
    data: {
      id: messageId,
      threadId: "thread1",
      labelIds: labels,
      internalDate: "1793660000000",
      payload: {
        mimeType: "multipart/mixed",
        headers: [
          { name: "From", value: "Synthetic Sender <sender@example.com>" },
          { name: "Subject", value: "Synthetic subject" },
        ],
        parts: [
          {
            mimeType: "multipart/alternative",
            parts: [
              {
                mimeType: "text/plain",
                body: {
                  data: Buffer.from("hello nested").toString("base64url"),
                },
              },
            ],
          },
        ],
      },
    },
  };
}
const page = (cursor = id, ids = ["a1"], nextPageToken?: string) => ({
  data: {
    historyId: cursor,
    history: [
      { id: cursor, messagesAdded: ids.map(id => ({ message: { id } })) },
    ],
    nextPageToken,
  },
});
beforeEach(() => {
  vi.clearAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.mocked.mockReturnValue(false);
  mocks.message.mockImplementation(async ({ id }) => msg(id));
});
describe("Gmail history ingestion adapter", () => {
  it("paginates using the original cursor, deduplicates IDs and preserves large cursor precision", async () => {
    mocks.history
      .mockResolvedValueOnce(page(id, ["a1"], "next"))
      .mockResolvedValueOnce(page("90071992547409933", ["a1", "b2"]));
    const result = await fetchGmailHistory("synthetic", "90071992547409930");
    expect(result.historyId).toBe("90071992547409933");
    expect(result.messages.map(m => m.messageId)).toEqual(["a1", "b2"]);
    expect(result.messages[0].body).toBe("hello nested");
    expect(result.messages[0].fromEmail).toBe("sender@example.com");
    expect(mocks.history.mock.calls.map(c => c[0].startHistoryId)).toEqual([
      "90071992547409930",
      "90071992547409930",
    ]);
    expect(mocks.history.mock.calls[1][0].pageToken).toBe("next");
    expect(mocks.message).toHaveBeenCalledTimes(2);
  });
  it("distinguishes expired history from transient provider failures without exposing errors", async () => {
    mocks.history.mockRejectedValueOnce({
      code: 404,
      message: "private token",
    });
    await expect(fetchGmailHistory("synthetic", "123")).rejects.toMatchObject({
      code: "HISTORY_EXPIRED",
      message: "HISTORY_EXPIRED",
    });
    mocks.history.mockRejectedValueOnce({
      response: { status: 503 },
      message: "private email",
    });
    await expect(fetchGmailHistory("synthetic", "123")).rejects.toMatchObject({
      code: "HISTORY_FETCH_FAILED",
    });
  });
  it("never reports success after a partial message fetch failure", async () => {
    mocks.history.mockResolvedValue(page(id, ["a1", "b2"]));
    mocks.message
      .mockResolvedValueOnce(msg())
      .mockRejectedValueOnce(new Error("private body"));
    await expect(fetchGmailHistory("synthetic", "123")).rejects.toMatchObject({
      code: "HISTORY_FETCH_FAILED",
    });
  });
  it("rejects a pagination loop and malformed or regressing cursor", async () => {
    mocks.history.mockResolvedValue(page(id, ["a1"], "loop"));
    await expect(fetchGmailHistory("synthetic", "123")).rejects.toMatchObject({
      code: "INVALID_HISTORY_RESPONSE",
    });
    for (const cursor of ["12", "1e9", 123]) {
      mocks.history.mockResolvedValue({ data: { historyId: cursor } });
      await expect(fetchGmailHistory("synthetic", "123")).rejects.toMatchObject(
        { code: "INVALID_HISTORY_RESPONSE" }
      );
    }
  });
  it("rejects invalid starting cursors before provider access", async () => {
    for (const cursor of ["0", "-1", "1.2", "", "1e8"])
      await expect(fetchGmailHistory("synthetic", cursor)).rejects.toThrow(
        "INVALID_HISTORY_RESPONSE"
      );
    expect(mocks.history).not.toHaveBeenCalled();
  });
  it("skips sent and draft messages", async () => {
    mocks.history.mockResolvedValue(page(id, ["a1", "b2"]));
    mocks.message
      .mockResolvedValueOnce(msg("a1", ["SENT"]))
      .mockResolvedValueOnce(msg("b2", ["DRAFT"]));
    expect((await fetchGmailHistory("synthetic", "123")).messages).toEqual([]);
  });
  it("rejects mismatched message identity and malformed sender", async () => {
    mocks.history.mockResolvedValue(page());
    mocks.message.mockResolvedValueOnce(msg("different"));
    await expect(fetchGmailHistory("synthetic", "123")).rejects.toThrow(
      "INVALID_HISTORY_RESPONSE"
    );
    const bad = msg();
    bad.data.payload.headers[0].value = "a@example.com, b@example.com";
    mocks.message.mockResolvedValueOnce(bad);
    await expect(fetchGmailHistory("synthetic", "123")).rejects.toThrow(
      "INVALID_HISTORY_RESPONSE"
    );
  });
  it("does not ingest text attachments and bounds large text", async () => {
    mocks.history.mockResolvedValue(page());
    const attached: any = msg();
    attached.data.payload.parts = [
      {
        filename: "secret.txt",
        mimeType: "text/plain",
        body: { data: Buffer.from("attachment").toString("base64") },
      },
    ];
    mocks.message.mockResolvedValueOnce(attached);
    expect((await fetchGmailHistory("synthetic", "123")).messages[0].body).toBe(
      ""
    );
    const huge: any = msg();
    huge.data.payload = {
      mimeType: "text/plain",
      headers: msg().data.payload.headers,
      body: { data: "a".repeat(1_400_001) },
    };
    mocks.message.mockResolvedValueOnce(huge);
    await expect(fetchGmailHistory("synthetic", "123")).rejects.toThrow(
      "INVALID_HISTORY_RESPONSE"
    );
  });
  it("accepts an empty successful page with a valid cursor", async () => {
    mocks.history.mockResolvedValue({ data: { historyId: id } });
    expect(await fetchGmailHistory("synthetic", "123")).toEqual({
      messages: [],
      historyId: id,
    });
  });
});
describe("Gmail input and OAuth adapter boundaries", () => {
  it("validates watch topic, cursor and expiry without exposing provider details", async () => {
    await expect(setupGmailWatch("synthetic", "invalid-topic")).rejects.toThrow(
      "INVALID_GMAIL_TOPIC"
    );
    expect(mocks.watch).not.toHaveBeenCalled();
    const expiration = String(Date.now() + 86400000);
    mocks.watch.mockResolvedValueOnce({ data: { historyId: id, expiration } });
    expect(
      await setupGmailWatch(
        "synthetic",
        "projects/synthetic-project/topics/inbox"
      )
    ).toEqual({ historyId: id, expiration });
    mocks.watch.mockResolvedValueOnce({
      data: { historyId: id, expiration: "1" },
    });
    await expect(
      setupGmailWatch("synthetic", "projects/synthetic-project/topics/inbox")
    ).rejects.toThrow("GMAIL_WATCH_FAILED");
    mocks.watch.mockRejectedValueOnce(new Error("private provider content"));
    await expect(
      setupGmailWatch("synthetic", "projects/synthetic-project/topics/inbox")
    ).rejects.toThrow("GMAIL_WATCH_FAILED");
  });
  it("validates push base64, JSON, email and decimal history IDs", () => {
    expect(
      decodeGmailPushNotification(
        Buffer.from(
          JSON.stringify({ emailAddress: "Owner@Example.com", historyId: id })
        ).toString("base64")
      )
    ).toEqual({ emailAddress: "owner@example.com", historyId: id });
    for (const data of [
      "!garbage",
      "a",
      "a".repeat(4097),
      Buffer.from("{}").toString("base64"),
      Buffer.from(
        JSON.stringify({ emailAddress: "a@b.com", historyId: 9007199254740992 })
      ).toString("base64"),
    ])
      expect(() => decodeGmailPushNotification(data)).toThrow(
        "INVALID_GMAIL_PUSH"
      );
  });
  it("rejects mailbox values exceeding the persisted 254-character bound", () => {
    const emailAddress = "a".repeat(243) + "@example.com";
    expect(emailAddress.length).toBe(255);
    const data = Buffer.from(
      JSON.stringify({ emailAddress, historyId: id })
    ).toString("base64");
    expect(() => decodeGmailPushNotification(data)).toThrow(
      "INVALID_GMAIL_PUSH"
    );
  });
  it("requires state and includes the exact value without changing existing scopes", () => {
    const state = "a".repeat(43);
    mocks.auth.mockReturnValue("mock-url");
    expect(getGmailAuthUrl("https://example.com", state)).toBe("mock-url");
    expect(mocks.auth.mock.calls[0][0]).toMatchObject({
      state,
      access_type: "offline",
    });
    expect(mocks.auth.mock.calls[0][0].scope).toContain(
      "https://www.googleapis.com/auth/gmail.readonly"
    );
    expect(() => getGmailAuthUrl("https://example.com", "")).toThrow(
      "Invalid OAuth state"
    );
  });
  it("uses Gmail profile after token exchange and sanitizes failures", async () => {
    mocks.token.mockResolvedValue({
      tokens: {
        refresh_token: "synthetic-refresh",
        access_token: "synthetic-access",
      },
    });
    mocks.profile.mockResolvedValue({
      data: { emailAddress: "Owner@Example.com" },
    });
    expect(
      await exchangeCodeForTokens("synthetic-code", "https://example.com")
    ).toMatchObject({
      email: "owner@example.com",
      refreshToken: "synthetic-refresh",
    });
    expect(mocks.profile).toHaveBeenCalledWith({ userId: "me" });
    mocks.token.mockRejectedValueOnce(new Error("secret token contents"));
    await expect(
      exchangeCodeForTokens("synthetic", "https://example.com")
    ).rejects.toThrow("GOOGLE_TOKEN_EXCHANGE_FAILED");
  });
  it.each([false, true])(
    "blocks CRLF header injection before provider/mock sends (mock=%s)",
    async mocked => {
      mocks.mocked.mockReturnValue(mocked);
      for (const fields of [
        { to: "client@example.com\r\nBcc: evil@example.com", subject: "Hello" },
        { to: "client@example.com", subject: "hello\nBcc: evil@example.com" },
      ]) {
        expect(
          await sendEmail({
            ...fields,
            body: "synthetic",
            refreshToken: "synthetic",
          })
        ).toEqual({ success: false, error: "INVALID_EMAIL_HEADERS" });
      }
      expect(mocks.send).not.toHaveBeenCalled();
      expect(mocks.mockSend).not.toHaveBeenCalled();
    }
  );
});

it("reads only booking bodies and ignores sent, list, automated, self and unrelated mail", async () => {
  const ids = ["book", "other", "bounce", "out", "list", "self", "junk"];
  mocks.history.mockResolvedValue(page(id, ids));
  mocks.message.mockImplementation(async ({ id }) => {
    const item = msg(
      id,
      id === "out" ? ["SENT"] : id === "junk" ? ["SPAM"] : ["INBOX"]
    );
    const headers = item.data.payload.headers;
    headers[1].value =
      id === "other" ? "My private mail" : "Re: Session request";
    if (id === "bounce")
      headers.push({ name: "Auto-Submitted", value: "auto-replied" });
    if (id === "list") headers.push({ name: "List-Id", value: "updates" });
    if (id === "self") headers[0].value = "studio@example.com";
    return item;
  });
  const batch = await fetchGmailHistory(
    "synthetic",
    "123",
    "studio@example.com"
  );
  expect(batch.messages.map(m => m.messageId)).toEqual(["book"]);
  expect(
    mocks.message.mock.calls
      .map(([arg]) => arg)
      .filter(arg => arg.format === "full")
      .map(arg => arg.id)
  ).toEqual(["book"]);
});
