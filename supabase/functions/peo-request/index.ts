import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.100.0";
import { handlePeoRequest, type PeoRequestClient } from "./handler.ts";

// The request form on the public /peos page (docs/SIGNUP_FLOWS_SPEC.md, W-6). No sign-in: the gateway checks no JWT (supabase/config.toml); this function checks a Cloudflare
// Turnstile token and then works as the service role, the one caller the database lets keep a request from a visitor's words. The handling lives in handler.ts so it can be
// tested without Deno or the network.
serve((req) =>
  handlePeoRequest(req, {
    env: (name) => Deno.env.get(name),
    createClient: (url, key) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as PeoRequestClient,
    fetch: (url, init) => fetch(url, init),
    log: (line) => console.error(line),
  })
);
