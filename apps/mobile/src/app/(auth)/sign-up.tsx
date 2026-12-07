import { View } from "react-native";
import { SignUpView } from "@/modules/auth";

/**
 * Mobile Sign-Up Screen.
 * Thin route orchestrator that delegates registration presentation to SignUpView.
 *
 * @returns Rendered sign-up screen.
 * @throws Never.
 */
export default function MobileSignUpScreen() {
  return (
    <View className="flex-1 bg-background">
      <SignUpView />
    </View>
  );
}
