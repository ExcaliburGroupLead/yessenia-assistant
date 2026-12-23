// Event shapes are closed. Do not pass user input, raw errors, URLs or environment objects.
type Operation =
  | {
      event: "server.listening";
      port: number;
      review: boolean;
      commit: string | null;
      ai: "anthropic" | "openai-compatible" | "disabled";
    }
  | { event: "server.port_changed"; port: number }
  | { event: "scheduler.completed" | "scheduler.failed"; durationMs: number }
  | {
      event:
        | "server.failed"
        | "bootstrap.failed"
        | "heartbeat.failed"
        | "dev.login_available";
    }
  | {
      event: "http.completed" | "http.interrupted";
      requestId: string;
      method: string;
      route: string;
      status: number | null;
      durationMs: number;
    };

export function recordEvent(
  level: "info" | "warn" | "error",
  operation: Operation,
  write: (line: string) => void = console.log
) {
  write(
    JSON.stringify({ timestamp: new Date().toISOString(), level, ...operation })
  );
}

export function logStartup(
  port: number,
  review: boolean,
  ai: Extract<Operation, { event: "server.listening" }>["ai"]
) {
  const sha = process.env.RAILWAY_GIT_COMMIT_SHA;
  recordEvent("info", {
    event: "server.listening",
    port,
    review,
    ai,
    commit: sha && /^[a-f0-9]{40}$/i.test(sha) ? sha.slice(0, 12) : null,
  });
}
