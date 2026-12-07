import { useId, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  FieldGroup,
  FieldLabel,
  Input,
} from "@/components/ui";
import { trpc, useMutation } from "@/lib/trpc-client";
import { RequestError } from "./request-state";

export function EraseProfile({ onErased }: { onErased: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const id = useId();
  const erase = useMutation(trpc.persona.erase.mutationOptions({ onSuccess: onErased }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-lg">Profile data</h2>
        </CardTitle>
        <CardDescription>
          Erase your Persona OS profile and start over with the same account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog
          open={open}
          onOpenChange={(next) => {
            if (erase.isPending) return;
            setOpen(next);
            setConfirmation("");
            erase.reset();
          }}
        >
          <AlertDialogTrigger render={<Button type="button" variant="destructive" />}>
            Erase profile
          </AlertDialogTrigger>
          <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>Erase your profile?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently erases your saved profile, version history, feedback proposals,
                memory, projects and imported evaluation results from Persona OS. It also revokes
                your connection credentials. You stay signed in.
              </AlertDialogDescription>
              <p className="text-sm text-muted-foreground">
                Backups follow their retention schedule. Manage copies in connected apps directly in
                those apps.
              </p>
            </AlertDialogHeader>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={id}>Type erase to confirm</FieldLabel>
                <Input
                  id={id}
                  value={confirmation}
                  autoComplete="off"
                  disabled={erase.isPending}
                  onChange={(event) => setConfirmation(event.currentTarget.value)}
                />
              </Field>
            </FieldGroup>
            {erase.isError ? (
              <RequestError message="Could not confirm erasure. Try again." />
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={erase.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={confirmation !== "erase" || erase.isPending}
                onClick={() => erase.mutate({ confirmation: "erase" })}
              >
                {erase.isPending ? "Erasing profile…" : "Permanently erase profile"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
