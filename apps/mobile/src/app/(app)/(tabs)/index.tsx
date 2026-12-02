// Overview: the cycle at a glance — same order as the web on a phone:
// hero → Recent → Categories → Investing → charts.
import {
  useCategories,
  useMe,
  useRecentTransactions,
  useSummary,
  useWeekdayRhythm,
} from "@kharcha/api-client/react";
import {
  cycleFor,
  formatDayMonth,
  shiftCycle,
  type Category,
  type CategorySummary,
  type CycleSummary,
  DEFAULT_CYCLE_START_DAY,
} from "@kharcha/shared";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { CategoryDonut, PaceChart, WeekdayChart } from "../../../features/charts";
import { today as getToday } from "../../../lib/api";
import { openEntry } from "../../../lib/entry";
import { useColors } from "../../../lib/prefs";
import { Amount, useMoneyText } from "../../../ui/Amount";
import { Button, IconButton } from "../../../ui/Button";
import { Card, LoadError, SectionHeader, Skeleton } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { BudgetLineKey, Meter, meterScale } from "../../../ui/Meter";
import { Screen } from "../../../ui/Screen";
import { T } from "../../../ui/Text";
import { TxRow } from "../../../ui/TxRow";

export default function Overview() {
  const me = useMe();
  const startDay = me.data?.settings.cycleStartDay ?? DEFAULT_CYCLE_START_DAY;
  const current = cycleFor(getToday(), startDay);
  const [picked, setPicked] = useState<string | null>(null);
  const cycle = picked ? cycleFor(picked, startDay) : current;
  const isCurrent = cycle.start === current.start;
  const goTo = (start: string) => setPicked(start === current.start ? null : start);

  const summary = useSummary(cycle.start);
  const rhythm = useWeekdayRhythm(cycle.start);
  const s = summary.data;

  return (
    <Screen>
      <View style={{ gap: 12 }}>
        <T label>
          Budget cycle
          {s?.progress.phase === "current" ? ` · Day ${s.progress.elapsed} of ${cycle.days}` : ""}
        </T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T size={30} weight="extrabold" accessibilityRole="header" style={{ flex: 1 }}>
            {formatDayMonth(cycle.start)} – {formatDayMonth(cycle.end)}
          </T>
          <IconButton
            icon="chevronLeft"
            label="Previous cycle"
            onPress={() => goTo(shiftCycle(cycle, -1, startDay).start)}
          />
          <IconButton
            icon="chevronRight"
            label="Next cycle"
            disabled={isCurrent}
            onPress={() => goTo(shiftCycle(cycle, 1, startDay).start)}
          />
        </View>
        {!isCurrent && (
          <Button
            variant="secondary"
            title="Back to this cycle"
            onPress={() => goTo(current.start)}
            style={{ alignSelf: "flex-start" }}
          />
        )}
      </View>

      {summary.isError && !s ? (
        <LoadError title="Couldn’t load this cycle" onRetry={() => void summary.refetch()} />
      ) : !s ? (
        <>
          <Skeleton height={320} />
          <Skeleton height={360} />
        </>
      ) : (
        <View
          style={{ gap: 20, opacity: summary.isPlaceholderData ? 0.6 : 1 }}
          accessibilityState={{ busy: summary.isPlaceholderData }}
        >
          <Hero s={s} />
          <Recent />
          <Categories s={s} />
          {s.investedPaise > 0 && <Investing s={s} />}
          <PaceChart s={s} />
          <CategoryDonut s={s} />
          {rhythm.data ? (
            <WeekdayChart data={rhythm.data} />
          ) : rhythm.isError ? (
            <LoadError title="Couldn’t load weekly rhythm" onRetry={() => void rhythm.refetch()} />
          ) : (
            <Skeleton height={260} />
          )}
        </View>
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

const pctOf = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

function Hero({ s }: { s: CycleSummary }) {
  const c = useColors();
  const money = useMoneyText();
  const cap = s.capPaise;
  const current = s.progress.phase === "current";
  const ahead = s.aheadOfPacePaise ?? 0;
  const scale = cap ? meterScale([s.spentPaise / cap]) : 1;

  return (
    <Card style={{ gap: 16 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
        }}
      >
        <View style={{ gap: 6 }}>
          <T label accessibilityRole="header">
            Spent
          </T>
          <Amount paise={s.spentPaise} round size={48} weight="extrabold" />
          {cap != null && (
            <T size={17} tone="muted">
              of <Amount paise={cap} round size={17} weight="semibold" />
            </T>
          )}
        </View>
        <CapPill s={s} />
      </View>

      {cap != null ? (
        <View style={{ gap: 10 }}>
          <Meter
            animate
            size="lg"
            ratio={s.spentPaise / cap}
            scale={scale}
            status={s.capStatus === "none" ? "ok" : s.capStatus}
            marker={current ? s.progress.ratio : undefined}
            label={`Spent ${money(s.spentPaise, { round: true })} of ${money(cap)} cap`}
          />
          {current && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon
                name={ahead > 0 ? "trendUp" : "check"}
                size={16}
                color={ahead > 0 ? c.near : c.accent}
                strokeWidth={2.6}
              />
              <T
                size={14}
                weight="semibold"
                tone={ahead > 0 ? "near" : "accent"}
                style={{ flex: 1 }}
              >
                {ahead > 0 ? "Ahead of" : "Under"} steady pace by{" "}
                {money(Math.abs(ahead), { round: true })}
              </T>
            </View>
          )}
          {current && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ width: 4, height: 14, borderRadius: 99, backgroundColor: c.ink }} />
              <T size={14} tone="muted">
                Steady pace today
              </T>
            </View>
          )}
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
          <T tone="muted">No overall cap set.</T>
          <Button variant="ghost" title="Set one" onPress={() => router.navigate("/budgets")} />
        </View>
      )}

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          rowGap: 18,
          borderTopWidth: 2,
          borderColor: c.line,
          paddingTop: 16,
        }}
      >
        <LeftFact s={s} />
        <Fact
          label="Income"
          hint={
            s.incomePaise <= 0
              ? "None logged yet"
              : s.investedPaise > 0
                ? `${pctOf(s.spentPaise, s.incomePaise)} spent · ${pctOf(s.investedPaise, s.incomePaise)} invested`
                : `${pctOf(s.spentPaise, s.incomePaise)} of it spent`
          }
        >
          <Amount paise={s.incomePaise} round size={24} weight="extrabold" />
        </Fact>
        <Fact
          label="Kept"
          hint={
            s.keptPaise < 0
              ? s.investedPaise > 0
                ? "Spent + invested more than came in"
                : "Spent more than came in"
              : s.incomePaise > 0
                ? s.investedPaise > 0
                  ? `${pctOf(s.keptPaise + s.investedPaise, s.incomePaise)} saved, incl. investing`
                  : `${pctOf(s.keptPaise, s.incomePaise)} savings rate`
                : undefined
          }
        >
          <Amount
            paise={s.keptPaise}
            round
            size={24}
            weight="extrabold"
            tone={s.keptPaise < 0 ? "over" : "ink"}
          />
        </Fact>
        {current ? (
          <ForecastFact s={s} />
        ) : (
          <Fact label="Daily average" hint={`Over ${s.cycle.days} days`}>
            <Amount
              paise={Math.round(s.spentPaise / Math.max(1, s.cycle.days))}
              round
              size={24}
              weight="extrabold"
            />
          </Fact>
        )}
      </View>
    </Card>
  );
}

