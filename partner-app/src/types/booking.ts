export type BookingStatus =
  | "New"
  | "Assigned"
  | "InProgress"
  | "Paused"
  | "Completed"
  | "Cancelled";

export type BookingLifecycleStatus =
  | "BOOKING_CREATED"
  | "FINDING_PARTNER"
  | "PARTNER_ASSIGNED"
  | "PARTNER_ACCEPTED"
  | "PARTNER_ON_THE_WAY"
  | "PARTNER_ARRIVED"
  | "JOB_STARTED"
  | "DIAGNOSIS"
  | "ADDITIONAL_APPROVAL"
  | "WORK_IN_PROGRESS"
  | "JOB_PAUSE_REQUESTED"
  | "JOB_PAUSED"
  | "WORK_COMPLETED"
  | "PAYMENT_PENDING"
  | "INVOICE_GENERATED"
  | "COMPLETED"
  | "RATED"
  | "CANCELLED";

export type AssignmentStatus =
  | "SEARCHING"
  | "OFFERED"
  | "ACCEPTED"
  | "DECLINED"
  | "UNRESPONDED";

export interface BookingServiceItem {
  id?: string;
  serviceId?: string;
  title: string;
  name?: string;
  price?: number;
  unitPrice?: number;
  lineTotal?: number;
  quantity?: number;
  variantTitle?: string;
  variationName?: string;
  variationImage?: string;
  imageUrl?: string;
  description?: string;
}

export interface BookingSelectedVariation {
  variationId?: string;
  id?: string;
  title?: string;
  name?: string;
  price?: number;
  quantity?: number;
  imageUrl?: string;
  image?: string;
}

export interface BookingPauseEntry {
  pauseId?: string;
  reason: string;
  notes?: string;
  damagedPartImageUrl: string;
  resumePartImageUrl?: string;
  expectedReturnDate: string;
  expectedReturnSlotIndex: number;
  expectedReturnSlotLabel?: string;
  pausedAt: string;
  resumedAt?: string;
  status?: string;
}

export interface BookingPauseRequest {
  status: "PENDING" | "APPROVED" | "REJECTED";
  reason: string;
  notes?: string;
  damagedPartImageUrl: string;
  expectedReturnDate: string;
  expectedReturnSlotIndex: number;
  expectedReturnSlotLabel?: string;
  requestedAt: string;
  requestedBy: string;
  customerResponseAt?: string;
  rejectionReason?: string;
}

export interface BookingExtrasApprovalRequest {
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  requestedAt?: string;
  requestedBy?: string;
  notes?: string;
  proposedServiceChange?: {
    serviceId: string;
    title: string;
    price: number;
    imageUrl?: string;
  } | null;
  replacementService?: {
    serviceId?: string;
    serviceName?: string;
    title?: string;
    price?: number;
    imageUrl?: string;
  } | null;
  proposedAddOnServices?: BookingServiceItem[];
  proposedAdditionalServices?: BookingServiceItem[];
  proposedSpareParts?: BookingServiceItem[];
  proposedTotalDelta?: number;
  proposedNewTotal?: number;
  resolvedAt?: string;
  rejectionReason?: string;
}

export interface BookingDoc {
  id: string;
  bookingCode?: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  technicianId?: string;
  technicianName?: string;
  technicianPhone?: string;
  categoryId?: string;
  categoryName?: string;
  serviceId?: string;
  serviceName: string;
  serviceDescription?: string;
  serviceImage?: string;
  imageUrl?: string;
  variationId?: string | null;
  variationName?: string | null;
  variationImage?: string | null;
  serviceVariationId?: string;
  serviceVariationTitle?: string;
  serviceVariationImage?: string;
  selectedVariations?: BookingSelectedVariation[];
  services?: BookingServiceItem[];
  additionalServices?: BookingServiceItem[];
  addOnServices?: BookingServiceItem[];
  spareParts?: BookingServiceItem[];
  status: BookingStatus | string;
  lifecycleStatus?: BookingLifecycleStatus | string;
  assignmentStatus?: AssignmentStatus | string;
  amount: number;
  servicePrice?: number;
  originalBookingAmount?: number;
  addedServicesAmount?: number;
  sparePartValue?: number;
  discountAmount?: number;
  convenienceFee?: number;
  customerTotal?: number;
  quotedFinalAmount?: number;
  partnerPayout?: number;
  technicianPayout?: number;
  financeSnapshot?: {
    formulaVersion?: string;
    serviceAmount?: number;
    addedServicesAmount?: number;
    sparePartValue?: number;
    finalAmount?: number;
    platformFeePercent?: number;
    addonFeePercent?: number;
    sparePartCommissionPercent?: number;
    platformFeeAmount?: number;
    addonFeeAmount?: number;
    sparePartFeeAmount?: number;
    technicianServiceEarning?: number;
    technicianAddonEarning?: number;
    technicianSpareEarning?: number;
    technicianFinalEarning?: number;
    companyEarnings?: number;
  };
  paymentStatus?: "PENDING" | "PAID" | "CASH_COLLECTED" | string;
  paymentMethod?: "CASH" | "ONLINE" | "UPI" | string;
  payment?: {
    status?: string;
    method?: string;
    amount?: number;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
  };
  scheduledDate?: string;
  scheduledSlotDate?: string;
  scheduledSlotIndex?: number;
  scheduledTime?: string;
  scheduledSlotLabel?: string;
  scheduledStartMin?: number;
  scheduledEndMin?: number;
  durationMinutes?: number;
  reservedSlotIndices?: number[];
  scheduledSlot?: string;
  timeSlot?: string;
  date?: string;
  time?: string;
  slotIndex?: number;
  cancelledBy?: string;
  isRevisit?: boolean;
  customerRating?: number;
  rating?: number;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    pincode?: string;
    latitude?: number;
    longitude?: number;
    lat?: number;
    lng?: number;
  };
  customerAddress?: string;
  latitude?: number;
  longitude?: number;
  notes?: string;
  otpLastSentAt?: string;
  extrasApprovalRequest?: BookingExtrasApprovalRequest | null;
  pauseRequest?: BookingPauseRequest | null;
  currentPause?: BookingPauseEntry | null;
  pauseHistory?: BookingPauseEntry[];
  completionPhoto?: { url: string; uploadedAt?: string };
  completionPhotos?: Array<{ url: string; uploadedAt?: string }>;
  invoiceId?: string;
  invoiceNumber?: string;
  invoicePdfUrl?: string;
  createdAt?: any;
  updatedAt?: any;
  completedAt?: any;
}
