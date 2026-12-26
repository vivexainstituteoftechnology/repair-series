# Repair Series – Carpenter Services Complete Upgrade

> **Status:** Proposal & tooling ready — `priceApprovalStatus: PENDING_ADMIN_REVIEW` (live prices are **NOT** overwritten without explicit Admin approval).  
> **Generated:** 2026-12-25T12:37:58.760Z  
> **Main Category:** `Carpenter & Handyman Repair & Service` (`xOqPsy43aHE7MdVAhwPv`)  
> **Service Type:** `Carpenter` (`YAgJ3B8Gr5oABmwK6jhY`) — **Bug found:** currently `Inactive` in live Firestore; sync script restores it to `Active`.

## Summary Metrics

| Metric | Count |
|---|---|
| Existing Firestore Carpenter services audited | 80 |
| Existing doc IDs accounted for (zero unmapped) | 80 |
| Active canonical services (existing IDs preserved) | 58 |
| New UC-benchmarked services proposed (`Inactive` until price approval) | 2 |
| Duplicate / redundant docs safely deactivated (never deleted) | 22 |
| Total structured variations defined | 137 |
| Combo / package services | 10 |
| Carpenter spare parts proposed (`additionalServices`) | 20 |

## 1. Updated 12-Subcategory Structure

| Order | Subcategory | Existing Doc ID | Slug | Description | Image Key | Cloudinary URL |
|---:|---|---|---|---|---|---|
| 1 | **Wooden Door** | `rutv27eiF3Y5T1sH7xQh` | `wooden-door` | Repair, alignment, installation and hardware fitting for main doors, bedroom doors and sliding wooden doors. | `wooden_door` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202326/repair-series/carpenter/wooden-door-repair.jpg) |
| 2 | **Cupboard & Drawer** | `Mt9xCJWBtrNAt3jN0y3B` | `cupboard-drawer` | Wardrobe hinge fixes, sliding track repair, drawer channels, handles, rods and magnetic catches. | `cupboard_drawer` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202327/repair-series/carpenter/cupboard-drawer-repair.jpg) |
| 3 | **Décor & Mirror** | `0tCueKZiUZ3hTrWMHvRM` | `decor-mirror` | Precision wall mounting for photo frames, paintings, clocks, decorative items and mirrors. | `decor_mirror` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202328/repair-series/carpenter/decor-mirror-installation.jpg) |
| 4 | **Shelf & Cabinet** | `TDSoj3cTPrtVVN27H1gH` | `shelf-cabinet` | Drilling, assembly and secure wall mounting for floating wooden, glass and corner shelves and cabinets. | `shelf_cabinet` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202329/repair-series/carpenter/shelf-cabinet-installation.jpg) |
| 5 | **Lock & Hinge** | `pEjRlqXjCsjSiEK6VbvY` | `lock-hinge` | Lock repair, mortise and cylindrical lock installation, hinges, latches, tower bolts and channels. | `lock_hinge` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202330/repair-series/carpenter/door-lock-hinge-installation.jpg) |
| 6 | **Curtain & Window** | `GEcohfW1yLx44GYwxbmz` | `curtain-window` | Curtain rod brackets, window blinds, mosquito mesh, window alignment, latches and AC frame fitting. | `curtain_window` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202331/repair-series/carpenter/curtain-rod-window-installation.jpg) |
| 7 | **Furniture Repair** | `2tzmhyTzFdFwAkw6mJAW` | `furniture-repair` | On-site carpentry fixes for squeaky or loose wooden beds, chairs, tables, sofas and buffers. | `furniture_repair` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202333/repair-series/carpenter/furniture-bed-repair.jpg) |
| 8 | **Furniture Assembly** | `cEI7ajVKejMu187s3QIj` | `furniture-assembly` | Flat-pack assembly and leveling for beds, wardrobes, study tables, shoe cabinets, chairs and mandirs. | `furniture_assembly` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202334/repair-series/carpenter/furniture-wardrobe-assembly.jpg) |
| 9 | **Kitchen Fittings** | `CrEu5bakvYMyR6gST2nq` | `kitchen-fittings` | Modular kitchen hinges, telescopic channels, hydraulic lifts, utensil racks and kitchen shelf mounting. | `kitchen_fittings` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202335/repair-series/carpenter/kitchen-fittings-installation.jpg) |
| 10 | **Bath Fittings & Mirrors** | `vUsioNEA7WsX9SYXKr7U` | `bath-fittings-mirrors` | Secure drilling and installation for bathroom mirrors, mirror cabinets, towel racks and soap holders. | `bath_fittings` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202336/repair-series/carpenter/bath-fittings-mirror-installation.jpg) |
| 11 | **Balcony Fittings** | `SFTh1io5vLyMUHBGeHc9` | `balcony-fittings` | Wall and ceiling cloth drying hangers, pulley racks, drying ropes and heavy-duty ceiling fasteners. | `balcony_fittings` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202338/repair-series/carpenter/balcony-cloth-drying-hanger.jpg) |
| 12 | **Other Carpentry Services** | `yejlajiCmb4AYxsJhBRk` | `other-carpentry-services` | At-home carpenter inspection, measurements, custom woodwork consultation and minor handyman repairs. | `consultation` | [View](https://res.cloudinary.com/m7whhnr4/image/upload/v1798202339/repair-series/carpenter/carpenter-inspection-consultation.jpg) |

## 2. Complete Service Catalogue & Proposed Prices

> **Pricing note:** Urban Company reference prices are from **Mumbai** (`urbancompany.com/mumbai-carpenters`, inspected live 2026-12-25). Repair Series proposed prices are adjusted slightly for Gurugram / Hyderabad / Aligarh competitiveness and **ALL** require manual Admin approval before passing `--include-proposed-prices`.

### 1. Wooden Door (4 services)

#### Wooden Door Maintenance Combo · **PACKAGE**
- **Doc ID:** `GXV7ZyMsnPAhPwR70WZE` | **Slug:** `wooden-door-maintenance-combo`
- **Existing Live:** "Combo for wooden door" · ₹999 · 150 min
- **Proposed Starting Price:** **₹899** *(UC Mumbai benchmark: ₹999)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **120 min** (15-min rolling slot aligned)
- **Description:** Bundle new door installation, alignment fixes, hinge repairs, lock fitting and door accessories in one scheduled visit for smoother operation and better value. Final quote depends on selected tasks; hardware and spare parts are billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `wooden door combo`, `door maintenance package`, `door repair bundle`

#### Wooden Door Repair
- **Doc ID:** `WqnMcPQoFYzAMosdBfAg` | **Slug:** `wooden-door-repair`
- **Existing Live:** "Door repair" · ₹99 · 45 min
- **Proposed Starting Price:** **₹89** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Resolve jammed, swollen, noisy or misaligned wooden doors at home. Our carpenter inspects the door frame, hinges, latches and clearance before repairing the issue so your door opens and shuts cleanly. Replacement hardware is extra if needed.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `wooden door repair`, `door alignment`, `door jamming repair`, `swollen door repair`, `sliding door repair`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Door Alignment** | ₹199 | **₹179** | 30 min | Adjusts hinges and screws so the door sits straight and closes smoothly without scraping the frame. | `PENDING_ADMIN_REVIEW` |
| **Door Jamming / Swelling Repair** | ₹299 | **₹249** | 45 min | Shaves or planes swollen wooden edges causing sticking during monsoon or humidity changes. | `PENDING_ADMIN_REVIEW` |
| **Tower Bolt / Latch Repair** | ₹99 | **₹89** | 15 min | Tightens, realigns or repairs stuck tower bolts and door latches for reliable locking. | `PENDING_ADMIN_REVIEW` |
| **Door Bottom Stopper Repair** | ₹99 | **₹89** | 15 min | Re-aligns or tightens loose bottom door stoppers and floor strikes. | `PENDING_ADMIN_REVIEW` |
| **Door Handle & Lock Repair** | ₹199 | **₹179** | 30 min | Diagnoses and repairs stuck lever handles, loose spindles and basic lock mechanisms. | `PENDING_ADMIN_REVIEW` |
| **Door Hinge Repair (per hinge)** | ₹199 | **₹169** | 30 min | Re-secures loose hinge screws, fills stripped holes and lubricates creaking hinges. | `PENDING_ADMIN_REVIEW` |
| **Sliding Wooden Door Repair** | ₹299 | **₹279** | 60 min | Aligns sliding door rollers, cleans tracks and corrects derailed or heavy sliding shutters. | `PENDING_ADMIN_REVIEW` |

#### New Wooden Door Installation
- **Doc ID:** `3WoIziOIhde33n7l3NVs` | **Slug:** `new-wooden-door-installation`
- **Existing Live:** "New door installation" · ₹999 · 120 min
- **Proposed Starting Price:** **₹899** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **120 min** (15-min rolling slot aligned)
- **Description:** End-to-end fitting for a new flush, solid wood or sliding wooden door into an existing frame. Covers sizing checks, hinge mounting, alignment and lock cut-out readiness. Door shutter, frame and hardware must be supplied by the customer or billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `new door installation`, `wooden door fitting`, `sliding door installation`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Standard Wooden Door** | ₹999 | **₹899** | 120 min | Installs one wooden door shutter onto an existing frame with proper gap leveling and hinge mounting. | `PENDING_ADMIN_REVIEW` |
| **Sliding Wooden Door** | ₹999 | **₹949** | 150 min | Mounts overhead sliding rail, hangs wooden shutter and calibrates soft movement and stoppers. | `PENDING_ADMIN_REVIEW` |

#### Door Accessories & Mesh Installation
- **Doc ID:** `W3RVkbnABMx1dLAohiQl` | **Slug:** `door-accessories-mesh-installation`
- **Existing Live:** "Door accessories & mesh installation" · ₹129 · 30 min
- **Proposed Starting Price:** **₹119** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Professional fitting for door closers, stoppers, peepholes, latches and mesh screens. Our carpenter drills cleanly, levels each fitting and tests smooth operation. Accessories, closers and mesh sheets are charged separately if not already purchased.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `door closer installation`, `door stopper`, `peephole`, `door mesh replacement`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Chain Latch Installation** | ₹129 | **₹119** | 15 min | Installs a customer-provided chain latch cleanly on wooden main doors. | `PENDING_ADMIN_REVIEW` |
| **Lockable Latch / Aldrop** | ₹129 | **₹119** | 15 min | Mounts a sturdy aldrop or lockable latch aligned accurately with the frame. | `PENDING_ADMIN_REVIEW` |
| **Tower Bolt Installation** | ₹129 | **₹119** | 15 min | Fits a new tower bolt for tight door closure. | `PENDING_ADMIN_REVIEW` |
| **Bottom Door Stopper** | ₹149 | **₹129** | 15 min | Installs kick-down or magnetic bottom stopper with proper floor clearance. | `PENDING_ADMIN_REVIEW` |
| **Door Viewer / Peephole** | ₹129 | **₹119** | 30 min | Drills the door panel carefully and mounts a wide-angle security peephole. | `PENDING_ADMIN_REVIEW` |
| **Overhead Door Closer** | ₹199 | **₹189** | 45 min | Installs and tunes hydraulic closing speed for an overhead door closer. | `PENDING_ADMIN_REVIEW` |
| **Concealed Door Closer** | ₹299 | **₹279** | 60 min | Chisels and installs a concealed closer neatly inside the door and frame. | `PENDING_ADMIN_REVIEW` |
| **Door Mesh Replacement** | ₹349 | **₹319** | 45 min | Replaces torn wire or fiber mesh on one standard wooden mesh door shutter. | `PENDING_ADMIN_REVIEW` |

### 2. Cupboard & Drawer (3 services)

#### Cupboard & Drawer Repair Combo · **PACKAGE**
- **Doc ID:** `Munng5099cKw8vrCvpyg` | **Slug:** `cupboard-drawer-repair-combo`
- **Existing Live:** "Combo for cupboard & drawer" · ₹149 · 40 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: ₹149)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Convenient bundle for fixing loose wardrobe hinges, sticky drawer channels, broken handles and sliding shutters in a single visit. Ideal for annual bedroom or kitchen cabinet tune-ups. Replacement channels, hinges and handles are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `cupboard repair combo`, `wardrobe maintenance`, `drawer repair package`

