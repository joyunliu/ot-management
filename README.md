# OT 個案管理

沿用既有單頁介面，資料透過 Vercel API 與 Google Apps Script 安全代理。正式版已部署至 https://ot-management-rosy.vercel.app/ ，使用授權 Email 驗證碼登入；Preview 保留獨立測試資料。

- 修改、資料結構與測試結果：[docs/REPORT.md](docs/REPORT.md)
- 後端、環境變數與回復方式：[docs/SETUP.md](docs/SETUP.md)

測試：`npm install`，必要時執行 `npx playwright install chromium`，再執行 `npm test`。正式資料不能用作測試資料。

第二階段隔離測試版的功能、資料表、驗證範圍與尚待完成事項：[docs/PHASE2.md](docs/PHASE2.md)。正式版尚未包含此階段。
