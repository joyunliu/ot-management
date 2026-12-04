# OT 個案管理

沿用既有單頁介面，資料透過 Vercel API 與 Google Apps Script 安全代理。此更新尚待帳號授權及真實部署驗收。

- 修改、資料結構與測試結果：[docs/REPORT.md](docs/REPORT.md)
- 後端、環境變數與回復方式：[docs/SETUP.md](docs/SETUP.md)

測試：`npm install`，必要時執行 `npx playwright install chromium`，再執行 `npm test`。正式資料不能用作測試資料。
