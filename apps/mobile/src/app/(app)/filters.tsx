// Activity's filters on a screen of their own: sections down the left, the
// chosen section's options on the right, and "Show N entries" to apply.
// Nothing changes on the list until Apply; closing throws the changes away.
import { useCategories, useMe, useTransactionList } from "@kharcha/api-client/react";
import {
  MIN_AMOUNT_STEPS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  RANGE_PRESETS,
  TX_TYPES,
  TX_TYPE_NOUNS,
  categoryKindFor,
  formatLongDate,
  formatPaise,
  makeLocalDate,
  parseLocalDate,
  presetDates,
  DEFAULT_CYCLE_START_DAY,
  type Category,
  type LocalDate,
} from "@kharcha/shared";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  NO_FILTERS,
  activitySearch,
  setActivityFilters,
  toQuery,
  useActivityFilters,
  type ActivityFilters,
} from "../../lib/activity-filters";
import { today as getToday } from "../../lib/api";
import { useColors } from "../../lib/prefs";
import { Button, IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { T } from "../../ui/Text";

type Section = "when" | "type" | "category" | "method" | "amount";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "when", label: "When" },
  { id: "type", label: "Type" },
  { id: "category", label: "Category" },
  { id: "method", label: "Paid with" },
  { id: "amount", label: "Amount" },
];

const KIND_GROUPS = [
  ["expense", "Spending"],
  ["income", "Income"],
  ["investment", "Investing"],
] as const;

const close = () => (router.canGoBack() ? router.back() : router.replace("/activity"));

