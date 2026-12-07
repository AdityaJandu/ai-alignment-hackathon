# @vantage/mobile

Universal mobile application for Vantage, built with Expo SDK 58, React Native 0.88, NativeWind v4, and `@rn-primitives`.

## Features

- **Feature Parity**: Command Feed, Executive Morning Briefing, Signals by ID, and Integrations Hub matching the web experience.
- **Secure Token Boot**: Reads the bearer token from hardware `SecureStore` on launch, resolves the session through `auth.viewer`, and routes from the entry gate — a root `Suspense` spinner covers the round trip, and a network failure lands on the offline `SessionFallback` with Retry. The `SecureStore` session snapshot that used to pre-seed the TanStack Query cache was removed; the cache is always refetched, so a signed-out device can never render a stale feed.
- **Hardware-Backed Security**: Tokens stored with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` keychain accessibility (AES-256 hardware encryption).
- **Reactive State**: Shared `@vantage/api-client` queries with 3-minute stale times and pull-to-refresh invalidation.

## UI Architecture

- **Thin Routes**: Route files in `src/app/**` remain under 60 lines. They verify auth preconditions, initiate background prefetching via `firePrefetch(queryClient.query(...))`, and wrap feature views in `<Suspense>` and `<QueryErrorBoundary>`.
- **Feature Modules**: Business logic, screens (`*View`, `*ViewLoading`, `*ViewError`), mutations, and UI state live in `src/modules/<feature>` (`feed`, `integrations`, `workspace`, `auth`, `onboarding`).
- **Primitives**: UI primitives under `src/components/ui/` adopt React Native Reusables (RNR) built with NativeWind v4.
- **Single Styling Contract**: `global.css` is the semantic token source of truth. All components consume semantic utility classes (such as `text-primary`, `bg-priority-p0/10`). Native chrome tints use `getNativeTabsTintColor` in `src/lib/theme.ts`, and spinners/pull-to-refresh use `cssInterop` (`src/components/ui/spinner.tsx`), eliminating hardcoded JavaScript color tables.
- **Error Recovery**: `QueryErrorBoundary` integrates with `@tanstack/react-query`'s `QueryErrorResetBoundary` so retry actions reset query errors and trigger automatic re-execution of suspended queries without full reloads.

## Development

```bash
# Start Expo Metro bundler
pnpm dev:mobile

# Launch on iOS Simulator
pnpm dev:mobile:ios

# Launch on Android Emulator
pnpm dev:mobile:android

# Run unit tests
pnpm --filter @vantage/mobile test
```
