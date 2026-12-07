"use client";

/**
 * Visual error state component for query and mutation failures.
 *
 * Normalizes caught errors via `@persona-os/shared`'s `parseAppError` into a user-friendly
 * card with error code classification, contextual icon, and a conditional retry action
 * if the error is marked retryable.
 */

import { AlertTriangle, Clock, RefreshCw, ShieldAlert, WifiOff } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cn,
} from "@/components/ui";
import { type AppErrorCode, parseAppError } from "@/lib/shared";

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  className?: string;
  title?: string;
}

/**
 * Returns a contextual icon element corresponding to the given application error code.
 */
function getErrorIcon(code: AppErrorCode) {
  switch (code) {
    case "UNAUTHORIZED":
    case "FORBIDDEN":
      return <ShieldAlert className="size-6 text-destructive" />;
    case "TOO_MANY_REQUESTS":
      return <Clock className="size-6 text-warning" />;
    case "NETWORK_ERROR":
      return <WifiOff className="size-6 text-muted-foreground" />;
    default:
      return <AlertTriangle className="size-6 text-destructive" />;
  }
}

/**
 * Error display card presenting normalized error title, message, and optional retry button.
 *
 * @param props.error The caught error (AppError, Error instance, or unknown value).
 * @param props.onRetry Optional callback triggered when the user clicks "Try Again".
 * @param props.className Optional container styling overrides.
 */
export function ErrorState({ error, onRetry, className, title }: ErrorStateProps) {
  const parsed = parseAppError(error);

  return (
    <Card className={cn("border-border/60 bg-card/60 backdrop-blur", className)}>
      <CardHeader className="flex flex-row items-center gap-3 space-y-0 pb-2">
        <Avatar className="flex size-10 items-center justify-center rounded-xl bg-muted">
          {getErrorIcon(parsed.code)}
        </Avatar>
        <div>
          <CardTitle className="text-sm font-semibold">{title ?? parsed.title}</CardTitle>
          <CardDescription className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Error Code:{" "}
            <Badge variant="outline" className="font-mono text-3xs px-1 py-0">
              {parsed.code}
            </Badge>
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-xs text-muted-foreground">{parsed.message}</p>
      </CardContent>
      {parsed.isRetryable && onRetry && (
        <CardFooter className="pt-0">
          <Button variant="outline" size="sm" onClick={onRetry} className="gap-2 text-xs">
            <RefreshCw className="size-3.5" />
            Try Again
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
