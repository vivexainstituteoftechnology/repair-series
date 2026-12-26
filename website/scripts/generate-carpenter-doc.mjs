/**
 * Generates D:\repair-series\docs\CARPENTER_CATALOGUE_UPGRADE.md
 * from carpenter-catalogue-proposal.json + carpenter-cloudinary-urls.json (if present).
 */
import fs from "node:fs";
import path from "node:path";

const proposal = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "scripts/carpenter-catalogue-proposal.json"), "utf8"),
);
const urlsPath = path.resolve(process.cwd(), "scripts/carpenter-cloudinary-urls.json");
const imageUrls = fs.existsSync(urlsPath) ? JSON.parse(fs.readFileSync(urlsPath, "utf8")) : {};

const scNameById = Object.fromEntries(proposal.serviceCategories.map((c) => [c.id, c.name]));

const lines = [];
lines.push("# Repair Series – Carpenter Services Complete Upgrade");
lines.push("");
lines.push(`> **Status:** Proposal & tooling ready — \`priceApprovalStatus: PENDING_ADMIN_REVIEW\` (live prices are **NOT** overwritten without explicit Admin approval).  `);
lines.push(`> **Generated:** ${proposal.generatedAt}  `);
lines.push(`> **Main Category:** \`${proposal.categoryName}\` (\`${proposal.categoryId}\`)  `);
lines.push(`> **Service Type:** \`${proposal.serviceType.name}\` (\`${proposal.serviceType.id}\`) — **Bug found:** currently \`Inactive\` in live Firestore; sync script restores it to \`Active\`.`);
lines.push("");
lines.push("## Summary Metrics");
lines.push("");
lines.push("| Metric | Count |");
lines.push("|---|---|");
lines.push(`| Existing Firestore Carpenter services audited | ${proposal.stats.existingServicesAudited} |`);
lines.push(`| Existing doc IDs accounted for (zero unmapped) | ${proposal.stats.existingServiceIdsAccountedFor} |`);
lines.push(`| Active canonical services (existing IDs preserved) | ${proposal.stats.activeCanonicalServices} |`);
lines.push(`| New UC-benchmarked services proposed (\`Inactive\` until price approval) | ${proposal.stats.newServicesProposed} |`);
lines.push(`| Duplicate / redundant docs safely deactivated (never deleted) | ${proposal.stats.duplicatesToDeactivate} |`);
lines.push(`| Total structured variations defined | ${proposal.stats.totalVariations} |`);
lines.push(`| Combo / package services | ${proposal.stats.comboPackages} |`);
lines.push(`| Carpenter spare parts proposed (\`additionalServices\`) | ${proposal.stats.sparePartsProposed} |`);
lines.push("");
lines.push("## 1. Updated 12-Subcategory Structure");
lines.push("");
lines.push("| Order | Subcategory | Existing Doc ID | Slug | Description | Image Key | Cloudinary URL |");
lines.push("|---:|---|---|---|---|---|---|");
for (const sc of proposal.serviceCategories) {
  const url = imageUrls[sc.imageKey]?.url || "*(pending upload)*";
  lines.push(
    `| ${sc.displayOrder} | **${sc.name}** | \`${sc.id}\` | \`${sc.slug}\` | ${sc.description} | \`${sc.imageKey}\` | ${url.startsWith("http") ? `[View](${url})` : url} |`,
  );
}
lines.push("");
lines.push("## 2. Complete Service Catalogue & Proposed Prices");
lines.push("");
lines.push("> **Pricing note:** Urban Company reference prices are from **Mumbai** (`urbancompany.com/mumbai-carpenters`, inspected live 2026-12-25). Repair Series proposed prices are adjusted slightly for Gurugram / Hyderabad / Aligarh competitiveness and **ALL** require manual Admin approval before passing `--include-proposed-prices`.");
lines.push("");

for (const sc of proposal.serviceCategories) {
  const scSvcs = proposal.services.filter((s) => s.serviceCategoryId === sc.id);
  lines.push(`### ${sc.displayOrder}. ${sc.name} (${scSvcs.length} services)`);
  lines.push("");
  for (const s of scSvcs) {
    const pkgTag = s.isPackage ? " · **PACKAGE**" : "";
    const newTag = s.createIfMissing ? " · **NEW (Inactive until price approval)**" : "";
    lines.push(`#### ${s.name}${pkgTag}${newTag}`);
    lines.push(`- **Doc ID:** \`${s.id}\` | **Slug:** \`${s.slug}\``);
    lines.push(`- **Existing Live:** ${s.createIfMissing ? "N/A (new)" : `\"${s.existingName}\" · ₹${s.existingPrice} · ${s.existingDuration} min`}`);
    lines.push(`- **Proposed Starting Price:** **₹${s.proposedPrice}** *(UC Mumbai benchmark: ${s.ucMumbaiBenchmark != null ? `₹${s.ucMumbaiBenchmark}` : "per variation"})* · **Approval:** \`PENDING_ADMIN_REVIEW\``);
    lines.push(`- **Normalized Duration:** **${s.duration} min** (15-min rolling slot aligned)`);
    lines.push(`- **Description:** ${s.description}`);
    lines.push(`- **Extras / Materials:** ${s.extraPoint}`);
    lines.push(`- **SEO Keywords:** ${s.searchKeywords.map((k) => `\`${k}\``).join(", ")}`);
    if (s.variations && s.variations.length > 0) {
      lines.push("");
      lines.push("| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |");
      lines.push("|---|---:|---:|---:|---|---|");
      for (const v of s.variations) {
        lines.push(`| **${v.title}** | ₹${v.ucMumbaiBenchmark} | **₹${v.proposedPrice}** | ${v.duration} min | ${v.description} | \`PENDING_ADMIN_REVIEW\` |`);
      }
    }
    lines.push("");
  }
}

