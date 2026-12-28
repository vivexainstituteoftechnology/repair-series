import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { FieldValue } from "firebase-admin/firestore";

loadEnv({ path: path.resolve(import.meta.dirname, "../.env") });

import { getAdminDb } from "../src/lib/firebase/admin";

const ST_HOME_CLEANING = "p5ZZLhAyQV1hoTOw9hUM";
const CAT_KITCHEN = "6Mq0Y85t6Y9s9BfVL1UW";
const CAT_BATHROOM = "aFYzsmQpcF9nWK4DT0cb";
const CAT_LIVING = "h8vhtIWw51llPzr28SHw";
const CAT_FULL_HOME = "qGz1PzeDfRld6E9rSxio";

const SC_MARBLE = "oEHpeuchZhDUTxD7wk34";
const SC_SOFA = "1lWch7Rg4PAA4DIrJtpW";
const SC_MATTRESS = "Xp8esjAWHJaSsfpNbEvM";
const SC_DINING = "ETCUjHKzlDTLxoUrg6kY";
const SC_WINDOWS_FAN = "Gv10lLOcXDBWgcT908uo";
const SC_FULL_APT = "67Pvsv0jEb0qOWdXC5O3";
const SC_FULL_BUNGALOW = "myrzs8W8q8t3bhjJZWYx";
const SC_LEAK_SEALING = "sc-leak-gap-sealing";

// Verified existing Cloudinary URLs from previous run
const EXISTING_CLD = {
  kitchen_deep:
    "https://res.cloudinary.com/m7whhnr4/image/upload/v1798441411/repair-series/catalog/home-cleaning/kitchen_deep.jpg",
  kitchen_fan_window:
    "https://res.cloudinary.com/m7whhnr4/image/upload/v1798441420/repair-series/catalog/home-cleaning/kitchen_fan_window.jpg",
  marble_polishing:
    "https://res.cloudinary.com/m7whhnr4/image/upload/v1798441421/repair-series/catalog/home-cleaning/marble_polishing.jpg",
  bathroom_clean:
    "https://res.cloudinary.com/m7whhnr4/image/upload/v1798441422/repair-series/catalog/home-cleaning/bathroom_clean.jpg",
  bathroom_grout:
    "https://res.cloudinary.com/m7whhnr4/image/upload/v1798441424/repair-series/catalog/home-cleaning/bathroom_grout.jpg",
};

// Free high-resolution Unsplash photos to upload into our Cloudinary account
const UNSPLASH_SOURCES: Record<string, { url: string; fallback: string }> = {
  living_sofa: {
    url: "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=1200&q=85&auto=format&fit=crop",
    fallback: EXISTING_CLD.marble_polishing,
  },
  living_mattress: {
    url: "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=1200&q=85&auto=format&fit=crop",
    fallback: EXISTING_CLD.bathroom_clean,
  },
  living_dining: {
    url: "https://images.unsplash.com/photo-1617806118233-18e1de247200?w=1200&q=85&auto=format&fit=crop",
    fallback: EXISTING_CLD.kitchen_deep,
  },
  full_home_interior: {
    url: "https://images.unsplash.com/photo-1560185893-a55cbc8c57e8?w=1200&q=85&auto=format&fit=crop",
    fallback: EXISTING_CLD.marble_polishing,
  },
};

