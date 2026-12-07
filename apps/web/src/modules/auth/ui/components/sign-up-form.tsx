"use client";

/**
 * Sign-up registration form component.
 *
 * Captures user name, email, and password to create a new user profile via Better Auth.
 * Upon successful registration, invalidates query cache and navigates to the home screen.
 */

import { AlertCircle, ArrowRight, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SubmitEvent } from "react";
import { useState } from "react";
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
  FieldDescription,
  FieldGroup,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupAddon,
  Spinner,
} from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { ROUTES } from "@/lib/route-guards";
import { useQueryClient } from "@/lib/trpc-client";
import { runSignUp } from "../../lib/auth-submit";

/**
 * User account creation form component.
 */
export function SignUpForm() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name || !email || !password) return;

    setIsLoading(true);
    setErrorMessage(null);

    const outcome = await runSignUp(
      { email, password },
      {
        submit: (credentials) => authClient.signUp.email({ name: name.trim(), ...credentials }),
        queryClient,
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
        <CardTitle className="text-lg font-semibold text-foreground">Create Account</CardTitle>
        <CardDescription className="text-xs text-muted-foreground">
          Register to get started.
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
              <FieldLabel htmlFor="signup-name" className="text-xs font-medium">
                Full Name
              </FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <User />
                </InputGroupAddon>
                <Input
                  id="signup-name"
                  type="text"
                  placeholder="Jane Doe"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="pl-9 h-9 text-xs"
                  autoComplete="name"
                  disabled={isLoading}
                />
              </InputGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor="signup-email" className="text-xs font-medium">
                Work Email
              </FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <Mail />
                </InputGroupAddon>
                <Input
                  id="signup-email"
                  type="email"
                  placeholder="jane@company.com"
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
              <FieldLabel htmlFor="signup-password" className="text-xs font-medium">
                Password
              </FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <Lock />
                </InputGroupAddon>
                <Input
                  id="signup-password"
                  type="password"
                  placeholder="Min. 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  className="pl-9 h-9 text-xs"
                  autoComplete="new-password"
                  disabled={isLoading}
                />
              </InputGroup>
              <FieldDescription className="text-2xs text-muted-foreground">
                Must be at least 8 characters.
              </FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>

        <CardFooter className="flex flex-col gap-3 pt-2">
          <Button
            type="submit"
            className="w-full gap-2 text-xs font-semibold"
            disabled={isLoading || !name || !email || !password}
          >
            {isLoading ? (
              <>
                <Spinner className="size-3.5 text-primary-foreground" />
                <span>Creating account...</span>
              </>
            ) : (
              <>
                <span>Create Account</span>
                <ArrowRight className="size-3.5" />
              </>
            )}
          </Button>

          <p className="text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link
              href={ROUTES.signIn}
              className="font-medium text-primary hover:text-primary/80 underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}
