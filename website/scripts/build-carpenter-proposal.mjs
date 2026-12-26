/**
 * Builds D:\repair-series\website\scripts\carpenter-catalogue-proposal.json
 * directly from the audited Firestore dump (zero typo risk on doc IDs).
 *
 * Every proposed price is clearly flagged:
 *   priceApprovalStatus: "PENDING_ADMIN_REVIEW"
 * and benchmarked against Urban Company Mumbai with Repair Series adjustments
 * (typically ~10-15% lower or aligned to existing Repair Series rates for
 * Gurugram / Hyderabad / Aligarh — ALWAYS subject to Admin approval).
 */
import fs from "node:fs";
import path from "node:path";

const AUDIT_FILE =
  "C:\\Users\\vivex\\.gemini\\antigravity\\brain\\1732c27e-6fe0-49d3-98f5-a85b901b7692\\.system_generated\\steps\\461\\output.txt";
const OUT_FILE = path.resolve(
  process.cwd(),
  "scripts/carpenter-catalogue-proposal.json",
);

const raw = fs.readFileSync(AUDIT_FILE, "utf8");
const start = raw.indexOf("=== CARPENTER SERVICES (80) ===") + "=== CARPENTER SERVICES (80) ===".length;
const end = raw.indexOf("=== STANDALONE CARPENTER VARIATIONS");
const existingServices = JSON.parse(raw.slice(start, end).trim());
const existingById = Object.fromEntries(existingServices.map((s) => [s.id, s]));

const CAT_ID = "xOqPsy43aHE7MdVAhwPv";
const ST_ID = "YAgJ3B8Gr5oABmwK6jhY";

// Existing 12 serviceCategory IDs
const SC = {
  WOODEN_DOOR: "rutv27eiF3Y5T1sH7xQh",
  CUPBOARD_DRAWER: "Mt9xCJWBtrNAt3jN0y3B",
  DECOR_MIRROR: "0tCueKZiUZ3hTrWMHvRM",
  SHELF_CABINET: "TDSoj3cTPrtVVN27H1gH",
  LOCK_HINGE: "pEjRlqXjCsjSiEK6VbvY",
  CURTAIN_WINDOW: "GEcohfW1yLx44GYwxbmz",
  FURNITURE_REPAIR: "2tzmhyTzFdFwAkw6mJAW",
  FURNITURE_ASSEMBLY: "cEI7ajVKejMu187s3QIj",
  KITCHEN_FITTINGS: "CrEu5bakvYMyR6gST2nq",
  BATH_FITTINGS: "vUsioNEA7WsX9SYXKr7U",
  BALCONY_FITTINGS: "SFTh1io5vLyMUHBGeHc9",
  OTHER: "yejlajiCmb4AYxsJhBRk",
};

const serviceCategories = [
  {
    id: SC.WOODEN_DOOR,
    name: "Wooden Door",
    slug: "wooden-door",
    description: "Repair, alignment, installation and hardware fitting for main doors, bedroom doors and sliding wooden doors.",
    displayOrder: 1,
    imageKey: "wooden_door",
    imageAlt: "Carpenter repairing a wooden door hinge",
  },
  {
    id: SC.CUPBOARD_DRAWER,
    name: "Cupboard & Drawer",
    slug: "cupboard-drawer",
    description: "Wardrobe hinge fixes, sliding track repair, drawer channels, handles, rods and magnetic catches.",
    displayOrder: 2,
    imageKey: "cupboard_drawer",
    imageAlt: "Carpenter repairing concealed wardrobe cupboard hinges",
  },
  {
    id: SC.DECOR_MIRROR,
    name: "Décor & Mirror",
    slug: "decor-mirror",
    description: "Precision wall mounting for photo frames, paintings, clocks, decorative items and mirrors.",
    displayOrder: 3,
    imageKey: "decor_mirror",
    imageAlt: "Carpenter leveling a framed wall artwork beside a mirror",
  },
  {
    id: SC.SHELF_CABINET,
    name: "Shelf & Cabinet",
    slug: "shelf-cabinet",
    description: "Drilling, assembly and secure wall mounting for floating wooden, glass and corner shelves and cabinets.",
    displayOrder: 4,
    imageKey: "shelf_cabinet",
    imageAlt: "Carpenter leveling a floating wooden wall shelf",
  },
  {
    id: SC.LOCK_HINGE,
    name: "Lock & Hinge",
    slug: "lock-hinge",
    description: "Lock repair, mortise and cylindrical lock installation, hinges, latches, tower bolts and channels.",
    displayOrder: 5,
    imageKey: "lock_hinge",
    imageAlt: "Carpenter installing a brushed steel mortise door lock",
  },
  {
    id: SC.CURTAIN_WINDOW,
    name: "Curtain & Window",
    slug: "curtain-window",
    description: "Curtain rod brackets, window blinds, mosquito mesh, window alignment, latches and AC frame fitting.",
    displayOrder: 6,
    imageKey: "curtain_window",
    imageAlt: "Carpenter installing a double curtain rod bracket",
  },
  {
    id: SC.FURNITURE_REPAIR,
    name: "Furniture Repair",
    slug: "furniture-repair",
    description: "On-site carpentry fixes for squeaky or loose wooden beds, chairs, tables, sofas and buffers.",
    displayOrder: 7,
    imageKey: "furniture_repair",
    imageAlt: "Carpenter repairing a solid wood bed frame joint",
  },
  {
    id: SC.FURNITURE_ASSEMBLY,
    name: "Furniture Assembly",
    slug: "furniture-assembly",
    description: "Flat-pack assembly and leveling for beds, wardrobes, study tables, shoe cabinets, chairs and mandirs.",
    displayOrder: 8,
    imageKey: "furniture_assembly",
    imageAlt: "Carpenter assembling a modular flat-pack wooden wardrobe",
  },
  {
    id: SC.KITCHEN_FITTINGS,
    name: "Kitchen Fittings",
    slug: "kitchen-fittings",
    description: "Modular kitchen hinges, telescopic channels, hydraulic lifts, utensil racks and kitchen shelf mounting.",
    displayOrder: 9,
    imageKey: "kitchen_fittings",
    imageAlt: "Carpenter installing a stainless steel modular kitchen basket",
  },
  {
    id: SC.BATH_FITTINGS,
    name: "Bath Fittings & Mirrors",
    slug: "bath-fittings-mirrors",
    description: "Secure drilling and installation for bathroom mirrors, mirror cabinets, towel racks and soap holders.",
    displayOrder: 10,
    imageKey: "bath_fittings",
    imageAlt: "Technician leveling a framed bathroom mirror on tile wall",
  },
  {
    id: SC.BALCONY_FITTINGS,
    name: "Balcony Fittings",
    slug: "balcony-fittings",
    description: "Wall and ceiling cloth drying hangers, pulley racks, drying ropes and heavy-duty ceiling fasteners.",
    displayOrder: 11,
    imageKey: "balcony_fittings",
    imageAlt: "Technician installing a ceiling-mounted cloth drying hanger",
  },
  {
    id: SC.OTHER,
    name: "Other Carpentry Services",
    slug: "other-carpentry-services",
    description: "At-home carpenter inspection, measurements, custom woodwork consultation and minor handyman repairs.",
    displayOrder: 12,
    imageKey: "consultation",
    imageAlt: "Carpenter taking measurements for custom home woodwork",
  },
];

// Helpers to build consistent variation objects
function v(id, title, ucMumbaiPrice, proposedPrice, duration, tagline, description, imageKey = undefined) {
  return {
    id,
    title,
    tagline,
    description,
    ucMumbaiBenchmark: ucMumbaiPrice,
    proposedPrice,
    existingPrice: null,
    duration,
    imageKey,
    status: "Active",
    priceApprovalStatus: "PENDING_ADMIN_REVIEW",
  };
}

function svc(opts) {
  const existing = existingById[opts.id] || null;
  const minVarPrice =
    opts.variations && opts.variations.length
      ? Math.min(...opts.variations.map((x) => x.proposedPrice))
      : null;
  return {
    id: opts.id,
    createIfMissing: !existing,
    existingName: existing ? existing.name : null,
    existingPrice: existing ? existing.price : null,
    existingDuration: existing ? existing.duration : null,
    name: opts.name,
    slug: opts.slug,
    serviceCategoryId: opts.serviceCategoryId,
    isPackage: Boolean(opts.isPackage),
    displayOrder: opts.displayOrder,
    duration: opts.duration,
    revisitDays: 30,
    proposedPrice: opts.proposedPrice ?? minVarPrice,
    ucMumbaiBenchmark: opts.ucMumbaiBenchmark ?? null,
    priceApprovalStatus: "PENDING_ADMIN_REVIEW",
    imageKey: opts.imageKey,
    imageAlt: opts.imageAlt || `${opts.name} service by Repair Series`,
    shortDescription: opts.shortDescription || opts.description.slice(0, 145),
    description: opts.description,
    keyPoints: opts.keyPoints || [
      "Verified carpenter with professional tools",
      "Post-service cleanup included",
      "30-day service warranty on workmanship",
    ],
    extraPoint:
      opts.extraPoint ||
      "Hardware, spare parts and raw materials are charged separately at actuals if required.",
    seoTitle: opts.seoTitle || `${opts.name} at Home | Repair Series`,
    seoDescription: opts.seoDescription || opts.description.slice(0, 155),
    searchKeywords: opts.searchKeywords || [],
    variations: opts.variations || [],
  };
}

