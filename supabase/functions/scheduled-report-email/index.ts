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
  } catch { return null; }
}

function csvValue(value: unknown): string {
  const raw = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  return '"' + raw.replace(/"/g, '""') + '"';
}

function toCsv(rows: unknown): string {
  if (!Array.isArray(rows) || rows.length === 0) return "No report rows\n";
  const objects = rows.filter((row): row is Record<string, unknown> => !!row && typeof row === "object" && !Array.isArray(row));
  if (!objects.length) return "value\n" + objects.map(csvValue).join("\n");
  const headers = [...new Set(objects.flatMap((row) => Object.keys(row)))];
  return [headers.map(csvValue).join(","), ...objects.map((row) => headers.map((key) => csvValue(row[key])).join(","))].join("\n");
}

function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: cors });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || jwtRole(token) !== "service_role") return new Response(JSON.stringify({ error: "Service-role authorization is required" }), { status: 403, headers: cors });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("REPORT_FROM_EMAIL");
  if (!url || !serviceKey) return new Response(JSON.stringify({ error: "Supabase service configuration is unavailable" }), { status: 500, headers: cors });
  if (!resendKey || !from) return new Response(JSON.stringify({ error: "Configure RESEND_API_KEY and REPORT_FROM_EMAIL to enable scheduled email delivery" }), { status: 503, headers: cors });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: runs, error: queueError } = await admin.from("scheduled_report_runs")
    .select("id,tenant_id,scheduled_report_id,started_at,row_count,result_payload,email_delivery_attempts")
    .eq("status", "succeeded")
    .in("email_delivery_status", ["pending", "failed"])
    .lt("email_delivery_attempts", 5)
    .lte("email_next_attempt_at", new Date().toISOString())
    .order("started_at", { ascending: true })
    .limit(25);
  if (queueError) return new Response(JSON.stringify({ error: queueError.message }), { status: 500, headers: cors });

  let sent = 0;
  let skipped = 0;
  const failures: Array<{ run_id: string; error: string }> = [];

  for (const run of runs ?? []) {
    const { data: report, error: reportError } = await admin.from("scheduled_reports")
      .select("name,report_key,recipients,output_format")
      .eq("id", run.scheduled_report_id)
      .eq("tenant_id", run.tenant_id)
      .maybeSingle();
    if (reportError || !report) {
      failures.push({ run_id: run.id, error: reportError?.message ?? "Scheduled report was not found" });
      continue;
    }
    const recipients = Array.isArray(report.recipients) ? report.recipients.filter((x: unknown): x is string => typeof x === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) : [];
    if (!recipients.length) {
      await admin.from("scheduled_report_runs").update({ email_delivery_status: "skipped", email_error: "No valid recipient addresses configured" }).eq("id", run.id).eq("tenant_id", run.tenant_id);
      skipped += 1;
      continue;
    }

    const csv = toCsv(run.result_payload);
    const fileName = (report.report_key || "scheduled-report").replace(/[^a-z0-9_-]/gi, "-") + "-" + run.id + ".csv";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": "Bearer " + resendKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: recipients,
        subject: "NEHEMIAH ERP · " + report.name,
        text: "Your scheduled " + report.name + " report is attached as a CSV file.\nGenerated: " + run.started_at + "\nRows: " + (run.row_count ?? 0),
        attachments: [{ filename: fileName, content: base64Utf8(csv) }],
      }),
    });

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 1000);
      const attempts = Number(run.email_delivery_attempts ?? 0) + 1;
      const delayMinutes = Math.min(1440, 5 * Math.pow(2, attempts - 1));
      const message = "Resend " + response.status + ": " + detail;
      await admin.from("scheduled_report_runs").update({
        email_delivery_status: "failed",
        email_delivery_attempts: attempts,
        email_next_attempt_at: new Date(Date.now() + delayMinutes * 60000).toISOString(),
        email_error: message,
      }).eq("id", run.id).eq("tenant_id", run.tenant_id);
      failures.push({ run_id: run.id, error: message });
      continue;
    }

    await admin.from("scheduled_report_runs").update({
      email_delivery_status: "sent",
      email_delivery_attempts: Number(run.email_delivery_attempts ?? 0) + 1,
      email_sent_at: new Date().toISOString(),
      email_error: null,
    }).eq("id", run.id).eq("tenant_id", run.tenant_id);
    sent += 1;
  }

  return new Response(JSON.stringify({ success: failures.length === 0, scanned: runs?.length ?? 0, sent, skipped, failures }), {
    status: failures.length ? 207 : 200,
    headers: cors,
  });
});