#### Cupboard Repair & Installation
- **Doc ID:** `8zUaHGEDzLyuAp3K7qRp` | **Slug:** `cupboard-repair-installation`
- **Existing Live:** "Cupboard repair & installation" · ₹89 · 45 min
- **Proposed Starting Price:** **₹89** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Fix sagging cupboard shutters, noisy concealed hinges, broken handles, hanger rods and jammed sliding wardrobe doors. Our carpenter inspects alignment and hardware condition before servicing. Spare parts are billed separately if replaced.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `cupboard repair`, `wardrobe hinge replacement`, `sliding wardrobe repair`, `cupboard handle`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Handle Repair / Replacement** | ₹99 | **₹89** | 15 min | Tightens loose handles or replaces damaged ones with matching screw spacing. | `PENDING_ADMIN_REVIEW` |
| **Wardrobe Hanger Rod Install** | ₹99 | **₹99** | 30 min | Mounts a wardrobe rod securely with end brackets for heavy clothing loads. | `PENDING_ADMIN_REVIEW` |
| **Hinge Repair / Replace (up to 2)** | ₹149 | **₹139** | 30 min | Adjusts alignment or replaces up to 2 damaged hinges on one cupboard door. | `PENDING_ADMIN_REVIEW` |
| **Regular Channel Repair** | ₹199 | **₹179** | 30 min | Repairs or replaces one pair of standard drawer/cupboard channels. | `PENDING_ADMIN_REVIEW` |
| **Soft-Close Channel Repair** | ₹299 | **₹269** | 45 min | Aligns or replaces one pair of soft-close heavy-duty channels. | `PENDING_ADMIN_REVIEW` |
| **Sliding Door Repair** | ₹349 | **₹319** | 60 min | Repairs off-track sliding wardrobe shutters, tightens rollers and clears jammed rails. | `PENDING_ADMIN_REVIEW` |

#### Drawer Repair & Installation
- **Doc ID:** `Dnl0mH0j7Ob8jUTQDXkt` | **Slug:** `drawer-repair-installation`
- **Existing Live:** "Drawer repair & installation" · ₹89 · 30 min
- **Proposed Starting Price:** **₹79** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Restore smooth, quiet opening for stuck, crooked or broken bedroom, desk and kitchen drawers. Covers handle changes, drawer lock fitting and telescopic channel servicing. Hardware parts are charged extra at actuals.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `drawer repair`, `drawer channel replacement`, `drawer lock`, `stuck drawer`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Drawer Handle Repair / Replace** | ₹89 | **₹79** | 15 min | Secures loose drawer pulls or fits a new handle cleanly. | `PENDING_ADMIN_REVIEW` |
| **Drawer Lock Installation** | ₹149 | **₹139** | 30 min | Installs or replaces a single drawer lock and tests smooth key engagement. | `PENDING_ADMIN_REVIEW` |
| **Regular Channel Repair** | ₹199 | **₹179** | 30 min | Fixes or replaces one pair of standard metal drawer runners. | `PENDING_ADMIN_REVIEW` |
| **Soft-Close Channel Repair** | ₹299 | **₹269** | 45 min | Installs or services one pair of soft-close drawer channels. | `PENDING_ADMIN_REVIEW` |

### 3. Décor & Mirror (4 services)

#### Décor & Mirror Mounting Combo · **PACKAGE**
- **Doc ID:** `eI6hrfyjFvo2Gkxil9N4` | **Slug:** `decor-mirror-mounting-combo`
- **Existing Live:** "Combo for decor installation" · ₹79 · 20 min
- **Proposed Starting Price:** **₹79** *(UC Mumbai benchmark: ₹79)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Save time and money by combining wall frames, clocks, paintings, mirrors and small floating shelves in a single visit. Ideal for new homes and room makeovers. Porcelain tile drilling bits and special anchors may cost extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `decor installation combo`, `wall frame hanging package`, `mirror mounting bundle`

#### Décor Installation (Small Items)
- **Doc ID:** `c92ufC34fBG487zwp6EJ` | **Slug:** `decor-installation-small`
- **Existing Live:** "Décor installation (Small)" · ₹79 · 20 min
- **Proposed Starting Price:** **₹79** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **15 min** (15-min rolling slot aligned)
- **Description:** Neat, level wall mounting for lightweight items up to 8 × 8 inches such as photo frames, wall clocks, key holders and small plaques. Includes basic wall plugs and screws; specialized anchors for tiles or gypsum walls are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `small photo frame hanging`, `clock installation`, `key holder mount`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **1 Item (up to 8×8 in)** | ₹79 | **₹79** | 15 min | Precision drilling and leveling for 1 photo frame, clock or key holder. | `PENDING_ADMIN_REVIEW` |
| **2 Items** | ₹158 | **₹149** | 15 min | Hanging and alignment for 2 lightweight décor items. | `PENDING_ADMIN_REVIEW` |
| **3 Items** | ₹237 | **₹219** | 30 min | Hanging and alignment for 3 lightweight décor items. | `PENDING_ADMIN_REVIEW` |
| **4 Items** | ₹316 | **₹289** | 30 min | Gallery alignment for 4 small frames or wall accents. | `PENDING_ADMIN_REVIEW` |
| **6 Items** | ₹474 | **₹419** | 45 min | Coordinated spacing and mounting for 6 small décor pieces. | `PENDING_ADMIN_REVIEW` |
| **8 Items** | ₹632 | **₹549** | 60 min | Full mini gallery-wall installation for 8 small pieces. | `PENDING_ADMIN_REVIEW` |

#### Décor Installation (Large Items)
- **Doc ID:** `G3kmQ1SJOOSwdzpAQvQF` | **Slug:** `decor-installation-large`
- **Existing Live:** "Décor installation (Large)" · ₹129 · 30 min
- **Proposed Starting Price:** **₹119** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Secure drilling and spirit-level alignment for large frames, heavy canvases, wall art, oversized clocks and panels larger than 8 × 8 inches. Special anchors for hollow/gypsum walls or porcelain tiles are billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `large frame installation`, `heavy painting mount`, `wall art hanging`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **1 Large Item (> 8×8 in)** | ₹129 | **₹119** | 15 min | Level mounting for 1 large painting, frame or decorative panel. | `PENDING_ADMIN_REVIEW` |
| **2 Large Items** | ₹258 | **₹229** | 30 min | Aligned installation for 2 large artworks or panels. | `PENDING_ADMIN_REVIEW` |
| **3 Large Items** | ₹387 | **₹339** | 45 min | Balanced mounting for 3 large wall frames. | `PENDING_ADMIN_REVIEW` |
| **4 Large Items** | ₹516 | **₹449** | 60 min | Complete large-format wall installation for 4 items. | `PENDING_ADMIN_REVIEW` |
| **6 Large Items** | ₹774 | **₹649** | 75 min | Aligned mounting for 6 large artworks or frames. | `PENDING_ADMIN_REVIEW` |

#### Mirror Installation
- **Doc ID:** `GYaaLZr7Ws611onWNcGj` | **Slug:** `mirror-installation`
- **Existing Live:** "Mirror installation" · ₹149 · 30 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Safe, bubble-level wall mounting for dressing, living room and bathroom mirrors. Our carpenter checks wall strength and fastener placement to prevent slippage. Porcelain tile drilling requires specialized bits at an additional charge.
- **Extras / Materials:** Porcelain or vitrified tile drilling may require special diamond bits charged extra. Mirror hardware brackets are charged separately if not supplied.
- **SEO Keywords:** `mirror installation`, `wall mirror mounting`, `dressing mirror fitting`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Small Mirror (up to 2 × 3 ft)** | ₹149 | **₹139** | 30 min | Secure drilling and leveling for one mirror up to 2 × 3 ft. | `PENDING_ADMIN_REVIEW` |
| **Large Mirror (up to 2 × 6 ft)** | ₹399 | **₹349** | 45 min | Heavy-duty anchoring and level installation for one mirror up to 2 × 6 ft. | `PENDING_ADMIN_REVIEW` |

