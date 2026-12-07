import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  extractSessionToken,
  hashSessionToken,
  sessionTokenHashes,
  toHeaders,
} from "../src/session-token";

const COOKIE = "better-auth.session_token";
const SECURE_COOKIE = "__Secure-better-auth.session_token";

describe("hashSessionToken", () => {
  it("produces the lowercase SHA-256 hex digest of the exact token", () => {
    expect(hashSessionToken("tok_abc")).toBe(createHash("sha256").update("tok_abc").digest("hex"));
  });
});

describe("extractSessionToken", () => {
  it("decodes a URL-encoded cookie value so encoded and raw tokens hash identically", () => {
    const encoded = toHeaders({ cookie: `${COOKIE}=abc%2Bdef%3Dghi%2Fjkl` });
    const raw = toHeaders({ cookie: `${COOKIE}=abc+def=ghi/jkl` });

    expect(extractSessionToken(encoded)).toBe(extractSessionToken(raw));
  });

  it("reads a bare Bearer token when no cookie is present", () => {
    expect(extractSessionToken(toHeaders({ authorization: "Bearer tok_bearer" }))).toBe(
      "tok_bearer",
    );
  });

  it("returns undefined for an empty or malformed Authorization header", () => {
    expect(extractSessionToken(toHeaders({ authorization: "Bearer " }))).toBeUndefined();
    expect(extractSessionToken(toHeaders({ authorization: "Token tok_abc" }))).toBeUndefined();
    expect(extractSessionToken(toHeaders({}))).toBeUndefined();
  });

  it("prefers the __Secure- cookie when both signed and unsigned names are present", () => {
    const headers = toHeaders({ cookie: `${COOKIE}=plain_token; ${SECURE_COOKIE}=secure_token` });

    expect(extractSessionToken(headers)).toBe("secure_token");
  });

  it("ignores a cookie whose name merely ends with the session cookie name", () => {
    const headers = toHeaders({
      cookie: `sso.${COOKIE}=spoofed; ${COOKIE}=real`,
    });

    expect(extractSessionToken(headers)).toBe("real");
  });
});

describe("sessionTokenHashes", () => {
  it("covers both the signed cookie value and its unsigned token prefix", () => {
    const signed = "tok_abc.sig9999";
    const hashes = sessionTokenHashes([signed, "tok_abc"]);

    expect(hashes).toContain(hashSessionToken(signed));
    expect(hashes).toContain(hashSessionToken("tok_abc"));
  });

  it("splits a signed token on the first dot only, so dotted signatures stay intact", () => {
    const hashes = sessionTokenHashes(["tok.sig.part"]);

    expect(hashes).toContain(hashSessionToken("tok"));
    expect(hashes).toContain(hashSessionToken("tok.sig.part"));
  });

  it("deduplicates and drops empty values", () => {
    expect(sessionTokenHashes(["tok_abc", "tok_abc", "", "  "])).toEqual([
      hashSessionToken("tok_abc"),
    ]);
  });
});

describe("toHeaders", () => {
  it("passes an existing Headers instance through unchanged", () => {
    const headers = new Headers({ cookie: "a=b" });

    expect(toHeaders(headers)).toBe(headers);
  });

  it("combines array header values into one header", () => {
    expect(toHeaders({ cookie: ["a=b", "c=d"] }).get("cookie")).toBe("a=b; c=d");
  });

  it("skips undefined values", () => {
    expect(toHeaders({ authorization: undefined, cookie: "a=b" }).has("authorization")).toBe(false);
  });
});
