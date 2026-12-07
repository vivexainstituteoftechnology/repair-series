import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateKycSubmission } from "./kyc";
import { isPartnerAssignable, techMatchesCategory } from "@/lib/booking/slot-allocation";
import { financeFromBooking } from "@/lib/server/finance/fromBooking";
import { computePaymentWalletAmounts } from "@/lib/payments/partnerWallet";
import { buildPublicImageKey } from "@/lib/storage/keys";
import { authorizeUpload, metaFromForm } from "@/lib/storage/kinds";

describe("Partner KYC & dispatch eligibility", () => {
  it("validates complete KYC payload and rejects incomplete Aadhaar/PAN", () => {
    const valid = validateKycSubmission({
      personal: {
        legalName: "Ramesh Kumar",
        phone: "9876543210",
        email: "ramesh@example.com",
        dob: "12/05/1992",
        profileImageUrl: "https://res.cloudinary.com/demo/image/upload/p.jpg",
      },
      address: {
        houseNumber: "42B",
        street: "Sector 48",
        city: "Gurugram",
        state: "Haryana",
        pincode: "122018",
        fullAddress: "42B Sector 48 Gurugram",
        latitude: 28.42,
        longitude: 77.04,
      },
      identity: {
        aadhaarNumber: "123456789012",
        aadhaarFrontUrl: "https://res.cloudinary.com/demo/image/upload/af.jpg",
        aadhaarBackUrl: "https://res.cloudinary.com/demo/image/upload/ab.jpg",
        panNumber: "ABCDE1234F",
        panCardUrl: "https://res.cloudinary.com/demo/image/upload/pan.jpg",
      },
      bank: {
        accountHolderName: "Ramesh Kumar",
        accountNumber: "123456789012",
        ifscCode: "HDFC0001234",
        bankName: "HDFC Bank",
        chequeOrPassbookUrl: "https://res.cloudinary.com/demo/image/upload/chq.jpg",
      },
      professional: {
        categoryId: "ac-repair",
        categoryIds: ["ac-repair"],
        experienceYears: "3-5 Years",
        experienceDetails: "Split & Window AC specialist",
        skills: "AC gas refill, PCB repair",
      },
      declarationsAccepted: true,
      termsAccepted: true,
      consentAccepted: true,
    });
    assert.equal(valid.isValid, true);

    const invalid = validateKycSubmission({
      personal: {
        legalName: "R",
        phone: "123",
        email: "bad-email",
        dob: "",
        profileImageUrl: "",
      },
    });
    assert.equal(invalid.isValid, false);
    assert.ok(invalid.errors.length >= 4);
  });

  it("blocks incomplete, pending, under_review, rejected, and suspended partners from assignment", () => {
    assert.equal(isPartnerAssignable({ id: "t1", verificationStatus: "pending", kyc: { status: "pending" } }), false);
    assert.equal(isPartnerAssignable({ id: "t2", verificationStatus: "pending", kyc: { status: "under_review" } }), false);
    assert.equal(isPartnerAssignable({ id: "t3", verificationStatus: "pending", kyc: { status: "incomplete" } }), false);
    assert.equal(isPartnerAssignable({ id: "t4", verificationStatus: "rejected", kyc: { status: "rejected" } }), false);
    assert.equal(isPartnerAssignable({ id: "t5", verificationStatus: "approved", suspended: true, kyc: { status: "approved" } }), false);
    assert.equal(
      isPartnerAssignable({
        id: "t6",
        verificationStatus: "approved",
        accountStatus: "active",
        kyc: { status: "approved" },
      }),
      true,
    );
  });

  it("matches assigned partner category IDs cleanly", () => {
    assert.equal(techMatchesCategory({ categoryIds: ["ac-repair", "chimney"] }, "chimney"), true);
    assert.equal(techMatchesCategory({ categoryIds: ["ac-repair"] }, "chimney"), false);
  });
});

describe("Separate commission rates & Cash vs QR wallet math", () => {
  it("applies distinct commission percentages for main services and spare parts", () => {
    const fin = financeFromBooking({
      booking: {
        financeFormulaVersion: "v2",
        servicePrice: 1000,
        spareParts: [{ title: "Compressor Capacitor", quantity: 1, unitPrice: 2000, lineTotal: 2000 }],
      },
      settingsGeneral: {
        platformCommissionPercent: 30,
        addonFeePercent: 20,
        sparePartCommissionPercent: 15,
        customerPlatformFeeType: "fixed",
        customerPlatformFeeValue: 0,
        gstEnabled: false,
      },
    });

    assert.equal(fin.platformFeeAmount, 300);
    assert.equal(fin.sparePartFeeAmount, 300);
    assert.equal(fin.technicianServiceEarning, 700);
    assert.equal(fin.technicianSpareEarning, 1700);
    assert.equal(fin.technicianFinalEarning, 2400);
  });

  it("computes Cash (-300) and Online QR (+1400) net wallet balance (+1100)", () => {
    const cashBooking = {
      financeFormulaVersion: "v2",
      servicePrice: 1000,
      quotedFinalAmount: 1000,
      payment: { amount: 1000 },
      platformCommissionPercent: 30,
      customerPlatformFeeValue: 0,
    };
    const qrBooking = {
      financeFormulaVersion: "v2",
      servicePrice: 2000,
      quotedFinalAmount: 2000,
      payment: { amount: 2000 },
      platformCommissionPercent: 30,
      customerPlatformFeeValue: 0,
    };

    const cashWallet = computePaymentWalletAmounts(cashBooking);
    const qrWallet = computePaymentWalletAmounts(qrBooking);

    assert.equal(cashWallet.companySharePaise, 30000);
    assert.equal(qrWallet.partnerEarningPaise, 140000);
    const netBalancePaise = -cashWallet.companySharePaise + qrWallet.partnerEarningPaise;
    assert.equal(netBalancePaise, 110000);
  });

  it("builds settlement proof storage key cleanly", () => {
    const key = buildPublicImageKey({
      kind: "settlement-proof",
      ownerId: "partner_123",
    });
    assert.match(key, /^repair-series\/settlements\/partner_123\/proof-[a-z0-9]+$/);
  });

  it("sanitizes multipart form metadata and authorizes onboarding KYC uploads", async () => {
    const fd = new FormData();
    fd.append("kind", "kyc");
    fd.append("ownerId", "undefined");
    fd.append("side", "aadhaar-front");
    fd.append("bookingId", "null");

    const caller = { uid: "new_partner_uid", role: "customer" as const };
    const meta = metaFromForm(fd, caller);

    assert.equal(meta.ownerId, "new_partner_uid");
    assert.equal(meta.side, "aadhaar-front");
    assert.equal(meta.bookingId, undefined);

    await authorizeUpload(caller, meta);
  });
});
