# 旅費平分帳本

一個給旅行使用的「平分費用」記帳網頁：記錄誰付了什麼、多少錢、用什麼方式付，自動算出誰要付給誰、付多少，並可標記「已支付完成」。可直接部署到 GitHub Pages 公開分享，手機、電腦都能使用。

## 專案結構

```
├── index.html            網頁主體結構
├── style.css             版面樣式
├── script.js             主要邏輯
├── favicon.svg           網站圖示（瀏覽器分頁）
├── favicon-32.png        網站圖示 32×32（相容用）
├── apple-touch-icon.png  加到 iPhone 主畫面時的圖示 180×180
└── README.md             本說明文件
```

## 功能

- **新增花費**：日期、付款人、項目、金額、支付方式（現金／刷卡／行動支付）
- **家人代墊**：付款人選「其他（家人代墊）」，填代墊人姓名（例如 kobe），再選這筆「算在誰身上」（MOON 或 EMMA）。結算時算成該成員付的，畫面上會標示「kobe 代墊」；下次輸入同一個姓名會自動帶出上次的歸屬
- **記住上次輸入**：付款人與支付方式會沿用上一次的選擇，連續記帳更快
- **首頁只顯示今日明細**，並顯示今日合計；按「查看完整明細」進入完整明細頁
- **完整明細頁**：依成員分成各自一塊，顯示個人明細與小計（含代墊金額），摘要卡列出各代墊人的「代墊合計」，可依日期、支付方式篩選，底部顯示各支付方式小計（手機上下堆疊，寬螢幕左右並排）
- **點任一筆明細即可修改**，修改視窗內也能刪除（需按兩次確認，避免誤刪）
- **固定結算條**：畫面下方隨時顯示「誰付給誰多少」，點一下回到結算卡
- **已支付完成**：輸入支付日期與帳戶／方式後，這一輪紀錄會封存到「結清歷史」，之後仍可展開查看當時每一筆明細
- **多人同步**：大家輸入同一組「房間代碼」，透過 Firebase Firestore 即時看到同一份資料
- 尚未設定 Firebase 時，網站會自動改用「僅本機瀏覽器儲存」模式，介面一樣能操作，只是資料不會同步

## 結算規則

- 結算只有 **MOON 與 EMMA 兩人**：兩人各自「算在自己身上」的付款總額相減，付得少的人補差額的一半給付得多的人。
- **家人代墊**只是標註：例如 EMMA 的家人 kobe 代墊 $600，記帳時選「其他（家人代墊）」、代墊人填 kobe、算在 EMMA 身上，這 $600 就算 EMMA 付的，不會多一個人分攤，也不會除以 3。
- 代墊人姓名不可與成員同名（例如不能填 MOON），請直接從付款人選單選取成員。
- 舊版用「其他」記下、尚未指定算在誰身上的紀錄，不會計入結算，畫面上方會顯示提醒；點進去選好 MOON 或 EMMA 後才能按「已支付完成」。

### 更改成員名稱或支付方式

打開 `script.js`，找到「② 可自行調整的設定」：

```js
const MEMBERS = ['MOON', 'EMMA'];
const METHODS = ['現金', '刷卡', '行動支付'];
```

- `MEMBERS` 目前以「兩人平分」為前提，請維持兩個名字。
- 改了名字後，舊紀錄裡原本的付款人會被當成「其他」顯示，建議換名字時同時換一組新的房間代碼。

---

## 雲端同步設定教學（Firebase Firestore）

這份教學會帶你把網站從「只存在自己手機」升級成「大家看到同一份資料」。全程免費、不需要寫後端程式，大約 15 分鐘可以完成。

### 步驟一：建立 Firebase 專案

