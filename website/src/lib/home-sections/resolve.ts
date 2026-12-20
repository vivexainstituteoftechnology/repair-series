import { splitComingSoonByCategory } from "@/lib/catalog/coming-soon";

export type HomeSectionLayout =
  | "slider"
  | "autoSlider"
  | "grid"
  | "grid2"
  | "list"
  | "single"
  | "fullWidth"
  | "static"
  | string;
export type HomeSectionContentType =
  | "serviceTypes"
  | "search"
  | "banners"
  | "fullWidthBanner"
  | "categories"
  | "serviceCategories"
  | "services"
  | "variations"
  | "static"
  | string;
export type HomeSectionSelectionMode =
  | "manual"
  | "all"
  | "featured"
  | "coming_soon"
  | "coming_soon_main"
  | "coming_soon_commercial"
  | string;

const LAYOUT_ALIASES: Record<string, string> = {
  horizontal: "slider",
  carousel: "autoSlider",
  slideshow: "autoSlider",
  two_column: "grid2",
  "2col": "grid2",
  full_width: "fullWidth",
  fullWidth: "fullWidth",
  edgeToEdge: "fullWidth",
  fullwidth: "fullWidth",
};

export function normalizeClientLayout(raw?: string | null) {
  const key = String(raw || "grid").trim();
  return LAYOUT_ALIASES[key] || key;
}

/**
 * Platform visibility for CMS home sections.
 *
 * Field names (Firestore `homeSections`):
 * - `showOnApp` — native mobile app
 * - `showOnWebsite` — legacy / generic website flag (both web surfaces when
 *   mobile/desktop web flags are undefined)
 * - `showOnMobileWeb` — phone-width website home (`MobileAppHome`)
 * - `showOnDesktopWeb` — desktop marketing homepage
 *
 * When `showOnMobileWeb` / `showOnDesktopWeb` are undefined, clients fall back
 * to `showOnWebsite` for backward compatibility.
 */
export type MarketplaceItem = {
  id: string;
  itemType: "service" | "category" | "serviceType" | "serviceCategory" | string;
  targetId: string;
  title?: string;
  image?: string;
  visible?: boolean;
  displayOrder?: number;
  badge?: string;
  styling?: Record<string, unknown>;
};

export type HomeSectionDoc = {
  id: string;
  pageKey?: "home" | "cleaning" | string;
  title?: string;
  subtitle?: string;
  layout?: HomeSectionLayout | string;
  contentType?: HomeSectionContentType | string;
  type?: string;
  selectionMode?: HomeSectionSelectionMode | string;
  contentSource?: string;
  itemIds?: string[];
  items?: MarketplaceItem[];
  columns?: number;
  rows?: number;
  maxItems?: number;
  enabled?: boolean;
  visible?: boolean;
  showOnApp?: boolean;
  showOnWebsite?: boolean;
  showOnMobileWeb?: boolean;
  showOnDesktopWeb?: boolean;
  displayOrder?: number;
  showViewAll?: boolean;
  viewAllPath?: string;
  staticBody?: string;
  staticImage?: string;
  staticCtaLabel?: string;
  staticCtaLink?: string;
  serviceTypeId?: string;
  sourceServiceTypeId?: string;
  categoryId?: string;
  serviceCategoryId?: string;
  images?: HomeSectionBannerSlide[];
  settings?: {
    height?: number;
    autoplay?: boolean;
    slideDuration?: number;
    manualSwipe?: boolean;
    fullWidth?: boolean;
    imageWidth?: "fit" | "full" | "contain" | "cover" | string;
    imageFit?: "fit" | "contain" | "cover" | string;
  };
};

export type HomeSectionBannerSlide = HomeBannerDoc & {
  source?: "upload" | "url" | string;
  url?: string;
};

export type HomeSectionPlatform =
  | "mobileWeb"
  | "desktopWeb"
  | "website"
  | "app";

export type BannerElementOrder = "title" | "tagline" | "button";

export type BannerAnimationType = "none" | "slideUp" | "slideDown" | "slideLeft" | "slideRight" | "fadeIn";

export type BannerTextShadow = "none" | "subtle" | "medium" | "strong" | "glow";

export type BannerOverlay = {
  enabled?: boolean;
  color?: string;
  opacity?: number;
  gradientDirection?: "none" | "to-r" | "to-l" | "to-t" | "to-b" | "to-br" | "to-tr" | "radial";
  gradientIntensity?: number;
  backdropBlur?: boolean;
};

