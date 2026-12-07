import { readdirSync, readFileSync } from "node:fs";

const files = readdirSync(new URL("../.next/static", import.meta.url), {
  recursive: true,
  encoding: "utf8",
}).filter((file) => file.endsWith(".js"));
if (files.length === 0) throw new Error("Build the web app before checking browser assets.");
const forbidden = [
  /suppress\\s\+uncertainty/,
  /verify_persona_connection/,
  /pg_advisory_xact_lock/,
  /persona_credential_reader/,
];
for (const file of files) {
  const source = readFileSync(new URL(`../.next/static/${file}`, import.meta.url), "utf8");
  if (forbidden.some((marker) => marker.test(source)))
    throw new Error(`Server-only code found in ${file}`);
}
console.log(`Checked ${files.length} browser assets for private policy and credential code.`);