// Duplicate / redundant docs to safely deactivate (Status: Inactive — NEVER deleted!)
const duplicateDeactivations = [
  {
    id: "Hy9XEPDgqNNFfY3fBfCY",
    consolidatedInto: "3WoIziOIhde33n7l3NVs",
    reason: "Duplicate of New Wooden Door Installation (3WoIziOIhde33n7l3NVs); had corrupted 59-min duration.",
  },
  {
    id: "PiEm0L63yeye2h9imTHm",
    consolidatedInto: "HNJWfYfD8tBoAGqbAJKu",
    reason: "Duplicate of Door Hinge Repair & Replacement (HNJWfYfD8tBoAGqbAJKu).",
  },
  {
    id: "dgNJFH9LsPJZX5SYBlUr",
    consolidatedInto: "HNJWfYfD8tBoAGqbAJKu",
    reason: "Overlapping Hinge Repair service; consolidated into Hinge Repair & Replacement under Lock & Hinge / Wooden Door.",
  },
  {
    id: "Yb768rs5oBBL1d4bWexS",
    consolidatedInto: "WGa1cqbtN5DBxljrKKJS",
    reason: "Duplicate of Door Lock Replacement & Installation (WGa1cqbtN5DBxljrKKJS).",
  },
  {
    id: "TINGSyR8SsG02530QFBH",
    consolidatedInto: "3Cub3BsiFdTN3bQ6635Z",
    reason: "Already-Inactive duplicate of Door Closer Repair & Replacement.",
  },
  {
    id: "CbBUPdhzhidyg2FQ3o0g",
    consolidatedInto: "qhqCgvweQErq4n8RrHah",
    reason: "Redundant Wardrobe Channel service; consolidated as variations in Channel Repair & Replacement.",
  },
  {
    id: "kWT82RAX5o4mFEiVNFR1",
    consolidatedInto: "qhqCgvweQErq4n8RrHah",
    reason: "Redundant Drawer Channel service; consolidated as variations in Channel Repair & Replacement.",
  },
  {
    id: "2BAxbdLgAVInXbKDKy1r",
    consolidatedInto: "GqjPmwOcVQEm60fj0nCW",
    reason: "Duplicate consultation service (₹249, 49m); consolidated into Carpenter Inspection & Consultation (GqjPmwOcVQEm60fj0nCW).",
  },
  {
    id: "9KnnsGO531EG7puAIHO2",
    consolidatedInto: "WqnMcPQoFYzAMosdBfAg",
    reason: "Door Alignment consolidated as a variation inside Wooden Door Repair (WqnMcPQoFYzAMosdBfAg).",
  },
  {
    id: "Ms99nvTi6vP3gSvfLOZQ",
    consolidatedInto: "WqnMcPQoFYzAMosdBfAg",
    reason: "Sliding Door Repair consolidated as a variation inside Wooden Door Repair (WqnMcPQoFYzAMosdBfAg).",
  },
  {
    id: "i3zCujUgwyJ1STVy2owK",
    consolidatedInto: "WqnMcPQoFYzAMosdBfAg",
    reason: "Sliding Door Alignment consolidated into Wooden Door Repair (WqnMcPQoFYzAMosdBfAg).",
  },
  {
    id: "w7H1w0QJ1W6iCSFtSBO0",
    consolidatedInto: "3WoIziOIhde33n7l3NVs",
    reason: "Sliding Door Installation consolidated as a variation inside New Wooden Door Installation (3WoIziOIhde33n7l3NVs).",
  },
  {
    id: "CtpqeLNAI2fi9r1QmoPT",
    consolidatedInto: "WGa1cqbtN5DBxljrKKJS",
    reason: "Tower Bolt Replacement consolidated as a variation in Door Lock Replacement & Installation.",
  },
  {
    id: "EIfXpFr1aKb4flzjawko",
    consolidatedInto: "WGa1cqbtN5DBxljrKKJS",
    reason: "Latch Bolt Replacement consolidated as a variation in Door Lock Replacement & Installation.",
  },
  {
    id: "bATrdz7Ib1ZrG3cw312W",
    consolidatedInto: "WGa1cqbtN5DBxljrKKJS",
    reason: "Chain Latch Installation consolidated as a variation in Door Lock Replacement & Installation.",
  },
  {
    id: "sMAT8F3fiNXQfPeAteAw",
    consolidatedInto: "WGa1cqbtN5DBxljrKKJS",
    reason: "Handle Lock Repair/Replacement consolidated as a variation in Door Lock Replacement & Installation.",
  },
  {
    id: "PewFxvOCvssuHrQnlQCq",
    consolidatedInto: "WGa1cqbtN5DBxljrKKJS",
    reason: "Sliding Door Lock Replacement consolidated as a variation in Door Lock Replacement & Installation.",
  },
  {
    id: "HZBpENwrWnR0O9ziaQ6w",
    consolidatedInto: "W3RVkbnABMx1dLAohiQl",
    reason: "Door Stopper Replacement consolidated as a variation in Door Accessories & Mesh Installation.",
  },
  {
    id: "3Cub3BsiFdTN3bQ6635Z",
    consolidatedInto: "W3RVkbnABMx1dLAohiQl",
    reason: "Door Closer Repair/Replacement consolidated as overhead/concealed closer variations in Door Accessories & Mesh Installation.",
  },
  {
    id: "HGf5LSTy4UrgmlmyUsvo",
    consolidatedInto: "8zUaHGEDzLyuAp3K7qRp",
    reason: "Wardrobe Handle Rod consolidated into Cupboard Repair & Installation variations.",
  },
  {
    id: "ZcmTq8DUqp4q7MMP535g",
    consolidatedInto: "8zUaHGEDzLyuAp3K7qRp",
    reason: "Wardrobe Handle Replacement consolidated into Cupboard Repair & Installation variations.",
  },
  {
    id: "I75zD0DCNJciQ84bmLvj",
    consolidatedInto: "oz76OIbLl3OuOohLHwXN",
    reason: "Magnetic Catch Replacement consolidated into Cupboard & Drawer Locks variations.",
  },
];