export type BannerStyling = {
  titleColor?: string;
  titleWeight?: string;
  titleLineHeight?: string;
  titleShadow?: BannerTextShadow;
  titleOutline?: boolean;
  taglineColor?: string;
  taglineWeight?: string;
  taglineLineHeight?: string;
  taglineShadow?: BannerTextShadow;
  taglineOutline?: boolean;
  buttonBgColor?: string;
  buttonTextColor?: string;
  buttonRadius?: string;
  buttonVariant?: "solid" | "outline" | "glass";
  contentGap?: number;
  maxWidth?: number;
};

export type BannerDeviceSettings = {
  titleSize?: number;
  taglineSize?: number;
  position?: "left" | "center" | "right";
  verticalAlign?: "top" | "center" | "bottom";
  maxWidth?: number;
  buttonSize?: "sm" | "md" | "lg";
};

export type BannerResponsive = {
  desktop?: BannerDeviceSettings;
  tablet?: BannerDeviceSettings;
  mobile?: BannerDeviceSettings;
};

export type BannerAnimations = {
  title?: BannerAnimationType;
  tagline?: BannerAnimationType;
  button?: BannerAnimationType;
  duration?: number;
  stagger?: number;
};

export type HomeBannerDoc = {
  id: string;
  title?: string;
  tagline?: string;
  buttonText?: string;
  buttonLink?: string;
  contentPosition?: "left" | "center" | "right";
  contentVerticalAlign?: "top" | "center" | "bottom";
  elementOrder?: BannerElementOrder[];
  animations?: BannerAnimations;
  overlay?: BannerOverlay;
  styling?: BannerStyling;
  responsive?: BannerResponsive;
  image?: string;
  mobileImage?: string;
  websiteImage?: string;
  imageUrl?: string;
  redirectLink?: string;
  clickAction?: string;
  serviceTypeId?: string;
  categoryId?: string;
  serviceCategoryId?: string;
  serviceId?: string;
  section?: string;
  displayOrder?: number;
  enabled?: boolean;
  active?: boolean;
  slideDuration?: number;
};

function isShown(
  value: boolean | undefined,
  fallback?: boolean | undefined,
): boolean {
  if (value !== undefined) return value !== false;
  if (fallback !== undefined) return fallback !== false;
  return true;
}

export function filterHomeSectionsForPlatform(
  sections: HomeSectionDoc[],
  platform: HomeSectionPlatform = "website",
  pageKey: "home" | "cleaning" = "home",
) {
  return (sections || [])
    .filter((s) => {
      if (!s || s.enabled === false || s.visible === false) return false;
      const rowPage = String(s.pageKey || "home").trim().toLowerCase();
      if (rowPage !== pageKey) return false;
      if (platform === "app") return isShown(s.showOnApp);
      if (platform === "mobileWeb") {
        return isShown(s.showOnMobileWeb, s.showOnWebsite);
      }
      if (platform === "desktopWeb") {
        return isShown(s.showOnDesktopWeb, s.showOnWebsite);
      }
      return isShown(s.showOnWebsite);
    })
    .sort((a, b) => {
      const oa = Number(a.displayOrder ?? 0);
      const ob = Number(b.displayOrder ?? 0);
      if (oa !== ob) return oa - ob;
      return String(a.title || "").localeCompare(String(b.title || ""));
    });
}

