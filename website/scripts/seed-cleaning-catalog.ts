import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { FieldValue } from "firebase-admin/firestore";

loadEnv({ path: path.resolve(import.meta.dirname, "../.env") });

import { getAdminDb } from "../src/lib/firebase/admin";

const HOME_CLEANING_SERVICE_TYPE_ID = "p5ZZLhAyQV1hoTOw9hUM";
const CAT_KITCHEN_ID = "6Mq0Y85t6Y9s9BfVL1UW";
const CAT_BATHROOM_ID = "aFYzsmQpcF9nWK4DT0cb";
const CAT_FULL_HOME_ID = "qGz1PzeDfRld6E9rSxio";

const SC_MARBLE_ID = "oEHpeuchZhDUTxD7wk34";
const SC_KITCHEN_CHIMNEY_ID = "50BmC9ZzDOI1CtIPOSCr";
const SC_BATH_WEEKLY_ID = "NbgIfbBQ0uGVghR7x6Ks";
const SC_BATH_VALUE_ID = "2eKwn3ZMZ4W31CFk1PJp";
const SC_BATH_ONE_TIME_ID = "1JnqMWgZZbTkmZj0dxDh";
const SC_BATH_GROUT_ID = "IYYPprQVknuXoB2qs4OD";
const SC_BATH_MINI_ID = "GSqCG1Yop6zTSDXtXCca";

const ARTIFACT_DIR =
  "C:/Users/vivex/.gemini/antigravity/brain/1732c27e-6fe0-49d3-98f5-a85b901b7692";

const LOCAL_IMAGES: Record<string, string> = {
  kitchen_deep: path.join(ARTIFACT_DIR, "spotless_indian_modular_kitchen_1798441278691.jpg"),
  kitchen_chimney_stove: path.join(
    ARTIFACT_DIR,
    "clean_indian_kitchen_chimney_stove_1798441283305.jpg",
  ),
  kitchen_cabinets: path.join(ARTIFACT_DIR, "clean_modular_kitchen_cabinets_1798441278646.jpg"),
  kitchen_appliances: path.join(ARTIFACT_DIR, "clean_fridge_microwave_kitchen_1798441280489.jpg"),
  kitchen_fan_window: path.join(
    ARTIFACT_DIR,
    "clean_indian_kitchen_fans_window_1798441295645.jpg",
  ),
  marble_polishing: path.join(ARTIFACT_DIR, "marble_polishing_indian_home_1798441286235.jpg"),
  bathroom_clean: path.join(ARTIFACT_DIR, "deep_cleaned_indian_bathroom_1798441291381.jpg"),
  bathroom_grout: path.join(ARTIFACT_DIR, "fresh_grout_bathroom_floor_1798441287634.jpg"),
};

