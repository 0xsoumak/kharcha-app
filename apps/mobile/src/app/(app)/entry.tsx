// Add or edit an entry. Same fields and rules as the web dialog, plus
// "Describe it" (on-device parsing into the form, never saved unseen).
// Online-only: if saving fails, everything typed stays put with "Try again".
import {
  useCategories,
  useCreateTransaction,
  useDeleteTransaction,
  useRestoreTransaction,
  useUpdateTransaction,
} from "@kharcha/api-client/react";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  TX_TYPES,
  TX_TYPE_LABELS,
  TX_TYPE_NOUNS,
  addDays,
  categoryKindFor,
  formatLongDate,
  formatPaise,
  makeLocalDate,
  parseEntryText,
  parseLocalDate,
  parseRupeesToPaise,
  type ParsedEntry,
  type LocalDate,
  type PaymentMethod,
  type Transaction,
  type TxType,
} from "@kharcha/shared";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { router } from "expo-router";
import { useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  ScrollView,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiClientError } from "@kharcha/api-client";
import { api, errorMessage, today as getToday } from "../../lib/api";
import { editingEntry, lastPaymentMethod, rememberPaymentMethod } from "../../lib/entry";
import { useColors } from "../../lib/prefs";
import { FONTS } from "../../lib/theme";
import { Button, IconButton } from "../../ui/Button";
import { Chip, ChipRow, FieldError } from "../../ui/Chip";
import { Field } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { OfflineBanner } from "../../ui/OfflineBanner";
import { T } from "../../ui/Text";
import { useToast } from "../../ui/Toast";

type DateChoice = "today" | "yesterday" | "pick";

interface FormState {
  type: TxType;
  amount: string;
  categoryId: string | null;
  method: PaymentMethod;
  dateChoice: DateChoice;
  pickedDate: LocalDate;
  note: string;
}

const amountText = (paise: number) =>
  paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
const dateChoiceFor = (date: LocalDate, t: LocalDate): DateChoice =>
  date === t ? "today" : date === addDays(t, -1) ? "yesterday" : "pick";

function initialForm(tx: Transaction | null): FormState {
  const t = getToday();
  if (tx) {
    return {
      type: tx.type,
      amount: amountText(tx.amountPaise),
      categoryId: tx.categoryId,
      method: tx.paymentMethod,
      dateChoice: dateChoiceFor(tx.occurredOn, t),
      pickedDate: tx.occurredOn,
      note: tx.note,
    };
  }
  return {
    type: "expense",
    amount: "",
    categoryId: null,
    method: lastPaymentMethod(),
    dateChoice: "today",
    pickedDate: t,
    note: "",
  };
}

interface Errors {
  amount?: string;
  category?: string;
  submit?: string;
}

