/**
 * Root Expo Router layout shell for the Vantage mobile app.
 *
 * Configures:
 * 1. Global CSS and NativeWind styles.
 * 2. SecureStore token getters for tRPC and Better Auth client headers.
 * 3. Persistent theme preference restoration, top safe-area inset handling,
 *    recovery fallback, ApiProvider, and portal hosts.
 */

import "../../global.css";

import { PortalHost } from "@rn-primitives/portal";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { cssInterop } from "nativewind";
import { Suspense } from "react";
import { View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import { SessionFallback } from "@/components/session-fallback";
import { Spinner } from "@/components/ui/spinner";
import { ApiProvider, getQueryClient } from "@/lib/trpc-client";
import "@/lib/auth-client";
import { ThemePreferenceProvider, useThemePreference } from "@/providers/theme-preference-provider";

// `@/lib/trpc-client` and `@/lib/auth-client` bind the SecureStore token getter on import,
// so the bearer header is attached before the first request leaves the root layout.

cssInterop(SafeAreaView, {
  className: "style",
});

/**
 * Renders the system status bar with foreground contrast matching the resolved theme.
 *
 * @returns Expo StatusBar component bound to the active color scheme.
 * @throws Never.
 */
function AdaptiveStatusBar() {
  const { resolvedColorScheme } = useThemePreference();

  return <StatusBar style={resolvedColorScheme === "dark" ? "light" : "dark"} />;
}

/**
 * Root Layout for Vantage Mobile.
 * Configures authentication token getters, theme preference hydration, top safe-area
 * boundary, API context provider, and base route stack.
 *
 * @returns Root application component tree.
 * @throws Never.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemePreferenceProvider>
        <SafeAreaView
          edges={["top", "left", "right"]}
          style={{ flex: 1 }}
          className="flex-1 bg-background"
        >
          <QueryErrorBoundary
            fallback={({ error, resetErrorBoundary }) => (
              <SessionFallback
                error={error}
                onRetry={() => {
                  void getQueryClient().resetQueries();
                  resetErrorBoundary();
                }}
              />
            )}
          >
            <ApiProvider>
              <Suspense
                fallback={
                  <View className="flex-1 items-center justify-center bg-background">
                    <Spinner size="small" className="text-primary" />
                  </View>
                }
              >
                <Stack screenOptions={{ headerShown: false }} />
              </Suspense>
              <AdaptiveStatusBar />
              <PortalHost />
            </ApiProvider>
          </QueryErrorBoundary>
        </SafeAreaView>
      </ThemePreferenceProvider>
    </SafeAreaProvider>
  );
}
