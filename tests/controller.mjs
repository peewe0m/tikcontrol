import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
const { profileSettings } = createRequire(import.meta.url)(
  "../apps/web/public/tikcontrol-connector.txt",
);
const site = "https://example.test",
  fields = {
    ip: "10.10.10.1",
    port: "443",
    user: "tikcontrol",
    ca: "C:\\local.crt",
    password: "",
  };
test("one-time profile reuses credentials only for the verified destination", () => {
  assert.throws(() => profileSettings(fields, null, site, "abc"));
  const saved = profileSettings(
    { ...fields, password: "secret" },
    null,
    site,
    "abc",
  );
  assert.deepEqual(profileSettings(fields, saved, site, "abc"), saved);
  for (const change of [
    { ip: "10.10.10.2" },
    { port: "444" },
    { user: "admin" },
    { ca: "C:\\other.crt" },
  ])
    assert.throws(() =>
      profileSettings({ ...fields, ...change }, saved, site, "abc"),
    );
  assert.throws(() => profileSettings(fields, saved, site, "different"));
  assert.throws(() =>
    profileSettings(fields, saved, "https://other.test", "abc"),
  );
  assert.equal(
    profileSettings({ ...fields, password: "new" }, saved, site, "abc")
      .password,
    "new",
  );
});
test("profile rejects unsafe destinations even with a new password", () => {
  for (const change of [
    { ip: "8.8.8.8" },
    { ip: "localhost" },
    { port: "0" },
    { port: "65536" },
    { user: "admin:foo" },
    { ca: "" },
  ])
    assert.throws(() =>
      profileSettings(
        { ...fields, password: "fixture", ...change },
        null,
        site,
        "abc",
      ),
    );
});
