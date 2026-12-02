import type { ExpoConfig } from "expo/config";

// Android only (no iOS). The API URL comes from EXPO_PUBLIC_API_URL at bundle
// time — see .env.example (local) and eas.json (builds).

// The EAS project this app belongs to. Set once with `eas init` (see docs/deploy.md):
// it prints the ID; paste it here. Not a secret. Over-the-air updates need it.
const EAS_PROJECT_ID: string = "";

const config: ExpoConfig = {
  name: "Kharcha",
  slug: "kharcha",
  scheme: "kharcha",
  version: "1.0.0",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  backgroundColor: "#121212",
  platforms: ["android"],
  // Over-the-air updates only reach builds with the same native layer: the
  // runtime version is a hash of it, so a native change needs a new APK.
  runtimeVersion: { policy: "fingerprint" },
  ...(EAS_PROJECT_ID
    ? {
        extra: { eas: { projectId: EAS_PROJECT_ID } },
        updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` },
      }
    : {}),
  android: {
    package: "app.kharcha",
    // Tokens live in the Keystore-backed secure store; never in Android backups.
    allowBackup: false,
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-font",
    "expo-local-authentication",
    ["expo-splash-screen", { backgroundColor: "#121212" }],
  ],
};

export default config;
