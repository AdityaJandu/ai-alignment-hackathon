import { Alert, AlertDescription, Button, Card, CardContent, CardHeader } from "@/components/ui";
import { Skeleton } from "@/components/ui/skeleton";

export function LoadingCard({ label }: { label: string }) {
  return (
    <Card role="status" aria-label={label}>
      <CardHeader>
        <Skeleton className="h-5 w-40" />
      </CardHeader>
      <CardContent className="space-y-3">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-2/3" />
      </CardContent>
    </Card>
  );
}

export function RequestError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
      {retry ? (
        <Button type="button" variant="outline" size="sm" className="mt-2 w-fit" onClick={retry}>
          Try again
        </Button>
      ) : null}
    </Alert>
  );
}
