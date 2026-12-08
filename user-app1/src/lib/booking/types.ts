export type BookingAddress = {
  city: string;
  lat: number;
  lng: number;
  line1: string;
  line2?: string;
  pincode: string;
  state: string;
  type: "Home" | "Office" | "Other";
};

export type BookingStatus =
  | "New"
  | "Pending"
  | "Assigned"
  | "InProgress"
  | "Completed"
  | "Cancelled";

export type ServiceDoc = {
  id: string;
  name?: string;
  title?: string;
  image?: string;
  imageUrl?: string;
  homeImage?: string;
  status?: string;
  previewStatus?: string;
  comingSoonCategory?: string;
  price?: number;
  amount?: number;
  visitingCharge?: number;
  description?: string;
  categoryId?: string;
  category_id?: string;
  categoryName?: string;
  serviceTypeId?: string;
  serviceTypeName?: string;
  serviceCategoryId?: string;
  serviceCategoryName?: string;
  slug?: string;
  duration?: string | number;
  keyPoints?: string[];
  processSteps?: Array<{
    title?: string;
    description?: string;
    image?: string | null;
    imageUrl?: string | null;
  }>;
  additionalInfo?: string;
  rating?: number | null;
  reviewCount?: number;
  ratingDistribution?: Record<number, number>;
  hasVariations?: boolean;
  revisitPolicy?: {
    enabled?: boolean;
    type?: string;
    freeRevisitCount?: number;
    maxRevisitsInPeriod?: number;
    validityValue?: number;
    validityUnit?: string;
  };
  variations?: Array<{
    id: string;
    title?: string;
    name?: string;
    price: number;
    image?: string | null;
    imageUrl?: string | null;
    status?: string;
    rating?: number;
    originalPrice?: number;
    mrp?: number;
  }>;
};

export type BookingDraft = {
  serviceId: string;
  variationId?: string;
  address: import("@/lib/booking/address").AddressForm;
  dateKey: string;
  slotId: string;
  /** User App `scheduledSlotIndex` (1–10) — persisted for reliable validation after auth redirect. */
  slotIndex?: number;
  scheduledSlotLabel?: string;
  scheduledStartMin?: number;
  scheduledEndMin?: number;
  durationMinutes?: number;
  reservedSlotIndices?: number[];
};

export type BookingDoc = {
  id: string;
  customerId?: string;
  userId?: string;
  serviceId?: string;
  serviceName?: string;
  categoryId?: string;
  serviceCategoryId?: string;
  serviceTypeId?: string;
  serviceTypeName?: string;
  categoryName?: string;
  serviceCategoryName?: string;
  variationId?: string | null;
  variationName?: string | null;
  technicianId?: string | null;
  customerName?: string;
  customerPhone?: string;
  phone?: string;
  address?: BookingAddress | string;
  bookingDate?: string;
  slot?: string;
  date?: string;
  time?: string;
  scheduledAt?: { toDate?: () => Date };
  scheduledSlotDate?: string;
  scheduledSlotIndex?: number;
  scheduledSlotLabel?: string;
  scheduleDateKey?: string;
  scheduleSlotIndex?: number;
  status?: string;
  lifecycleStatus?: string;
  assignmentStatus?: string;
  assignmentOfferedAt?: { toDate?: () => Date };
  assignmentRespondedAt?: { toDate?: () => Date };
  partnerAssignments?: Array<{
    partnerId?: string;
    categoryId?: string;
    status?: string;
    serviceItems?: string[];
  }>;
  amount?: number;
  serviceSubtotal?: number;
  serviceAmount?: number;
  convenienceFee?: number;
  customerConvenienceFee?: number;
  gstAmount?: number;
  gst?: number;
  visitingCharge?: number;
  totalAmount?: number;
  finalBookingAmount?: number;
  originalBookingAmount?: number;
  platformFeeAmount?: number;
  platformCommission?: number;
  bookingCode?: string;
  otp?: string | number;
  invoiceId?: string;
  invoiceNumber?: string;
  invoicePdfUrl?: string;
  paymentRequest?: {
    status?: string;
    method?: string;
    amount?: number;
  };
  paymentStatus?: string;
  completionPhoto?: { url?: string };
  completionPhotos?: Array<{ url?: string; uploadedAt?: string }>;
  pauseRequest?: Record<string, unknown> | null;
  pauseHistory?: Array<Record<string, unknown>>;
  createdAt?: { toDate?: () => Date };
  assignedAt?: { toDate?: () => Date };
  serviceStartedAt?: { toDate?: () => Date };
  completedAt?: { toDate?: () => Date };
  arrivalVerified?: boolean;
  arrivalVerifiedAt?: { toDate?: () => Date };
  extrasApprovalRequest?: {
    status?: string;
    proposedAddOnServices?: Array<{ serviceName?: string; price?: number }>;
    proposedAdditionalServices?: Array<{ title?: string; price?: number; quantity?: number }>;
    replacementService?: {
      serviceId?: string;
      serviceName?: string;
      price?: number;
      previousServiceId?: string;
      previousServiceName?: string;
      previousPrice?: number;
    };
  };
  replacedService?: {
    serviceId?: string;
    serviceName?: string;
    price?: number;
  };
  customerRating?: number;
  customerReview?: string;
  hasReview?: boolean;
  reviewId?: string;
  ratedAt?: { toDate?: () => Date } | unknown;
  latitude?: number;
  longitude?: number;
};

export type TechnicianDoc = {
  id: string;
  name?: string;
  phone?: string;
  email?: string;
  categoryId?: string;
  categoryIds?: string[];
  serviceRadius?: number;
  suspended?: boolean;
  status?: string;
  shiftStatus?: string;
  accountStatus?: string;
  verificationStatus?: string;
  kyc?: { status?: string };
  location?: { lat?: number; lng?: number; latitude?: number; longitude?: number };
  latitude?: number;
  longitude?: number;
  profilePhotoUrl?: string;
  rating?: number;
};
