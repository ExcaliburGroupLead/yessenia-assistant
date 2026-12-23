import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";

export default function NotFound() {
  const [, setLocation] = useLocation();

  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center">
        <p className="eyebrow mb-4">404</p>
        <h1 className="text-3xl sm:text-4xl font-medium text-white">Page not found</h1>
        <p className="text-[15px] text-muted-foreground mt-4 leading-relaxed">
          Sorry, the page you're looking for doesn't exist. It may have been moved or deleted.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Button onClick={() => setLocation("/")}>Go home</Button>
          <Button variant="outline" asChild>
            <a href="/book">Book a session</a>
          </Button>
        </div>
      </div>
    </div>
  );
}