### 4. Shelf & Cabinet (4 services)

#### Shelves & Cabinets Combo · **PACKAGE**
- **Doc ID:** `Dr90fJYpRE5kDPQmm1bF` | **Slug:** `shelves-cabinets-combo`
- **Existing Live:** "Combo for shelves & cabinets" · ₹99 · 20 min
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: ₹99)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Combine floating shelf installations, wall cabinet mounting and mirror cabinet fittings into one convenient visit. Ideal for bedrooms, living rooms and bathrooms. Special tile drilling bits and anchors are extra if needed.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `shelf cabinet combo`, `wall storage package`, `cabinet mounting bundle`

#### Shelf Installation
- **Doc ID:** `TfCYb7JID87TQqMGfUNW` | **Slug:** `shelf-installation`
- **Existing Live:** "Shelf installation" · ₹99 · 20 min
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Level, sturdy wall mounting for floating wooden shelves, corner shelves and glass shelves. Includes standard wall plugs and alignment checks. Porcelain tiles require special drilling bits at extra cost; brackets/shelves are customer-supplied.
- **Extras / Materials:** Porcelain or granite tile drilling may require specialized bits charged separately.
- **SEO Keywords:** `shelf installation`, `floating wooden shelf`, `glass shelf mounting`, `corner shelf`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Corner Shelf** | ₹99 | **₹99** | 15 min | Secure drilling and leveling for one corner shelf. | `PENDING_ADMIN_REVIEW` |
| **Glass Floating Shelf** | ₹149 | **₹139** | 30 min | Careful mounting of glass brackets and tightening without cracking. | `PENDING_ADMIN_REVIEW` |
| **Wooden Floating Shelf** | ₹179 | **₹159** | 30 min | Marks, drills and levels one wooden shelf with sturdy fasteners. | `PENDING_ADMIN_REVIEW` |

#### Wall Cabinet Assembly & Installation
- **Doc ID:** `MMQN4GrgBOUpcqp5pC6R` | **Slug:** `wall-cabinet-assembly-installation`
- **Existing Live:** "Wall cabinet assembly & installation" · ₹199 · 45 min
- **Proposed Starting Price:** **₹189** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Assembles flat-pack wall cabinets and mounts them safely onto masonry walls with proper leveling and load-bearing anchors. Suitable for living rooms, kitchens and utility spaces. Wall anchors or heavy brackets may cost extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `wall cabinet installation`, `hanging cabinet assembly`, `tv wall cabinet`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Small Cabinet (up to 2 × 2 ft)** | ₹199 | **₹189** | 45 min | Assembly, leveling and mounting of one small wall cabinet. | `PENDING_ADMIN_REVIEW` |
| **Large Cabinet (up to 4 × 3 ft)** | ₹299 | **₹279** | 60 min | Assembly and heavy-duty anchoring of one large wall cabinet. | `PENDING_ADMIN_REVIEW` |

#### Cabinet Assembly
- **Doc ID:** `EZY8aTFnOJPE0TOUGzZf` | **Slug:** `cabinet-assembly`
- **Existing Live:** "Cabinet assembly" · ₹499 · 45 min
- **Proposed Starting Price:** **₹449** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **90 min** (15-min rolling slot aligned)
- **Description:** Complete assembly and hinge alignment of one floor-standing flat-pack storage cabinet or crockery unit. Includes door leveling and post-work cleanup. Customer supplies cabinet hardware kit; missing spare parts are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `cabinet assembly`, `crockery unit assembly`, `storage cabinet fitting`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **1-Door Cabinet** | ₹499 | **₹449** | 60 min | Full assembly and leveling of a 1-door storage cabinet. | `PENDING_ADMIN_REVIEW` |
| **2-Door Cabinet** | ₹549 | **₹499** | 90 min | Full assembly and hinge alignment of a 2-door cabinet. | `PENDING_ADMIN_REVIEW` |
| **3-Door Cabinet** | ₹599 | **₹549** | 105 min | Full assembly and door leveling of a 3-door cabinet. | `PENDING_ADMIN_REVIEW` |
| **Glass-Door Cabinet** | ₹549 | **₹499** | 90 min | Careful assembly of glass panels, hinges and magnetic catches. | `PENDING_ADMIN_REVIEW` |

### 5. Lock & Hinge (7 services)

#### Door Locks Repair & Fitting Combo · **PACKAGE**
- **Doc ID:** `EX6V5XvngjoxgSJ6vsec` | **Slug:** `door-locks-combo`
- **Existing Live:** "Combo for door locks" · ₹99 · 20 min
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: ₹99)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Combine multiple door lock repairs, replacements, latch installations and cupboard locks into a single visit. Ideal after moving into a new home or upgrading security hardware. Lock units and spare parts are billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `door lock combo`, `home lock upgrade`, `latch and lock package`

#### Hinges & Channels Repair Combo · **PACKAGE**
- **Doc ID:** `hnPW7GBuzO6OT8J960Ee` | **Slug:** `hinges-channels-combo`
- **Existing Live:** "Combo for hinges & channels" · ₹149 · 30 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: ₹149)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Group squeaky door hinges, sagging wardrobe shutters, window hinges and jammed drawer channels in one carpenter appointment. Keeps doors and cabinets aligned smoothly. Spare hinges and channels cost extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `hinge channel combo`, `wardrobe hinge bundle`, `drawer slide package`

#### Door Locks & Latches Repair
- **Doc ID:** `dFho6WKRMZEuBGfqL5yC` | **Slug:** `door-locks-latches-repair`
- **Existing Live:** "Door locks & latches repair" · ₹99 · 30 min
- **Proposed Starting Price:** **₹89** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Repair jammed, loose or misaligned door locks, latches, tower bolts and round knobs. Our carpenter tests key turn, latch catch and strike plate alignment before completion. Replacement lock cylinders or parts are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `door lock repair`, `latch repair`, `round knob lock repair`, `tower bolt repair`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Chain Latch Repair** | ₹99 | **₹89** | 15 min | Re-secures screws and aligns the sliding chain plate. | `PENDING_ADMIN_REVIEW` |
| **Lockable Latch / Aldrop Repair** | ₹99 | **₹89** | 15 min | Adjusts strike alignment and lubricates stiff latch movement. | `PENDING_ADMIN_REVIEW` |
| **Tower Bolt Repair** | ₹99 | **₹89** | 15 min | Re-drills receiver hole or tightens loose tower bolt mounting. | `PENDING_ADMIN_REVIEW` |
| **Handle / Mortise Lock Repair** | ₹199 | **₹179** | 30 min | Services lever handle, spindle and strike catch for smooth locking. | `PENDING_ADMIN_REVIEW` |
| **Round Knob Lock Repair** | ₹249 | **₹219** | 30 min | Disassembles, adjusts and tests jammed cylindrical knob locks. | `PENDING_ADMIN_REVIEW` |

#### Door Lock Replacement & Installation
- **Doc ID:** `WGa1cqbtN5DBxljrKKJS` | **Slug:** `door-lock-replacement-installation`
- **Existing Live:** "Door lock replace/install" · ₹129 · 30 min
- **Proposed Starting Price:** **₹119** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Clean, secure replacement or fresh installation of mortise handle locks, cylindrical knob locks, tower bolts, aldrops and chain latches. Lock hardware must be supplied by the customer or sourced at actual cost separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `door lock replacement`, `mortise lock installation`, `cylindrical lock`, `main door lock`, `safety lock`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Lockable Latch / Aldrop** | ₹129 | **₹119** | 30 min | Fits a new lockable latch cleanly onto wooden door and frame. | `PENDING_ADMIN_REVIEW` |
| **Tower Bolt** | ₹129 | **₹119** | 15 min | Mounts a new steel or brass tower bolt accurately. | `PENDING_ADMIN_REVIEW` |
| **Chain Latch / Safety Lock** | ₹129 | **₹119** | 15 min | Installs a safety chain latch on main entrance wooden doors. | `PENDING_ADMIN_REVIEW` |
| **Mortise / Handle Lock Replacement** | ₹299 | **₹279** | 45 min | Removes old lock body and fits a matching new mortise/handle lock. | `PENDING_ADMIN_REVIEW` |
| **Cylindrical / Round Knob Lock** | ₹499 | **₹399** | 45 min | Core drills or swaps cylindrical knob lock and aligns strike plate. | `PENDING_ADMIN_REVIEW` |
| **Main Door Handle Lock (New Fit)** | ₹699 | **₹599** | 60 min | Chisels a fresh cavity on a wooden door to install a brand-new mortise handle lock. | `PENDING_ADMIN_REVIEW` |

#### Cupboard & Drawer Locks
- **Doc ID:** `oz76OIbLl3OuOohLHwXN` | **Slug:** `cupboard-drawer-locks`
- **Existing Live:** "Cupboard & drawer locks" · ₹79 · 30 min
- **Proposed Starting Price:** **₹89** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Install or repair magnetic catches, cupboard latches, wardrobe locks and keyed drawer locks to keep storage units secure and shut tightly. Hardware items are charged separately if not provided.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `cupboard lock`, `wardrobe lock`, `drawer lock`, `magnetic catch`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Magnetic Catch Repair / Install** | ₹99 | **₹89** | 15 min | Replaces weak or misaligned magnetic door catches. | `PENDING_ADMIN_REVIEW` |
| **Cupboard Latch Repair / Install** | ₹99 | **₹89** | 15 min | Fits or adjusts simple latch/tower bolt on cupboard doors. | `PENDING_ADMIN_REVIEW` |
| **Drawer Lock Installation** | ₹149 | **₹139** | 30 min | Drills keyhole and mounts a new cam/deadbolt drawer lock. | `PENDING_ADMIN_REVIEW` |
| **Cupboard / Wardrobe Lock Install** | ₹149 | **₹139** | 30 min | Installs a keyed wardrobe or cabinet lock with accurate striker fit. | `PENDING_ADMIN_REVIEW` |

