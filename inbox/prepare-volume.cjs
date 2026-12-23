// Optional one-shot command on an EMPTY private rehearsal volume, before
// adding INBOX_FIXTURE. No SQL, network, runtime key or service imports.
const {
  mkdirSync,
  chownSync,
  statSync,
  lstatSync,
  readdirSync,
} = require("node:fs");
const { env } = process;
try {
  const root = "/journal";
  const mount = lstatSync(root);
  if (
    process.getuid() !== 0 ||
    env.RAILWAY_ENVIRONMENT_NAME !== "isolated-inbox-fixture" ||
    env.RAILWAY_PRIVATE_DOMAIN !== "inbox-fixture-worker.railway.internal" ||
    env.RAILWAY_VOLUME_MOUNT_PATH !== root ||
    Object.keys(env).some(k =>
      /^(INBOX_FIXTURE|DATABASE_URL|MYSQL|TWILIO|STRIPE|GOOGLE|OPENAI|RESEND|SMS_INBOX_|RAILWAY_PUBLIC_DOMAIN|RAILWAY_TCP_PROXY_DOMAIN)/.test(
        k
      )
    ) ||
    !mount.isDirectory() ||
    mount.dev === statSync("/").dev ||
    mount.uid !== 0 ||
    mount.mode & 0o022 ||
    readdirSync(root).some(name => name !== "lost+found")
  )
    process.exit(1);
  // Never chown a pre-existing path or the mount itself. UID/GID 1000
  // is node in the pinned runtime image.
  mkdirSync(root + "/private", { mode: 0o700 });
  chownSync(root + "/private", 1000, 1000);
  console.log("Empty private journal directory prepared");
} catch {
  process.exit(1);
}
