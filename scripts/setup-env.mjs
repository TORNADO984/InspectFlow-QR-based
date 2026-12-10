import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
if (existsSync(".env"))
  console.log(".env already exists; keeping your configuration.");
else {
  writeFileSync(
    ".env",
    readFileSync(".env.example", "utf8").replace(
      "replace-with-a-random-secret-at-least-32-characters",
      randomBytes(32).toString("hex"),
    ),
    { mode: 0o600 },
  );
  console.log(
    ".env created with a random authentication secret. Development seed password is in .env.",
  );
}
