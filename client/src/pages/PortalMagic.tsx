import { trpc } from "@/lib/trpc";
import { AlertCircle, Leaf, Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { useLocation, useParams } from "wouter";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

export default function PortalMagic() {
  const params = useParams<{ token: string }>();
  const [, setLocation] = useLocation();
  const completeLogin = trpc.portal.completeLogin.useMutation();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (!params.token) return;
    completeLogin.mutate(
      { token: params.token },
      {
        onSuccess: () => {
          // Tiny delay so success state registers before redirect
          setTimeout(() => setLocation("/portal"), 300);
        },
      },
    );
  }, [params.token, completeLogin, setLocation]);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      <main className="flex-1 flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center mx-auto mb-6">
            {completeLogin.isError ? (
              <AlertCircle className="h-6 w-6 text-destructive" />
            ) : (
              <Loader2 className="h-6 w-6 text-primary animate-spin" />
            )}
          </div>

          {completeLogin.isError ? (
            <>
              <h1 className="text-3xl font-medium tracking-tight" style={serif}>
                Link unavailable
              </h1>
              <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
                {completeLogin.error?.message ??
                  "This link isn't valid or has expired. Request a new one from the sign-in page."}
              </p>
              <a
                href="/portal/login"
                className="mt-6 inline-flex items-center gap-2 text-sm text-primary hover:underline font-medium"
              >
                Back to sign-in
              </a>
            </>
          ) : completeLogin.isSuccess ? (
            <>
              <h1 className="text-3xl font-medium tracking-tight" style={serif}>
                Signed in.
              </h1>
              <p className="text-sm text-muted-foreground mt-3">
                Taking you to your portal…
              </p>
            </>
          ) : (
            <>
              <h1 className="text-3xl font-medium tracking-tight" style={serif}>
                Signing you in…
              </h1>
              <p className="text-sm text-muted-foreground mt-3">
                One moment.
              </p>
            </>
          )}
        </div>
      </main>

      <footer className="border-t py-6">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Leaf className="h-3 w-3 text-primary" />
          Yessenia's Bodywork
        </div>
      </footer>
    </div>
  );
}
