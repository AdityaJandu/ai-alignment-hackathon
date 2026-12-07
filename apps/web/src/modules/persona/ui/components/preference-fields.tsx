import { useId } from "react";
import {
  Checkbox,
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  codingFields,
  globalFields,
  type PreferenceField,
  type Preferences,
  preferenceValue,
} from "../../lib/preferences";

interface PreferenceFieldsProps {
  values: Preferences;
  onChange: (values: Preferences) => void;
  emptyLabel?: string;
}

function PreferenceGroup<Group extends keyof Preferences>({
  group,
  legend,
  fields,
  values,
  onChange,
  emptyLabel,
}: PreferenceFieldsProps & {
  group: Group;
  legend: string;
  fields: readonly PreferenceField<Group>[];
}) {
  const id = useId();
  return (
    <FieldSet>
      <FieldLegend>{legend}</FieldLegend>
      <FieldGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(({ key, label, options }) => {
          const inputId = `${id}-${String(key)}`;
          return (
            <Field key={String(key)}>
              <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
              <NativeSelect
                className="w-full"
                id={inputId}
                value={String(values[group][key] ?? "")}
                onChange={(event) => {
                  const selected = options.find((option) => option === event.currentTarget.value);
                  const next = { ...values[group] };
                  if (selected === undefined) delete next[key];
                  else next[key] = selected;
                  onChange({ ...values, [group]: next });
                }}
              >
                <NativeSelectOption value="">{emptyLabel}</NativeSelectOption>
                {options.map((option) => (
                  <NativeSelectOption key={option} value={option}>
                    {preferenceValue(option)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          );
        })}
      </FieldGroup>
    </FieldSet>
  );
}

export function PreferenceFields({ emptyLabel = "Not set", ...props }: PreferenceFieldsProps) {
  return (
    <div className="space-y-6">
      <PreferenceGroup
        group="global"
        legend="General"
        fields={globalFields}
        emptyLabel={emptyLabel}
        {...props}
      />
      <PreferenceGroup
        group="coding"
        legend="Coding"
        fields={codingFields}
        emptyLabel={emptyLabel}
        {...props}
      />
    </div>
  );
}

export function LearningField({
  learning,
  onChange,
  disabled,
}: {
  learning: boolean;
  onChange: (learning: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <FieldGroup>
      <Field>
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            checked={learning}
            onCheckedChange={onChange}
            disabled={disabled}
            aria-describedby={`${id}-help`}
          />
          <FieldLabel htmlFor={id}>Allow learning proposals</FieldLabel>
        </div>
        <FieldDescription id={`${id}-help`}>
          Explicit feedback can propose a change. Each proposal needs your approval.
        </FieldDescription>
      </Field>
    </FieldGroup>
  );
}
