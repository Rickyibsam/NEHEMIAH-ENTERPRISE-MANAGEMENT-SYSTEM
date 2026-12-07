import { chromium } from "playwright";

const baseUrl = process.env.E2E_BASE_URL;
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
if (!baseUrl || !email || !password) throw new Error("E2E_BASE_URL, E2E_TEST_EMAIL and E2E_TEST_PASSWORD are required.");

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.message));

try {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator(".sidebar").waitFor({ state: "visible", timeout: 45000 });

  const modules = [
    "Overview", "My tasks", "Companies & branches", "People", "Payroll", "Finance",
    "Sales & CRM", "Procurement", "Inventory", "Projects", "Assets & Maintenance",
    "Quality & HSE", "Module centre", "Reports", "Access & security", "Settings",
    "Approvals", "Documents", "Notifications"
  ];
  const results = [];
  for (const name of modules) {
    const navButton = page.locator(".side-scroll button.nav-item").filter({ hasText: name }).first();
    await navButton.waitFor({ state: "visible", timeout: 15000 });
    await navButton.click();
    await page.locator(".page-content h1").first().waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(350);
    const heading = (await page.locator(".page-content h1").first().innerText()).trim();
    const errors = await page.locator(".platform-alert.error:visible").allInnerTexts();
    results.push({ module: name, heading, errors });
    if (errors.length) throw new Error(`${name} displayed application errors: ${errors.join(" | ")}`);
  }
  if (pageErrors.length) throw new Error("Browser runtime errors: " + pageErrors.join(" | "));
  console.log(JSON.stringify({ success: true, testedModules: results.length, results }, null, 2));
} finally {
  await context.close();
  await browser.close();
}
