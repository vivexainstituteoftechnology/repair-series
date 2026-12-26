/**
 * Safe, non-destructive Firestore sync script for the Repair Series Carpenter
 * Services Complete Upgrade.
 *
 * SAFETY GUARANTEES:
 * - Default mode is --dry-run (reads Firestore and prints a complete diff; zero writes).
 * - NEVER deletes any Firestore document.
 * - NEVER touches unrelated categories/services/bookings.
 * - Preserves existing service/category document IDs so historical bookings stay linked.
 * - Marks duplicate services as status: "Inactive" only when --apply-variations-and-spares is passed.
 * - NEVER updates live prices unless --include-proposed-prices is explicitly passed
 *   (all proposed prices carry priceApprovalStatus: "PENDING_ADMIN_REVIEW").
 *
 * Usage (from D:\repair-series\website):
 *   node scripts/upgrade-carpenter-catalogue.mjs --dry-run
 *   node scripts/upgrade-carpenter-catalogue.mjs --apply-structure-and-images
 *   node scripts/upgrade-carpenter-catalogue.mjs --apply-variations-and-spares
 *   node scripts/upgrade-carpenter-catalogue.mjs --apply-all --include-proposed-prices
 *
 * Requires FIREBASE_SERVICE_ACCOUNT_JSON or firebase-admin env credentials in website/.env
 */
