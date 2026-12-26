import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
if (!existsSync(".env")) {
  const password = randomBytes(24).toString("hex");
  writeFileSync(
    ".env",
    "POSTGRES_PASSWORD=" +
      password +
      "\nDATABASE_URL=postgresql://tikcontrol:" +
      password +
      "@127.0.0.1:5433/tikcontrol\n",
    { flag: "wx", mode: 0o600 },
  );
}
