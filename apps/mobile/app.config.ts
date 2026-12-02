import type { ExpoConfig } from "expo/config";

// Android only (no iOS). The API URL comes from EXPO_PUBLIC_API_URL at bundle
// time — see .env.example (local) and eas.json (builds).

// The EAS project this app belongs to (from `eas init`, see docs/deploy.md).
// Not a secret. Builds and over-the-air updates need it.
const EAS_PROJECT_ID = "1396ff36-76c9-41b5-9a0a-9f5dbfa05b33";

const config: ExpoConfig = {
  name: "Kharcha",
  slug: "kharcha",
  owner: "soumak",
  scheme: "kharcha",
  version: "1.0.0",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  backgroundColor: "#121212",
  platforms: ["android"],
  // Rendered by apps/web/scripts/icons.mjs (pnpm --filter @kharcha/web icons).
  icon: "./assets/icon.png",
  // Over-the-air updates only reach builds with the same native layer: the
  // runtime version is a hash of it, so a native change needs a new APK.
  runtimeVersion: { policy: "fingerprint" },
  extra: { eas: { projectId: EAS_PROJECT_ID } },
  updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` },
  android: {
    package: "app.kharcha",
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      monochromeImage: "./assets/monochrome-icon.png",
      backgroundColor: "#121212",
    },
    // Tokens live in the Keystore-backed secure store; never in Android backups.
    allowBackup: false,
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-font",
    "expo-local-authentication",
    [
      "expo-splash-screen",
      { backgroundColor: "#121212", image: "./assets/splash-icon.png", imageWidth: 120 },
    ],
  ],
};

export default config;
