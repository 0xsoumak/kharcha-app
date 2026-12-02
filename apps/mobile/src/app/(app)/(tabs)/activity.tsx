// Activity: every entry, newest first, grouped by day. Search, type and
// range filters; totals cover every match (not just what's loaded).
import {
  useCategories,
  useMe,
  useTransactionList,
  type TransactionListFilters,
} from "@kharcha/api-client/react";
import {
  TX_TYPES,
  TX_TYPE_LABELS,
  cycleFor,
  formatRelativeDay,
  type Category,
  type LocalDate,
  type Transaction,
  type TxType,
  DEFAULT_CYCLE_START_DAY,
} from "@kharcha/shared";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, SectionList, TextInput, View } from "react-native";
import { today as getToday } from "../../../lib/api";
import { openEntry } from "../../../lib/entry";
import { useColors } from "../../../lib/prefs";
import { FONTS } from "../../../lib/theme";
import { useMoneyText } from "../../../ui/Amount";
import { Button } from "../../../ui/Button";
import { LoadError, Skeleton } from "../../../ui/Card";
import { Chip } from "../../../ui/Chip";
import { Icon } from "../../../ui/Icon";
import { TopBar, useRefresh, useTabBarSpace } from "../../../ui/Screen";
import { T } from "../../../ui/Text";
import { TxRow } from "../../../ui/TxRow";

type Range = "cycle" | "all";

/** Waits for typing to pause before searching. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export default function Activity() {
  const c = useColors();
  const money = useMoneyText();
  const me = useMe();
  const today = getToday();
  const cycle = cycleFor(today, me.data?.settings.cycleStartDay ?? DEFAULT_CYCLE_START_DAY);
  const [q, setQ] = useState("");
  const [type, setType] = useState<TxType | null>(null);
  const [range, setRange] = useState<Range>("cycle");
  const search = useDebounced(q.trim(), 300);

  const filters: TransactionListFilters = {
    cycle: range === "cycle" ? cycle.start : "all",
    ...(type && { type }),
    ...(search && { q: search }),
  };
  const list = useTransactionList(filters);
  const categories = useCategories();
  const byId = useMemo(
    () => new Map<string, Category>((categories.data ?? []).map((x) => [x.id, x])),
    [categories.data],
  );
  const refresh = useRefresh();
  const bottom = useTabBarSpace();

  const sections = useMemo(() => {
    const groups = new Map<LocalDate, Transaction[]>();
    for (const page of list.data?.pages ?? [])
      for (const t of page.items)
        groups.set(t.occurredOn, [...(groups.get(t.occurredOn) ?? []), t]);
    return [...groups].map(([date, data]) => ({ date, data }));
  }, [list.data]);
  const totals = list.data?.pages[0]?.totals;
  const filtered = !!(type || search);

  const header = (
    <View style={{ gap: 16, paddingBottom: 8 }}>
      <T size={36} weight="extrabold" accessibilityRole="header">
        Activity
      </T>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderWidth: 2,
          borderColor: c.edge,
          borderRadius: 16,
          paddingHorizontal: 14,
          backgroundColor: c.bg,
        }}
      >
        <Icon name="search" size={20} color={c.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search notes and categories"
          placeholderTextColor={c.muted}
          accessibilityLabel="Search"
          returnKeyType="search"
          autoCorrect={false}
          maxLength={100}
          cursorColor={c.accent}
          style={{ flex: 1, minHeight: 52, color: c.ink, fontFamily: FONTS.semibold, fontSize: 17 }}
        />
        {q ? <Button variant="ghost" title="Clear" onPress={() => setQ("")} /> : null}
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Type"
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
      >
        <Chip label="All" selected={type == null} onPress={() => setType(null)} />
        {TX_TYPES.map((t) => (
          <Chip
            key={t}
            label={TX_TYPE_LABELS[t]}
            selected={type === t}
            onPress={() => setType(t)}
          />
        ))}
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Range"
        style={{ flexDirection: "row", gap: 8 }}
      >
        <Chip label="This cycle" selected={range === "cycle"} onPress={() => setRange("cycle")} />
        <Chip label="All time" selected={range === "all"} onPress={() => setRange("all")} />
      </View>
      {totals && (
        <T tone="muted" accessibilityLiveRegion="polite">
          {totals.count} {totals.count === 1 ? "entry" : "entries"}
          {totals.spentPaise > 0 ? ` · ${money(totals.spentPaise, { round: true })} spent` : ""}
          {totals.incomePaise > 0 ? ` · ${money(totals.incomePaise, { round: true })} in` : ""}
          {totals.investedPaise > 0
            ? ` · ${money(totals.investedPaise, { round: true })} invested`
            : ""}
        </T>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar />
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        refreshControl={refresh}
        contentContainerStyle={{ padding: 16, paddingBottom: bottom }}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: c.bg, paddingTop: 16, paddingBottom: 4 }}>
            <T label accessibilityRole="header">
              {formatRelativeDay(section.date, today)}
            </T>
          </View>
        )}
        renderItem={({ item }) => (
          <TxRow
            t={item}
            category={item.categoryId ? byId.get(item.categoryId) : undefined}
            today={today}
            showDate={false}
          />
        )}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        ListEmptyComponent={
          list.isPending ? (
            <View style={{ gap: 12, marginTop: 12 }}>
              <Skeleton height={64} radius={16} />
              <Skeleton height={64} radius={16} />
              <Skeleton height={64} radius={16} />
            </View>
          ) : list.isError ? (
            <View style={{ marginTop: 12 }}>
              <LoadError title="Couldn’t load activity" onRetry={() => void list.refetch()} />
            </View>
          ) : (
            <View style={{ gap: 12, marginTop: 16, alignItems: "flex-start" }}>
              <T tone="muted">
                {filtered
                  ? "Nothing matches. Try another search or filter."
                  : range === "cycle"
                    ? "No entries in this cycle yet."
                    : "No entries yet."}
              </T>
              {!filtered && <Button title="Add entry" icon="plus" onPress={() => openEntry()} />}
            </View>
          )
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <ActivityIndicator color={c.accent} style={{ marginTop: 16 }} />
          ) : undefined
        }
      />
    </View>
  );
}
