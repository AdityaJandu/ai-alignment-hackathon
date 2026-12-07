import { Component, type ReactNode } from "react";
import { View } from "react-native";
import { ErrorState } from "@/components/error-state";
import type { FallbackProps } from "@/lib/shared";
import { QueryErrorResetBoundary } from "@/lib/trpc-client";

export type { FallbackProps };

export interface QueryErrorFallbackProps {
  error: unknown;
  resetErrorBoundary: () => void;
}

interface InnerErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
  fallback?: ReactNode | ((props: QueryErrorFallbackProps) => ReactNode);
}

interface InnerErrorBoundaryState {
  hasError: boolean;
  error: unknown;
}

/**
 * Native React class error boundary for catching rendering exceptions in mobile views.
 */
class InnerErrorBoundary extends Component<InnerErrorBoundaryProps, InnerErrorBoundaryState> {
  override state: InnerErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  /**
   * Derives error state when a descendant component throws an exception.
   *
   * @param error - Thrown error object.
   * @returns Updated boundary state with error recorded.
   * @throws Never.
   */
  static getDerivedStateFromError(error: unknown): InnerErrorBoundaryState {
    return { hasError: true, error };
  }

  /**
   * Resets the boundary state and notifies the parent TanStack Query reset handler.
   *
   * @returns Nothing.
   * @throws Never.
   */
  reset = (): void => {
    this.props.onReset?.();
    this.setState({ hasError: false, error: null });
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      if (typeof this.props.fallback === "function") {
        return this.props.fallback({
          error: this.state.error,
          resetErrorBoundary: this.reset,
        });
      }

      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <View className="flex-1 items-center justify-center p-4">
          <ErrorState error={this.state.error} onRetry={this.reset} title="Failed to load screen" />
        </View>
      );
    }

    return this.props.children;
  }
}

export interface QueryErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode | ((props: QueryErrorFallbackProps) => ReactNode);
}

/**
 * Mobile Query-aware error boundary component.
 *
 * Wraps @tanstack/react-query QueryErrorResetBoundary around a native class error
 * boundary to ensure that clicking retry clears failed useSuspenseQuery state and
 * re-triggers the query.
 *
 * @param props - Boundary child components and optional custom fallback.
 * @returns Rendered component hierarchy protected by query error recovery.
 * @throws Never.
 */
export function QueryErrorBoundary({ children, fallback }: QueryErrorBoundaryProps) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <InnerErrorBoundary onReset={reset} fallback={fallback}>
          {children}
        </InnerErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}
