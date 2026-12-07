"use client";

/**
 * Sign-in form component.
 *
 * Handles email and password login via Better Auth client. On successful sign-in,
 * invalidates cached queries and routes the user to the home screen.
 */

import { AlertCircle, ArrowRight, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type SubmitEvent, useState } from "react";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Field,
  FieldGroup,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupAddon,
  Spinner,
} from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { ROUTES } from "@/lib/route-guards";
import { trpc, useQueryClient } from "@/lib/trpc-client";
import { runSignIn } from "../../lib/auth-submit";

/**
 * User login form component.
 */
export function SignInForm() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email || !password) return;

    setIsLoading(true);
    setErrorMessage(null);

    const outcome = await runSignIn(
      { email, password },
      {
        submit: (credentials) => authClient.signIn.email(credentials),
        queryClient,
        getSession: () => queryClient.query(trpc.auth.viewer.queryOptions()),
      },
    );

    if (outcome.ok) {
      router.push(outcome.route);
      return;
    }

    setErrorMessage(outcome.error);
    setIsLoading(false);
  };

  return (
    <Card className="border-border/60 bg-card/60 backdrop-blur">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg font-semibold text-foreground">Sign In</CardTitle>
        <CardDescription className="text-xs text-muted-foreground">
          Enter your credentials to continue.
        </CardDescription>
      </CardHeader>

      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          {errorMessage && (
            <Alert variant="destructive" className="py-2.5">
              <AlertCircle className="size-4" />
              <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
            </Alert>
          )}

          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="signin-email" className="text-xs font-medium">
                Email Address
              </FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <Mail />
                </InputGroupAddon>
                <Input
                  id="signin-email"
                  type="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="pl-9 h-9 text-xs"
                  autoComplete="email"
                  disabled={isLoading}
                />
              </InputGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor="signin-password" className="text-xs font-medium">
                Password
              </FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <Lock />
                </InputGroupAddon>
                <Input
                  id="signin-password"
                  type="password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="pl-9 h-9 text-xs"
                  autoComplete="current-password"
                  disabled={isLoading}
                />
              </InputGroup>
            </Field>
          </FieldGroup>
        </CardContent>

        <CardFooter className="flex flex-col gap-3 pt-2">
          <Button
            type="submit"
            className="w-full gap-2 text-xs font-semibold"
            disabled={isLoading || !email || !password}
          >
            {isLoading ? (
              <>
                <Spinner className="size-3.5 text-primary-foreground" />
                <span>Authenticating...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="size-3.5" />
              </>
            )}
          </Button>

          <p className="text-center text-xs text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link
              href={ROUTES.signUp}
              className="font-medium text-primary hover:text-primary/80 underline underline-offset-4"
            >
              Sign up
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}
