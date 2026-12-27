import { describe, expect, it } from "vitest";
import { calendarPanels } from "./calendar-panels";

describe("日历可用空间", () => {
  it.each([0, 358, 488, 744, 777])("%i 像素只开一个面板", (width) => {
    expect(calendarPanels(width, false, true)).toMatchObject({ showTray: false, traySheet: true });
    expect(calendarPanels(width, true, true)).toMatchObject({ detailOnly: true, detailWidth: "100%", showTray: false });
  });

  it("不足三栏时收起托盘并保留桌面首选项，关闭详情能原样恢复", () => {
    for (const width of [778, 909, 910, 919, 920, 1088, 1160, 1197]) {
      expect(calendarPanels(width, false, true).showTray).toBe(true);
      expect(calendarPanels(width, true, true).showTray).toBe(false);
      expect(calendarPanels(width, true, true).detailOnly).toBe(width < 910);
    }
    expect(calendarPanels(1198, true, true)).toMatchObject({ showTray: true, detailWidth: 420 });
    expect(calendarPanels(1400, true, true)).toMatchObject({ showTray: true, detailWidth: 560 });
  });

  it("并排时始终给月历留够七列", () => {
    for (let width = 490; width <= 2100; width++) {
      for (const open of [true, false]) {
        const { detailWidth, showTray } = calendarPanels(width, true, open);
        if (detailWidth === "100%") continue;
        if (detailWidth < 420 || detailWidth > 560 || width - detailWidth - (showTray ? 288 : 0) < 490) {
          throw new Error("日历面板超宽 " + width);
        }
      }
    }
  });
});