// Active canonical services (existing IDs preserved + missing UC-benchmarked items)
const services = [
  // === 1. WOODEN DOOR ===
  svc({
    id: "GXV7ZyMsnPAhPwR70WZE",
    name: "Wooden Door Maintenance Combo",
    slug: "wooden-door-maintenance-combo",
    serviceCategoryId: SC.WOODEN_DOOR,
    isPackage: true,
    displayOrder: 1,
    duration: 120,
    proposedPrice: 899,
    ucMumbaiBenchmark: 999,
    imageKey: "wooden_door",
    description:
      "Bundle new door installation, alignment fixes, hinge repairs, lock fitting and door accessories in one scheduled visit for smoother operation and better value. Final quote depends on selected tasks; hardware and spare parts are billed separately.",
    keyPoints: [
      "Combines door repair, alignment, lock & accessory tasks",
      "Up to 10% package savings on orders above ₹300",
      "Single carpenter visit with complete cleanup",
      "30-day warranty on workmanship",
    ],
    searchKeywords: ["wooden door combo", "door maintenance package", "door repair bundle"],
  }),
  svc({
    id: "WqnMcPQoFYzAMosdBfAg",
    name: "Wooden Door Repair",
    slug: "wooden-door-repair",
    serviceCategoryId: SC.WOODEN_DOOR,
    displayOrder: 2,
    duration: 45,
    imageKey: "wooden_door",
    description:
      "Resolve jammed, swollen, noisy or misaligned wooden doors at home. Our carpenter inspects the door frame, hinges, latches and clearance before repairing the issue so your door opens and shuts cleanly. Replacement hardware is extra if needed.",
    searchKeywords: ["wooden door repair", "door alignment", "door jamming repair", "swollen door repair", "sliding door repair"],
    variations: [
      v("wd-rep-alignment", "Door Alignment", 199, 179, 30, "Fix sagging or rubbing doors", "Adjusts hinges and screws so the door sits straight and closes smoothly without scraping the frame."),
      v("wd-rep-swelling", "Door Jamming / Swelling Repair", 299, 249, 45, "Planing & clearance adjustment", "Shaves or planes swollen wooden edges causing sticking during monsoon or humidity changes."),
      v("wd-rep-latch", "Tower Bolt / Latch Repair", 99, 89, 15, "Fix loose or misaligned latches", "Tightens, realigns or repairs stuck tower bolts and door latches for reliable locking."),
      v("wd-rep-stopper", "Door Bottom Stopper Repair", 99, 89, 15, "Stopper re-fixing & alignment", "Re-aligns or tightens loose bottom door stoppers and floor strikes."),
      v("wd-rep-handle", "Door Handle & Lock Repair", 199, 179, 30, "Fix stiff or jammed handle locks", "Diagnoses and repairs stuck lever handles, loose spindles and basic lock mechanisms."),
      v("wd-rep-hinge", "Door Hinge Repair (per hinge)", 199, 169, 30, "Tighten or fix creaky hinges", "Re-secures loose hinge screws, fills stripped holes and lubricates creaking hinges."),
      v("wd-rep-sliding", "Sliding Wooden Door Repair", 299, 279, 60, "Track cleaning & roller tuning", "Aligns sliding door rollers, cleans tracks and corrects derailed or heavy sliding shutters."),
    ],
  }),
  svc({
    id: "3WoIziOIhde33n7l3NVs",
    name: "New Wooden Door Installation",
    slug: "new-wooden-door-installation",
    serviceCategoryId: SC.WOODEN_DOOR,
    displayOrder: 3,
    duration: 120,
    imageKey: "wooden_door",
    description:
      "End-to-end fitting for a new flush, solid wood or sliding wooden door into an existing frame. Covers sizing checks, hinge mounting, alignment and lock cut-out readiness. Door shutter, frame and hardware must be supplied by the customer or billed separately.",
    searchKeywords: ["new door installation", "wooden door fitting", "sliding door installation"],
    variations: [
      v("wd-new-hinged", "Standard Wooden Door", 999, 899, 120, "Hinged door shutter fitting", "Installs one wooden door shutter onto an existing frame with proper gap leveling and hinge mounting."),
      v("wd-new-sliding", "Sliding Wooden Door", 999, 949, 150, "Track & shutter installation", "Mounts overhead sliding rail, hangs wooden shutter and calibrates soft movement and stoppers."),
    ],
  }),
  svc({
    id: "W3RVkbnABMx1dLAohiQl",
    name: "Door Accessories & Mesh Installation",
    slug: "door-accessories-mesh-installation",
    serviceCategoryId: SC.WOODEN_DOOR,
    displayOrder: 4,
    duration: 30,
    imageKey: "lock_hinge",
    description:
      "Professional fitting for door closers, stoppers, peepholes, latches and mesh screens. Our carpenter drills cleanly, levels each fitting and tests smooth operation. Accessories, closers and mesh sheets are charged separately if not already purchased.",
    searchKeywords: ["door closer installation", "door stopper", "peephole", "door mesh replacement"],
    variations: [
      v("wd-acc-chain", "Chain Latch Installation", 129, 119, 15, "Added entrance security", "Installs a customer-provided chain latch cleanly on wooden main doors."),
      v("wd-acc-latch", "Lockable Latch / Aldrop", 129, 119, 15, "Main or bedroom door", "Mounts a sturdy aldrop or lockable latch aligned accurately with the frame."),
      v("wd-acc-tower", "Tower Bolt Installation", 129, 119, 15, "Top or bottom door bolt", "Fits a new tower bolt for tight door closure."),
      v("wd-acc-stopper", "Bottom Door Stopper", 149, 129, 15, "Protects walls & holds doors", "Installs kick-down or magnetic bottom stopper with proper floor clearance."),
      v("wd-acc-peephole", "Door Viewer / Peephole", 129, 119, 30, "Clean core drilling & mount", "Drills the door panel carefully and mounts a wide-angle security peephole."),
      v("wd-acc-closer-oh", "Overhead Door Closer", 199, 189, 45, "Wall/surface mounted closer", "Installs and tunes hydraulic closing speed for an overhead door closer."),
      v("wd-acc-closer-conc", "Concealed Door Closer", 299, 279, 60, "Recessed hydraulic closer", "Chisels and installs a concealed closer neatly inside the door and frame."),
      v("wd-acc-mesh", "Door Mesh Replacement", 349, 319, 45, "Mosquito mesh frame re-fitting", "Replaces torn wire or fiber mesh on one standard wooden mesh door shutter."),
    ],
  }),

  // === 2. CUPBOARD & DRAWER ===
  svc({
    id: "Munng5099cKw8vrCvpyg",
    name: "Cupboard & Drawer Repair Combo",
    slug: "cupboard-drawer-repair-combo",
    serviceCategoryId: SC.CUPBOARD_DRAWER,
    isPackage: true,
    displayOrder: 1,
    duration: 45,
    proposedPrice: 139,
    ucMumbaiBenchmark: 149,
    imageKey: "cupboard_drawer",
    description:
      "Convenient bundle for fixing loose wardrobe hinges, sticky drawer channels, broken handles and sliding shutters in a single visit. Ideal for annual bedroom or kitchen cabinet tune-ups. Replacement channels, hinges and handles are extra.",
    searchKeywords: ["cupboard repair combo", "wardrobe maintenance", "drawer repair package"],
  }),
  svc({
    id: "8zUaHGEDzLyuAp3K7qRp",
    name: "Cupboard Repair & Installation",
    slug: "cupboard-repair-installation",
    serviceCategoryId: SC.CUPBOARD_DRAWER,
    displayOrder: 2,
    duration: 30,
    imageKey: "cupboard_drawer",
    description:
      "Fix sagging cupboard shutters, noisy concealed hinges, broken handles, hanger rods and jammed sliding wardrobe doors. Our carpenter inspects alignment and hardware condition before servicing. Spare parts are billed separately if replaced.",
    searchKeywords: ["cupboard repair", "wardrobe hinge replacement", "sliding wardrobe repair", "cupboard handle"],
    variations: [
      v("cb-handle", "Handle Repair / Replacement", 99, 89, 15, "Cupboard or wardrobe handle", "Tightens loose handles or replaces damaged ones with matching screw spacing."),
      v("cb-rod", "Wardrobe Hanger Rod Install", 99, 99, 30, "Clothes hanging rod & brackets", "Mounts a wardrobe rod securely with end brackets for heavy clothing loads."),
      v("cb-hinge", "Hinge Repair / Replace (up to 2)", 149, 139, 30, "Concealed or auto-close hinges", "Adjusts alignment or replaces up to 2 damaged hinges on one cupboard door."),
      v("cb-chan-reg", "Regular Channel Repair", 199, 179, 30, "Standard telescopic slide", "Repairs or replaces one pair of standard drawer/cupboard channels."),
      v("cb-chan-soft", "Soft-Close Channel Repair", 299, 269, 45, "Damped telescopic slide", "Aligns or replaces one pair of soft-close heavy-duty channels."),
      v("cb-sliding", "Sliding Door Repair", 349, 319, 60, "Wardrobe track & wheels", "Repairs off-track sliding wardrobe shutters, tightens rollers and clears jammed rails."),
    ],
  }),
  svc({
    id: "Dnl0mH0j7Ob8jUTQDXkt",
    name: "Drawer Repair & Installation",
    slug: "drawer-repair-installation",
    serviceCategoryId: SC.CUPBOARD_DRAWER,
    displayOrder: 3,
    duration: 30,
    imageKey: "cupboard_drawer",
    description:
      "Restore smooth, quiet opening for stuck, crooked or broken bedroom, desk and kitchen drawers. Covers handle changes, drawer lock fitting and telescopic channel servicing. Hardware parts are charged extra at actuals.",
    searchKeywords: ["drawer repair", "drawer channel replacement", "drawer lock", "stuck drawer"],
    variations: [
      v("dr-handle", "Drawer Handle Repair / Replace", 89, 79, 15, "Single drawer handle", "Secures loose drawer pulls or fits a new handle cleanly."),
      v("dr-lock", "Drawer Lock Installation", 149, 139, 30, "Keyed cam or drawer lock", "Installs or replaces a single drawer lock and tests smooth key engagement."),
      v("dr-chan-reg", "Regular Channel Repair", 199, 179, 30, "Standard ball-bearing rail", "Fixes or replaces one pair of standard metal drawer runners."),
      v("dr-chan-soft", "Soft-Close Channel Repair", 299, 269, 45, "Smooth soft-close runner", "Installs or services one pair of soft-close drawer channels."),
    ],
  }),

  // === 3. DÉCOR & MIRROR ===
  svc({
    id: "eI6hrfyjFvo2Gkxil9N4",
    name: "Décor & Mirror Mounting Combo",
    slug: "decor-mirror-mounting-combo",
    serviceCategoryId: SC.DECOR_MIRROR,
    isPackage: true,
    displayOrder: 1,
    duration: 30,
    proposedPrice: 79,
    ucMumbaiBenchmark: 79,
    imageKey: "decor_mirror",
    description:
      "Save time and money by combining wall frames, clocks, paintings, mirrors and small floating shelves in a single visit. Ideal for new homes and room makeovers. Porcelain tile drilling bits and special anchors may cost extra.",
    searchKeywords: ["decor installation combo", "wall frame hanging package", "mirror mounting bundle"],
  }),
  svc({
    id: "c92ufC34fBG487zwp6EJ",
    name: "Décor Installation (Small Items)",
    slug: "decor-installation-small",
    serviceCategoryId: SC.DECOR_MIRROR,
    displayOrder: 2,
    duration: 15,
    imageKey: "decor_mirror",
    description:
      "Neat, level wall mounting for lightweight items up to 8 × 8 inches such as photo frames, wall clocks, key holders and small plaques. Includes basic wall plugs and screws; specialized anchors for tiles or gypsum walls are extra.",
    searchKeywords: ["small photo frame hanging", "clock installation", "key holder mount"],
    variations: [
      v("dec-sm-1", "1 Item (up to 8×8 in)", 79, 79, 15, "Single small wall item", "Precision drilling and leveling for 1 photo frame, clock or key holder."),
      v("dec-sm-2", "2 Items", 158, 149, 15, "Two small wall items", "Hanging and alignment for 2 lightweight décor items."),
      v("dec-sm-3", "3 Items", 237, 219, 30, "Three small wall items", "Hanging and alignment for 3 lightweight décor items."),
      v("dec-sm-4", "4 Items", 316, 289, 30, "Four small wall items", "Gallery alignment for 4 small frames or wall accents."),
      v("dec-sm-6", "6 Items", 474, 419, 45, "Six small wall items", "Coordinated spacing and mounting for 6 small décor pieces."),
      v("dec-sm-8", "8 Items", 632, 549, 60, "Eight small wall items", "Full mini gallery-wall installation for 8 small pieces."),
    ],
  }),
  svc({
    id: "G3kmQ1SJOOSwdzpAQvQF",
    name: "Décor Installation (Large Items)",
    slug: "decor-installation-large",
    serviceCategoryId: SC.DECOR_MIRROR,
    displayOrder: 3,
    duration: 30,
    imageKey: "decor_mirror",
    description:
      "Secure drilling and spirit-level alignment for large frames, heavy canvases, wall art, oversized clocks and panels larger than 8 × 8 inches. Special anchors for hollow/gypsum walls or porcelain tiles are billed separately.",
    searchKeywords: ["large frame installation", "heavy painting mount", "wall art hanging"],
    variations: [
      v("dec-lg-1", "1 Large Item (> 8×8 in)", 129, 119, 15, "Single heavy/large piece", "Level mounting for 1 large painting, frame or decorative panel."),
      v("dec-lg-2", "2 Large Items", 258, 229, 30, "Two large wall items", "Aligned installation for 2 large artworks or panels."),
      v("dec-lg-3", "3 Large Items", 387, 339, 45, "Three large wall items", "Balanced mounting for 3 large wall frames."),
      v("dec-lg-4", "4 Large Items", 516, 449, 60, "Four large wall items", "Complete large-format wall installation for 4 items."),
      v("dec-lg-6", "6 Large Items", 774, 649, 75, "Six large wall items", "Aligned mounting for 6 large artworks or frames."),
    ],
  }),
  svc({
    id: "GYaaLZr7Ws611onWNcGj",
    name: "Mirror Installation",
    slug: "mirror-installation",
    serviceCategoryId: SC.DECOR_MIRROR,
    displayOrder: 4,
    duration: 30,
    imageKey: "bath_fittings",
    description:
      "Safe, bubble-level wall mounting for dressing, living room and bathroom mirrors. Our carpenter checks wall strength and fastener placement to prevent slippage. Porcelain tile drilling requires specialized bits at an additional charge.",
    extraPoint: "Porcelain or vitrified tile drilling may require special diamond bits charged extra. Mirror hardware brackets are charged separately if not supplied.",
    searchKeywords: ["mirror installation", "wall mirror mounting", "dressing mirror fitting"],
    variations: [
      v("mir-sm", "Small Mirror (up to 2 × 3 ft)", 149, 139, 30, "Vanity or washbasin mirror", "Secure drilling and leveling for one mirror up to 2 × 3 ft."),
      v("mir-lg", "Large Mirror (up to 2 × 6 ft)", 399, 349, 45, "Full-length or statement mirror", "Heavy-duty anchoring and level installation for one mirror up to 2 × 6 ft."),
    ],
  }),

  // === 4. SHELF & CABINET ===
  svc({
    id: "Dr90fJYpRE5kDPQmm1bF",
    name: "Shelves & Cabinets Combo",
    slug: "shelves-cabinets-combo",
    serviceCategoryId: SC.SHELF_CABINET,
    isPackage: true,
    displayOrder: 1,
    duration: 30,
    proposedPrice: 99,
    ucMumbaiBenchmark: 99,
    imageKey: "shelf_cabinet",
    description:
      "Combine floating shelf installations, wall cabinet mounting and mirror cabinet fittings into one convenient visit. Ideal for bedrooms, living rooms and bathrooms. Special tile drilling bits and anchors are extra if needed.",
    searchKeywords: ["shelf cabinet combo", "wall storage package", "cabinet mounting bundle"],
  }),
  svc({
    id: "TfCYb7JID87TQqMGfUNW",
    name: "Shelf Installation",
    slug: "shelf-installation",
    serviceCategoryId: SC.SHELF_CABINET,
    displayOrder: 2,
    duration: 30,
    imageKey: "shelf_cabinet",
    description:
      "Level, sturdy wall mounting for floating wooden shelves, corner shelves and glass shelves. Includes standard wall plugs and alignment checks. Porcelain tiles require special drilling bits at extra cost; brackets/shelves are customer-supplied.",
    extraPoint: "Porcelain or granite tile drilling may require specialized bits charged separately.",
    searchKeywords: ["shelf installation", "floating wooden shelf", "glass shelf mounting", "corner shelf"],
    variations: [
      v("sh-corner", "Corner Shelf", 99, 99, 15, "Bathroom or kitchen corner", "Secure drilling and leveling for one corner shelf."),
      v("sh-glass", "Glass Floating Shelf", 149, 139, 30, "Glass shelf with clamps", "Careful mounting of glass brackets and tightening without cracking."),
      v("sh-wood", "Wooden Floating Shelf", 179, 159, 30, "Standard wooden wall shelf", "Marks, drills and levels one wooden shelf with sturdy fasteners."),
    ],
  }),
  svc({
    id: "MMQN4GrgBOUpcqp5pC6R",
    name: "Wall Cabinet Assembly & Installation",
    slug: "wall-cabinet-assembly-installation",
    serviceCategoryId: SC.SHELF_CABINET,
    displayOrder: 3,
    duration: 45,
    imageKey: "shelf_cabinet",
    description:
      "Assembles flat-pack wall cabinets and mounts them safely onto masonry walls with proper leveling and load-bearing anchors. Suitable for living rooms, kitchens and utility spaces. Wall anchors or heavy brackets may cost extra.",
    searchKeywords: ["wall cabinet installation", "hanging cabinet assembly", "tv wall cabinet"],
    variations: [
      v("wc-sm", "Small Cabinet (up to 2 × 2 ft)", 199, 189, 45, "Compact wall storage unit", "Assembly, leveling and mounting of one small wall cabinet."),
      v("wc-lg", "Large Cabinet (up to 4 × 3 ft)", 299, 279, 60, "Wide wall-mounted cabinet", "Assembly and heavy-duty anchoring of one large wall cabinet."),
    ],
  }),
  svc({
    id: "EZY8aTFnOJPE0TOUGzZf",
    name: "Cabinet Assembly",
    slug: "cabinet-assembly",
    serviceCategoryId: SC.SHELF_CABINET,
    displayOrder: 4,
    duration: 90,
    imageKey: "furniture_assembly",
    description:
      "Complete assembly and hinge alignment of one floor-standing flat-pack storage cabinet or crockery unit. Includes door leveling and post-work cleanup. Customer supplies cabinet hardware kit; missing spare parts are extra.",
    searchKeywords: ["cabinet assembly", "crockery unit assembly", "storage cabinet fitting"],
    variations: [
      v("cab-1d", "1-Door Cabinet", 499, 449, 60, "Single shutter unit", "Full assembly and leveling of a 1-door storage cabinet."),
      v("cab-2d", "2-Door Cabinet", 549, 499, 90, "Double shutter unit", "Full assembly and hinge alignment of a 2-door cabinet."),
      v("cab-3d", "3-Door Cabinet", 599, 549, 105, "Three shutter unit", "Full assembly and door leveling of a 3-door cabinet."),
      v("cab-glass", "Glass-Door Cabinet", 549, 499, 90, "Display or crockery cabinet", "Careful assembly of glass panels, hinges and magnetic catches."),
    ],
  }),

  // === 5. LOCK & HINGE ===
  svc({
    id: "EX6V5XvngjoxgSJ6vsec",
    name: "Door Locks Repair & Fitting Combo",
    slug: "door-locks-combo",
    serviceCategoryId: SC.LOCK_HINGE,
    isPackage: true,
    displayOrder: 1,
    duration: 30,
    proposedPrice: 99,
    ucMumbaiBenchmark: 99,
    imageKey: "lock_hinge",
    description:
      "Combine multiple door lock repairs, replacements, latch installations and cupboard locks into a single visit. Ideal after moving into a new home or upgrading security hardware. Lock units and spare parts are billed separately.",
    searchKeywords: ["door lock combo", "home lock upgrade", "latch and lock package"],
  }),
  svc({
    id: "hnPW7GBuzO6OT8J960Ee",
    name: "Hinges & Channels Repair Combo",
    slug: "hinges-channels-combo",
    serviceCategoryId: SC.LOCK_HINGE,
    isPackage: true,
    displayOrder: 2,
    duration: 45,
    proposedPrice: 139,
    ucMumbaiBenchmark: 149,
    imageKey: "cupboard_drawer",
    description:
      "Group squeaky door hinges, sagging wardrobe shutters, window hinges and jammed drawer channels in one carpenter appointment. Keeps doors and cabinets aligned smoothly. Spare hinges and channels cost extra.",
    searchKeywords: ["hinge channel combo", "wardrobe hinge bundle", "drawer slide package"],
  }),
  svc({
    id: "dFho6WKRMZEuBGfqL5yC",
    name: "Door Locks & Latches Repair",
    slug: "door-locks-latches-repair",
    serviceCategoryId: SC.LOCK_HINGE,
    displayOrder: 3,
    duration: 30,
    imageKey: "lock_hinge",
    description:
      "Repair jammed, loose or misaligned door locks, latches, tower bolts and round knobs. Our carpenter tests key turn, latch catch and strike plate alignment before completion. Replacement lock cylinders or parts are extra.",
    searchKeywords: ["door lock repair", "latch repair", "round knob lock repair", "tower bolt repair"],
    variations: [
      v("dlr-chain", "Chain Latch Repair", 99, 89, 15, "Fix loose chain guard", "Re-secures screws and aligns the sliding chain plate."),
      v("dlr-latch", "Lockable Latch / Aldrop Repair", 99, 89, 15, "Fix sticking aldrop", "Adjusts strike alignment and lubricates stiff latch movement."),
      v("dlr-tower", "Tower Bolt Repair", 99, 89, 15, "Realign jammed bolt", "Re-drills receiver hole or tightens loose tower bolt mounting."),
      v("dlr-handle", "Handle / Mortise Lock Repair", 199, 179, 30, "Fix lever or internal spring", "Services lever handle, spindle and strike catch for smooth locking."),
      v("dlr-knob", "Round Knob Lock Repair", 249, 219, 30, "Bedroom cylindrical lock", "Disassembles, adjusts and tests jammed cylindrical knob locks."),
    ],
  }),
  svc({
    id: "WGa1cqbtN5DBxljrKKJS",
    name: "Door Lock Replacement & Installation",
    slug: "door-lock-replacement-installation",
    serviceCategoryId: SC.LOCK_HINGE,
    displayOrder: 4,
    duration: 45,
    imageKey: "lock_hinge",
    description:
      "Clean, secure replacement or fresh installation of mortise handle locks, cylindrical knob locks, tower bolts, aldrops and chain latches. Lock hardware must be supplied by the customer or sourced at actual cost separately.",
    searchKeywords: ["door lock replacement", "mortise lock installation", "cylindrical lock", "main door lock", "safety lock"],
    variations: [
      v("dli-latch", "Lockable Latch / Aldrop", 129, 119, 30, "Replace or mount aldrop", "Fits a new lockable latch cleanly onto wooden door and frame."),
      v("dli-tower", "Tower Bolt", 129, 119, 15, "Top/bottom security bolt", "Mounts a new steel or brass tower bolt accurately."),
      v("dli-chain", "Chain Latch / Safety Lock", 129, 119, 15, "Entrance security chain", "Installs a safety chain latch on main entrance wooden doors."),
      v("dli-handle-rep", "Mortise / Handle Lock Replacement", 299, 279, 45, "Replace in existing slot", "Removes old lock body and fits a matching new mortise/handle lock."),
      v("dli-knob", "Cylindrical / Round Knob Lock", 499, 399, 45, "Fresh or replacement fit", "Core drills or swaps cylindrical knob lock and aligns strike plate."),
      v("dli-handle-new", "Main Door Handle Lock (New Fit)", 699, 599, 60, "New mortise pocket carving", "Chisels a fresh cavity on a wooden door to install a brand-new mortise handle lock."),
    ],
  }),
  svc({
    id: "oz76OIbLl3OuOohLHwXN",
    name: "Cupboard & Drawer Locks",
    slug: "cupboard-drawer-locks",
    serviceCategoryId: SC.LOCK_HINGE,
    displayOrder: 5,
    duration: 30,
    imageKey: "lock_hinge",
    description:
      "Install or repair magnetic catches, cupboard latches, wardrobe locks and keyed drawer locks to keep storage units secure and shut tightly. Hardware items are charged separately if not provided.",
    searchKeywords: ["cupboard lock", "wardrobe lock", "drawer lock", "magnetic catch"],
    variations: [
      v("cdl-mag", "Magnetic Catch Repair / Install", 99, 89, 15, "Keeps shutters firmly closed", "Replaces weak or misaligned magnetic door catches."),
      v("cdl-latch", "Cupboard Latch Repair / Install", 99, 89, 15, "Internal cabinet latch", "Fits or adjusts simple latch/tower bolt on cupboard doors."),
      v("cdl-drawer", "Drawer Lock Installation", 149, 139, 30, "Office or bedroom drawer", "Drills keyhole and mounts a new cam/deadbolt drawer lock."),
      v("cdl-cupboard", "Cupboard / Wardrobe Lock Install", 149, 139, 30, "Two-way or cam lock", "Installs a keyed wardrobe or cabinet lock with accurate striker fit."),
    ],
  }),
  svc({
    id: "HNJWfYfD8tBoAGqbAJKu",
    name: "Door Hinge Repair & Replacement",
    slug: "door-hinge-repair-replacement",
    serviceCategoryId: SC.LOCK_HINGE,
    displayOrder: 6,
    duration: 30,
    imageKey: "wooden_door",
    description:
      "Get professional repair or replacement of loose, noisy or damaged hinges on wooden doors, windows and cupboards. Our carpenter checks hinge mortise depth, screw grip and shutter balance so everything swings smoothly. Replacement hinges are extra.",
    searchKeywords: ["door hinge repair", "hinge replacement", "window hinge", "cupboard hinge"],
    variations: [
      v("hr-cupboard", "Cupboard Hinge Repair (up to 2)", 149, 139, 30, "Concealed auto-close hinges", "Tunes or replaces up to 2 wardrobe/cabinet hinges."),
      v("hr-window", "Window Hinge Repair / Replace", 149, 139, 30, "Wooden window hinge", "Fixes loose or rusted hinges on one wooden casement window."),
      v("hr-door-rep", "Door Hinge Repair (per hinge)", 199, 169, 30, "Tighten & align existing hinge", "Re-anchors loose screws and restores smooth door swing."),
      v("hr-door-new", "Door Hinge Replacement (per hinge)", 269, 229, 45, "Swap damaged butt hinge", "Removes worn hinge and mortise-fits a new heavy-duty hinge."),
    ],
  }),
  svc({
    id: "qhqCgvweQErq4n8RrHah",
    name: "Channel Repair & Replacement",
    slug: "channel-repair-replacement",
    serviceCategoryId: SC.LOCK_HINGE,
    displayOrder: 7,
    duration: 45,
    imageKey: "cupboard_drawer",
    description:
      "Fix bent, noisy or stuck telescopic runners on wardrobe and kitchen drawers. Covers alignment checks, screw reinforcement and pair replacement. New regular or soft-close channel hardware is charged separately.",
    searchKeywords: ["drawer channel repair", "wardrobe channel replacement", "soft close channel"],
    variations: [
      v("ch-reg", "Regular Channel Repair / Replace", 199, 179, 30, "1 pair standard runners", "Repairs or swaps one pair of normal telescopic ball-bearing channels."),
      v("ch-soft", "Soft-Close Channel Repair / Replace", 299, 269, 45, "1 pair soft-close runners", "Repairs or swaps one pair of damped soft-close channels."),
    ],
  }),

  // === 6. CURTAIN & WINDOW ===
  svc({
    id: "1r7AhczN161pkNRuzVUr",
    name: "Curtains & Windows Combo",
    slug: "curtains-windows-combo",
    serviceCategoryId: SC.CURTAIN_WINDOW,
    isPackage: true,
    displayOrder: 1,
    duration: 30,
    proposedPrice: 49,
    ucMumbaiBenchmark: 49,
    imageKey: "curtain_window",
    description:
      "Bundle curtain rods, window blinds, mosquito mesh, latches and AC frame fitting in a single visit. Perfect for room setups and seasonal window prep. Rods, blinds, mesh and brackets are charged separately.",
    searchKeywords: ["curtain window combo", "blinds and rod package"],
  }),
  svc({
    id: "TtKbAS5Dh6vXTlM0ZZ9x",
    name: "Curtain Rod Installation",
    slug: "curtain-rod-installation",
    serviceCategoryId: SC.CURTAIN_WINDOW,
    displayOrder: 2,
    duration: 30,
    imageKey: "curtain_window",
    description:
      "Precise measurement, masonry drilling and bubble-level bracket mounting for single or double curtain rods. Ensures even drape hang without sagging. Curtain rods, finials and brackets must be supplied by the customer or billed extra.",
    searchKeywords: ["curtain rod installation", "double curtain rod", "curtain bracket drilling"],
    variations: [
      v("cr-1-2b", "Single Rod (up to 2 brackets)", 199, 169, 30, "Standard window width", "Drills and mounts one single curtain rod with up to 2 brackets."),
      v("cr-1-3b", "Single Rod (3 brackets)", 229, 199, 30, "Wide window or balcony door", "Drills and levels one wide single rod with center support bracket."),
      v("cr-2-2b", "Double Rod (up to 2 brackets)", 229, 199, 30, "Sheer + blackout rod set", "Mounts double-layer curtain brackets accurately with level check."),
      v("cr-2-3b", "Double Rod (3 brackets)", 249, 229, 45, "Wide double-layer rod", "Heavy-duty 3-bracket double curtain rod installation."),
    ],
  }),
  svc({
    id: "4TYgHsWR2i39QZAROg7h",
    name: "Mosquito Net Installation",
    slug: "mosquito-net-installation",
    serviceCategoryId: SC.CURTAIN_WINDOW,
    displayOrder: 3,
    duration: 30,
    imageKey: "curtain_window",
    description:
      "Clean fitting for magnetic, Velcro or framed mosquito nets on apartment windows and ventilators. Keeps bugs out while maintaining airflow. Mosquito net fabric and Velcro/frame materials are billed extra if required.",
    searchKeywords: ["mosquito net installation", "window mesh fitting", "anti mosquito screen"],
    variations: [
      v("mn-sm", "Small Window (up to 2 × 3 ft)", 149, 139, 30, "Bathroom or kitchen vent", "Measures and mounts mosquito mesh on one small window."),
      v("mn-md", "Medium Window (up to 5 × 6 ft)", 249, 229, 45, "Bedroom standard window", "Fits mesh cleanly around one medium window frame."),
      v("mn-lg", "Large Window / Balcony (up to 7 × 8 ft)", 399, 349, 60, "Large sliding or balcony bay", "Installs full-coverage mosquito net on one large opening."),
    ],
  }),
  svc({
    id: "mfcjaCLWkY1ial4ax07m",
    name: "Window Blinds Fitting & Measurement",
    slug: "window-blinds-fitting-measurement",
    serviceCategoryId: SC.CURTAIN_WINDOW,
    displayOrder: 4,
    duration: 30,
    imageKey: "curtain_window",
    description:
      "Exact window measurements before ordering blinds, plus neat level installation for manual roller/zebra or motorized blinds. Includes smooth roll-test and bracket check. Blinds and electrical power points for motorized units are extra.",
    searchKeywords: ["blinds installation", "roller blinds fitting", "blinds measurement"],
    variations: [
      v("bl-measure", "Measurement for Blinds", 49, 49, 15, "Site visit & sizing sheet", "Accurate width/drop measurements for blinds ordering; adjustable on installation."),
      v("bl-manual", "Non-Motorized Blinds Fitting", 199, 179, 30, "Roller, zebra or Venetian", "Drills brackets and fits one manual blind set with cord safety test."),
      v("bl-motor", "Motorized Blinds Fitting", 299, 269, 45, "Smart motorized blind unit", "Mounts motorized blind brackets and checks smooth mechanical travel."),
    ],
  }),
  svc({
    id: "J6YNeE6Mi3eo5CJNVqXy",
    name: "Window Accessories Installation",
    slug: "window-accessories-installation",
    serviceCategoryId: SC.CURTAIN_WINDOW,
    displayOrder: 5,
    duration: 15,
    imageKey: "curtain_window",
    description:
      "Quick fitting or replacement of wooden window hooks, latches and handles for safer, tighter closing. Hardware accessories are billed extra if not already on hand.",
    searchKeywords: ["window hook", "window latch", "window handle replacement"],
    variations: [
      v("wa-hook", "Window Hook", 99, 89, 15, "Wind hook / stay fitting", "Mounts or replaces a window wind hook."),
      v("wa-latch", "Window Latch", 99, 89, 15, "Safety latch or tower bolt", "Installs a new window latch aligned to the frame."),
      v("wa-handle", "Window Handle", 99, 89, 15, "Grip handle replacement", "Fits or replaces one wooden window pull handle."),
    ],
  }),
  svc({
    id: "ZoZSolvsCLt5b7N2NmKO",
    name: "Window AC Frame Install / Removal",
    slug: "window-ac-frame-install-removal",
    serviceCategoryId: SC.CURTAIN_WINDOW,
    displayOrder: 6,
    duration: 45,
    imageKey: "curtain_window",
    description:
      "Carpentry support for wooden Window AC frames — installing a sturdy mounting frame or neatly closing the window opening with plywood after AC removal. Plywood sheets, sealant and framing timber are billed extra.",
    searchKeywords: ["window ac frame", "ac wooden frame", "close window after ac removal"],
    variations: [
      v("ac-close", "Window Closing (post AC removal)", 99, 99, 30, "Temporary/wood panel sealing", "Covers empty AC cutout with customer-supplied board/panel."),
      v("ac-frame", "Window AC Frame Installation", 349, 319, 45, "Timber frame carpentry", "Measures, fits and secures a wooden support frame ready for AC mounting."),
    ],
  }),
  svc({
    id: "NzHwGdjJCwG2uWyhYPs7",
    name: "Window Misalignment & Jam Repair",
    slug: "window-misalignment-jam-repair",
    serviceCategoryId: SC.CURTAIN_WINDOW,
    displayOrder: 7,
    duration: 30,
    imageKey: "curtain_window",
    description:
      "Fixes stuck, swollen or crooked wooden windows that refuse to latch cleanly. Includes hinge servicing and clearance tuning so windows glide easily. Spare hinges or handles cost extra.",
    searchKeywords: ["window jam repair", "window alignment", "wooden window repair"],
    variations: [
      v("wm-hinge", "Window Hinge Repair / Replace", 149, 139, 30, "1 window hinge", "Tightens or replaces a damaged wooden window hinge."),
      v("wm-align", "Misalignment / Jam Repair", 199, 179, 30, "Planing & frame alignment", "Adjusts rubbing edges so one stuck wooden window shuts effortlessly."),
    ],
  }),

  // === 7. FURNITURE REPAIR ===
  svc({
    id: "2zCyM9kmG3WqHtjfHsNA",
    name: "Furniture Repair Combo",
    slug: "furniture-repair-combo",
    serviceCategoryId: SC.FURNITURE_REPAIR,
    isPackage: true,
    displayOrder: 1,
    duration: 45,
    proposedPrice: 179,
    ucMumbaiBenchmark: 199,
    imageKey: "furniture_repair",
    description:
      "Tackle creaky beds, wobbly dining chairs, unstable tables and loose wooden sofa legs together in one carpenter visit. Includes inspection and firm structural tightening; wood adhesive, brackets or timber replacements are extra.",
    searchKeywords: ["furniture repair combo", "bed chair repair package"],
  }),
  svc({
    id: "8SnVyYzp71FE31Xz0Mpb",
    name: "Wooden Bed Repair",
    slug: "wooden-bed-repair",
    serviceCategoryId: SC.FURNITURE_REPAIR,
    displayOrder: 2,
    duration: 45,
    imageKey: "furniture_repair",
    description:
      "Stop squeaking, shaking or sagging wooden beds. Our carpenter inspects bed frame joints, headboards and under-mattress support slats, reinforces weak fasteners and checks balance. Brackets, extra planks and screws are charged separately.",
    searchKeywords: ["wooden bed repair", "creaky bed fix", "bed headboard repair", "bed support slat"],
    variations: [
      v("br-head", "Headboard Repair", 199, 179, 45, "Tighten loose headboard joints", "Re-secures wobbling headboards and strengthens wall/frame mounts."),
      v("br-support", "Bed Frame / Support Repair", 299, 269, 60, "Slats, corner L-clamps & legs", "Reinforces sagging frame rails, slats or loose leg joints."),
    ],
  }),
  svc({
    id: "CNXc5k2kTNQQ97zlk53b",
    name: "Wooden Chair, Table & Sofa Repair",
    slug: "wooden-chair-table-sofa-repair",
    serviceCategoryId: SC.FURNITURE_REPAIR,
    displayOrder: 3,
    duration: 30,
    imageKey: "furniture_repair",
    description:
      "Fixes squeaky, wobbly or unbalanced wooden chairs, dining tables and sofa frames at home. Includes joint tightening, basic leveling and stability testing. Spare legs, brackets, buffers and wood glue are extra.",
    searchKeywords: ["wooden chair repair", "wooden table repair", "wooden sofa repair", "furniture joint repair"],
    variations: [
      v("fr-buf-chair", "Chair Plastic Buffer Install", 49, 49, 15, "Protect floors & stop wobble", "Fits protective plastic buffers on chair legs."),
      v("fr-buf-table", "Table Plastic Buffer Install", 49, 49, 15, "Floor-safe leg caps", "Installs leveling buffers under table legs."),
      v("fr-table-bal", "Table Balance Issue", 49, 69, 15, "Stop table rocking", "Levels uneven wooden table legs for steady seating."),
      v("fr-sofa-leg", "Wooden Sofa Leg Repair", 79, 89, 30, "Tighten or re-mount sofa leg", "Secures loose or tilted wooden sofa legs."),
      v("fr-chair-sq", "Wooden Chair Repair (Wobbly / Balance)", 99, 89, 30, "Tighten joints & balance", "Eliminates squeaks and wobble on one wooden chair."),
      v("fr-table-sq", "Wooden Table Squeaky / Wobbly", 99, 89, 30, "Tighten aprons & legs", "Reinforces loose bolts and timber joints on one table."),
      v("fr-sofa-sq", "Wooden Sofa Squeaky / Frame", 99, 99, 45, "Frame creak & joint fix", "Tightens sofa frame fasteners to reduce movement and creaking."),
    ],
  }),

  // === 8. FURNITURE ASSEMBLY ===
  svc({
    id: "Y71ER8aT4eN46GGOiaZj",
    name: "Single Bed Assembly",
    slug: "single-bed-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 1,
    duration: 90,
    imageKey: "furniture_assembly",
    description:
      "Careful unpacking checks, full flat-pack assembly, bolt tightening and leveling of one single wooden or engineered-wood bed. Packaging cleanup included; missing hardware or replacement brackets are extra.",
    searchKeywords: ["single bed assembly", "bed installation", "flat pack bed"],
    variations: [
      v("sba-no-st", "Without Storage", 449, 399, 90, "Standard single bed frame", "Assembles one non-storage single bed and checks slat alignment."),
      v("sba-st", "With Storage", 549, 499, 120, "Box or drawer storage bed", "Assembles storage panels, headboard and mattress deck."),
    ],
  }),
  svc({
    id: "lC7wGIv6lrpoBgWIKGYY",
    name: "Double Bed Assembly",
    slug: "double-bed-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 2,
    duration: 150,
    imageKey: "furniture_assembly",
    description:
      "Complete assembly and stability inspection for one queen or king double bed (solid or engineered wood). Ensures creak-free joints and level legs. Spare screws/brackets outside the box are charged extra.",
    searchKeywords: ["double bed assembly", "queen bed assembly", "king bed installation"],
    variations: [
      v("dba-no-st", "Without Storage", 599, 549, 120, "Standard double/queen bed", "Full frame assembly and bolt torque check."),
      v("dba-st", "With Storage", 899, 799, 180, "Box or pull-out storage bed", "Complete assembly of storage compartments, drawers and frame."),
    ],
  }),
  svc({
    id: "nB71BxayCSxYTS0Pr8JO",
    name: "Hydraulic Bed Assembly",
    slug: "hydraulic-bed-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 3,
    duration: 120,
    imageKey: "furniture_assembly",
    description:
      "Precision assembly and lift-mechanism calibration for single or double hydraulic storage beds. Ensures balanced gas-lift movement and safe closing. Hydraulic pistons outside the original kit are extra.",
    searchKeywords: ["hydraulic bed assembly", "lift bed installation", "storage bed carpenter"],
    variations: [
      v("hba-single", "Single Hydraulic Bed", 1299, 1149, 120, "Single gas-lift storage", "Full assembly and piston tension balancing."),
      v("hba-double", "Double Hydraulic Bed", 1499, 1349, 180, "Queen/king gas-lift bed", "Full double frame, box and dual hydraulic lift installation."),
    ],
  }),
  svc({
    id: "AUx517ezduLoEsjDwuHa",
    name: "Single Door Wardrobe Assembly",
    slug: "single-door-wardrobe-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 4,
    duration: 120,
    proposedPrice: 549,
    ucMumbaiBenchmark: 599,
    imageKey: "furniture_assembly",
    description:
      "Flat-pack assembly, hinge leveling and shelf fitting for one single-door engineered or solid wood wardrobe. Includes basic cleanup; wall-anchoring L-brackets or missing parts are billed extra.",
    searchKeywords: ["single door wardrobe assembly", "almirah assembly", "1 door cupboard"],
  }),
  svc({
    id: "bdxy3VwJInw5q9jDmqYE",
    name: "Double Door Wardrobe Assembly",
    slug: "double-door-wardrobe-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 5,
    duration: 120,
    proposedPrice: 749,
    ucMumbaiBenchmark: 849,
    imageKey: "furniture_assembly",
    description:
      "End-to-end assembly of one two-door wardrobe including back panel alignment, concealed hinges, handles and hanging rods. Verified straight doors and cleanup included; extra hardware is billed separately.",
    searchKeywords: ["double door wardrobe assembly", "2 door wardrobe fitting"],
  }),
  svc({
    id: "cd7MkofRnUlNd7TIeXzF",
    name: "Three Door Wardrobe Assembly",
    slug: "three-door-wardrobe-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 6,
    duration: 150,
    proposedPrice: 899,
    ucMumbaiBenchmark: 949,
    imageKey: "furniture_assembly",
    description:
      "Complete assembly and shutter alignment for one three-door modular wardrobe with internal shelves and drawers. Missing kit fasteners or wall-safety anchors are charged separately.",
    searchKeywords: ["three door wardrobe assembly", "3 door wardrobe carpenter"],
  }),
  svc({
    id: "HrWKo6PLEE20V2sDdvQa",
    name: "Four Door Wardrobe Assembly",
    slug: "four-door-wardrobe-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 7,
    duration: 180,
    proposedPrice: 999,
    ucMumbaiBenchmark: 1049,
    imageKey: "furniture_assembly",
    description:
      "Full assembly of a large four-door wardrobe including internal dividers, drawer channels, soft-close hinges and final door leveling. Spare hardware or wall-anchoring kits are extra if required.",
    searchKeywords: ["four door wardrobe assembly", "4 door almirah assembly"],
  }),
  svc({
    id: "wsgFcffi7trjOUdYn5kp",
    name: "Study Table Assembly",
    slug: "study-table-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 8,
    duration: 90,
    imageKey: "furniture_assembly",
    description:
      "Neat assembly and leveling of flat-pack study or computer desks, including leg alignment and optional drawers. Replacement cam locks or screws beyond the supplied box are extra.",
    searchKeywords: ["study table assembly", "computer desk assembly", "work from home table"],
    variations: [
      v("sta-no-dr", "Without Drawers", 449, 399, 60, "Open frame desk", "Assembles table top, legs and modesty panel with wobble check."),
      v("sta-dr", "With Drawers", 699, 599, 120, "Desk with storage drawers", "Full desk assembly plus drawer channel installation and alignment."),
    ],
  }),
  svc({
    id: "eMCoxQvsz0Kgyy9S1HcV",
    name: "Standing Desk Assembly",
    slug: "standing-desk-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 9,
    duration: 120,
    proposedPrice: 899,
    ucMumbaiBenchmark: 999,
    imageKey: "furniture_assembly",
    description:
      "Mechanical frame assembly, desktop mounting and cable-tray fitting for one sit-stand or height-adjustable desk. Includes basic lift test; electrical socket work is excluded.",
    searchKeywords: ["standing desk assembly", "height adjustable desk carpenter"],
  }),
  svc({
    id: "Mm5TZ34duxQwqNdx8K9B",
    name: "Coffee Table Assembly",
    slug: "coffee-table-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 10,
    duration: 30,
    imageKey: "furniture_assembly",
    description:
      "Quick, wobble-free assembly of center, coffee or nested tables with glass/wood top care. Extra missing fasteners are billed at actual cost.",
    searchKeywords: ["coffee table assembly", "center table fitting", "nested table"],
    variations: [
      v("cta-reg", "Regular Coffee Table", 269, 249, 30, "Single table frame", "Assembles legs, lower shelf and tabletop cleanly."),
      v("cta-fold", "Foldable / Lift-Top Table", 399, 349, 45, "Hinged or foldable mechanism", "Mounts folding hinges and verifies smooth lift action."),
      v("cta-nest", "Nest of Tables", 499, 449, 45, "Set of 2–3 nested tables", "Complete assembly and spacing check for nested sets."),
    ],
  }),
  svc({
    id: "wCt6hwqpGU32d7gx4Mn6",
    name: "Office Chair Assembly",
    slug: "office-chair-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 11,
    duration: 30,
    imageKey: "furniture_assembly",
    description:
      "Assembles one flat-pack office, study or ergonomic chair including caster wheels, gas lift, armrest alignment and swivel test. Includes cleanup; spare parts beyond the box cost extra.",
    searchKeywords: ["office chair assembly", "ergonomic chair fitting", "computer chair"],
    variations: [
      v("oca-nowheel", "Without Wheels", 249, 219, 30, "Fixed-leg visitor/study chair", "Assembles seat, backrest and fixed leg frame."),
      v("oca-hyd-noarm", "Hydraulic (Without Arms)", 299, 249, 30, "Swivel chair, armless", "Fits wheel base, gas lift cylinder and backrest."),
      v("oca-hyd-arm", "Hydraulic (With Arm Support)", 299, 269, 30, "Standard ergonomic chair", "Full assembly of armrests, tilt mechanism, wheels and gas lift."),
    ],
  }),
  svc({
    id: "52RR2hNPadYVWpqZZMOu",
    name: "Bookshelf Assembly & Installation",
    slug: "bookshelf-assembly-installation",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 12,
    duration: 45,
    imageKey: "shelf_cabinet",
    description:
      "Assembles flat-pack bookcases or modular bookshelves with tight cam joints, shelf pins and anti-tip leveling. Wall anchoring brackets/drilling bits for porcelain tiles cost extra if required.",
    searchKeywords: ["bookshelf assembly", "bookcase installation", "library rack fitting"],
    variations: [
      v("bs-1", "Single Shelf Unit", 249, 219, 30, "Compact 1-tier unit", "Assembly and leveling of 1-shelf unit."),
      v("bs-3", "3-Shelf Bookcase", 299, 269, 45, "Small standing bookcase", "Full assembly and alignment of 3-shelf rack."),
      v("bs-6", "6-Shelf Bookcase", 399, 349, 60, "Medium bookcase", "Assembly of tall 6-tier bookcase."),
      v("bs-9", "9-Shelf Bookcase", 499, 449, 75, "Large display rack", "Assembly and brace tightening for 9-tier rack."),
      v("bs-12", "12-Shelf Bookcase", 599, 549, 90, "Extra-large library unit", "Complete assembly of 12-compartment shelving unit."),
    ],
  }),
  svc({
    id: "SJ5m8BXjmP5FgoFdE2Cd",
    name: "Shelving Unit Assembly & Installation",
    slug: "shelving-unit-assembly-installation",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 13,
    duration: 45,
    imageKey: "shelf_cabinet",
    description:
      "Professional assembly of modular utility or display shelving racks. Includes cross-brace tightening and basic leveling. Customer supplies the unit; wall mounting anchors are extra if requested.",
    searchKeywords: ["shelving unit assembly", "storage rack installation", "display shelf"],
    variations: [
      v("su-1", "Compact Shelving Unit", 199, 179, 30, "Basic utility rack", "Assembles one compact shelving rack."),
      v("su-4", "Up to 4 Shelves", 299, 269, 45, "Medium multi-tier unit", "Full assembly and leveling of up to 4 tiers."),
      v("su-16", "Up to 16 Shelves / Cubes", 699, 599, 90, "Modular cube system", "Assembly of large multi-cube shelving systems."),
    ],
  }),
  svc({
    id: "r5bEUAYoYjZytjBOLsNb",
    name: "Shoe Rack Assembly",
    slug: "shoe-rack-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 14,
    duration: 30,
    imageKey: "furniture_assembly",
    description:
      "Quick assembly for open, tiered or tilt-out wooden shoe racks with clean door alignment. Missing spare screws or wall anchors are charged separately.",
    searchKeywords: ["shoe rack assembly", "tilt out shoe rack"],
    variations: [
      v("sr-reg", "Regular Shoe Rack", 199, 179, 30, "Standard tiered rack", "Assembles one regular open or single-door shoe rack."),
      v("sr-tilt", "Tilt-Out Shoe Rack", 349, 299, 45, "Flip-drawer shoe unit", "Fits tilt mechanisms carefully and levels front flaps."),
    ],
  }),
  svc({
    id: "muDMDmbzH5SGbMd6gNeT",
    name: "Shoe Cabinet Assembly",
    slug: "shoe-cabinet-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 15,
    duration: 60,
    imageKey: "furniture_assembly",
    description:
      "Complete assembly and shutter leveling for enclosed shoe cabinets based on compartment count. Keeps entryway storage sturdy and wobble-free; extra hardware is billed separately.",
    searchKeywords: ["shoe cabinet assembly", "wooden shoe almirah", "entryway cabinet"],
    variations: [
      v("sc-2", "2 Compartments", 299, 269, 45, "Compact enclosed cabinet", "Assembly and door leveling."),
      v("sc-3", "3 Compartments", 349, 319, 60, "Medium shoe cabinet", "Assembly and hinge/flap alignment."),
      v("sc-4", "4 Compartments", 449, 399, 75, "Large family cabinet", "Full assembly and back-panel stabilization."),
      v("sc-4p", "4+ Compartments", 549, 499, 90, "Tall multi-door cabinet", "Complete assembly with shelf leveling."),
    ],
  }),
  svc({
    id: "aF5HHZ6dRNc0j0HeUUu9",
    name: "Mandir Assembly & Installation",
    slug: "mandir-assembly-installation",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 16,
    duration: 30,
    proposedPrice: 199,
    ucMumbaiBenchmark: 199,
    imageKey: "shelf_cabinet",
    description:
      "Careful assembly and optional wall mounting of one wooden home mandir/pooja unit with precise leveling and neat finish. Wall anchors or heavy tile drilling bits are extra if required.",
    searchKeywords: ["mandir installation", "wooden pooja unit assembly", "wall mandir"],
  }),
  svc({
    id: "DcHJTBIfHV1WbM3kHqtr",
    name: "Baby Cot / Crib Assembly",
    slug: "baby-cot-crib-assembly",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 17,
    duration: 45,
    proposedPrice: 349,
    ucMumbaiBenchmark: 399,
    imageKey: "furniture_assembly",
    description:
      "Safe, thorough assembly of one wooden baby cot or crib with double-checked rail locks, fasteners and stability testing. Spare parts outside the box are charged separately.",
    searchKeywords: ["baby cot assembly", "crib installation", "wooden cot"],
  }),
  svc({
    id: "ooj2yuAJfNUsMOQ16xgX",
    name: "Table & Chair Wheel Fitting",
    slug: "table-chair-wheel-fitting",
    serviceCategoryId: SC.FURNITURE_ASSEMBLY,
    displayOrder: 18,
    duration: 15,
    proposedPrice: 109,
    ucMumbaiBenchmark: 119,
    imageKey: "furniture_repair",
    description:
      "Installs or replaces caster wheels on office chairs, wooden tables or rolling trolleys and tests smooth floor glide. Caster wheels are billed separately if not provided.",
    searchKeywords: ["chair wheel replacement", "caster wheel fitting", "trolley wheel"],
  }),

  // === 9. KITCHEN FITTINGS ===
  svc({
    id: "lHZIfcsLCdJNPDV5pwra",
    name: "Kitchen Fittings Combo",
    slug: "kitchen-fittings-combo",
    serviceCategoryId: SC.KITCHEN_FITTINGS,
    isPackage: true,
    displayOrder: 1,
    duration: 30,
    proposedPrice: 139,
    ucMumbaiBenchmark: 149,
    imageKey: "kitchen_fittings",
    description:
      "Bundle modular kitchen hinges, hydraulic stays, pull-out drawer channels, utensil racks and shelves into one visit. Ideal for keeping kitchen cabinets smooth and organized. Spare parts are charged extra.",
    searchKeywords: ["kitchen fittings combo", "modular kitchen repair package"],
  }),
  svc({
    id: "KwRPb45ic8iqo6Gp5png",
    name: "Kitchen Drawer & Cabinet Repair",
    slug: "kitchen-drawer-cabinet-repair",
    serviceCategoryId: SC.KITCHEN_FITTINGS,
    displayOrder: 2,
    duration: 30,
    imageKey: "kitchen_fittings",
    description:
      "Restores smooth opening for modular kitchen overhead shutters, pull-out baskets and cutlery drawers. Covers hydraulic lifts, concealed hinges and telescopic channels. Hardware replacements are billed separately.",
    searchKeywords: ["kitchen cabinet repair", "kitchen hydraulic lift", "modular kitchen hinge", "pull out basket"],
    variations: [
      v("kd-hyd", "Cabinet Hydraulic Lift Repair", 99, 99, 15, "Overhead flap stay", "Adjusts tension or swaps one kitchen cabinet gas spring/hydraulic lift."),
      v("kd-hinge", "Kitchen Hinge Repair / Replace (up to 2)", 149, 139, 30, "Rust-proof auto-close hinges", "Aligns sagging shutters or replaces up to 2 cabinet hinges."),
      v("kd-chan-reg", "Regular Channel Repair", 199, 179, 30, "1 pair basket/drawer rails", "Services or replaces standard telescopic kitchen drawer slides."),
      v("kd-chan-soft", "Soft-Close Channel Repair", 299, 269, 45, "1 pair damped rails", "Aligns or replaces heavy-duty soft-close modular kitchen channels."),
    ],
  }),
  svc({
    id: "rinGO29PR9UBfcJpEzwi",
    name: "Utensil Rack Installation",
    slug: "utensil-rack-installation",
    serviceCategoryId: SC.KITCHEN_FITTINGS,
    displayOrder: 3,
    duration: 30,
    proposedPrice: 179,
    ucMumbaiBenchmark: 199,
    imageKey: "kitchen_fittings",
    description:
      "Level wall mounting for stainless-steel dish drainers, utensil racks and spice organizers over kitchen counters or sinks. Specialized tile drilling bits are billed separately if needed.",
    extraPoint: "Porcelain or granite tile drilling may require special drilling bits at extra cost.",
    searchKeywords: ["utensil rack installation", "dish drainer mount", "kitchen wall rack"],
  }),

  // === 10. BATH FITTINGS & MIRRORS ===
  svc({
    id: "ODiqXOSvDRIm4FTXFZ8D",
    name: "Bathroom Mirror Cabinet Installation",
    slug: "bathroom-mirror-cabinet-installation",
    serviceCategoryId: SC.BATH_FITTINGS,
    displayOrder: 1,
    duration: 60,
    imageKey: "bath_fittings",
    description:
      "Safe drilling and level mounting for waterproof bathroom mirror cabinets above washbasins. Includes door check and neat tile cleanup. Specialized diamond bits for vitrified/porcelain tiles cost extra.",
    extraPoint: "Porcelain/vitrified tiles require special drilling bits charged separately.",
    searchKeywords: ["bathroom mirror cabinet", "washbasin cabinet mount", "medicine cabinet"],
    variations: [
      v("bmc-1d", "1-Door Mirror Cabinet", 499, 449, 60, "Single-door vanity cabinet", "Anchors and levels one 1-door bathroom mirror cabinet."),
      v("bmc-2d", "2-Door Mirror Cabinet", 699, 599, 75, "Wide double-door unit", "Heavy-duty wall anchoring and door alignment for 2-door cabinet."),
    ],
  }),
  svc({
    id: "carpenter-bath-accessories-install",
    name: "Bath Accessories Installation",
    slug: "bath-accessories-installation",
    serviceCategoryId: SC.BATH_FITTINGS,
    displayOrder: 2,
    duration: 30,
    imageKey: "bath_fittings",
    description:
      "Careful tile drilling and mounting for everyday bathroom hardware including soap dishes, towel rods, tumbler holders and racks. Tile-safe drilling bits for porcelain/vitrified tiles are charged extra if required.",
    extraPoint: "Porcelain or vitrified tile drilling may require specialized bits charged separately.",
    searchKeywords: ["bath accessories installation", "towel rack mounting", "soap holder drilling"],
    variations: [
      v("ba-soap", "Soap Holder", 99, 89, 15, "Wall-mounted soap dish", "Careful tile drilling and firm mounting of one soap holder."),
      v("ba-small", "Small Holder (Toothbrush / Tissue)", 99, 89, 15, "Compact bathroom fixture", "Mounts one small holder level on ceramic or masonry wall."),
      v("ba-rod", "Towel / Holding Rod", 149, 139, 30, "Single bar or grab rail", "Secure dual-bracket wall installation for one towel rod."),
      v("ba-rack", "Towel Rack", 149, 139, 30, "Foldable or shelf towel rack", "Level installation with load check for one towel rack."),
    ],
  }),
  svc({
    id: "carpenter-combo-bath-fittings",
    name: "Bath Fittings Combo",
    slug: "bath-fittings-combo",
    serviceCategoryId: SC.BATH_FITTINGS,
    isPackage: true,
    displayOrder: 3,
    duration: 30,
    proposedPrice: 99,
    ucMumbaiBenchmark: 99,
    imageKey: "bath_fittings",
    description:
      "Bundle mirror installation, bathroom mirror cabinets, corner shelves, towel racks and soap holders in one tidy visit. Tile-safe drilling bits and hardware items are billed separately.",
    searchKeywords: ["bath fittings combo", "bathroom mounting package"],
  }),

  // === 11. BALCONY FITTINGS ===
  svc({
    id: "1vKVinjdVnuc6Diusd6Z",
    name: "Clothes Hanger Installation",
    slug: "clothes-hanger-installation",
    serviceCategoryId: SC.BALCONY_FITTINGS,
    displayOrder: 1,
    duration: 45,
    imageKey: "balcony_fittings",
    description:
      "Professional installation of wall-mounted or ceiling pulley cloth drying hangers in balconies and utility areas. Includes load-bearing anchor checks and rope/pulley calibration. Hanger kit is customer-supplied.",
    searchKeywords: ["clothes hanger installation", "ceiling cloth drying hanger", "pulley drying rack"],
    variations: [
      v("ch-wall", "Wall-Mounted Hanger", 199, 179, 30, "Accordion or fixed wall rack", "Drills masonry brackets and mounts one wall-mounted clothes hanger."),
      v("ch-ceil-fix", "Ceiling-Mounted (Fixed Frame)", 449, 399, 60, "Overhead drying frame", "Installs fixed ceiling brackets, anchors and rods neatly."),
      v("ch-ceil-mod", "Ceiling-Mounted (Modular Pulley)", 799, 699, 90, "6-rod pulley drying system", "Full ceiling pulley drilling, stainless rod threading and smooth-lift tuning."),
    ],
  }),
  svc({
    id: "pE7aHigx37oYee2RNWY5",
    name: "Cloth Drying Rope Installation",
    slug: "cloth-drying-rope-installation",
    serviceCategoryId: SC.BALCONY_FITTINGS,
    displayOrder: 2,
    duration: 15,
    proposedPrice: 139,
    ucMumbaiBenchmark: 159,
    imageKey: "balcony_fittings",
    description:
      "Drills wall anchor hooks and stretches tensioned drying ropes across balconies or wash areas for sag-free everyday laundry drying. Hooks and ropes are billed extra if not provided.",
    searchKeywords: ["cloth drying rope", "balcony rope hooks", "laundry line installation"],
  }),
  svc({
    id: "lmup1oHOQPfiRX4mCAJr",
    name: "Ceiling Hook & Fastener Installation",
    slug: "ceiling-hook-fastener-installation",
    serviceCategoryId: SC.BALCONY_FITTINGS,
    displayOrder: 3,
    duration: 30,
    proposedPrice: 99,
    ucMumbaiBenchmark: 99,
    imageKey: "balcony_fittings",
    description:
      "Heavy-duty anchor fastener drilling into RCC ceilings for jhula swings, hanging planters, ceiling lights or laundry lines. Heavy fasteners are billed separately at actual cost.",
    searchKeywords: ["ceiling hook installation", "swing hook drilling", "planter ceiling fastener"],
  }),

  // === 12. OTHER CARPENTRY SERVICES ===
  svc({
    id: "GqjPmwOcVQEm60fj0nCW",
    name: "Carpenter Inspection & Consultation",
    slug: "carpenter-inspection-consultation",
    serviceCategoryId: SC.OTHER,
    displayOrder: 1,
    duration: 30,
    proposedPrice: 99,
    ucMumbaiBenchmark: 49,
    imageKey: "consultation",
    description:
      "Not sure what woodwork, repair or material is needed? Book a skilled carpenter for on-site inspection, measurements and a transparent written estimate before work begins. Consultation fee is adjusted in your final invoice if approved.",
    extraPoint: "Inspection/consultation fee is adjusted when you approve the service quote.",
    searchKeywords: ["book a carpenter", "carpenter consultation", "custom woodwork estimate", "carpenter near me"],
  }),
];