function CapPill({ s }: { s: CycleSummary }) {
  const c = useColors();
  if (s.capPaise == null) return null;
  const pct = Math.round((s.spentPaise / s.capPaise) * 100);
  const look =
    s.capStatus === "over"
      ? { icon: "over" as const, tone: "over" as const, text: "Over cap" }
      : s.capStatus === "near"
        ? { icon: "alert" as const, tone: "near" as const, text: `${pct}% of cap` }
        : { icon: "check" as const, tone: "accent" as const, text: `${pct}% of cap` };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 40,
        borderRadius: 99,
        paddingHorizontal: 14,
        backgroundColor: c.raised,
      }}
    >
      <Icon name={look.icon} size={16} color={c[look.tone]} strokeWidth={2.6} />
      <T size={14} weight="bold" tone={look.tone}>
        {look.text}
      </T>
    </View>
  );
}

function LeftFact({ s }: { s: CycleSummary }) {
  const money = useMoneyText();
  const current = s.progress.phase === "current";
  if (s.leftPaise == null) {
    return (
      <Fact label="Per day so far" hint={`Across ${s.progress.elapsed} days`}>
        <Amount
          paise={Math.round(s.spentPaise / Math.max(1, s.progress.elapsed))}
          round
          size={24}
          weight="extrabold"
        />
      </Fact>
    );
  }
  if (s.leftPaise < 0) {
    return (
      <Fact label="Over cap" hint={current ? "Anything more adds to it" : "Cycle closed over cap"}>
        <Amount paise={-s.leftPaise} round size={24} weight="extrabold" tone="over" />
      </Fact>
    );
  }
  const daysLeft = s.cycle.days - s.progress.elapsed + 1;
  return (
    <Fact
      label={current ? "Left to spend" : "Under cap by"}
      hint={
        current
          ? `${money(Math.floor(s.leftPaise / daysLeft), { round: true })}/day for ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`
          : "Nice — the cycle closed under cap"
      }
    >
      <Amount paise={s.leftPaise} round size={24} weight="extrabold" />
    </Fact>
  );
}

function ForecastFact({ s }: { s: CycleSummary }) {
  const money = useMoneyText();
  const over = s.capPaise != null ? s.forecastPaise - s.capPaise : null;
  return (
    <Fact
      label={`Likely by ${formatDayMonth(s.cycle.end)}`}
      hint={
        over == null
          ? "At your current pace"
          : over > 0
            ? `${money(over, { round: true })} over cap`
            : `${money(-over, { round: true })} under cap`
      }
      hintTone={over != null && over > 0 ? "near" : "muted"}
    >
      <Amount
        paise={s.forecastPaise}
        round
        size={24}
        weight="extrabold"
        tone={over != null && over > 0 ? "near" : "ink"}
      />
    </Fact>
  );
}