export default function EntryScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [editing] = useState(editingEntry);
  const [form, setForm] = useState<FormState>(() => initialForm(editing));
  const [errors, setErrors] = useState<Errors>({});
  const [describe, setDescribe] = useState("");
  const [filledFrom, setFilledFrom] = useState<string | null>(null);
  /** Whether that fill came from the AI (saved as the entry's source). */
  const [filledByAi, setFilledByAi] = useState(false);
  const [reading, setReading] = useState(false);
  const amountRef = useRef<TextInputInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const categories = useCategories();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  const toast = useToast();
  const saving = create.isPending || update.isPending;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const kind = categoryKindFor(form.type);
  const visible = (categories.data ?? []).filter((x) => x.kind === kind);
  const paise = parseRupeesToPaise(form.amount);
  const today = getToday();
  const occurredOn =
    form.dateChoice === "today"
      ? today
      : form.dateChoice === "yesterday"
        ? addDays(today, -1)
        : form.pickedDate;

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  function pickDate() {
    const { y, m, d } = parseLocalDate(form.pickedDate);
    DateTimePickerAndroid.open({
      value: new Date(y, m - 1, d),
      mode: "date",
      maximumDate: new Date(),
      onChange: (e, date) => {
        if (e.type !== "set" || !date) return;
        const picked = makeLocalDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
        setForm((f) => ({ ...f, dateChoice: dateChoiceFor(picked, today), pickedDate: picked }));
      },
    });
  }

  /** The API reads it with Workers AI; offline, the same rules run on the phone. */
  async function fill() {
    const raw = describe.trim();
    if (!raw || reading) return;
    setReading(true);
    try {
      applyDraft(await api.entries.parse(raw), raw);
    } catch (e) {
      if (e instanceof ApiClientError && e.status < 500) {
        toast({ message: errorMessage(e, "Couldn’t read that. Try again, or fill it in below.") });
        return;
      }
      const local = parseEntryText(raw, { categories: categories.data ?? [], today });
      applyDraft({ ...local, source: "rules" }, raw);
    } finally {
      setReading(false);
    }
  }

  function applyDraft(d: ParsedEntry, raw: string) {
    const type = d.type ?? "expense";
    const k = categoryKindFor(type);
    const cat =
      d.categoryId && (categories.data ?? []).some((x) => x.id === d.categoryId && x.kind === k)
        ? d.categoryId
        : null;
    setForm((f) => ({
      ...f,
      type,
      amount: d.amountPaise ? amountText(d.amountPaise) : "",
      categoryId: cat,
      method: d.paymentMethod ?? f.method,
      dateChoice: d.occurredOn ? dateChoiceFor(d.occurredOn, today) : "today",
      pickedDate: d.occurredOn ?? today,
      note: d.note,
    }));
    // Never guess: anything it couldn't find is left empty and flagged.
    const next: Errors = {};
    if (!d.amountPaise) next.amount = "Couldn’t find an amount. Type it here.";
    if (!cat)
      next.category =
        type === "investment"
          ? "Couldn’t tell where. Pick one."
          : "Couldn’t tell the category. Pick one.";
    setErrors(next);
    setFilledFrom(raw);
    setFilledByAi(d.source === "ai");
    setDescribe("");
  }

  async function submit(addAnother: boolean) {
    const next: Errors = {};
    if (!paise) next.amount = "Enter an amount, like 250 or 99.50.";
    if (!form.categoryId)
      next.category = form.type === "investment" ? "Pick where it’s invested." : "Pick a category.";
    setErrors(next);
    if (next.amount) return amountRef.current?.focus();
    if (next.category) return;

    const input = {
      type: form.type,
      amountPaise: paise!,
      categoryId: form.categoryId!,
      paymentMethod: form.method,
      note: form.note.trim(),
      occurredOn,
    };
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, patch: input });
        toast({ message: "Entry updated" });
        return close();
      }
      const tx = await create.mutateAsync({
        ...input,
        ...(filledFrom && { source: filledByAi ? "ai" : "manual", rawInput: filledFrom }),
      });
      rememberPaymentMethod(form.method);
      const where = visible.find((x) => x.id === form.categoryId)?.name ?? "entry";
      toast({
        message: `${TX_TYPE_NOUNS[form.type]} of ${formatPaise(paise!)} added to ${where}`,
        action: {
          label: "Undo",
          onAction: () =>
            remove.mutate(tx.id, {
              onError: (e) => toast({ message: errorMessage(e, "Couldn’t undo. Try again.") }),
            }),
        },
      });
      if (addAnother) {
        setForm((f) => ({ ...f, amount: "", note: "" }));
        setFilledFrom(null);
        scrollRef.current?.scrollTo({ y: 0 });
        amountRef.current?.focus();
      } else {
        close();
      }
    } catch (e) {
      // Keep everything as typed; the button below retries.
      setErrors({
        submit: errorMessage(e, "Couldn’t save. Check your connection — your entry is still here."),
      });
    }
  }

  function deleteEntry() {
    if (!editing) return;
    const fail = (e: unknown) =>
      toast({ message: errorMessage(e, "Couldn’t delete. Check your connection and try again.") });
    remove.mutate(editing.id, { onError: fail });
    toast({
      message: "Entry deleted",
      action: { label: "Undo", onAction: () => restore.mutate(editing.id, { onError: fail }) },
    });
    close();
  }

  const saveLabel = editing ? "Save changes" : paise ? `Save ${formatPaise(paise)}` : "Save";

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
        }}
      >
        <IconButton icon="x" label="Close" onPress={close} />
        <T size={22} weight="extrabold" accessibilityRole="header" style={{ flex: 1 }}>
          {editing ? "Edit entry" : "New entry"}
        </T>
        {editing && (
          <IconButton icon="trash" label="Delete entry" tone={c.over} onPress={deleteEntry} />
        )}
      </View>
      <OfflineBanner />

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: 24 }}
        >
          {!editing &&
            (filledFrom ? (
              <View
                accessibilityRole="alert"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderRadius: 16,
                  borderWidth: 2,
                  borderColor: c.accent,
                  padding: 12,
                }}
              >
                <Icon name="sparkle" size={20} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <T weight="semibold">Check the details, then save</T>
                  <T size={14} tone="muted" numberOfLines={1}>
                    From “{filledFrom}”
                  </T>
                </View>
              </View>
            ) : (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Describe it (optional)"
                    value={describe}
                    onChangeText={setDescribe}
                    placeholder="e.g. 450 swiggy dinner, upi"
                    returnKeyType="go"
                    maxLength={300}
                    onSubmitEditing={() => void fill()}
                  />
                </View>
                <Button
                  variant="secondary"
                  title="Fill"
                  disabled={!describe.trim()}
                  busy={reading}
                  busyTitle="Reading…"
                  onPress={() => void fill()}
                />
              </View>
            ))}

          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Type"
            style={{ flexDirection: "row", gap: 8 }}
          >
            {TX_TYPES.map((t) => (
              <View key={t} style={{ flex: 1 }}>
                <Chip
                  label={TX_TYPE_LABELS[t]}
                  selected={form.type === t}
                  onPress={() => {
                    setForm((f) => ({ ...f, type: t, categoryId: null }));
                    setErrors((e) => ({ ...e, category: undefined }));
                  }}
                />
              </View>
            ))}
          </View>

          <View style={{ gap: 8 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: errors.amount ? c.over : c.edge,
                backgroundColor: c.bg,
                paddingHorizontal: 16,
              }}
            >
              <T size={30} weight="bold" tone="muted">
                ₹
              </T>
              <TextInput
                ref={amountRef}
                value={form.amount}
                onChangeText={(t) => {
                  set("amount", t);
                  if (errors.amount) setErrors((e) => ({ ...e, amount: undefined }));
                }}
                autoFocus={!editing}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={c.muted}
                cursorColor={c.accent}
                accessibilityLabel="Amount in rupees"
                style={{
                  flex: 1,
                  minHeight: 72,
                  color: c.ink,
                  fontFamily: FONTS.extrabold,
                  fontSize: 38,
                  fontVariant: ["tabular-nums"],
                }}
              />
            </View>
            {errors.amount ? <FieldError>{errors.amount}</FieldError> : null}
          </View>

          <ChipRow
            label={form.type === "investment" ? "Where" : "Category"}
            error={errors.category}
          >
            {categories.isPending && <T tone="muted">Loading categories…</T>}
            {categories.isError && (
              <T tone="muted">Couldn’t load categories. Pull down on Overview to retry.</T>
            )}
            {visible.map((x) => (
              <Chip
                key={x.id}
                label={x.name}
                emoji={x.emoji}
                selected={form.categoryId === x.id}
                onPress={() => {
                  set("categoryId", x.id);
                  setErrors((e) => ({ ...e, category: undefined }));
                }}
              />
            ))}
          </ChipRow>

          <ChipRow
            label={
              form.type === "investment"
                ? "From"
                : form.type === "income"
                  ? "Received in"
                  : "Paid with"
            }
          >
            {PAYMENT_METHODS.map((m) => (
              <Chip
                key={m}
                label={PAYMENT_METHOD_LABELS[m]}
                emoji={PAYMENT_METHOD_EMOJI[m]}
                selected={form.method === m}
                onPress={() => set("method", m)}
              />
            ))}
          </ChipRow>

          <ChipRow label="When">
            <Chip
              label="Today"
              selected={form.dateChoice === "today"}
              onPress={() => set("dateChoice", "today")}
            />
            <Chip
              label="Yesterday"
              selected={form.dateChoice === "yesterday"}
              onPress={() => set("dateChoice", "yesterday")}
            />
            <Chip
              label={form.dateChoice === "pick" ? formatLongDate(form.pickedDate) : "Pick a date"}
              accessibilityLabel={
                form.dateChoice === "pick"
                  ? `Picked date: ${formatLongDate(form.pickedDate)}. Change`
                  : "Pick a date"
              }
              selected={form.dateChoice === "pick"}
              onPress={pickDate}
            />
          </ChipRow>

          <Field
            label="Note (optional)"
            value={form.note}
            onChangeText={(t) => set("note", t)}
            placeholder={form.type === "income" ? "e.g. Salary" : "e.g. Dinner with Riya"}
            maxLength={200}
          />
        </ScrollView>

        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: insets.bottom + 12,
            gap: 10,
            borderTopWidth: 2,
            borderColor: c.line,
            backgroundColor: c.surface,
          }}
        >
          {errors.submit ? (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              style={{ flexDirection: "row", gap: 8 }}
            >
              <Icon name="alert" size={20} color={c.over} />
              <T weight="medium" tone="over" style={{ flex: 1 }}>
                {errors.submit}
              </T>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {!editing && (
              <Button
                variant="secondary"
                title="Save & new"
                disabled={saving}
                onPress={() => void submit(true)}
              />
            )}
            <Button
              size="lg"
              style={{ flex: 1 }}
              title={errors.submit ? "Try again" : saveLabel}
              busy={saving}
              busyTitle="Saving…"
              onPress={() => void submit(false)}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