function slugify(input: string): string {
  return String(input || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function snap15(mins: number): number {
  if (!Number.isFinite(mins) || mins <= 0) return 60;
  return Math.min(480, Math.max(15, Math.round(mins / 15) * 15));
}

async function uploadRemoteToCloudinary(remoteUrl: string, publicId: string, fallbackUrl: string): Promise<string> {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
  if (!cloudName || !apiKey || !apiSecret) return fallbackUrl;

  try {
    const imgRes = await fetch(remoteUrl);
    if (!imgRes.ok) throw new Error(`HTTP ${imgRes.status}`);
    const arrayBuf = await imgRes.arrayBuffer();
    if (arrayBuf.byteLength < 10_000) throw new Error("Image too small");

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = "repair-series/catalog/home-cleaning";
    const signStr = `folder=${folder}&overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash("sha1").update(signStr).digest("hex");

    const form = new FormData();
    form.append("file", new Blob([arrayBuf], { type: "image/jpeg" }), `${publicId}.jpg`);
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
    const json = (await res.json().catch(() => ({}))) as { secure_url?: string };
    if (!res.ok || !json.secure_url) throw new Error(`Cloudinary status ${res.status}`);
    return json.secure_url;
  } catch (err) {
    console.warn(`   fallback for ${publicId}:`, (err as Error).message);
    return fallbackUrl;
  }
}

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

type VarInput = {
  id: string;
  title: string;
  price: number;
  originalPrice?: number | null;
  duration: number;
};

type ServiceInput = {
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
  variations?: VarInput[];
  imageUrl: string;
  keyPoints: string[];
  processSteps: Array<{ title: string; description: string; image: null }>;
  displayOrder: number;
};

async function main() {
  const db = getAdminDb();

  console.log("1) Removing excluded Pest Control add-ons (addon-kc-cockroach, addon-bc-cockroach)...");
  await Promise.all([
    db.doc("additionalServices/addon-kc-cockroach").delete().catch(() => undefined),
    db.doc("additionalServices/addon-bc-cockroach").delete().catch(() => undefined),
  ]);

  console.log("2) Uploading clean Living/Full-Home photos to Cloudinary...");
  const uploaded: Record<string, string> = {};
  for (const [k, cfg] of Object.entries(UNSPLASH_SOURCES)) {
    uploaded[k] = await uploadRemoteToCloudinary(cfg.url, k, cfg.fallback);
    console.log(`   ${k} -> ${uploaded[k]}`);
  }

  // Upgrade serviceType & category thumbnails to Cloudinary (zero third-party hotlinks)
  await Promise.all([
    db.doc(`serviceTypes/${ST_HOME_CLEANING}`).set(
      {
        imageUrl: uploaded.full_home_interior,
        image: uploaded.full_home_interior,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    ),
    db.doc(`categories/${CAT_LIVING}`).set(
      {
        imageUrl: uploaded.living_sofa,
        image: uploaded.living_sofa,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    ),
    db.doc(`categories/${CAT_FULL_HOME}`).set(
      {
        imageUrl: uploaded.full_home_interior,
        image: uploaded.full_home_interior,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    ),
    db.doc(`serviceCategories/${SC_LEAK_SEALING}`).set(
      {
        name: "Leak & Gap Sealing",
        title: "Leak & Gap Sealing",
        slug: "leak-gap-sealing",
        categoryId: CAT_BATHROOM,
        serviceTypeId: ST_HOME_CLEANING,
        imageUrl: EXISTING_CLD.bathroom_grout,
        image: EXISTING_CLD.bathroom_grout,
        displayOrder: 7,
        status: "Active",
        isActive: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    ),
  ]);

  // C. Living & Bedroom Cleaning (reusing existing doc & variation IDs!)
  const livingServices: ServiceInput[] = [
    {
      id: "4Zc0CEEIZgJ0XAMXQcUS",
      name: "Fabric Sofa Cleaning",
      categoryId: CAT_LIVING,
      categoryName: "Living & Bedroom Cleaning",
      serviceCategoryId: SC_SOFA,
      serviceCategoryName: "Sofa & carpet",
      description:
        "Three-stage dry vacuuming, foam shampoo scrubbing, and wet extraction to remove dust mites, pet hair, stains, and odours from fabric sofas.",
      duration: 45,
      hasVariations: true,
      imageUrl: uploaded.living_sofa,
      keyPoints: [
        "Dry vacuuming, upholstery foam shampoo & wet extraction",
        "Fabric-safe biodegradable shampoo & machines included",
        "Cushions take ~3–4 hrs to air dry under fan",
        "Old permanent ink/dye stains may lighten, not vanish 100%",
      ],
      processSteps: [
        { title: "Dry vacuum", description: "Extract loose dust, crumbs, and pet hair from crevices.", image: null },
        { title: "Foam shampoo scrub", description: "Lift body oils, dirt, and spills with soft upholstery brush.", image: null },
        { title: "Wet extraction", description: "Suction out dirty foam so sofa dries fresh & crisp.", image: null },
      ],
      displayOrder: 1,
      variations: [
        { id: "25u5bMd94e8UqYFnhkzK", title: "3 seats", price: 399, duration: 45 },
        { id: "oljoFNh8npI6rhvjKJNe", title: "4 seats", price: 499, duration: 60 },
        { id: "XZhh10II16Xe3dqlPn6q", title: "5 seats (L-shaped / standard)", price: 599, duration: 75 },
        { id: "56S1Aonzhk0L1XrQ0AVO", title: "6 seats", price: 699, duration: 90 },
        { id: "BJQkJdxz2bbUelfeKojD", title: "7 seats", price: 799, duration: 105 },
        { id: "SWESocnw1ESkIvghby7v", title: "8 seats", price: 899, duration: 120 },
        { id: "DkESicq7bTsyhZO65CEE", title: "9 seats", price: 999, duration: 135 },
        { id: "Bj0csho8K9nmD4xJMfv6", title: "10 seats", price: 1099, duration: 150 },
        { id: "ZuPIS8M8BJ1NTK8bZUKh", title: "11 seats", price: 1199, duration: 165 },
        { id: "g3GsTatWiDHdeVuf6Wd9", title: "12 seats", price: 1299, duration: 180 },
      ],
    },
    {
      id: "wksa4KjYnajdZ1SVXGqY",
      name: "Mattress Cleaning",
      categoryId: CAT_LIVING,
      categoryName: "Living & Bedroom Cleaning",
      serviceCategoryId: SC_MATTRESS,
      serviceCategoryName: "Mattress & bed",
      description:
        "Deep HEPA vacuuming, steam sanitization, and wet foam shampoo extraction to remove dust mites, allergens, sweat odour, and light stains from mattresses.",
      duration: 30,
      hasVariations: true,
      imageUrl: uploaded.living_mattress,
      keyPoints: [
        "Deep vacuuming & allergen extraction on both sides",
        "Fabric-safe disinfectant shampoo included",
        "Allow 3–4 hrs air drying before laying sheets",
        "Remove bedsheets/protectors prior to arrival",
      ],
      processSteps: [
        { title: "Deep dry vacuum", description: "Pull deep-seated dust mites and dead skin cells.", image: null },
        { title: "Spot & foam treatment", description: "Treat sweat patches and odour-causing spots safely.", image: null },
        { title: "Wet extraction", description: "Remove excess moisture and sanitize surface.", image: null },
      ],
      displayOrder: 2,
      variations: [
        { id: "1mVVUh8qwuDi5kxaHi5Q", title: "Single mattress", price: 399, duration: 30 },
        { id: "ahJKLPbgBdUseeyUq8Ry", title: "Double / Queen mattress", price: 599, duration: 45 },
        { id: "mattress-king-del", title: "King mattress", price: 699, duration: 60 },
      ],
    },
    {
      id: "Tqo7lQBzA5Xc7MZBmRcP",
      name: "Dining Table & Chairs Cleaning",
      categoryId: CAT_LIVING,
      categoryName: "Living & Bedroom Cleaning",
      serviceCategoryId: SC_DINING,
      serviceCategoryName: "Dining table & chairs",
      description:
        "Sanitized tabletop cleaning and fabric chair vacuum/shampoo extraction for spotless dining sets (4 to 10 seater).",
      duration: 45,
      hasVariations: true,
      imageUrl: uploaded.living_dining,
      keyPoints: [
        "Glass/wood tabletop degreased & wiped streak-free",
        "Upholstered dining chairs vacuumed & shampooed",
        "Removes food spills, grease & stains cleanly",
      ],
      processSteps: [
        { title: "Dust & tabletop clean", description: "Degrease glass or polished wood top safely.", image: null },
        { title: "Chair shampoo", description: "Scrub seats and backrests with fabric cleaner.", image: null },
        { title: "Extract & polish", description: "Wet-extract chairs and buff table edges.", image: null },
      ],
      displayOrder: 3,
      variations: [
        { id: "xhRlluL2E7FwvcoLHkVP", title: "Dining table 4 seater", price: 499, duration: 45 },
        { id: "TVitcE8Y0d9I6oTrPaPz", title: "Dining table 5 seater", price: 549, duration: 60 },
        { id: "fB51karvC42yPIhra4kT", title: "Dining table 6 seater", price: 599, duration: 60 },
        { id: "CoedJwkdzNI2h6kInoSi", title: "Dining table 7 seater", price: 649, duration: 75 },
        { id: "DC4ne7BPQIaJ14Ujd2Hs", title: "Dining table 8 seater", price: 699, duration: 75 },
        { id: "KpNuPhJoHXfWetqT5rpf", title: "Dining table 9 seater", price: 749, duration: 90 },
        { id: "qoXjhR89umQS0ViBQkwa", title: "Dining table 10 seater", price: 799, duration: 90 },
      ],
    },
    {
      id: "hc-living-ceiling-fan",
      name: "Ceiling Fan Cleaning",
      categoryId: CAT_LIVING,
      categoryName: "Living & Bedroom Cleaning",
      serviceCategoryId: SC_WINDOWS_FAN,
      serviceCategoryName: "Windows & fan",
      description:
        "Thorough dry dusting, stain removal, and damp microfiber wiping for ceiling fan blades, motor canopy, and downrod (1 to 6 fans).",
      duration: 15,
      hasVariations: true,
      imageUrl: EXISTING_CLD.kitchen_fan_window,
      keyPoints: [
        "Choose exact count from 1 to 6 ceiling fans",
        "Removes settled dust, cobwebs & sticky film",
        "Partner uses safe cleaning cloth & mild solution",
      ],
      processSteps: [
        { title: "Dry dust", description: "Clear loose dust and cobwebs from blades.", image: null },
        { title: "Damp wipe", description: "Remove stuck grime from edges and canopy.", image: null },
        { title: "Dry finish", description: "Buff blades dry and check switch off/on.", image: null },
      ],
      displayOrder: 4,
      variations: [
        { id: "lcf-1", title: "1 ceiling fan", price: 99, duration: 15 },
        { id: "lcf-2", title: "2 ceiling fans", price: 198, duration: 30 },
        { id: "lcf-3", title: "3 ceiling fans", price: 297, duration: 45 },
        { id: "lcf-4", title: "4 ceiling fans", price: 396, duration: 60 },
        { id: "lcf-5", title: "5 ceiling fans", price: 495, duration: 75 },
        { id: "lcf-6", title: "6 ceiling fans", price: 594, duration: 90 },
      ],
    },
  ];

  // D. Full Home / By Room Cleaning (reusing exact existing doc & variation IDs!)
  const fullHomeServices: ServiceInput[] = [
    {
      id: "zUqy8Km8sAinET0I7f4f",
      name: "Furnished Apartment – Home Deep Cleaning",
      categoryId: CAT_FULL_HOME,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_FULL_APT,
      serviceCategoryName: "Full apartment",
      description:
        "Complete deep cleaning for occupied apartments including rooms, kitchen, bathrooms, balcony, wall/ceiling dusting, and machine floor scrubbing. Heavy paint/construction debris excluded.",
      duration: 180,
      hasVariations: true,
      imageUrl: uploaded.full_home_interior,
      keyPoints: [
        "Machine floor scrubbing & deep stain removal across all rooms",
        "Covers bedrooms, living area, kitchen exterior, baths & balcony",
        "Professional machines & eco-safe chemicals included",
        "Customer provides water & electricity; inside wardrobes excluded unless emptied",
      ],
      processSteps: [
        { title: "Dust & dry vacuum", description: "Cobweb removal, ceiling dusting, fans, switches, and windows.", image: null },
        { title: "Kitchen & bath scrub", description: "Degrease kitchen surfaces and machine-scrub bathrooms.", image: null },
        { title: "Floor machine buff", description: "Deep-scrub all floors and wipe furniture exteriors.", image: null },
      ],
      displayOrder: 1,
      variations: [
        { id: "aKxaCBDCvgcYUCZTfB5W", title: "1 BHK", price: 3699, duration: 180 },
        { id: "qHjuzD5x98ACF6mL49xZ", title: "2 BHK", price: 4099, duration: 240 },
        { id: "zaXreJPNrss06w8vbQQt", title: "3 BHK", price: 4999, duration: 300 },
        { id: "h53aRYvuARYUHP4MwNHf", title: "4 BHK", price: 6399, duration: 360 },
        { id: "E3RppmxzgPrxZSk7NJAU", title: "5 BHK", price: 7499, duration: 420 },
      ],
    },
    {
      id: "c5HWljwQ3kQIMAuFrHom",
      name: "Unfurnished Apartment – Home Deep Cleaning",
      categoryId: CAT_FULL_HOME,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_FULL_APT,
      serviceCategoryName: "Full apartment",
      description:
        "Ideal for vacant, move-in, or move-out apartments. Machine floor scrubbing, window channels, kitchen, bathrooms, balcony, and dry wall dusting.",
      duration: 135,
      hasVariations: true,
      imageUrl: uploaded.full_home_interior,
      keyPoints: [
        "Designed for empty/vacant apartments prior to shifting",
        "Machine floor scrubbing, bathrooms, kitchen & balcony covered",
        "Removes dust, cobwebs & mild paint flecks",
        "Customer provides water & electricity connection",
      ],
      processSteps: [
        { title: "Dry sweep & cobwebs", description: "Dust ceilings, walls, doors, windows, and wardrobes.", image: null },
        { title: "Wet scrub & descale", description: "Deep-clean kitchen slab, backsplash, bathrooms, and balcony.", image: null },
        { title: "Machine floor clean", description: "Single-disc floor scrubbing and final dry mop.", image: null },
      ],
      displayOrder: 2,
      variations: [
        { id: "zydg8Dlixbdt6NtJE6tp", title: "1 BHK", price: 3399, duration: 135 },
        { id: "OYKyvGtwejLUU2uvUeEv", title: "2 BHK", price: 3899, duration: 195 },
        { id: "Ku0cpAsTXrVxI1ILULYH", title: "3 BHK", price: 4699, duration: 240 },
        { id: "b7PcWOmU9xgRvZWI9ngs", title: "4 BHK", price: 5899, duration: 300 },
        { id: "W4hfTKQis0G0ArmuflAh", title: "5 BHK", price: 6799, duration: 360 },
      ],
    },
    {
      id: "LDugJdDk09wonwyvKrry",
      name: "Unfurnished Bungalow – Home Deep Cleaning",
      categoryId: CAT_FULL_HOME,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_FULL_BUNGALOW,
      serviceCategoryName: "Full bungalow/duplex",
      description:
        "Heavy-duty deep cleaning for vacant villas, duplexes, and independent bungalows with multi-room machine floor scrubbing, kitchen, bathrooms, and balconies.",
      duration: 225,
      hasVariations: true,
      imageUrl: uploaded.full_home_interior,
      keyPoints: [
        "Built for vacant bungalows & duplex residences",
        "Multi-stage floor scrubbing across all rooms & staircases",
        "Professional team, machinery & cleaning solutions included",
        "Large 4–5 BHK homes may require extended crew hours",
      ],
      processSteps: [
        { title: "High dusting", description: "Clean ceilings, fans, cornices, window grills & tracks.", image: null },
        { title: "Wet rooms deep clean", description: "Scrub kitchens, bathrooms, balconies, and utility zones.", image: null },
        { title: "Floor machine wash", description: "Scrub, extract slurry, and leave floors sparkling.", image: null },
      ],
      displayOrder: 3,
      variations: [
        { id: "ajHG1rdZ1XiOKlKUZy1A", title: "2 BHK bungalow", price: 4499, duration: 225 },
        { id: "eueMaSUqgaJX1Pv2uiMH", title: "3 BHK bungalow", price: 6299, duration: 300 },
        { id: "2BJJajTwdFYYY5GLVeUt", title: "4 BHK bungalow", price: 8499, duration: 390 },
        { id: "3LsxrcdRAFJGwINlQSZ1", title: "5 BHK bungalow", price: 10799, duration: 480 },
      ],
    },
    {
      id: "yuusT2OXIcdry2cZ2wZ2",
      name: "Furnished Bungalow – Home Deep Cleaning",
      categoryId: CAT_FULL_HOME,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_FULL_BUNGALOW,
      serviceCategoryName: "Full bungalow/duplex",
      description:
        "Complete deep cleaning for occupied duplexes and bungalows covering rooms, kitchen, bathrooms, balcony, furniture exteriors, and machine floor scrubbing.",
      duration: 345,
      hasVariations: true,
      imageUrl: uploaded.full_home_interior,
      keyPoints: [
        "Ideal for furnished occupied villas & duplexes",
        "Machine floor scrubbing & deep bathroom/kitchen sanitation",
        "Sofa/mattress wet shampooing available as add-on",
      ],
      processSteps: [
        { title: "Dry dust & vacuum", description: "Clean high walls, fans, windows, and furniture exteriors.", image: null },
        { title: "Kitchen & bathrooms", description: "Deep degrease kitchen and machine-scrub bathrooms.", image: null },
        { title: "Floor polish & inspect", description: "Final floor scrubbing and walkthrough with customer.", image: null },
      ],
      displayOrder: 4,
      variations: [
        { id: "fb-2bhk", title: "2 BHK bungalow", price: 4999, duration: 300 },
        { id: "fb-3bhk", title: "3 BHK bungalow", price: 6699, duration: 360 },
        { id: "fb-4bhk", title: "4 BHK bungalow", price: 8899, duration: 420 },
        { id: "fb-5bhk", title: "5 BHK bungalow", price: 11199, duration: 480 },
      ],
    },
  ];

  // E. Floor Polishing — add unified Floor & Marble Polishing options alongside existing 4 marble services
  const floorServices: ServiceInput[] = [
    {
      id: "hc-floor-marble-polishing-options",
      name: "Floor & Marble Polishing",
      categoryId: CAT_FULL_HOME,
      categoryName: "Full Home/By Room cleaning",
      serviceCategoryId: SC_MARBLE,
      serviceCategoryName: "Marble polishing",
      description:
        "Professional floor restoration options for Indian/Italian marble, mosaic, and granite — choose diamond grinding, silicate hardening, routine scrubbing & buffing, or an on-site inspection.",
      duration: 120,
      hasVariations: true,
      imageUrl: EXISTING_CLD.marble_polishing,
      keyPoints: [
        "Diamond grinding, silicate polishing & buffing options",
        "Heavy-duty single-disc buffing machinery included",
        "Inspection fee (₹99) adjusted against final quote if booked",
        "Customer provides water & 15A power connection",
      ],
      processSteps: [
        { title: "Floor assessment", description: "Inspect stone type, scratch depth, and joint condition.", image: null },
        { title: "Grinding / scrub", description: "Run progressive pads or heavy scrubbing as selected.", image: null },
        { title: "Polish & final buff", description: "Crystallize/seal for rich glossy long-lasting sheen.", image: null },
      ],
      displayOrder: 5,
      variations: [
        { id: "fmp-diamond", title: "Diamond marble polishing (~150 sq.ft)", price: 3499, duration: 240 },
        { id: "fmp-silicate", title: "Silicate polishing (~150 sq.ft)", price: 1799, duration: 150 },
        { id: "fmp-buffing", title: "Floor scrubbing & buffing (up to 500 sq.ft)", price: 1299, duration: 120 },
        { id: "fmp-inspect", title: "Inspection & custom polishing consultation", price: 99, duration: 30 },
      ],
    },
  ];

  // F. Leak & Gap Sealing (under existing Deep Bathroom Cleaning category to keep partner locks intact)
  const sealingServices: ServiceInput[] = [
    {
      id: "hc-leak-gap-sealing",
      name: "Bathroom & Kitchen Leak / Gap Sealing",
      categoryId: CAT_BATHROOM,
      categoryName: "Deep Bathroom Cleaning",
      serviceCategoryId: SC_LEAK_SEALING,
      serviceCategoryName: "Leak & Gap Sealing",
      description:
        "Waterproof tile joint grouting and anti-fungal silicone gap sealing for bathrooms, washbasins, kitchen sinks, and shower enclosures to prevent seepage and dampness. Excludes concealed plumbing pipe repairs.",
      duration: 60,
      hasVariations: true,
      imageUrl: EXISTING_CLD.bathroom_grout,
      keyPoints: [
        "Prevents surface water seepage through tile & basin gaps",
        "Anti-fungal waterproof silicone & grout hardener included",
        "Keep sealed area dry for 6–8 hrs after completion",
        "Does not fix concealed plumbing pipe bursts/leaks",
      ],
      processSteps: [
        { title: "Dry & clean joint", description: "Scrape cracked old grout/silicone and dry gap completely.", image: null },
        { title: "Mask & fill", description: "Apply masking tape and fill evenly with waterproof sealant.", image: null },
        { title: "Smooth & cure check", description: "Tool clean bead lines and clean excess residue.", image: null },
      ],
      displayOrder: 1,
      variations: [
        { id: "lgs-tile-joint", title: "Tile joint & grout sealing (1 bathroom)", price: 449, duration: 60 },
        { id: "lgs-basin-sink", title: "Washbasin / kitchen sink silicone sealing", price: 299, duration: 30 },
        { id: "lgs-shower-tub", title: "Bathtub / shower area gap sealing", price: 499, duration: 60 },
        { id: "lgs-kitchen-slab", title: "Kitchen slab & backsplash edge sealing", price: 349, duration: 45 },
      ],
    },
  ];

  const allServices = [
    ...livingServices,
    ...fullHomeServices,
    ...floorServices,
    ...sealingServices,
  ];

  console.log(`3) Writing ${allServices.length} services & syncing standalone variations...`);
  const csvBuckets: Record<string, Array<Record<string, unknown>>> = {
    living: [],
    fullhome: [],
    floor: [],
    sealing: [],
  };

  for (const s of allServices) {
    const variationsPayload = (s.variations || []).map((v, idx) => ({
      id: v.id,
      title: v.title,
      name: v.title,
      tagline: "",
      description: s.description,
      price: v.price,
      originalPrice: v.originalPrice ?? null,
      duration: snap15(v.duration),
      image: s.imageUrl,
      imageUrl: s.imageUrl,
      status: "Active",
      isActive: true,
      displayOrder: idx + 1,
    }));

    const minPrice =
      s.hasVariations && variationsPayload.length
        ? Math.min(...variationsPayload.map((v) => v.price))
        : Number(s.price || 0);

    const docData: Record<string, unknown> = {
      name: s.name,
      title: s.name,
      slug: slugify(s.name),
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      serviceTypeId: ST_HOME_CLEANING,
      serviceCategoryId: s.serviceCategoryId,
      description: s.description,
      duration: snap15(s.duration),
      price: s.hasVariations ? 0 : Number(s.price || 0),
      startingPrice: minPrice,
      originalPrice: s.originalPrice ?? null,
      visitingCharge: 0,
      hasVariations: s.hasVariations,
      variations: variationsPayload,
      image: s.imageUrl,
      imageUrl: s.imageUrl,
      homeImage: s.imageUrl,
      listImage: s.imageUrl,
      detailImage: s.imageUrl,
      imageSource: "cloudinary",
      keyPoints: s.keyPoints,
      processSteps: s.processSteps,
      brands: [],
      additionalServices: [],
      revisitDays: 0,
      revisitPolicy: {
        enabled: false,
        type: "fixed_count",
        freeRevisitCount: 0,
        maxRevisitsInPeriod: 0,
        validityValue: 0,
        validityUnit: "days",
      },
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
          serviceTypeId: ST_HOME_CLEANING,
          serviceCategoryId: s.serviceCategoryId,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }

    const bucket =
      s.categoryId === CAT_LIVING
        ? "living"
        : s.serviceCategoryId === SC_MARBLE
          ? "floor"
          : s.serviceCategoryId === SC_LEAK_SEALING
            ? "sealing"
            : "fullhome";

    csvBuckets[bucket]!.push({
      id: s.id,
      name: s.name,
      slug: slugify(s.name),
      serviceTypeId: ST_HOME_CLEANING,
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
      duration: snap15(s.duration),
      revisitDays: 0,
      displayOrder: s.displayOrder,
      status: "Active",
      isActive: true,
      previewStatus: "published",
      homeImage: s.imageUrl,
      listImage: s.imageUrl,
      detailImage: s.imageUrl,
      imageUrl: s.imageUrl,
      keyPoints: JSON.stringify(s.keyPoints),
      brands: "[]",
      processSteps: JSON.stringify(s.processSteps),
      additionalServices: "[]",
    });
  }

  console.log("4) Writing Living & Leak/Gap Sealing add-ons (zero pest control)...");
  const newAddons = [
    { id: "addon-lb-cushion", categoryId: CAT_LIVING, title: "Cushion deep cleaning (set of 5)", price: 249, duration: 30, imageUrl: uploaded.living_sofa },
    { id: "addon-lb-stain-protect", categoryId: CAT_LIVING, title: "Fabric stain protection coat", price: 399, duration: 30, imageUrl: uploaded.living_sofa },
    { id: "addon-lb-curtain-vac", categoryId: CAT_LIVING, title: "Curtain vacuuming (per panel)", price: 149, duration: 15, imageUrl: uploaded.full_home_interior },
    { id: "addon-lb-ottoman", categoryId: CAT_LIVING, title: "Ottoman / single chair shampoo", price: 149, duration: 15, imageUrl: uploaded.living_sofa },
    { id: "addon-lgs-extra-joint", categoryId: CAT_BATHROOM, title: "Extra silicone joint seal (per joint)", price: 149, duration: 15, imageUrl: EXISTING_CLD.bathroom_grout },
    { id: "addon-lgs-antifungal", categoryId: CAT_BATHROOM, title: "Anti-fungal corner sealing", price: 199, duration: 30, imageUrl: EXISTING_CLD.bathroom_grout },
  ];

  for (const a of newAddons) {
    await db.doc(`additionalServices/${a.id}`).set(
      {
        title: a.title,
        name: a.title,
        serviceName: a.title,
        categoryId: a.categoryId,
        serviceTypeId: ST_HOME_CLEANING,
        price: a.price,
        duration: a.duration,
        itemKind: "additional_service",
        imageUrl: a.imageUrl,
        image: a.imageUrl,
        status: "Active",
        isActive: true,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  console.log("5) Wiring ALL 6 /cleaning homeSections...");
  const sections = [
    {
      id: "cleaning_bathroom_section",
      title: "Deep Bathroom Cleaning",
      subtitle: "Intense machine scrubbing, anti-microbial plans & grout care",
      categoryId: CAT_BATHROOM,
      serviceCategoryId: "",
      itemIds: [
        "hc-bath-intense-cleaning",
        "hc-bath-antimicrobial",
        "hc-bath-move-in-cleaning",
        "5KEv1e7FvKW7gFv9Q2Ay",
        "25HlE8kCGTNP41lJEsoU",
        "CmZBjeswCO32FayYyEAs",
        "hc-bath-grout-care",
        "hc-bath-marble-bathroom",
      ],
      displayOrder: 1,
      viewAllPath: `/categories/${CAT_BATHROOM}`,
    },
    {
      id: "cleaning_kitchen_section",
      title: "Kitchen Cleaning",
      subtitle: "Complete kitchen steam degreasing, chimney, stove & appliances",
      categoryId: CAT_KITCHEN,
      serviceCategoryId: "",
      itemIds: [
        "QuJCQY2iw7Q5cOhMn5AV",
        "hc-kitchen-complete-disinfection",
        "hc-kitchen-regular-chimney-stove",
        "hc-kitchen-regular-chimney",
        "hc-kitchen-fridge-cleaning",
        "hc-kitchen-microwave-cleaning",
        "hc-kitchen-gas-stove-cleaning",
        "hc-kitchen-cabinets-tiles-sink",
      ],
      displayOrder: 2,
      viewAllPath: `/categories/${CAT_KITCHEN}`,
    },
    {
      id: "cleaning_living_section",
      title: "Living & Bedroom Cleaning",
      subtitle: "Fabric sofa, mattress, dining set & ceiling fan cleaning",
      categoryId: CAT_LIVING,
      serviceCategoryId: "",
      itemIds: livingServices.map((s) => s.id),
      displayOrder: 3,
      viewAllPath: `/categories/${CAT_LIVING}`,
    },
    {
      id: "cleaning_fullhome_section",
      title: "Full Home / By Room Cleaning",
      subtitle: "Furnished & unfurnished apartments and bungalows",
      categoryId: CAT_FULL_HOME,
      serviceCategoryId: "",
      itemIds: fullHomeServices.map((s) => s.id),
      displayOrder: 4,
      viewAllPath: `/categories/${CAT_FULL_HOME}`,
    },
    {
      id: "cleaning_marble_section",
      title: "Floor & Marble Polishing",
      subtitle: "Diamond grinding, silicate polishing & machine buffing",
      categoryId: CAT_FULL_HOME,
      serviceCategoryId: SC_MARBLE,
      itemIds: [
        "hc-floor-marble-polishing-options",
        "YgwPudw03wkXNqGaeQB0",
        "oMXf21vjRaKhWh5Z2jVD",
        "3h0DXCw7sqgKiRApPdUI",
        "hSkuxxJNY5jvg0tM77ow",
      ],
      displayOrder: 5,
      viewAllPath: `/categories/${CAT_FULL_HOME}`,
    },
    {
      id: "cleaning_sealing_section",
      title: "Leak & Gap Sealing",
      subtitle: "Tile joint grouting, sink & shower silicone sealing",
      categoryId: CAT_BATHROOM,
      serviceCategoryId: SC_LEAK_SEALING,
      itemIds: [
        "hc-leak-gap-sealing",
        "hc-bath-grout-care",
      ],
      displayOrder: 6,
      viewAllPath: `/categories/${CAT_BATHROOM}`,
    },
  ];

  for (const sec of sections) {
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
        serviceTypeId: ST_HOME_CLEANING,
        categoryId: sec.categoryId,
        serviceCategoryId: sec.serviceCategoryId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  console.log("6) Writing updated CSV templates to docs/catalog/...");
  const csvHeaders = [
    "id", "name", "slug", "serviceTypeId", "serviceType", "categoryId", "category",
    "serviceCategoryId", "serviceCategory", "description", "hasVariations", "variations",
    "price", "originalPrice", "visitingCharge", "duration", "revisitDays", "displayOrder",
    "status", "isActive", "previewStatus", "homeImage", "listImage", "detailImage",
    "imageUrl", "keyPoints", "brands", "processSteps", "additionalServices",
  ];
  const docsDir = path.resolve(import.meta.dirname, "../../docs/catalog");
  writeCsv(path.join(docsDir, "living-bedroom-cleaning-import.csv"), csvHeaders, csvBuckets.living!);
  writeCsv(path.join(docsDir, "full-home-cleaning-import.csv"), csvHeaders, csvBuckets.fullhome!);
  writeCsv(path.join(docsDir, "floor-polishing-options-import.csv"), csvHeaders, csvBuckets.floor!);
  writeCsv(path.join(docsDir, "leak-gap-sealing-import.csv"), csvHeaders, csvBuckets.sealing!);

  // Re-export ALL active Home Cleaning add-ons from Firestore so cockroach addons are completely gone from CSV too
  const allAddonsSnap = await db
    .collection("additionalServices")
    .where("serviceTypeId", "==", ST_HOME_CLEANING)
    .get();
  writeCsv(
    path.join(docsDir, "home-cleaning-addons.csv"),
    ["id", "categoryId", "serviceTypeId", "title", "price", "duration", "itemKind", "imageUrl", "status"],
    allAddonsSnap.docs.map((d) => {
      const a = d.data();
      return {
        id: d.id,
        categoryId: a.categoryId,
        serviceTypeId: a.serviceTypeId,
        title: a.title || a.name,
        price: a.price,
        duration: a.duration,
        itemKind: a.itemKind || "additional_service",
        imageUrl: a.imageUrl || a.image || "",
        status: a.status || "Active",
      };
    }),
  );

  console.log("DONE:", {
    updatedServices: allServices.length,
    variationsSynced: allServices.reduce((n, s) => n + (s.variations?.length || 0), 0),
    newAddons: newAddons.length,
    totalHomeCleaningAddons: allAddonsSnap.size,
    cleaningHomeSections: sections.length,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
