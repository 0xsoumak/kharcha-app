// The user's settings row, with defaults for anything missing, and "today"
// in their timezone — what every cycle calculation starts from.
import { settings, type Db } from "@kharcha/db";
import {
  DEFAULT_AUTO_LOCK_SECONDS,
  DEFAULT_CYCLE_START_DAY,
  DEFAULT_TIMEZONE,
  toLocalDate,
  type LocalDate,
  type Settings,
} from "@kharcha/shared";
import { eq } from "drizzle-orm";

export const DEFAULT_SETTINGS: Settings = {
  cycleStartDay: DEFAULT_CYCLE_START_DAY,
  timezone: DEFAULT_TIMEZONE,
  autoLockSeconds: DEFAULT_AUTO_LOCK_SECONDS,
  hideAmountsDefault: false,
};

export async function loadSettings(db: Db, userId: string): Promise<Settings> {
  const s = await db.select().from(settings).where(eq(settings.userId, userId)).get();
  if (!s) return { ...DEFAULT_SETTINGS };
  return {
    cycleStartDay: s.cycleStartDay,
    timezone: s.timezone,
    autoLockSeconds: s.autoLockSeconds,
    hideAmountsDefault: s.hideAmountsDefault,
  };
}

export const localToday = (now: number, s: Pick<Settings, "timezone">): LocalDate =>
  toLocalDate(new Date(now), s.timezone);
