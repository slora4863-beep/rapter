import { createBrowserClient } from "@supabase/ssr";

// A single browser client keeps the auth session and PostgREST requests in sync.
// Cookie-backed storage is refreshed by src/proxy.ts.
export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);
