const formatter = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function Timestamp({ value }: { value: string }) {
  return <time dateTime={value}>{formatter.format(new Date(value))} UTC</time>;
}
