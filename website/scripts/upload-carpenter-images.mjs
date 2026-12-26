/**
 * Uploads approved original Carpenter service images to Cloudinary
 * using credentials from website/.env (NEVER prints secret values).
 *
 * Usage:
 *   node scripts/upload-carpenter-images.mjs <manifest.json> <output.json>
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function loadEnv(envPath) {
  const raw = fs.readFileSync(envPath, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function signParams(params, apiSecret) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(toSign + apiSecret).digest("hex");
}

async function uploadOne({ cloudName, apiKey, apiSecret }, filePath, folder, publicId) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing local file: ${filePath}`);
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = {
    folder,
    overwrite: "true",
    public_id: publicId,
    timestamp: String(timestamp),
  };
  const signature = signParams(paramsToSign, apiSecret);
  const fileBuffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";

  const form = new FormData();
  form.append("file", new Blob([fileBuffer], { type: mime }), path.basename(filePath));
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("public_id", publicId);
  form.append("overwrite", "true");
  form.append("signature", signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: form,
  });
  const json = await res.json();
  if (!res.ok || !json.secure_url) {
    throw new Error(`Cloudinary upload failed for ${publicId}: ${res.status} ${json?.error?.message || "unknown"}`);
  }
  return {
    publicId: json.public_id,
    url: json.secure_url,
    width: json.width,
    height: json.height,
    bytes: json.bytes,
    format: json.format,
  };
}

async function main() {
  const manifestPath = process.argv[2];
  const outputPath = process.argv[3];
  if (!manifestPath || !outputPath) {
    console.error("Usage: node scripts/upload-carpenter-images.mjs <manifest.json> <output.json>");
    process.exit(1);
  }
  const envPath = path.resolve(process.cwd(), ".env");
  const env = loadEnv(envPath);
  const cloudName = env.CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = env.CLOUDINARY_API_KEY || process.env.CLOUDINARY_API_KEY;
  const apiSecret = env.CLOUDINARY_API_SECRET || process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Missing CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET in website/.env");
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const results = {};
  for (const [key, entry] of Object.entries(manifest)) {
    const folder = entry.folder || "repair-series/carpenter";
    const publicId = entry.publicId || key;
    console.log(`Uploading ${key} -> ${folder}/${publicId} ...`);
    const uploaded = await uploadOne({ cloudName, apiKey, apiSecret }, entry.localPath, folder, publicId);
    // Verify HEAD 200
    const check = await fetch(uploaded.url, { method: "HEAD" });
    uploaded.httpStatus = check.status;
    console.log(`  OK (${uploaded.width}x${uploaded.height}, ${Math.round(uploaded.bytes / 1024)}KB, HTTP ${check.status})`);
    results[key] = uploaded;
  }

  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2), "utf8");
  console.log(`Saved ${Object.keys(results).length} Cloudinary URLs to ${outputPath}`);
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
