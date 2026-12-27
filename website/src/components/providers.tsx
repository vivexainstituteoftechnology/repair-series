"use client";

import type { ReactNode } from "react";
import { CapacitorProvider } from "@/components/capacitor-provider";
import { MobileAuthGate } from "@/components/mobile-auth-gate";
import { CartProvider } from "@/context/cart-context";
import { CatalogProvider } from "@/context/catalog-context";
import { GuestBrowseProvider } from "@/context/guest-browse-context";
import { LocationProvider } from "@/context/location-context";
import { ServiceModalProvider } from "@/context/service-modal-context";
import { AppSettingsProvider } from "@/context/app-settings-context";
import { NotificationProvider } from "@/context/notification-context";
import { NotificationLiveToast } from "@/components/header/header-notifications";
import { CompleteProfileGate } from "@/components/auth/complete-profile-gate";
import { OfflineStatusBanner } from "@/components/offline-status-banner";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { DynamicFavicon } from "@/components/ui/dynamic-favicon";
import { LiveStartOtpModal } from "@/components/booking/live-start-otp-modal";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <CapacitorProvider>
      <AppSettingsProvider>
        <LocationProvider>
          <CatalogProvider>
            <CartProvider>
              <ServiceModalProvider>
                <GuestBrowseProvider>
                  <NotificationProvider>
                    <DynamicFavicon />
                    <ServiceWorkerRegister />
                    <CompleteProfileGate />
                    <OfflineStatusBanner />
                    <NotificationLiveToast />
                    <LiveStartOtpModal />
                    <MobileAuthGate>{children}</MobileAuthGate>
                  </NotificationProvider>
                </GuestBrowseProvider>
              </ServiceModalProvider>
            </CartProvider>
          </CatalogProvider>
        </LocationProvider>
      </AppSettingsProvider>
    </CapacitorProvider>
  );
}
