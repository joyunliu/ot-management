# 安全後端與上線步驟

正式版已上線，Preview 仍使用獨立測試後端。以下保留完整部署與回復步驟，最新驗證結果見 REPORT.md。前端移除公開私鑰後必須配合新後端，不可只發布 index.html。

1. 在 Google Cloud 的服務帳號「金鑰」中撤銷原先公開的金鑰。新後端使用 Apps Script 擁有者授權，不需要另發服務帳號私鑰。舊私鑰仍在公開 Git 歷史中，刪除目前檔案無法撤銷它。請另外處理歷史清理與舊部署內容。
2. 確認已連接 Drive 帳號及備份目的地，完成私人試算表副本並核對。備份不得公開分享。正式來源的個案、預約、治療紀錄與收入不能用測試資料驗證。
3. 為隔離測試試算表建立新的 Apps Script 專案，貼入 `backend/Code.gs`；將 `shared/domain.js` 原樣貼成另一個 Apps Script 檔案 `Domain.gs`。在專案設定中顯示資訊清單，使用 `backend/appsscript.json`。時區 Asia/Taipei。請勿覆寫尚未取得原始碼的舊備份 Script。
4. 在左側「服務」新增 Google Sheets API（v4，識別碼 Sheets），確認對應 Google Cloud 專案的 Sheets API 已啟用；資訊清單已附此服務依賴。然後在 Script Properties 設定：`OT_SHEET_ID`（先用測試副本）、`OT_ALLOWED_EMAILS`（JSON Email 陣列）、`OT_PROXY_SECRET`（用密碼管理器或 `openssl rand -hex 32` 產生）。不要把值提交至 Git。授權 Email 依本次使用者確認設定。
5. 擁有者在 Apps Script 執行 `backupAndEnableWrites()`，允許 Sheets、私人 Drive 副本、寄信及外部請求權限。此函式僅複製來源，成功後設定 `OT_BACKUP_READY`；未設定前資料 API 只讀。請先檢查備份的檔案 ID、擁有權與分享狀態。
6. 部署新的 Apps Script Web App，以擁有者身分執行。若使用「任何人」執行權限，所有請求仍必須有 Vercel 後端代理密鑰，前端不直接呼叫此網址；每個資料操作再驗證伺服器端登入憑證。將部署 URL 放進 Vercel 的 `OT_BACKEND_URL`，相同代理密鑰放進 `OT_BACKEND_SECRET`。Apps Script 使用 MailApp，受免費寄信額度限制；不引入付費訂閱。
7. Vercel 設定 `OT_APP_ORIGIN` 為實際網站 origin（例如正式網站的 https 網域，沒有路徑、尾端斜線或查詢字串）。原 `GEMINI_API_KEY` 保留後端設定。預覽環境與正式環境使用各自的 origin 和 Script 部署／資料副本，不能共用正式測試資料。
8. 在隔離部署實際完成 Email 收信、OTP 到期／重寄／單次使用、關閉瀏覽器後登入保留、撤銷裝置、未登入 API 拒絕、批次操作及跨裝置同時寫入測試。測試後端的真實寄信與原子寫入、正式後端的登入與唯讀資料比對已通過，詳見 REPORT.md。正式表禁止寫入測試資料。
9. 比對正式資料備份與來源，釐清個案表過時欄位標題及任何既有重複 ID。禁止自動刪除正式重複資料。新後端會對重複／空白 ID 拒絕寫入，而不自行修復。
10. 全部驗收通過後，將正式 Script 指向正式試算表，再次建立正式私人備份，部署前後核對資料；最後才合併／發布正式前端。舊 Apps Script 端點需要取得原始碼並檢查，確認沒有匿名資料存取路徑後再決定停用方式。

## 抽成

生效月份已確認為 **2026-12**，集中於 `shared/domain.js` 的 `COMMISSION.effectiveMonth`。2026-11 及以前依舊比例，100,000 元以下仍依設定比例。顯示金額沿用既有 `Math.round`。不把新規則回寫歷史帳務。

## 持續登入的瀏覽器限制

伺服器登入憑證不設固定或閒置期限，僅儲存 token 的 SHA-256 雜湊，Cookie 使用 HttpOnly、Secure、SameSite=Strict。每次 API 成功會重新設定持續 Cookie；使用者登出或撤銷立即失效。瀏覽器可能限制 Cookie 最長保存時間（常見上限約 400 天）或自動清理網站資料，因此無法保證無限期完全未開啟網站後仍免登入。這不是伺服器的閒置登出策略。

## 備份與回復

程式碼起始提交為 `6dd21d9b3510262845c875ce3f90c9436c920185`。Cloud 私人程式碼備份位於 `/workspace/backups/ot-management-before-update.bundle`，檔案權限 600；其內容含原有敏感金鑰，禁止公開上傳。可用 `git clone /workspace/backups/ot-management-before-update.bundle /workspace/ot-management-restore` 在本機檢查原始版本。

資料回復應在暫停寫入後，比對經確認的 Drive 備份，採副本切換方式恢復；保留原始試算表及新版副本，不覆蓋刪除原始資料。程式回退與後端設定需成對回退，不能把已洩露私鑰重新發布。若需回到舊版，應先維持網站停用並完成安全修正。
