import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The server only ever listens on 127.0.0.1 (`HOSTNAME` in bin/diffhub.mjs;
 * there is no flag for another host), and dev runs at diffhub.localhost.
 * Any other Host header means DNS rebinding: a page on evil.example whose name
 * now resolves to 127.0.0.1 is same-origin with itself, so the Origin check
 * below cannot see it. Checked on reads too, because /api/diff and /api/file
 * would hand that page the repository's source.
 */
const isLoopbackHost = (host: string | null): boolean => {
  if (!host) {
    return false;
  }
  const name = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return (
    name === "localhost" || name.endsWith(".localhost") || name === "127.0.0.1" || name === "[::1]"
  );
};

/**
 * The API changes the repo and the comment store, and the server listens on
 * localhost, so any web page the user visits could POST to it ("simple"
 * text/plain requests need no CORS preflight). Browsers send Origin on
 * cross-origin writes: refuse any whose host is not this server's.
 */
const isCrossOriginWrite = (request: NextRequest): boolean => {
  if (SAFE_METHODS.has(request.method)) {
    return false;
  }
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return true;
  }
  const origin = request.headers.get("origin");
  // Decision: a write with no Origin header is allowed. CLI and curl clients
  // send none. Browsers always send Origin or Sec-Fetch-Site on cross-origin
  // writes, so a web page cannot reach this branch. DNS rebinding is already
  // refused by the loopback Host check in `proxy`.
  if (!origin) {
    return false;
  }
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
};

/**
 * Also disables HTTP keep-alive to prevent spawn EBADF errors in standalone
 * mode: reusing HTTP connections in the Next.js standalone server corrupts the
 * file descriptor table, so child process spawning fails. `Connection: close`
 * gives each request a fresh connection.
 */
export const proxy = (request: NextRequest): NextResponse => {
  if (!isLoopbackHost(request.headers.get("host"))) {
    return NextResponse.json({ error: "Request refused: not a localhost host" }, { status: 403 });
  }
  if (isCrossOriginWrite(request)) {
    return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  }
  const response = NextResponse.next();
  response.headers.set("Connection", "close");
  return response;
};

export const config = {
  matcher: [
    // Match all routes except static files
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
