# 第二階段測試版交付

日期：2026-12-05（Asia/Taipei）。基準：`f312d4d`。目前僅在獨立分支及隔離測試頁實作，未合併 main、未部署正式版、未存取或改寫正式業務資料。

## 可以試用的功能

- 個案改成單頁與收合區塊，保留原有基本資料、紀錄、評估、初評報告、里程碑歷史與預約入口。常用基本資料、目前方向、具體目標、文件與下次活動預設展開。
- 共用 66 個初始能力標籤、8 類分類；可搜尋、複選、新增、改名、更改分類、封存。關聯使用 ID。既有目標的 area 原文保留，不自行推論轉換成臨床標籤。
- 具體目標直接新增、編輯、進度與完成狀態、歷史目標收合；沿用原「目標」工作表。新入口將目標文字與能力關聯以同一個 Sheets 原子交易儲存，失敗不留半筆。里程碑加入方向後可選擇編輯並建立具體目標，不自動建立。
- 每案多筆 HTTPS 文件、主要病歷、編輯與移除；個案、今日預約、預約詳情及備課有快捷入口。只處理網址，不讀取雲端文件、不改權限、不刪原始文件。
- 活動庫名稱是唯一必填，完整玩法、適用月齡、教具、引導、難度、圖片／教案／參考連結等均選填。搜尋、能力／年齡／狀態篩選、建立日期排序、每頁 20 筆、封存、分配與執行統計。
- 多人分配支援姓名搜尋、年齡排序、複選、可見個案全選、取消及筆數；可切換符合能力方向並依符合程度排序。推薦只輔助選擇，未確認不自動分配。
- 共用活動與每案安排分開。待安排、下次安排、指定有效預約、個別目標／難度／引導／備註、取消、完成、順延、再次安排。相同待安排不重建，明確「再次安排」可建立重複練習。
- 總覽直接記錄靈感，可展開能力、材料、月齡、網址與複選個案。成功清空，失敗保留，寫入前不顯示成功。
- 依共同標籤數量推薦活動，列出匹配方向、適用月齡與上次執行資訊。封存活動不列入一般推薦；未設適齡不會因此排除。
- 活動安排以預約 ID 關聯。同日多筆可區分；改期跟隨原預約，刪除或更換個案時未執行安排回待安排。預約與連動安排變更同一原子交易提交。批次複製仍只複製第一階段白名單欄位。
- 今日備課可切換日期，依預約時間排序，查看活動、個別調整、病歷與挑選入口。教具去重、展開對應個案與活動、獨立勾選準備狀態。
- 順延前顯示下一有效預約時間並確認，保留備註、難度及異動歷史；無下次預約則待安排並標記預計下次。完成後使用新安排再次練習，不搬動歷史。
- 執行時保存活動內容、能力名稱及個別化資料快照。共用內容日後修改不改歷史；標記執行不生成臨床表現或正式治療紀錄。
- 里程碑四種檢核狀態、日期、備註、每次歷史、人工標籤對應與一鍵加入方向。完整檢核延遲建立畫面，避免每次個案導航都產生大量表單。
- 不新增 AI API；收入、抽成、生效月份、預約認列與既有登入機制保留。新 API 沿用來源檢查、安全 Cookie、授權名單、ScriptLock、備份前禁止寫入、版本檢查。

## 程式碼

| 檔案 | 作用 |
|---|---|
| index.html | 原畫面與新增活動庫入口、載入整合、原分頁內容保留為可重用區塊 |
| phase2.js、phase2.css | 第二階段共用畫面與四個入口 |
| shared/clinical.js | 共用資料結構、能力分類、關聯驗證、推薦、安排、順延、執行快照與冪等命令 |
| backend/Clinical.gs | 附加資料表讀寫、測試環境初始化、原子交易與目標整合 |
| backend/Code.gs | 登入後載入第二階段、命令分派、預約異動與安排同一交易 |
| api/bridge.js | 允許經登入與來源驗證的 clinical 動作 |
| tests/clinical*.cjs | 流程、後端邏輯、桌機／手機與失敗注入測試 |
| tests/support.cjs、tests/browser.test.cjs | 隔離後端替身與原有回歸測試配合新增靜態檔案 |
| tools/preview-server.cjs | 開發專用虛構資料服務；不作為正式後端，不對外寄信 |
| package-lock.json | 鎖定既有開發依賴版本 |

## 新增資料結構

以下是待在**獨立測試試算表**初始化的工作表，本次未在任何真實試算表建立這些表。每筆安排／執行／關聯各佔獨立資料列，不塞入個案的單一儲存格。

