// Rules: CON-489 CON-491 CON-190
import { expect, test, type Page } from "@playwright/test";

const HOME = "/home/me";
const TREE: Record<string, [string, boolean][]> = {
  "/": [["home", false]], "/home": [["me", false]], [HOME]: [["Documents", false], ["empty", false]],
  [HOME + "/Documents"]: [["blog", true], ["a-very-long-folder-name-that-never-fits-on-a-small-phone-screen-at-all", false], ["shop", false]],
  [HOME + "/Documents/blog"]: [], [HOME + "/empty"]: [],
};

async function fake(page: Page, over: Record<string, object> = {}) {
  const asked: string[] = [];
  await page.route("**/console/api/folders**", async (route) => {
    const want = new URL(route.request().url()).searchParams.get("path") || HOME;
    asked.push(want);
    const path = want.length > 1 ? want.replace(/\/$/, "") : want;
    const folders = TREE[path];
    const up = path === "/" ? null : path.slice(0, path.lastIndexOf("/")) || "/";
    await route.fulfill({ json: { why: folders ? "" : "gone", path, parent: up, name: path.slice(path.lastIndexOf("/") + 1),
      choose: !!folders && path !== "/", cut: false, max: 500, home: HOME, roots: ["/"],
      folders: (folders || []).map(([name, git]) => ({ name, git })), ...over[path] } });
  });
  return asked;
}

async function open(page: Page, lang: string, theme: string) {
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  await page.goto("/console/#projects");
  await page.locator("#btn-new-project").click();
  const dlg = page.locator("dialog.np-dialog");
  await dlg.locator(".ps-source-actions .button").click();
  return { dlg, pick: page.locator("dialog.folder-dialog") };
}

const row = (pick: ReturnType<Page["locator"]>, name: string) => pick.locator(".fp-row", { has: pick.page().locator(`bdi:text-is("${name}")`) });

