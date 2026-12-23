import { validatedUrl, verifyDns } from "./policy.mjs";

const blank = () => ({ state: "closed" });

/** Own exactly one isolated temporary Chromium context, never the owner's profile. */
export function createBrowser(allowed, { launch, resolve } = {}) {
  let browser, context, page, generation = 0, manual = false;
  let state = blank();
  const chromiumLaunch = launch ?? (async () => {
    const { chromium } = await import("playwright");
    return chromium.launch({ headless: false, chromiumSandbox: true });
  });
  async function close() {
    generation++;
    const active = browser;
    browser = context = page = undefined;
    manual = false;
    // Keep manual state if closing fails; the owner can retry or close directly.
    if (active) {
      try { await active.close(); }
      catch { browser = active; manual = true; state = {state:"manual"}; throw Error("Close failed. Close the isolated window directly or retry."); }
    }
    state = blank();
    return state;
  }
  function status() {
    if (!manual && state.state === "open" && (!page || page.isClosed()))
      state = blank();
    return { ...state };
  }

  async function open(input) {
    if (manual) throw Error("The owner controls this window. Close it before starting another preview.");
    const url = validatedUrl(input, allowed);
    await verifyDns(url.hostname, resolve);
    await close();
    const current = generation;
    // Own each local browser reference until it is installed, so late startup
    // after cancellation is cleaned up rather than becoming an orphan window.
    let instance;
    try {
      instance = await chromiumLaunch();
      if (current !== generation) { await instance.close(); throw Error("Browser open cancelled."); }
      browser = instance;
      context = await instance.newContext({ acceptDownloads: false, serviceWorkers: "block", viewport: {width: 960, height: 640} });
      if (current !== generation) throw Error("Browser open cancelled.");
      // Automated mode permits only same-host HTTPS reads. Block redirects
      // rather than trusting a destination we don't control. Browser interception
      // is defense in depth, not a network sandbox for arbitrary hostile pages.
      await context.route("**/*", async route => {
        const req = route.request();
        try {
          const target = new URL(req.url());
          if (!["GET", "HEAD"].includes(req.method()) || target.protocol !== "https:" ||
              target.hostname !== url.hostname || target.port || target.username || target.password)
            return await route.abort();
          // Use maxRedirects:0 for all allowed requests, including subresources.
          // Never follow a redirect on behalf of the owner in preview mode.
          const response = await route.fetch({ maxRedirects: 0, timeout: 15000 });
          if (response.status() >= 300 && response.status() < 400) return await route.abort();
          return await route.fulfill({ response });
        } catch { await route.abort().catch(() => {}); }
      });
      // HTTP request routing alone does not cover WebSockets. Block preview
      // sockets before any pages exist; allow normal connections only after
      // the owner deliberately takes manual control of this isolated context.
      await context.routeWebSocket("**/*", async socket => {
        if (manual) socket.connectToServer();
        else await socket.close();
      });
      page = await context.newPage();
      const response = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 20000 });
      if (current !== generation) throw Error("Browser open cancelled.");
      const observed = new URL(page.url());
      if (!response || !response.ok() || observed.origin !== url.origin)
        throw Error("The requested page could not be verified at its approved origin.");
      state = { state: "open", url: observed.origin + observed.pathname, title: (await page.title()).slice(0, 200), checkedAt: Date.now() };
      return status();
    } catch {
      if (current === generation) await close().catch(() => {});
      else if (instance) await instance.close().catch(() => {});
      throw Error("Couldn't open the approved page. Check the browser installation, sandbox, DNS, redirects and connectivity.");
    }
  }

  async function preview() {
    if (manual || state.state !== "open" || !page || page.isClosed())
      throw Error("No automatic preview is available. Open an approved page first.");
    if (new URL(page.url()).origin !== new URL(state.url).origin)
      throw Error("The page left its approved origin. Close the session.");
    const image = await page.screenshot({ type: "jpeg", quality: 55, timeout: 5000 });
    if (image.length > 750 * 1024) throw Error("The screenshot exceeds the local preview limit.");
    return { ...status(), jpeg: image.toString("base64"), checkedAt: Date.now() };
  }

  async function takeover() {
    if (manual || !context || state.state !== "open")
      throw Error("Open a browser before handing over control.");
    // This one-way action removes automation interception and read access.
    manual = true;
    state = { state: "manual" };
    await context.unrouteAll({ behavior: "wait" });
    return status();
  }

  return { status, open, preview, takeover, close };
}