| 工作表 | 欄位 |
|---|---|
| P2_tags | id, name, category, status, createdAt, updatedAt |
| P2_activities | id, title, description, ageMinMonths, ageMaxMonths, materials, difficultyAdjustment, guidance, referenceUrl, resourceUrl, imageUrl, notes, status, createdAt, updatedAt |
| P2_activityTags | id, activityId, tagId |
| P2_caseTags | id, caseId, tagId, createdAt |
| P2_goalTags | id, goalId, tagId |
| P2_assignments | id, caseId, activityId, appointmentId, status, plannedDate, nextAppointmentPending, individualGoal, individualDifficulty, individualGuidance, individualNotes, createdAt, updatedAt |
| P2_executions | id, assignmentId, caseId, activityId, appointmentId, executedDate, activitySnapshot, individualGoal, individualDifficulty, individualGuidance, individualNotes, createdAt |
| P2_documents | id, caseId, name, url, type, isPrimary, notes, createdAt, updatedAt |
| P2_assessments | id, caseId, milestoneId, status, date, notes, tagId, createdAt |
| P2_preparations | id, date, material, ready |
| P2_deferrals | id, assignmentId, fromAppointmentId, toAppointmentId, createdAt |
| P2_receipts | id, createdAt |

- 原八張業務表的名稱、欄位位置與資料型別保留。只允許使用者主動編輯的目標更新原表，不批次改寫原文或將舊資料重新分類。
- 舊版後端未啟用第二階段時，原功能仍可運作，新功能顯示尚未連接提示，不偷偷改用 localStorage 儲存個資。
- 關聯保留且不提供已使用標籤永久刪除。已關聯第二階段資料的個案改用暫停、已關聯標籤的目標改用已達成，避免刪除造成懸空資料。
- 執行歷史與預約解耦：預約消失不刪除執行紀錄；文件連結移除不影響 Drive。
- P2_receipts 保存提交 ID，鎖內防止重複提交；回應遺失後使用同一 ID 可安全重試。版本雜湊使用固定欄位順序，避免物件屬性順序造成假衝突。

## 里程碑檢查結果

原始位置：`index.html` 的 `MILESTONES`、`AGE_GROUP_ORDER`、`getAgeGroup`；舊評估保存在「里程碑」表。程式未註明出處、文獻或區間定義，無法確認它代表發展期間或應達標年齡，因此沒有減一歲、修改原始內容、生成新常模或自動判定能力。

沿用原區間：0–6 月、6–12 月、12–18 月、18–24 月、24–30 月、30–36 月、3–4 歲、4–5 歲、5–6 歲、6 歲以上。原資料沒有 6–9 月／9–12 月或 6–7／7–8 歲的細分內容，不補造。

以「前一個資料區間／目前年齡對應資料區間／下一個資料區間」中性標示，明示不是正式發展常模。剛滿五歲仍對應原 5–6 歲區間，前一個為 4–5 歲、下一個為原「6 歲以上」。滿六歲後使用原 6 歲以上資料，沒有下一細分區間。不能把此結果宣稱為已確認正式年齡常模。待使用者提供可信資料來源後，另行確認臨床顯示定義。

已測 3歲2月、4歲8月、5歲0月、5歲11月、6歲0月對應原區間，並檢查後端所有里程碑 ID 與保留的前端原始資料逐項一致。預設未評估；不依年齡推定已具備。

## 實際測試結果

`npm test`：**47 項通過、0 失敗**。包括第一階段既有 32 項回歸與第二階段及測試登入 15 項測試。執行環境 Node 24、Playwright、系統 Chromium。測試全部使用虛構資料與 Apps Script／Sheets 替身，不等同真實 Google 後端驗收。

| 範圍 | 實際驗證 |
|---|---|
| 桌機 1280、手機 390 | 登入、刷新維持登入、四入口新增／讀回、搜尋、多人分配、個別化設定、文件、目標、順延、完成、材料去重／勾選、無水平溢出與新增 pageerror |
| 寫入失敗與重試 | 注入交易失敗，名稱與內容保留，無半筆資料；連點僅新增一次；回應遺失用同 ID 重試不重建 |
| 關聯獨立 | A 的難度不影響 B；相同共用活動只一筆；執行保留快照，再次安排不改歷史；無效關聯阻止交易 |
| 預約連動 | 同日不同預約 ID、順延至下一筆、改期跟隨、刪除回待安排、歷史保留、未安排不誤標完成 |
| 目標 | 原表與原分類保留，文字與能力標籤同一交易，無效標籤不產生半筆目標 |
| 能力與文件 | 重複標籤拒絕、改名同步顯示與推薦、封存活動不推薦、HTTPS／禁止帶帳密、主要病歷唯一 |
| 里程碑 | 四狀態選單、人工對應、檢核歷史、加入方向不重複、不自動建目標，可編輯後選擇建立 |
| 帳號與回歸 | 未登入拒絕、OTP、撤銷、來源檢查、批次預約、年齡、收入及抽成既有案例 |
| 備份與初始化 | 無備份拒絕寫入、非 test 初始化拒絕、初始化重跑不覆寫資料 |

另已完成語法、diff 空白檢查與手機／桌機畫面檢視。正式首頁以保留 TLS 驗證的唯讀 GET 與開發前主分支比對，SHA-256 都為 `2487eb8a76f2af54b4500561c77ddf5b2df6950d591740824802c7e689400a2c`。

