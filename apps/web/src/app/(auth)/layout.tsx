import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui";

/**
 * Getting-Started Route Group Shell (`(auth)`).
 * Wraps `/sign-in`, `/sign-up` and the two `/onboarding/*` steps. Guards live on the pages
 * and onboarding layout because each screen ejects a different session state.
 */
export default function AuthGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-3xl space-y-6">
        <div className="text-center">
          <Badge
            variant="outline"
            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full border-primary/30 bg-primary/10 text-primary text-xs font-mono font-medium"
          >
            <ShieldCheck className="size-3.5" />
            <span>Vantage Intelligence Platform</span>
          </Badge>
        </div>
        {children}
      </div>
    </main>
  );
}