#### Door Hinge Repair & Replacement
- **Doc ID:** `HNJWfYfD8tBoAGqbAJKu` | **Slug:** `door-hinge-repair-replacement`
- **Existing Live:** "Door hinges repair/replacement" · ₹199 · 30 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Get professional repair or replacement of loose, noisy or damaged hinges on wooden doors, windows and cupboards. Our carpenter checks hinge mortise depth, screw grip and shutter balance so everything swings smoothly. Replacement hinges are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `door hinge repair`, `hinge replacement`, `window hinge`, `cupboard hinge`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Cupboard Hinge Repair (up to 2)** | ₹149 | **₹139** | 30 min | Tunes or replaces up to 2 wardrobe/cabinet hinges. | `PENDING_ADMIN_REVIEW` |
| **Window Hinge Repair / Replace** | ₹149 | **₹139** | 30 min | Fixes loose or rusted hinges on one wooden casement window. | `PENDING_ADMIN_REVIEW` |
| **Door Hinge Repair (per hinge)** | ₹199 | **₹169** | 30 min | Re-anchors loose screws and restores smooth door swing. | `PENDING_ADMIN_REVIEW` |
| **Door Hinge Replacement (per hinge)** | ₹269 | **₹229** | 45 min | Removes worn hinge and mortise-fits a new heavy-duty hinge. | `PENDING_ADMIN_REVIEW` |

#### Channel Repair & Replacement
- **Doc ID:** `qhqCgvweQErq4n8RrHah` | **Slug:** `channel-repair-replacement`
- **Existing Live:** "Channel repair & replacement" · ₹199 · 30 min
- **Proposed Starting Price:** **₹179** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Fix bent, noisy or stuck telescopic runners on wardrobe and kitchen drawers. Covers alignment checks, screw reinforcement and pair replacement. New regular or soft-close channel hardware is charged separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `drawer channel repair`, `wardrobe channel replacement`, `soft close channel`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Regular Channel Repair / Replace** | ₹199 | **₹179** | 30 min | Repairs or swaps one pair of normal telescopic ball-bearing channels. | `PENDING_ADMIN_REVIEW` |
| **Soft-Close Channel Repair / Replace** | ₹299 | **₹269** | 45 min | Repairs or swaps one pair of damped soft-close channels. | `PENDING_ADMIN_REVIEW` |

### 6. Curtain & Window (7 services)

#### Curtains & Windows Combo · **PACKAGE**
- **Doc ID:** `1r7AhczN161pkNRuzVUr` | **Slug:** `curtains-windows-combo`
- **Existing Live:** "Combo for curtains & windows" · ₹49 · 15 min
- **Proposed Starting Price:** **₹49** *(UC Mumbai benchmark: ₹49)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Bundle curtain rods, window blinds, mosquito mesh, latches and AC frame fitting in a single visit. Perfect for room setups and seasonal window prep. Rods, blinds, mesh and brackets are charged separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `curtain window combo`, `blinds and rod package`

#### Curtain Rod Installation
- **Doc ID:** `TtKbAS5Dh6vXTlM0ZZ9x` | **Slug:** `curtain-rod-installation`
- **Existing Live:** "Curtain rod installation" · ₹199 · 20 min
- **Proposed Starting Price:** **₹169** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Precise measurement, masonry drilling and bubble-level bracket mounting for single or double curtain rods. Ensures even drape hang without sagging. Curtain rods, finials and brackets must be supplied by the customer or billed extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `curtain rod installation`, `double curtain rod`, `curtain bracket drilling`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Single Rod (up to 2 brackets)** | ₹199 | **₹169** | 30 min | Drills and mounts one single curtain rod with up to 2 brackets. | `PENDING_ADMIN_REVIEW` |
| **Single Rod (3 brackets)** | ₹229 | **₹199** | 30 min | Drills and levels one wide single rod with center support bracket. | `PENDING_ADMIN_REVIEW` |
| **Double Rod (up to 2 brackets)** | ₹229 | **₹199** | 30 min | Mounts double-layer curtain brackets accurately with level check. | `PENDING_ADMIN_REVIEW` |
| **Double Rod (3 brackets)** | ₹249 | **₹229** | 45 min | Heavy-duty 3-bracket double curtain rod installation. | `PENDING_ADMIN_REVIEW` |

#### Mosquito Net Installation
- **Doc ID:** `4TYgHsWR2i39QZAROg7h` | **Slug:** `mosquito-net-installation`
- **Existing Live:** "Mosquito net installation" · ₹149 · 30 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Clean fitting for magnetic, Velcro or framed mosquito nets on apartment windows and ventilators. Keeps bugs out while maintaining airflow. Mosquito net fabric and Velcro/frame materials are billed extra if required.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `mosquito net installation`, `window mesh fitting`, `anti mosquito screen`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Small Window (up to 2 × 3 ft)** | ₹149 | **₹139** | 30 min | Measures and mounts mosquito mesh on one small window. | `PENDING_ADMIN_REVIEW` |
| **Medium Window (up to 5 × 6 ft)** | ₹249 | **₹229** | 45 min | Fits mesh cleanly around one medium window frame. | `PENDING_ADMIN_REVIEW` |
| **Large Window / Balcony (up to 7 × 8 ft)** | ₹399 | **₹349** | 60 min | Installs full-coverage mosquito net on one large opening. | `PENDING_ADMIN_REVIEW` |

#### Window Blinds Fitting & Measurement
- **Doc ID:** `mfcjaCLWkY1ial4ax07m` | **Slug:** `window-blinds-fitting-measurement`
- **Existing Live:** "Blinds fitting inspection & measurement" · ₹49 · 20 min
- **Proposed Starting Price:** **₹49** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Exact window measurements before ordering blinds, plus neat level installation for manual roller/zebra or motorized blinds. Includes smooth roll-test and bracket check. Blinds and electrical power points for motorized units are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `blinds installation`, `roller blinds fitting`, `blinds measurement`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Measurement for Blinds** | ₹49 | **₹49** | 15 min | Accurate width/drop measurements for blinds ordering; adjustable on installation. | `PENDING_ADMIN_REVIEW` |
| **Non-Motorized Blinds Fitting** | ₹199 | **₹179** | 30 min | Drills brackets and fits one manual blind set with cord safety test. | `PENDING_ADMIN_REVIEW` |
| **Motorized Blinds Fitting** | ₹299 | **₹269** | 45 min | Mounts motorized blind brackets and checks smooth mechanical travel. | `PENDING_ADMIN_REVIEW` |

#### Window Accessories Installation
- **Doc ID:** `J6YNeE6Mi3eo5CJNVqXy` | **Slug:** `window-accessories-installation`
- **Existing Live:** "Window accessories" · ₹99 · 30 min
- **Proposed Starting Price:** **₹89** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **15 min** (15-min rolling slot aligned)
- **Description:** Quick fitting or replacement of wooden window hooks, latches and handles for safer, tighter closing. Hardware accessories are billed extra if not already on hand.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `window hook`, `window latch`, `window handle replacement`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Window Hook** | ₹99 | **₹89** | 15 min | Mounts or replaces a window wind hook. | `PENDING_ADMIN_REVIEW` |
| **Window Latch** | ₹99 | **₹89** | 15 min | Installs a new window latch aligned to the frame. | `PENDING_ADMIN_REVIEW` |
| **Window Handle** | ₹99 | **₹89** | 15 min | Fits or replaces one wooden window pull handle. | `PENDING_ADMIN_REVIEW` |

#### Window AC Frame Install / Removal
- **Doc ID:** `ZoZSolvsCLt5b7N2NmKO` | **Slug:** `window-ac-frame-install-removal`
- **Existing Live:** "Window AC frame install/uninstall" · ₹99 · 30 min
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Carpentry support for wooden Window AC frames — installing a sturdy mounting frame or neatly closing the window opening with plywood after AC removal. Plywood sheets, sealant and framing timber are billed extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `window ac frame`, `ac wooden frame`, `close window after ac removal`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Window Closing (post AC removal)** | ₹99 | **₹99** | 30 min | Covers empty AC cutout with customer-supplied board/panel. | `PENDING_ADMIN_REVIEW` |
| **Window AC Frame Installation** | ₹349 | **₹319** | 45 min | Measures, fits and secures a wooden support frame ready for AC mounting. | `PENDING_ADMIN_REVIEW` |

#### Window Misalignment & Jam Repair
- **Doc ID:** `NzHwGdjJCwG2uWyhYPs7` | **Slug:** `window-misalignment-jam-repair`
- **Existing Live:** "Window misalignment/jam repair" · ₹149 · 30 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Fixes stuck, swollen or crooked wooden windows that refuse to latch cleanly. Includes hinge servicing and clearance tuning so windows glide easily. Spare hinges or handles cost extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `window jam repair`, `window alignment`, `wooden window repair`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Window Hinge Repair / Replace** | ₹149 | **₹139** | 30 min | Tightens or replaces a damaged wooden window hinge. | `PENDING_ADMIN_REVIEW` |
| **Misalignment / Jam Repair** | ₹199 | **₹179** | 30 min | Adjusts rubbing edges so one stuck wooden window shuts effortlessly. | `PENDING_ADMIN_REVIEW` |

### 7. Furniture Repair (3 services)

#### Furniture Repair Combo · **PACKAGE**
- **Doc ID:** `2zCyM9kmG3WqHtjfHsNA` | **Slug:** `furniture-repair-combo`
- **Existing Live:** "Combo for furniture repair" · ₹199 · 30 min
- **Proposed Starting Price:** **₹179** *(UC Mumbai benchmark: ₹199)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Tackle creaky beds, wobbly dining chairs, unstable tables and loose wooden sofa legs together in one carpenter visit. Includes inspection and firm structural tightening; wood adhesive, brackets or timber replacements are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `furniture repair combo`, `bed chair repair package`

