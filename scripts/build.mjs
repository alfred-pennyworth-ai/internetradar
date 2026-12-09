import { join } from "node:path";
import { mkdir, cp, rm, writeFile, readFile } from "node:fs/promises";
const siteURL = new URL(process.env.SITE_URL || "https://alfred-pennyworth-ai.github.io/internetradar/").href.replace(/\/?$/, "/");
if (!/^https?:/.test(siteURL) || /["<>]/.test(siteURL)) throw Error("Invalid SITE_URL");
const outputDir = process.argv[2] || "_site";
await rm(outputDir, { recursive: true, force: true });
await mkdir(join(outputDir, "data"), { recursive: true });
for (const file of ["index.html", "about.html", "404.html", "assets"])
  await cp(file, join(outputDir, file), { recursive: true });
try {
  await cp("data", join(outputDir, "data"), { recursive: true });
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  console.warn(
    "No datasets available; the site will show unavailable notices.",
  );
}
await writeFile(join(outputDir, ".nojekyll"), "");

for (const file of ["index.html", "about.html", "404.html"]) {
  const html = await readFile(join(outputDir, file), "utf8");
  await writeFile(join(outputDir, file), html.replaceAll("%%SITE_URL%%", siteURL));
}

try { await cp("CNAME", join(outputDir, "CNAME")); } catch (e) { if (e.code !== "ENOENT") throw e; }