lines.push("## 3. Duplicate / Redundant Services Safely Deactivated");
lines.push("");
lines.push("None of these documents are deleted — existing bookings referencing them remain intact. Each doc is marked `status: \"Inactive\"` with `replacedByServiceId` pointing to its canonical parent.");
lines.push("");
lines.push("| Deprecated Doc ID | Consolidated Into | Reason |");
lines.push("|---|---|---|");
for (const d of proposal.duplicateDeactivations) {
  lines.push(`| \`${d.id}\` | \`${d.consolidatedInto}\` | ${d.reason} |`);
}
lines.push("");
lines.push("## 4. Carpenter Spare Parts Catalogue (`additionalServices`)");
lines.push("");
lines.push("Category-locked to `xOqPsy43aHE7MdVAhwPv` so the Partner App's **Service & Spare Parts** modal shows Carpenter hardware instead of an empty list. All parts start `Inactive` until Admin approves pricing.");
lines.push("");
lines.push("| Doc ID | Part Title | Proposed Price (INR) | Description | Status |");
lines.push("|---|---|---:|---|---|");
for (const sp of proposal.spareParts) {
  lines.push(`| \`${sp.id}\` | **${sp.title}** | ₹${sp.proposedPrice} | ${sp.description} | \`PENDING_ADMIN_REVIEW\` |`);
}
lines.push("");
lines.push("## 5. Original Cloudinary Image Mapping");
lines.push("");
lines.push("All images are **100% original** AI-generated photorealistic home-service photographs (1:1 aspect ratio, consistent daylight & clean interiors, **zero** Urban Company hotlinking, **zero** watermarks/text).");
lines.push("");
lines.push("| Image Key | Dimensions | HTTP Check | Cloudinary Secure URL |");
lines.push("|---|---|---|---|");
for (const [key, meta] of Object.entries(imageUrls)) {
  lines.push(`| \`${key}\` | ${meta.width}×${meta.height} (${Math.round(meta.bytes / 1024)} KB) | HTTP ${meta.httpStatus} | ${meta.url} |`);
}
lines.push("");
lines.push("## 6. Reference Research Scope & Limitations");
lines.push("");
lines.push("- **Verified live:** `https://www.urbancompany.com/mumbai-carpenters` and `https://www.urbancompany.com/cart?city=city_mumbai_v2&category=carpenters_density` (redirects to `/mumbai-carpenters`), 12 subcategories, 74 cards, 10 combo builders, global spare-parts & 30-day warranty / ₹10,000 damage cover policies.");
lines.push("- **Card-only / locked steps:** Sequential combo builder Steps 2+ remain disabled until Step 1 is selected; their inner options mirror the standalone variation tables verified across Section 4. Unexpanded single-option cards (`Three/Four/Single Door Wardrobe`, `Cot`, `Standing Table`, `Soap Holder`, `Cloth Drying Rope`) had title, price, rating and duration verified directly from the main card.");
lines.push("");
lines.push("## 7. Admin Panel & Application Compatibility");
lines.push("");
lines.push("- **Admin Panel (`admin-panel/src/pages/ServicesPage.jsx` & `AppContext.jsx`):** Enhanced variation editor to support **`description`** and **`duration` (minutes)** alongside title, tagline, price, image, status and display order. Writes stay synced to both `variations/{id}` and embedded `services/{id}.variations[]`.");
lines.push("- **Customer Website & Customer App (`user-app1`):** Zero hardcoded catalogue data; both dynamically read Firestore `serviceTypes`, `serviceCategories`, `services` and `variations`.");
lines.push("- **Partner App (`partner-app`):** `ServiceAndSparePartsModal.tsx` and `POST /api/bookings/propose-changes` strictly filter replacement services and `additionalServices` spare parts by `categoryId: \"xOqPsy43aHE7MdVAhwPv\"`.");
lines.push("");
lines.push("## 8. How to Apply Changes Safely");
lines.push("");
lines.push("Run from `D:\\repair-series\\website`:");
lines.push("```powershell");
lines.push("# 1. Preview exact Firestore diff (zero writes)");
lines.push("node scripts/upgrade-carpenter-catalogue.mjs --dry-run");
lines.push("");
lines.push("# 2. Safe phase: activate Carpenter serviceType, rename/image 12 subcategories,");
lines.push("#    fix miscategorized services, normalize 15-min durations, SEO & original descriptions");
lines.push("#    (does NOT modify live prices)");
lines.push("node scripts/upgrade-carpenter-catalogue.mjs --apply-structure-and-images");
lines.push("");
lines.push("# 3. After Admin approves the variation & spare-part prices in this doc:");
lines.push("node scripts/upgrade-carpenter-catalogue.mjs --apply-all --include-proposed-prices");
lines.push("```");
lines.push("");

const outPath = path.resolve(process.cwd(), "../docs/CARPENTER_CATALOGUE_UPGRADE.md");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join("\n"), "utf8");
console.log(`Wrote ${outPath} (${lines.length} lines)`);
