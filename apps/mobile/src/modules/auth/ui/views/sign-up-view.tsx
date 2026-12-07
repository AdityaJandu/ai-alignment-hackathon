import { Link, useRouter } from "expo-router";
import { AlertCircle } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { authClient } from "@/lib/auth-client";
import { ROUTES } from "@/lib/route-guards";
import { setSessionToken } from "@/lib/token-storage";
import { useQueryClient } from "@/lib/trpc-client";
import { runSignUp } from "@/modules/auth/lib/auth-submit";

/**
 * Mobile Sign-Up view component.
 * Allows new users to register an account and routes to workspace provisioning.
 *
 * @returns Rendered sign-up view.
 * @throws Never.
 */
export function SignUpView() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /**
   * Registers a new account with Better Auth.
   *
   * @returns Promise resolving when sign-up completes.
   * @throws Never.
   */
  const handleSignUp = async (): Promise<void> => {
    if (!name.trim() || !email.trim() || !password.trim()) return;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const outcome = await runSignUp(
        { email, password },
        {
          submit: (input) => authClient.signUp.email({ ...input, name: name.trim() }),
          setSessionToken,
          queryClient,
        },
      );

      if (!outcome.ok) {
        setErrorMessage(outcome.error);
        return;
      }

      router.replace(outcome.route);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="flex-1 justify-center px-4 bg-background"
    >
      <ScrollView
        contentContainerClassName="py-8 justify-center"
        showsVerticalScrollIndicator={false}
      >
        <View className="items-center mb-6">
          <Badge variant="outline" className="mb-2 border-primary/30">
            <Text className="text-3xs font-mono text-primary">Fly On</Text>
          </Badge>
          <Text className="text-2xl font-bold text-foreground">Create Account</Text>
          <Text className="text-xs text-muted-foreground mt-1 text-center">
            Sign up for Fly On
          </Text>
        </View>

        <Card className="border-border/60 bg-card/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-base text-foreground font-semibold">Sign Up</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Enter your details to create an account
            </CardDescription>
          </CardHeader>

          <CardContent className="gap-3">
            {errorMessage && (
              <Alert variant="destructive" icon={AlertCircle}>
                <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
              </Alert>
            )}

            <View className="gap-1.5">
              <Label className="text-xs font-medium text-foreground">Full Name</Label>
              <Input
                placeholder="Jane Doe"
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                editable={!isLoading}
              />
            </View>

            <View className="gap-1.5">
              <Label className="text-xs font-medium text-foreground">Work Email</Label>
              <Input
                placeholder="executive@company.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!isLoading}
              />
            </View>

            <View className="gap-1.5">
              <Label className="text-xs font-medium text-foreground">Password</Label>
              <Input
                placeholder="••••••••••••"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                editable={!isLoading}
              />
            </View>
          </CardContent>

          <CardFooter className="flex-col gap-3 pt-2">
            <Button
              onPress={handleSignUp}
              disabled={isLoading || !name.trim() || !email.trim() || !password.trim()}
              className="w-full"
            >
              {isLoading ? (
                <Spinner size="small" className="text-primary-foreground" />
              ) : (
                <Text className="text-xs font-semibold text-primary-foreground">
                  Create Account
                </Text>
              )}
            </Button>

            <View className="flex-row items-center justify-center gap-1">
              <Text className="text-xs text-muted-foreground">Already have an account?</Text>
              <Link href={ROUTES.signIn} asChild>
                <Button variant="link" className="p-0 h-auto">
                  <Text className="text-xs font-semibold text-primary">Sign In</Text>
                </Button>
              </Link>
            </View>
          </CardFooter>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
