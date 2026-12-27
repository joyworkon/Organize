import type { Page } from "@playwright/test";

export const title = "在海边做读书笔记";
export const quote = "我停下来读完了这一页";
export const lines = Array.from({ length: 60 }, (_, i) =>
  `第${i + 1}段。${i === 3 || i === 46 ? quote : ""}${"潮水慢慢退去，岩石旁的沙地留下小小的水洼。".repeat(5)}`);

export async function selectPassage(page: Page, which: number) {
  const paragraph = page.locator(".reader-content p").filter({ hasText: quote }).nth(which);
  await paragraph.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await paragraph.evaluate((el, quote) => {
    const text = el.firstChild!;
    const index = text.textContent!.indexOf(quote);
    const range = document.createRange();
    range.setStart(text, index);
    range.setEnd(text, index + quote.length);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  }, quote);
}
