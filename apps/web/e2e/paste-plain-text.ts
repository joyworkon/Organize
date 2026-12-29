import type { Locator } from "@playwright/test";

/** 只给目标元素派发粘贴事件，不读写系统剪贴板。返回浏览器是否应继续默认粘贴。 */
export function pastePlainText(target: Locator, text: string) {
  return target.evaluate((element, value) => {
    const data = new DataTransfer();
    data.setData("text/plain", value);
    const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    // Firefox 会丢弃构造函数收到的 DataTransfer。只修正测试事件，不替换站点处理逻辑。
    if (event.clipboardData?.getData("text/plain") !== value) {
      Object.defineProperty(event, "clipboardData", { value: data });
    }
    return element.dispatchEvent(event);
  }, text);
}
