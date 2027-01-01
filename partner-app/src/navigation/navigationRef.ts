import { createNavigationContainerRef } from "@react-navigation/native";

export const navigationRef = createNavigationContainerRef<any>();

const TAB_ROUTES: Record<string, string> = {
  home: "Dashboard",
  dashboard: "Dashboard",
  jobs: "Jobs",
  earnings: "Earnings",
  target: "Target",
  targets: "Target",
  profile: "Profile",
};

const ROOT_ROUTES: Record<string, string> = {
  calendar: "Calendar",
  alerts: "Alerts",
  jobdetail: "JobDetail",
  requestpayout: "RequestPayout",
  cashsettlement: "CashSettlement",
  banktransfers: "BankTransfers",
  banktransferdetail: "BankTransferDetail",
  monthlyearningsdetail: "MonthlyEarningsDetail",
  targetmetricdetail: "TargetMetricDetail",
  pastranks: "PastRanks",
  myhub: "MyHub",
  appsettings: "AppSettings",
  partnersupport: "PartnerSupport",
  legal: "Legal",
  partnerchat: "PartnerChat",
};

export function navigateToRoute(
  screen: string,
  params?: Record<string, any>,
  fallbackNavigation?: { navigate: (name: string, p?: any) => void },
) {
  const key = String(screen || "").trim().toLowerCase();
  const tabTarget = TAB_ROUTES[key];
  const rootTarget = ROOT_ROUTES[key];

  if (tabTarget) {
    if (navigationRef.isReady()) {
      try {
        navigationRef.navigate("MainTabs", { screen: tabTarget, params });
        return;
      } catch {
        // Fallback to local navigator when already inside tabs
      }
    }
    fallbackNavigation?.navigate(tabTarget, params);
    return;
  }

  const targetName = rootTarget || screen;
  if (navigationRef.isReady()) {
    try {
      navigationRef.navigate(targetName, params);
      return;
    } catch {
      // Fallback to provided navigator instance
    }
  }
  fallbackNavigation?.navigate(targetName, params);
}

export function navigateFromNotification(screen: string, params?: Record<string, any>) {
  navigateToRoute(screen, params);
}