// Carpenter Spare Parts / Additional Services (categoryId = xOqPsy43aHE7MdVAhwPv)
// Marked PENDING_ADMIN_REVIEW & Inactive until Admin approves prices!
const spareParts = [
  { id: "carp-sp-mortise-lock", title: "Mortise Door Lock Set (SS)", proposedPrice: 1299, description: "Standard brushed stainless-steel mortise lock body with lever handles and 3 keys." },
  { id: "carp-sp-cylindrical-lock", title: "Cylindrical Knob Lock", proposedPrice: 549, description: "Bedroom/bathroom round knob privacy lock with latch and strike plate." },
  { id: "carp-sp-tower-bolt-6", title: "Tower Bolt (6 inch SS)", proposedPrice: 149, description: "Stainless steel sliding tower bolt for bedroom or wooden doors." },
  { id: "carp-sp-tower-bolt-12", title: "Tower Bolt (12 inch Heavy Duty)", proposedPrice: 279, description: "Heavy-gauge main door top/bottom tower bolt." },
  { id: "carp-sp-aldrop", title: "Door Aldrop / Lockable Latch (10 inch)", proposedPrice: 399, description: "Heavy stainless steel aldrop for main entrance wooden doors." },
  { id: "carp-sp-chain-latch", title: "Door Chain Security Latch", proposedPrice: 249, description: "Solid brass/SS chain guard latch for main entrance doors." },
  { id: "carp-sp-door-stopper", title: "Magnetic / Kick-Down Door Stopper", proposedPrice: 199, description: "Heavy-duty door stopper to protect walls and hold doors open." },
  { id: "carp-sp-peephole", title: "Wide-Angle Door Peephole", proposedPrice: 219, description: "180° brass/steel security door viewer." },
  { id: "carp-sp-door-closer-oh", title: "Hydraulic Overhead Door Closer", proposedPrice: 1199, description: "Adjustable-speed hydraulic closer for doors up to 60 kg." },
  { id: "carp-sp-butt-hinge", title: "SS Butt Door Hinge (4 inch, per piece)", proposedPrice: 129, description: "Heavy stainless steel ball-bearing door hinge." },
  { id: "carp-sp-concealed-hinge", title: "Soft-Close Concealed Cupboard Hinge (Pair)", proposedPrice: 299, description: "Auto-close hydraulic concealed hinge pair for wardrobe/kitchen shutters." },
  { id: "carp-sp-channel-reg", title: "Telescopic Drawer Channel — Regular (Pair)", proposedPrice: 349, description: "18-inch ball-bearing drawer runner pair (standard close)." },
  { id: "carp-sp-channel-soft", title: "Telescopic Drawer Channel — Soft Close (Pair)", proposedPrice: 649, description: "18-inch damped soft-close drawer runner pair." },
  { id: "carp-sp-wardrobe-lock", title: "Wardrobe / Drawer Cam Lock", proposedPrice: 179, description: "Keyed cupboard/drawer lock with striker plate." },
  { id: "carp-sp-magnetic-catch", title: "Magnetic Cupboard Catch (Pack of 2)", proposedPrice: 99, description: "Strong magnetic shutter catches with mounting screws." },
  { id: "carp-sp-cabinet-handle", title: "SS Cabinet / Drawer Handle (6 inch)", proposedPrice: 129, description: "Brushed finish pull handle with mounting screws." },
  { id: "carp-sp-hydraulic-stay", title: "Kitchen Cabinet Hydraulic Gas Lift (1 pc)", proposedPrice: 299, description: "100N gas spring stay for overhead kitchen cabinet flaps." },
  { id: "carp-sp-curtain-bracket", title: "Curtain Rod Bracket (Single, 1 pc)", proposedPrice: 149, description: "Metal wall support bracket with screws & wall plugs." },
  { id: "carp-sp-anchor-kit", title: "Heavy-Duty Wall Plugs & Anchor Fastener Kit", proposedPrice: 99, description: "Assorted masonry wall plugs, screws and anchor fasteners." },
  { id: "carp-sp-caster-wheel", title: "Furniture Caster Wheel (Set of 4)", proposedPrice: 399, description: "Heavy-duty swivel caster wheels for chairs, tables or trolleys." },
];

