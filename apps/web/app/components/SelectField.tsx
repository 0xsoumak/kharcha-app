import { Select } from "@base-ui/react/select";
import { Icon } from "./Icon";

export interface SelectOption {
  value: string;
  label: string;
  emoji?: string;
}
export interface SelectGroup {
  group: string;
  options: SelectOption[];
}
type Entry = SelectOption | SelectGroup;

const isGroup = (e: Entry): e is SelectGroup => "group" in e;

/**
 * Base UI select with a visible label. Keyboard: Enter/Space/↓ opens, arrows
 * move, type-ahead jumps, Esc closes. Base UI handles the listbox ARIA.
 */
export function SelectField({
  label,
  value,
  onChange,
  options,
  className = "",
  hideLabel = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Entry[];
  className?: string;
  hideLabel?: boolean;
}) {
  const flat = options.flatMap((e) => (isGroup(e) ? e.options : [e]));
  const items = flat.map((o) => ({ value: o.value, label: o.label }));
  const selected = flat.find((o) => o.value === value);

  return (
    <Select.Root value={value} onValueChange={(v) => v != null && onChange(v)} items={items}>
      <div className={className}>
        <Select.Label className={hideLabel ? "sr-only" : "label"}>{label}</Select.Label>
        <Select.Trigger
          className={`press field-focus mt-1.5 flex h-12 w-full cursor-pointer items-center gap-2 rounded-2xl border-2 border-edge bg-surface pr-3 pl-4 text-left font-semibold hover:border-ink ${
            hideLabel ? "!mt-0" : ""
          }`}
        >
          {selected?.emoji && <span aria-hidden="true">{selected.emoji}</span>}
          <Select.Value className="min-w-0 flex-1 truncate" />
          <Select.Icon className="shrink-0 text-muted transition-transform in-data-[popup-open]:rotate-180">
            <Icon name="chevronRight" size={18} className="rotate-90" />
          </Select.Icon>
        </Select.Trigger>
      </div>
      <Select.Portal>
        <Select.Positioner
          sideOffset={6}
          alignItemWithTrigger={false}
          className="z-50 outline-none"
        >
          <Select.Popup className="max-h-[min(22rem,var(--available-height))] min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-2xl border-2 border-edge bg-raised p-1.5 shadow-2xl transition-[opacity,scale] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none">
            <Select.List>
              {options.map((e) =>
                isGroup(e) ? (
                  e.options.length > 0 && (
                    <Select.Group key={e.group} className="mt-1 first:mt-0">
                      <Select.GroupLabel className="label px-3 pt-2 pb-1">
                        {e.group}
                      </Select.GroupLabel>
                      {e.options.map((o) => (
                        <Option key={o.value} o={o} />
                      ))}
                    </Select.Group>
                  )
                ) : (
                  <Option key={e.value} o={e} />
                ),
              )}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

function Option({ o }: { o: SelectOption }) {
  return (
    <Select.Item
      value={o.value}
      className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-3 font-medium outline-none select-none data-[highlighted]:bg-edge data-[selected]:text-accent"
    >
      <span className="grid w-4 shrink-0 place-items-center">
        <Select.ItemIndicator>
          <Icon name="check" size={16} strokeWidth={3} />
        </Select.ItemIndicator>
      </span>
      {o.emoji && <span aria-hidden="true">{o.emoji}</span>}
      <Select.ItemText>{o.label}</Select.ItemText>
    </Select.Item>
  );
}
