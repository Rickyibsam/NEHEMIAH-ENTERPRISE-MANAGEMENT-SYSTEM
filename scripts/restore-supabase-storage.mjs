import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const supabaseUrl = process.env.SUPABASE_RESTORE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_RESTORE_SERVICE_ROLE_KEY;
const bucket = process.env.BACKUP_BUCKET || "nehemiah-documents";
const inputRoot = process.env.RESTORE_STORAGE_DIR || "backup/storage";
if (!supabaseUrl || !serviceKey) throw new Error("SUPABASE_RESTORE_URL and SUPABASE_RESTORE_SERVICE_ROLE_KEY are required.");
const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
const manifest = JSON.parse(await readFile(path.join(inputRoot, "manifest.json"), "utf8"));

async function request(pathname, init = {}) {
  const response = await fetch(`${supabaseUrl}${pathname}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  if (!response.ok) throw new Error(`Restore Storage API ${response.status}: ${(await response.text()).slice(0, 500)}`);
  return response;
}
const bucketCheck = await fetch(`${supabaseUrl}/storage/v1/bucket/${encodeURIComponent(bucket)}`, { headers });
if (bucketCheck.status === 404) {
  await request("/storage/v1/bucket", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: bucket, name: bucket, public: false, fileSizeLimit: 52428800, allowedMimeTypes: ["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","text/csv","text/plain","image/png","image/jpeg","image/webp","application/zip"] }),
  });
} else if (!bucketCheck.ok) {
  throw new Error(`Unable to inspect restore bucket: ${bucketCheck.status}`);
} else {
  const existingBucket = await bucketCheck.json();
  if (existingBucket.public === true) throw new Error("Restore bucket is public; refusing to restore confidential company documents.");
}
function encodeObjectPath(value) { return value.split("/").map(encodeURIComponent).join("/"); }
let restored = 0;
for (const object of manifest.objects) {
  const filePath = path.join(inputRoot, ...object.path.split("/"));
  const fileStat = await stat(filePath);
  if (fileStat.size !== object.bytes) throw new Error(`Backup file size mismatch: ${object.path}`);
  const file = await readFile(filePath);
  const digest = await crypto.subtle.digest("SHA-256", file);
  const actualHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
  if (actualHash !== object.sha256) throw new Error(`Backup checksum mismatch: ${object.path}`);
  await request(`/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectPath(object.path)}`, {
    method: "POST",
    headers: { "content-type": object.contentType || "application/octet-stream", "x-upsert": "true" },
    body: file,
  });
  restored++;
  console.log(`Restored ${object.path}`);
}
console.log(`Storage restore complete: ${restored} objects.`);