// Verify 100% coverage of all 80 existing Firestore service IDs!
const accounted = new Set([
  ...services.filter((s) => !s.createIfMissing).map((s) => s.id),
  ...duplicateDeactivations.map((d) => d.id),
]);
const missing = existingServices.filter((s) => !accounted.has(s.id));
if (missing.length > 0) {
  console.error("UNACCOUNTED EXISTING SERVICE IDS:", missing.map((m) => `${m.id} (${m.name})`));
  process.exit(1);
}

const proposal = {
  generatedAt: new Date().toISOString(),
  categoryId: CAT_ID,
  categoryName: "Carpenter & Handyman Repair & Service",
  serviceType: {
    id: ST_ID,
    name: "Carpenter",
    status: "Active",
    imageKey: "consultation",
  },
  serviceCategories,
  duplicateDeactivations,
  services,
  spareParts,
  stats: {
    existingServicesAudited: existingServices.length,
    existingServiceIdsAccountedFor: accounted.size,
    activeCanonicalServices: services.filter((s) => !s.createIfMissing).length,
    newServicesProposed: services.filter((s) => s.createIfMissing).length,
    duplicatesToDeactivate: duplicateDeactivations.length,
    totalVariations: services.reduce((acc, s) => acc + (s.variations?.length || 0), 0),
    comboPackages: services.filter((s) => s.isPackage).length,
    sparePartsProposed: spareParts.length,
  },
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(proposal, null, 2), "utf8");
console.log("SUCCESS! Proposal generated:", JSON.stringify(proposal.stats, null, 2));
