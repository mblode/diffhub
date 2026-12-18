import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "./proxy";

const request = (method: string, headers: Record<string, string>) =>
  new NextRequest("http://127.0.0.1:2047/api/discard", {
    headers: { host: "127.0.0.1:2047", ...headers },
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
});
