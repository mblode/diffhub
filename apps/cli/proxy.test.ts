import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "./proxy";

const request = (method: string, headers: Record<string, string>, host = "127.0.0.1:2047") =>
  new NextRequest("http://127.0.0.1:2047/api/discard", {
    headers: { host, ...headers },
    method,
  });

describe(proxy, () => {
  it("refuses writes from another origin", () => {
    expect(proxy(request("POST", { origin: "https://evil.example" })).status).toBe(403);
    expect(proxy(request("DELETE", { origin: "http://localhost:9999" })).status).toBe(403);
    expect(proxy(request("POST", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(proxy(request("POST", { origin: "null" })).status).toBe(403);
  });

  it("lets same-origin writes, tools without Origin and reads through", () => {
    expect(proxy(request("POST", { origin: "http://127.0.0.1:2047" })).status).toBe(200);
    expect(proxy(request("POST", {})).status).toBe(200);
    expect(proxy(request("GET", { origin: "https://evil.example" })).status).toBe(200);
    expect(proxy(request("POST", {})).headers.get("Connection")).toBe("close");
  });

  it("refuses DNS rebinding, where Origin and Host are both the attacker's name", () => {
    const rebound = { origin: "http://evil.example:3000", "sec-fetch-site": "same-origin" };
    expect(proxy(request("POST", rebound, "evil.example:3000")).status).toBe(403);
    expect(proxy(request("GET", rebound, "evil.example:3000")).status).toBe(403);
    expect(proxy(request("GET", {}, "127.0.0.1.evil.example")).status).toBe(403);
  });

  it.each(["localhost:3000", "127.0.0.1:2047", "[::1]:2047", "diffhub.localhost"])(
    "accepts a POST to %s",
    (host) => {
      expect(proxy(request("POST", { origin: `http://${host}` }, host)).status).toBe(200);
    },
  );
});
