const fs = require("node:fs");
const ts = require("typescript");
const source = fs
  .readFileSync("apps/worker/router.ts", "utf8")
  .split("export async function poll(")[0];
const adapter = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
  },
}).outputText;
const members =
  ts.transpileModule(fs.readFileSync("apps/web/app/voucher-model.ts", "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText + fs.readFileSync("connector/members.cjs", "utf8");
fs.writeFileSync(
  "apps/web/public/tikcontrol-connector.txt",
  adapter +
    "\n" +
    members +
    "\n" +
    "\n" +
    fs.readFileSync("connector/inspection.cjs", "utf8") +
    "\n" +
    fs.readFileSync("connector/sales.cjs", "utf8") +
    "\n" +
    fs.readFileSync("connector/readiness.cjs", "utf8") +
    "\n" +
    "const controllerForm=" +
    JSON.stringify(fs.readFileSync("connector/controller.ps1", "utf8")) +
    ";\n" +
    fs.readFileSync("connector/controller.cjs", "utf8") +
    "\n" +
    fs.readFileSync("connector/desktop.cjs", "utf8"),
);
const planner = ts.transpileModule(
  fs.readFileSync("apps/web/app/planner.ts", "utf8"),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  },
).outputText;
fs.writeFileSync(
  "apps/web/public/tikcontrol-operator.txt",
  [
    adapter,
    planner,
    members,
    fs.readFileSync("connector/issue.cjs", "utf8"),
    fs.readFileSync("connector/inspection.cjs", "utf8"),
    fs.readFileSync("connector/operator.cjs", "utf8"),
  ].join("\n"),
);
