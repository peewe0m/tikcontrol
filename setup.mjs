import { randomBytes } from "node:crypto";
import {
  writeFileSync,
  existsSync,
  readFileSync,
  appendFileSync,
} from "node:fs";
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

if (!/^TIK_SETUP_CODE=/m.test(readFileSync(".env", "utf8"))) {
  appendFileSync(
    ".env",
    "\nTIK_SETUP_CODE=" + randomBytes(24).toString("hex") + "\n",
  );
  console.log(
    "First installation only: use TIK_SETUP_CODE in your private .env to create the master account.",
  );
}
