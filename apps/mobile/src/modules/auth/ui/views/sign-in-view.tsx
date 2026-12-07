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
import { authClient, getSession } from "@/lib/auth-client";
import { ROUTES } from "@/lib/route-guards";
import { setSessionToken } from "@/lib/token-storage";
import { useQueryClient } from "@/lib/trpc-client";
import { runSignIn } from "@/modules/auth/lib/auth-submit";

/**
 * Mobile Sign-In view component.
 * Provides credentials authentication, token persistence, and route navigation.
 *
 * @returns Rendered sign-in view.
 * @throws Never.
 */
export function SignInView() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /**
   * Submits credentials to the auth service.
   *
   * @returns Promise resolving when sign-in completes.
   * @throws Never.
   */
  const handleSignIn = async (): Promise<void> => {
    if (!email.trim() || !password.trim()) return;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const outcome = await runSignIn(
        { email, password },
        {
          submit: (input) => authClient.signIn.email(input),
          setSessionToken,
          queryClient,
          getSession,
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
          <Text className="text-2xl font-bold text-foreground">Welcome Back</Text>
          <Text className="text-xs text-muted-foreground mt-1 text-center">
            Sign in to your Fly On account
          </Text>
        </View>

        <Card className="border-border/60 bg-card/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-base text-foreground font-semibold">Sign In</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Enter your email and password
            </CardDescription>
          </CardHeader>

          <CardContent className="gap-3">
            {errorMessage && (
              <Alert variant="destructive" icon={AlertCircle}>
                <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
              </Alert>
            )}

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
              onPress={handleSignIn}
              disabled={isLoading || !email.trim() || !password.trim()}
              className="w-full"
            >
              {isLoading ? (
                <Spinner size="small" className="text-primary-foreground" />
              ) : (
                <Text className="text-xs font-semibold text-primary-foreground">
                  Sign In
                </Text>
              )}
            </Button>

            <View className="flex-row items-center justify-center gap-1">
              <Text className="text-xs text-muted-foreground">Don&apos;t have an account?</Text>
              <Link href={ROUTES.signUp} asChild>
                <Button variant="link" className="p-0 h-auto">
                  <Text className="text-xs font-semibold text-primary">Sign Up</Text>
                </Button>
              </Link>
            </View>
          </CardFooter>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
