const { chromium } = require(process.cwd() + '/node_modules/@playwright/test');
const fs = require('fs');
const path = require('path');
const out = path.resolve('../../docs/handoff/notes-page-header-cover-icon-2026-10-20/screenshots');
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#777"/><rect y="400" width="1200" height="400" fill="#bbb"/><circle cx="850" cy="250" r="120" fill="#eee"/></svg>';
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const width of [1440, 390]) for (const dark of [false, true]) {
    const context = await browser.newContext({ viewport: { width, height: 950 }, isMobile: width === 390, hasTouch: width === 390, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.addInitScript((dark) => { localStorage.setItem('organize:onboarded','1'); localStorage.setItem('organize-theme', dark ? 'dark' : 'light'); }, dark);
    await page.goto('http://127.0.0.1:3300/notes/note-1');
    await page.locator('.tiptap.organize-editor[contenteditable=true]').waitFor();
    await page.waitForFunction((dark) => document.documentElement.classList.contains('dark') === dark, dark);
    await page.getByLabel('上传封面图片').setInputFiles({name:'cover.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});
    await page.locator('.note-page-cover[aria-busy=false]').waitFor();
    const prefix = `${width}-${dark?'dark':'light'}`;
    const shot = async (name) => { await page.locator('textarea.note-title').focus(); await page.screenshot({path:path.join(out,`${prefix}-${name}.png`)}); };
    await shot('cover-icon');
    await page.getByRole('button',{name:'更改页面图标'}).click();
    await page.getByRole('textbox',{name:'搜索图标'}).fill('book');
    await page.screenshot({path:path.join(out,`${prefix}-picker.png`)});
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'调整封面位置',exact:true}).click();
    await page.screenshot({path:path.join(out,`${prefix}-reposition.png`)});
    await page.getByRole('button',{name:'取消',exact:true}).click();
    await page.getByRole('button',{name:'更改页面图标'}).click(); await page.getByRole('button',{name:'移除图标',exact:true}).click();
    await shot('cover-no-icon');
    await page.getByRole('button',{name:'移除封面',exact:true}).click(); await shot('no-cover-no-icon');
    await page.getByRole('button',{name:'添加图标',exact:true}).click(); await page.getByRole('button',{name:/💡 灵感/}).click(); await shot('no-cover-icon');
    console.log(prefix, 'six screenshots', await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,dark:document.documentElement.classList.contains('dark')})));
    await context.close();
  }
  await browser.close();
})();
