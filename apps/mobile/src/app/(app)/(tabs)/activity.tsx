// Activity: every entry, newest first, grouped by day. Search here; the rest
// of the filters (same as the web's) on the Filters screen. Totals cover every
// match (not just what's loaded).
import { useCategories, useMe, useTransactionList } from "@kharcha/api-client/react";
import {
  formatRelativeDay,
  type Category,
  type LocalDate,
  type Transaction,
  DEFAULT_CYCLE_START_DAY,
} from "@kharcha/shared";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  SectionList,
  TextInput,
  View,
} from "react-native";
import {
  NO_FILTERS,
  activePills,
  setActivityFilters,
  setActivitySearch,
  toQuery,
  useActivityFilters,
} from "../../../lib/activity-filters";
import { today as getToday } from "../../../lib/api";
import { openEntry } from "../../../lib/entry";
import { useColors } from "../../../lib/prefs";
import { FONTS } from "../../../lib/theme";
import { useMoneyText } from "../../../ui/Amount";
import { Button } from "../../../ui/Button";
import { LoadError, Skeleton } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { TopBar, useRefresh, useTabBarSpace } from "../../../ui/Screen";
import { T } from "../../../ui/Text";
import { TxRow } from "../../../ui/TxRow";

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
  const startDay = me.data?.settings.cycleStartDay ?? DEFAULT_CYCLE_START_DAY;
  const [q, setQ] = useState("");
  const search = useDebounced(q.trim(), 300);
  useEffect(() => setActivitySearch(search), [search]);
  const filters = useActivityFilters();

  const list = useTransactionList(toQuery(filters, search, today, startDay));
  const categories = useCategories();
  const pills = activePills(filters, categories.data ?? [], today);
  const clearAll = () => {
    setQ("");
    setActivityFilters(NO_FILTERS);
  };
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
  const filtered = !!(pills.length || search);

  const header = (
    <View style={{ gap: 16, paddingBottom: 8 }}>
      <T size={36} weight="extrabold" accessibilityRole="header">
        Activity
      </T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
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
              style={{
                flex: 1,
                minHeight: 52,
                color: c.ink,
                fontFamily: FONTS.semibold,
                fontSize: 17,
              }}
            />
            {q ? <Button variant="ghost" title="Clear" onPress={() => setQ("")} /> : null}
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Filters${pills.length ? `, ${pills.length} on` : ""}`}
          onPress={() => router.push("/filters")}
          style={({ pressed }) => ({
            width: 56,
            borderRadius: 16,
            borderWidth: 2,
            borderColor: pills.length ? c.accent : c.edge,
            backgroundColor: pressed ? c.raised : c.bg,
            alignItems: "center",
            justifyContent: "center",
          })}
        >
          <Icon name="sliders" size={22} color={pills.length ? c.accent : c.ink} />
          {pills.length > 0 && (
            <View
              style={{
                position: "absolute",
                top: -8,
                right: -8,
                minWidth: 22,
                height: 22,
                borderRadius: 11,
                paddingHorizontal: 5,
                backgroundColor: c.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <T size={12} weight="extrabold" tone="onAccent">
                {pills.length}
              </T>
            </View>
          )}
        </Pressable>
      </View>
      {pills.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ marginHorizontal: -16 }}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
        >
          {pills.map((pill) => (
            <Pressable
              key={pill.key}
              accessibilityRole="button"
              accessibilityLabel={`Remove filter: ${pill.label}`}
              onPress={() => setActivityFilters(pill.clear)}
              style={({ pressed }) => ({
                minHeight: 40,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingLeft: 14,
                paddingRight: 10,
                borderRadius: 99,
                backgroundColor: pressed ? c.raised : c.surface,
                borderWidth: 1,
                borderColor: c.edge,
              })}
            >
              <T weight="semibold">{pill.label}</T>
              <Icon name="x" size={16} color={c.muted} />
            </Pressable>
          ))}
          {pills.length > 1 && <Button variant="ghost" title="Clear all" onPress={clearAll} />}
        </ScrollView>
      )}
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
                  : "No entries in this cycle yet."}
              </T>
              {filtered ? (
                <Button variant="secondary" title="Clear filters" onPress={clearAll} />
              ) : (
                <Button title="Add entry" icon="plus" onPress={() => openEntry()} />
              )}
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
