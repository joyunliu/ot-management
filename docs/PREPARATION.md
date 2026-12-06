# 活動與備課改動

此功能只供備課、收藏及提醒。沒有新增 SOAP、病歷、完成率或執行紀錄；備課介面已移除標記執行及活動執行歷史。既有歷史資料保留，原有治療紀錄及病歷連結不變。

## 實作
- 個案及首頁預約備課新增彈窗，只有名稱必填；訓練標籤沿用 activityTags。
- 一筆活動可同時收藏、待安排及預計下次。私有活動預設不顯示於共用活動庫。
- 建立時或事後分享；名稱正規化及包含比對提示相似活動，可選擇既有活動 ID。
- 共用資料只含通用內容；個案備註存在 assignments，跨個案獨立。
- 再做一次使用原 activityId，保留原安排及個別化欄位；同案待安排已存在時不新增。
- 清單移除只取消該 assignment；清空限定 caseId + appointmentId。
- 上下按鈕排序，支援觸控；首頁可從待安排選入本次。
- 所有操作沿用登入、備份寫入保護、版本檢查、伺服器鎖及 requestId 重試機制。

## 檔案
- shared/clinical.js：共用資料規則與寫入操作。
- phase2.js / phase2.css：首頁與個案共用介面、彈窗及手機操作。
- backend/Clinical.gs：追加欄位 migration。
- tests/preparation*.test.cjs：資料隔離、重試、持久化與桌機手機測試。
- tests/clinical-browser.test.cjs / preview-login.test.cjs：配合現有及新彈窗入口更新選取器。

## 資料變更與部署
只在 P2_activities 尾端追加 libraryScope（case 表示個案活動，空白相容既有共用活動），P2_assignments 尾端追加 sortOrder。
適合個案收藏使用既有 assignments 的 suitable 狀態。沒有新表、沒有刪除或改名欄位，預約結構不變。

2026-12-06 已核對本版私人備份、完成真實 Sheets 副本測試與正式欄位追加。Apps Script 已更新至第 5 版，網址及權限不變。
部署前應：
1. 暫停寫入並建立且核對私人試算表副本。
2. 在獨立副本更新 shared/clinical.js 對應的 ClinicalDomain.gs 及 backend/Clinical.gs。
3. 執行 migratePreparationColumns()，只追加表頭，既有列不重寫；重跑不重複新增。
4. 使用隔離後端驗收後，再備份正式資料、執行同一 migration、更新 Apps Script 部署及前端。
5. 比對原表、登入、預約、收入及病歷連結。

回復：暫停寫入，成對回退前後端版本；保留新增欄位與新版資料，舊程式只讀原欄位。若要恢復資料，採私人備份副本切換，勿清空或覆寫原表。

相似活動提示是名稱比對，不是語意搜尋。既有活動連結若會造成相同清單重複，會停止整筆交易並要求先整理關聯，保留備註。正式環境與跨真實裝置同步仍需部署端驗收。

## 本次驗證結果
- 起點：GitHub main a252770c08e9c2f06ce80bac1954cd3548faa758。
- npm test：72 通過、0 失敗（包含 Playwright 1280 / 390 桌面手機，以及既有登入、預約、收入與病歷相關回歸）。
- node --check phase2.js、shared/clinical.js 及 git diff --check 通過。
- 專案沒有 build、lint、typecheck script，也不是 TypeScript 專案，因此未宣稱執行這些不存在的指令。
- 本機測試使用虛構資料及 Apps Script / Sheets 替身；另外在私人真實 Sheets 副本通過 22 項檢查。正式 migration 已驗證僅追加兩個欄位，所有原欄位與其他表內容保留。未在正式資料寫入測試個案；正式網站登入後的人工操作及跨真實裝置驗收尚待使用者確認。

## 真實試算表部署驗證
本次已透過 Apps Script 擁有者執行，新增 backend/PreparationRelease.gs 管理員函式（不在網頁 API 白名單）。
stagePreparationRelease() 會建立本版私人備份與獨立私人測試副本，核對所有工作表的內容、公式、數字格式及網格結構，並在副本執行 22 項真實 Sheets 寫入／讀回檢查。檢查已通過，正式來源未變動。
enablePreparationRelease() 僅在本版副本通過、備份仍私人且來源與備份快照一致時追加兩個表頭，並再次核對原欄位及非目標表。若來源已變動會停止，需重新 stage；不覆蓋新資料。
備份與副本識別碼只存在私人 Script Properties，不提交至 Git。
新增 tests/preparation-release.test.cjs 驗證 migration 冪等、原資料保留及來源版本保護。
