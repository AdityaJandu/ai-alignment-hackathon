import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

/**
 * Centered empty-state container with dashed border.
 */
function Empty({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  return (
    <View
      role="region"
      aria-label="Empty state"
      className={cn(
        "border-border flex w-full flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-8",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Top container within Empty for title, icon, and description.
 */
function EmptyHeader({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  return (
    <View className={cn("flex max-w-xs flex-col items-center gap-2", className)} {...props} />
  );
}

/**
 * Icon or visual illustration container within EmptyHeader.
 */
function EmptyMedia({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  return (
    <View
      className={cn(
        "bg-muted text-foreground mb-2 flex size-10 items-center justify-center rounded-xl",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Primary title text within EmptyHeader.
 */
function EmptyTitle({
  className,
  ...props
}: React.ComponentProps<typeof Text> & React.RefAttributes<typeof Text>) {
  return (
    <Text
      role="heading"
      aria-level={3}
      className={cn("text-foreground text-center font-semibold text-base tracking-tight", className)}
      {...props}
    />
  );
}

/**
 * Explanatory helper text within EmptyHeader.
 */
function EmptyDescription({
  className,
  ...props
}: React.ComponentProps<typeof Text> & React.RefAttributes<typeof Text>) {
  return (
    <Text className={cn("text-muted-foreground text-center text-sm", className)} {...props} />
  );
}

/**
 * Bottom action slot for buttons or links within an Empty container.
 */
function EmptyContent({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  return (
    <View className={cn("flex w-full max-w-xs flex-col items-center gap-3", className)} {...props} />
  );
}

export { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle };

