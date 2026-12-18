# LineUp Helper 0.1.0 · macOS 測試版

在 Finder 直接替已分類的原片加上學員、重點、保留或淘汰標籤。適用於 macOS 13 以上的 Apple Silicon 與 Intel Mac。程式不需要登入，不會上傳或複製影片，不常駐背景。這是選配功能，網頁可以單獨使用。

## Mac Safari 專用 · 早期測試

一般影片交付請優先使用電腦版 Chrome 或 Edge，可自動建立學員資料夾。只有用 **Mac 版 Safari** 開啟 [LineUp](https://lineup.zhidea.app/)，首頁下方才會顯示「下載 Helper」，交付學員視窗才有「匯出 .lineup」。

1. 點「下載 Helper」，閱讀說明後下載 ZIP，解壓縮並將 LineUp Helper 移入「應用程式」。[GitHub 早期測試版與 SHA-256](https://github.com/zzzhilu/LineUp/releases/tag/helper-early) 可供核對。
2. 本版僅有臨時簽章，尚未經 Apple 公證。嘗試開啟後，若 Apple 無法驗證開發者或檢查惡意軟體，請按「完成」。確認檔案來源可信且未遭修改後，前往「系統設定 → 隱私權與安全性 → 安全性」，在 LineUp Helper 旁按「強制打開」並確認。若顯示已損壞或會損害電腦，請停止開啟。請勿停用系統保護。[Apple 操作說明](https://support.apple.com/zh-tw/102445)
3. 請先用 Mac 本機 APFS 上的影片副本試跑。Safari 開啟一堂課的完整資料夾、完成分類，再選「交付學員 → 匯出 .lineup」，用 Helper 開啟。即使只選一位學員，標籤檔也會包含整堂課的分類。請勿把標籤檔或備份傳給學生。舊版 v3 JSON 備份仍可由 Helper 的「開啟場次」讀取。
4. 在 Helper 選擇同一個原片資料夾，核對資料夾路徑、相符數量和每支影片的新增／移除項目。確認「套用」後才會寫入。若未匹配，請核對原資料夾、檔名、修改時間與大小，切勿手動修改清單來跳過檢查。
5. 在 Finder 核對標籤與影片。只想復原時，選擇原資料夾即可使用「復原上次同步」。關閉後重新選取相同路徑的資料夾也可復原。復原只涵蓋該資料夾最近一次有變動的同步，無法跨電腦使用。若之後有外部改動，Helper 會停止以保護新標籤。

## 版本限制

- 學員 1–8 預設為紅、黃、藍、灰、綠、橘、紫、無色。以文字名稱為準，Finder 可能使用已有的標籤顏色。個別原片可有多個學員。淘汰優先。已經有同名標籤時，Helper 會保留並避免接管該標籤。
- 透過 macOS 的檔案延伸屬性更新標籤並讀回檢查。只選取有寫入權限的本機資料夾。不要在唯一備份、相機卡、雲端同步區、exFAT 或網路磁碟上做首次測試。標籤是檔案中繼資料，複製或分享時有可能一併帶出學員姓名。
- 清單需在 32 MB 內，最多 128 支。單筆資料不符會阻止整場套用。路徑、大小及修改時間用於防止誤配，並非影片內容的密碼學校驗。使用者自行選擇資料夾，不保存永久讀寫授權。
- 本機復原紀錄含相對路徑和標籤，儲存在 App 沙盒內 Application Support/LineUpHelper/Undo。移除紀錄後無法辨認先前寫入的標籤，也無法復原。同步中斷請先重新開啟原資料夾，檢查復原狀態。

## 開發

在已安裝 Xcode 命令列工具的 Mac，於專案根目錄執行下列指令。輸出位於 .qa/helper。網頁與原生程式共用 .lineup v1 格式，slots 是零起算的學員編號。原生端會重新驗證清單。測試只使用臨時檔。

```sh
bash helper/build.sh
xcrun swiftc -swift-version 5 -parse-as-library helper/Mac/Manifest.swift helper/Mac/Engine.swift helper/Test.swift -o .qa/test
.qa/test
```

主分支更新 Helper 程式、打包腳本、圖示或建置流程時，Finder Helper 工作流程會編譯並測試、更新 GitHub 的 helper-early 預覽版附件，最後比對匿名下載的 ZIP。可從 main 手動重跑。請以發布說明連結的建置提交核對原始碼。

正式版發布前，需完成 Mac 圖形介面、資料夾讀寫授權及外接磁碟驗收，並另外以 Developer ID 簽署與公證。
