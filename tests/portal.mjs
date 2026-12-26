import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectPage,
  renderPage,
  defaults,
} from "../apps/web/app/portal-source.ts";
const script = '<script>const s="<button>Fake</button>";</script>';
const source =
  "<html><head>" +
  script +
  '</head><body>$(if login-by)<button onclick="login()">Go</button><button>$(name)</button>$(endif)</body></html>';
test("portal changes only static labels and preserves actions and variables", () => {
  const page = inspectPage(source);
  assert.deepEqual(
    page.buttons.map((b) => b.text),
    ["Go"],
  );
  const html = renderPage(page, { ...defaults, title: "$(name)<script>" }, [
    "A & B",
  ]);
  assert.ok(html.includes(script));
  assert.ok(
    html.includes(
      '$(if login-by)<button onclick="login()">A &amp; B</button><button>$(name)</button>$(endif)',
    ),
  );
  assert.ok(html.includes("&#36;(name)&lt;script&gt;"));
  assert.throws(() => inspectPage(html));
});
test("reject unsupported documents and unsafe style or logo values", () => {
  assert.throws(() => inspectPage("<p>invalid</p>"));
  for (const value of [{ accent: "red;}" }, { logo: "https://example.com" }])
    assert.throws(() =>
      renderPage(inspectPage(source), { ...defaults, ...value }, []),
    );
});
