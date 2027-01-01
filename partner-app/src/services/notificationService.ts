import * as Notifications from "expo-notifications";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform, Vibration } from "react-native";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { doc, updateDoc, arrayUnion, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const BOOKING_ALERT_ASSET = require("../../assets/sounds/booking.mp3");
const INCOMING_RING_MAX_MS = 40_000;
const INCOMING_RING_REPEAT_PAUSE_MS = 1_000;

let activeRingPlayer: AudioPlayer | null = null;
let activeRingSub: { remove: () => void } | null = null;
let activeRingReplayTimer: ReturnType<typeof setTimeout> | null = null;
let activeRingTimeout: ReturnType<typeof setTimeout> | null = null;
let activeRingSessionId = 0;

export const NEW_BOOKING_CHANNEL_ID = "incoming-booking-v2";
export const UPDATES_CHANNEL_ID = "booking-updates";

const IS_EXPO_GO =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

try {
  if (!IS_EXPO_GO) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  }
} catch (err) {
  console.warn("Notifications handler skipped (Expo Go / unsupported runtime):", err);
}

const recentlyAlertedKeys = new Map<string, number>();
const DEDUPE_WINDOW_MS = 45_000;
let channelSetupPromise: Promise<void> | null = null;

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

async function safeSetChannel(
  channelId: string,
  primaryConfig: Notifications.NotificationChannelInput,
  fallbackConfig?: Notifications.NotificationChannelInput,
): Promise<void> {
  try {
    await Notifications.setNotificationChannelAsync(channelId, primaryConfig);
    return;
  } catch {
    /* retry with minimal options */
  }
  if (fallbackConfig) {
    try {
      await Notifications.setNotificationChannelAsync(channelId, fallbackConfig);
      return;
    } catch (err) {
      console.warn(`Notification channel setup skipped for ${channelId}:`, err);
    }
  }
}

export async function configureNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android" || IS_EXPO_GO) return;
  if (channelSetupPromise) return channelSetupPromise;

  channelSetupPromise = (async () => {
    await safeSetChannel(
      NEW_BOOKING_CHANNEL_ID,
      {
        name: "Urgent Job Requests",
        description: "Loud high-priority alerts for incoming customer bookings",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500, 250, 700],
        lightColor: "#C45508",
        sound: "booking_alert.mp3",
        enableVibrate: true,
        enableLights: true,
        bypassDnd: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      },
      {
        name: "Urgent Job Requests",
        importance: Notifications.AndroidImportance.MAX,
        enableVibrate: true,
      },
    );

    await safeSetChannel(
      UPDATES_CHANNEL_ID,
      {
        name: "Job & Payout Updates",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 200, 250],
        lightColor: "#C45508",
        sound: "default",
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      },
      {
        name: "Job & Payout Updates",
        importance: Notifications.AndroidImportance.HIGH,
      },
    );
  })().finally(() => {
    channelSetupPromise = null;
  });

  return channelSetupPromise;
}

export async function registerForPushNotificationsAsync(
  partnerId: string,
): Promise<string | null> {
  let token: string | null = null;

  try {
    await configureNotificationChannels();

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

    const isAndroidExpoGo =
      Platform.OS === "android" &&
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
    if (isAndroidExpoGo) {
      // Remote push tokens are unsupported in Android Expo Go since SDK 53; use dev/prod build for remote FCM/Expo push
      return null;
    }

    let nativeFcmToken: string | null = null;
    let expoToken: string | null = null;
    if (Platform.OS !== "web") {
      const deviceToken = await Notifications.getDevicePushTokenAsync().catch((err) => {
        console.warn("[partner-push] getDevicePushTokenAsync failed:", err?.message || err);
        return null;
      });
      nativeFcmToken = deviceToken?.data ? String(deviceToken.data).trim() : null;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const projectId: string =
        require("../../app.json")?.expo?.extra?.eas?.projectId ||
        "6f39e4d9-bbb2-4148-a7c0-f797073c4049";
      const tokenResponse = await Notifications.getExpoPushTokenAsync({ projectId });
      expoToken = tokenResponse?.data ? String(tokenResponse.data).trim() : null;
    } catch (err: any) {
      console.warn("[partner-push] getExpoPushTokenAsync failed:", err?.message || err);
    }
    token = nativeFcmToken || expoToken;
    try {
      const { PartnerApi } = await import("./apiClient");
      if (nativeFcmToken) {
        await PartnerApi.registerPushToken({
          token: nativeFcmToken,
          tokenType: "fcm",
          platform: Platform.OS,
        }).catch(() => undefined);
      }
      if (expoToken) {
        await PartnerApi.registerPushToken({
          token: expoToken,
          tokenType: "expo",
          platform: Platform.OS,
        }).catch(() => undefined);
      }
    } catch {
      // ignore if offline or unauthenticated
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

export function startIncomingJobRing(maxDurationMs: number = INCOMING_RING_MAX_MS): void {
  stopIncomingJobRing();
  const sessionId = ++activeRingSessionId;
  startIncomingJobVibration();

  if (Platform.OS !== "web") {
    void (async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: "duckOthers",
        });
      } catch {
        /* continue even if audio mode adjustment is unsupported */
      }

      if (sessionId !== activeRingSessionId) return;

      try {
        const player = createAudioPlayer(BOOKING_ALERT_ASSET);
        player.loop = false;
        player.volume = 1.0;
        activeRingPlayer = player;

        const sub = player.addListener("playbackStatusUpdate", (status) => {
          if (sessionId !== activeRingSessionId) return;
          if (status.didJustFinish) {
            if (activeRingReplayTimer) clearTimeout(activeRingReplayTimer);
            activeRingReplayTimer = setTimeout(() => {
              if (sessionId !== activeRingSessionId || activeRingPlayer !== player) return;
              try {
                void player.seekTo(0).then(() => {
                  if (sessionId === activeRingSessionId && activeRingPlayer === player) {
                    player.play();
                  }
                });
              } catch {
                /* ignore if player already unloaded */
              }
            }, INCOMING_RING_REPEAT_PAUSE_MS);
          }
        });
        activeRingSub = sub;
        player.play();
      } catch (err) {
        console.warn("[partner-ring] Audio playback unavailable:", err);
      }
    })();
  }

  activeRingTimeout = setTimeout(() => {
    if (sessionId === activeRingSessionId) {
      stopIncomingJobRing();
    }
  }, maxDurationMs);
}

export function stopIncomingJobRing(): void {
  activeRingSessionId += 1;
  if (activeRingReplayTimer) {
    clearTimeout(activeRingReplayTimer);
    activeRingReplayTimer = null;
  }
  if (activeRingTimeout) {
    clearTimeout(activeRingTimeout);
    activeRingTimeout = null;
  }
  stopIncomingJobVibration();
  if (activeRingSub) {
    try {
      activeRingSub.remove();
    } catch {
      /* ignore */
    }
    activeRingSub = null;
  }
  if (activeRingPlayer) {
    const player = activeRingPlayer;
    activeRingPlayer = null;
    try {
      player.pause();
    } catch {
      /* ignore */
    }
    try {
      player.remove();
    } catch {
      /* ignore */
    }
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
    stopIncomingJobRing();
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