#### Wooden Bed Repair
- **Doc ID:** `8SnVyYzp71FE31Xz0Mpb` | **Slug:** `wooden-bed-repair`
- **Existing Live:** "Wooden bed repair" · ₹199 · 45 min
- **Proposed Starting Price:** **₹179** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Stop squeaking, shaking or sagging wooden beds. Our carpenter inspects bed frame joints, headboards and under-mattress support slats, reinforces weak fasteners and checks balance. Brackets, extra planks and screws are charged separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `wooden bed repair`, `creaky bed fix`, `bed headboard repair`, `bed support slat`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Headboard Repair** | ₹199 | **₹179** | 45 min | Re-secures wobbling headboards and strengthens wall/frame mounts. | `PENDING_ADMIN_REVIEW` |
| **Bed Frame / Support Repair** | ₹299 | **₹269** | 60 min | Reinforces sagging frame rails, slats or loose leg joints. | `PENDING_ADMIN_REVIEW` |

#### Wooden Chair, Table & Sofa Repair
- **Doc ID:** `CNXc5k2kTNQQ97zlk53b` | **Slug:** `wooden-chair-table-sofa-repair`
- **Existing Live:** "Wooden chair, table, sofa repair" · ₹49 · 30 min
- **Proposed Starting Price:** **₹49** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Fixes squeaky, wobbly or unbalanced wooden chairs, dining tables and sofa frames at home. Includes joint tightening, basic leveling and stability testing. Spare legs, brackets, buffers and wood glue are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `wooden chair repair`, `wooden table repair`, `wooden sofa repair`, `furniture joint repair`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Chair Plastic Buffer Install** | ₹49 | **₹49** | 15 min | Fits protective plastic buffers on chair legs. | `PENDING_ADMIN_REVIEW` |
| **Table Plastic Buffer Install** | ₹49 | **₹49** | 15 min | Installs leveling buffers under table legs. | `PENDING_ADMIN_REVIEW` |
| **Table Balance Issue** | ₹49 | **₹69** | 15 min | Levels uneven wooden table legs for steady seating. | `PENDING_ADMIN_REVIEW` |
| **Wooden Sofa Leg Repair** | ₹79 | **₹89** | 30 min | Secures loose or tilted wooden sofa legs. | `PENDING_ADMIN_REVIEW` |
| **Wooden Chair Repair (Wobbly / Balance)** | ₹99 | **₹89** | 30 min | Eliminates squeaks and wobble on one wooden chair. | `PENDING_ADMIN_REVIEW` |
| **Wooden Table Squeaky / Wobbly** | ₹99 | **₹89** | 30 min | Reinforces loose bolts and timber joints on one table. | `PENDING_ADMIN_REVIEW` |
| **Wooden Sofa Squeaky / Frame** | ₹99 | **₹99** | 45 min | Tightens sofa frame fasteners to reduce movement and creaking. | `PENDING_ADMIN_REVIEW` |

### 8. Furniture Assembly (18 services)

#### Single Bed Assembly
- **Doc ID:** `Y71ER8aT4eN46GGOiaZj` | **Slug:** `single-bed-assembly`
- **Existing Live:** "Single bed assembly" · ₹449 · 45 min
- **Proposed Starting Price:** **₹399** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **90 min** (15-min rolling slot aligned)
- **Description:** Careful unpacking checks, full flat-pack assembly, bolt tightening and leveling of one single wooden or engineered-wood bed. Packaging cleanup included; missing hardware or replacement brackets are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `single bed assembly`, `bed installation`, `flat pack bed`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Without Storage** | ₹449 | **₹399** | 90 min | Assembles one non-storage single bed and checks slat alignment. | `PENDING_ADMIN_REVIEW` |
| **With Storage** | ₹549 | **₹499** | 120 min | Assembles storage panels, headboard and mattress deck. | `PENDING_ADMIN_REVIEW` |

#### Double Bed Assembly
- **Doc ID:** `lC7wGIv6lrpoBgWIKGYY` | **Slug:** `double-bed-assembly`
- **Existing Live:** "Double bed assembly" · ₹599 · 60 min
- **Proposed Starting Price:** **₹549** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **150 min** (15-min rolling slot aligned)
- **Description:** Complete assembly and stability inspection for one queen or king double bed (solid or engineered wood). Ensures creak-free joints and level legs. Spare screws/brackets outside the box are charged extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `double bed assembly`, `queen bed assembly`, `king bed installation`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Without Storage** | ₹599 | **₹549** | 120 min | Full frame assembly and bolt torque check. | `PENDING_ADMIN_REVIEW` |
| **With Storage** | ₹899 | **₹799** | 180 min | Complete assembly of storage compartments, drawers and frame. | `PENDING_ADMIN_REVIEW` |

#### Hydraulic Bed Assembly
- **Doc ID:** `nB71BxayCSxYTS0Pr8JO` | **Slug:** `hydraulic-bed-assembly`
- **Existing Live:** "Hydraulic bed assembly" · ₹1299 · 90 min
- **Proposed Starting Price:** **₹1149** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **120 min** (15-min rolling slot aligned)
- **Description:** Precision assembly and lift-mechanism calibration for single or double hydraulic storage beds. Ensures balanced gas-lift movement and safe closing. Hydraulic pistons outside the original kit are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `hydraulic bed assembly`, `lift bed installation`, `storage bed carpenter`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Single Hydraulic Bed** | ₹1299 | **₹1149** | 120 min | Full assembly and piston tension balancing. | `PENDING_ADMIN_REVIEW` |
| **Double Hydraulic Bed** | ₹1499 | **₹1349** | 180 min | Full double frame, box and dual hydraulic lift installation. | `PENDING_ADMIN_REVIEW` |

#### Single Door Wardrobe Assembly
- **Doc ID:** `AUx517ezduLoEsjDwuHa` | **Slug:** `single-door-wardrobe-assembly`
- **Existing Live:** "Single door wardrobe assembly" · ₹599 · 120 min
- **Proposed Starting Price:** **₹549** *(UC Mumbai benchmark: ₹599)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **120 min** (15-min rolling slot aligned)
- **Description:** Flat-pack assembly, hinge leveling and shelf fitting for one single-door engineered or solid wood wardrobe. Includes basic cleanup; wall-anchoring L-brackets or missing parts are billed extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `single door wardrobe assembly`, `almirah assembly`, `1 door cupboard`

#### Double Door Wardrobe Assembly
- **Doc ID:** `bdxy3VwJInw5q9jDmqYE` | **Slug:** `double-door-wardrobe-assembly`
- **Existing Live:** "Double door wardrobe assembly" · ₹849 · 120 min
- **Proposed Starting Price:** **₹749** *(UC Mumbai benchmark: ₹849)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **120 min** (15-min rolling slot aligned)
- **Description:** End-to-end assembly of one two-door wardrobe including back panel alignment, concealed hinges, handles and hanging rods. Verified straight doors and cleanup included; extra hardware is billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `double door wardrobe assembly`, `2 door wardrobe fitting`

#### Three Door Wardrobe Assembly
- **Doc ID:** `cd7MkofRnUlNd7TIeXzF` | **Slug:** `three-door-wardrobe-assembly`
- **Existing Live:** "Three door wardrobe assembly" · ₹949 · 150 min
- **Proposed Starting Price:** **₹899** *(UC Mumbai benchmark: ₹949)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **150 min** (15-min rolling slot aligned)
- **Description:** Complete assembly and shutter alignment for one three-door modular wardrobe with internal shelves and drawers. Missing kit fasteners or wall-safety anchors are charged separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `three door wardrobe assembly`, `3 door wardrobe carpenter`

#### Four Door Wardrobe Assembly
- **Doc ID:** `HrWKo6PLEE20V2sDdvQa` | **Slug:** `four-door-wardrobe-assembly`
- **Existing Live:** "Four door wardrobe assembly" · ₹1049 · 180 min
- **Proposed Starting Price:** **₹999** *(UC Mumbai benchmark: ₹1049)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **180 min** (15-min rolling slot aligned)
- **Description:** Full assembly of a large four-door wardrobe including internal dividers, drawer channels, soft-close hinges and final door leveling. Spare hardware or wall-anchoring kits are extra if required.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `four door wardrobe assembly`, `4 door almirah assembly`

#### Study Table Assembly
- **Doc ID:** `wsgFcffi7trjOUdYn5kp` | **Slug:** `study-table-assembly`
- **Existing Live:** "Study table assembly" · ₹449 · 45 min
- **Proposed Starting Price:** **₹399** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **90 min** (15-min rolling slot aligned)
- **Description:** Neat assembly and leveling of flat-pack study or computer desks, including leg alignment and optional drawers. Replacement cam locks or screws beyond the supplied box are extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `study table assembly`, `computer desk assembly`, `work from home table`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Without Drawers** | ₹449 | **₹399** | 60 min | Assembles table top, legs and modesty panel with wobble check. | `PENDING_ADMIN_REVIEW` |
| **With Drawers** | ₹699 | **₹599** | 120 min | Full desk assembly plus drawer channel installation and alignment. | `PENDING_ADMIN_REVIEW` |

#### Standing Desk Assembly
- **Doc ID:** `eMCoxQvsz0Kgyy9S1HcV` | **Slug:** `standing-desk-assembly`
- **Existing Live:** "Standing table assembly" · ₹999 · 150 min
- **Proposed Starting Price:** **₹899** *(UC Mumbai benchmark: ₹999)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **120 min** (15-min rolling slot aligned)
- **Description:** Mechanical frame assembly, desktop mounting and cable-tray fitting for one sit-stand or height-adjustable desk. Includes basic lift test; electrical socket work is excluded.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `standing desk assembly`, `height adjustable desk carpenter`

#### Coffee Table Assembly
- **Doc ID:** `Mm5TZ34duxQwqNdx8K9B` | **Slug:** `coffee-table-assembly`
- **Existing Live:** "Coffee table assembly" · ₹269 · 30 min
- **Proposed Starting Price:** **₹249** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Quick, wobble-free assembly of center, coffee or nested tables with glass/wood top care. Extra missing fasteners are billed at actual cost.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `coffee table assembly`, `center table fitting`, `nested table`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Regular Coffee Table** | ₹269 | **₹249** | 30 min | Assembles legs, lower shelf and tabletop cleanly. | `PENDING_ADMIN_REVIEW` |
| **Foldable / Lift-Top Table** | ₹399 | **₹349** | 45 min | Mounts folding hinges and verifies smooth lift action. | `PENDING_ADMIN_REVIEW` |
| **Nest of Tables** | ₹499 | **₹449** | 45 min | Complete assembly and spacing check for nested sets. | `PENDING_ADMIN_REVIEW` |