export function isCleaningService(
  svc: Record<string, unknown>,
  categories: Array<Record<string, unknown>> = [],
  serviceTypes: Array<Record<string, unknown>> = [],
  serviceCategories: Array<Record<string, unknown>> = [],
): boolean {
  if (!svc || svc.status === "inactive" || svc.active === false || svc.isActive === false) {
    return false;
  }
  if (svc.isCleaning === true) return true;
  const cat = categories.find((c) => c.id === svc.categoryId);
  const st = serviceTypes.find((t) => t.id === svc.serviceTypeId);
  const sc = serviceCategories.find((x) => x.id === svc.serviceCategoryId);
  const haystack = [
    svc.name,
    svc.title,
    svc.categoryName,
    cat?.name,
    cat?.title,
    st?.name,
    st?.title,
    sc?.name,
    sc?.title,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return /clean|deep\s*clean|chimney\s*clean|bathroom|kitchen|sofa|carpet|mattress|tank|sanitize/i.test(
    haystack,
  );
}

/** Only this service type's home. Never mix another type's layout. */
export function filterHomeSectionsForServiceType(
  sections: HomeSectionDoc[],
  serviceTypeId?: string | null,
) {
  const typeId = String(serviceTypeId || "").trim();
  if (!typeId) return [];
  return (Array.isArray(sections) ? sections : []).filter(
    (s) => String(s.serviceTypeId || "").trim() === typeId,
  );
}

export function getHomeSectionMaxItems(section: HomeSectionDoc) {
  const maxItems = Number(section?.maxItems) || 0;
  if (maxItems > 0) return maxItems;
  const layout = normalizeClientLayout(section?.layout);
  const columns = layout === "grid2" ? 2 : Math.max(1, Number(section?.columns) || 1);
  const rows = Number(section?.rows) || 0;
  if ((layout === "grid" || layout === "grid2") && rows > 0) return columns * rows;
  return 50;
}

type CatalogLike = {
  id: string;
  active?: boolean;
  isActive?: boolean;
  status?: string;
  name?: string;
  title?: string;
  serviceTypeId?: string;
  categoryId?: string;
  serviceCategoryId?: string;
};

type ServiceLike = CatalogLike & {
  featured?: boolean;
  isFeatured?: boolean;
  comingSoonCategory?: unknown;
  variations?: Array<{
    id?: string;
    title?: string;
    name?: string;
    price?: number;
    image?: string;
    imageUrl?: string;
    status?: string;
  }>;
};

function catalogTitle(row: { name?: string; title?: string }) {
  return String(row?.title || row?.name || "").trim();
}

function isCatalogActive(row: CatalogLike) {
  const st = String(row.status || "").trim();
  if (st && st.toLowerCase() === "inactive") return false;
  return row.active !== false && row.isActive !== false;
}

function matchesHierarchy(
  row: CatalogLike,
  section?: HomeSectionDoc,
  selectedTypeId?: string,
) {
  const sourceTypeId = String(section?.sourceServiceTypeId || "").trim();
  let effectiveTypeId = "";
  if (sourceTypeId === "__all__" || sourceTypeId === "all") {
    effectiveTypeId = "";
  } else if (sourceTypeId) {
    effectiveTypeId = sourceTypeId;
  } else if (!section?.categoryId) {
    effectiveTypeId = String(section?.serviceTypeId || selectedTypeId || "").trim();
  }

  const categoryId = String(section?.categoryId || "").trim();
  const issueId = String(section?.serviceCategoryId || "").trim();
  if (effectiveTypeId && String(row.serviceTypeId || "") && String(row.serviceTypeId) !== effectiveTypeId) {
    return false;
  }
  if (categoryId && String(row.categoryId || "") !== categoryId) return false;
  if (issueId && String(row.serviceCategoryId || "") !== issueId) return false;
  return true;
}

function dedupeById<T>(list: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of list) {
    if (!item) continue;
    const id = String((item as { id?: unknown })?.id ?? "").trim();
    if (!id) {
      out.push(item);
    } else if (!seen.has(id)) {
      seen.add(id);
      out.push(item);
    }
  }
  return out;
}

function pickNamed<T extends CatalogLike>(pool: T[], mode: string, ids: string[], max: number) {
  const active = (pool || []).filter((c) => isCatalogActive(c));
  if (mode === "manual" || mode === "selected") {
    const map = new Map(active.map((c) => [String(c.id), c]));
    const uniqueIds = [...new Set(ids)];
    return uniqueIds.map((id) => map.get(id)).filter(Boolean).slice(0, max) as T[];
  }
  return dedupeById(active).slice(0, max);
}

export function resolveHomeSectionItems<
  C extends CatalogLike,
  S extends ServiceLike,
