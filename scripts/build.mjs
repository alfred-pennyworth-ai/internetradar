import { join } from "node:path";
import { mkdir, cp, rm, writeFile, readFile } from "node:fs/promises";
const deployEnv = process.env.DEPLOY_ENV || "preview";
if (!["preview", "prod"].includes(deployEnv)) throw Error("Invalid DEPLOY_ENV");
const feedback = process.env.FEEDBACK ?? (deployEnv === "preview" ? "1" : "0");
if (!["0", "1"].includes(feedback)) throw Error("Invalid FEEDBACK");
function validatedURL(value) {
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol) || /["<>]/.test(value) || url.search || url.hash || url.username || url.password) throw Error("Invalid deployment URL");
  return url.href.replace(/\/?$/, "/");
}
const siteURL = validatedURL(process.env.SITE_URL || "https://alfred-pennyworth-ai.github.io/internetradar/");
const prodURL = validatedURL(process.env.PROD_URL || "https://alfred-pennyworth-ai.github.io/internetradar-prod/");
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
  const head = [];
  if (deployEnv === "preview" || file === "404.html") head.push('<meta name="robots" content="noindex" />');
  if (file !== "404.html") head.push(`<link rel="canonical" href="${deployEnv === "prod" ? siteURL : prodURL}${file === "index.html" ? "" : file}" />`);
  if (process.env.GITHUB_SHA) head.push(`<meta name="build-commit" content="${process.env.GITHUB_SHA.slice(0, 12).replace(/[^a-zA-Z0-9]/g, "")}" />`);
  if (feedback === "1") head.push('<link rel="stylesheet" href="assets/feedback.css" />', '<script src="assets/feedback.js" data-repo="alfred-pennyworth-ai/internetradar" defer></script>');
  if (!/<meta name="viewport"[^>]*>/.test(html)) throw Error(`Missing viewport anchor in ${file}`);
  await writeFile(join(outputDir, file), html.replaceAll("%%SITE_URL%%", () => siteURL).replace(/(<meta name="viewport"[^>]*>)/, (_, anchor) => `${anchor}\n    ${head.join("\n    ")}`));
}
const analyticsPath = join(outputDir, "assets/analytics.js");
await writeFile(analyticsPath, (await readFile(analyticsPath, "utf8")).replaceAll("%%DEPLOY_ENV%%", deployEnv));
if (feedback === "0") for (const file of ["feedback.js", "feedback.css"]) await rm(join(outputDir, "assets", file), {force: true});
const host = new URL(siteURL).hostname;
if (deployEnv === "prod" && !host.endsWith(".github.io")) await writeFile(join(outputDir, "CNAME"), `${host}\n`);
