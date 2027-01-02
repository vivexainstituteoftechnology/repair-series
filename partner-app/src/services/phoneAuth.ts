import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";

interface NativeAuthModule {
  signInWithPhoneNumber: (phoneNumber: string) => Promise<{
    confirm: (code: string) => Promise<{
      user: {
        uid: string;
        phoneNumber: string | null;
        getIdToken: (forceRefresh?: boolean) => Promise<string>;
      } | null;
    } | null>;
  }>;
}

export interface NativePhoneConfirmation {
  confirm: (code: string) => Promise<{ idToken: string; uid: string; phoneNumber: string }>;
}

function getNativeAuthClient(): NativeAuthModule {
  if (Platform.OS === "web") {
    throw new Error("Native Phone OTP requires the Repair Series Partner Android/iOS app.");
  }
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    throw new Error(
      "Phone SMS OTP requires a native/EAS build of the Partner App (not supported inside Expo Go). Run: eas build --platform android --profile preview",
    );
  }

  let rnfbAuthMod: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    rnfbAuthMod = require("@react-native-firebase/auth");
  } catch (err: any) {
    throw new Error(
      err?.message
        ? `Phone SMS OTP module failed to load: ${err.message}`
        : "Phone SMS OTP module is not available in this build. Please install the latest EAS/native Partner App APK.",
    );
  }

  // @react-native-firebase/auth v27+ exposes the modular API (`getAuth` + `signInWithPhoneNumber`)
  if (
    typeof rnfbAuthMod?.getAuth === "function" &&
    typeof rnfbAuthMod?.signInWithPhoneNumber === "function"
  ) {
    const authInstance = rnfbAuthMod.getAuth();
    return {
      signInWithPhoneNumber: (phoneNumber: string) =>
        rnfbAuthMod.signInWithPhoneNumber(authInstance, phoneNumber),
    };
  }

  // Legacy namespaced fallback (RNFB < v27)
  if (typeof rnfbAuthMod?.default === "function") {
    return rnfbAuthMod.default() as NativeAuthModule;
  }

  throw new Error(
    "Phone SMS OTP API could not be initialized. Please update and rebuild the Partner App.",
  );
}

export function formatIndianDisplayPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return raw;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export async function sendNativePhoneOtp(rawPhone: string): Promise<NativePhoneConfirmation> {
  const digits = rawPhone.replace(/\D/g, "").slice(-10);
  if (digits.length !== 10 || !/^[6-9]/.test(digits)) {
    throw new Error("Enter a valid 10-digit Indian mobile number.");
  }
  const e164 = `+91${digits}`;
  const nativeAuth = getNativeAuthClient();
  const confirmation = await nativeAuth.signInWithPhoneNumber(e164);

  return {
    confirm: async (code: string) => {
      const cleanCode = code.replace(/\D/g, "");
      if (cleanCode.length !== 6) {
        throw new Error("Enter the 6-digit SMS verification code.");
      }
      const cred = await confirmation.confirm(cleanCode);
      const user = cred?.user;
      if (!user) {
        throw new Error("Phone verification failed. Please request a new OTP.");
      }
      const idToken = await user.getIdToken(true);
      return {
        idToken,
        uid: user.uid,
        phoneNumber: user.phoneNumber || e164,
      };
    },
  };
}