1. 瀏覽器打開 [https://console.firebase.google.com](https://console.firebase.google.com)，用 Google 帳號登入。
2. 點「新增專案」，輸入專案名稱（例如 `split-ledger`），一路「繼續」到底，不需要開啟 Google Analytics。
3. 建立完成後會進入專案主控台。

### 步驟二：建立 Firestore 資料庫

1. 左側選單點「建構」→「Firestore Database」。
2. 點「建立資料庫」。
3. 位置選擇離台灣較近的機房，例如 `asia-east1（台灣）`或 `asia-northeast1（東京）`。
4. 模式選「**正式環境模式（production mode）**」，之後我們會自己設定安全規則。

### 步驟三：設定安全規則

1. 進入 Firestore 後點上方的「規則」分頁。
2. 把內容整段換成：

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /ledgers/{roomId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

3. 點「發布」。

這代表：只要是「已登入（含匿名登入）」的使用者，都能讀寫 `ledgers` 這個集合底下的資料。因為我們接下來會開啟匿名登入，打開網站的人會自動、無感地取得一個匿名身分，不需要輸入帳號密碼。

> 提醒：這組規則沒有限制「誰能存取哪個房間代碼」，知道房間代碼的人都能讀寫該房間資料。對旅費帳本來說已經足夠，只要**房間代碼不要取得太簡單**（不要用 `1234`、`test` 這種），並且不要公開分享出去即可。
>
> 若之後想在同一個 Firebase 專案裡加其他小工具，只要程式碼用不同的 `collection('新名稱')`，就在規則裡「多加一段」`match /新名稱/{id} { allow read, write: if request.auth != null; }`，不需要動到原本 `ledgers` 那段。

### 步驟四：啟用匿名登入

1. 左側選單點「建構」→「Authentication」。
2. 點「開始使用」。
3. 在「Sign-in method」分頁，找到「匿名」，點進去選「啟用」，儲存。

### 步驟五：取得網站設定值（Firebase Config）

1. 點左上角齒輪圖示 →「專案設定」。
2. 往下捲到「你的應用程式」，點 `</>`（網頁）圖示新增一個網頁應用程式。
3. 應用程式暱稱隨意填（例如 `web`），不需要勾選 Firebase Hosting，點「註冊應用程式」。
4. 這時畫面會出現一段程式碼，裡面有一個 `firebaseConfig` 物件，長得像這樣：

```js
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "split-ledger.firebaseapp.com",
  projectId: "split-ledger",
  storageBucket: "split-ledger.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc123"
};
```

5. 把這 6 行的值**完整複製**下來。

### 步驟六：貼到 script.js

1. 用文字編輯器（記事本、VS Code 都可以）打開 `script.js`。
2. 檔案最上方就是這段：

```js
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

3. 把六個值換成你在步驟五複製的內容，存檔。

存檔後，網站上方的連線列會從「⚠ 尚未設定雲端資料庫」變成正常運作，大家輸入同一組房間代碼即可共用資料。

### 步驟七：發布到 GitHub Pages

1. 到 [GitHub](https://github.com) 建立一個新的 **public** repository，例如叫 `split-ledger`。
2. 把 `index.html`、`style.css`、`script.js`、`README.md` 與三個圖示檔（`favicon.svg`、`favicon-32.png`、`apple-touch-icon.png`）一起上傳到 repository 的根目錄（可以直接在網頁上「Add file → Upload files」拖曳上傳，所有檔案要在同一層資料夾，不能分開放）。
3. 進入 repository 的「Settings」→ 左側「Pages」。
4. 「Source」選擇 `Deploy from a branch`，Branch 選 `main` / `master`，資料夾選 `/ (root)`，儲存。
5. 等 1～2 分鐘，頁面上方會出現網址，格式像：
   `https://你的帳號.github.io/split-ledger/`
6. 把這個網址傳給同行的朋友，大家第一次都輸入**同一組房間代碼**（例如 `tokyo2026`），之後就會共用同一份紀錄。

---

## 使用小提醒

- 代墊人與家人之間的還款（例如 EMMA 之後要還 kobe）不在本帳本計算，完整明細頁的「代墊合計」可作為對帳參考。
- 房間代碼儲存在各自裝置的瀏覽器裡，之後打開網站會自動連回同一個房間；想換房間（例如開始新的一趟旅行）可以點畫面上方的「切換房間代碼」。
- 「今日」以手機本機時間的日期為準；補記前幾天的花費時，記得在「日期」欄選對日子，這些紀錄會出現在「完整明細」。
- 兩個人同一秒鐘同時新增或修改時，後存的一方會蓋掉先存的一方，建議不要同時操作。
- Firestore 免費額度（每日約 5 萬次讀取、2 萬次寫入）對旅費紀錄來說非常充裕，不會產生費用。
