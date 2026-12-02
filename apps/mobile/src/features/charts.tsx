// Overview charts, drawn with react-native-svg from the same @kharcha/charts
// layouts as the web. Each one: tap or drag to read a point (a readout line
// under the chart says it in words); TalkBack treats the chart as one
// "adjustable" control — swipe up/down to step through points, and the
// readout is announced. Amounts in labels follow hide-amounts.
import { donutLayout, paceLayout, spendSlices, weekdayLayout } from "@kharcha/charts";
import { formatDayMonth, type CycleSummary, type WeekdayRhythm } from "@kharcha/shared";
import { useState, type ReactNode } from "react";
import { View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";
import { usePrefs } from "../lib/prefs";
import { FONTS, alpha } from "../lib/theme";
import { useMoneyText } from "../ui/Amount";
import { Card } from "../ui/Card";
import { T } from "../ui/Text";

/* ---------- kit ---------- */

/** ₹950 · ₹2.5K · ₹1.2L · ₹3Cr — Indian units, no Intl "compact" (not in Hermes everywhere). */
export function compactRupees(paise: number): string {
  const r = Math.round(paise / 100);
  const fmt = (v: number, unit: string) => `₹${Number(v.toFixed(v < 10 ? 1 : 0))}${unit}`;
  if (r >= 1e7) return fmt(r / 1e7, "Cr");
  if (r >= 1e5) return fmt(r / 1e5, "L");
  if (r >= 1e3) return fmt(r / 1e3, "K");
  return `₹${r}`;
}

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

function ChartCard({
  title,
  subtitle,
  legend,
  readout,
  children,
}: {
  title: string;
  subtitle?: string;
  legend?: ReactNode;
  readout: string;
  children: ReactNode;
}) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <T size={22} weight="extrabold" accessibilityRole="header">
          {title}
        </T>
        {subtitle ? <T tone="muted">{subtitle}</T> : null}
      </View>
      {legend ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>{legend}</View>
      ) : null}
      {children}
      <T weight="semibold" importantForAccessibility="no" style={{ minHeight: 22 }}>
        {readout}
      </T>
    </Card>
  );
}

function LegendLine({ label, color, dashed }: { label: string; color: string; dashed?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Svg width={22} height={6}>
        <Line
          x1={1}
          x2={21}
          y1={3}
          y2={3}
          stroke={color}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={dashed ? "3 5" : undefined}
        />
      </Svg>
      <T size={14} tone="muted">
        {label}
      </T>
    </View>
  );
}

/**
 * Touch + TalkBack plumbing for a chart with `count` points. Returns the
 * selected index and props for the chart's wrapper View.
 */
function useChartCursor(
  count: number,
  indexAt: ((x: number) => number) | null,
  label: string,
  describe: (i: number) => string,
  initial: number | null = null,
) {
  const [index, setIndex] = useState<number | null>(initial);
  const clamp = (i: number) => Math.max(0, Math.min(count - 1, i));
  const pick = (e: GestureResponderEvent) => {
    if (indexAt && count) setIndex(clamp(indexAt(e.nativeEvent.locationX)));
  };
  const step = (d: number) =>
    setIndex((i) => (count ? clamp(i == null ? (d > 0 ? 0 : count - 1) : i + d) : null));

  return {
    index,
    setIndex,
    props: {
      accessible: true,
      accessibilityRole: "adjustable" as const,
      accessibilityLabel: label,
      accessibilityHint: "Swipe up or down to read each point.",
      accessibilityValue: { text: index != null ? describe(index) : "Nothing selected" },
      accessibilityActions: [{ name: "increment" as const }, { name: "decrement" as const }],
      onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) =>
        step(e.nativeEvent.actionName === "increment" ? 1 : -1),
      // Drag across to scrub; a tap selects. Vertical scrolling still wins on a swipe.
      onStartShouldSetResponder: () => !!indexAt,
      onResponderGrant: pick,
      onResponderMove: pick,
      onResponderTerminationRequest: () => true,
    },
  };
}

/* ---------- Pace ---------- */

const PACE_H = 220;
const PACE_M = { top: 16, right: 8, bottom: 24, left: 44 };

