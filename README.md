# 兒童職能治療個案管理

Vercel 靜態頁面搭配 Node.js API，沿用原有 Google 試算表資料。目標、評估、治療紀錄、里程碑與收入功能均保留。

## 這次更新

- Google 帳號登入，只允許 `ALLOWED_EMAILS` 中列出的帳號。所有允許帳號都存取同一份工作區，並非多租戶隔離。
- 個人裝置可保持登入 30 天；取消勾選則使用瀏覽器工作階段 Cookie（最長 8 小時）。瀏覽器的「還原工作階段」可能保留工作階段 Cookie，共用裝置使用後請登出。
- Session Cookie 經 AES-GCM 加密，設定 HttpOnly、Secure、SameSite，OAuth 驗證 state、nonce、PKCE 與 Google ID token。試算表與 AI API 都會在伺服器驗證登入。
- Google 日曆只要求 `calendar.events.readonly`、`calendar.calendarlist.readonly`。API 只接受 GET，沒有任何寫入 Google 日曆的程式。行政維護的日曆是排程來源；本系統的編輯不會寫回。
- 選取分享給登入帳號的行政日曆，預覽前 7 天至未來 60 天的事件，再確認個案配對。重複課程會記住系列配對；同名、多人或無法配對的事件需手動選擇，全天事件略過。
- 可啟用「開啟系統時自動匯入已確認配對的預約」。系統關閉時不執行背景排程。新系列先確認配對；取消事件需在預覽中確認移除。Google 調課會更新本地日期時間，保留費用及註記，不更動已完成預約。
- 依事件 ID／日曆 ID／個案 ID 防止重複匯入；相同個案日期時間的單一既有未完成預約可直接配對，多筆衝突則略過。
- 個案預設依本週實際預約分成週一到週日，可切換上週／下週，另保留完整清單和本週未排預約入口。時區為 Asia/Taipei。

## 上線前必須設定

目前版本預設拒絕未設定或未授權的登入。**不要在未設定以下項目時合併到正式分支。**

1. 在 Google Cloud 撤銷原本放在前端的服務帳號私鑰，建立新私鑰。舊值曾進入公開程式與 Git 歷史，僅刪除檔案中的值並不足夠。不要把新私鑰提交到 Git。
2. 啟用 Google Sheets API 與 Google Calendar API。保留原試算表與所有資料，服務帳號維持原表的必要讀寫權限。
3. 建立 OAuth「網頁應用程式」用戶端，設定正式回呼網址：
   `https://ot-management-rosy.vercel.app/api/auth/callback`
   預覽環境要使用自己的固定 APP_URL 並另加對應回呼網址。
4. 設定 OAuth 同意畫面，限制合適的使用者；若仍在測試模式，加入測試帳號。Google 對測試模式的日曆授權可能在 7 天後失效，系統會要求重新連接；若要長期使用，依 Google 要求完成正式發布／驗證。
5. 在 Vercel 的 Environment Variables 設定 `.env.example` 中的值：`APP_URL`、`GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`、`ALLOWED_EMAILS`、`SESSION_SECRET`、`GOOGLE_SHEET_ID`、`GOOGLE_SERVICE_ACCOUNT_EMAIL`、`GOOGLE_PRIVATE_KEY`。原有 `GEMINI_API_KEY` 繼續使用。`SESSION_SECRET` 用 `openssl rand -base64 48` 產生；更換會讓所有裝置重新登入。
6. 在「預約」工作表 **N1、O1** 加入 `Google日曆ID`、`Google事件ID`，並確認表格至少有 O 欄。不移動或刪除 A:M 現有資料。既有週期資訊 L、M 欄會完整讀寫。
7. 行政將日曆分享給允許登入的 Google 帳號，授予「查看所有活動詳細資料」即可，**不需要修改活動權限**。使用者在系統設定頁連接日曆並選取該本日曆。
8. 合併前先在具備上述設定的 Vercel Preview 驗證 Google 實際登入、重新開啟保持登入、選取行政日曆、預覽匯入、重複匯入與調課。開發測試不會接觸正式試算表或日曆。

這次不變更 Google 試算表的既有全表覆寫儲存架構；多人同時編輯仍可能互相覆蓋。建議維持單一編輯者，後續再改成有版本控制的逐筆儲存。舊版瀏覽器資料快取在升級後清除，草稿改存目前分頁的 sessionStorage，登出時清除。

日曆存取權杖與 refresh token 只存在加密的 HttpOnly Cookie，不傳給前端 JavaScript。撤銷日曆授權可到 Google 帳號「第三方應用程式與服務」移除本應用程式。移除允許信箱會立即阻擋該帳號的後續 API 請求；不影響 Google 端日曆內容。

## 固定登入網址與 Vercel Preview

`APP_URL` 必須使用已登記 Google OAuth 回呼的固定網站來源。Vercel 的 Visit 可能開啟單次部署網址；系統會先導回 `APP_URL`，再建立登入流程 Cookie 或檢查登入狀態。單次部署網址不會另建一份登入狀態，也不會使用跨網域 Cookie。

將 `APP_URL` 設定的分支網址加入書籤，避免重新建立部署後連到舊版本。使用同一個瀏覽器、保持登入選項已勾選且未清除 Cookie 時，重新開啟會沿用既有登入。無痕模式或瀏覽器主動清除網站資料仍會要求重新登入。只有 Google 明確回傳 `access_denied` 才顯示授權未完成；驗證 Cookie 遺失或逾期會另行說明，不會一律標為使用者取消。

## 本機驗證

```sh
npm ci
npm test
npm run dev
```

一般開發需要 HTTPS 與設定過的 Google OAuth 回呼網址。`npm run dev -- --demo` 可用完全虛構的資料查看版面，不登入、不讀寫正式資料；示範模式 API 禁止儲存。此模式只存在開發伺服器，不會加入正式頁面的登入判斷。

參考：[Google OAuth 網頁伺服器流程](https://developers.google.com/identity/protocols/oauth2/web-server)、[Calendar events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)。
