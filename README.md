# 台灣霓虹街 taiwan-neon-street

![滿街都是自訂招牌的台灣雨夜街道動畫](docs/demo.gif)

**跟 AI 說幾個名字，它就幫你蓋一條台灣夜街，滿街招牌都是你的字。**

這是一個 skill。上面的動圖就是它做出來的，沒有修過圖。

## 你會拿到什麼

- **一個可以玩的網頁**：拖曳可以在街上走，點招牌可以開關燈，也可以當場輸入名字掛上去
- **一張圖和一段循環動圖**：可以直接貼到社群
- **一張張透明底的招牌**：做遊戲、影片、網站時可以拿去用（要跟 AI 說你需要）

### 另外兩種色調

| 紫色電馭 | 暖色懷舊 |
| --- | --- |
| ![紫色電馭色調的夜街](docs/cyber.png) | ![暖色懷舊色調的夜街](docs/retro.png) |

### 單張招牌

<p>
<img src="docs/sign-01.png" height="220" alt="燈箱招牌：阿嬤麵線"> <img src="docs/sign-02.png" height="220" alt="霓虹招牌：不想上班"> <img src="docs/sign-03.png" height="220" alt="燈泡招牌：小美檳榔"> <img src="docs/sign-08.png" height="220" alt="霓虹招牌：夢想當鋪"> <img src="docs/sign-09.png" height="220" alt="燈泡招牌：老王修車">
</p>
<p>
<img src="docs/sign-04.png" height="70" alt="橫式招牌：貓咪派出所"> <img src="docs/sign-05.png" height="70" alt="字幕機招牌：明天再說"> <img src="docs/sign-06.png" height="90" alt="圓形招牌：半夜泡麵">
</p>

## 可以這樣跟 AI 說

- 「用我們班同學的名字做一條夜市街」
- 「做一條街，招牌全部是上班族的怨念」
- 「我的網站要一個台灣夜街背景，紫色的，不要下雨」
- 「幫我的遊戲做 10 張中文霓虹招牌，要透明底」
- 「做直式的，我要放限時動態」

## 安裝

Mac、Linux：

```
git clone https://github.com/typeu910722-gife/taiwan-neon-street ~/.claude/skills/taiwan-neon-street
```

Windows（PowerShell）：

```
git clone https://github.com/typeu910722-gife/taiwan-neon-street "$HOME/.claude/skills/taiwan-neon-street"
```

需要 Python 3.10 以上。要自動輸出圖片和動圖，電腦裡要有 Chrome 或 Edge。不用安裝其他東西。

## 不透過 AI，自己執行

```
python scripts/make_street.py --names "阿嬤麵線,不想上班,貓咪派出所" --out my-street
```

做好後點兩下 `my-street/index.html`。全部選項寫在 [SKILL.md](SKILL.md)。

測試：

```
python -m unittest discover -s tests -v
```

## 跟現有工具哪裡不同

- **霓虹字產生器**：多半是做一塊英文招牌。這個是做一整條街，中文直招、圓招、字幕機都有。
- **台灣街景封面產生器**：那是在你自己拍的照片上套封面版型。這個不用照片，整條街都是程式畫的，而且會動。
- **AI 畫圖**：中文字容易寫錯。這個用真的字型寫字，不會變成怪字，換名字也不用重新抽圖。

2026 年 12 月用中英文找過，沒查到相同的 skill，但不保證世界上沒有。

## 實測過的環境

- 產生網頁、圖片、動圖、單張招牌：在 GitHub 提供的 Windows、Linux 電腦上自動測試通過，結果看本頁上方的 Actions
- **Mac 還沒測過**。程式有考慮到 Mac，但沒有實際跑過，遇到問題歡迎回報
- 網頁操作（走動、開關燈、掛新招牌、存圖）：在 Linux 的 Chromium 測過電腦和手機大小的畫面，還沒在真的手機上測
- 流暢度：只在沒有顯示卡的測試機跑過，每秒約 8 到 12 格。有顯示卡的電腦和手機還沒量過
- 字型用你電腦裡的中文字型，所以每台電腦的字會有一點不同

## 授權

MIT。程式和畫面都是自己做的，沒有用別人的圖片或套件。你做出來的圖可以自由使用；示範名稱都是虛構的。