/** Running total vs. a steady pace to the cap, with the end-of-cycle forecast. */
export function PaceChart({ s }: { s: CycleSummary }) {
  const { colors: c, hideAmounts } = usePrefs();
  const money = useMoneyText();
  const [width, onLayout] = useWidth();
  const n = s.daily.length;
  const cap = s.capPaise;
  const current = s.progress.phase === "current";
  const last = s.daily[n - 1]?.runningPaise ?? 0;

  const L = paceLayout({
    running: s.daily.map((d) => d.runningPaise),
    days: s.cycle.days,
    cap,
    forecast: current ? s.forecastPaise : null,
    width: Math.max(width, 1),
    height: PACE_H,
    margin: PACE_M,
  });

  const describe = (i: number) => {
    const d = s.daily[i];
    if (!d) return "";
    const steady = L.steadyAt(i);
    return `${formatDayMonth(d.date)}: ${money(d.runningPaise, { round: true })} so far${
      steady != null ? `, steady pace ${money(steady, { round: true })}` : ""
    }`;
  };
  const summary = `Pace chart. ${money(last, { round: true })} spent by day ${n} of ${s.cycle.days}${
    current
      ? `, likely ${money(s.forecastPaise, { round: true })} by ${formatDayMonth(s.cycle.end)}`
      : ""
  }.`;
  const cursor = useChartCursor(n, width ? L.indexAt : null, summary, describe);
  const sel = cursor.index != null ? s.daily[cursor.index] : undefined;

  return (
    <ChartCard
      title="Pace"
      subtitle={
        current
          ? s.aheadOfPacePaise != null && s.aheadOfPacePaise > 0
            ? "Running total — above a steady pace so far."
            : "Running total — at or below a steady pace."
          : "Running total for the cycle."
      }
      legend={
        <>
          <LegendLine label="Spent" color={c.accent} />
          {cap != null && <LegendLine label="Steady pace" color={c.muted} />}
          {current && <LegendLine label="Forecast" color={c.ink} dashed />}
        </>
      }
      readout={sel ? describe(cursor.index!) : "Tap or drag across the chart to read a day."}
    >
      <View onLayout={onLayout} style={{ height: PACE_H }} {...cursor.props}>
        {width > 0 && (
          <Svg width={width} height={PACE_H}>
            {L.ticks.map((t) => (
              <G key={t}>
                <Line
                  x1={PACE_M.left}
                  x2={width - PACE_M.right}
                  y1={L.y(t)}
                  y2={L.y(t)}
                  stroke={c.line}
                  strokeWidth={1}
                />
                {!hideAmounts && (
                  <SvgText
                    x={PACE_M.left - 8}
                    y={L.y(t) + 4}
                    fontSize={11}
                    fontFamily={FONTS.mono}
                    fill={c.muted}
                    textAnchor="end"
                  >
                    {compactRupees(t)}
                  </SvgText>
                )}
              </G>
            ))}
            {[0, s.cycle.days - 1].map((i) => (
              <SvgText
                key={i}
                x={L.x(i)}
                y={PACE_H - 6}
                fontSize={11}
                fontFamily={FONTS.mono}
                fill={c.muted}
                textAnchor={i === 0 ? "start" : "end"}
              >
                {formatDayMonth(i === 0 ? s.cycle.start : s.cycle.end)}
              </SvgText>
            ))}
            {cap != null && (
              <Line
                x1={L.x(0)}
                y1={L.y(L.steadyAt(0)!)}
                x2={L.x(s.cycle.days - 1)}
                y2={L.y(cap)}
                stroke={c.muted}
                strokeWidth={2}
              />
            )}
            {current && n > 0 && (
              <Line
                x1={L.x(n - 1)}
                y1={L.y(last)}
                x2={L.x(s.cycle.days - 1)}
                y2={L.y(s.forecastPaise)}
                stroke={c.ink}
                strokeWidth={2}
                strokeDasharray="4 6"
                strokeLinecap="round"
              />
            )}
            <Path d={L.washPath} fill={alpha(c.accent, 0.12)} />
            <Path
              d={L.spentPath}
              stroke={c.accent}
              strokeWidth={3}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {sel && (
              <G>
                <Line
                  x1={L.x(cursor.index!)}
                  x2={L.x(cursor.index!)}
                  y1={PACE_M.top}
                  y2={PACE_H - PACE_M.bottom}
                  stroke={c.edge}
                  strokeWidth={1}
                />
                <Circle
                  cx={L.x(cursor.index!)}
                  cy={L.y(sel.runningPaise)}
                  r={6}
                  fill={c.accent}
                  stroke={c.surface}
                  strokeWidth={3}
                />
              </G>
            )}
          </Svg>
        )}
      </View>
    </ChartCard>
  );
}

/* ---------- Where it went (donut) ---------- */

/** Same palette as the web donut (CVD-safe neighbours in this order) + a neutral for the rest. */
const SLOTS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];
const REST = "#8f8f8f";
const RING_SIZE = 220;
const RING = { radius: 88, thickness: 24, gap: 4, cornerRadius: 5, grow: 4 };
const pct = (share: number) => `${Math.round(share * 100)}%`;

