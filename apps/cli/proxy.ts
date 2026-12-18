import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Disable HTTP keep-alive to prevent spawn EBADF errors in standalone mode.
 *
 * There's a bug in Next.js standalone server where reusing HTTP connections
 * corrupts the file descriptor table, causing child process spawning to fail.
 * Forcing `Connection: close` ensures each request uses a fresh connection.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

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
  if (!origin) {
    return false;
  }
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
};

export const proxy = (request: NextRequest): NextResponse => {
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