#### Office Chair Assembly
- **Doc ID:** `wCt6hwqpGU32d7gx4Mn6` | **Slug:** `office-chair-assembly`
- **Existing Live:** "Office chair assembly" · ₹249 · 30 min
- **Proposed Starting Price:** **₹219** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Assembles one flat-pack office, study or ergonomic chair including caster wheels, gas lift, armrest alignment and swivel test. Includes cleanup; spare parts beyond the box cost extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `office chair assembly`, `ergonomic chair fitting`, `computer chair`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Without Wheels** | ₹249 | **₹219** | 30 min | Assembles seat, backrest and fixed leg frame. | `PENDING_ADMIN_REVIEW` |
| **Hydraulic (Without Arms)** | ₹299 | **₹249** | 30 min | Fits wheel base, gas lift cylinder and backrest. | `PENDING_ADMIN_REVIEW` |
| **Hydraulic (With Arm Support)** | ₹299 | **₹269** | 30 min | Full assembly of armrests, tilt mechanism, wheels and gas lift. | `PENDING_ADMIN_REVIEW` |

#### Bookshelf Assembly & Installation
- **Doc ID:** `52RR2hNPadYVWpqZZMOu` | **Slug:** `bookshelf-assembly-installation`
- **Existing Live:** "Book shelf/bookcase assembly & installation" · ₹249 · 45 min
- **Proposed Starting Price:** **₹219** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Assembles flat-pack bookcases or modular bookshelves with tight cam joints, shelf pins and anti-tip leveling. Wall anchoring brackets/drilling bits for porcelain tiles cost extra if required.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `bookshelf assembly`, `bookcase installation`, `library rack fitting`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Single Shelf Unit** | ₹249 | **₹219** | 30 min | Assembly and leveling of 1-shelf unit. | `PENDING_ADMIN_REVIEW` |
| **3-Shelf Bookcase** | ₹299 | **₹269** | 45 min | Full assembly and alignment of 3-shelf rack. | `PENDING_ADMIN_REVIEW` |
| **6-Shelf Bookcase** | ₹399 | **₹349** | 60 min | Assembly of tall 6-tier bookcase. | `PENDING_ADMIN_REVIEW` |
| **9-Shelf Bookcase** | ₹499 | **₹449** | 75 min | Assembly and brace tightening for 9-tier rack. | `PENDING_ADMIN_REVIEW` |
| **12-Shelf Bookcase** | ₹599 | **₹549** | 90 min | Complete assembly of 12-compartment shelving unit. | `PENDING_ADMIN_REVIEW` |

#### Shelving Unit Assembly & Installation
- **Doc ID:** `SJ5m8BXjmP5FgoFdE2Cd` | **Slug:** `shelving-unit-assembly-installation`
- **Existing Live:** "Shelving unit assembly & installation" · ₹199 · 30 min
- **Proposed Starting Price:** **₹179** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Professional assembly of modular utility or display shelving racks. Includes cross-brace tightening and basic leveling. Customer supplies the unit; wall mounting anchors are extra if requested.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `shelving unit assembly`, `storage rack installation`, `display shelf`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Compact Shelving Unit** | ₹199 | **₹179** | 30 min | Assembles one compact shelving rack. | `PENDING_ADMIN_REVIEW` |
| **Up to 4 Shelves** | ₹299 | **₹269** | 45 min | Full assembly and leveling of up to 4 tiers. | `PENDING_ADMIN_REVIEW` |
| **Up to 16 Shelves / Cubes** | ₹699 | **₹599** | 90 min | Assembly of large multi-cube shelving systems. | `PENDING_ADMIN_REVIEW` |

#### Shoe Rack Assembly
- **Doc ID:** `r5bEUAYoYjZytjBOLsNb` | **Slug:** `shoe-rack-assembly`
- **Existing Live:** "Shoe rack assembly" · ₹199 · 30 min
- **Proposed Starting Price:** **₹179** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Quick assembly for open, tiered or tilt-out wooden shoe racks with clean door alignment. Missing spare screws or wall anchors are charged separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `shoe rack assembly`, `tilt out shoe rack`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Regular Shoe Rack** | ₹199 | **₹179** | 30 min | Assembles one regular open or single-door shoe rack. | `PENDING_ADMIN_REVIEW` |
| **Tilt-Out Shoe Rack** | ₹349 | **₹299** | 45 min | Fits tilt mechanisms carefully and levels front flaps. | `PENDING_ADMIN_REVIEW` |

#### Shoe Cabinet Assembly
- **Doc ID:** `muDMDmbzH5SGbMd6gNeT` | **Slug:** `shoe-cabinet-assembly`
- **Existing Live:** "Shoe cabinet assembly" · ₹299 · 45 min
- **Proposed Starting Price:** **₹269** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **60 min** (15-min rolling slot aligned)
- **Description:** Complete assembly and shutter leveling for enclosed shoe cabinets based on compartment count. Keeps entryway storage sturdy and wobble-free; extra hardware is billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `shoe cabinet assembly`, `wooden shoe almirah`, `entryway cabinet`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **2 Compartments** | ₹299 | **₹269** | 45 min | Assembly and door leveling. | `PENDING_ADMIN_REVIEW` |
| **3 Compartments** | ₹349 | **₹319** | 60 min | Assembly and hinge/flap alignment. | `PENDING_ADMIN_REVIEW` |
| **4 Compartments** | ₹449 | **₹399** | 75 min | Full assembly and back-panel stabilization. | `PENDING_ADMIN_REVIEW` |
| **4+ Compartments** | ₹549 | **₹499** | 90 min | Complete assembly with shelf leveling. | `PENDING_ADMIN_REVIEW` |

#### Mandir Assembly & Installation
- **Doc ID:** `aF5HHZ6dRNc0j0HeUUu9` | **Slug:** `mandir-assembly-installation`
- **Existing Live:** "Mandir assembly & installation" · ₹199 · 30 min
- **Proposed Starting Price:** **₹199** *(UC Mumbai benchmark: ₹199)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Careful assembly and optional wall mounting of one wooden home mandir/pooja unit with precise leveling and neat finish. Wall anchors or heavy tile drilling bits are extra if required.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `mandir installation`, `wooden pooja unit assembly`, `wall mandir`

#### Baby Cot / Crib Assembly
- **Doc ID:** `DcHJTBIfHV1WbM3kHqtr` | **Slug:** `baby-cot-crib-assembly`
- **Existing Live:** "Cot assembly" · ₹399 · 30 min
- **Proposed Starting Price:** **₹349** *(UC Mumbai benchmark: ₹399)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Safe, thorough assembly of one wooden baby cot or crib with double-checked rail locks, fasteners and stability testing. Spare parts outside the box are charged separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `baby cot assembly`, `crib installation`, `wooden cot`

#### Table & Chair Wheel Fitting
- **Doc ID:** `ooj2yuAJfNUsMOQ16xgX` | **Slug:** `table-chair-wheel-fitting`
- **Existing Live:** "Table/chair wheel fitting" · ₹119 · 15 min
- **Proposed Starting Price:** **₹109** *(UC Mumbai benchmark: ₹119)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **15 min** (15-min rolling slot aligned)
- **Description:** Installs or replaces caster wheels on office chairs, wooden tables or rolling trolleys and tests smooth floor glide. Caster wheels are billed separately if not provided.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `chair wheel replacement`, `caster wheel fitting`, `trolley wheel`

### 9. Kitchen Fittings (3 services)

#### Kitchen Fittings Combo · **PACKAGE**
- **Doc ID:** `lHZIfcsLCdJNPDV5pwra` | **Slug:** `kitchen-fittings-combo`
- **Existing Live:** "Combo for kitchen fittings" · ₹149 · 20 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: ₹149)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Bundle modular kitchen hinges, hydraulic stays, pull-out drawer channels, utensil racks and shelves into one visit. Ideal for keeping kitchen cabinets smooth and organized. Spare parts are charged extra.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `kitchen fittings combo`, `modular kitchen repair package`

#### Kitchen Drawer & Cabinet Repair
- **Doc ID:** `KwRPb45ic8iqo6Gp5png` | **Slug:** `kitchen-drawer-cabinet-repair`
- **Existing Live:** "Drawer & cabinet" · ₹99 · 30 min
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Restores smooth opening for modular kitchen overhead shutters, pull-out baskets and cutlery drawers. Covers hydraulic lifts, concealed hinges and telescopic channels. Hardware replacements are billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `kitchen cabinet repair`, `kitchen hydraulic lift`, `modular kitchen hinge`, `pull out basket`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Cabinet Hydraulic Lift Repair** | ₹99 | **₹99** | 15 min | Adjusts tension or swaps one kitchen cabinet gas spring/hydraulic lift. | `PENDING_ADMIN_REVIEW` |
| **Kitchen Hinge Repair / Replace (up to 2)** | ₹149 | **₹139** | 30 min | Aligns sagging shutters or replaces up to 2 cabinet hinges. | `PENDING_ADMIN_REVIEW` |
| **Regular Channel Repair** | ₹199 | **₹179** | 30 min | Services or replaces standard telescopic kitchen drawer slides. | `PENDING_ADMIN_REVIEW` |
| **Soft-Close Channel Repair** | ₹299 | **₹269** | 45 min | Aligns or replaces heavy-duty soft-close modular kitchen channels. | `PENDING_ADMIN_REVIEW` |

