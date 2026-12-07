import { View } from "react-native";
import { SignInView } from "@/modules/auth";

/**
 * Mobile Sign-In Screen.
 * Thin route orchestrator that delegates authentication presentation to SignInView.
 *
 * @returns Rendered sign-in screen.
 * @throws Never.
 */
export default function MobileSignInScreen() {
  return (
    <View className="flex-1 bg-background">
      <SignInView />
    </View>
  );
}
