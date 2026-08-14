// Dogar OEP — data client.
// The portal originally used Lovable-hosted Supabase. This build runs fully
// self-contained on Cloudflare D1 via a Supabase-compatible shim that talks to
// the same-origin /rest, /auth and /storage endpoints served by our Hono
// Worker. The public API (`supabase.from(...).select()`, `.auth`, `.storage`,
// `.channel`) is unchanged, so every route works as-is.
import { createClient } from "./shim";

export const supabase = createClient();
