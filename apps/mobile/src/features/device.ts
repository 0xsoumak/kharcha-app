import * as Device from "expo-device";

/** What the API is told about this phone on sign-in ("Pixel 8" in Settings → Trusted devices). */
export const thisDevice = () => ({
  platform: "android" as const,
  deviceName: (Device.modelName ?? "Android phone").slice(0, 60),
});
