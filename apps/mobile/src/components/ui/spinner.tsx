import { cssInterop } from "nativewind";
import {
  ActivityIndicator,
  type ActivityIndicatorProps,
  RefreshControl,
} from "react-native";

cssInterop(ActivityIndicator, {
  className: {
    target: "style",
    nativeStyleToProp: {
      color: true,
    },
  },
});

cssInterop(RefreshControl, {
  className: {
    target: "style",
    nativeStyleToProp: {
      tintColor: true,
    },
  },
});

export interface SpinnerProps extends ActivityIndicatorProps {
  className?: string;
}

/**
 * Semantic Spinner primitive for mobile views with NativeWind utility class support.
 *
 * @param props - Activity indicator props including className.
 * @returns Rendered ActivityIndicator styled with semantic tokens.
 * @throws Never.
 */
export function Spinner({
  className = "text-primary",
  size = "small",
  ...props
}: SpinnerProps) {
  return <ActivityIndicator size={size} className={className} {...props} />;
}

export { ActivityIndicator };