#### Utensil Rack Installation
- **Doc ID:** `rinGO29PR9UBfcJpEzwi` | **Slug:** `utensil-rack-installation`
- **Existing Live:** "Utensil rack installation" · ₹199 · 20 min
- **Proposed Starting Price:** **₹179** *(UC Mumbai benchmark: ₹199)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Level wall mounting for stainless-steel dish drainers, utensil racks and spice organizers over kitchen counters or sinks. Specialized tile drilling bits are billed separately if needed.
- **Extras / Materials:** Porcelain or granite tile drilling may require special drilling bits at extra cost.
- **SEO Keywords:** `utensil rack installation`, `dish drainer mount`, `kitchen wall rack`

### 10. Bath Fittings & Mirrors (3 services)

#### Bathroom Mirror Cabinet Installation
- **Doc ID:** `ODiqXOSvDRIm4FTXFZ8D` | **Slug:** `bathroom-mirror-cabinet-installation`
- **Existing Live:** "Bathroom mirror cabinet installation" · ₹499 · 60 min
- **Proposed Starting Price:** **₹449** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **60 min** (15-min rolling slot aligned)
- **Description:** Safe drilling and level mounting for waterproof bathroom mirror cabinets above washbasins. Includes door check and neat tile cleanup. Specialized diamond bits for vitrified/porcelain tiles cost extra.
- **Extras / Materials:** Porcelain/vitrified tiles require special drilling bits charged separately.
- **SEO Keywords:** `bathroom mirror cabinet`, `washbasin cabinet mount`, `medicine cabinet`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **1-Door Mirror Cabinet** | ₹499 | **₹449** | 60 min | Anchors and levels one 1-door bathroom mirror cabinet. | `PENDING_ADMIN_REVIEW` |
| **2-Door Mirror Cabinet** | ₹699 | **₹599** | 75 min | Heavy-duty wall anchoring and door alignment for 2-door cabinet. | `PENDING_ADMIN_REVIEW` |

#### Bath Accessories Installation · **NEW (Inactive until price approval)**
- **Doc ID:** `carpenter-bath-accessories-install` | **Slug:** `bath-accessories-installation`
- **Existing Live:** N/A (new)
- **Proposed Starting Price:** **₹89** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Careful tile drilling and mounting for everyday bathroom hardware including soap dishes, towel rods, tumbler holders and racks. Tile-safe drilling bits for porcelain/vitrified tiles are charged extra if required.
- **Extras / Materials:** Porcelain or vitrified tile drilling may require specialized bits charged separately.
- **SEO Keywords:** `bath accessories installation`, `towel rack mounting`, `soap holder drilling`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Soap Holder** | ₹99 | **₹89** | 15 min | Careful tile drilling and firm mounting of one soap holder. | `PENDING_ADMIN_REVIEW` |
| **Small Holder (Toothbrush / Tissue)** | ₹99 | **₹89** | 15 min | Mounts one small holder level on ceramic or masonry wall. | `PENDING_ADMIN_REVIEW` |
| **Towel / Holding Rod** | ₹149 | **₹139** | 30 min | Secure dual-bracket wall installation for one towel rod. | `PENDING_ADMIN_REVIEW` |
| **Towel Rack** | ₹149 | **₹139** | 30 min | Level installation with load check for one towel rack. | `PENDING_ADMIN_REVIEW` |

#### Bath Fittings Combo · **PACKAGE** · **NEW (Inactive until price approval)**
- **Doc ID:** `carpenter-combo-bath-fittings` | **Slug:** `bath-fittings-combo`
- **Existing Live:** N/A (new)
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: ₹99)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Bundle mirror installation, bathroom mirror cabinets, corner shelves, towel racks and soap holders in one tidy visit. Tile-safe drilling bits and hardware items are billed separately.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `bath fittings combo`, `bathroom mounting package`

### 11. Balcony Fittings (3 services)

#### Clothes Hanger Installation
- **Doc ID:** `1vKVinjdVnuc6Diusd6Z` | **Slug:** `clothes-hanger-installation`
- **Existing Live:** "Clothes hanger installation" · ₹199 · 30 min
- **Proposed Starting Price:** **₹179** *(UC Mumbai benchmark: per variation)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **45 min** (15-min rolling slot aligned)
- **Description:** Professional installation of wall-mounted or ceiling pulley cloth drying hangers in balconies and utility areas. Includes load-bearing anchor checks and rope/pulley calibration. Hanger kit is customer-supplied.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `clothes hanger installation`, `ceiling cloth drying hanger`, `pulley drying rack`

| Variation | UC Mumbai | Proposed Price | Duration | Short Scope | Status |
|---|---:|---:|---:|---|---|
| **Wall-Mounted Hanger** | ₹199 | **₹179** | 30 min | Drills masonry brackets and mounts one wall-mounted clothes hanger. | `PENDING_ADMIN_REVIEW` |
| **Ceiling-Mounted (Fixed Frame)** | ₹449 | **₹399** | 60 min | Installs fixed ceiling brackets, anchors and rods neatly. | `PENDING_ADMIN_REVIEW` |
| **Ceiling-Mounted (Modular Pulley)** | ₹799 | **₹699** | 90 min | Full ceiling pulley drilling, stainless rod threading and smooth-lift tuning. | `PENDING_ADMIN_REVIEW` |

#### Cloth Drying Rope Installation
- **Doc ID:** `pE7aHigx37oYee2RNWY5` | **Slug:** `cloth-drying-rope-installation`
- **Existing Live:** "Cloth drying rope installation" · ₹159 · 15 min
- **Proposed Starting Price:** **₹139** *(UC Mumbai benchmark: ₹159)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **15 min** (15-min rolling slot aligned)
- **Description:** Drills wall anchor hooks and stretches tensioned drying ropes across balconies or wash areas for sag-free everyday laundry drying. Hooks and ropes are billed extra if not provided.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `cloth drying rope`, `balcony rope hooks`, `laundry line installation`

#### Ceiling Hook & Fastener Installation
- **Doc ID:** `lmup1oHOQPfiRX4mCAJr` | **Slug:** `ceiling-hook-fastener-installation`
- **Existing Live:** "Ceiling Hook/Fastener Installation" · ₹99 · 20 min
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: ₹99)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Heavy-duty anchor fastener drilling into RCC ceilings for jhula swings, hanging planters, ceiling lights or laundry lines. Heavy fasteners are billed separately at actual cost.
- **Extras / Materials:** Hardware, spare parts and raw materials are charged separately at actuals if required.
- **SEO Keywords:** `ceiling hook installation`, `swing hook drilling`, `planter ceiling fastener`

### 12. Other Carpentry Services (1 services)

#### Carpenter Inspection & Consultation
- **Doc ID:** `GqjPmwOcVQEm60fj0nCW` | **Slug:** `carpenter-inspection-consultation`
- **Existing Live:** "Book a carpenter" · ₹99 · 20 min
- **Proposed Starting Price:** **₹99** *(UC Mumbai benchmark: ₹49)* · **Approval:** `PENDING_ADMIN_REVIEW`
- **Normalized Duration:** **30 min** (15-min rolling slot aligned)
- **Description:** Not sure what woodwork, repair or material is needed? Book a skilled carpenter for on-site inspection, measurements and a transparent written estimate before work begins. Consultation fee is adjusted in your final invoice if approved.
- **Extras / Materials:** Inspection/consultation fee is adjusted when you approve the service quote.
- **SEO Keywords:** `book a carpenter`, `carpenter consultation`, `custom woodwork estimate`, `carpenter near me`

## 3. Duplicate / Redundant Services Safely Deactivated

None of these documents are deleted — existing bookings referencing them remain intact. Each doc is marked `status: "Inactive"` with `replacedByServiceId` pointing to its canonical parent.

| Deprecated Doc ID | Consolidated Into | Reason |
|---|---|---|
| `Hy9XEPDgqNNFfY3fBfCY` | `3WoIziOIhde33n7l3NVs` | Duplicate of New Wooden Door Installation (3WoIziOIhde33n7l3NVs); had corrupted 59-min duration. |
| `PiEm0L63yeye2h9imTHm` | `HNJWfYfD8tBoAGqbAJKu` | Duplicate of Door Hinge Repair & Replacement (HNJWfYfD8tBoAGqbAJKu). |
| `dgNJFH9LsPJZX5SYBlUr` | `HNJWfYfD8tBoAGqbAJKu` | Overlapping Hinge Repair service; consolidated into Hinge Repair & Replacement under Lock & Hinge / Wooden Door. |
| `Yb768rs5oBBL1d4bWexS` | `WGa1cqbtN5DBxljrKKJS` | Duplicate of Door Lock Replacement & Installation (WGa1cqbtN5DBxljrKKJS). |
| `TINGSyR8SsG02530QFBH` | `3Cub3BsiFdTN3bQ6635Z` | Already-Inactive duplicate of Door Closer Repair & Replacement. |
| `CbBUPdhzhidyg2FQ3o0g` | `qhqCgvweQErq4n8RrHah` | Redundant Wardrobe Channel service; consolidated as variations in Channel Repair & Replacement. |
| `kWT82RAX5o4mFEiVNFR1` | `qhqCgvweQErq4n8RrHah` | Redundant Drawer Channel service; consolidated as variations in Channel Repair & Replacement. |
| `2BAxbdLgAVInXbKDKy1r` | `GqjPmwOcVQEm60fj0nCW` | Duplicate consultation service (₹249, 49m); consolidated into Carpenter Inspection & Consultation (GqjPmwOcVQEm60fj0nCW). |
| `9KnnsGO531EG7puAIHO2` | `WqnMcPQoFYzAMosdBfAg` | Door Alignment consolidated as a variation inside Wooden Door Repair (WqnMcPQoFYzAMosdBfAg). |
| `Ms99nvTi6vP3gSvfLOZQ` | `WqnMcPQoFYzAMosdBfAg` | Sliding Door Repair consolidated as a variation inside Wooden Door Repair (WqnMcPQoFYzAMosdBfAg). |
| `i3zCujUgwyJ1STVy2owK` | `WqnMcPQoFYzAMosdBfAg` | Sliding Door Alignment consolidated into Wooden Door Repair (WqnMcPQoFYzAMosdBfAg). |
| `w7H1w0QJ1W6iCSFtSBO0` | `3WoIziOIhde33n7l3NVs` | Sliding Door Installation consolidated as a variation inside New Wooden Door Installation (3WoIziOIhde33n7l3NVs). |
| `CtpqeLNAI2fi9r1QmoPT` | `WGa1cqbtN5DBxljrKKJS` | Tower Bolt Replacement consolidated as a variation in Door Lock Replacement & Installation. |
| `EIfXpFr1aKb4flzjawko` | `WGa1cqbtN5DBxljrKKJS` | Latch Bolt Replacement consolidated as a variation in Door Lock Replacement & Installation. |
| `bATrdz7Ib1ZrG3cw312W` | `WGa1cqbtN5DBxljrKKJS` | Chain Latch Installation consolidated as a variation in Door Lock Replacement & Installation. |
| `sMAT8F3fiNXQfPeAteAw` | `WGa1cqbtN5DBxljrKKJS` | Handle Lock Repair/Replacement consolidated as a variation in Door Lock Replacement & Installation. |
| `PewFxvOCvssuHrQnlQCq` | `WGa1cqbtN5DBxljrKKJS` | Sliding Door Lock Replacement consolidated as a variation in Door Lock Replacement & Installation. |
| `HZBpENwrWnR0O9ziaQ6w` | `W3RVkbnABMx1dLAohiQl` | Door Stopper Replacement consolidated as a variation in Door Accessories & Mesh Installation. |
| `3Cub3BsiFdTN3bQ6635Z` | `W3RVkbnABMx1dLAohiQl` | Door Closer Repair/Replacement consolidated as overhead/concealed closer variations in Door Accessories & Mesh Installation. |
| `HGf5LSTy4UrgmlmyUsvo` | `8zUaHGEDzLyuAp3K7qRp` | Wardrobe Handle Rod consolidated into Cupboard Repair & Installation variations. |
| `ZcmTq8DUqp4q7MMP535g` | `8zUaHGEDzLyuAp3K7qRp` | Wardrobe Handle Replacement consolidated into Cupboard Repair & Installation variations. |
| `I75zD0DCNJciQ84bmLvj` | `oz76OIbLl3OuOohLHwXN` | Magnetic Catch Replacement consolidated into Cupboard & Drawer Locks variations. |

