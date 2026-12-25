/**
 * The build-time settings of the cloud features (see .env.example). Every one
 * is optional: a build without them is the offline app, with no account UI.
 */
interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_MEASUREMENT_ID?: string;
  /** "1" points Auth and Firestore at the local Firebase Emulator Suite. */
  readonly VITE_FIREBASE_EMULATORS?: string;
  /** "1" shows "Continue with Apple" (once Apple sign-in is set up in Firebase: docs/ACCOUNTS.md). */
  readonly VITE_AUTH_APPLE?: string;
  /** "1" switches on guitarRot Plus (src/plus/); "demo" is a pretend store, in development only. */
  readonly VITE_PAYWALL?: string;
  /** RevenueCat's public keys; without the platform's one a phone build locks nothing. */
  readonly VITE_REVENUECAT_IOS_KEY?: string;
  readonly VITE_REVENUECAT_ANDROID_KEY?: string;
}