export default function FiltersScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const applied = useActivityFilters();
  const [draft, setDraft] = useState<ActivityFilters>(applied);
  const [section, setSection] = useState<Section>("when");
  const set = (patch: Partial<ActivityFilters>) => setDraft((d) => ({ ...d, ...patch }));

  const me = useMe();
  const startDay = me.data?.settings.cycleStartDay ?? DEFAULT_CYCLE_START_DAY;
  const today = getToday();
  const categories = useCategories();
  // The live count: the first page of what Apply would show.
  const preview = useTransactionList(toQuery(draft, activitySearch(), today, startDay));
  const count = preview.data?.pages[0]?.totals.count;

  const isSet: Record<Section, boolean> = {
    when: draft.range.preset !== "cycle",
    type: !!draft.type,
    category: !!draft.categoryId,
    method: !!draft.method,
    amount: !!draft.minRupees,
  };
  const anySet = Object.values(isSet).some(Boolean);

  function apply() {
    setActivityFilters(draft);
    close();
  }

  /* ---- Custom range: Android's date picker, From then To. ---- */
  const span =
    draft.range.preset === "custom"
      ? draft.range
      : (presetDates(draft.range.preset, today, startDay) ?? { from: today, to: today });

  function pickDay(value: LocalDate, onPick: (d: LocalDate) => void, min?: LocalDate) {
    const { y, m, d } = parseLocalDate(value);
    const asDate = (x: LocalDate) => {
      const p = parseLocalDate(x);
      return new Date(p.y, p.m - 1, p.d);
    };
    DateTimePickerAndroid.open({
      value: new Date(y, m - 1, d),
      mode: "date",
      maximumDate: asDate(today),
      ...(min && { minimumDate: asDate(min) }),
      onChange: (e, date) => {
        if (e.type !== "set" || !date) return;
        onPick(makeLocalDate(date.getFullYear(), date.getMonth() + 1, date.getDate()));
      },
    });
  }

  const setCustom = (from: LocalDate, to: LocalDate) =>
    set({ range: { preset: "custom", from: from <= to ? from : to, to: from <= to ? to : from } });

  function pickFrom(thenTo: boolean) {
    pickDay(span.from, (from) => {
      setCustom(from, span.to < from ? from : span.to);
      if (thenTo) setTimeout(() => pickTo(from), 0);
    });
  }
  function pickTo(from = span.from) {
    pickDay(span.to < from ? from : span.to, (to) => setCustom(from, to), from);
  }

  /* ---- Categories: grouped by kind, only the chosen type's when a type is set. ---- */
  const groups = KIND_GROUPS.filter(
    ([kind]) => !draft.type || categoryKindFor(draft.type) === kind,
  ).map(([kind, label]) => ({
    label,
    items: (categories.data ?? []).filter((x: Category) => x.kind === kind),
  }));

  let options: ReactNode;
  switch (section) {
    case "when":
      options = (
        <>
          {RANGE_PRESETS.map((p) => (
            <Option
              key={p.key}
              label={p.label}
              selected={draft.range.preset === p.key}
              onPress={() => set({ range: { preset: p.key } })}
            />
          ))}
          <Option
            label="Custom range"
            selected={draft.range.preset === "custom"}
            onPress={() => {
              setCustom(span.from, span.to);
              pickFrom(true);
            }}
          />
          {draft.range.preset === "custom" && (
            <View style={{ gap: 8, paddingTop: 4, paddingLeft: 4 }}>
              <DateButton label="From" value={draft.range.from} onPress={() => pickFrom(false)} />
              <DateButton label="To" value={draft.range.to} onPress={() => pickTo()} />
            </View>
          )}
        </>
      );
      break;
    case "type":
      options = (
        <>
          <Option
            label="All types"
            selected={!draft.type}
            onPress={() => set({ type: undefined })}
          />
          {TX_TYPES.map((t) => (
            <Option
              key={t}
              label={TX_TYPE_NOUNS[t]}
              selected={draft.type === t}
              onPress={() => {
                // A category of another kind can't match: drop it.
                const cat = categories.data?.find((x) => x.id === draft.categoryId);
                set({
                  type: t,
                  ...(cat && cat.kind !== categoryKindFor(t) && { categoryId: undefined }),
                });
              }}
            />
          ))}
        </>
      );
      break;
    case "category":
      options = (
        <>
          <Option
            label="All categories"
            selected={!draft.categoryId}
            onPress={() => set({ categoryId: undefined })}
          />
          {categories.isPending && <T tone="muted">Loading categories…</T>}
          {groups.map((g) =>
            g.items.length ? (
              <View key={g.label} style={{ gap: 2 }}>
                <T label style={{ paddingTop: 14, paddingBottom: 4, paddingHorizontal: 4 }}>
                  {g.label}
                </T>
                {g.items.map((x) => (
                  <Option
                    key={x.id}
                    label={x.name}
                    emoji={x.emoji}
                    selected={draft.categoryId === x.id}
                    onPress={() => set({ categoryId: x.id })}
                  />
                ))}
              </View>
            ) : null,
          )}
        </>
      );
      break;
    case "method":
      options = (
        <>
          <Option
            label="Any method"
            selected={!draft.method}
            onPress={() => set({ method: undefined })}
          />
          {PAYMENT_METHODS.map((m) => (
            <Option
              key={m}
              label={PAYMENT_METHOD_LABELS[m]}
              emoji={PAYMENT_METHOD_EMOJI[m]}
              selected={draft.method === m}
              onPress={() => set({ method: m })}
            />
          ))}
        </>
      );
      break;
    case "amount":
      options = (
        <>
          <Option
            label="Any amount"
            selected={!draft.minRupees}
            onPress={() => set({ minRupees: undefined })}
          />
          {MIN_AMOUNT_STEPS.map((r) => (
            <Option
              key={r}
              label={`${formatPaise(r * 100, { round: true })} or more`}
              selected={draft.minRupees === r}
              onPress={() => set({ minRupees: r })}
            />
          ))}
        </>
      );
      break;
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderBottomWidth: 2,
          borderColor: c.line,
        }}
      >
        <IconButton icon="x" label="Close" onPress={close} />
        <T size={22} weight="extrabold" accessibilityRole="header" style={{ flex: 1 }}>
          Filters
        </T>
        {anySet && (
          <Button variant="ghost" title="Clear all" onPress={() => setDraft(NO_FILTERS)} />
        )}
      </View>

      <View style={{ flex: 1, flexDirection: "row" }}>
        {/* Sections */}
        <View accessibilityRole="tablist" style={{ width: 128, backgroundColor: c.bg }}>
          {SECTIONS.map((s) => {
            const active = section === s.id;
            return (
              <Pressable
                key={s.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${s.label}${isSet[s.id] ? ", set" : ""}`}
                onPress={() => setSection(s.id)}
                style={({ pressed }) => ({
                  minHeight: 60,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 14,
                  borderLeftWidth: 4,
                  borderColor: active ? c.accent : "transparent",
                  backgroundColor: active ? c.surface : pressed ? c.raised : "transparent",
                })}
              >
                <T
                  weight={active ? "bold" : "semibold"}
                  tone={active ? "ink" : "muted"}
                  style={{ flex: 1 }}
                >
                  {s.label}
                </T>
                {isSet[s.id] && (
                  <View
                    style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }}
                  />
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Options */}
        <ScrollView
          accessibilityRole="radiogroup"
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 12, gap: 2, paddingBottom: 24 }}
        >
          {options}
        </ScrollView>
      </View>

      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: insets.bottom + 12,
          borderTopWidth: 2,
          borderColor: c.line,
          backgroundColor: c.surface,
        }}
      >
        <Button
          size="lg"
          title={
            count == null
              ? "Show results"
              : count === 0
                ? "No entries match"
                : `Show ${count} ${count === 1 ? "entry" : "entries"}`
          }
          onPress={apply}
        />
      </View>
    </View>
  );
}

/** A radio row: label (and emoji) on the left, the radio on the right. */
function Option({
  label,
  emoji,
  selected,
  onPress,
}: {
  label: string;
  emoji?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 12,
        borderRadius: 14,
        backgroundColor: pressed ? c.raised : "transparent",
      })}
    >
      {emoji ? <T size={18}>{emoji}</T> : null}
      <T weight={selected ? "bold" : "medium"} style={{ flex: 1 }}>
        {label}
      </T>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          borderWidth: 2,
          borderColor: selected ? c.accent : c.edge,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected && (
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.accent }} />
        )}
      </View>
    </Pressable>
  );
}

function DateButton({
  label,
  value,
  onPress,
}: {
  label: string;
  value: LocalDate;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatLongDate(value)}. Change`}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 14,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: c.edge,
        backgroundColor: pressed ? c.raised : c.bg,
      })}
    >
      <Icon name="calendar" size={18} color={c.accent} />
      <T tone="muted" weight="semibold" style={{ width: 40 }}>
        {label}
      </T>
      <T weight="semibold" style={{ flex: 1 }}>
        {formatLongDate(value)}
      </T>
    </Pressable>
  );
}
