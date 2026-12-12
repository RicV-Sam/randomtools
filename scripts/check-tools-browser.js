// Run against the built site only. Never send test visits to production or advertisers.
const { chromium } = require("playwright-core");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { extname, resolve, sep } = require("node:path");
const assert = require("node:assert/strict");
const { once } = require("node:events");

const root = resolve(__dirname, "../_site");
const types = {
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".ico": "image/x-icon", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp"
};
const server = createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");
    const file = resolve(root, "." + pathname + (pathname.endsWith("/") ? "index.html" : ""));
    if (!file.startsWith(root + sep)) throw new Error("Outside build");
    const content = await readFile(file);
    res.setHeader("Content-Type", types[extname(file)] || "application/octet-stream");
    res.end(content);
  } catch {
    res.writeHead(404).end();
  }
});

async function exercise(browser, origin, width, height) {
  const context = await browser.newContext({
    viewport: { width, height }, reducedMotion: "reduce", baseURL: origin
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await context.route("**/*", route => {
    if (new URL(route.request().url()).origin !== origin) return route.abort();
    return route.continue();
  });
  page.setDefaultTimeout(6500);
  async function checkWidth() {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, page.url() + " overflows " + width + "px viewport by " + overflow);
  }
  async function position(id) {
    if (width === 390) {
      // Exercise a larger default reading size alongside the standard mobile view.
      const style = await page.addStyleTag({ content: "html { font-size: 20px }" });
      await checkWidth();
      const menu = await page.locator(".tool-mast nav a").evaluateAll(links => links.map(link => link.offsetTop));
      assert.equal(new Set(menu).size, 1, "Uneven mobile navigation at larger text size");
      for (const preset of await page.locator(".chore-presets button").all()) {
        const bounds = await preset.boundingBox();
        assert.ok(bounds.height < 60, "Preset label wraps mid-word");
      }
      const large = await page.locator(id).boundingBox();
      console.log(width, id, "at 20px starts at", Math.round(large.y), "px");
      await style.evaluate(node => node.remove());
    }
    const box = await page.locator(id).boundingBox();
    assert.ok(box && box.height >= 44, "Button too small " + id);
    console.log(width, id, "starts at", Math.round(box.y), "px");
    if (width >= 390) assert.ok(box.y < height, id + " is below first screen at " + width);
  }
  await page.goto("/");
  await checkWidth();
  await position("#spin");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.reload();
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller));
  await page.keyboard.press("Tab");
  assert.ok(await page.locator(".skip-link").evaluate(el => el.matches(":focus-visible")));
  await page.locator("#edit").press("Enter");
  await page.fill("#names", "Robin, Robin");
  await page.click("#apply");
  assert.match(await page.textContent("#nameError"), /different names/);
  await page.fill("#names", "Robin, Jules, Max");
  await page.click("#apply");
  const seen = new Set();
  for (let i = 0; i < 3; i++) {
    await page.locator("#spin").press("Enter");
    await page.waitForFunction(target => document.querySelectorAll("#sectors circle").length === target, i + 1);
    seen.add((await page.textContent("#status")).split(" ")[0]);
  }
  assert.equal(seen.size, 3);
  assert.ok(await page.isDisabled("#spin"));
  await page.click("#next");
  assert.equal(await page.textContent("#week"), "Week 2");
  await checkWidth();
  await page.click("#plan-link");
  await page.waitForSelector("#chorePeople");
  assert.equal(await page.inputValue("#chorePeople"), "Robin, Jules, Max");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("spinnit.rota.pending.v1")), null);
  assert.ok(!page.url().includes("Robin"));
  await page.click("#choreGenerate");
  assert.equal(await page.locator("#choreTableWrap section").count(), 4);
  await page.locator('[data-example="family"]').press("Enter");
  assert.equal(await page.locator("#choreTableWrap section").count(), 0);
  assert.ok(await page.isHidden("#choreActions"));
  await page.goto("/tools/chore-wheel-generator.html");
  await position("#choreGenerate");
  await page.click("#choreOptions summary");
  await page.selectOption("#choreAway", { index: 1 });
  await page.selectOption("#choreWhen", "1");
  await page.click("#choreGenerate");
  assert.ok(await page.isVisible("#chorePrint"));
  assert.match(await page.textContent("#choreTableWrap"), /is away/);
  await checkWidth();
  await page.emulateMedia({ media: "print" });
  assert.ok(await page.isHidden(".chore-editor"));
  assert.ok(await page.isVisible("#choreTableWrap"));
  await page.emulateMedia({ media: "screen" });
  await page.goto("/tools/");
  await page.fill("#tool-query", "chores");
  assert.ok(await page.isVisible('.tool-list a[href="/tools/chore-wheel-generator.html"]'));
  await page.click("#clear-search");
  await checkWidth();
  await page.goto("/tools/fair-rotation-generator.html");
  await checkWidth();
  await position("#nextTurn");
  await page.fill("#rotationItems", "Sam, Ivy, Kim");
  const people = new Set();
  for (let i = 0; i < 3; i++) {
    await page.locator("#nextTurn").press("Enter");
    people.add(await page.textContent("#rotationResult"));
  }
  assert.equal(people.size, 3);
  await page.fill("#rotationItems", "Kate, Max");
  assert.ok(await page.isHidden("#rotationPanel"));
  for (const path of ["/about.html", "/learn/", "/learn/foundation/", "/learn/everyday-life/food-home-and-family-planning/"]) {
    await page.goto(path);
    await checkWidth();
  }
  assert.deepEqual(errors, []);
  await context.close();
}

async function test() {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome" });
    for (const [w, h] of [[1440, 900], [390, 844], [320, 640]]) await exercise(browser, origin, w, h);
    const plain = await browser.newPage({ javaScriptEnabled: false });
    await plain.goto(origin + "/learn/everyday-life/letters-forms-and-official-messages/");
    assert.ok(await plain.isVisible("#letter-challenge"));
    await plain.goto(origin + "/tools/");
    assert.ok(await plain.isVisible(".tool-list a"));
    console.log("Browser checks passed.");
  } finally {
    await browser?.close();
    server.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
