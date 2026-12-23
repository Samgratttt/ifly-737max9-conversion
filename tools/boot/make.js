// node make.js <raw frames out> [8]: renders boot.html, one byte per pixel (needs playwright-core and Edge)
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true }), p = await b.newPage(); p.on('pageerror', e => { console.log(e.message); process.exit(1); });
  await p.goto('file:///' + path.join(__dirname, 'boot.html').replace(/\\/g, '/') + (process.argv[3] ? '?' + process.argv[3] : '')); await p.evaluate(() => document.fonts.load('700 100px "Segoe UI Variable Display"'));
  const n = await p.evaluate(() => COUNT), f = fs.openSync(process.argv[2], 'w');
  for (let i = 0; i < n; i++) fs.writeSync(f, Buffer.from(await p.evaluate(i => frame(i), i), 'base64'));
  console.log(n + ' frames'); await b.close();
})();
