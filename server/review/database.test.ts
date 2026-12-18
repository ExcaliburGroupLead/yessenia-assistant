import { describe, it, expect, afterEach, vi } from "vitest";
import mysql from "mysql2/promise";
import { openReviewDatabase, privateReviewEndpoint } from "./database";

const endpoint = "yessenia-review-db.railway.internal";
const database =
  "mysql://review:fixture@" + endpoint + ":3306/yessenia_review_test";
const config = {
  existingTarget: true,
  database,
  owner: "",
  customer: "",
  secret: "",
  origin: "",
};
const cold = { code: "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED" };
afterEach(() => {
  vi.restoreAllMocks();
});

describe("private MySQL review connection", () => {
  it("confines first key exchange to the exact synthetic host and user class", () => {
    expect(privateReviewEndpoint(config)).toBe(true);
    expect(privateReviewEndpoint({ ...config, existingTarget: false })).toBe(
      false
    );
    for (const other of [
      database.replace(endpoint, "mysql.railway.internal"),
      database.replace(endpoint, endpoint + ".example.test"),
      database.replace(endpoint, "localhost"),
      database.replace("3306", "3307"),
      database.replace("review:", "root:"),
      database.replace("review:", "%72oot:"),
      database.replace("yessenia_review_test", "main"),
      database + "?allowPublicKeyRetrieval=true",
      database + "#options",
    ])
      expect(privateReviewEndpoint({ ...config, database: other })).toBe(false);
  });

  it("refuses an unrelated database before a connection", async () => {
    const spy = vi.spyOn(mysql, "createConnection").mockRejectedValue(cold);
    await expect(
      openReviewDatabase({
        ...config,
        database: database.replace(endpoint, "mysql.railway.internal"),
      })
    ).rejects.toThrow("Unexpected review database");
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not enable key retrieval on loopback or repeat a rejected password", async () => {
    const spy = vi
      .spyOn(mysql, "createConnection")
      .mockRejectedValueOnce(cold)
      .mockRejectedValueOnce({ code: "ER_ACCESS_DENIED_ERROR" });
    await expect(
      openReviewDatabase({
        ...config,
        database: database.replace(endpoint, "127.0.0.1"),
      })
    ).rejects.toEqual(cold);
    await expect(openReviewDatabase(config)).rejects.toHaveProperty(
      "code",
      "ER_ACCESS_DENIED_ERROR"
    );
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("limits the cold authentication exchange to one connection and never propagates that flag", async () => {
    const spy = vi
      .spyOn(mysql, "createConnection")
      .mockRejectedValueOnce(cold)
      .mockResolvedValueOnce({} as mysql.Connection);
    const result = await openReviewDatabase(config);
    expect(spy).toHaveBeenNthCalledWith(1, database);
    expect(spy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ uri: database, allowPublicKeyRetrieval: true })
    );
    expect(spy).toHaveBeenCalledTimes(2);
    expect(result.runtimeUrl).not.toContain("allowPublicKeyRetrieval");
  });
});
