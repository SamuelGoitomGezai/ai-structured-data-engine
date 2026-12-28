import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  headless: true
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.url()));
  const url = new URL("../dist/review/index.html", import.meta.url).href;
  await page.goto(url);
  const click = selector => page.locator(selector).click();
  const text = selector => page.locator(selector).innerText();

  assert.equal(await text("#decision"), "Blocked");
  assert.equal(await text("mark"), "48 000 EUR");
  assert.equal(await text("#fix"), "Use EUR");
  await click("#lab");
  assert.match(await text("#verdict"), /currency differs/);
  await click("#exact");
  assert.match(await text("#verdict"), /Supported/);
  await click("#outdated");
  assert.match(await text("#verdict"), /Needs review/);
  await click("#stress");
  assert.match(await text("#metrics"), /0 . 448 false approvals/);
  await click("#close");
  await click("#replay");
  assert.deepEqual(await page.locator("#scores strong").allInnerTexts(), ["3 / 8", "7 / 8", "8 / 8"]);
  await page.locator("#cases summary").nth(6).click();
  assert.match(await text("#cases details[open]"), /Expected rejection/);
  await page.keyboard.press("Escape");
  await click("#fix");
  assert.equal(await text("#decision"), "Passed");
  assert.equal(await text("#fields del"), "USD");
  await click("#inspect");
  assert.match(await text("#changes"), /currency mismatch/);
  await click("#close");
  const download = page.waitForEvent("download");
  await click("#export");
  const audit = JSON.parse(await readFile(await (await download).path(), "utf8"));
  assert.equal(audit.records[0].initial.budgetEvidence.status, "currency_mismatch");
  assert.equal(audit.records[0].result.data.currency, "EUR");
  assert.equal(audit.passed.length, 3);
  await click("#undo");
  assert.equal(await text("#decision"), "Blocked");

  await click("#import");
  await page.fill("#batch", "broken");
  await click("#submit");
  assert.match(await text("#error"), /Invalid JSON/);
  assert.equal(await page.locator("#queue button").count(), 6);
  await click("#template");
  await click("#submit");
  assert.equal(await page.locator("#queue button").count(), 2);
  await page.setViewportSize({ width: 375, height: 812 });
  const fix = await page.locator("#fix").boundingBox();
  assert.ok(fix.y + fix.height <= page.viewportSize().height);
  await page.selectOption("#record-picker", { index: 1 });
  assert.equal(await text("#name"), "Ember Coffee");
  await page.selectOption("#record-picker", { index: 0 });
  await click("#edit");
  await page.fill("#source", "Budget: 100 to 500 EUR.");
  await click("#submit");
  assert.equal(await text("#reason"), "No single supported budget");
  assert.equal(await page.locator("#fix").isVisible(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click('a[href="#challenge"]');
  for (const decision of ["Hold for review","Approve","Approve","Hold for review","Hold for review"]) {
    await page.getByRole("button", {name:decision, exact:true}).click();
    await click(".choices button");
  }
  assert.match(await text("#round"), /5 of 5 decisions matched/);
  await click('a[href="#match"]');
  assert.match(await text("#findings"), /360.00 EUR/);
  await click("#offset");
  assert.match(await text("#findings"), /60.00 EUR – 140.00 EUR/);
  assert.match(await text("#findings"), /Discount masks/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.fill("#bills-text", "bad input");
  assert.equal(await page.locator("#findings button").count(), 0);
  await click("#compare");
  assert.match(await text("#findings"), /Invoice row 1/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.locator("#feedback").isVisible(), false);
  assert.deepEqual(requests, [url]);
  assert.deepEqual(errors, []);
  console.log("Offline review, evidence, correction, export, undo, import and mobile layout passed.");
} finally {
  await browser.close();
}
