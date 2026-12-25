import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Supabase browser sessions are stored per origin. Vercel preview URLs therefore
// have separate auth storage and can send requests as the anonymous role.
// Keep every deployed RAPTER visit on its one production origin.
const CANONICAL_HOST = "rapter.vercel.app";

export function proxy(request: NextRequest) {
  const hostname = request.nextUrl.hostname.toLowerCase();

  if (hostname.endsWith(".vercel.app") && hostname !== CANONICAL_HOST) {
    const canonicalUrl = request.nextUrl.clone();
    canonicalUrl.protocol = "https:";
    canonicalUrl.hostname = CANONICAL_HOST;
    canonicalUrl.port = "";
    return NextResponse.redirect(canonicalUrl, 308);
  }

  return NextResponse.next();
}