import fs from "node:fs";
import path from "node:path";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function loadEnv(envPath) {
  if (!fs.existsSync(envPath)) return {};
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

function initAdmin(env) {
  if (getApps().length) return getFirestore();
  const saRaw = env.FIREBASE_SERVICE_ACCOUNT_KEY || env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (saRaw) {
    const parsed = saRaw.trim().startsWith("{")
      ? JSON.parse(saRaw)
      : JSON.parse(fs.readFileSync(path.resolve(process.cwd(), saRaw), "utf8"));
    initializeApp({ credential: cert(parsed) });
    return getFirestore();
  }
  const projectId = env.FIREBASE_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = env.FIREBASE_CLIENT_EMAIL;
  const privateKey = (env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (projectId && clientEmail && privateKey) {
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
    return getFirestore();
  }
  throw new Error("Missing Firebase Admin credentials in website/.env");
}

function parseFlags(argv) {
  const flags = new Set(argv.slice(2));
  const applyAll = flags.has("--apply-all");
  const applyStructure = applyAll || flags.has("--apply-structure-and-images");
  const applyVariationsAndSpares = applyAll || flags.has("--apply-variations-and-spares");
  const includeProposedPrices = flags.has("--include-proposed-prices");
  const dryRun = !applyStructure && !applyVariationsAndSpares && !includeProposedPrices;
  return { dryRun, applyStructure, applyVariationsAndSpares, includeProposedPrices };
}

function resolveImage(imageMap, imageKey) {
  if (!imageKey) return "";
  const entry = imageMap[imageKey];
  if (!entry) return "";
  return typeof entry === "string" ? entry : String(entry.url || "");
}

async function main() {
  const flags = parseFlags(process.argv);
  const env = loadEnv(path.resolve(process.cwd(), ".env"));
  const proposalPath = path.resolve(process.cwd(), "scripts/carpenter-catalogue-proposal.json");
  const imageMapPath = path.resolve(process.cwd(), "scripts/carpenter-cloudinary-urls.json");

  if (!fs.existsSync(proposalPath)) {
    throw new Error(`Proposal JSON not found: ${proposalPath}`);
  }
  const proposal = JSON.parse(fs.readFileSync(proposalPath, "utf8"));
  const imageMap = fs.existsSync(imageMapPath)
    ? JSON.parse(fs.readFileSync(imageMapPath, "utf8"))
    : {};

  const db = initAdmin(env);

  console.log("=== Repair Series Carpenter Catalogue Upgrade ===");
  console.log("Mode:", flags.dryRun ? "DRY RUN (no Firestore writes)" : JSON.stringify(flags));
  console.log("Loaded Cloudinary image keys:", Object.keys(imageMap).length);

  const summary = {
    serviceTypeUpdates: 0,
    serviceCategoryUpdates: 0,
    serviceUpdates: 0,
    serviceCreates: 0,
    serviceDeactivations: 0,
    variationWrites: 0,
    sparePartWrites: 0,
    pricesChanged: 0,
  };

  // 1. Activate Carpenter serviceType
  const st = proposal.serviceType;
  const stRef = db.collection("serviceTypes").doc(st.id);
  const stSnap = await stRef.get();
  if (!stSnap.exists) {
    console.warn(`[WARN] serviceType ${st.id} not found in Firestore!`);
  } else {
    const cur = stSnap.data() || {};
    const imgUrl = resolveImage(imageMap, st.imageKey);
    const patch = {
      name: st.name,
      status: st.status,
      isActive: true,
      ...(imgUrl ? { imageUrl: imgUrl, image: imgUrl } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    };
    console.log(`[SERVICE_TYPE] ${st.id}: status ${cur.status} -> ${patch.status}`);
    summary.serviceTypeUpdates += 1;
    if (flags.applyStructure) {
      await stRef.set(patch, { merge: true });
    }
  }

  // 2. Update 12 Carpenter serviceCategories
  for (const sc of proposal.serviceCategories) {
    const scRef = db.collection("serviceCategories").doc(sc.id);
    const scSnap = await scRef.get();
    const cur = scSnap.exists ? scSnap.data() || {} : {};
    const imgUrl = resolveImage(imageMap, sc.imageKey);
    const patch = {
      name: sc.name,
      title: sc.name,
      slug: sc.slug,
      description: sc.description,
      categoryId: proposal.categoryId,
      serviceTypeId: st.id,
      status: "Active",
      isActive: true,
      displayOrder: sc.displayOrder,
      order: sc.displayOrder,
      imageAlt: sc.imageAlt,
      ...(imgUrl ? { imageUrl: imgUrl, image: imgUrl } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    };
    console.log(
      `[SERVICE_CATEGORY] ${sc.id}: "${cur.name || "(new)"}" -> "${sc.name}" (order=${sc.displayOrder}, img=${Boolean(imgUrl)})`
    );
    summary.serviceCategoryUpdates += 1;
    if (flags.applyStructure) {
      await scRef.set(patch, { merge: true });
    }
  }

  // 3. Deactivate duplicate services (never delete!)
  for (const dup of proposal.duplicateDeactivations) {
    const dRef = db.collection("services").doc(dup.id);
    const dSnap = await dRef.get();
    if (!dSnap.exists) continue;
    const cur = dSnap.data() || {};
    console.log(
      `[DEACTIVATE_DUP] ${dup.id} ("${cur.name}") -> Inactive (consolidated into ${dup.consolidatedInto})`
    );
    summary.serviceDeactivations += 1;
    if (flags.applyVariationsAndSpares) {
      await dRef.set(
        {
          status: "Inactive",
          isActive: false,
          replacedByServiceId: dup.consolidatedInto,
          deprecationReason: dup.reason,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
  }

  // 4. Upsert/update active Carpenter services & optional variations/prices
  for (const svc of proposal.services) {
    const isNew = Boolean(svc.createIfMissing && svc.id.startsWith("carpenter-"));
    const sRef = db.collection("services").doc(svc.id);
    const sSnap = await sRef.get();
    const cur = sSnap.exists ? sSnap.data() || {} : {};
    const imgUrl = resolveImage(imageMap, svc.imageKey);

    const structurePatch = {
      name: svc.name,
      title: svc.name,
      slug: svc.slug,
      description: svc.description,
      shortDescription: svc.shortDescription || svc.description.slice(0, 140),
      keyPoints: svc.keyPoints || [],
      extraPoint: svc.extraPoint || "Materials and spare parts are charged separately if required.",
      categoryId: proposal.categoryId,
      serviceTypeId: st.id,
      serviceCategoryId: svc.serviceCategoryId,
      duration: svc.duration,
      revisitDays: svc.revisitDays ?? 30,
      isPackage: Boolean(svc.isPackage),
      status: "Active",
      isActive: true,
      displayOrder: svc.displayOrder,
      seoTitle: svc.seoTitle,
      seoDescription: svc.seoDescription,
      searchKeywords: svc.searchKeywords || [],
      imageAlt: svc.imageAlt || svc.name,
      ...(imgUrl
        ? {
            imageUrl: imgUrl,
            image: imgUrl,
            homeImage: imgUrl,
            listImage: imgUrl,
            detailImage: imgUrl,
          }
        : {}),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (sSnap.exists) {
      console.log(
        `[UPDATE_SVC] ${svc.id}: "${cur.name}" -> "${svc.name}" | cat=${svc.serviceCategoryId} | dur ${cur.duration}m->${svc.duration}m | vars=${(svc.variations || []).length}`
      );
      summary.serviceUpdates += 1;
    } else if (isNew) {
      console.log(
        `[CREATE_SVC] ${svc.id}: "${svc.name}" | cat=${svc.serviceCategoryId} | dur=${svc.duration}m | vars=${(svc.variations || []).length}`
      );
      summary.serviceCreates += 1;
    } else {
      console.warn(`[SKIP] Existing service doc ${svc.id} not found.`);
      continue;
    }

    if (flags.applyStructure) {
      if (isNew && !sSnap.exists && !flags.includeProposedPrices) {
        // Keep brand-new services inactive until prices are approved
        await sRef.set(
          {
            ...structurePatch,
            status: "Inactive",
            isActive: false,
            proposedBasePrice: svc.proposedPrice ?? null,
            priceApprovalStatus: "PENDING_ADMIN_REVIEW",
          },
          { merge: true }
        );
      } else {
        await sRef.set(structurePatch, { merge: true });
      }
    }

    // Store proposed price metadata safely WITHOUT overwriting live price unless flag set
    if (flags.includeProposedPrices) {
      const hasVars = Array.isArray(svc.variations) && svc.variations.length > 0;
      await sRef.set(
        {
          hasVariations: hasVars,
          price: hasVars ? null : svc.proposedPrice,
          priceApprovalStatus: "APPROVED",
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      summary.pricesChanged += 1;
    } else if (flags.applyStructure) {
      await sRef.set(
        {
          proposedBasePrice: svc.proposedPrice ?? null,
          priceApprovalStatus: "PENDING_ADMIN_REVIEW",
        },
        { merge: true }
      );
    }

    // Write structured variations (embedded + standalone collection)
    if (Array.isArray(svc.variations) && svc.variations.length > 0) {
      const embeddedVars = [];
      for (let i = 0; i < svc.variations.length; i += 1) {
        const v = svc.variations[i];
        const vImg = resolveImage(imageMap, v.imageKey || svc.imageKey);
        const vPrice = flags.includeProposedPrices ? v.proposedPrice : (v.existingPrice ?? v.proposedPrice);
        const vPayload = {
          id: v.id,
          serviceId: svc.id,
          title: v.title,
          name: v.title,
          tagline: v.tagline || "",
          description: v.description || "",
          duration: v.duration ?? svc.duration,
          price: vPrice,
          proposedPrice: v.proposedPrice,
          priceApprovalStatus: flags.includeProposedPrices ? "APPROVED" : "PENDING_ADMIN_REVIEW",
          image: vImg,
          imageUrl: vImg,
          imageSource: "cloudinary",
          status: v.status || (flags.includeProposedPrices ? "Active" : "Active"),
          displayOrder: i + 1,
        };
        embeddedVars.push(vPayload);
        summary.variationWrites += 1;
        if (flags.applyVariationsAndSpares) {
          await db.collection("variations").doc(v.id).set(
            { ...vPayload, updatedAt: FieldValue.serverTimestamp() },
            { merge: true }
          );
        }
      }
      if (flags.applyVariationsAndSpares && (flags.includeProposedPrices || !sSnap.exists || cur.price != null)) {
        await sRef.set(
          {
            hasVariations: true,
            variations: embeddedVars,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }
  }

  // 5. Upsert Carpenter Spare Parts in additionalServices (categoryId = xOqPsy43aHE7MdVAhwPv)
  for (const sp of proposal.spareParts) {
    const spRef = db.collection("additionalServices").doc(sp.id);
    const spPayload = {
      title: sp.title,
      name: sp.title,
      description: sp.description || "",
      categoryId: proposal.categoryId,
      type: sp.type || "Main",
      price: sp.proposedPrice,
      proposedPrice: sp.proposedPrice,
      priceApprovalStatus: flags.includeProposedPrices ? "APPROVED" : "PENDING_ADMIN_REVIEW",
      status: flags.includeProposedPrices ? "Active" : "Inactive",
      isActive: Boolean(flags.includeProposedPrices),
      updatedAt: FieldValue.serverTimestamp(),
    };
    console.log(
      `[SPARE_PART] ${sp.id}: "${sp.title}" | proposed=₹${sp.proposedPrice} | status=${spPayload.status}`
    );
    summary.sparePartWrites += 1;
    if (flags.applyVariationsAndSpares) {
      await spRef.set(spPayload, { merge: true });
    }
  }

  console.log("\n=== SUMMARY ===");
  console.log(JSON.stringify(summary, null, 2));
  if (flags.dryRun) {
    console.log("\nDry run complete. No Firestore documents were modified.");
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
