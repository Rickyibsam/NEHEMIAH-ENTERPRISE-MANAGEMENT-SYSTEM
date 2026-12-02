import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error("Database connection is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the deployment environment.");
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
