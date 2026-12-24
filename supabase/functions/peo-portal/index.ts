import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.100.0";
import { handlePeoPortalRequest, type PeoPortalClient } from "./handler.ts";

// The PEO portal's two jobs a browser can't do (joshrkay/Nevermore#87): emailing the person an advisor lets in, and handing an underwriter one file. The gateway checks the
// caller's JWT; the database decides what they may do. The handling lives in handler.ts so it can be tested without Deno or the network.
serve((req) =>
  handlePeoPortalRequest(req, {
    env: (name) => Deno.env.get(name),
    createClient: (url, key, options) => createClient(url, key, { ...options, auth: { persistSession: false, autoRefreshToken: false } }) as unknown as PeoPortalClient,
    fetch: (input, init) => fetch(input, init),
    log: (line) => (line.startsWith("PEO_PORTAL_REFUSED") ? console.log(line) : console.error(line)),
  })
);