>(
  section: HomeSectionDoc,
  {
    categories = [],
    services = [],
    comingSoon = [],
    serviceTypes = [],
    serviceCategories = [],
    selectedServiceTypeId = "",
  }: {
    categories?: C[];
    services?: S[];
    comingSoon?: S[];
    serviceTypes?: C[];
    serviceCategories?: C[];
    selectedServiceTypeId?: string;
  },
): Array<C | S | Record<string, unknown>> {
  const contentType = String(section?.contentType || section?.type || "");
  if (
    !section ||
    contentType === "static" ||
    contentType === "search" ||
    contentType === "banners" ||
    contentType === "fullWidthBanner"
  ) {
    return [];
  }

  const mode = String(section.selectionMode || section.contentSource || "all");
  const max = getHomeSectionMaxItems(section);
  const ids = Array.isArray(section.itemIds) ? [...new Set(section.itemIds.map(String).filter(Boolean))] : [];
  const typeId = String(section.serviceTypeId || selectedServiceTypeId || "").trim();

  if (contentType === "serviceTypes") {
    return pickNamed(serviceTypes, mode, ids, max).map((row) => ({
      ...row,
      contentLevel: "serviceType",
      name: catalogTitle(row),
    }));
  }

  if (contentType === "serviceCategories") {
    const isManual = mode === "manual" || mode === "selected";
    const pool = (serviceCategories || []).filter((row) =>
      isManual || matchesHierarchy(row, section, typeId),
    );
    return pickNamed(pool, mode, ids, max).map((row) => ({
      ...row,
      contentLevel: "serviceCategory",
      name: catalogTitle(row),
    }));
  }

  if (contentType === "categories") {
    const isManual = mode === "manual" || mode === "selected";
    const sourceTypeId = String(section?.sourceServiceTypeId || "").trim();
    const targetTypeId =
      sourceTypeId === "__all__" || sourceTypeId === "all"
        ? ""
        : sourceTypeId || typeId;
    const pool = (categories || []).filter((row) => {
      if (!isManual && targetTypeId && String(row.serviceTypeId || "") && String(row.serviceTypeId) !== targetTypeId) {
        return false;
      }
      return true;
    });
    return pickNamed(pool, mode, ids, max).map((row) => ({
      ...row,
      name: catalogTitle(row),
    }));
  }

  if (contentType === "variations") {
    const isManual = mode === "manual" || mode === "selected";
    const pool: Array<Record<string, unknown>> = [];
    for (const service of services || []) {
      if (!isManual && !matchesHierarchy(service, section, typeId)) continue;
      if (String(service.status || "Active") !== "Active") continue;
      for (const v of Array.isArray(service.variations) ? service.variations : []) {
        const st = String(v.status || "Active").toLowerCase();
        if (st === "inactive") continue;
        const vKey = String(v.id || (v as Record<string, unknown>).variationId || catalogTitle(v)).trim();
        pool.push({
          ...v,
          id: `${String(service.id)}__${vKey}`,
          variationId: v.id || (v as Record<string, unknown>).variationId || vKey,
          name: catalogTitle(v),
          price: v.price,
          image: v.image || v.imageUrl,
          serviceId: service.id,
          contentLevel: "variation",
        });
      }
    }
    return pickNamed(pool as CatalogLike[], mode, ids, max);
  }

  if (contentType === "services") {
    const isManual = mode === "manual" || mode === "selected";
    if (isManual) {
      const activeServices = (services || []).filter(
        (s) => String(s.status || "Active") === "Active",
      );
      const soon = Array.isArray(comingSoon) ? comingSoon : [];
      const all = [...activeServices, ...soon];
      const map = new Map(all.map((s) => [String(s.id), s]));
      return dedupeById(ids.map((id) => map.get(id)).filter(Boolean).slice(0, max) as S[]);
    }

    const activeServices = (services || []).filter(
      (s) =>
        String(s.status || "Active") === "Active" && matchesHierarchy(s, section, typeId),
    );
    const soon = (Array.isArray(comingSoon) ? comingSoon : []).filter((s) =>
      matchesHierarchy(s, section, typeId),
    );
    const { main, commercial } = splitComingSoonByCategory(soon);

    let pool: S[] = activeServices;
    if (mode === "featured") {
      const featured = activeServices.filter((s) => s.featured || s.isFeatured);
      pool = featured.length > 0 ? featured : activeServices;
    } else if (mode === "coming_soon") pool = soon;
    else if (mode === "coming_soon_main") pool = main;
    else if (mode === "coming_soon_commercial") pool = commercial;
    return dedupeById(pool).slice(0, max);
  }

  return [];
}

