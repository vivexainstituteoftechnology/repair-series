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
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { doc, onSnapshot } from "firebase/firestore";
import { Ionicons } from "@expo/vector-icons";
import { db } from "../../services/firebase";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import { useWallet } from "../../context/WalletContext";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { Button } from "../../components/common/Button";
import { SlideToAction } from "../../components/common/SlideToAction";
import { StatusBadge } from "../../components/booking/StatusBadge";
import { OtpInputModal } from "../../components/booking/OtpInputModal";
import { ServiceAndSparePartsModal } from "../../components/booking/ServiceAndSparePartsModal";
import { PauseJobModal } from "../../components/booking/PauseJobModal";
import { ResumeJobModal } from "../../components/booking/ResumeJobModal";
import { CompleteJobPhotosModal } from "../../components/booking/CompleteJobPhotosModal";
import { PaymentCollectionModal } from "../../components/booking/PaymentCollectionModal";
import { openMapsNavigation } from "../../services/locationService";
import { BookingDoc } from "../../types/booking";

export const JobDetailScreen = ({ route, navigation }: any) => {
  const { bookingId } = route.params || {};
  const { partnerDoc } = useAuth();
  const {
    bookings,
    acceptBooking,
    declineBooking,
    updateLifecycle,
    sendStartOtp,
    startJobWithOtp,
    collectCashPayment,
  } = useBookings();
  const { refreshWallet } = useWallet();

  const fromContext = bookings.find((b) => b.id === bookingId);
  const [directDoc, setDirectDoc] = useState<BookingDoc | null>(null);
  const [loadingFallback, setLoadingFallback] = useState(!fromContext && Boolean(bookingId));

  // Modal visibility states
  const [otpModalVisible, setOtpModalVisible] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  const [servicesModalVisible, setServicesModalVisible] = useState(false);
  const [pauseModalVisible, setPauseModalVisible] = useState(false);
  const [resumeModalVisible, setResumeModalVisible] = useState(false);
  const [photosModalVisible, setPhotosModalVisible] = useState(false);
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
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

  const isCompleted = st === "completed" || lc === "COMPLETED";
  const isCancelled = st === "cancelled" || lc === "CANCELLED";
  const isPaused = st === "paused" || lc === "JOB_PAUSED";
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
    Math.max(0, serviceCharge + addedServicesAmount + sparePartsAmount + convenienceFee - discountAmount);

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

  const handleCallCustomer = () => {
    if (booking.customerPhone) {
      void Linking.openURL(`tel:${booking.customerPhone.replace(/\s+/g, "")}`);
    } else {
      Alert.alert("Unavailable", "Customer phone number is not available.");
    }
  };

  const handleOpenChat = () => {
    navigation.navigate("PartnerChat", {
      bookingId: booking.id,
      customerName: booking.customerName,
      customerPhone: booking.customerPhone,
      mode: "booking",
    });
  };

  const handleOpenSupport = () => {
    navigation.navigate("PartnerSupport", { bookingId: booking.id });
  };

  const handleTriggerStartOtp = async () => {
    setOtpError(null);
    setSendingOtp(true);
    setOtpModalVisible(true);
    const res = await sendStartOtp(booking.id);
    setSendingOtp(false);
    if (!res.ok && res.error) {
      setOtpError(res.error);
    }
  };

  const handleVerifyStartOtp = async (code: string) => {
    if (verifyingOtp) return;
    setVerifyingOtp(true);
    setOtpError(null);
    const res = await startJobWithOtp(booking.id, code);
    setVerifyingOtp(false);
    if (!res.ok) {
      setOtpError(res.error || "Invalid OTP. Please ask the customer and retry.");
      return;
    }
    setOtpModalVisible(false);
    // Automatically prompt Scope / Spare Parts inspection right after verified start OTP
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
        title={`Booking #${booking.bookingCode || booking.id.slice(0, 8).toUpperCase()}`}
        subtitle={booking.categoryName || booking.serviceName}
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Status & Estimated Earning Hero */}
        <View style={styles.heroCard}>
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

          <Text style={styles.serviceHeroTitle}>{booking.serviceName}</Text>

          <View style={styles.heroNumbers}>
            <View style={styles.heroNumCol}>
              <Text style={styles.heroNumLabel}>Customer Payable</Text>
              <Text style={styles.heroNumVal}>₹{customerPayable}</Text>
            </View>
            <View style={styles.heroNumDivider} />
            <View style={styles.heroNumCol}>
              <Text style={styles.heroNumLabel}>
                {isCompleted ? "Settled Earning" : "Est. Partner Earning"}
              </Text>
              <Text style={[styles.heroNumVal, { color: COLORS.primaryDark }]}>
                ₹{partnerEarning}
              </Text>
            </View>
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
              String(booking.extrasApprovalRequest.status).toLowerCase() === "rejected" &&
                styles.rejectBannerBox,
            ]}
          >
            <Text style={styles.changeTitle}>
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
          </View>
        ) : null}

        {/* Customer Contact & Navigation Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionHeaderLabel}>CUSTOMER</Text>
              <Text style={styles.customerName}>{booking.customerName || "Repair Series Customer"}</Text>
              {booking.customerPhone ? (
                <Text style={styles.customerPhone}>{booking.customerPhone}</Text>
              ) : null}
            </View>
            <View style={styles.quickContactRow}>
              <TouchableOpacity
                onPress={handleCallCustomer}
                style={[styles.contactCircle, { backgroundColor: COLORS.successLight }]}
              >
                <Ionicons name="call" size={18} color={COLORS.successDark} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleOpenChat}
                style={[styles.contactCircle, { backgroundColor: COLORS.primaryLight }]}
              >
                <Ionicons name="chatbubbles" size={18} color={COLORS.primaryDark} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleOpenSupport}
                style={[styles.contactCircle, { backgroundColor: COLORS.backgroundSecondary }]}
              >
                <Ionicons name="help-buoy-outline" size={18} color={COLORS.text} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.addressRow}>
            <Ionicons name="location" size={18} color={COLORS.primary} style={{ marginTop: 2 }} />
            <Text style={styles.addressText}>{fullAddress}</Text>
          </View>
          <View style={styles.scheduleRow}>
            <Ionicons name="calendar-outline" size={16} color={COLORS.textSecondary} />
            <Text style={styles.scheduleText}>
              {booking.scheduledDate || "Today"} · {booking.scheduledTime || "Immediate Slot"}
            </Text>
            <TouchableOpacity
              onPress={() => openMapsNavigation(fullAddress, destLat, destLng)}
              style={styles.mapsPill}
            >
              <Ionicons name="navigate" size={13} color="#FFFFFF" />
              <Text style={styles.mapsPillText}>Navigate</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Itemized Bill & Approved Spare Parts Card */}
        <View style={styles.card}>
          <Text style={styles.sectionHeaderLabel}>SERVICE &amp; BILLING SUMMARY</Text>
          <View style={styles.billRow}>
            <Text style={styles.billKey}>Original Booking Price</Text>
            <Text style={styles.billVal}>₹{originalAmount}</Text>
          </View>
          {serviceCharge !== originalAmount ? (
            <View style={styles.billRow}>
              <Text style={styles.billKey}>Updated Main Service</Text>
              <Text style={styles.billVal}>₹{serviceCharge}</Text>
            </View>
          ) : null}
          {Array.isArray(booking.spareParts) && booking.spareParts.length > 0 ? (
            <View style={styles.subListBox}>
              <Text style={styles.subListTitle}>Approved Spare Parts</Text>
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
          {discountAmount > 0 ? (
            <View style={styles.billRow}>
              <Text style={[styles.billKey, { color: COLORS.successDark }]}>Discount</Text>
              <Text style={[styles.billVal, { color: COLORS.successDark }]}>-₹{discountAmount}</Text>
            </View>
          ) : null}
          <View style={styles.divider} />
          <View style={styles.billRow}>
            <Text style={styles.totalKey}>Total Customer Bill</Text>
            <Text style={styles.totalVal}>₹{customerPayable}</Text>
          </View>
          <View style={styles.billRow}>
            <Text style={styles.billKey}>Partner Net Earning ({partnerDoc?.name?.split(" ")[0] || "You"})</Text>
            <Text style={[styles.billVal, { color: COLORS.successDark }]}>₹{partnerEarning}</Text>
          </View>
        </View>

        {/* Completion Photos & Invoice Confirmation */}
        {completionGallery.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.sectionHeaderLabel}>COMPLETION PROOF PHOTOS</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {completionGallery.map((ph, idx) => (
                  <Image
                    key={`${ph.url}-${idx}`}
                    source={{ uri: ph.url }}
                    style={styles.completionThumb}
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
                  : "Economics frozen and recorded in your Partner Wallet."}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Operational Actions When Started */}
        {isStarted ? (
          <View style={styles.opsCard}>
            <Text style={styles.sectionHeaderLabel}>ON-SITE JOB TOOLS</Text>
            <View style={styles.opsButtonsRow}>
              <Button
                title="Services & Spare Parts"
                variant="outline"
                size="md"
                onPress={() => setServicesModalVisible(true)}
                icon={<Ionicons name="build-outline" size={16} color={COLORS.primary} />}
                style={{ flex: 1.3 }}
              />
              <Button
                title="Pause Job"
                variant="outline"
                size="md"
                onPress={() => setPauseModalVisible(true)}
                icon={<Ionicons name="pause-outline" size={16} color={COLORS.warningDark} />}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom Sticky Operational Footer */}
      {!isCompleted && !isCancelled && !isPaused ? (
        <View style={styles.bottomBar}>
          {isOffered ? (
            <View style={{ flexDirection: "row", gap: SPACING.sm }}>
              <Button
                title="Decline"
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
                title="Accept Job"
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
              <View style={{ flexDirection: "row", gap: SPACING.sm }}>
                {lc !== "PARTNER_ON_THE_WAY" && lc !== "PARTNER_ARRIVED" ? (
                  <Button
                    title="Mark On The Way"
                    variant="outline"
                    size="sm"
                    loading={actionBusy}
                    onPress={() => handleAdvanceStep("PARTNER_ON_THE_WAY")}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {lc !== "PARTNER_ARRIVED" ? (
                  <Button
                    title="Reached Doorstep"
                    variant="outline"
                    size="sm"
                    loading={actionBusy}
                    onPress={() => handleAdvanceStep("PARTNER_ARRIVED")}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
              <SlideToAction
                title="Slide to Start Job"
                subtitle="Sends 4-digit OTP to customer"
                loading={sendingOtp}
                onComplete={handleTriggerStartOtp}
                iconName="play"
              />
            </View>
          ) : isStarted ? (
            <SlideToAction
              title="Slide to Complete Job"
              subtitle="Upload completion photos & collect payment"
              onComplete={() => setPhotosModalVisible(true)}
              trackColor={COLORS.successDark}
              iconName="checkmark"
            />
          ) : isAwaitingPayment ? (
            <Button
              title={`Collect Payment (₹${customerPayable})`}
              variant="primary"
              size="lg"
              onPress={() => setPaymentModalVisible(true)}
              icon={<Ionicons name="card-outline" size={18} color="#FFFFFF" />}
            />
          ) : null}
        </View>
      ) : null}

      {/* Contextual Modals & Sheets */}
      <OtpInputModal
        visible={otpModalVisible}
        onClose={() => setOtpModalVisible(false)}
        onSubmit={handleVerifyStartOtp}
        onResendOtp={() => sendStartOtp(booking.id)}
        sendingOtp={sendingOtp}
        loading={verifyingOtp}
        serviceTitle={booking.serviceName}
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
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  emptyTitle: { ...TYPOGRAPHY.bodyBold, color: COLORS.textSecondary, marginTop: SPACING.sm },
  scrollContent: { padding: SPACING.md, paddingBottom: 150, gap: SPACING.md },
  heroCard: {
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
    marginBottom: SPACING.xs,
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
  serviceHeroTitle: { ...TYPOGRAPHY.h2, fontSize: 18, color: COLORS.text, marginTop: 4 },
  heroNumbers: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  heroNumCol: { flex: 1, alignItems: "center" },
  heroNumDivider: { width: 1, height: 28, backgroundColor: "#E08A4C" },
  heroNumLabel: { ...TYPOGRAPHY.small, fontSize: 11, color: COLORS.primaryDark, fontWeight: "600" },
  heroNumVal: { ...TYPOGRAPHY.h2, fontSize: 20, color: COLORS.text, marginTop: 2 },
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
  },
  changeTitle: { ...TYPOGRAPHY.small, fontWeight: "800", color: COLORS.primaryDark },
  changeSub: { ...TYPOGRAPHY.small, color: COLORS.text, marginTop: 3 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  sectionHeaderLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  customerName: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text },
  customerPhone: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 2 },
  quickContactRow: { flexDirection: "row", gap: 8 },
  contactCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: { height: 1, backgroundColor: COLORS.borderLight, marginVertical: SPACING.sm },
  addressRow: { flexDirection: "row", gap: 8, marginBottom: SPACING.sm },
  addressText: { ...TYPOGRAPHY.caption, color: COLORS.text, flex: 1, lineHeight: 19 },
  scheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    gap: 6,
  },
  scheduleText: { ...TYPOGRAPHY.small, fontWeight: "600", color: COLORS.text, flex: 1 },
  mapsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  mapsPillText: { fontSize: 11, fontWeight: "700", color: "#FFFFFF" },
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
  totalVal: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.primaryDark },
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
});
