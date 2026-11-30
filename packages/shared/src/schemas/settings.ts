import { z } from "zod";
import { AUTO_LOCK_OPTIONS } from "../constants";
import { isValidCycleStartDay } from "../cycle";
import { nonEmpty } from "./common";

export const cycleStartDaySchema = z
  .int()
  .refine(isValidCycleStartDay, { error: "Pick a day between 1 and 31." });

export const autoLockSecondsSchema = z
  .int()
  .refine((s) => (AUTO_LOCK_OPTIONS as readonly number[]).includes(s), {
    error: "Pick one of the auto-lock options.",
  });

/** IANA timezone name the runtime knows, e.g. `Asia/Kolkata`. */
export const timezoneSchema = z.string().refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  },
  { error: "Unknown timezone." },
);

export const settingsSchema = z.object({
  cycleStartDay: cycleStartDaySchema,
  timezone: timezoneSchema,
  /** Android app re-locks after this long in the background. */
  autoLockSeconds: autoLockSecondsSchema,
  /** Starting value of "hide amounts" on a new device (each device then keeps its own). */
  hideAmountsDefault: z.boolean(),
});

/** PATCH /settings. Timezone stays Asia/Kolkata for now, so it isn't editable. */
export const settingsPatchSchema = z
  .object({
    cycleStartDay: cycleStartDaySchema.optional(),
    autoLockSeconds: autoLockSecondsSchema.optional(),
    hideAmountsDefault: z.boolean().optional(),
  })
  .refine(nonEmpty, { error: "Nothing to change." });

export type SettingsPatch = z.input<typeof settingsPatchSchema>;