export function CategoryDonut({ s }: { s: CycleSummary }) {
  const { colors: c } = usePrefs();
  const money = useMoneyText();
  const { slices, total } = spendSlices(s, SLOTS.length);
  const list = slices.map((sl) => ({ ...sl, color: sl.slot != null ? SLOTS[sl.slot]! : REST }));
  const describe = (i: number) => {
    const sl = list[i];
    return sl ? `${sl.name}: ${money(sl.paise, { round: true })}, ${pct(sl.share)}` : "";
  };
  const cursor = useChartCursor(
    list.length,
    null,
    `Where it went. ${money(total, { round: true })} across ${list.length} groups.`,
    describe,
    list.length ? 0 : null,
  );
  const arcs = donutLayout(
    list.map((sl) => sl.paise),
    RING,
  );
  const active = cursor.index != null ? list[cursor.index] : undefined;

  if (!list.length) {
    return (
      <ChartCard title="Where it went" readout="">
        <T tone="muted">No spending in this cycle yet.</T>
      </ChartCard>
    );
  }

  return (
    <ChartCard
      title="Where it went"
      subtitle="Spending by category."
      readout={describe(cursor.index ?? 0)}
    >
      <View style={{ alignItems: "center" }} {...cursor.props}>
        <Svg width={RING_SIZE} height={RING_SIZE}>
          <G x={RING_SIZE / 2} y={RING_SIZE / 2}>
            {arcs.map((a, i) => (
              <Path
                key={list[i]!.key}
                d={i === cursor.index ? a.focusedPath : a.path}
                fill={list[i]!.color}
                opacity={cursor.index == null || i === cursor.index ? 1 : 0.45}
                onPress={() => cursor.setIndex(i)}
              />
            ))}
          </G>
        </Svg>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            alignItems: "center",
            justifyContent: "center",
            width: 140,
          }}
        >
          <T size={24}>{active?.emoji}</T>
          <T weight="semibold" numberOfLines={1}>
            {active?.name}
          </T>
          <T size={22} weight="extrabold" tabular>
            {active ? pct(active.share) : ""}
          </T>
        </View>
      </View>
      {/* The legend doubles as the selectable list (and the table view). */}
      <View accessibilityRole="list" style={{ gap: 2 }}>
        {list.map((sl, i) => (
          <T
            key={sl.key}
            accessibilityRole="button"
            accessibilityState={{ selected: i === cursor.index }}
            onPress={() => cursor.setIndex(i)}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 12,
              backgroundColor: i === cursor.index ? c.raised : "transparent",
            }}
          >
            <T style={{ color: sl.color }}>● </T>
            {sl.emoji} {sl.name}
            <T tone="muted">
              {"  "}
              {money(sl.paise, { round: true })} · {pct(sl.share)}
            </T>
          </T>
        ))}
      </View>
    </ChartCard>
  );
}

/* ---------- Weekday rhythm ---------- */

const WK_H = 180;
const WK_M = { top: 12, right: 4, bottom: 24, left: 4 };

export function WeekdayChart({ data }: { data: WeekdayRhythm }) {
  const { colors: c } = usePrefs();
  const money = useMoneyText();
  const [width, onLayout] = useWidth();
  const values = data.days.map((d) => d.avgPaise);
  const L = weekdayLayout(values, Math.max(width, 1), WK_H, WK_M);
  const peak = values.indexOf(Math.max(...values));
  const describe = (i: number) => {
    const d = data.days[i];
    return d ? `${d.longLabel}: ${money(d.avgPaise, { round: true })} on average` : "";
  };
  const cursor = useChartCursor(
    values.length,
    width ? L.indexAt : null,
    `Weekly rhythm. Most spent on ${data.days[peak]?.longLabel ?? "—"}s.`,
    describe,
  );

  return (
    <ChartCard
      title="Weekly rhythm"
      subtitle={`Average day-to-day spend, ${formatDayMonth(data.from)} – ${formatDayMonth(data.to)}.`}
      readout={cursor.index != null ? describe(cursor.index) : "Tap a day to read it."}
    >
      <View onLayout={onLayout} style={{ height: WK_H }} {...cursor.props}>
        {width > 0 && (
          <Svg width={width} height={WK_H}>
            {L.bars.map((d, i) => (
              <Path
                key={i}
                d={d}
                fill={
                  i === cursor.index || (cursor.index == null && i === peak) ? c.accent : c.raised
                }
              />
            ))}
            {data.days.map((d, i) => (
              <SvgText
                key={d.label}
                x={L.center(i)}
                y={WK_H - 6}
                fontSize={12}
                fontFamily={FONTS.mono}
                fill={i === cursor.index ? c.ink : c.muted}
                textAnchor="middle"
              >
                {d.label}
              </SvgText>
            ))}
          </Svg>
        )}
      </View>
    </ChartCard>
  );
}
