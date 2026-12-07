import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.BACKUP_BUCKET || "nehemiah-documents";
const outputRoot = process.env.BACKUP_STORAGE_DIR || "backup/storage";
const maxBytes = Number(process.env.MAX_BACKUP_BYTES || 2 * 1024 * 1024 * 1024);
if (!supabaseUrl || !serviceKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error("MAX_BACKUP_BYTES must be a positive integer.");

const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
const manifest = [];
let totalBytes = 0;
const visited = new Set();

async function api(pathname, init = {}) {
  const response = await fetch(`${supabaseUrl}${pathname}`, {
    ...init,
    headers: { ...headers, ...(init.headers || {}) },
  });
  if (!response.ok) throw new Error(`Supabase Storage API ${response.status}: ${(await response.text()).slice(0, 500)}`);
  return response;
}
function encodeObjectPath(value) {
  return value.split("/").map(encodeURIComponent).join("/");
}
async function listPrefix(prefix) {
  let offset = 0;
  const all = [];
  while (true) {
    const response = await api(`/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }),
    });
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error("Unexpected Storage list response.");
    all.push(...page);
    if (page.length < 100) break;
    offset += page.length;
  }
  return all;
}
async function walk(prefix = "") {
  if (visited.has(prefix)) return;
  visited.add(prefix);
  const items = await listPrefix(prefix);
  for (const item of items) {
    const name = String(item.name || "");
    if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\\") || name.includes("\0")) {
      throw new Error("Unsafe object name returned by Storage; aborting backup.");
    }
    const objectPath = prefix ? `${prefix}/${name}` : name;
    if (item.id == null && item.metadata == null) {
      await walk(objectPath);
      continue;
    }
    const response = await api(`/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodeObjectPath(objectPath)}`);
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared && totalBytes + declared > maxBytes) throw new Error("Storage backup exceeded MAX_BACKUP_BYTES; no partial backup will be accepted.");
    const target = path.join(outputRoot, ...objectPath.split("/"));
    await mkdir(path.dirname(target), { recursive: true });
    const hash = createHash("sha256");
    let objectBytes = 0;
    const file = createWriteStream(target, { flags: "wx" });
    const meter = new TransformStream({
      transform(chunk, controller) {
        objectBytes += chunk.byteLength;
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) throw new Error("Storage backup exceeded MAX_BACKUP_BYTES; no partial backup will be accepted.");
        hash.update(chunk);
        controller.enqueue(chunk);
      },
    });
    await pipeline(response.body, meter, file);
    manifest.push({ path: objectPath, bytes: objectBytes, sha256: hash.digest("hex"), contentType: response.headers.get("content-type") || item.metadata?.mimetype || null });
    console.log(`Backed up ${objectPath} (${objectBytes} bytes)`);
  }
}
await mkdir(outputRoot, { recursive: true });
await walk();
await writeFile(path.join(outputRoot, "manifest.json"), JSON.stringify({ bucket, createdAt: new Date().toISOString(), objectCount: manifest.length, totalBytes, objects: manifest }, null, 2));
console.log(`Storage backup complete: ${manifest.length} objects, ${totalBytes} bytes.`);
