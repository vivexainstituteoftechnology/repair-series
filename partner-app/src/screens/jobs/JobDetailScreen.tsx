import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { doc, onSnapshot } from "firebase/firestore";
import { Ionicons } from "@expo/vector-icons";
import { db } from "../../services/firebase";
import { useBookings } from "../../context/BookingContext";
import { useWallet } from "../../context/WalletContext";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { Button } from "../../components/common/Button";
import { AppImage } from "../../components/common/AppImage";
import { SlideToAction } from "../../components/common/SlideToAction";
import { StatusBadge } from "../../components/booking/StatusBadge";
import { OtpInputModal } from "../../components/booking/OtpInputModal";
import { ServiceAndSparePartsModal } from "../../components/booking/ServiceAndSparePartsModal";
import { PauseJobModal } from "../../components/booking/PauseJobModal";
import { ResumeJobModal } from "../../components/booking/ResumeJobModal";
import { CompleteJobPhotosModal } from "../../components/booking/CompleteJobPhotosModal";
import { PaymentCollectionModal } from "../../components/booking/PaymentCollectionModal";
import { StartJobPhotoModal } from "../../components/booking/StartJobPhotoModal";
import { CancelBookingModal } from "../../components/booking/CancelBookingModal";
import {
  evaluateCustomerCallEligibility,
  verifyAndDialCustomer,
  useServerNow,
} from "../../hooks/useServerCallGate";
import { PartnerApi } from "../../services/apiClient";
import {
  openMapsNavigation,
  verifyPartnerWithinBookingRadius,
} from "../../services/locationService";
import { formatDistanceHuman } from "../../i18n";
import { BookingDoc } from "../../types/booking";
import {
  extractBookingImage,
  fetchMissingBookingImages,
  formatBookingDateTime,
  resolveBookingServicePresentation,
} from "../../utils/bookingDisplay";

