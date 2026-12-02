// Budgets: the overall cap and per-category soft limits for this cycle on.
// Tap Edit / Set limit → a sheet with the amount. Categories themselves are
// managed on the web.
import { useBudgets, useMe, useSetBudget } from "@kharcha/api-client/react";
import {
  cycleFor,
  formatDayMonth,
  parseRupeesToPaise,
  type BudgetRow,
  type LimitStatus,
  DEFAULT_CYCLE_START_DAY,
} from "@kharcha/shared";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { errorMessage, today as getToday } from "../../../lib/api";
import { useColors } from "../../../lib/prefs";
import { Amount, useMoneyText } from "../../../ui/Amount";
import { Button } from "../../../ui/Button";
import { Card, LoadError, Skeleton } from "../../../ui/Card";
import { Field } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { BudgetLineKey, Meter, meterScale } from "../../../ui/Meter";
import { Screen } from "../../../ui/Screen";
import { Sheet } from "../../../ui/Sheet";
import { T } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";
import { CategoryEmoji } from "../../../ui/TxRow";

interface Editing {
  categoryId: string | null;
  name: string;
  limitPaise: number | null;
}

export default function Budgets() {
  const c = useColors();
  const me = useMe();
  const cycle = cycleFor(getToday(), me.data?.settings.cycleStartDay ?? DEFAULT_CYCLE_START_DAY);
  const view = useBudgets(cycle.start);
  const [editing, setEditing] = useState<Editing | null>(null);

  const v = view.data;
  const unallocated = v && v.capPaise != null ? v.capPaise - v.allocatedPaise : null;
  const rowScale = v
    ? meterScale(v.rows.map((r) => (r.limitPaise ? r.spentPaise / r.limitPaise : null)))
    : 1;

  return (
    <Screen title="Budgets">
      {view.isError && !v ? (
        <LoadError title="Couldn’t load budgets" onRetry={() => void view.refetch()} />
      ) : !v ? (
        <>
          <Skeleton height={220} />
          <Skeleton height={400} />
        </>
      ) : (
        <>
          <Card style={{ gap: 16 }}>
            <LimitBlock
              name="overall cap"
              limitPaise={v.capPaise}
              spentPaise={v.spentPaise}
              status={v.capStatus}
              large
              scale={meterScale([v.capPaise ? v.spentPaise / v.capPaise : null])}
              onEdit={() =>
                setEditing({ categoryId: null, name: "Overall cap", limitPaise: v.capPaise })
              }
              header={
                <View style={{ gap: 6, flex: 1 }}>
                  <T label accessibilityRole="header">
                    Overall cap
                  </T>
                  {v.capPaise != null ? (
                    <Amount paise={v.capPaise} size={40} weight="extrabold" />
                  ) : (
                    <T size={40} weight="extrabold" tone="muted">
                      None
                    </T>
                  )}
                  <T tone="muted">
                    <Amount paise={v.spentPaise} round weight="semibold" /> spent this cycle
                  </T>
                </View>
              }
            />
            {unallocated != null && v.allocatedPaise > 0 && (
              <View
                style={{
                  flexDirection: "row",
                  gap: 8,
                  backgroundColor: c.raised,
                  borderRadius: 16,
                  padding: 14,
                }}
              >
                <Icon
                  name={unallocated < 0 ? "alert" : "target"}
                  size={20}
                  color={unallocated < 0 ? c.near : c.muted}
                />
                <T tone={unallocated < 0 ? "near" : "muted"} style={{ flex: 1 }}>
                  Category limits add up to{" "}
                  <Amount
                    paise={v.allocatedPaise}
                    round
                    weight="semibold"
                    tone={unallocated < 0 ? "near" : "ink"}
                  />
                  {unallocated >= 0 ? " — " : " — "}
                  <Amount
                    paise={Math.abs(unallocated)}
                    round
                    weight="semibold"
                    tone={unallocated < 0 ? "near" : "ink"}
                  />
                  {unallocated >= 0 ? " of your cap is unassigned." : " more than your cap."}
                </T>
              </View>
            )}
          </Card>

          <Card style={{ gap: 4 }}>
            <T size={22} weight="extrabold" accessibilityRole="header">
              Category limits
            </T>
            <T tone="muted">
              Soft limits — you’ll see a warning near and over, nothing is blocked.
            </T>
            {rowScale > 1 && <BudgetLineKey />}
            {v.rows.length === 0 ? (
              <T tone="muted" style={{ marginTop: 12 }}>
                No spending categories yet. Add them on the web under Budgets → Manage categories.
              </T>
            ) : (
              v.rows.map((r, i) => (
                <View
                  key={r.category.id}
                  style={{
                    paddingVertical: 16,
                    borderBottomWidth: i === v.rows.length - 1 ? 0 : 2,
                    borderColor: c.line,
                  }}
                >
                  <CategoryLimit row={r} scale={rowScale} onEdit={setEditing} />
                </View>
              ))
            )}
          </Card>

          <View style={{ flexDirection: "row", gap: 8 }}>
            <Icon name="calendar" size={18} color={c.muted} />
            <T size={14} tone="muted" style={{ flex: 1 }}>
              Changes apply from this cycle ({formatDayMonth(cycle.start)} –{" "}
              {formatDayMonth(cycle.end)}) onward. Past cycles keep the limits they had. Categories
              are managed on the web.
            </T>
          </View>
        </>
      )}

      <LimitSheet editing={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

function CategoryLimit({
  row,
  scale,
  onEdit,
}: {
  row: BudgetRow;
  scale: number;
  onEdit: (e: Editing) => void;
}) {
  return (
    <LimitBlock
      name={row.category.name}
      limitPaise={row.limitPaise}
      spentPaise={row.spentPaise}
      status={row.status}
      scale={scale}
      onEdit={() =>
        onEdit({ categoryId: row.category.id, name: row.category.name, limitPaise: row.limitPaise })
      }
      header={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
          <CategoryEmoji emoji={row.category.emoji} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={17} weight="semibold" numberOfLines={1}>
              {row.category.name}
              {row.category.nature === "fixed" ? (
                <T mono size={11} tone="muted">
                  {"  "}FIXED
                </T>
              ) : null}
            </T>
            <T size={14} tone="muted">
              <Amount paise={row.spentPaise} round size={14} tone="muted" /> spent
              {row.limitPaise != null ? " of " : ""}
              {row.limitPaise != null ? (
                <Amount paise={row.limitPaise} round size={14} weight="semibold" />
              ) : null}
            </T>
          </View>
        </View>
      }
    />
  );
}

function LimitBlock({
  name,
  limitPaise,
  spentPaise,
  status,
  header,
  large,
  scale,
  onEdit,
}: {
  name: string;
  limitPaise: number | null;
  spentPaise: number;
  status: LimitStatus;
  header: ReactNode;
  large?: boolean;
  scale: number;
  onEdit: () => void;
}) {
  const money = useMoneyText();
  const has = limitPaise != null;
  const pct = has && limitPaise ? Math.round((spentPaise / limitPaise) * 100) : 0;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {header}
        <Button
          variant="secondary"
          icon={has ? undefined : "plus"}
          title={has ? "Edit" : "Set limit"}
          accessibilityLabel={`${has ? "Edit" : "Set"} limit for ${name}`}
          onPress={onEdit}
        />
      </View>
      {has && (
        <>
          <Meter
            size={large ? "lg" : "sm"}
            ratio={limitPaise ? spentPaise / limitPaise : 0}
            status={status}
            scale={scale}
            label={`${name}: ${money(spentPaise, { round: true })} of ${money(limitPaise)}`}
          />
          {status === "over" ? (
            <T size={14} weight="semibold" tone="over">
              Over by {money(spentPaise - limitPaise, { round: true })}
            </T>
          ) : status === "near" ? (
            <T size={14} weight="semibold" tone="near">
              {pct}% used
            </T>
          ) : null}
        </>
      )}
    </View>
  );
}

function LimitSheet({ editing, onClose }: { editing: Editing | null; onClose: () => void }) {
  const setBudget = useSetBudget();
  const toast = useToast();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Fresh field each time the sheet opens for a limit.
  const key = editing ? (editing.categoryId ?? "cap") : null;
  const [seen, setSeen] = useState<string | null>(null);
  if (key !== seen) {
    setSeen(key);
    setText(editing?.limitPaise != null ? String(Math.round(editing.limitPaise / 100)) : "");
    setError(null);
  }

  async function save(amountPaise: number | null) {
    if (!editing) return;
    try {
      await setBudget.mutateAsync({ categoryId: editing.categoryId, amountPaise });
      toast({
        message:
          amountPaise == null ? `${editing.name} limit removed` : `${editing.name} limit saved`,
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Couldn’t save. Check your connection and try again."));
    }
  }

  function submit() {
    const paise = parseRupeesToPaise(text);
    if (!paise) return setError("Enter an amount, like 5000.");
    void save(paise);
  }

  return (
    <Sheet
      open={!!editing}
      onClose={onClose}
      title={editing?.categoryId ? `${editing.name} limit` : "Overall cap"}
      description="Applies from this cycle on."
    >
      <Field
        label="Amount in ₹"
        big
        autoFocus
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(null);
        }}
        error={error}
        keyboardType="decimal-pad"
        placeholder="0"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <Button
        size="lg"
        title="Save"
        busy={setBudget.isPending}
        busyTitle="Saving…"
        onPress={submit}
      />
      {editing?.limitPaise != null && (
        <Button
          variant="danger"
          title="Remove limit"
          disabled={setBudget.isPending}
          onPress={() => void save(null)}
        />
      )}
    </Sheet>
  );
}
