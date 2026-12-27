import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { request } from "node:http";
import { once } from "node:events";
const { createBridge } = createRequire(import.meta.url)(
  "../apps/web/public/tikcontrol-connector.txt",
);
test("connector restricts origin, consumes code once and requires session", async (t) => {
  const origin = "https://dashboard.example";
  let clock = 0;
  const bridge = createBridge(
    origin,
    "12345678",
    { time: Date.now(), cpu: 5 },
    undefined,
    () => clock,
  );
  bridge.listen(0, "127.0.0.1");
  await once(bridge, "listening");
  t.after(() => bridge.close());
  const send = (path, code, site = origin) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: "127.0.0.1",
          port: bridge.address().port,
          path,
          method: path === "/pair" ? "POST" : "GET",
          headers: {
            host: "127.0.0.1:47831",
            origin: site,
            "x-tik-local": code,
          },
        },
        (res) => {
          let body = "";
          res.on("data", (b) => (body += b));
          res.on("end", () =>
            resolve({ status: res.statusCode, ...JSON.parse(body) }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });
  assert.equal(
    (await send("/pair", "12345678", "https://other.example")).status,
    403,
  );
  assert.equal((await send("/reading", "")).status, 403);
  assert.equal((await send("/pair", "00000000")).status, 401);
  const { token } = await send("/pair", "12345678");
  assert.ok(token);
  assert.equal((await send("/pair", "12345678")).status, 409);
  assert.equal((await send("/reading", token)).cpu, 5);
  assert.equal((await send("/execute", token)).status, 404);
  clock = 15 * 60000;
  assert.equal((await send("/reading", token)).status, 410);
});
