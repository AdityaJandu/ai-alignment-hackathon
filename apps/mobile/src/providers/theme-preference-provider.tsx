import AsyncStorage from "@react-native-async-storage/async-storage";
import { useColorScheme } from "nativewind";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

/**
 * Supported application theme preferences.
 */
export type ThemePreference = "system" | "light" | "dark";

/**
 * Context contract exposed by `ThemePreferenceProvider`.
 */
export interface ThemePreferenceContextValue {
  readonly preference: ThemePreference;
  readonly resolvedColorScheme: "light" | "dark";
  readonly setThemePreference: (preference: ThemePreference) => Promise<void>;
}

/**
 * Props accepted by `ThemePreferenceProvider`.
 */
export interface ThemePreferenceProviderProps {
  readonly children: ReactNode;
}

const STORAGE_KEY = "vantage.themePreference.v1";

const ThemePreferenceContext = createContext<ThemePreferenceContextValue | null>(null);

/**
 * Type guard verifying whether a raw string from storage is a valid `ThemePreference`.
 *
 * @param value - Raw value read from AsyncStorage.
 * @returns True when `value` is `"system"`, `"light"`, or `"dark"`.
 * @throws Never.
 */
export function isThemePreference(value: string | null): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

/**
 * Reads the persisted theme preference from AsyncStorage, defaulting to `"system"`
 * when unset, corrupt, or unreadable.
 *
 * @returns The validated `ThemePreference` to apply at startup.
 * @throws Never.
 */
async function readStoredThemePreference(): Promise<ThemePreference> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

/**
 * Restores and persists the user's theme preference across app launches and
 * synchronizes it with NativeWind's active color scheme.
 *
 * @param props - Child components rendered once the saved preference is restored.
 * @returns The provider tree, or `null` while initial storage hydration completes.
 * @throws Never.
 */
export function ThemePreferenceProvider({ children }: ThemePreferenceProviderProps) {
  const { colorScheme, setColorScheme } = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>("system");
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    void readStoredThemePreference().then((restoredPreference) => {
      if (!isMounted) {
        return;
      }

      setPreference(restoredPreference);
      setColorScheme(restoredPreference);
      setIsReady(true);
    });

    return () => {
      isMounted = false;
    };
  }, [setColorScheme]);

  const setThemePreference = useCallback(
    async (nextPreference: ThemePreference): Promise<void> => {
      setColorScheme(nextPreference);
      setPreference(nextPreference);
      await AsyncStorage.setItem(STORAGE_KEY, nextPreference);
    },
    [setColorScheme],
  );

  const resolvedColorScheme: "light" | "dark" = colorScheme === "light" ? "light" : "dark";

  const value = useMemo<ThemePreferenceContextValue>(
    () => ({
      preference,
      resolvedColorScheme,
      setThemePreference,
    }),
    [preference, resolvedColorScheme, setThemePreference],
  );

  if (!isReady) {
    return null;
  }

  return (
    <ThemePreferenceContext.Provider value={value}>{children}</ThemePreferenceContext.Provider>
  );
}

/**
 * Reads and updates the saved application appearance preference.
 *
 * @returns The active `preference`, `resolvedColorScheme`, and `setThemePreference` action.
 * @throws Error when called outside `ThemePreferenceProvider`.
 */
export function useThemePreference(): ThemePreferenceContextValue {
  const context = useContext(ThemePreferenceContext);

  if (!context) {
    throw new Error("useThemePreference must be used within ThemePreferenceProvider");
  }

  return context;
}
