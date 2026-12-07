import * as Notifications from "expo-notifications";
import { Platform, Vibration } from "react-native";
import { doc, updateDoc, arrayUnion, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

export const NEW_BOOKING_CHANNEL_ID = "new-booking-v2";
export const UPDATES_CHANNEL_ID = "booking-updates";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

const recentlyAlertedKeys = new Map<string, number>();
const DEDUPE_WINDOW_MS = 45_000;

export function shouldDedupeJobAlert(bookingId: string, eventType = "booking_assigned"): boolean {
  const key = `${bookingId}:${eventType}`;
  const now = Date.now();
  const prev = recentlyAlertedKeys.get(key);
  if (prev && now - prev < DEDUPE_WINDOW_MS) {
    return true;
  }
  recentlyAlertedKeys.set(key, now);
  return false;
}

export async function configureNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync(NEW_BOOKING_CHANNEL_ID, {
    name: "Urgent Job Requests",
    description: "Loud high-priority alerts for incoming customer bookings",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 500, 250, 500, 250, 700],
    lightColor: "#C45508",
    sound: "booking_alert.wav",
    enableVibrate: true,
    enableLights: true,
    bypassDnd: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  }).catch(async () => {
    await Notifications.setNotificationChannelAsync(NEW_BOOKING_CHANNEL_ID, {
      name: "Urgent Job Requests",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 500, 250, 500, 250, 700],
      lightColor: "#C45508",
      sound: "default",
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  });

  await Notifications.setNotificationChannelAsync(UPDATES_CHANNEL_ID, {
    name: "Job & Payout Updates",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 200, 250],
    lightColor: "#C45508",
    sound: "default",
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function registerForPushNotificationsAsync(
  partnerId: string,
): Promise<string | null> {
  let token: string | null = null;

  await configureNotificationChannels();

  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
          allowCriticalAlerts: true,
        },
      });
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      console.warn("Notification permission not granted for partner app.");
      return null;
    }

    try {
      const tokenResponse = await Notifications.getExpoPushTokenAsync();
      token = tokenResponse.data;
    } catch {
      if (Platform.OS !== "web") {
        const deviceToken = await Notifications.getDevicePushTokenAsync().catch(() => null);
        token = deviceToken?.data ? String(deviceToken.data) : null;
      }
    }

    if (token && partnerId) {
      const ref = doc(db, "technicians", partnerId);
      await updateDoc(ref, {
        fcmTokens: arrayUnion(token),
        ...(token.startsWith("ExponentPushToken") ? { expoPushToken: token } : {}),
        devicePushToken: token,
        devicePushType: token.startsWith("ExponentPushToken") ? "expo" : "fcm",
        notificationsEnabled: true,
        pushRegisteredAt: serverTimestamp(),
      }).catch((err) => {
        console.warn("Failed saving push token to Firestore:", err);
      });
    }
  } catch (err) {
    console.warn("Notification setup warning:", err);
  }

  return token;
}

export function startIncomingJobVibration(): void {
  try {
    if (Platform.OS === "android") {
      Vibration.vibrate([200, 600, 350, 600, 450], true);
    } else {
      Vibration.vibrate([400, 500], true);
    }
  } catch {
    /* ignore */
  }
}

export function stopIncomingJobVibration(): void {
  try {
    Vibration.cancel();
  } catch {
    /* ignore */
  }
}

export function setupNotificationListeners(options: {
  onIncomingBooking?: (bookingId: string, data: Record<string, any>) => void;
  onNavigateToBooking?: (bookingId: string, data: Record<string, any>) => void;
  onNotificationReceived?: (notification: Notifications.Notification) => void;
}) {
  const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
    options.onNotificationReceived?.(notification);
    const data = (notification.request.content.data || {}) as Record<string, any>;
    const bookingId = String(data.bookingId || "").trim();
    const type = String(data.type || "").toLowerCase();
    if (
      bookingId &&
      (type === "booking_assigned" ||
        type === "new_booking" ||
        type === "assigned" ||
        type === "created")
    ) {
      if (!shouldDedupeJobAlert(bookingId, type)) {
        options.onIncomingBooking?.(bookingId, data);
      }
    }
  });

  const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = (response.notification.request.content.data || {}) as Record<string, any>;
    const bookingId = String(data.bookingId || "").trim();
    stopIncomingJobVibration();
    if (bookingId) {
      options.onNavigateToBooking?.(bookingId, data);
    }
  });

  // Handle cold-start tap from killed state
  Notifications.getLastNotificationResponseAsync()
    .then((last) => {
      if (!last) return;
      const data = (last.notification.request.content.data || {}) as Record<string, any>;
      const bookingId = String(data.bookingId || "").trim();
      if (bookingId) {
        setTimeout(() => {
          options.onNavigateToBooking?.(bookingId, data);
        }, 500);
      }
    })
    .catch(() => {});

  return () => {
    receivedSub.remove();
    responseSub.remove();
    stopIncomingJobVibration();
  };
}