function normalizeSectionBannerImages(raw: HomeSectionBannerSlide[] | undefined) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row, i) => {
      const url = String(row?.url || row?.image || row?.websiteImage || row?.mobileImage || "").trim();
      return {
        ...row,
        id: String(row?.id || `banner_${i}`).trim(),
        source: row?.source === "url" ? "url" : "upload",
        url,
        image: url,
        websiteImage: row?.websiteImage || url,
        mobileImage: row?.mobileImage || url,
        displayOrder: Number(row?.displayOrder) || i + 1,
        clickAction: String(row?.clickAction || "none"),
        serviceTypeId: String(row?.serviceTypeId || "").trim(),
        categoryId: String(row?.categoryId || "").trim(),
        serviceCategoryId: String(row?.serviceCategoryId || "").trim(),
        serviceId: String(row?.serviceId || "").trim(),
        redirectLink: String(row?.buttonLink || row?.redirectLink || "").trim(),
        title: row?.title ? String(row.title) : "",
        tagline: row?.tagline ? String(row.tagline) : "",
        buttonText: row?.buttonText ? String(row.buttonText) : "",
        buttonLink: String(row?.buttonLink || row?.redirectLink || "").trim(),
        contentPosition: row?.contentPosition || "left",
        contentVerticalAlign: row?.contentVerticalAlign || "center",
        elementOrder:
          Array.isArray(row?.elementOrder) && row.elementOrder.length > 0
            ? (row.elementOrder as BannerElementOrder[])
            : (["title", "tagline", "button"] as BannerElementOrder[]),
        animations: row?.animations || {
          title: "slideUp",
          tagline: "slideUp",
          button: "fadeIn",
          duration: 0.6,
          stagger: 0.15,
        },
        overlay: row?.overlay || {
          enabled: true,
          color: "#000000",
          opacity: 45,
          gradientDirection: "to-r",
          gradientIntensity: 70,
          backdropBlur: false,
        },
        styling: row?.styling || {
          titleColor: "#FFFFFF",
          titleWeight: "800",
          titleLineHeight: "tight",
          titleShadow: "medium",
          titleOutline: false,
          taglineColor: "#F3F4F6",
          taglineWeight: "500",
          taglineLineHeight: "normal",
          taglineShadow: "subtle",
          taglineOutline: false,
          buttonBgColor: "#C86A37",
          buttonTextColor: "#FFFFFF",
          buttonRadius: "rounded-xl",
          contentGap: 12,
          maxWidth: 650,
        },
        responsive: row?.responsive || {
          desktop: {
            titleSize: 32,
            taglineSize: 16,
            position: "left",
            verticalAlign: "center",
            buttonSize: "md",
            maxWidth: 650,
          },
          tablet: {
            titleSize: 26,
            taglineSize: 14,
            position: "left",
            verticalAlign: "center",
            buttonSize: "md",
            maxWidth: 500,
          },
          mobile: {
            titleSize: 20,
            taglineSize: 13,
            position: "center",
            verticalAlign: "center",
            buttonSize: "sm",
            maxWidth: 340,
          },
        },
      };
    })
    .filter((row) => row.url || row.image || row.websiteImage || row.mobileImage)
    .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
}

function mapEmbeddedBannerSlide(img: ReturnType<typeof normalizeSectionBannerImages>[number]): HomeBannerDoc {
  const url = String(img.url || img.image || img.websiteImage || img.mobileImage || "").trim();
  return {
    ...img,
    id: img.id,
    title: img.title,
    tagline: img.tagline,
    buttonText: img.buttonText,
    buttonLink: img.buttonLink || img.redirectLink,
    contentPosition: img.contentPosition,
    contentVerticalAlign: img.contentVerticalAlign,
    elementOrder: img.elementOrder,
    animations: img.animations,
    overlay: img.overlay,
    styling: img.styling,
    responsive: img.responsive,
    image: url,
    imageUrl: url,
    mobileImage: img.mobileImage || url,
    websiteImage: img.websiteImage || url,
    clickAction: img.clickAction || "none",
    serviceTypeId: img.serviceTypeId,
    categoryId: img.categoryId,
    serviceCategoryId: img.serviceCategoryId,
    serviceId: img.serviceId,
    redirectLink: img.buttonLink || img.redirectLink,
  };
}

export function resolveSectionBannerSlides(
  section: HomeSectionDoc,
  banners: HomeBannerDoc[] | undefined,
  selectedServiceTypeId?: string,
) {
  const embedded = normalizeSectionBannerImages(section?.images);
  if (embedded.length) return embedded.map(mapEmbeddedBannerSlide);
  return resolveBannersForSection(section, banners, selectedServiceTypeId);
}

export function resolveBannersForSection(
  section: HomeSectionDoc,
  banners: HomeBannerDoc[] | undefined,
  selectedServiceTypeId?: string,
) {
  const typeId = String(section?.serviceTypeId || selectedServiceTypeId || "").trim();
  return (Array.isArray(banners) ? banners : [])
    .filter((b) => b && b.enabled !== false && b.active !== false)
    .filter((b) => {
      const bType = String(b.serviceTypeId || "").trim();
      if (bType && typeId && bType !== typeId) return false;
      const cat = String(section?.categoryId || "").trim();
      if (cat && String(b.categoryId || "") && String(b.categoryId) !== cat) return false;
      const sectionKey = String(b.section || "home");
      if (sectionKey === "home" || sectionKey === "offers" || !b.section) return true;
      return false;
    })
    .sort((a, b) => Number(a.displayOrder || 0) - Number(b.displayOrder || 0));
}