function Fact({
  label,
  hint,
  hintTone = "muted",
  children,
}: {
  label: string;
  hint?: string;
  hintTone?: "muted" | "near";
  children: ReactNode;
}) {
  return (
    <View style={{ width: "50%", paddingRight: 12, gap: 4 }}>
      <T label>{label}</T>
      {children}
      {hint ? (
        <T size={14} tone={hintTone} weight={hintTone === "near" ? "semibold" : "regular"}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */

function Recent() {
  const recent = useRecentTransactions(6);
  const categories = useCategories();
  const byId = new Map<string, Category>((categories.data ?? []).map((c) => [c.id, c]));
  const today = getToday();

  return (
    <Card style={{ gap: 8 }}>
      <SectionHeader
        title="Recent"
        link={{ label: "All activity", onPress: () => router.navigate("/activity") }}
      />
      {recent.isPending ? (
        <Skeleton height={200} radius={16} />
      ) : recent.isError ? (
        <T tone="muted">Couldn’t load recent entries. Pull down to retry.</T>
      ) : recent.data.length === 0 ? (
        <View style={{ gap: 12, alignItems: "flex-start" }}>
          <T tone="muted">Nothing here yet. Add your first entry.</T>
          <Button title="Add entry" icon="plus" onPress={() => openEntry()} />
        </View>
      ) : (
        <View style={{ marginHorizontal: -8 }}>
          {recent.data.map((t) => (
            <TxRow
              key={t.id}
              t={t}
              category={t.categoryId ? byId.get(t.categoryId) : undefined}
              today={today}
            />
          ))}
        </View>
      )}
    </Card>
  );
}

function Categories({ s }: { s: CycleSummary }) {
  const scale = meterScale(s.categories.map((c) => c.ratio));
  return (
    <Card style={{ gap: 4 }}>
      <SectionHeader
        title="Categories"
        link={{ label: "Budgets", onPress: () => router.navigate("/budgets") }}
      />
      {scale > 1 && <BudgetLineKey />}
      {s.categories.length === 0 ? (
        <T tone="muted" style={{ marginTop: 8 }}>
          No spending in this cycle yet.
        </T>
      ) : (
        s.categories.map((c, i) => (
          <CategoryRow
            key={c.category.id}
            c={c}
            scale={scale}
            last={i === s.categories.length - 1}
          />
        ))
      )}
    </Card>
  );
}

function CategoryRow({ c, scale, last }: { c: CategorySummary; scale: number; last: boolean }) {
  const colors = useColors();
  const money = useMoneyText();
  const limit = c.limitPaise;
  const pct = Math.round((c.ratio ?? 0) * 100);
  return (
    <View
      style={{
        gap: 10,
        paddingVertical: 14,
        borderBottomWidth: last ? 0 : 2,
        borderColor: colors.line,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <T size={18}>{c.category.emoji}</T>
        <T size={17} weight="semibold" numberOfLines={1} style={{ flex: 1 }}>
          {c.category.name}
          {c.category.nature === "fixed" ? (
            <T mono size={11} tone="muted">
              {"  "}FIXED
            </T>
          ) : null}
        </T>
        <Amount paise={c.spentPaise} round size={17} weight="bold" />
        {limit != null && (
          <T tone="muted">
            / <Amount paise={limit} round tone="muted" />
          </T>
        )}
      </View>
      {limit != null && (
        <>
          <Meter
            ratio={c.ratio ?? 0}
            status={c.status}
            scale={scale}
            label={`${c.category.name}: ${money(c.spentPaise, { round: true })} of ${money(limit)}`}
          />
          <T
            size={14}
            weight={c.status === "ok" ? "regular" : "semibold"}
            tone={c.status === "over" ? "over" : c.status === "near" ? "near" : "muted"}
          >
            {c.status === "over"
              ? `Over by ${money(c.spentPaise - limit, { round: true })}`
              : `${pct}% used · ${money(limit - c.spentPaise, { round: true })} left`}
          </T>
        </>
      )}
    </View>
  );
}

function Investing({ s }: { s: CycleSummary }) {
  const c = useColors();
  return (
    <Card style={{ gap: 8 }}>
      <SectionHeader title="Investing" />
      <Amount paise={s.investedPaise} round size={32} weight="extrabold" />
      <T tone="muted">
        Put away this cycle
        {s.incomePaise > 0 ? ` · ${pctOf(s.investedPaise, s.incomePaise)} of income` : ""}. Not
        counted as spending.
      </T>
      {s.investments.map((iv) => (
        <View
          key={iv.category.id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingVertical: 8,
            borderTopWidth: 2,
            borderColor: c.line,
          }}
        >
          <T size={18}>{iv.category.emoji}</T>
          <T weight="semibold" style={{ flex: 1 }} numberOfLines={1}>
            {iv.category.name}
          </T>
          <Amount paise={iv.paise} round weight="bold" />
        </View>
      ))}
    </Card>
  );
}
