// Bundle only this entry point for a single, private Railway Function.
// No HTTP server, imports from the site, provider calls or retry loop.
import { Database } from "bun:sqlite";
import { ensure } from "./sms-frames.mjs";
import { drill } from "./inbox-bucket-drill.mjs";

const timeout = setTimeout(() => process.exit(2), 45000);
let stage = "scope";
try {
  const {
    PILOT_BUCKET: bucket,
    PILOT_ENDPOINT: endpoint,
    PILOT_REGION: region,
    PILOT_ACCESS: accessKeyId,
    PILOT_SECRET: secretAccessKey,
    PILOT_NAME: name,
    RAILWAY_SERVICE_NAME: service,
  } = Bun.env;
  ensure(
    /^inbox-drill-[a-f0-9]{8}$/.test(name) &&
      service === name + "-once" &&
      bucket?.startsWith(name + "-") &&
      /^[a-z0-9-]+$/.test(bucket) &&
      /^https:\/\/t3\.storageapi\.dev\/?$/.test(endpoint) &&
      region &&
      accessKeyId &&
      secretAccessKey
  );
  const client = new Bun.S3Client({
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    endpoint: "https://" + bucket + ".t3.storageapi.dev",
    virtualHostedStyle: true,
    retry: 0,
  });
  let missing;
  const result = await drill(
    Database,
    {
      put: (name, bytes) => client.write(name, bytes, { retry: 0 }),
      read: async name => {
        try {
          return await client.file(name).bytes();
        } catch (error) {
          if (error?.code === "NoSuchKey" || error?.status === 404)
            missing = name;
          throw Error("Bucket read failed");
        }
      },
      missingConfirmed: name => missing === name,
      remove: name => client.delete(name),
    },
    value => {
      stage = value;
    }
  );
  console.log("INBOX_DRILL_PASS", JSON.stringify(result));
} catch {
  console.log("INBOX_DRILL_FAIL", stage);
  process.exitCode = 1;
} finally {
  clearTimeout(timeout);
}