for (const [lang, theme, width, height] of [["en", "light", 320, 640], ["fa", "dark", 320, 640], ["fa", "light", 740, 360], ["en", "dark", 740, 360]] as const) {
  test(`CON-489 a folder is picked by taps and fills the path and the name (${lang}, ${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await fake(page);
    const { dlg, pick } = await open(page, lang, theme);
    await expect(pick.locator(".fp-path")).toHaveText(HOME);
    await expect(pick.locator(".fp-row")).toHaveCount(2);
    await row(pick, "Documents").click();
    await expect(pick.locator(".fp-path")).toHaveText(HOME + "/Documents");
    await expect(row(pick, "blog").locator(".fp-git")).toContainText("Git");
    await expect(row(pick, "shop").locator(".fp-git")).toHaveCount(0);
    // nothing scrolls sideways, also with a very long name
    expect(await pick.evaluate((el) => [el, ...el.querySelectorAll(".fp-list, .fp-bar")].every((x) => x.scrollWidth <= x.clientWidth + 1))).toBe(true);
    await expect(pick.locator(".fp-choose")).toBeInViewport();
    await pick.locator(".fp-filter").fill("BLO");
    await expect(pick.locator(".fp-row")).toHaveCount(1);
    await row(pick, "blog").click();
    await expect(pick.locator(".fp-filter")).toHaveValue("");
    await expect(pick.locator(".fp-state")).toHaveText(lang === "en" ? "No folders here." : "این پوشه زیرپوشه‌ای ندارد.");
    await pick.locator(".fp-choose").click();
    await expect(pick).toHaveCount(0);
    await expect(dlg.locator(".np-path")).toHaveValue(HOME + "/Documents/blog");
    await expect(dlg.locator("#np-name")).toHaveValue("blog");
  });
}

test("CON-489 a typed name stays, Cancel changes nothing, a row opens the picker again at its path", async ({ page }) => {
  const asked = await fake(page);
  const { dlg, pick } = await open(page, "en", "light");
  await pick.getByRole("button", { name: "Cancel" }).click();
  await expect(pick).toHaveCount(0);
  await expect(dlg.locator(".np-path")).toHaveCount(0);
  await expect(dlg.locator(".np-empty")).toBeVisible();
  await dlg.locator("#np-name").fill("Mine");
  await dlg.locator(".ps-source-actions .button").click();
  await pick.getByRole("button", { name: "Type the path" }).click();
  await expect(dlg.locator(".np-path")).toBeFocused();
  await dlg.locator(".np-path").fill(HOME + "/Documents");
  await dlg.locator(".np-browse").click();
  await expect(pick.locator(".fp-path")).toHaveText(HOME + "/Documents");
  await pick.locator(".fp-up").click();
  await expect(pick.locator(".fp-path")).toHaveText(HOME);
  await pick.locator(".fp-places .button", { hasText: "/" }).click();
  await expect(pick.locator(".fp-path")).toHaveText("/");
  await expect(pick.locator(".fp-choose")).toBeDisabled();  // a root is never a project
  await expect(pick.locator(".fp-up")).toBeDisabled();
  await pick.getByRole("button", { name: "Home", exact: true }).click();
  await row(pick, "empty").click();
  await pick.locator(".fp-choose").click();
  await expect(dlg.locator(".np-path")).toHaveValue(HOME + "/empty");
  await expect(dlg.locator("#np-name")).toHaveValue("Mine");
  // a path that cannot be listed: the picker starts at home
  await dlg.locator(".np-path").fill("/no/such");
  await dlg.locator(".np-browse").click();
  await expect(pick.locator(".fp-path")).toHaveText(HOME);
  expect(asked).toContain("/no/such");
});

for (const [lang, texts] of [["en", ["You have no permission to open this folder.", "This folder is no longer there.", "The console does not open this folder.", "The connection is lost."]],
  ["fa", ["اجازهٔ باز کردن این پوشه را ندارید.", "این پوشه دیگر وجود ندارد.", "کنسول این پوشه را باز نمی‌کند.", "اتصال قطع شده است."]]] as const) {
  test(`CON-491 the picker says why it shows no folders, and that a list was cut (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await fake(page, { [HOME]: { cut: true, max: 2 }, [HOME + "/Documents"]: { why: "permission", folders: [], choose: false } });
    const { pick } = await open(page, lang, "light");
    await expect(pick.locator(".fp-cut")).toBeVisible();
    await row(pick, "Documents").click();
    await expect(pick.locator(".fp-state")).toHaveText(texts[0]);
    await expect(pick.locator(".fp-choose")).toBeDisabled();
    await expect(pick.locator(".fp-cut")).toBeHidden();
    await pick.locator(".fp-up").click();
    await page.unroute("**/console/api/folders**");
    await fake(page, { [HOME + "/Documents"]: { why: "gone", folders: [] }, [HOME + "/empty"]: { why: "denied", folders: [] } });
    await row(pick, "Documents").click();
    await expect(pick.locator(".fp-state")).toHaveText(texts[1]);
    await pick.locator(".fp-up").click();
    await row(pick, "empty").click();
    await expect(pick.locator(".fp-state")).toHaveText(texts[2]);
    await pick.locator(".fp-up").click();
    await page.unroute("**/console/api/folders**");
    await page.route("**/console/api/folders**", (route) => route.abort());
    await row(pick, "Documents").click();
    await expect(pick.locator(".fp-state")).toContainText(texts[3]);
    await page.unroute("**/console/api/folders**");
    await fake(page);
    await pick.locator(".fp-state .button").click();  // Try again
    await expect(row(pick, "shop")).toBeVisible();
  });
}

for (const lang of ["en", "fa"]) {
  test(`CON-491 a name of the other direction stays beside its icon (${lang})`, async ({ page }) => {
    await fake(page, { [HOME]: { folders: [{ name: "shop", git: false }, { name: "وبلاگ", git: false }] } });
    const { pick } = await open(page, lang, "light");
    await expect(pick.locator(".fp-row")).toHaveCount(2);
    const gaps = await pick.locator(".fp-row").evaluateAll((rows) => rows.map((el) => {
      const icon = el.querySelector(".icon")!.getBoundingClientRect(), words = document.createRange();
      words.selectNodeContents(el.querySelector(".fp-name")!);
      const text = words.getBoundingClientRect();
      return Math.max(text.left - icon.right, icon.left - text.right);
    }));
    for (const gap of gaps) expect(gap).toBeLessThanOrEqual(24);
  });
}
