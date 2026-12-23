// Generated for a single local rehearsal. Neither the CA nor a client
// certificate is included in a service build or passed to another job.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fingerprint } from "./sms-bridge.mjs";

export function identities() {
  const dir = mkdtempSync(join(tmpdir(), "inbox-certs-"));
  const run = (...args) =>
    execFileSync("openssl", args, { cwd: dir, stdio: "ignore" });
  const read = name => readFileSync(join(dir, name), "utf8");
  const create = [
    "-newkey",
    "ec",
    "-pkeyopt",
    "ec_paramgen_curve:prime256v1",
    "-nodes",
  ];
  try {
    run(
      "req",
      "-x509",
      ...create,
      "-keyout",
      "ca.key",
      "-out",
      "ca.pem",
      "-subj",
      "/CN=Fixture only",
      "-days",
      "1"
    );
    const ca = read("ca.pem");
    for (const kind of ["serverAuth", "clientAuth"])
      writeFileSync(
        join(dir, kind),
        "basicConstraints=critical,CA:FALSE\nextendedKeyUsage=" +
          kind +
          "\nsubjectAltName=DNS:localhost\n"
      );
    const issue = (name, kind = "clientAuth") => {
      run(
        "req",
        "-new",
        ...create,
        "-keyout",
        "leaf.key",
        "-out",
        "leaf.csr",
        "-subj",
        "/CN=" + name
      );
      run(
        "x509",
        "-req",
        "-in",
        "leaf.csr",
        "-CA",
        "ca.pem",
        "-CAkey",
        "ca.key",
        "-CAcreateserial",
        "-out",
        "leaf.pem",
        "-days",
        "1",
        "-extfile",
        kind
      );
      return { ca, cert: read("leaf.pem"), key: read("leaf.key") };
    };
    const identity = issue("fixture-worker", "serverAuth");
    const receiver = issue("fixture-rx"),
      owner = issue("fixture-review"),
      other = issue("other");
    const service = {
      identity,
      receiverPin: fingerprint(receiver.cert),
      ownerPin: fingerprint(owner.cert),
    };
    const client = (identity, port) => ({
      identity,
      workerPin: fingerprint(service.identity.cert),
      host: "127.0.0.1",
      port,
      servername: "localhost",
    });
    return { service, receiver, owner, other, client };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
