import { AlertTriangle, Clock, RefreshCw, ShieldAlert, WifiOff } from "lucide-react-native";
import { View } from "react-native";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { type AppErrorCode, parseAppError } from "@/lib/shared";
import { cn } from "@/lib/utils";

export interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  className?: string;
  title?: string;
}

/**
 * Returns a contextual icon component corresponding to the given application error code.
 *
 * @param props - Icon configuration containing the error code.
 * @returns Rendered Lucide icon wrapped in RNR Icon with semantic utility styling.
 * @throws Never.
 */
function ErrorIcon({ code }: { code: AppErrorCode }) {
  switch (code) {
    case "UNAUTHORIZED":
    case "FORBIDDEN":
      return <Icon as={ShieldAlert} size={22} className="text-destructive" />;
    case "TOO_MANY_REQUESTS":
      return <Icon as={Clock} size={22} className="text-warning" />;
    case "NETWORK_ERROR":
      return <Icon as={WifiOff} size={22} className="text-muted-foreground" />;
    default:
      return <Icon as={AlertTriangle} size={22} className="text-destructive" />;
  }
}

/**
 * Native Error display card presenting normalized error title, message, and optional retry button.
 *
 * @param props - Visual properties, error object, and retry callback.
 * @returns Rendered card presenting the normalized error state.
 * @throws Never.
 */
export function ErrorState({ error, onRetry, className, title }: ErrorStateProps) {
  const parsed = parseAppError(error);

  return (
    <Card className={cn("border-border/60 bg-card/80 py-4 gap-4", className)}>
      <CardHeader className="flex-row items-center gap-3 px-4">
        <Avatar
          alt="Error status indicator"
          className="size-10 items-center justify-center rounded-xl bg-muted"
        >
          <ErrorIcon code={parsed.code} />
        </Avatar>
        <View className="flex-1">
          <CardTitle className="text-sm font-semibold text-foreground">
            {title ?? parsed.title}
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground font-mono">
            Error Code: {parsed.code}
          </CardDescription>
        </View>
      </CardHeader>
      <CardContent className="px-4">
        <Text className="text-xs text-muted-foreground">{parsed.message}</Text>
      </CardContent>
      {parsed.isRetryable && onRetry && (
        <CardFooter className="pt-0 px-4">
          <Button
            variant="outline"
            size="sm"
            onPress={onRetry}
            className="flex-row items-center gap-2"
          >
            <Icon as={RefreshCw} size={14} className="text-foreground" />
            <Text className="text-xs font-semibold text-foreground">Try Again</Text>
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
