// Realistic dummy data for the dev user: ≈3 past cycles plus the current one,
// with budgets under / near / over their limits, mixed payment methods,
// no-spend days, an effective-dated limit change, an archived category and a
// soft-deleted entry. Deterministic: same `today` + `seed` → same rows.
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CYCLE_START_DAY,
  DEFAULT_TIMEZONE,
  NEAR_LIMIT_RATIO,
  addDays,
  cycleFor,
  diffDays,
  shiftCycle,
  type Budget,
  type Category,
  type LocalDate,
  type PaymentMethod,
  type Settings,
  type Transaction,
  type TxType,
} from "@kharcha/shared";

export interface DevData {
  settings: Settings;
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
}

export interface DevDataOptions {
  today: LocalDate;
  cycleStartDay?: number;
  /** Past cycles before the current one. */
  pastCycles?: number;
  seed?: number;
}

/** Ids are prefixed `dev_` so they can never collide with real rows. */
export const devId = (kind: string, key: string | number) => `${kind}_dev_${key}`;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FOOD = ["Lunch", "Chai & snacks", "Dinner out", "Swiggy", "Zomato", "Coffee", "Breakfast"];
const GROCERY = ["BigBasket", "Vegetables", "Zepto", "Kirana store", "Fruits", "Blinkit"];
const TRANSPORT = ["Metro", "Auto", "Uber", "Rapido", "Ola"];
const SHOPPING = ["Amazon", "Myntra", "Decathlon", "Flipkart", "Books"];
const FUN = ["Movie", "Concert", "Bowling", "Steam sale"];
const METHODS: PaymentMethod[] = ["upi", "upi", "upi", "upi", "card", "card", "cash", "bank"];

/** A dev-only category that was used in the past and then archived. */
const ARCHIVED = { key: "gym", name: "Gym membership", emoji: "🏋️" } as const;

export function generateDevData(opts: DevDataOptions): DevData {
  const startDay = opts.cycleStartDay ?? DEFAULT_CYCLE_START_DAY;
  const today = opts.today;
  const rand = mulberry32(opts.seed ?? 20261107);
  const between = (min: number, max: number) => Math.round(min + rand() * (max - min));
  const chance = (p: number) => rand() < p;
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)]!;
  /** Rupees → paise, rounded to a "human" amount. */
  const rupees = (min: number, max: number, step = 10) =>
    Math.round(between(min, max) / step) * step * 100;

  const current = cycleFor(today, startDay);
  const first = shiftCycle(current, -(opts.pastCycles ?? 3), startDay);
  const previous = shiftCycle(current, -1, startDay);

  const settings: Settings = {
    cycleStartDay: startDay,
    timezone: DEFAULT_TIMEZONE,
    autoLockSeconds: 60,
    hideAmountsDefault: false,
  };

  const categories: Category[] = DEFAULT_CATEGORIES.map((c, i) => ({
    id: devId("cat", c.key),
    name: c.name,
    kind: c.kind,
    nature: c.nature,
    emoji: c.emoji,
    sort: i,
    archivedAt: null,
  }));
  categories.push({
    id: devId("cat", ARCHIVED.key),
    name: ARCHIVED.name,
    kind: "expense",
    nature: "fixed",
    emoji: ARCHIVED.emoji,
    sort: categories.length,
    archivedAt: `${previous.end}T12:00:00.000Z`,
  });
  const cat = (key: string) => devId("cat", key);

  const transactions: Transaction[] = [];
  const add = (
    occurredOn: LocalDate,
    type: TxType,
    amountPaise: number,
    key: string,
    note: string,
    paymentMethod: PaymentMethod = pick(METHODS),
  ) => {
    // Entered at a plausible local (IST) time that day, stored as UTC.
    const hh = String(between(8, 22)).padStart(2, "0");
    const mm = String(between(0, 59)).padStart(2, "0");
    const ts = new Date(`${occurredOn}T${hh}:${mm}:00+05:30`).toISOString();
    const tx: Transaction = {
      id: devId("tx", String(transactions.length + 1).padStart(5, "0")),
      type,
      amountPaise,
      categoryId: cat(key),
      paymentMethod,
      note,
      occurredOn,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    transactions.push(tx);
    return tx;
  };

  for (let day = first.start; day <= today; day = addDays(day, 1)) {
    const cycle = cycleFor(day, startDay);
    const d = diffDays(cycle.start, day);
    const isPast = cycle.start < current.start;

    // Fixed money in and out, early in each cycle.
    if (d === 0) add(day, "income", 85_000_00, "salary", "Salary", "bank");
    if (d === 1) add(day, "expense", 22_000_00, "rent", "Rent", "bank");
    if (d === 3) add(day, "expense", rupees(2100, 2900), "bills", "Electricity + internet", "upi");
    if (d === 4) add(day, "expense", 649_00, "subscriptions", "Spotify + iCloud", "card");
    if (d === 5) add(day, "expense", 1_198_00, "mobile", "Jio + broadband", "upi");
    if (d === 2 && isPast) add(day, "expense", 1_500_00, ARCHIVED.key, "Gym (monthly)", "card");
    if (d === 10 && chance(0.7))
      add(day, "expense", rupees(1500, 2500, 100), "fuel", "Petrol", "card");
    if (d === 16 && chance(0.6))
      add(day, "income", rupees(6000, 18000, 500), "freelance", "Logo project", "bank");

    // Investing: SIPs right after payday, PPF/NPS, the odd stock or gold buy.
    if (d === 1) add(day, "investment", 10_000_00, "mutual-funds", "Nifty 50 index SIP", "bank");
    if (d === 1) add(day, "investment", 5_000_00, "mutual-funds", "Flexi cap SIP", "bank");
    if (d === 2) add(day, "investment", 3_000_00, "ppf", "PPF", "bank");
    if (d === 2) add(day, "investment", 2_000_00, "nps", "NPS Tier 1", "bank");
    if (d === 14 && chance(0.6))
      add(day, "investment", rupees(2000, 9000, 500), "stocks", "Stocks", "bank");
    if (d === 20 && chance(0.3))
      add(day, "investment", rupees(2000, 5000, 500), "gold", "Digital gold", "upi");

    // Some no-spend days (never the fixed-cost days at the start).
    if (d > 5 && chance(0.14)) continue;

    if (chance(0.75)) add(day, "expense", rupees(120, 650), "food", pick(FOOD));
    if (chance(0.25)) add(day, "expense", rupees(400, 1400), "food", pick(FOOD));
    if (chance(0.3)) add(day, "expense", rupees(350, 2200), "groceries", pick(GROCERY));
    if (chance(0.55)) add(day, "expense", rupees(40, 380), "transport", pick(TRANSPORT));
    if (chance(0.06)) add(day, "expense", rupees(300, 1500), "entertainment", pick(FUN));
    if (chance(0.04)) add(day, "expense", rupees(200, 1800), "health", "Pharmacy");
    if (chance(0.03)) add(day, "expense", rupees(250, 900), "personal", "Haircut");
    // Shopping only in past cycles; the current one gets a deliberate overspend below.
    if (isPast && chance(0.09))
      add(day, "expense", rupees(800, 4200, 50), "shopping", pick(SHOPPING), "card");
  }

  // Limits. Food changed last cycle (effective-dated history); the rest have
  // been the same since the first cycle.
  const limits: [key: string | null, paise: number, from: LocalDate][] = [
    [null, 60_000_00, first.start],
    ["food", 8_000_00, first.start],
    ["food", 9_000_00, previous.start],
    ["groceries", 12_000_00, first.start],
    ["transport", 4_000_00, first.start],
    ["shopping", 5_000_00, first.start],
    ["entertainment", 2_500_00, first.start],
    ["bills", 3_000_00, first.start],
  ];

  // Current cycle, guaranteed: shopping over its limit…
  add(current.start, "expense", 5_899_00, "shopping", "Running shoes", "card");
  // …and food near it (≥ 85 %, ≤ 100 %), topping up or raising the limit as needed.
  const inCurrent = (t: Transaction) => t.occurredOn >= current.start && t.occurredOn <= today;
  const foodNow = () =>
    transactions
      .filter((t) => t.categoryId === cat("food") && inCurrent(t))
      .reduce((s, t) => s + t.amountPaise, 0);
  const foodLimit = 9_000_00;
  const target = Math.round(foodLimit * 0.9);
  if (foodNow() < foodLimit * NEAR_LIMIT_RATIO) {
    add(today, "expense", Math.ceil((target - foodNow()) / 100) * 100, "food", "Team dinner");
  } else if (foodNow() > foodLimit) {
    const raised = Math.ceil(foodNow() / 0.9 / 500_00) * 500_00;
    limits.push(["food", raised, current.start]);
  }

  // One entry deleted a moment ago (what Undo restores; purged after 30 days).
  const deleted = add(today, "expense", 250_00, "food", "Duplicate chai", "cash");
  deleted.deletedAt = `${today}T06:00:00.000Z`;

  const budgets: Budget[] = limits.map(([key, amountPaise, from]) => ({
    id: devId("bd", `${key ?? "cap"}_${from}`),
    categoryId: key == null ? null : cat(key),
    amountPaise,
    effectiveFromCycle: from,
  }));

  return { settings, categories, transactions, budgets };
}
