"use client";

import type { ReactNode } from "react";
import { CartProvider } from "@/context/cart-context";
import { CatalogProvider } from "@/context/catalog-context";
import { GuestBrowseProvider } from "@/context/guest-browse-context";
import { LocationProvider } from "@/context/location-context";
import { ServiceModalProvider } from "@/context/service-modal-context";
import { AppSettingsProvider } from "@/context/app-settings-context";
import { NotificationProvider } from "@/context/notification-context";
import { NotificationLiveToast } from "@/components/header/header-notifications";

import { CapacitorProvider } from "@/components/capacitor-provider";
import { CompleteProfileGate } from "@/components/auth/complete-profile-gate";
import { OfflineStatusBanner } from "@/components/offline-status-banner";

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
                    <CompleteProfileGate />
                    <OfflineStatusBanner />
                    <NotificationLiveToast />
                    {children}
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
