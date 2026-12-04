import { createClient } from "@supabase/supabase-js";

// In production, send Supabase traffic through this site's Cloudflare Worker.
// This keeps authentication and database requests on the same origin as the
// app, avoiding direct browser connections to *.supabase.co.
const supabaseUrl = import.meta.env.PROD
  ? `${window.location.origin}/supabase`
  : import.meta.env.VITE_SUPABASE_URL ||
    "https://qfrewglffsngskeyshnh.supabase.co";

const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_H7ou3Zg-l0N5sBVQ21WURQ_5swjbleg";

export const supabase = supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error("Database connection is not configured. Verify the public Supabase project configuration.");
  }
  return supabase;
}

export async function provisionTenant(input: {
  name: string; slug: string; company_name?: string; country_code?: string; currency?: string;
}) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke("provision-tenant", { body: input });
  if (error) throw error;
  return data as { success: boolean; tenant_id: string; company_id: string; role_id: string };
}
