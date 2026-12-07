import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function jwtRole(token: string): string | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: cors });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || jwtRole(token) !== "service_role") {
    return new Response(JSON.stringify({ error: "Service-role authorization is required" }), { status: 403, headers: cors });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return new Response(JSON.stringify({ error: "Supabase service configuration is unavailable" }), { status: 500, headers: cors });
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: documents, error: queryError } = await admin
    .from("document_register")
    .select("id,tenant_id,storage_path")
    .eq("retention_action_status", "pending_deletion")
    .eq("legal_hold", false)
    .limit(100);

  if (queryError) return new Response(JSON.stringify({ error: queryError.message }), { status: 500, headers: cors });

  let purged = 0;
  const failures: Array<{ document_id: string; error: string }> = [];

  for (const doc of documents ?? []) {
    const { data: revisions, error: revisionError } = await admin
      .from("document_revisions")
      .select("id,storage_path")
      .eq("tenant_id", doc.tenant_id)
      .eq("document_id", doc.id);

    if (revisionError) {
      failures.push({ document_id: doc.id, error: revisionError.message });
      continue;
    }

    const paths = [...new Set([doc.storage_path, ...(revisions ?? []).map((r) => r.storage_path)].filter((p): p is string => typeof p === "string" && p.length > 0))];
    let removeError: string | null = null;
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from("nehemiah-documents").remove(paths.slice(i, i + 100));
      if (error) { removeError = error.message; break; }
    }

    if (removeError) {
      failures.push({ document_id: doc.id, error: removeError });
      continue;
    }

    const timestamp = new Date().toISOString();
    const { error: revisionUpdateError } = await admin
      .from("document_revisions")
      .update({ purged_at: timestamp })
      .eq("tenant_id", doc.tenant_id)
      .eq("document_id", doc.id);
    if (revisionUpdateError) {
      failures.push({ document_id: doc.id, error: revisionUpdateError.message });
      continue;
    }

    const { error: documentUpdateError } = await admin
      .from("document_register")
      .update({ status: "deleted", retention_action_status: "purged", purged_at: timestamp, storage_path: null })
      .eq("id", doc.id)
      .eq("tenant_id", doc.tenant_id)
      .eq("legal_hold", false)
      .eq("retention_action_status", "pending_deletion");

    if (documentUpdateError) {
      failures.push({ document_id: doc.id, error: documentUpdateError.message });
      continue;
    }
    purged += 1;
  }

  return new Response(JSON.stringify({ success: failures.length === 0, scanned: documents?.length ?? 0, purged, failures }), {
    status: failures.length ? 207 : 200,
    headers: cors,
  });
});