function slugify(input: string): string {
  return String(input || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function snapDuration15(mins: number): number {
  if (!Number.isFinite(mins) || mins <= 0) return 60;
  return Math.min(480, Math.max(15, Math.round(mins / 15) * 15));
}

async function uploadToCloudinary(localPath: string, publicId: string): Promise<string> {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Missing Cloudinary credentials in website/.env");
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "repair-series/catalog/home-cleaning";
  const signParams = `folder=${folder}&overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash("sha1").update(signParams).digest("hex");

  const buffer = fs.readFileSync(localPath);
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: "image/jpeg" }), `${publicId}.jpg`);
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
  const json = (await res.json().catch(() => ({}))) as {
    secure_url?: string;
    error?: { message?: string };
  };
  if (!res.ok || !json.secure_url) {
    throw new Error(`Cloudinary upload failed for ${publicId}: ${json.error?.message || res.status}`);
  }
  return json.secure_url;
}

type VariationSeed = {
  id: string;
  title: string;
  price: number;
  originalPrice?: number | null;
  duration: number;
  imageKey: keyof typeof LOCAL_IMAGES;
  description?: string;
};

type ServiceSeed = {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  serviceCategoryId: string;
  serviceCategoryName: string;
  description: string;
  duration: number;
  price?: number;
  originalPrice?: number | null;
  hasVariations: boolean;
  variations?: VariationSeed[];
  imageKey: keyof typeof LOCAL_IMAGES;
  keyPoints: string[];
  processSteps: Array<{ title: string; description: string; image: null }>;
  displayOrder: number;
};

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function writeCsv(filePath: string, headers: string[], rows: Array<Record<string, unknown>>) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(headers.map((h) => csvEscape(r[h])).join(","));
  }
  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

async function ensureServiceCategory(
  db: FirebaseFirestore.Firestore,
  categoryId: string,
  name: string,
  displayOrder: number,
  imageUrl: string,
): Promise<string> {
  const existing = await db
    .collection("serviceCategories")
    .where("categoryId", "==", categoryId)
    .get();
  const match = existing.docs.find(
    (d) =>
      String(d.data().name || d.data().title || "")
        .trim()
        .toLowerCase() === name.trim().toLowerCase(),
  );
  if (match) return match.id;
  const ref = db.collection("serviceCategories").doc(`sc-${slugify(name)}-${categoryId.slice(0, 6).toLowerCase()}`);
  await ref.set(
    {
      name,
      title: name,
      slug: slugify(name),
      categoryId,
      serviceTypeId: HOME_CLEANING_SERVICE_TYPE_ID,
      imageUrl,
      image: imageUrl,
      displayOrder,
      status: "Active",
      isActive: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  return ref.id;
}

async function main() {
  const db = getAdminDb();

  console.log("1) Uploading 8 clean images to Cloudinary...");
  const imageUrls = {} as Record<keyof typeof LOCAL_IMAGES, string>;
  for (const [key, localPath] of Object.entries(LOCAL_IMAGES)) {
    if (!fs.existsSync(localPath)) {
      throw new Error(`Missing local image file: ${localPath}`);
    }
    const url = await uploadToCloudinary(localPath, key);
    imageUrls[key as keyof typeof LOCAL_IMAGES] = url;
    console.log(`   uploaded ${key} -> ${url}`);
  }

  console.log("2) Ensuring Kitchen Cleaning subcategories...");
  const scKitchenValue = await ensureServiceCategory(
    db,
    CAT_KITCHEN_ID,
    "Value packs",
    1,
    imageUrls.kitchen_chimney_stove,
  );
  const scKitchenComplete = await ensureServiceCategory(
    db,
    CAT_KITCHEN_ID,
    "Complete kitchen cleaning",
    3,
    imageUrls.kitchen_deep,
  );
  const scKitchenAppliance = await ensureServiceCategory(
    db,
    CAT_KITCHEN_ID,
    "Appliance cleaning",
    4,
    imageUrls.kitchen_appliances,
  );
  const scKitchenCabinets = await ensureServiceCategory(
    db,
    CAT_KITCHEN_ID,
    "Cabinets & tiles",
    5,
    imageUrls.kitchen_cabinets,
  );
  const scKitchenMini = await ensureServiceCategory(
    db,
    CAT_KITCHEN_ID,
    "Mini services",
    6,
    imageUrls.kitchen_fan_window,
  );

  // Update category thumbnails if missing or third-party hotlinked
  await Promise.all([
    db.doc(`categories/${CAT_KITCHEN_ID}`).set(
      { imageUrl: imageUrls.kitchen_deep, image: imageUrls.kitchen_deep, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    ),
    db.doc(`categories/${CAT_BATHROOM_ID}`).set(
      { imageUrl: imageUrls.bathroom_clean, image: imageUrls.bathroom_clean, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    ),
    db.doc(`serviceCategories/${SC_MARBLE_ID}`).set(
      { imageUrl: imageUrls.marble_polishing, image: imageUrls.marble_polishing, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    ),
  ]);

  // ── CATALOG DEFINITIONS (Delhi NCR UC benchmark, 15-min snapped durations 15–480) ──
  const kitchenServices: ServiceSeed[] = [
    {
      id: "hc-kitchen-regular-chimney-stove",
      name: "Regular chimney & stove cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenValue,
      serviceCategoryName: "Value packs",
      description:
        "Complete steam-assisted cleaning of kitchen chimney exterior, mesh/baffle filters, gas stovetop, and burners. Excludes motor servicing, repair, and auto-clean internal servicing.",
      duration: snapDuration15(85),
      hasVariations: true,
      imageKey: "kitchen_chimney_stove",
      keyPoints: [
        "Chimney exterior, mesh & filter steam degreasing",
        "Stovetop, knobs & burner pore deep cleaning",
        "Professional food-safe degreasers & equipment included",
        "Customer provides water & electricity connection",
        "Excludes motor repair & internal auto-flap chimney servicing",
      ],
      processSteps: [
        { title: "Filter removal & soak", description: "Detach chimney filters and loosen baked-on grease.", image: null },
        { title: "Steam & degreaser scrub", description: "Deep-clean filters, hood exterior, stovetop, and burners.", image: null },
        { title: "Reassembly & wipe", description: "Refit dry filters, polish surfaces, and wipe surrounding slab.", image: null },
      ],
      displayOrder: 1,
      variations: [
        { id: "kcs-push-1x", title: "Push button chimney (1 service)", price: 548, duration: 90, imageKey: "kitchen_chimney_stove" },
        { id: "kcs-touch-1x", title: "Touch panel chimney (1 service)", price: 598, duration: 90, imageKey: "kitchen_chimney_stove" },
        { id: "kcs-push-2x", title: "Push button (2 services / 6 mo)", price: 986, originalPrice: 1096, duration: 90, imageKey: "kitchen_chimney_stove" },
        { id: "kcs-touch-2x", title: "Touch panel (2 services / 6 mo)", price: 1076, originalPrice: 1196, duration: 90, imageKey: "kitchen_chimney_stove" },
      ],
    },
    {
      id: "hc-kitchen-fan-window",
      name: "Kitchen fan & window cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenValue,
      serviceCategoryName: "Value packs",
      description:
        "Deep degreasing and stain removal for kitchen ceiling fan, exhaust fan blades/housing, and sliding mesh windows using professional cleaning agents.",
      duration: 60,
      price: 499,
      originalPrice: 577,
      hasVariations: false,
      imageKey: "kitchen_fan_window",
      keyPoints: [
        "Covers 1 ceiling fan, 1 exhaust fan & kitchen windows",
        "Removes sticky oil, soot, dust & hard-to-reach grease",
        "Customer provides water, ladder & power outlet",
      ],
      processSteps: [
        { title: "Dry dusting", description: "Remove loose dust and cobwebs around fans and window tracks.", image: null },
        { title: "Degreasing wash", description: "Steam and scrub fan blades, exhaust grill, and mesh panes.", image: null },
        { title: "Microfiber finish", description: "Dry wipe all surfaces for a streak-free finish.", image: null },
      ],
      displayOrder: 2,
    },
    {
      id: "hc-kitchen-cabinets-tiles-sink",
      name: "Cabinets, tiles & sink cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenValue,
      serviceCategoryName: "Value packs",
      description:
        "Steam deep cleaning for modular kitchen cabinets, pull-out trolleys, backsplash tiles, granite slab, and stainless steel sink.",
      duration: 105,
      hasVariations: true,
      imageKey: "kitchen_cabinets",
      keyPoints: [
        "Grease & oil removal from tiles, slab, sink & taps",
        "Steam machine & eco-safe degreasers included",
        "Empty interior shelves before arrival for full interior clean",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Surface preparation", description: "Protect appliances and apply degreaser to oily tiles and doors.", image: null },
        { title: "Steam degreasing", description: "Steam and scrub cabinets, trolleys, backsplash grout, and sink.", image: null },
        { title: "Sanitize & dry wipe", description: "Polish hardware, faucets, and countertops dry.", image: null },
      ],
      displayOrder: 3,
      variations: [
        { id: "kcts-ext", title: "Cabinet exterior only", price: 649, duration: 90, imageKey: "kitchen_cabinets" },
        { id: "kcts-both", title: "Cabinet exterior & interior", price: 1499, duration: 150, imageKey: "kitchen_cabinets" },
      ],
    },
    {
      id: "hc-kitchen-regular-chimney",
      name: "Regular chimney cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: SC_KITCHEN_CHIMNEY_ID,
      serviceCategoryName: "Chimney Cleaning",
      description:
        "Focused exterior hood, baffle/mesh filter, and oil-tray steam cleaning for push-button and touch-panel chimneys. Excludes motor cleaning and repair.",
      duration: 45,
      hasVariations: true,
      imageKey: "kitchen_chimney_stove",
      keyPoints: [
        "Deep degreasing of chimney exterior, mesh & baffle filters",
        "Steam machine & chimney-safe cleaners included",
        "Excludes motor repair & automatic flap disassembly",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Filter removal", description: "Carefully remove filters and oil collector tray.", image: null },
        { title: "Filter deep clean", description: "Soak, scrub, and steam-wash stubborn oil deposits.", image: null },
        { title: "Hood exterior & refit", description: "Degrease body exterior and reinstall dry filters.", image: null },
      ],
      displayOrder: 4,
      variations: [
        { id: "kc-push", title: "Push button chimney", price: 399, duration: 45, imageKey: "kitchen_chimney_stove" },
        { id: "kc-touch", title: "Touch panel chimney", price: 459, duration: 60, imageKey: "kitchen_chimney_stove" },
      ],
    },
    {
      id: "QuJCQY2iw7Q5cOhMn5AV", // Reuse existing doc ID — zero duplicate!
      name: "Complete kitchen cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenComplete,
      serviceCategoryName: "Complete kitchen cleaning",
      description:
        "Full end-to-end kitchen deep cleaning covering cabinets/trolleys, backsplash tiles, slab, sink, floor scrubbing, and gas stove exterior using steam machines.",
      duration: 150,
      hasVariations: true,
      imageKey: "kitchen_deep",
      keyPoints: [
        "Deep cleaning of tiles, granite slab, sink, stove & floor",
        "Steam machine & professional grease-cutting agents included",
        "Optional chimney & appliance add-ons available",
        "Please empty cabinets beforehand for interior cleaning",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Degreaser pre-treatment", description: "Loosen sticky oil layers across backsplash, slab, and shutters.", image: null },
        { title: "Steam deep clean", description: "Clean cabinets, sink, stove, window edges, and floor corners.", image: null },
        { title: "Sanitize & buff", description: "Wipe dry and perform final quality inspection with customer.", image: null },
      ],
      displayOrder: 5,
      variations: [
        { id: "kcc-ext", title: "Cabinet exterior only", price: 999, duration: 150, imageKey: "kitchen_deep" },
        { id: "kcc-both", title: "Cabinet exterior & interior", price: 2099, duration: 210, imageKey: "kitchen_deep" },
        { id: "kcc-ext-2x", title: "Cabinet exterior only (2 visits / 6 mo)", price: 1558, originalPrice: 1998, duration: 150, imageKey: "kitchen_deep" },
        { id: "kcc-both-2x", title: "Cabinet exterior & interior (2 visits / 6 mo)", price: 3274, originalPrice: 4198, duration: 210, imageKey: "kitchen_deep" },
      ],
    },
    {
      id: "hc-kitchen-complete-disinfection",
      name: "Complete kitchen cleaning with disinfection",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenComplete,
      serviceCategoryName: "Complete kitchen cleaning",
      description:
        "Complete steam kitchen deep cleaning paired with food-safe antibacterial disinfection of high-touch handles, slabs, sink, and storage surfaces.",
      duration: 165,
      hasVariations: true,
      imageKey: "kitchen_deep",
      keyPoints: [
        "All Complete Kitchen deep-clean inclusions with steam machine",
        "Hospital-grade food-safe disinfection of high-touch surfaces",
        "Ideal for homes with kids, elderly members, or pets",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Degreasing scrub", description: "Cut oil and grime from tiles, counters, cabinets, and sink.", image: null },
        { title: "Steam sanitize", description: "High-temperature steam treatment across surfaces and corners.", image: null },
        { title: "Disinfection wipe", description: "Apply approved disinfectant on knobs, handles, and worktops.", image: null },
      ],
      displayOrder: 6,
      variations: [
        { id: "kcd-ext", title: "Cabinet exterior only + disinfection", price: 1159, duration: 165, imageKey: "kitchen_deep" },
        { id: "kcd-both", title: "Cabinet exterior & interior + disinfection", price: 2499, duration: 240, imageKey: "kitchen_deep" },
      ],
    },
    {
      id: "hc-kitchen-fridge-cleaning",
      name: "Fridge cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenAppliance,
      serviceCategoryName: "Appliance cleaning",
      description:
        "Hygienic deep cleaning of refrigerator interior shelves, vegetable trays, rubber gaskets, and exterior body to eliminate food spills, stains, and odours.",
      duration: 45,
      hasVariations: true,
      imageKey: "kitchen_appliances",
      keyPoints: [
        "Removal, wash & drying of shelves and door racks",
        "Steam exterior wipe & gasket mould removal",
        "Food-safe odour-neutralizing cleaning agents included",
        "Defrost/empty fridge prior to partner arrival",
      ],
      processSteps: [
        { title: "Tray removal", description: "Remove racks, trays, and bins safely.", image: null },
        { title: "Interior sanitization", description: "Wash shelves, gaskets, and inner walls to clear spills.", image: null },
        { title: "Exterior polish & refit", description: "Clean outside doors, dry completely, and place shelves back.", image: null },
      ],
      displayOrder: 7,
      variations: [
        { id: "kf-single", title: "Single door fridge", price: 399, duration: 30, imageKey: "kitchen_appliances" },
        { id: "kf-double", title: "Double door fridge", price: 549, duration: 45, imageKey: "kitchen_appliances" },
        { id: "kf-sbs", title: "Side-by-side / Triple door fridge", price: 799, duration: 60, imageKey: "kitchen_appliances" },
      ],
    },
    {
      id: "hc-kitchen-microwave-cleaning",
      name: "Microwave cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenAppliance,
      serviceCategoryName: "Appliance cleaning",
      description:
        "Interior and exterior degreasing of microwave cavity, turntable glass plate, door seal, and back panel to remove burnt splashes and odours.",
      duration: 15,
      price: 199,
      hasVariations: false,
      imageKey: "kitchen_appliances",
      keyPoints: [
        "Burnt stain & odour removal inside cavity",
        "Turntable & roller ring deep wash",
        "Grease-free exterior & dry back-panel clean",
      ],
      processSteps: [
        { title: "Loosen residue", description: "Safe spray softens dried splatters inside cavity.", image: null },
        { title: "Plate & cavity wash", description: "Clean interior walls, ceiling, door seal, and glass tray.", image: null },
        { title: "Exterior finish", description: "Dry wipe keypad, handle, and outer body.", image: null },
      ],
      displayOrder: 8,
    },
    {
      id: "hc-kitchen-gas-stove-cleaning",
      name: "Gas stove cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenAppliance,
      serviceCategoryName: "Appliance cleaning",
      description:
        "Steam cleaning of gas stovetop glass/steel surface, brass burners, pan supports, and control knobs with burner pore unclogging.",
      duration: 30,
      hasVariations: true,
      imageKey: "kitchen_chimney_stove",
      keyPoints: [
        "Burner pore cleaning for even blue flame",
        "Degreasing of knobs, drip trays & pan supports",
        "Scratch-safe cleaning for toughened glass hobs",
      ],
      processSteps: [
        { title: "Disassemble burners", description: "Lift pan supports and burner caps safely.", image: null },
        { title: "Degrease & unclog", description: "Scrub burnt grease and clear burner holes.", image: null },
        { title: "Buff & reassemble", description: "Dry wipe glass top and test alignment.", image: null },
      ],
      displayOrder: 9,
      variations: [
        { id: "kgs-2", title: "2 burner stove", price: 99, duration: 15, imageKey: "kitchen_chimney_stove" },
        { id: "kgs-3", title: "3 burner stove", price: 149, duration: 30, imageKey: "kitchen_chimney_stove" },
        { id: "kgs-4", title: "4+ burner stove / hob", price: 199, duration: 30, imageKey: "kitchen_chimney_stove" },
      ],
    },
    {
      id: "hc-kitchen-appliance-package",
      name: "Appliance cleaning package",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenAppliance,
      serviceCategoryName: "Appliance cleaning",
      description:
        "Value combo covering chimney cleaning, fridge cleaning, gas stove cleaning, and microwave cleaning in a single visit.",
      duration: 120,
      hasVariations: true,
      imageKey: "kitchen_appliances",
      keyPoints: [
        "Includes Chimney + Fridge + Gas Stove + Microwave cleaning",
        "Steam equipment & food-safe cleaners included",
        "Single-visit convenience with package savings",
      ],
      processSteps: [
        { title: "Chimney & stove", description: "Degrease chimney filters/hood, stovetop, and burners.", image: null },
        { title: "Fridge & microwave", description: "Sanitize interior trays, seals, and microwave cavity.", image: null },
        { title: "Final polish", description: "Dry wipe all stainless steel/glass exteriors.", image: null },
      ],
      displayOrder: 10,
      variations: [
        { id: "kap-single", title: "With single door fridge", price: 1096, duration: 120, imageKey: "kitchen_appliances" },
        { id: "kap-double", title: "With double door fridge", price: 1246, duration: 135, imageKey: "kitchen_appliances" },
        { id: "kap-sbs", title: "With side-by-side fridge", price: 1496, duration: 150, imageKey: "kitchen_appliances" },
      ],
    },
    {
      id: "hc-kitchen-air-fryer",
      name: "Air fryer cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenAppliance,
      serviceCategoryName: "Appliance cleaning",
      description:
        "Interior oil-stain & odour removal, crisper basket/tray wash, and exterior wiping for countertop air fryers.",
      duration: 30,
      price: 199,
      hasVariations: false,
      imageKey: "kitchen_appliances",
      keyPoints: [
        "Basket & crisper tray grease wash",
        "Interior odour removal & exterior polish",
        "Electrical heating element kept dry & safe",
      ],
      processSteps: [
        { title: "Basket soak", description: "Degrease removable tray and crisper plate.", image: null },
        { title: "Cavity wipe", description: "Carefully remove oil residue away from coil.", image: null },
        { title: "Dry & reassemble", description: "Dry thoroughly and polish outside housing.", image: null },
      ],
      displayOrder: 11,
    },
    {
      id: "hc-kitchen-otg-cleaning",
      name: "OTG cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenAppliance,
      serviceCategoryName: "Appliance cleaning",
      description:
        "Deep degreasing of OTG interior crumbs, grease splatters, trays/racks, glass door, exterior, and back panel.",
      duration: snapDuration15(50),
      price: 399,
      hasVariations: false,
      imageKey: "kitchen_appliances",
      keyPoints: [
        "Removes baked grease, crumbs & burnt stains",
        "Wire rack & baking tray washing included",
        "Door glass & exterior panel degreasing",
      ],
      processSteps: [
        { title: "Accessory removal", description: "Detach racks and crumb tray for soaking.", image: null },
        { title: "Interior degreasing", description: "Scrub cavity walls and glass door safely.", image: null },
        { title: "Exterior wipe & refit", description: "Clean back/outer panels and reinstall trays.", image: null },
      ],
      displayOrder: 12,
    },
    {
      id: "hc-kitchen-sandwich-maker",
      name: "Sandwich maker / griller cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenAppliance,
      serviceCategoryName: "Appliance cleaning",
      description:
        "Non-scratch cleaning of grill plates, burnt cheese/grease buildup, hinges, corners, and exterior shell.",
      duration: 15,
      price: 99,
      hasVariations: false,
      imageKey: "kitchen_appliances",
      keyPoints: [
        "Safe non-abrasive plate cleaning",
        "Hinge & corner grease removal",
        "Dry wipe & ready-to-use finish",
      ],
      processSteps: [
        { title: "Plate softening", description: "Loosen burnt crumbs and melted oil residue.", image: null },
        { title: "Groove detailing", description: "Clean ridges, hinges, and edges carefully.", image: null },
        { title: "Dry polish", description: "Wipe outer lid dry and inspect.", image: null },
      ],
      displayOrder: 13,
    },
    {
      id: "hc-kitchen-tiles-slabs",
      name: "Tiles & slabs cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenCabinets,
      serviceCategoryName: "Cabinets & tiles",
      description:
        "Steam degreasing of kitchen wall backsplash tiles, grout lines, and granite cooking slabs.",
      duration: 45,
      price: 299,
      hasVariations: false,
      imageKey: "kitchen_cabinets",
      keyPoints: [
        "Oil & turmeric stain loosening with steam machine",
        "Detail brushing of tile grout joints",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Pre-spray", description: "Apply grease-cutter over tiles and slab.", image: null },
        { title: "Steam & grout scrub", description: "Brush joints and lift stubborn cooking splatter.", image: null },
        { title: "Wipe dry", description: "Leave granite slab shiny and dry.", image: null },
      ],
      displayOrder: 14,
    },
    {
      id: "hc-kitchen-cabinets-trolleys",
      name: "Cabinets / trolleys cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenCabinets,
      serviceCategoryName: "Cabinets & tiles",
      description:
        "Grease and dust removal for modular kitchen cabinets, shutters, handles, and stainless-steel pull-out trolleys.",
      duration: 60,
      hasVariations: true,
      imageKey: "kitchen_cabinets",
      keyPoints: [
        "Steam degreasing for oil-coated shutters & handles",
        "Inside shelves & steel baskets cleaned in interior option",
        "Please empty cabinets beforehand for interior service",
      ],
      processSteps: [
        { title: "Dust & pre-treat", description: "Apply laminate-safe degreaser on cabinet surfaces.", image: null },
        { title: "Deep scrub & steam", description: "Clean shutters, corners, channels, and trolleys.", image: null },
        { title: "Microfiber dry wipe", description: "Ensure spotless grease-free finish.", image: null },
      ],
      displayOrder: 15,
      variations: [
        { id: "kct-ext", title: "Exterior cleaning only", price: 299, duration: 45, imageKey: "kitchen_cabinets" },
        { id: "kct-both", title: "Interior & exterior cleaning", price: 1199, duration: 120, imageKey: "kitchen_cabinets" },
      ],
    },
    {
      id: "hc-kitchen-ceiling-fan",
      name: "Ceiling fan cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenMini,
      serviceCategoryName: "Mini services",
      description: "Dusting, grease stain removal, and damp microfiber wipe for 1 kitchen ceiling fan.",
      duration: 15,
      price: 99,
      hasVariations: false,
      imageKey: "kitchen_fan_window",
      keyPoints: ["Covers 1 ceiling fan", "Removes oil dust buildup on blades & motor canopy"],
      processSteps: [
        { title: "Dry dust", description: "Brush off loose dust and cobwebs.", image: null },
        { title: "Wet degrease", description: "Lift sticky kitchen grease with safe cleaner.", image: null },
        { title: "Dry wipe", description: "Buff blades dry.", image: null },
      ],
      displayOrder: 16,
    },
    {
      id: "hc-kitchen-exhaust-fan",
      name: "Exhaust fan cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenMini,
      serviceCategoryName: "Mini services",
      description: "Oil-grease removal and cleaning of 1 kitchen exhaust fan blades, louvers, and frame.",
      duration: snapDuration15(20),
      price: 99,
      hasVariations: false,
      imageKey: "kitchen_fan_window",
      keyPoints: ["Covers 1 exhaust fan", "Deep degreasing of blades & front guard"],
      processSteps: [
        { title: "Cover & dust", description: "Protect motor and clear loose lint.", image: null },
        { title: "Degrease blades", description: "Clean sticky oil film from blades and frame.", image: null },
        { title: "Final wipe", description: "Dry wipe for smooth airflow.", image: null },
      ],
      displayOrder: 17,
    },
    {
      id: "hc-kitchen-sink-undersink",
      name: "Sink & under-sink cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenMini,
      serviceCategoryName: "Mini services",
      description: "Deep cleaning and descaling of kitchen sink bowl, chrome faucet, drain collar, and under-sink cabinet floor.",
      duration: snapDuration15(20),
      price: 129,
      hasVariations: false,
      imageKey: "kitchen_deep",
      keyPoints: ["Sink bowl, tap, drain mesh & under-sink area covered", "Hard-water mark & odour reduction"],
      processSteps: [
        { title: "Descaling", description: "Apply tap-safe descaler around faucet and basin.", image: null },
        { title: "Scrub & clear", description: "Scrub basin and under-sink space.", image: null },
        { title: "Rinse & dry", description: "Leave sink gleaming and dry.", image: null },
      ],
      displayOrder: 18,
    },
    {
      id: "hc-kitchen-window-cleaning",
      name: "Kitchen window cleaning",
      categoryId: CAT_KITCHEN_ID,
      categoryName: "Kitchen Cleaning",
      serviceCategoryId: scKitchenMini,
      serviceCategoryName: "Mini services",
      description: "Steam & brush cleaning for oil-coated kitchen glass panes, wire mesh, and sliding tracks.",
      duration: 30,
      price: 399,
      hasVariations: false,
      imageKey: "kitchen_fan_window",
      keyPoints: ["Window mesh, glass & sliding channels included", "Removes tough kitchen soot & grease"],
      processSteps: [
        { title: "Track vacuum/dust", description: "Clear debris from channels and frames.", image: null },
        { title: "Steam mesh wash", description: "Degrease mesh screen and glass panes.", image: null },
        { title: "Streak-free wipe", description: "Polish panes dry.", image: null },
      ],
      displayOrder: 19,
    },
  ];

  // Marble Polishing — reuse exact existing service IDs & serviceCategory under Full Home/By Room cleaning
  const marbleServices: ServiceSeed[] = [
    {
      id: "YgwPudw03wkXNqGaeQB0", // existing Light marble polishing- By room
      name: "Maintenance marble polishing - By room",
      categoryId: CAT_FULL_HOME_ID,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_MARBLE_ID,
      serviceCategoryName: "Marble polishing",
      description:
        "Routine single-disc buffing and crystallization to restore everyday marble shine lasting 4–6 months. Best for dull floors without deep scratches.",
      duration: 120,
      hasVariations: true,
      imageKey: "marble_polishing",
      keyPoints: [
        "Restores smooth glossy sheen lasting 4–6 months",
        "Single-disc buffing machine & marble chemicals included",
        "Best for regular upkeep (not deep scratch/leveling grinding)",
        "Move light furniture beforehand; water & power required",
      ],
      processSteps: [
        { title: "Deep scrub wash", description: "Clean floor surface to strip dust, oils, and dull residue.", image: null },
        { title: "Machine buffing", description: "Polish marble using fine pads and gloss compound.", image: null },
        { title: "Neutralize & finish", description: "Remove slurry and buff to a clean reflective shine.", image: null },
      ],
      displayOrder: 1,
      variations: [
        { id: "mpr-kitchen", title: "Kitchen (80–200 sq.ft)", price: 1000, duration: 90, imageKey: "marble_polishing" },
        { id: "mpr-bedroom", title: "Bedroom (100–150 sq.ft)", price: 1440, duration: 105, imageKey: "marble_polishing" },
        { id: "mpr-living", title: "Living + dining room (~200 sq.ft)", price: 2400, duration: 120, imageKey: "marble_polishing" },
      ],
    },
    {
      id: "oMXf21vjRaKhWh5Z2jVD", // existing Light marble polishing- By house size
      name: "Maintenance marble polishing - By house size",
      categoryId: CAT_FULL_HOME_ID,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_MARBLE_ID,
      serviceCategoryName: "Marble polishing",
      description:
        "Whole-home maintenance marble polishing restoring uniform gloss across all rooms lasting 4–6 months. Larger homes (3–5 BHK) typically require 10–12 hrs on-site (may span 1–2 visits).",
      duration: 465,
      hasVariations: true,
      imageKey: "marble_polishing",
      keyPoints: [
        "Uniform glossy finish lasting 4–6 months",
        "Heavy-duty buffing machines & Italian/Indian marble polish included",
        "Large homes (3–5 BHK) may require 10–12 hrs across 1–2 days",
        "Customer provides electricity & water supply",
      ],
      processSteps: [
        { title: "Inspection & prep", description: "Check stone type, joints, and mask skirting edges.", image: null },
        { title: "Floor scrubbing", description: "Machine wash to remove trapped grime and wax.", image: null },
        { title: "Polish & buff", description: "Multi-pass crystallization buffing for even sheen.", image: null },
      ],
      displayOrder: 2,
      variations: [
        { id: "mph-1bhk", title: "1 BHK (450–500 sq.ft)", price: 5460, duration: 300, imageKey: "marble_polishing" },
        { id: "mph-2bhk", title: "2 BHK (750–800 sq.ft)", price: 9240, duration: 465, imageKey: "marble_polishing" },
        { id: "mph-3bhk", title: "3 BHK (1150–1200 sq.ft)", price: 13860, duration: 480, imageKey: "marble_polishing" },
        { id: "mph-4bhk", title: "4 BHK (1400–1500 sq.ft)", price: 16800, duration: 480, imageKey: "marble_polishing" },
        { id: "mph-5bhk", title: "5 BHK (2000–2200 sq.ft)", price: 21000, duration: 480, imageKey: "marble_polishing" },
      ],
    },
    {
      id: "3h0DXCw7sqgKiRApPdUI", // existing Intense marble polishing- By house size
      name: "Diamond grinding & polishing - By house size",
      categoryId: CAT_FULL_HOME_ID,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_MARBLE_ID,
      serviceCategoryName: "Marble polishing",
      description:
        "Multi-stage diamond pad grinding and mirror polishing to remove deep scratches, etching, and tough stains with shine lasting 15–18 months. Typical on-site work spans 11–12+ hrs (multi-day schedule for larger apartments).",
      duration: 480,
      hasVariations: true,
      imageKey: "marble_polishing",
      keyPoints: [
        "Removes deep scratches, lippage & stubborn stains",
        "Mirror-like Italian marble gloss lasting 15–18 months",
        "Multi-stage diamond resin pads & machinery included",
        "On-site execution typically takes 11–12+ hrs (may span 2 days)",
        "Material/grout epoxy repair billed additionally after inspection if needed",
      ],
      processSteps: [
        { title: "Surface inspection", description: "Assess marble type, cracks, and scratch depth.", image: null },
        { title: "Multi-grit diamond grinding", description: "Progressive wet grinding removes scratches and uneven joints.", image: null },
        { title: "Mirror buff & seal", description: "Final crystallization polish creates reflective mirror finish.", image: null },
      ],
      displayOrder: 3,
      variations: [
        { id: "mdg-1bhk", title: "1 BHK (450–500 sq.ft)", price: 14250, duration: 480, imageKey: "marble_polishing" },
        { id: "mdg-2bhk", title: "2 BHK (750–800 sq.ft)", price: 23250, duration: 480, imageKey: "marble_polishing" },
        { id: "mdg-3bhk", title: "3 BHK (1150–1200 sq.ft)", price: 35250, duration: 480, imageKey: "marble_polishing" },
        { id: "mdg-4bhk", title: "4 BHK (1400–1500 sq.ft)", price: 43500, duration: 480, imageKey: "marble_polishing" },
        { id: "mdg-5bhk", title: "5 BHK (2000–2200 sq.ft)", price: 63000, duration: 480, imageKey: "marble_polishing" },
      ],
    },
    {
      id: "hSkuxxJNY5jvg0tM77ow", // existing Intense marble polishing- By room
      name: "Diamond grinding & polishing - By room",
      categoryId: CAT_FULL_HOME_ID,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_MARBLE_ID,
      serviceCategoryName: "Marble polishing",
      description:
        "Room-wise intense diamond grinding and mirror polishing for scratched or stained marble floors. Shine lasts 15–18 months.",
      duration: 240,
      hasVariations: true,
      imageKey: "marble_polishing",
      keyPoints: [
        "Deep scratch & stain removal via multi-stage diamond pads",
        "Mirror gloss lasting 15–18 months",
        "Room-level pricing — ideal for living areas or bedrooms",
        "Customer provides water & electricity connection",
      ],
      processSteps: [
        { title: "Area masking", description: "Protect baseboards, walls, and surrounding rooms.", image: null },
        { title: "Diamond grinding", description: "Grind out scratches, etching, and dull patches.", image: null },
        { title: "Final mirror buff", description: "Polish marble smooth and dry-buff to high shine.", image: null },
      ],
      displayOrder: 4,
      variations: [
        { id: "mdr-kitchen", title: "Kitchen (80–200 sq.ft)", price: 2999, duration: 180, imageKey: "marble_polishing" },
        { id: "mdr-bedroom", title: "Bedroom (100–150 sq.ft)", price: 3999, duration: 210, imageKey: "marble_polishing" },
        { id: "mdr-living", title: "Living + dining room (~200 sq.ft)", price: 6499, duration: 300, imageKey: "marble_polishing" },
      ],
    },
  ];

  // Bathroom Cleaning — reuse ALL existing IDs inside Deep Bathroom Cleaning (`aFYzsmQpcF9nWK4DT0cb`)
  const bathroomServices: ServiceSeed[] = [
    {
      id: "5KEv1e7FvKW7gFv9Q2Ay", // existing Weekly bathroom cleaning subscription
      name: "Weekly bathroom cleaning subscription",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_WEEKLY_ID,
      serviceCategoryName: "Weekly plans: Best value",
      description:
        "Recurring upkeep plan keeping bathrooms spotless week after week. Italian marble floors and commercial bathrooms are not covered.",
      duration: 30,
      hasVariations: true,
      imageKey: "bathroom_clean",
      keyPoints: [
        "Best value for regular weekly bathroom hygiene",
        "Per-service price shown; multi-visit bundle billed upfront",
        "Italian marble floors & commercial bathrooms not covered",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Sanitize fixtures", description: "Clean WC, washbasin, mirror, and chrome taps.", image: null },
        { title: "Tile & floor wash", description: "Scrub bathroom walls and floor removing soap scum.", image: null },
        { title: "Dry finish", description: "Wipe mirrors, doors, and glass streak-free.", image: null },
      ],
      displayOrder: 1,
      variations: [
        { id: "bw-1", title: "1 bathroom (weekly, per visit)", price: 215, originalPrice: 550, duration: 30, imageKey: "bathroom_clean" },
        { id: "bw-2", title: "2 bathrooms (weekly, per visit)", price: 366, duration: 60, imageKey: "bathroom_clean" },
        { id: "bw-3", title: "3 bathrooms (weekly, per visit)", price: 518, duration: 90, imageKey: "bathroom_clean" },
        { id: "bw-4", title: "4 bathrooms (weekly, per visit)", price: 690, duration: 120, imageKey: "bathroom_clean" },
        { id: "bw-5", title: "5 bathrooms (weekly, per visit)", price: 862, duration: 150, imageKey: "bathroom_clean" },
      ],
    },
    {
      id: "25HlE8kCGTNP41lJEsoU", // existing Intense Cleaning (2 bathrooms)
      name: "Intense cleaning (2 bathrooms)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_VALUE_ID,
      serviceCategoryName: "Value deals",
      description:
        "Machine-scrubbed deep cleaning pack for 2 bathrooms (₹479/bathroom). Removes hard-water stains, yellow deposits, and soap scum. Excludes Italian marble & commercial bathrooms.",
      duration: 120,
      price: 958,
      originalPrice: 1098,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: [
        "Floor & tile cleaning with electric scrubbing machine",
        "Hard-water stain removal on taps, WC, glass & mirrors",
        "Italian marble floors & commercial bathrooms excluded",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Pre-treat deposits", description: "Apply tile-safe descaler to stains and water marks.", image: null },
        { title: "Machine scrubbing", description: "Power-scrub floor tiles, corners, and wall edges.", image: null },
        { title: "Fixture polish & dry", description: "Clean WC, basin, shower glass, and wipe dry.", image: null },
      ],
      displayOrder: 2,
    },
    {
      id: "CmZBjeswCO32FayYyEAs", // existing Intense cleaning (3 bathrooms)
      name: "Intense cleaning (3 bathrooms)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_VALUE_ID,
      serviceCategoryName: "Value deals",
      description:
        "Value pack covering machine-scrubbed intense cleaning for 3 bathrooms (₹459/bathroom). Excludes Italian marble & commercial bathrooms.",
      duration: 180,
      price: 1377,
      originalPrice: 1647,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: [
        "Power scrub machine cleaning across 3 bathrooms",
        "Descaling of faucets, showerheads, WC & washbasins",
        "Italian marble floors & commercial bathrooms excluded",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Chemical application", description: "Loosen hard-water deposits and yellow scaling.", image: null },
        { title: "Machine scrubbing", description: "Deep scrub all 3 bathroom floors and wall tiles.", image: null },
        { title: "Rinse & dry wipe", description: "Polish mirrors, glass partitions, and chrome fittings.", image: null },
      ],
      displayOrder: 3,
    },
    {
      id: "hc-bath-intense-2-fan-combo",
      name: "Intense bathroom & ceiling fan cleaning (pack of 2)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_VALUE_ID,
      serviceCategoryName: "Value deals",
      description:
        "Value combo including 2 intense machine-scrubbed bathroom cleanings plus 2 ceiling fan cleanings in one visit.",
      duration: 135,
      price: 1156,
      originalPrice: 1296,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: [
        "2 intense bathroom deep cleanings + 2 ceiling fans",
        "Scrub machine & professional cleaning agents included",
        "Italian marble floors & commercial bathrooms excluded",
      ],
      processSteps: [
        { title: "Fan dusting & wipe", description: "Dust and wipe 2 ceiling fans cleanly.", image: null },
        { title: "Bathroom scrubbing", description: "Machine-scrub 2 bathroom floors and tiles.", image: null },
        { title: "Final polish", description: "Sanitize fixtures and wipe glass dry.", image: null },
      ],
      displayOrder: 4,
    },
    {
      id: "hc-bath-intense-cleaning",
      name: "Intense bathroom cleaning",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_ONE_TIME_ID,
      serviceCategoryName: "One time service",
      description:
        "Complete machine-scrubbed bathroom deep cleaning removing hard-water scaling, soap scum, yellow stains, and grime across floor, tiles, WC, washbasin, mirror, and shower glass.",
      duration: 60,
      hasVariations: true,
      imageKey: "bathroom_clean",
      keyPoints: [
        "Machine scrubbing of floor & wall tiles included",
        "Descaling of chrome taps, shower, WC, basin & glass partition",
        "Professional chemicals & scrub machine included",
        "Italian marble floors & commercial bathrooms excluded",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Descaling soak", description: "Apply tile-safe cleaner on hard-water stains and corners.", image: null },
        { title: "Power scrub", description: "Use scrubbing machine across floor tiles and wall bottoms.", image: null },
        { title: "Sanitize & dry", description: "Clean WC, mirror, taps, door & leave spotless.", image: null },
      ],
      displayOrder: 5,
      variations: [
        { id: "bi-1", title: "1 bathroom", price: 549, duration: 60, imageKey: "bathroom_clean" },
        { id: "bi-2", title: "2 bathrooms", price: 958, originalPrice: 1098, duration: 120, imageKey: "bathroom_clean" },
        { id: "bi-3", title: "3 bathrooms", price: 1377, originalPrice: 1647, duration: 180, imageKey: "bathroom_clean" },
        { id: "bi-4", title: "4 bathrooms", price: 1596, originalPrice: 2196, duration: 240, imageKey: "bathroom_clean" },
        { id: "bi-5", title: "5 bathrooms", price: 1995, originalPrice: 2745, duration: 300, imageKey: "bathroom_clean" },
        { id: "bi-6", title: "6 bathrooms", price: 2394, originalPrice: 3294, duration: 360, imageKey: "bathroom_clean" },
      ],
    },
    {
      id: "hc-bath-move-in-cleaning",
      name: "Move-in bathroom cleaning",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_ONE_TIME_ID,
      serviceCategoryName: "One time service",
      description:
        "Extra-intensive bathroom cleaning with 30 additional minutes of machine scrubbing for tiles and floors — ideal before moving into a new or long-unused home.",
      duration: 90,
      hasVariations: true,
      imageKey: "bathroom_clean",
      keyPoints: [
        "Extra 30 mins of heavy machine scrubbing per bathroom",
        "Removes paint specks, cement dust & long-settled stains",
        "Ideal before shifting into new or vacant apartments",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Debris & dust clear", description: "Clear paint flecks, dust, and dry buildup from tiles.", image: null },
        { title: "Extended machine scrub", description: "90-min deep scrubbing of floor, grout, and walls.", image: null },
        { title: "Sanitize & buff", description: "Polish sanitaryware, glass, mirror, and chrome fittings.", image: null },
      ],
      displayOrder: 6,
      variations: [
        { id: "bmi-1", title: "1 bathroom", price: 629, duration: 90, imageKey: "bathroom_clean" },
        { id: "bmi-2", title: "2 bathrooms", price: 1118, originalPrice: 1258, duration: 180, imageKey: "bathroom_clean" },
        { id: "bmi-3", title: "3 bathrooms", price: 1617, originalPrice: 1887, duration: 240, imageKey: "bathroom_clean" },
        { id: "bmi-4", title: "4 bathrooms", price: 1916, originalPrice: 2516, duration: 300, imageKey: "bathroom_clean" },
        { id: "bmi-5", title: "5 bathrooms", price: 2395, originalPrice: 3145, duration: 360, imageKey: "bathroom_clean" },
        { id: "bmi-6", title: "6 bathrooms", price: 2874, originalPrice: 3774, duration: 420, imageKey: "bathroom_clean" },
      ],
    },
    {
      id: "hc-bath-antimicrobial",
      name: "Anti-microbial intense bathroom cleaning",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_ONE_TIME_ID,
      serviceCategoryName: "One time service",
      description:
        "Intense machine-scrubbed bathroom cleaning plus hospital-grade disinfection of all high-touch surfaces — recommended for homes with kids, elders, or pets.",
      duration: 75,
      hasVariations: true,
      imageKey: "bathroom_clean",
      keyPoints: [
        "Full intense scrub cleaning + high-touch disinfection",
        "Safe for households with kids, elderly members & pets",
        "Single-use disposable microfiber cloths used for disinfection",
        "Customer provides water & electricity",
      ],
      processSteps: [
        { title: "Deep scrub", description: "Machine clean floor tiles, wall tiles, WC, and basin.", image: null },
        { title: "Disinfection mist & wipe", description: "Treat handles, flush buttons, taps, and seat surfaces.", image: null },
        { title: "Air dry finish", description: "Leave bathroom hygienic and fresh.", image: null },
      ],
      displayOrder: 7,
      variations: [
        { id: "bam-1", title: "1 bathroom", price: 649, duration: 75, imageKey: "bathroom_clean" },
        { id: "bam-2", title: "2 bathrooms", price: 1158, originalPrice: 1298, duration: 150, imageKey: "bathroom_clean" },
        { id: "bam-3", title: "3 bathrooms", price: 1677, originalPrice: 1947, duration: 210, imageKey: "bathroom_clean" },
        { id: "bam-4", title: "4 bathrooms", price: 1996, originalPrice: 2596, duration: 270, imageKey: "bathroom_clean" },
        { id: "bam-5", title: "5 bathrooms", price: 2495, originalPrice: 3245, duration: 330, imageKey: "bathroom_clean" },
        { id: "bam-6", title: "6 bathrooms", price: 2994, originalPrice: 3894, duration: 390, imageKey: "bathroom_clean" },
      ],
    },
    {
      id: "hc-bath-marble-bathroom",
      name: "Intense marble bathroom cleaning",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_ONE_TIME_ID,
      serviceCategoryName: "One time service",
      description:
        "Acid-free gentle deep cleaning tailored specifically for Italian and Indian marble bathroom floors, vanities, and walls — zero etching.",
      duration: 60,
      hasVariations: true,
      imageKey: "marble_polishing",
      keyPoints: [
        "100% acid-free marble-safe pH-neutral cleaners",
        "Removes soap film & dullness without damaging stone shine",
        "Upgrade option available for full floor buffing on-site (+₹150)",
      ],
      processSteps: [
        { title: "Marble-safe pre-wash", description: "Apply neutral stone cleaner gently to walls and floor.", image: null },
        { title: "Soft-pad buffing", description: "Lift hard-water marks without scratching marble.", image: null },
        { title: "Polish & dry", description: "Buff stone and chrome taps to a clean shine.", image: null },
      ],
      displayOrder: 8,
      variations: [
        { id: "bmb-1", title: "1 marble bathroom", price: 599, duration: 60, imageKey: "marble_polishing" },
        { id: "bmb-2", title: "2 marble bathrooms", price: 1106, duration: 120, imageKey: "marble_polishing" },
        { id: "bmb-3", title: "3 marble bathrooms", price: 1626, duration: 180, imageKey: "marble_polishing" },
      ],
    },
    {
      id: "hc-bath-grout-care",
      name: "Bathroom anti-seepage grout care",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_GROUT_ID,
      serviceCategoryName: "Bathroom grout care",
      description:
        "Refilling and sealing floor tile joints of 1 bathroom with grout cement & hardener to limit water seepage through gaps. Note: does not fix active plumbing leaks.",
      duration: 45,
      price: 399,
      hasVariations: false,
      imageKey: "bathroom_grout",
      keyPoints: [
        "Covers floor tile joints for 1 standard bathroom",
        "Includes old loose grout removal, masking & hardener refill",
        "Limits water entering tile gaps (won't repair plumbing pipe leaks)",
        "Keep floor dry for 6–8 hours after application",
      ],
      processSteps: [
        { title: "Dry & scrape", description: "Dry bathroom floor and remove loose cracked old grout.", image: null },
        { title: "Mask & refill", description: "Mask edges and fill tile joints with grout cement & hardener.", image: null },
        { title: "Smooth & clean", description: "Clean excess grout residue for crisp waterproof lines.", image: null },
      ],
      displayOrder: 9,
    },
    {
      id: "hc-bath-mini-washbasin",
      name: "Washbasin cleaning (additional)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Additional washbasin deep wipe, stain removal, tap descaling, and drying (one basin is already included in bathroom cleaning).",
      duration: 15,
      price: 89,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: ["For additional washbasins beyond 1 standard basin", "Descaling & stain removal included"],
      processSteps: [
        { title: "Descale", description: "Treat hard-water marks on basin & faucet.", image: null },
        { title: "Scrub & rinse", description: "Clean bowl, rim, and overflow hole.", image: null },
        { title: "Dry wipe", description: "Polish chrome gleaming dry.", image: null },
      ],
      displayOrder: 10,
    },
    {
      id: "hc-bath-mini-drain",
      name: "Drain cleaning",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Clears bathroom floor drain buildup for free water flow and odour control (not covered inside standard bathroom cleaning).",
      duration: 15,
      price: 59,
      hasVariations: false,
      imageKey: "bathroom_grout",
      keyPoints: ["Removes hair/soap sludge trap buildup", "Helps eliminate drain odour"],
      processSteps: [
        { title: "Open grate", description: "Remove floor drain cover safely.", image: null },
        { title: "Clear trap", description: "Extract debris and flush with deodorizer.", image: null },
        { title: "Refit", description: "Wash and replace stainless grate.", image: null },
      ],
      displayOrder: 11,
    },
    {
      id: "hc-bath-mini-disinfection",
      name: "Bathroom disinfection",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Targeted hospital-grade disinfection of WC, faucet handles, switches, and high-touch points using single-use disposable cloths.",
      duration: 15,
      price: 129,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: ["Hospital-grade disinfectant", "Single-use disposable non-woven cloth"],
      processSteps: [
        { title: "Prepare surface", description: "Pre-clear touch points.", image: null },
        { title: "Apply disinfectant", description: "Coat taps, seat, handles, and switches.", image: null },
        { title: "Air dry", description: "Leave hygienic and residue-free.", image: null },
      ],
      displayOrder: 12,
    },
    {
      id: "hc-bath-mini-door",
      name: "Door cleaning (additional)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Wet wiping, stain removal, and drying for an additional door (1 bathroom door is covered in full bathroom service).",
      duration: 15,
      price: 89,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: ["Both sides wiped clean", "Handle & frame sanitized"],
      processSteps: [
        { title: "Dust frame", description: "Clear dust from top ledge & hinges.", image: null },
        { title: "Wet wipe", description: "Lift splashes and soap marks.", image: null },
        { title: "Dry polish", description: "Leave door dry & streak-free.", image: null },
      ],
      displayOrder: 13,
    },
    {
      id: "hc-bath-mini-ceiling-fan",
      name: "Ceiling fan cleaning",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Dry dusting, stain removal, and wet microfiber wiping for ceiling fans (pack options 1–6 fans).",
      duration: 15,
      hasVariations: true,
      imageKey: "kitchen_fan_window",
      keyPoints: ["Not covered inside standard bathroom cleaning", "Choose exact number of fans"],
      processSteps: [
        { title: "Dry dust", description: "Remove loose dust from blades and rod.", image: null },
        { title: "Wet wipe", description: "Lift stuck grime with damp cloth.", image: null },
        { title: "Dry finish", description: "Leave clean and ready.", image: null },
      ],
      displayOrder: 14,
      variations: [
        { id: "bcf-1", title: "1 ceiling fan", price: 99, duration: 15, imageKey: "kitchen_fan_window" },
        { id: "bcf-2", title: "2 ceiling fans", price: 198, duration: 30, imageKey: "kitchen_fan_window" },
        { id: "bcf-3", title: "3 ceiling fans", price: 297, duration: 45, imageKey: "kitchen_fan_window" },
        { id: "bcf-4", title: "4 ceiling fans", price: 396, duration: 60, imageKey: "kitchen_fan_window" },
        { id: "bcf-5", title: "5 ceiling fans", price: 495, duration: 75, imageKey: "kitchen_fan_window" },
        { id: "bcf-6", title: "6 ceiling fans", price: 594, duration: 90, imageKey: "kitchen_fan_window" },
      ],
    },
    {
      id: "hc-bath-mini-mirror",
      name: "Mirror cleaning (additional)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Hard-water mark removal and streak-free buffing for an additional mirror (1 mirror already included).",
      duration: 15,
      price: 59,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: ["Hard-water spot removal", "Streak-free glass polish"],
      processSteps: [
        { title: "Dust mirror", description: "Remove surface lint.", image: null },
        { title: "Glass clean", description: "Apply streak-free cleaner and wipe.", image: null },
        { title: "Buff dry", description: "Inspect under light for clarity.", image: null },
      ],
      displayOrder: 15,
    },
    {
      id: "hc-bath-mini-cobweb",
      name: "Ceiling & fan cobweb dusting (up to 1 room)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Complete dry dusting of ceilings, cornices, corners, and fans plus damp wiping of fan blades for up to 1 room.",
      duration: 30,
      price: 199,
      hasVariations: false,
      imageKey: "kitchen_fan_window",
      keyPoints: ["Covers ceiling corners & wall edges of 1 room", "Includes wet wiping of room fan"],
      processSteps: [
        { title: "Ceiling sweep", description: "Clear cobwebs from corners and ledges.", image: null },
        { title: "Fan wipe", description: "Wet-wipe fan blades & downrod.", image: null },
        { title: "Floor tidy", description: "Pick up fallen dust debris.", image: null },
      ],
      displayOrder: 16,
    },
    {
      id: "hc-bath-mini-wc",
      name: "WC cleaning (additional)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Deep scrubbing and sanitization of an additional WC bowl, rim, seat, and flush tank (1 WC already included).",
      duration: 15,
      price: 99,
      hasVariations: false,
      imageKey: "bathroom_clean",
      keyPoints: ["Bowl, rim, seat & flush tank sanitized", "Scale & stain removal"],
      processSteps: [
        { title: "Apply cleaner", description: "Coat inner rim and bowl with descaler.", image: null },
        { title: "Scrub & wipe", description: "Clean seat, lid, flush plate, and exterior.", image: null },
        { title: "Disinfect", description: "Dry wipe outer surfaces.", image: null },
      ],
      displayOrder: 17,
    },
    {
      id: "hc-bath-mini-exhaust",
      name: "Bathroom exhaust fan cleaning (additional)",
      categoryId: CAT_BATHROOM_ID,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_BATH_MINI_ID,
      serviceCategoryName: "Mini services",
      description: "Dusting, stain removal, and damp wipe for 1 additional bathroom exhaust fan (1 exhaust fan already included).",
      duration: 15,
      price: 89,
      hasVariations: false,
      imageKey: "kitchen_fan_window",
      keyPoints: ["Blades, grill & outer frame cleaned", "Improves ventilation airflow"],
      processSteps: [
        { title: "Dust grill", description: "Clear dry lint buildup.", image: null },
        { title: "Damp clean", description: "Lift sticky dust film carefully.", image: null },
        { title: "Dry wipe", description: "Final check before power-on.", image: null },
      ],
      displayOrder: 18,
    },
  ];

  const allServices = [...kitchenServices, ...marbleServices, ...bathroomServices];

  console.log(`3) Writing ${allServices.length} services & syncing standalone variations...`);
  const serviceCsvRows: Record<string, Array<Record<string, unknown>>> = {
    kitchen: [],
    marble: [],
    bathroom: [],
  };

  for (const s of allServices) {
    const svcUrl = imageUrls[s.imageKey];
    const variationsPayload = (s.variations || []).map((v, idx) => {
      const vImg = imageUrls[v.imageKey];
      return {
        id: v.id,
        title: v.title,
        name: v.title,
        tagline: "",
        description: v.description || s.description,
        price: v.price,
        originalPrice: v.originalPrice ?? null,
        duration: snapDuration15(v.duration),
        image: vImg,
        imageUrl: vImg,
        status: "Active",
        isActive: true,
        displayOrder: idx + 1,
      };
    });

    const minPrice = s.hasVariations && variationsPayload.length
      ? Math.min(...variationsPayload.map((v) => v.price))
      : Number(s.price || 0);

    const docData: Record<string, unknown> = {
      name: s.name,
      title: s.name,
      slug: slugify(s.name),
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      serviceTypeId: HOME_CLEANING_SERVICE_TYPE_ID,
      serviceCategoryId: s.serviceCategoryId,
      description: s.description,
      duration: snapDuration15(s.duration),
      price: s.hasVariations ? 0 : Number(s.price || 0),
      startingPrice: minPrice,
      originalPrice: s.originalPrice ?? null,
      visitingCharge: 0,
      hasVariations: s.hasVariations,
      variations: variationsPayload,
      image: svcUrl,
      imageUrl: svcUrl,
      homeImage: svcUrl,
      listImage: svcUrl,
      detailImage: svcUrl,
      imageSource: "cloudinary",
      keyPoints: s.keyPoints,
      processSteps: s.processSteps,
      brands: [],
      additionalServices: [],
      revisitDays: 0,
      revisitPolicy: { enabled: false, type: "fixed_count", freeRevisitCount: 0, maxRevisitsInPeriod: 0, validityValue: 0, validityUnit: "days" },
      status: "Active",
      isActive: true,
      previewStatus: "published",
      displayOrder: s.displayOrder,
      updatedAt: FieldValue.serverTimestamp(),
    };

    const ref = db.doc(`services/${s.id}`);
    const existingSnap = await ref.get();
    await ref.set(
      existingSnap.exists
        ? docData
        : { ...docData, createdAt: FieldValue.serverTimestamp() },
      { merge: true },
    );

    // Sync standalone variations/{id} documents (remove old mismatched docs only when reusing existing service IDs)
    if (existingSnap.exists && s.hasVariations) {
      const oldVars = await db.collection("variations").where("serviceId", "==", s.id).get();
      const keepIds = new Set(variationsPayload.map((v) => v.id));
      for (const oldDoc of oldVars.docs) {
        if (!keepIds.has(oldDoc.id)) {
          await oldDoc.ref.delete();
        }
      }
    }
    for (const v of variationsPayload) {
      await db.doc(`variations/${v.id}`).set(
        {
          ...v,
          serviceId: s.id,
          categoryId: s.categoryId,
          serviceTypeId: HOME_CLEANING_SERVICE_TYPE_ID,
          serviceCategoryId: s.serviceCategoryId,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }

    const csvBucket =
      s.categoryId === CAT_KITCHEN_ID
        ? "kitchen"
        : s.categoryId === CAT_FULL_HOME_ID
          ? "marble"
          : "bathroom";
    serviceCsvRows[csvBucket]!.push({
      id: s.id,
      name: s.name,
      slug: slugify(s.name),
      serviceTypeId: HOME_CLEANING_SERVICE_TYPE_ID,
      serviceType: "Home Cleaning",
      categoryId: s.categoryId,
      category: s.categoryName,
      serviceCategoryId: s.serviceCategoryId,
      serviceCategory: s.serviceCategoryName,
      description: s.description,
      hasVariations: s.hasVariations,
      variations: JSON.stringify(variationsPayload),
      price: s.hasVariations ? 0 : Number(s.price || 0),
      originalPrice: s.originalPrice ?? "",
      visitingCharge: 0,
      duration: snapDuration15(s.duration),
      revisitDays: 0,
      displayOrder: s.displayOrder,
      status: "Active",
      isActive: true,
      previewStatus: "published",
      homeImage: svcUrl,
      listImage: svcUrl,
      detailImage: svcUrl,
      imageUrl: svcUrl,
      keyPoints: JSON.stringify(s.keyPoints),
      brands: "[]",
      processSteps: JSON.stringify(s.processSteps),
      additionalServices: "[]",
    });
  }

  console.log("4) Writing Home Cleaning add-ons (additionalServices)...");
  const addons = [
    // Kitchen Cleaning add-ons
    { id: "addon-kc-cockroach", categoryId: CAT_KITCHEN_ID, title: "Preventive cockroach treatment", price: 149, duration: 15, imageKey: "kitchen_deep" as const },
    { id: "addon-kc-sink", categoryId: CAT_KITCHEN_ID, title: "Sink & under-sink cleaning", price: 129, duration: 15, imageKey: "kitchen_deep" as const },
    { id: "addon-kc-ceiling-fan", categoryId: CAT_KITCHEN_ID, title: "Ceiling fan cleaning", price: 99, duration: 15, imageKey: "kitchen_fan_window" as const },
    { id: "addon-kc-exhaust-fan", categoryId: CAT_KITCHEN_ID, title: "Exhaust fan cleaning", price: 99, duration: 15, imageKey: "kitchen_fan_window" as const },
    { id: "addon-kc-microwave", categoryId: CAT_KITCHEN_ID, title: "Microwave cleaning", price: 199, duration: 15, imageKey: "kitchen_appliances" as const },
    { id: "addon-kc-fridge-single", categoryId: CAT_KITCHEN_ID, title: "Single door fridge cleaning", price: 399, duration: 30, imageKey: "kitchen_appliances" as const },
    { id: "addon-kc-fridge-double", categoryId: CAT_KITCHEN_ID, title: "Double door fridge cleaning", price: 499, duration: 45, imageKey: "kitchen_appliances" as const },
    { id: "addon-kc-window", categoryId: CAT_KITCHEN_ID, title: "Kitchen window cleaning", price: 399, duration: 30, imageKey: "kitchen_fan_window" as const },

    // Bathroom Cleaning add-ons
    { id: "addon-bc-washbasin", categoryId: CAT_BATHROOM_ID, title: "Wash basin cleaning (additional)", price: 89, duration: 15, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-drain", categoryId: CAT_BATHROOM_ID, title: "Drain cleaning", price: 59, duration: 15, imageKey: "bathroom_grout" as const },
    { id: "addon-bc-disinfection", categoryId: CAT_BATHROOM_ID, title: "Bathroom disinfection", price: 129, duration: 15, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-grout", categoryId: CAT_BATHROOM_ID, title: "Bathroom anti-seepage grout treatment", price: 399, duration: 45, imageKey: "bathroom_grout" as const },
    { id: "addon-bc-cockroach", categoryId: CAT_BATHROOM_ID, title: "Bathroom cockroach prevention", price: 149, duration: 15, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-ceiling-fan", categoryId: CAT_BATHROOM_ID, title: "Ceiling fan cleaning", price: 99, duration: 15, imageKey: "kitchen_fan_window" as const },
    { id: "addon-bc-mirror", categoryId: CAT_BATHROOM_ID, title: "Mirror cleaning (additional)", price: 59, duration: 15, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-cobweb", categoryId: CAT_BATHROOM_ID, title: "Ceiling & fan cobweb dusting", price: 199, duration: 30, imageKey: "kitchen_fan_window" as const },
    { id: "addon-bc-wc", categoryId: CAT_BATHROOM_ID, title: "WC cleaning (additional)", price: 99, duration: 15, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-exhaust", categoryId: CAT_BATHROOM_ID, title: "Bathroom exhaust fan cleaning (additional)", price: 89, duration: 15, imageKey: "kitchen_fan_window" as const },
    { id: "addon-bc-balcony-sm-vac", categoryId: CAT_BATHROOM_ID, title: "Small balcony cleaning (vacant)", price: 449, duration: 45, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-balcony-sm-occ", categoryId: CAT_BATHROOM_ID, title: "Small balcony cleaning (occupied)", price: 549, duration: 60, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-balcony-lg-vac", categoryId: CAT_BATHROOM_ID, title: "Large balcony cleaning (vacant)", price: 699, duration: 60, imageKey: "bathroom_clean" as const },
    { id: "addon-bc-balcony-lg-occ", categoryId: CAT_BATHROOM_ID, title: "Large balcony cleaning (occupied)", price: 799, duration: 75, imageKey: "bathroom_clean" as const },

    // Marble Polishing add-ons (under Full Home/By Room cleaning category)
    { id: "addon-mp-stain-spot", categoryId: CAT_FULL_HOME_ID, title: "Marble stain spot treatment", price: 299, duration: 30, imageKey: "marble_polishing" as const },
    { id: "addon-mp-floor-shine", categoryId: CAT_FULL_HOME_ID, title: "Full floor & standard shine upgrade", price: 150, duration: 30, imageKey: "marble_polishing" as const },
    { id: "addon-mp-skirting", categoryId: CAT_FULL_HOME_ID, title: "Marble edge & skirting polishing", price: 499, duration: 60, imageKey: "marble_polishing" as const },
    { id: "addon-mp-sealant", categoryId: CAT_FULL_HOME_ID, title: "Protective marble sealant coat", price: 699, duration: 60, imageKey: "marble_polishing" as const },
  ];

  for (const a of addons) {
    const imgUrl = imageUrls[a.imageKey];
    await db.doc(`additionalServices/${a.id}`).set(
      {
        title: a.title,
        name: a.title,
        serviceName: a.title,
        categoryId: a.categoryId,
        serviceTypeId: HOME_CLEANING_SERVICE_TYPE_ID,
        price: a.price,
        duration: a.duration,
        itemKind: "additional_service",
        imageUrl: imgUrl,
        image: imgUrl,
        status: "Active",
        isActive: true,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  console.log("5) Wiring /cleaning homeSections (disabling placeholder 'dthg')...");
  await db.doc("homeSections/aSaTvauptibqKkKN9yrW").set(
    { enabled: false, visible: false, updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );

  const cleaningSections = [
    {
      id: "cleaning_kitchen_section",
      title: "Kitchen Cleaning",
      subtitle: "Steam degreasing for chimney, stove, cabinets & appliances",
      categoryId: CAT_KITCHEN_ID,
      itemIds: kitchenServices.slice(0, 10).map((s) => s.id),
      displayOrder: 1,
      viewAllPath: `/categories/${CAT_KITCHEN_ID}`,
    },
    {
      id: "cleaning_bathroom_section",
      title: "Deep Bathroom Cleaning",
      subtitle: "Machine-scrubbed bathrooms, grout care & value packs",
      categoryId: CAT_BATHROOM_ID,
      itemIds: bathroomServices.slice(0, 9).map((s) => s.id),
      displayOrder: 2,
      viewAllPath: `/categories/${CAT_BATHROOM_ID}`,
    },
    {
      id: "cleaning_marble_section",
      title: "Marble Polishing",
      subtitle: "Routine shine maintenance & diamond grinding restoration",
      categoryId: CAT_FULL_HOME_ID,
      serviceCategoryId: SC_MARBLE_ID,
      itemIds: marbleServices.map((s) => s.id),
      displayOrder: 3,
      viewAllPath: `/categories/${CAT_FULL_HOME_ID}`,
    },
  ];

  for (const sec of cleaningSections) {
    await db.doc(`homeSections/${sec.id}`).set(
      {
        pageKey: "cleaning",
        title: sec.title,
        subtitle: sec.subtitle,
        layout: "slider",
        contentType: "services",
        type: "services",
        selectionMode: "manual",
        contentSource: "selected",
        itemIds: sec.itemIds,
        columns: 4,
        rows: 1,
        maxItems: 10,
        enabled: true,
        visible: true,
        showOnApp: true,
        showOnWebsite: true,
        showOnMobileWeb: true,
        showOnDesktopWeb: true,
        displayOrder: sec.displayOrder,
        showViewAll: true,
        viewAllPath: sec.viewAllPath,
        serviceTypeId: HOME_CLEANING_SERVICE_TYPE_ID,
        categoryId: sec.categoryId,
        serviceCategoryId: sec.serviceCategoryId || "",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  console.log("6) Writing Admin Panel CSV templates to docs/catalog/...");
  const csvHeaders = [
    "id", "name", "slug", "serviceTypeId", "serviceType", "categoryId", "category",
    "serviceCategoryId", "serviceCategory", "description", "hasVariations", "variations",
    "price", "originalPrice", "visitingCharge", "duration", "revisitDays", "displayOrder",
    "status", "isActive", "previewStatus", "homeImage", "listImage", "detailImage",
    "imageUrl", "keyPoints", "brands", "processSteps", "additionalServices",
  ];
  const docsDir = path.resolve(import.meta.dirname, "../../docs/catalog");
  writeCsv(path.join(docsDir, "kitchen-cleaning-import.csv"), csvHeaders, serviceCsvRows.kitchen!);
  writeCsv(path.join(docsDir, "marble-polishing-import.csv"), csvHeaders, serviceCsvRows.marble!);
  writeCsv(path.join(docsDir, "bathroom-cleaning-import.csv"), csvHeaders, serviceCsvRows.bathroom!);
  writeCsv(
    path.join(docsDir, "home-cleaning-addons.csv"),
    ["id", "categoryId", "serviceTypeId", "title", "price", "duration", "itemKind", "imageUrl", "status"],
    addons.map((a) => ({
      id: a.id,
      categoryId: a.categoryId,
      serviceTypeId: HOME_CLEANING_SERVICE_TYPE_ID,
      title: a.title,
      price: a.price,
      duration: a.duration,
      itemKind: "additional_service",
      imageUrl: imageUrls[a.imageKey],
      status: "Active",
    })),
  );

  console.log("DONE:", {
    imagesUploaded: Object.keys(imageUrls).length,
    kitchenServices: kitchenServices.length,
    marbleServices: marbleServices.length,
    bathroomServices: bathroomServices.length,
    totalServices: allServices.length,
    totalVariations: allServices.reduce((n, s) => n + (s.variations?.length || 0), 0),
    totalAddons: addons.length,
    cleaningHomeSections: cleaningSections.length,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
