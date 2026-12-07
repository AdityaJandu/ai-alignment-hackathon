/**
 * Resolves the primary tint color for native OS chrome components (such as Expo Router
 * NativeTabs) that cannot consume NativeWind CSS classes directly.
 *
 * Sourced directly from `--primary` in `apps/mobile/global.css` (`193 82% 38%` in light,
 * `194 65% 38%` in dark) as an HSL color string that React Native's color parser supports.
 *
 * @param colorScheme - Active color scheme ("light" | "dark" | null | undefined).
 * @returns HSL string matching the `--primary` definition in `global.css`.
 * @throws Never.
 */
export function getNativeTabsTintColor(colorScheme: "light" | "dark" | null | undefined): string {
  if (colorScheme === "dark") {
    return "hsl(194 65% 38%)";
  }

  return "hsl(193 82% 38%)";
}