## 4. Carpenter Spare Parts Catalogue (`additionalServices`)

Category-locked to `xOqPsy43aHE7MdVAhwPv` so the Partner App's **Service & Spare Parts** modal shows Carpenter hardware instead of an empty list. All parts start `Inactive` until Admin approves pricing.

| Doc ID | Part Title | Proposed Price (INR) | Description | Status |
|---|---|---:|---|---|
| `carp-sp-mortise-lock` | **Mortise Door Lock Set (SS)** | ₹1299 | Standard brushed stainless-steel mortise lock body with lever handles and 3 keys. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-cylindrical-lock` | **Cylindrical Knob Lock** | ₹549 | Bedroom/bathroom round knob privacy lock with latch and strike plate. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-tower-bolt-6` | **Tower Bolt (6 inch SS)** | ₹149 | Stainless steel sliding tower bolt for bedroom or wooden doors. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-tower-bolt-12` | **Tower Bolt (12 inch Heavy Duty)** | ₹279 | Heavy-gauge main door top/bottom tower bolt. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-aldrop` | **Door Aldrop / Lockable Latch (10 inch)** | ₹399 | Heavy stainless steel aldrop for main entrance wooden doors. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-chain-latch` | **Door Chain Security Latch** | ₹249 | Solid brass/SS chain guard latch for main entrance doors. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-door-stopper` | **Magnetic / Kick-Down Door Stopper** | ₹199 | Heavy-duty door stopper to protect walls and hold doors open. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-peephole` | **Wide-Angle Door Peephole** | ₹219 | 180° brass/steel security door viewer. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-door-closer-oh` | **Hydraulic Overhead Door Closer** | ₹1199 | Adjustable-speed hydraulic closer for doors up to 60 kg. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-butt-hinge` | **SS Butt Door Hinge (4 inch, per piece)** | ₹129 | Heavy stainless steel ball-bearing door hinge. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-concealed-hinge` | **Soft-Close Concealed Cupboard Hinge (Pair)** | ₹299 | Auto-close hydraulic concealed hinge pair for wardrobe/kitchen shutters. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-channel-reg` | **Telescopic Drawer Channel — Regular (Pair)** | ₹349 | 18-inch ball-bearing drawer runner pair (standard close). | `PENDING_ADMIN_REVIEW` |
| `carp-sp-channel-soft` | **Telescopic Drawer Channel — Soft Close (Pair)** | ₹649 | 18-inch damped soft-close drawer runner pair. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-wardrobe-lock` | **Wardrobe / Drawer Cam Lock** | ₹179 | Keyed cupboard/drawer lock with striker plate. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-magnetic-catch` | **Magnetic Cupboard Catch (Pack of 2)** | ₹99 | Strong magnetic shutter catches with mounting screws. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-cabinet-handle` | **SS Cabinet / Drawer Handle (6 inch)** | ₹129 | Brushed finish pull handle with mounting screws. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-hydraulic-stay` | **Kitchen Cabinet Hydraulic Gas Lift (1 pc)** | ₹299 | 100N gas spring stay for overhead kitchen cabinet flaps. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-curtain-bracket` | **Curtain Rod Bracket (Single, 1 pc)** | ₹149 | Metal wall support bracket with screws & wall plugs. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-anchor-kit` | **Heavy-Duty Wall Plugs & Anchor Fastener Kit** | ₹99 | Assorted masonry wall plugs, screws and anchor fasteners. | `PENDING_ADMIN_REVIEW` |
| `carp-sp-caster-wheel` | **Furniture Caster Wheel (Set of 4)** | ₹399 | Heavy-duty swivel caster wheels for chairs, tables or trolleys. | `PENDING_ADMIN_REVIEW` |

## 5. Original Cloudinary Image Mapping

All images are **100% original** AI-generated photorealistic home-service photographs (1:1 aspect ratio, consistent daylight & clean interiors, **zero** Urban Company hotlinking, **zero** watermarks/text).

| Image Key | Dimensions | HTTP Check | Cloudinary Secure URL |
|---|---|---|---|
| `wooden_door` | 1024×1024 (639 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202326/repair-series/carpenter/wooden-door-repair.jpg |
| `cupboard_drawer` | 1024×1024 (555 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202327/repair-series/carpenter/cupboard-drawer-repair.jpg |
| `decor_mirror` | 1024×1024 (578 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202328/repair-series/carpenter/decor-mirror-installation.jpg |
| `shelf_cabinet` | 1024×1024 (538 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202329/repair-series/carpenter/shelf-cabinet-installation.jpg |
| `lock_hinge` | 1024×1024 (592 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202330/repair-series/carpenter/door-lock-hinge-installation.jpg |
| `curtain_window` | 1024×1024 (549 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202331/repair-series/carpenter/curtain-rod-window-installation.jpg |
| `furniture_repair` | 1024×1024 (589 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202333/repair-series/carpenter/furniture-bed-repair.jpg |
| `furniture_assembly` | 1024×1024 (621 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202334/repair-series/carpenter/furniture-wardrobe-assembly.jpg |
| `kitchen_fittings` | 1024×1024 (671 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202335/repair-series/carpenter/kitchen-fittings-installation.jpg |
| `bath_fittings` | 1024×1024 (580 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202336/repair-series/carpenter/bath-fittings-mirror-installation.jpg |
| `balcony_fittings` | 1024×1024 (624 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202338/repair-series/carpenter/balcony-cloth-drying-hanger.jpg |
| `consultation` | 1024×1024 (599 KB) | HTTP 200 | https://res.cloudinary.com/m7whhnr4/image/upload/v1798202339/repair-series/carpenter/carpenter-inspection-consultation.jpg |

## 6. Reference Research Scope & Limitations

- **Verified live:** `https://www.urbancompany.com/mumbai-carpenters` and `https://www.urbancompany.com/cart?city=city_mumbai_v2&category=carpenters_density` (redirects to `/mumbai-carpenters`), 12 subcategories, 74 cards, 10 combo builders, global spare-parts & 30-day warranty / ₹10,000 damage cover policies.
- **Card-only / locked steps:** Sequential combo builder Steps 2+ remain disabled until Step 1 is selected; their inner options mirror the standalone variation tables verified across Section 4. Unexpanded single-option cards (`Three/Four/Single Door Wardrobe`, `Cot`, `Standing Table`, `Soap Holder`, `Cloth Drying Rope`) had title, price, rating and duration verified directly from the main card.

## 7. Admin Panel & Application Compatibility

- **Admin Panel (`admin-panel/src/pages/ServicesPage.jsx` & `AppContext.jsx`):** Enhanced variation editor to support **`description`** and **`duration` (minutes)** alongside title, tagline, price, image, status and display order. Writes stay synced to both `variations/{id}` and embedded `services/{id}.variations[]`.
- **Customer Website & Customer App (`user-app1`):** Zero hardcoded catalogue data; both dynamically read Firestore `serviceTypes`, `serviceCategories`, `services` and `variations`.
- **Partner App (`partner-app`):** `ServiceAndSparePartsModal.tsx` and `POST /api/bookings/propose-changes` strictly filter replacement services and `additionalServices` spare parts by `categoryId: "xOqPsy43aHE7MdVAhwPv"`.

## 8. How to Apply Changes Safely

Run from `D:\repair-series\website`:
```powershell
# 1. Preview exact Firestore diff (zero writes)
node scripts/upgrade-carpenter-catalogue.mjs --dry-run

# 2. Safe phase: activate Carpenter serviceType, rename/image 12 subcategories,
#    fix miscategorized services, normalize 15-min durations, SEO & original descriptions
#    (does NOT modify live prices)
node scripts/upgrade-carpenter-catalogue.mjs --apply-structure-and-images

# 3. After Admin approves the variation & spare-part prices in this doc:
node scripts/upgrade-carpenter-catalogue.mjs --apply-all --include-proposed-prices
```