## 測試頁使用與限制

隔離測試頁僅有虛構個案及示範活動。優先按「直接進入測試（虛構資料）」即可進入，免填 Email 或收信。原 OTP 測試流程仍可使用：輸入欄固定 `tester@example.invalid`，按「寄送／重新寄送驗證碼」、再按「填入測試驗證碼（免收信）」並登入。此測試碼只出現在開發專用 server，不會加入正式 index 或寄到真實信箱。網站前仍有 Cloud 擁有者預覽驗證。

開發資料存在記憶體，重新整理頁面仍保留，重新啟動服務或 Cloud 回收會重設。請勿在此頁輸入真實個資或病歷。開發 server 沒有連接任何真實 Google Sheets。

啟動：`PREVIEW_ORIGIN='預覽網址的 origin，無尾斜線' node tools/preview-server.cjs`。若只在 Cloud 內開啟，省略 PREVIEW_ORIGIN 並使用 localhost:3000。此 server 不得作為正式後端。Cloud 預覽存續取決於本工作環境。

## 備份與回復

- 修改前程式碼已備份在私人工作區 `/workspace/backups/ot-before-phase2.bundle`，權限 600。完整 Git 歷史可能含舊版洩漏過的秘密，不公開此 bundle。
- 開發前基準 `f312d4d`；所有第二階段修改在獨立分支。尚未合併與部署正式站，所以本次正式版無需回退。
- 本次未連接真實試算表，沒有建立新的真實 Sheets 備份，也未對正式資料做全量前後比對；不能宣稱已完成正式資料備份驗收。
- 在真實測試表啟用前，先使用現有 `backupAndEnableWrites()` 建立擁有者私人副本，核對來源與備份。必要時以副本切換回復，保留原來源，不覆寫刪除。
- 取消測試開發時停止 server，原正式站不受影響。日後後端回退須前後端成對回退，保留新增表供核對，禁止用含舊公開私鑰的版本上線。

## 尚待完成與接上真實測試後端

**尚未完成：**真實 Google Apps Script 測試部署、真實 Sheets 寫入與備份比對、真實 Email 收信、多裝置同時寫入、長期 Cookie 與大資料量效能驗收。原有所有報告匯出／評估表單也未逐一完成全功能瀏覽器回歸。本次完整 47 項測試只涵蓋上表列明範圍，不宣稱附件每個驗收項目都已在真實環境通過。

現有環境沒有可更新測試 Apps Script 部署的授權連線或部署設定，不能從 GitHub 發布前端就推論 Sheets 後端已更新。需要確認**測試 Apps Script 專案／部署與獨立測試試算表**，才能繼續真實後端驗收。

接續步驟（僅操作獨立測試專案）：

1. 備份測試試算表；原正式 OT_SHEET_ID 不變、不重用到此測試部署。
2. 測試 Apps Script 更新 `backend/Code.gs` 為 Code.gs、`shared/domain.js` 為 Domain.gs、新增 `shared/clinical.js` 為 ClinicalDomain.gs、`backend/Clinical.gs` 為 Clinical.gs。維持原 manifest 與 Sheets API 服務。
3. Script Properties 確認獨立測試的 OT_SHEET_ID、OT_PROXY_SECRET、OT_ALLOWED_EMAILS；設定 OT_ENVIRONMENT=test。先備份並啟用寫入，再執行 `setupPhase2Test()`，讀回表頭與種子標籤。重跑不覆寫既有表；表頭不符停止。
4. 只更新測試 Web App 部署，讓 Vercel Preview 使用該測試 URL／secret 與正確 Preview origin。Production 環境變數不變。前端與新增 backend 檔案必須成套發布。
5. 在真實測試副本驗證 20 節清單、登入、錯誤回應、交易、重試、授權與備份比對。完成前不合併／部署正式版。

使用者需確認的臨床事項：里程碑原始來源及年齡區間定義；在此之前保持中性標示與人工能力分類。

正式部署狀態：**未部署第二階段**，原正式版本保留。

## 測試登入修正

測試頁增加一鍵進入虛構資料；此專用登入路由只在 `tools/preview-server.cjs` 啟用，直接建立隔離替身的測試 session，維持同源檢查與 HttpOnly Secure Cookie，不加入正式 API。原正式登入與 index.html 不變。

開發頁把必要程式合併在單一 HTML 回應，避免額外程式請求的快取／驗證狀態不一致；支援帶查詢參數重新開啟。登入中、請求逾時或程式載入失敗均直接顯示提示。

新增瀏覽器測試：以 HTTPS URL 重播本機服務，實際按一鍵登入、進入總覽、到活動庫新增、重新整理讀回、登出、模擬失敗提示與錯誤來源拒絕。這不等同已操控使用者的 Codex 內建瀏覽器。完整 npm test 47 項通過。活動順延測試固定台灣上午八點，避免執行時間跨過當日預約後產生錯誤假設。
