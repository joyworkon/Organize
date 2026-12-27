// 标准月历为七列，每列尽量保留 70px。空间不够先收起托盘，再单独展示详情。
// 宽度来自工作区内容盒，不含左侧导航和页面留白。
const MONTH = 7 * 70;
const DETAIL = 420;
const TRAY = 288;

export function calendarPanels(width: number, hasDetail: boolean, trayOpen: boolean) {
  const detailOnly = hasDetail && width < MONTH + DETAIL;
  const traySheet = width < MONTH + TRAY;
  const roomForBoth = width >= MONTH + TRAY + DETAIL;
  const showTray = trayOpen && !traySheet && (!hasDetail || roomForBoth);
  const remaining = width - MONTH - (showTray ? TRAY : 0);
  const detailWidth = !hasDetail || detailOnly ? "100%" as const : Math.min(remaining, 560, Math.max(DETAIL, Math.round(width * 0.4)));
  return { detailOnly, detailWidth, showTray, traySheet, roomForBoth };
}
