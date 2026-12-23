// These service entry points can run only the isolated, fictional drill.
// No public URL, trial DB, provider key or ordinary application environment.
import {
  constants,
  openSync,
  closeSync,
  fstatSync,
  readFileSync,
} from "node:fs";
import { once } from "node:events";

export function verify(ok) {
  if (!ok) throw Error("Private service unavailable");
}
export function fields(input, names) {
  verify(
    input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.keys(input).length === names.length &&
      names.every(name => Object.hasOwn(input, name))
  );
}
export function material(value) {
  verify(
    typeof value === "string" &&
      /^[a-f0-9]{64}$/.test(value) &&
      value !== "0".repeat(64)
  );
  return Buffer.from(value, "hex");
}
const domain = role => "inbox-fixture-" + role + ".railway.internal";
const hostFor = (local, role) => (local ? "127.0.0.1" : domain(role));
export function identity(value) {
  fields(value, ["ca", "key", "cert"]);
  verify(
    [value.ca, value.key, value.cert].every(
      item => typeof item === "string" && item.length > 0
    )
  );
  return value;
}

function localInput(path) {
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  );
  try {
    const st = fstatSync(fd);
    verify(
      st.isFile() &&
        st.nlink === 1 &&
        st.uid === process.getuid() &&
        !(st.mode & 0o077) &&
        st.size < 65536
    );
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}

export function configuration(role, allowed) {
  process.umask(0o077);
  process.on("uncaughtException", () => process.exit(1));
  process.on("unhandledRejection", () => process.exit(1));
  verify(
    !Object.keys(process.env).some(k =>
      /^(DATABASE_URL|MYSQL|TWILIO|GOOGLE|OPENAI|STRIPE|RESEND|SMS_INBOX_|RAILWAY_PUBLIC_DOMAIN|RAILWAY_TCP_PROXY_DOMAIN|NODE_TLS_REJECT_UNAUTHORIZED)/.test(
        k
      )
    )
  );
  const local = process.argv[2] === "--local";
  if (local)
    verify(
      !process.env.RAILWAY_PROJECT_ID &&
        !process.env.INBOX_FIXTURE &&
        process.argv.length === 4
    );
  else
    verify(
      process.argv.length === 2 &&
        process.env.RAILWAY_PRIVATE_DOMAIN === domain(role) &&
        process.env.RAILWAY_ENVIRONMENT_NAME === "isolated-inbox-fixture" &&
        process.getuid() !== 0
    );
  const raw = local ? localInput(process.argv[3]) : process.env.INBOX_FIXTURE;
  delete process.env.INBOX_FIXTURE;
  verify(raw && raw.length < 65536);
  const input = JSON.parse(raw);
  fields(input, ["profile", "role", ...allowed]);
  verify(input.profile === "synthetic-only-v1" && input.role === role);
  return { local, input };
}

export function sql(local, db, user, authority = false) {
  fields(db, [
    "host",
    "port",
    "user",
    "database",
    "password",
    local ? "serverPublicKey" : "ca",
  ]);
  verify(
    db.host === hostFor(local, authority ? "authority" : "source") &&
      db.user === user &&
      db.database === (authority ? "inbox_authority" : "yessie_sms_v1") &&
      Number.isInteger(db.port) &&
      db.port > 0 &&
      db.port <= 65535 &&
      (local || db.port === 3306) &&
      typeof db.password === "string" &&
      db.password.length >= 24
  );
  const { host, port, database, password } = db;
  const auth = local
    ? { serverPublicKey: db.serverPublicKey }
    : {
        ssl: {
          ca: db.ca,
          minVersion: "TLSv1.3",
          rejectUnauthorized: true,
          verifyIdentity: true,
        },
      };
  verify(
    local
      ? !!db.serverPublicKey
      : typeof db.ca === "string" && db.ca.includes("BEGIN CERTIFICATE")
  );
  return {
    host,
    port,
    database,
    user,
    password,
    ...auth,
    connectTimeout: 3000,
    multipleStatements: false,
  };
}

export async function listen(server, local, port) {
  server.listen(local ? 0 : port, local ? "127.0.0.1" : "::");
  await once(server, "listening");
  // Only the local test supervisor learns an ephemeral port. No RPC on IPC.
  if (local) process.send?.({ port: server.address().port });
}
export const workerHost = local => hostFor(local, "worker");
