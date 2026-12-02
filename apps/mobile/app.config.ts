import type { ExpoConfig } from "expo/config";

// Android only (no iOS). The API URL comes from EXPO_PUBLIC_API_URL at bundle
// time — see .env.example.
const config: ExpoConfig = {
  name: "Kharcha",
  slug: "kharcha",
  scheme: "kharcha",
  version: "1.0.0",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  backgroundColor: "#121212",
  platforms: ["android"],
  // Over-the-air updates only reach builds with the same native layer.
  runtimeVersion: { policy: "fingerprint" },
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
