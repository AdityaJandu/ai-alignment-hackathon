import { type PreferenceChange, preferenceLabel, preferenceValue } from "../../lib/preferences";

export function PreferenceChanges({ changes }: { changes: readonly PreferenceChange[] }) {
  if (changes.length === 0) {
    return <p className="text-sm text-muted-foreground">No preference changes.</p>;
  }
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {changes.map(({ field, from, to }) => (
        <div key={field}>
          <dt className="font-medium">{preferenceLabel(field)}</dt>
          <dd className="text-muted-foreground">
            {preferenceValue(from)} → {preferenceValue(to)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
