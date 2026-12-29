import { createCompanionServer } from "./server.mjs";
import { createBrowser } from "./browser.mjs";
import { publicHost } from "./policy.mjs";

const hosts = process.argv.slice(2).map(publicHost);
if (!hosts.length || hosts.length > 10) {
  console.error("Usage: npm start -- github.com en.wikipedia.org");
  process.exit(2);
}
const allowed = new Set(hosts);
const browser = createBrowser(allowed);
const origins = process.env.ALPHA_COMPANION_ORIGIN
  ? [process.env.ALPHA_COMPANION_ORIGIN]
  : ["http://localhost:5173", "http://127.0.0.1:5173"];
const companion = createCompanionServer({ browser, origins });
try {
  await companion.listen();
  console.log("Alpha browser companion is listening on 127.0.0.1:43131");
  console.log("Allowed hostnames: " + hosts.join(", "));
  console.log("Enter this temporary one-session pairing code ONLY in Alpha Settings → Browser companion:");
  console.log(companion.token);
  console.log("Keep this terminal and the browser on your own machine. Ctrl+C ends the session.");
} catch {
  console.error("Companion couldn't start. Port 43131 may already be in use.");
  process.exit(1);
}
async function stop() {
  await browser.close().catch(() => {});
  companion.server.close(() => process.exit(0));
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
