/**
 * Root failure fallback for the mobile shell.
 *
 * Separates a session fetch that could not reach the API from one that came back broken: the
 * first gets the offline card and a retry, the second keeps the crash card. Neither path clears
 * the bearer token, so a dropped connection never signs anyone out.
 */

import { useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { getSessionToken } from "@/lib/token-storage";
import { isOfflineSessionFailure } from "@/modules/auth/lib/offline";

export interface SessionFallbackProps {
  error: unknown;
  onRetry: () => void;
}

export function SessionFallback({ error, onRetry }: SessionFallbackProps) {
  const [hasSessionToken, setHasSessionToken] = useState(false);

  useEffect(() => {
    let active = true;
    void getSessionToken().then((token) => {
      if (active) setHasSessionToken(token !== null);
    });
    return () => {
      active = false;
    };
  }, []);

  if (isOfflineSessionFailure(error, hasSessionToken)) {
    return (
      <SafeAreaView className="flex-1 bg-background p-6">
        <ErrorState error={error} onRetry={onRetry} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm border-destructive/30 bg-destructive/10">
        <CardHeader>
          <CardTitle className="text-destructive text-base font-bold">
            Mobile Exception Encountered
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            {error instanceof Error ? error.message : "An unexpected mobile error occurred"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" size="sm" onPress={onRetry}>
            <Text className="text-xs font-semibold text-white">Restart Session</Text>
          </Button>
        </CardContent>
      </Card>
    </SafeAreaView>
  );
}
