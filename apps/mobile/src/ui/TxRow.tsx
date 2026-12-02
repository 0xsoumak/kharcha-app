import {
  PAYMENT_METHOD_LABELS,
  formatLongDate,
  formatRelativeDay,
  type Category,
  type LocalDate,
  type Transaction,
} from "@kharcha/shared";
import { Pressable, View } from "react-native";
import { openEntry } from "../lib/entry";
import { useColors } from "../lib/prefs";
import { Amount, useMoneyText } from "./Amount";
import { T } from "./Text";

export function CategoryEmoji({ emoji }: { emoji?: string }) {
  const c = useColors();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 44,
        height: 44,
        borderRadius: 16,
        backgroundColor: c.raised,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T size={22}>{emoji ?? "•"}</T>
    </View>
  );
}

/** One entry. The whole row opens it for editing. */
export function TxRow({
  t,
  category,
  today,
  showDate = true,
}: {
  t: Transaction;
  category?: Category;
  today: LocalDate;
  showDate?: boolean;
}) {
  const c = useColors();
  const money = useMoneyText();
  const title = t.note || category?.name || "Entry";
  const isIncome = t.type === "income";
  const what =
    t.type === "investment" ? `Invested${category ? ` · ${category.name}` : ""}` : category?.name;
  const meta = [
    what,
    PAYMENT_METHOD_LABELS[t.paymentMethod],
    showDate ? formatRelativeDay(t.occurredOn, today) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${money(t.amountPaise)}${
        isIncome ? " income" : t.type === "investment" ? " invested" : ""
      }, ${[what, PAYMENT_METHOD_LABELS[t.paymentMethod]].filter(Boolean).join(", ")}, ${formatLongDate(t.occurredOn)}`}
      accessibilityHint="Opens it to edit"
      onPress={() => openEntry(t)}
      style={({ pressed }) => ({
        minHeight: 64,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 8,
        paddingVertical: 8,
        borderRadius: 16,
        backgroundColor: pressed ? c.raised : "transparent",
      })}
    >
      <CategoryEmoji emoji={category?.emoji} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" numberOfLines={1}>
          {title}
        </T>
        <T size={14} tone="muted" numberOfLines={1}>
          {meta}
        </T>
      </View>
      <View style={{ flexDirection: "row" }}>
        {isIncome && (
          <T size={17} weight="bold" tone="accent">
            +
          </T>
        )}
        <Amount paise={t.amountPaise} size={17} weight="bold" tone={isIncome ? "accent" : "ink"} />
      </View>
    </Pressable>
  );
}