export const JobDetailScreen = ({ route, navigation }: any) => {
  const { bookingId } = route.params || {};
  const {
    bookings,
    overdueHoldBooking,
    acceptBooking,
    declineBooking,
    updateLifecycle,
    sendStartOtp,
    startJobWithOtp,
    collectCashPayment,
  } = useBookings();
  const { width: screenWidth } = useWindowDimensions();
  const { partnerDoc } = useAuth();
  const { t } = useLanguage();
  const { refreshWallet } = useWallet();

  const fromContext = bookings.find((b) => b.id === bookingId);
  const [directDoc, setDirectDoc] = useState<BookingDoc | null>(null);
  const [loadingFallback, setLoadingFallback] = useState(!fromContext && Boolean(bookingId));
  const [fetchedImages, setFetchedImages] = useState<{
    variationImage: string | null;
    serviceImage: string | null;
  }>({ variationImage: null, serviceImage: null });

  // Modal & GPS restriction states
  const [otpModalVisible, setOtpModalVisible] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [checkingGps, setCheckingGps] = useState(false);
  const [gpsStatusBanner, setGpsStatusBanner] = useState<{
    type: "error" | "ok";
    text: string;
    distanceMeters?: number;
  } | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  const [servicesModalVisible, setServicesModalVisible] = useState(false);
  const [pauseModalVisible, setPauseModalVisible] = useState(false);
  const [resumeModalVisible, setResumeModalVisible] = useState(false);
  const [startPhotoModalVisible, setStartPhotoModalVisible] = useState(false);
  const [capturedStartPhotoUrl, setCapturedStartPhotoUrl] = useState<string | null>(null);
  const [photosModalVisible, setPhotosModalVisible] = useState(false);
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [cancellingBooking, setCancellingBooking] = useState(false);
  const [closingVisitOnly, setClosingVisitOnly] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Direct Firestore fallback for cold-start deep links before BookingContext list finishes
  useEffect(() => {
    if (fromContext || !bookingId) {
      setLoadingFallback(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, "bookings", bookingId),
      (snap) => {
        if (snap.exists()) {
          setDirectDoc({ id: snap.id, ...snap.data() } as BookingDoc);
        }
        setLoadingFallback(false);
      },
      () => setLoadingFallback(false),
    );
    return () => unsub();
  }, [fromContext, bookingId]);

  const booking = fromContext || directDoc;
  const baseServerNowMs = useServerNow();
  const callEligibility = evaluateCustomerCallEligibility(booking, baseServerNowMs);
  // Schedule exact auto-unlock timer when booking is before the 20-minute window
  useServerNow(callEligibility.reason === "too_early" ? callEligibility.unlockAtMs : null);

  // Hydrate variation or service thumbnail when not already embedded on booking doc
  useEffect(() => {
    if (!booking) return;
    if (extractBookingImage(booking) && (!booking.variationId || booking.variationImage)) return;
    let cancelled = false;
    void fetchMissingBookingImages(booking).then((res) => {
      if (!cancelled) setFetchedImages(res);
    });
    return () => {
      cancelled = true;
    };
  }, [
    booking?.id,
    booking?.serviceId,
    booking?.variationId,
    booking?.serviceImage,
    booking?.variationImage,
  ]);

  if (loadingFallback) {
    return (
      <View style={styles.container}>
        <Header title="Booking Details" showBack onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={styles.container}>
        <Header title="Booking Details" showBack onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={44} color={COLORS.textTertiary} />
          <Text style={styles.emptyTitle}>Booking not found or no longer assigned</Text>
          <Button
            title="Back to My Jobs"
            variant="outline"
            size="md"
            onPress={() => navigation.goBack()}
            style={{ marginTop: SPACING.md }}
          />
        </View>
      </View>
    );
  }

  const st = String(booking.status || "").toLowerCase();
  const lc = String(booking.lifecycleStatus || "").toUpperCase();
  const asgn = String(booking.assignmentStatus || "").toUpperCase();
  const payStatus = String(booking.payment?.status ?? booking.paymentStatus ?? "").toUpperCase();
  const isPaid = payStatus === "PAID" || payStatus === "CASH_COLLECTED";

  const isCompleted =
    st === "completed" || lc === "COMPLETED" || st === "visit only" || lc === "VISIT_ONLY";
  const isCancelled = st === "cancelled" || lc === "CANCELLED";
  const isPaused = st === "paused" || lc === "JOB_PAUSED";
  const isPartnerCancellable = !isCompleted && !isCancelled && !isPaid;
  const extrasApprovalStatus = String(
    booking.extrasApprovalRequest?.status || "",
  ).toLowerCase();
  const isPendingExtrasApproval =
    extrasApprovalStatus === "pending" || lc === "ADDITIONAL_APPROVAL";
  const isOffered =
    !isCompleted &&
    !isCancelled &&
    !isPaused &&
    (asgn === "OFFERED" || (st === "new" && asgn !== "ACCEPTED"));
  const isStarted =
    !isCompleted &&
    !isCancelled &&
    !isPaused &&
    (st === "inprogress" ||
      st === "started" ||
      lc === "JOB_STARTED" ||
      lc === "DIAGNOSIS" ||
      lc === "ADDITIONAL_APPROVAL" ||
      lc === "WORK_IN_PROGRESS" ||
      lc === "JOB_PAUSE_REQUESTED");
  const isAwaitingPayment =
    !isCompleted &&
    !isCancelled &&
    !isPaid &&
    (lc === "WORK_COMPLETED" || lc === "PAYMENT_PENDING");
  const isReadyToStart =
    !isCompleted && !isCancelled && !isPaused && !isOffered && !isStarted && !isAwaitingPayment;

  const serviceCharge = Number(booking.servicePrice ?? booking.amount ?? 0);
  const originalAmount = Number(booking.originalBookingAmount ?? serviceCharge);
  const addedServicesAmount = Number(booking.addedServicesAmount || 0);
  const sparePartsAmount = Number(booking.sparePartValue || 0);
  const convenienceFee = Number(booking.convenienceFee || 0);
  const discountAmount = Number(booking.discountAmount || 0);
  const customerPayable =
    Number(booking.payment?.amount) ||
    Number(booking.quotedFinalAmount ?? booking.customerTotal ?? booking.amount ?? 0) ||
    Math.max(
      0,
      serviceCharge + addedServicesAmount + sparePartsAmount + convenienceFee - discountAmount,
    );

  const partnerEarning =
    Number(
      booking.financeSnapshot?.technicianFinalEarning ??
        booking.partnerPayout ??
        booking.technicianPayout,
    ) || Math.round((serviceCharge + addedServicesAmount + sparePartsAmount) * 0.7);

  const destLat = booking.address?.lat ?? booking.address?.latitude ?? booking.latitude;
  const destLng = booking.address?.lng ?? booking.address?.longitude ?? booking.longitude;
  const fullAddress =
    [booking.address?.line1, booking.address?.line2, booking.address?.city, booking.address?.pincode]
      .filter(Boolean)
      .join(", ") ||
    booking.customerAddress ||
    "Address not provided";

  const servicePresentation = resolveBookingServicePresentation(
    booking,
    fetchedImages.variationImage,
    fetchedImages.serviceImage,
  );
  const scheduleMeta = formatBookingDateTime(booking);

  const showOverdueHoldPopup = (blocking: { id: string; bookingCode: string; serviceName: string; holdHours?: number }) => {
    Alert.alert(
      "Previous Booking On Hold (48h+)",
      `You have an unresolved booking that has been on hold for more than 48 hours. Please resolve or request cancellation of your previous booking before starting another job.\n\nBooking: #${blocking.bookingCode} (${blocking.serviceName})`,
      [
        {
          text: "Open Booking",
          onPress: () => navigation.navigate("JobDetail", { bookingId: blocking.id }),
        },
        { text: "Close", style: "cancel" },
      ],
    );
  };

  const handleCallCustomer = () => {
    void verifyAndDialCustomer(booking.id, callEligibility);
  };

  const handleConfirmPartnerCancel = async (payload: { reason: string; details?: string }) => {
    if (cancellingBooking) return;
    setCancellingBooking(true);
    try {
      const res = await PartnerApi.partnerCancelBooking({
        bookingId: booking.id,
        reason: payload.reason,
        details: payload.details,
      });
      setCancelModalVisible(false);
      Alert.alert(
        "Booking Cancelled",
        res.reassigned
          ? "Booking has been reassigned to another partner. Customer and Admin were notified."
          : res.findingPartner
            ? "Booking released for reassignment. Customer and Admin were notified."
            : "Booking cancelled successfully. Customer and Admin were notified.",
        [{ text: "OK", onPress: () => navigation.goBack() }],
      );
    } finally {
      setCancellingBooking(false);
    }
  };

  const handleOpenChat = () => {
    if (isCompleted || isCancelled) return;
    navigation.navigate("PartnerChat", {
      bookingId: booking.id,
      customerName: booking.customerName,
      mode: "booking",
    });
  };

  const handleOpenSupport = () => {
    navigation.navigate("PartnerSupport", { bookingId: booking.id });
  };

  const handleTriggerStartOtp = async () => {
    if (checkingGps || sendingOtp) return;

    // 48-hour active booking hold policy check (frontend warning; backend enforces strictly too)
    if (overdueHoldBooking && overdueHoldBooking.id !== booking.id) {
      showOverdueHoldPopup(overdueHoldBooking);
      return;
    }

    setOtpError(null);
    setCheckingGps(true);
    setGpsStatusBanner(null);

    const gpsCheck = await verifyPartnerWithinBookingRadius({
      targetLat: destLat != null ? Number(destLat) : null,
      targetLng: destLng != null ? Number(destLng) : null,
      partnerId: partnerDoc?.id,
    });
    setCheckingGps(false);

    if (!gpsCheck.ok) {
      if (gpsCheck.reason === "OUT_OF_RANGE") {
        const distanceLabel = formatDistanceHuman(gpsCheck.distanceMeters || 0);
        const msg = t("jobDetail.gpsTooFarBody", { distance: distanceLabel });
        setGpsStatusBanner({
          type: "error",
          text: msg,
          distanceMeters: gpsCheck.distanceMeters,
        });
        Alert.alert(t("jobDetail.gpsTooFarTitle"), msg, [
          {
            text: t("common.navigate"),
            onPress: () => openMapsNavigation(fullAddress, destLat, destLng).catch(() => {}),
          },
          { text: t("common.ok") },
        ]);
        return;
      }

      if (gpsCheck.reason === "TARGET_COORDS_MISSING") {
        const msg = t("jobDetail.gpsCoordsMissing");
        setGpsStatusBanner({ type: "error", text: msg });
        Alert.alert(t("jobDetail.gpsRequiredTitle"), msg);
        return;
      }

      const msg = t("jobDetail.gpsRequiredBody");
      setGpsStatusBanner({ type: "error", text: msg });
      Alert.alert(t("jobDetail.gpsRequiredTitle"), msg, [
        { text: t("common.openSettings"), onPress: () => void Linking.openSettings() },
        { text: t("common.cancel"), style: "cancel" },
      ]);
      return;
    }

    setGpsStatusBanner({
      type: "ok",
      text: t("jobDetail.withinRadiusOk", { distance: gpsCheck.distanceMeters }),
      distanceMeters: gpsCheck.distanceMeters,
    });

    // Mandatory order: Start Job -> Live Photo Capture -> OTP Verification -> Job Started
    setStartPhotoModalVisible(true);
  };

  const handleStartPhotoCaptured = async (photoUrl: string) => {
    setCapturedStartPhotoUrl(photoUrl);
    setStartPhotoModalVisible(false);

    const gpsCheck = await verifyPartnerWithinBookingRadius({
      targetLat: destLat != null ? Number(destLat) : null,
      targetLng: destLng != null ? Number(destLng) : null,
      partnerId: partnerDoc?.id,
    });
    if (!gpsCheck.ok) {
      Alert.alert(t("jobDetail.gpsTooFarTitle"), t("jobDetail.gpsRequiredBody"));
      return;
    }

    setSendingOtp(true);
    const res = await sendStartOtp(booking.id, gpsCheck.coords);
    setSendingOtp(false);

    if (!res.ok) {
      const errText = res.error || t("common.error");
      setGpsStatusBanner({ type: "error", text: errText });
      Alert.alert(t("jobDetail.gpsTooFarTitle"), errText);
      return;
    }

    setOtpModalVisible(true);
  };

  const handleCloseVisitOnly = () => {
      Alert.alert(
        "Close as Visit Only",
        "Customer will only be charged the visit fee (₹99 default, 0% company commission — 100% goes to you). How are you collecting it?",
        [
          {
            text: "Collected Cash",
            onPress: () => void submitVisitOnly("CASH"),
          },
          {
            text: "Collect Online (QR / UPI)",
            onPress: () => void submitVisitOnly("ONLINE"),
          },
          { text: "Cancel", style: "cancel" },
        ],
      );
  };

  const submitVisitOnly = async (paymentMethod: "CASH" | "ONLINE") => {
    if (closingVisitOnly) return;
    setClosingVisitOnly(true);
    try {
      const res = await PartnerApi.closeVisitOnly({
        bookingId: booking.id,
        paymentMethod,
      });
      if (paymentMethod === "ONLINE" && res.paymentRequired !== false) {
        // Keep wallet uncredited until Razorpay capture is verified via PaymentCollectionModal
        setPaymentModalVisible(true);
        return;
      }
      await refreshWallet().catch(() => {});
      Alert.alert(
        "Closed as Visit Only",
        `Visit charge ₹${res.visitCharge} recorded. Your earning: ₹${res.partnerEarning} (₹0 commission).`,
      );
    } catch (err: any) {
      Alert.alert("Could Not Close", err?.message || "Failed to close booking as visit-only.");
    } finally {
      setClosingVisitOnly(false);
    }
  };

  const handleVerifyStartOtp = async (code: string) => {
    if (verifyingOtp) return;
    setVerifyingOtp(true);
    setOtpError(null);

    // Re-verify live GPS right before consuming start OTP
    const gpsCheck = await verifyPartnerWithinBookingRadius({
      targetLat: destLat != null ? Number(destLat) : null,
      targetLng: destLng != null ? Number(destLng) : null,
      partnerId: partnerDoc?.id,
    });
    if (!gpsCheck.ok) {
      setVerifyingOtp(false);
      setOtpModalVisible(false);
      const errMsg =
        gpsCheck.reason === "OUT_OF_RANGE"
          ? t("jobDetail.gpsTooFarBody", {
              distance: formatDistanceHuman(gpsCheck.distanceMeters || 0),
            })
          : t("jobDetail.gpsRequiredBody");
      setGpsStatusBanner({ type: "error", text: errMsg });
      Alert.alert(t("jobDetail.gpsTooFarTitle"), errMsg);
      return;
    }

    const res = await startJobWithOtp(
      booking.id,
      code,
      gpsCheck.coords,
      capturedStartPhotoUrl || undefined,
    );
    setVerifyingOtp(false);
    if (!res.ok) {
      if (res.code === "OVERDUE_HOLD_BLOCK" && res.blockingBooking) {
        setOtpModalVisible(false);
        showOverdueHoldPopup(res.blockingBooking);
        return;
      }
      setOtpError(res.error || "Invalid OTP. Please ask the customer and retry.");
      return;
    }
    setOtpModalVisible(false);
    setServicesModalVisible(true);
  };

  const handleAdvanceStep = async (next: "PARTNER_ON_THE_WAY" | "PARTNER_ARRIVED") => {
    if (actionBusy) return;
    setActionBusy(true);
    const res = await updateLifecycle(booking.id, next);
    setActionBusy(false);
    if (!res.ok && res.error) {
      Alert.alert("Status Update Error", res.error);
    }
  };

  const completionGallery = Array.isArray(booking.completionPhotos)
    ? booking.completionPhotos
    : booking.completionPhoto?.url
      ? [booking.completionPhoto]
      : [];

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Header
        title={t("jobDetail.title", {
          code: booking.bookingCode || booking.id.slice(0, 8).toUpperCase(),
        })}
        subtitle={booking.categoryName || servicePresentation.baseServiceName}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity
            onPress={handleOpenSupport}
            style={styles.headerHelpBtn}
            accessibilityLabel={t("common.help")}
          >
            <Ionicons name="help-circle-outline" size={18} color={COLORS.text} />
            <Text style={styles.headerHelpText}>{t("common.help")}</Text>
          </TouchableOpacity>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* 1. SERVICE SECTION */}
        <View style={styles.card}>
          <View style={styles.heroTopRow}>
            <StatusBadge
              status={booking.status}
              lifecycleStatus={booking.lifecycleStatus}
              assignmentStatus={booking.assignmentStatus}
              size="md"
            />
            {isPaid ? (
              <View style={styles.paidChip}>
                <Ionicons name="checkmark-circle" size={14} color={COLORS.successDark} />
                <Text style={styles.paidChipText}>
                  {payStatus === "CASH_COLLECTED" ? "CASH COLLECTED" : "PAID ONLINE"}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.serviceHeaderRow}>
            {servicePresentation.imageUrl ? (
              <AppImage
                uri={servicePresentation.imageUrl}
                targetWidth={300}
                style={styles.serviceThumb}
                fallbackIconName="construct"
                fallbackIconSize={28}
                fallbackIconColor={COLORS.primary}
                componentName="JobDetailScreen"
              />
            ) : (
              <View style={styles.serviceThumbPlaceholder}>
                <Ionicons name="construct" size={28} color={COLORS.primary} />
              </View>
            )}

            <View style={{ flex: 1 }}>
              <Text style={styles.sectionHeaderLabel}>{t("jobDetail.serviceLabel")}</Text>
              <Text style={styles.serviceTitle}>{servicePresentation.displayTitle}</Text>
              {servicePresentation.variationName ? (
                <View style={styles.variationTag}>
                  <Ionicons name="layers-outline" size={11} color={COLORS.primaryDark} />
                  <Text style={styles.variationTagText} numberOfLines={1}>
                    {t("jobDetail.variant", { name: servicePresentation.variationName })}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Booking Amount | You Will Get (only after completion) */}
          <View style={styles.amountStrip}>
            <View style={styles.amountCol}>
              <Text style={styles.amountColLabel}>{t("jobDetail.bookingAmount")}</Text>
              <Text style={styles.amountColVal}>₹{customerPayable}</Text>
            </View>
            {isCompleted ? (
              <>
                <View style={styles.amountDivider} />
                <View style={styles.amountCol}>
                  <Text style={styles.amountColLabel}>{t("jobDetail.youWillGet")}</Text>
                  <Text style={[styles.amountColVal, { color: COLORS.successDark }]}>
                    ₹{partnerEarning}
                  </Text>
                </View>
              </>
            ) : null}
          </View>

          {/* Booking Time & Date */}
          <View style={styles.dateTimeStrip}>
            <Ionicons name="time-outline" size={16} color={COLORS.primaryDark} />
            <Text style={styles.dateTimeLabel}>{t("jobDetail.dateTime")}</Text>
            <Text style={styles.dateTimeVal} numberOfLines={1}>
              {scheduleMeta.combined}
            </Text>
          </View>
        </View>

        {/* Paused Job Action Card */}
        {isPaused ? (
          <View style={styles.pausedBox}>
            <View style={styles.pausedHeader}>
              <Ionicons name="pause-circle" size={22} color="#6D28D9" />
              <Text style={styles.pausedTitle}>Job Paused — Return Visit Scheduled</Text>
            </View>
            <Text style={styles.pausedReason}>
              Reason: {booking.currentPause?.reason || "Part replacement follow-up"}
            </Text>
            {booking.currentPause?.expectedReturnDate ? (
              <Text style={styles.pausedSlot}>
                Slot: {booking.currentPause.expectedReturnDate} ·{" "}
                {booking.currentPause.expectedReturnSlotLabel}
              </Text>
            ) : null}
            {booking.currentPause?.damagedPartImageUrl ? (
              <Image
                source={{ uri: booking.currentPause.damagedPartImageUrl }}
                style={styles.evidenceImg}
              />
            ) : null}
            <Button
              title="Upload Progress Photo & Resume Job"
              variant="primary"
              size="md"
              onPress={() => setResumeModalVisible(true)}
              style={{ marginTop: SPACING.sm }}
            />
          </View>
        ) : null}

        {/* Pending Pause Customer Approval Notice */}
        {booking.pauseRequest?.status === "PENDING" ? (
          <View style={styles.infoBannerBox}>
            <Ionicons name="time-outline" size={20} color={COLORS.warningDark} />
            <View style={{ flex: 1 }}>
              <Text style={styles.infoBannerTitle}>Pause Request Sent to Customer</Text>
              <Text style={styles.infoBannerSub}>
                Waiting for customer approval for {booking.pauseRequest.expectedReturnDate} (
                {booking.pauseRequest.expectedReturnSlotLabel}).
              </Text>
            </View>
          </View>
        ) : booking.pauseRequest?.status === "REJECTED" ? (
          <View style={styles.rejectBannerBox}>
            <Ionicons name="close-circle" size={20} color={COLORS.dangerDark} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rejectBannerTitle}>Pause Request Declined by Customer</Text>
              <Text style={styles.rejectBannerSub}>
                {booking.pauseRequest.rejectionReason ||
                  "Select another return slot or proceed with service."}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Service / Spare Parts Change Request Status */}
        {booking.extrasApprovalRequest ? (
          <View
            style={[
              styles.changeBox,
              extrasApprovalStatus === "rejected" && styles.changeRejectBox,
            ]}
          >
            <Text
              style={[
                styles.changeTitle,
                extrasApprovalStatus === "rejected" && { color: COLORS.dangerDark },
              ]}
            >
              Service / Spare Parts Update:{" "}
              {String(booking.extrasApprovalRequest.status || "").toUpperCase()}
            </Text>
            {booking.extrasApprovalRequest.replacementService ? (
              <Text style={styles.changeSub}>
                Service change:{" "}
                {booking.extrasApprovalRequest.replacementService.title ||
                  (booking.extrasApprovalRequest.replacementService as any).serviceName}{" "}
                (₹{booking.extrasApprovalRequest.replacementService.price})
              </Text>
            ) : null}
            {Array.isArray(booking.extrasApprovalRequest.proposedSpareParts) &&
            booking.extrasApprovalRequest.proposedSpareParts.length > 0 ? (
              <Text style={styles.changeSub}>
                Spare parts:{" "}
                {booking.extrasApprovalRequest.proposedSpareParts
                  .map((p) => `${p.title} ×${p.quantity || 1}`)
                  .join(", ")}
              </Text>
            ) : null}
            {extrasApprovalStatus === "rejected" ? (
              <Text style={[styles.changeSub, { color: COLORS.dangerDark }]}>
                Reason:{" "}
                {booking.extrasApprovalRequest.rejectionReason ||
                  "Customer declined the proposed quote."}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* 2. CUSTOMER SECTION */}
        <View style={styles.card}>
          <Text style={styles.sectionHeaderLabel}>{t("jobDetail.customerDetails")}</Text>
          <View style={styles.customerTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName}>
                {booking.customerName || t("common.customer")}
              </Text>
              {!isCompleted && !isCancelled ? (
                callEligibility.eligible && booking.customerPhone ? (
                  <Text style={styles.customerPhone}>{booking.customerPhone}</Text>
                ) : (
                  <Text style={styles.customerPhoneMasked}>
                    {callEligibility.unlockAtLabel
                      ? `Phone unlocks at ${callEligibility.unlockAtLabel} IST`
                      : "Phone unlocks 20 mins before slot"}
                  </Text>
                )
              ) : null}
            </View>

            {!isCompleted && !isCancelled ? (
              <View style={styles.actionPillGroup}>
                <TouchableOpacity
                  onPress={handleCallCustomer}
                  style={[
                    styles.customerActionBtn,
                    {
                      backgroundColor: callEligibility.eligible
                        ? COLORS.successLight
                        : COLORS.backgroundSecondary,
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={callEligibility.eligible ? "call" : "time-outline"}
                    size={16}
                    color={callEligibility.eligible ? COLORS.successDark : COLORS.textSecondary}
                  />
                  <Text
                    style={[
                      styles.customerActionText,
                      {
                        color: callEligibility.eligible
                          ? COLORS.successDark
                          : COLORS.textSecondary,
                      },
                    ]}
                  >
                    {callEligibility.eligible
                      ? t("common.call")
                      : callEligibility.unlockAtLabel
                        ? `Call @ ${callEligibility.unlockAtLabel}`
                        : t("common.call")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleOpenChat}
                  style={[styles.customerActionBtn, { backgroundColor: COLORS.primaryLight }]}
                  activeOpacity={0.75}
                >
                  <Ionicons name="chatbubbles" size={16} color={COLORS.primaryDark} />
                  <Text style={[styles.customerActionText, { color: COLORS.primaryDark }]}>
                    {t("common.chat")}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          <View style={styles.divider} />

          <View style={styles.addressContainerRow}>
            <Ionicons name="location" size={18} color={COLORS.primary} style={{ marginTop: 2 }} />
            <Text style={styles.addressText}>{fullAddress}</Text>
            {!isCompleted ? (
              <TouchableOpacity
                onPress={() => openMapsNavigation(fullAddress, destLat, destLng)}
                style={styles.navigateBtn}
                activeOpacity={0.8}
              >
                <Ionicons name="navigate" size={14} color="#FFFFFF" />
                <Text style={styles.navigateBtnText}>{t("common.navigate")}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {isCompleted ? (
            <View style={styles.privacyNoticeRow}>
              <Ionicons name="lock-closed-outline" size={13} color={COLORS.textSecondary} />
              <Text style={styles.privacyNoticeText}>
                {t("jobDetail.privacyHidden")}
              </Text>
            </View>
          ) : null}
        </View>

        {/* 3. BILLING SECTION */}
        <View style={styles.card}>
          <Text style={styles.sectionHeaderLabel}>{t("jobDetail.billingSummary")}</Text>
          <View style={styles.billRow}>
            <Text style={styles.billKey}>{t("jobDetail.originalPrice")}</Text>
            <Text style={styles.billVal}>₹{originalAmount}</Text>
          </View>
          {serviceCharge !== originalAmount ? (
            <View style={styles.billRow}>
              <Text style={styles.billKey}>{t("jobDetail.updatedMainService")}</Text>
              <Text style={styles.billVal}>₹{serviceCharge}</Text>
            </View>
          ) : null}
          {Array.isArray(booking.spareParts) && booking.spareParts.length > 0 ? (
            <View style={styles.subListBox}>
              <Text style={styles.subListTitle}>
                {t("jobDetail.spareParts", { count: booking.spareParts.length })}
              </Text>
              {booking.spareParts.map((sp, i) => (
                <View key={i} style={styles.billRow}>
                  <Text style={styles.billKey}>
                    {sp.title || sp.name} ×{sp.quantity || 1}
                  </Text>
                  <Text style={styles.billVal}>
                    ₹{Number(sp.lineTotal ?? Number(sp.unitPrice || sp.price || 0) * (sp.quantity || 1))}
                  </Text>
                </View>
              ))}
            </View>
          ) : sparePartsAmount > 0 ? (
            <View style={styles.billRow}>
              <Text style={styles.billKey}>Spare Parts</Text>
              <Text style={styles.billVal}>₹{sparePartsAmount}</Text>
            </View>
          ) : null}
          {addedServicesAmount > 0 ? (
            <View style={styles.billRow}>
              <Text style={styles.billKey}>Additional Services</Text>
              <Text style={styles.billVal}>₹{addedServicesAmount}</Text>
            </View>
          ) : null}
          {convenienceFee > 0 ? (
            <View style={styles.billRow}>
              <Text style={styles.billKey}>Platform &amp; Convenience Fee</Text>
              <Text style={styles.billVal}>₹{convenienceFee}</Text>
            </View>
          ) : null}
          {discountAmount > 0 ? (
            <View style={styles.billRow}>
              <Text style={[styles.billKey, { color: COLORS.successDark }]}>Discount</Text>
              <Text style={[styles.billVal, { color: COLORS.successDark }]}>
                -₹{discountAmount}
              </Text>
            </View>
          ) : null}

          <View style={styles.divider} />

          <View style={styles.billRow}>
            <Text style={styles.totalKey}>{t("jobDetail.totalCustomerBill")}</Text>
            <Text style={styles.totalVal}>₹{customerPayable}</Text>
          </View>
          {isCompleted ? (
            <View style={styles.earningSummaryRow}>
              <Text style={styles.earningKey}>{t("jobDetail.yourEarning")}</Text>
              <Text style={styles.earningVal}>₹{partnerEarning}</Text>
            </View>
          ) : null}
        </View>

        {/* Completion Photos & Invoice Confirmation */}
        {completionGallery.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.sectionHeaderLabel}>COMPLETION PROOF PHOTOS</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {completionGallery.map((ph, idx) => (
                  <AppImage
                    key={`${ph.url}-${idx}`}
                    uri={ph.url}
                    targetWidth={300}
                    style={styles.completionThumb}
                    componentName="JobDetailCompletionGallery"
                  />
                ))}
              </View>
            </ScrollView>
          </View>
        ) : null}

        {isCompleted ? (
          <View style={styles.completedBox}>
            <Ionicons name="checkmark-done-circle" size={28} color={COLORS.successDark} />
            <View style={{ flex: 1 }}>
              <Text style={styles.completedTitle}>Job Completed &amp; Settled</Text>
              <Text style={styles.completedSub}>
                {booking.invoiceNumber
                  ? `Invoice ${booking.invoiceNumber} generated & shared with customer.`
                  : "Economics frozen and recorded in your Earnings history."}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Operational Actions When Started */}
        {isStarted ? (
          <View style={styles.opsCard}>
            <Text style={styles.sectionHeaderLabel}>{t("jobDetail.onSiteTools")}</Text>
            <View style={styles.opsButtonsRow}>
              <Button
                title={t("jobDetail.servicesAndSpareParts")}
                variant="outline"
                size="md"
                onPress={() => setServicesModalVisible(true)}
                icon={<Ionicons name="build-outline" size={16} color={COLORS.primary} />}
                style={{ flex: 1.3 }}
              />
              <Button
                title={t("jobDetail.pauseJob")}
                variant="outline"
                size="md"
                onPress={() => setPauseModalVisible(true)}
                icon={<Ionicons name="pause-outline" size={16} color={COLORS.warningDark} />}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}

        {/* Partner Booking Cancellation Option (eligible unpaid non-completed bookings) */}
        {isPartnerCancellable ? (
          <TouchableOpacity
            onPress={() => setCancelModalVisible(true)}
            activeOpacity={0.8}
            style={styles.cancelBookingBtn}
          >
            <Ionicons name="close-circle-outline" size={18} color={COLORS.dangerDark} />
            <Text style={styles.cancelBookingBtnText}>Cancel Booking</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {/* Bottom Sticky Operational Footer */}
      {!isCompleted && !isCancelled && !isPaused ? (
        <View style={styles.bottomBar}>
          {isOffered ? (
            <View style={{ flexDirection: "row", gap: SPACING.sm }}>
              <Button
                title={t("jobDetail.decline")}
                variant="outline"
                size="lg"
                disabled={actionBusy}
                onPress={async () => {
                  setActionBusy(true);
                  await declineBooking(booking.id);
                  setActionBusy(false);
                  navigation.goBack();
                }}
                style={{ flex: 1 }}
              />
              <Button
                title={t("jobDetail.acceptJob")}
                variant="primary"
                size="lg"
                loading={actionBusy}
                onPress={async () => {
                  setActionBusy(true);
                  await acceptBooking(booking.id);
                  setActionBusy(false);
                }}
                style={{ flex: 1.7 }}
              />
            </View>
          ) : isReadyToStart ? (
            <View style={{ gap: SPACING.sm }}>
              {gpsStatusBanner ? (
                <View
                  style={[
                    styles.gpsAlertBanner,
                    gpsStatusBanner.type === "error"
                      ? styles.gpsAlertError
                      : styles.gpsAlertOk,
                  ]}
                >
                  <Ionicons
                    name={gpsStatusBanner.type === "error" ? "location-outline" : "checkmark-circle"}
                    size={16}
                    color={
                      gpsStatusBanner.type === "error" ? COLORS.dangerDark : COLORS.successDark
                    }
                  />
                  <Text
                    style={[
                      styles.gpsAlertText,
                      {
                        color:
                          gpsStatusBanner.type === "error"
                            ? COLORS.dangerDark
                            : COLORS.successDark,
                      },
                    ]}
                  >
                    {gpsStatusBanner.text}
                  </Text>
                  {gpsStatusBanner.type === "error" && gpsStatusBanner.distanceMeters != null ? (
                    <TouchableOpacity
                      onPress={() => openMapsNavigation(fullAddress, destLat, destLng)}
                      style={styles.gpsNavMiniBtn}
                    >
                      <Text style={styles.gpsNavMiniText}>{t("common.navigate")}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
              <View style={{ flexDirection: "row", gap: SPACING.sm }}>
                {lc !== "PARTNER_ON_THE_WAY" && lc !== "PARTNER_ARRIVED" ? (
                  <Button
                    title={t("jobDetail.markOnTheWay")}
                    variant="outline"
                    size="sm"
                    loading={actionBusy}
                    onPress={() => handleAdvanceStep("PARTNER_ON_THE_WAY")}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {lc !== "PARTNER_ARRIVED" ? (
                  <Button
                    title={t("jobDetail.reachedDoorstep")}
                    variant="outline"
                    size="sm"
                    loading={actionBusy}
                    onPress={() => handleAdvanceStep("PARTNER_ARRIVED")}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
              <SlideToAction
                title={checkingGps ? t("jobDetail.checkingLocation") : t("jobDetail.slideStartJob")}
                subtitle={t("jobDetail.slideStartSub")}
                loading={checkingGps || sendingOtp}
                onComplete={handleTriggerStartOtp}
                iconName="play"
              />
            </View>
          ) : isStarted ? (
            isPendingExtrasApproval ? (
              <View style={styles.infoBannerBox}>
                <Text style={styles.infoBannerTitle}>
                  Waiting for Customer Approval
                </Text>
                <Text style={styles.infoBannerSub}>
                  Job completion is blocked until the customer approves or rejects your quote.
                </Text>
              </View>
            ) : extrasApprovalStatus === "rejected" ? (
              <View
                style={[
                  styles.rejectedDecisionGroup,
                  screenWidth >= 430 ? styles.rejectedDecisionRow : styles.rejectedDecisionCol,
                ]}
              >
                <TouchableOpacity
                  onPress={() => setServicesModalVisible(true)}
                  activeOpacity={0.82}
                  style={[
                    styles.sendNewQuoteBtn,
                    screenWidth >= 430 && { flex: 0.42 },
                  ]}
                >
                  <Ionicons name="document-text-outline" size={19} color="#166534" />
                  <Text style={styles.sendNewQuoteBtnText} numberOfLines={2}>
                    Send New Quote
                  </Text>
                </TouchableOpacity>
                <View style={screenWidth >= 430 ? { flex: 0.58 } : { width: "100%" }}>
                  <SlideToAction
                    title="Slide to Close as Visit Only"
                    subtitle="Charge visit fee only (₹0 company commission)"
                    loading={closingVisitOnly}
                    onComplete={handleCloseVisitOnly}
                    trackColor={COLORS.dangerDark}
                    iconName="close-circle"
                  />
                </View>
              </View>
            ) : (
              <SlideToAction
                title={t("jobDetail.slideCompleteJob")}
                subtitle={t("jobDetail.slideCompleteSub")}
                onComplete={() => setPhotosModalVisible(true)}
                trackColor={COLORS.successDark}
                iconName="checkmark"
              />
            )
          ) : isAwaitingPayment ? (
            <Button
              title={t("jobDetail.collectPayment", { amount: customerPayable })}
              variant="primary"
              size="lg"
              onPress={() => setPaymentModalVisible(true)}
              icon={<Ionicons name="card-outline" size={18} color="#FFFFFF" />}
            />
          ) : null}
        </View>
      ) : null}

      {/* Contextual Modals & Sheets */}
      <StartJobPhotoModal
        visible={startPhotoModalVisible}
        bookingId={booking.id}
        onClose={() => setStartPhotoModalVisible(false)}
        onCaptured={(url) => void handleStartPhotoCaptured(url)}
      />

      <OtpInputModal
        visible={otpModalVisible}
        onClose={() => setOtpModalVisible(false)}
        onSubmit={handleVerifyStartOtp}
        onResendOtp={async () => {
          const check = await verifyPartnerWithinBookingRadius({
            targetLat: destLat != null ? Number(destLat) : null,
            targetLng: destLng != null ? Number(destLng) : null,
            partnerId: partnerDoc?.id,
          });
          if (!check.ok) {
            return {
              ok: false,
              error:
                check.reason === "OUT_OF_RANGE"
                  ? t("jobDetail.gpsTooFarBody", {
                      distance: formatDistanceHuman(check.distanceMeters || 0),
                    })
                  : t("jobDetail.gpsRequiredBody"),
            };
          }
          return sendStartOtp(booking.id, check.coords);
        }}
        onRequestFallback={async (lastFourDigits) => {
          const check = await verifyPartnerWithinBookingRadius({
            targetLat: destLat != null ? Number(destLat) : null,
            targetLng: destLng != null ? Number(destLng) : null,
            partnerId: partnerDoc?.id,
          });
          if (!check.ok) {
            return {
              ok: false,
              error:
                check.reason === "OUT_OF_RANGE"
                  ? t("jobDetail.gpsTooFarBody", {
                      distance: formatDistanceHuman(check.distanceMeters || 0),
                    })
                  : t("jobDetail.gpsRequiredBody"),
            };
          }
          try {
            const res = await PartnerApi.requestStartFallback({
              bookingId: booking.id,
              lastFourDigits,
              partnerLat: check.coords?.latitude,
              partnerLng: check.coords?.longitude,
              startPhotoUrl: capturedStartPhotoUrl || undefined,
            });
            return { ok: true, message: res.message };
          } catch (err: any) {
            if (err?.code === "OVERDUE_HOLD_BLOCK" && err?.data?.blockingBooking) {
              setOtpModalVisible(false);
              showOverdueHoldPopup(err.data.blockingBooking);
            }
            return { ok: false, error: err?.message || "Could not send fallback request." };
          }
        }}
        onVerifyAdminCode={async (code) => {
          const check = await verifyPartnerWithinBookingRadius({
            targetLat: destLat != null ? Number(destLat) : null,
            targetLng: destLng != null ? Number(destLng) : null,
            partnerId: partnerDoc?.id,
          });
          if (!check.ok) {
            return {
              ok: false,
              error:
                check.reason === "OUT_OF_RANGE"
                  ? t("jobDetail.gpsTooFarBody", {
                      distance: formatDistanceHuman(check.distanceMeters || 0),
                    })
                  : t("jobDetail.gpsRequiredBody"),
            };
          }
          try {
            await PartnerApi.verifyAdminFallbackCode({
              bookingId: booking.id,
              code,
              partnerLat: check.coords?.latitude,
              partnerLng: check.coords?.longitude,
              startPhotoUrl: capturedStartPhotoUrl || undefined,
            });
            setOtpModalVisible(false);
            setServicesModalVisible(true);
            return { ok: true };
          } catch (err: any) {
            if (err?.code === "OVERDUE_HOLD_BLOCK" && err?.data?.blockingBooking) {
              setOtpModalVisible(false);
              showOverdueHoldPopup(err.data.blockingBooking);
            }
            return { ok: false, error: err?.message || "Invalid admin verification code." };
          }
        }}
        fallbackPendingStatus={
          String((booking as any).startFallbackRequest?.status || "") || null
        }
        sendingOtp={sendingOtp}
        loading={verifyingOtp}
        serviceTitle={servicePresentation.displayTitle}
        errorMessage={otpError}
      />

      <ServiceAndSparePartsModal
        visible={servicesModalVisible}
        booking={booking}
        onClose={() => setServicesModalVisible(false)}
      />

      <PauseJobModal
        visible={pauseModalVisible}
        bookingId={booking.id}
        onClose={() => setPauseModalVisible(false)}
      />

      <ResumeJobModal
        visible={resumeModalVisible}
        booking={booking}
        onClose={() => setResumeModalVisible(false)}
      />

      <CompleteJobPhotosModal
        visible={photosModalVisible}
        bookingId={booking.id}
        onClose={() => setPhotosModalVisible(false)}
        onCompleted={({ nextStep }) => {
          if (nextStep === "PAYMENT_COLLECTION") {
            setPaymentModalVisible(true);
          } else {
            void refreshWallet();
            Alert.alert("Job Completed", "Completion photos uploaded. Prepaid booking finalized.");
          }
        }}
      />

      <PaymentCollectionModal
        visible={paymentModalVisible}
        booking={booking}
        onClose={() => setPaymentModalVisible(false)}
        onCollectCash={collectCashPayment}
        onPaymentConfirmed={() => {
          void refreshWallet();
        }}
      />

      <CancelBookingModal
        visible={cancelModalVisible}
        bookingCode={booking.bookingCode || booking.id.slice(0, 8).toUpperCase()}
        serviceName={servicePresentation.displayTitle}
        loading={cancellingBooking}
        onClose={() => setCancelModalVisible(false)}
        onConfirm={handleConfirmPartnerCancel}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  emptyTitle: { ...TYPOGRAPHY.bodyBold, color: COLORS.textSecondary, marginTop: SPACING.sm },
  scrollContent: { padding: SPACING.md, paddingBottom: 150, gap: SPACING.md },
  headerHelpBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  headerHelpText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.text,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.sm,
  },
  paidChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  paidChipText: { fontSize: 10, fontWeight: "800", color: COLORS.successDark },
  serviceHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
  },
  serviceThumb: {
    width: 72,
    height: 72,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  serviceThumbPlaceholder: {
    width: 72,
    height: 72,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  serviceTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 17,
    color: COLORS.text,
    lineHeight: 22,
  },
  variationTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    marginTop: 5,
  },
  variationTagText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.primaryDark,
  },
  amountStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  amountCol: { flex: 1, alignItems: "center" },
  amountDivider: { width: 1, height: 28, backgroundColor: COLORS.border },
  amountColLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: "600",
  },
  amountColVal: {
    ...TYPOGRAPHY.h2,
    fontSize: 19,
    color: COLORS.text,
    marginTop: 2,
    fontWeight: "800",
  },
  dateTimeStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  dateTimeLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: "600",
  },
  dateTimeVal: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.text,
    fontWeight: "700",
    flex: 1,
    textAlign: "right",
  },
  pausedBox: {
    backgroundColor: "#F5F3FF",
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: "#DDD6FE",
    padding: SPACING.md,
  },
  pausedHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  pausedTitle: { ...TYPOGRAPHY.bodyBold, color: "#5B21B6" },
  pausedReason: { ...TYPOGRAPHY.small, color: "#4C1D95" },
  pausedSlot: { ...TYPOGRAPHY.small, fontWeight: "700", color: "#6D28D9", marginTop: 2 },
  evidenceImg: {
    width: "100%",
    height: 130,
    borderRadius: RADIUS.md,
    marginTop: SPACING.sm,
    backgroundColor: "#E5E7EB",
  },
  infoBannerBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  infoBannerTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.warningDark },
  infoBannerSub: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  rejectBannerBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  rejectBannerTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.dangerDark },
  rejectBannerSub: { ...TYPOGRAPHY.small, color: COLORS.text, marginTop: 2 },
  changeBox: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: "#F5C29B",
    overflow: "hidden",
  },
  changeRejectBox: {
    backgroundColor: COLORS.dangerLight,
    borderColor: "#FECACA",
  },
  rejectActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: SPACING.sm,
  },
  changeTitle: {
    ...TYPOGRAPHY.small,
    fontWeight: "800",
    color: COLORS.primaryDark,
    flexShrink: 1,
  },
  changeSub: {
    ...TYPOGRAPHY.small,
    color: COLORS.text,
    marginTop: 3,
    flexShrink: 1,
  },
  sectionHeaderLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  customerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  customerName: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text },
  customerPhone: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  customerPhoneMasked: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  actionPillGroup: { flexDirection: "row", gap: 8 },
  customerActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
  },
  customerActionText: {
    fontSize: 12,
    fontWeight: "700",
  },
  divider: { height: 1, backgroundColor: COLORS.borderLight, marginVertical: SPACING.sm },
  addressContainerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addressText: { ...TYPOGRAPHY.caption, color: COLORS.text, flex: 1, lineHeight: 19 },
  navigateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
  },
  navigateBtnText: { fontSize: 12, fontWeight: "700", color: "#FFFFFF" },
  privacyNoticeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: SPACING.sm,
    paddingTop: SPACING.xs,
  },
  privacyNoticeText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontStyle: "italic",
  },
  billRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginVertical: 3,
  },
  billKey: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, flex: 1 },
  billVal: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  subListBox: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginVertical: 4,
  },
  subListTitle: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.text, marginBottom: 4 },
  totalKey: { ...TYPOGRAPHY.bodyBold, color: COLORS.text },
  totalVal: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text },
  earningSummaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  earningKey: { ...TYPOGRAPHY.bodyBold, color: COLORS.successDark },
  earningVal: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.successDark },
  completionThumb: {
    width: 88,
    height: 88,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
  },
  completedBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  completedTitle: { ...TYPOGRAPHY.bodyBold, color: COLORS.successDark },
  completedSub: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  opsCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  opsButtonsRow: { flexDirection: "row", gap: SPACING.sm },
  bottomBar: {
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    elevation: 10,
  },
  gpsAlertBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  gpsAlertError: {
    backgroundColor: COLORS.dangerLight,
    borderColor: "#FECACA",
  },
  gpsAlertOk: {
    backgroundColor: COLORS.successLight,
    borderColor: "#A7F3D0",
  },
  gpsAlertText: {
    ...TYPOGRAPHY.small,
    fontSize: 11.5,
    fontWeight: "600",
    flex: 1,
    lineHeight: 16,
  },
  gpsNavMiniBtn: {
    backgroundColor: COLORS.dangerDark,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
  },
  gpsNavMiniText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  cancelBookingBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: COLORS.dangerLight,
  },
  cancelBookingBtnText: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.dangerDark,
  },
  rejectedDecisionGroup: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 8,
    gap: 8,
  },
  rejectedDecisionCol: {
    flexDirection: "column",
  },
  rejectedDecisionRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  sendNewQuoteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADIUS.full,
    backgroundColor: "#DCFCE7",
    borderWidth: 1.5,
    borderColor: "#86EFAC",
  },
  sendNewQuoteBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#166534",
    textAlign: "center",
  },
});
