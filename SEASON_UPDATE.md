# シーズン更新手順

## 2026-11-30 Yatsuha AA replay tarot

- Official replay character ID `216` represents Yatsuha AA. `replay-import.js` must resolve it to `yatsuha_aa1`, not synthesize the nonexistent `yatsuha_a2`.
- Keep only `yatsuha_aa1` in the current `replayTarotNames` list. Base Yatsuha and Yatsuha A1 are not current replay tarots.
- The origin-match filter excludes `_aa1` variants; the complete-match list retains the official AA tarot.
- Regression: `node tools/yatsuha-aa1-replay-regression.mjs` verifies the imported opponent selection and allowlist.

次シーズンで同様の更新を行うための作業メモです。

表に表示されるシーズン名、ルール名、メガミ名、武器名は日本語表記を維持します。表に出ないフォルダ名やスクリプト名は英字でも構いません。

## 更新の中心

次回は主に以下を更新します。

- `season_config.json`
  - 現在シーズン、過去シーズン、完全戦対象メガミ、表示名補正を集約しています。
  - TL側も公開されたこのファイルを優先して読みます。
- `characters_tarot.json`
  - メガミ、武器名、カードパスの本体です。
- `legacy_id_map.json`
  - 旧投稿の数値カードID・メガミIDを復元する固定表です。
  - **次シーズン更新時に再生成・並べ替え・削除しません。**
- `images/`
  - ローカル作業用です。Gitには含めず、Firebase Hostingへ同期します。
  - 現在環境のカードに加え、古典戦で必要な旧カードを保持します。
- `tarots/`
  - ローカル作業用です。Gitには含めず、Firebase Hostingへ同期します。
  - 現在環境のタロットに加え、古典戦で必要な旧タロットを保持します。
- `C:\Users\fragi\Desktop\doc\furuyoni-timeline\public\assets/`
  - 公開カード・タロットの実体です。
  - Gitには含めませんが、Firebase Hostingのデプロイ対象です。
- `C:\Users\fragi\Desktop\doc\furuyoni-timeline\public\season_config.json`
  - TL側のローカル確認用フォールバックです。
- `C:\Users\fragi\Desktop\doc\furuyoni-timeline\public\legacy_id_map.json`
  - TL側で旧投稿を復元する固定表です。

## カードの置換順

カード一覧は必ず次の順番で組み立てます。

1. 旧カードを置く
2. 旧シーズンの例外カードで置き換える
3. 再演にいるキャラクターだけ、再演の通常形カードで置き換える
4. 再演のA1・A2など、その形態専用カードで置き換える

再演にいないキャラクターは1と2の状態を維持します。再演の通常形カードを
旧シーズンのA1・A2カードで再び上書きしてはいけません。

例: オボロA1の通常札3・4は、再演では次の結果になります。

- 3番: `na_05_oboro_o_n_3.png`
- 4番: `na_05_oboro_a1_n_4.png`

## 公式素材の場所

公式サイトから毎回新規ダウンロードしたコモンズ一式を、次の場所に展開する想定です。

```text
C:\Users\fragi\Desktop\furuyoni_commons_re\furuyoni_re
```

利用するフォルダは次の2つです。

- `cards/`
  - 例: `19_megumi_a1_n_2.png`
  - 公開側では `images/na_19_megumi_a1_n_2.png` として使います。
- `tarots/`
  - 例: `tarot_19_megumi_a1.png`
  - 公開側では `tarots/tarot_19_a1.png` として使います。

公式の `cards/` は毎回新規一式ですが、公開側の `images/` は削除しません。古典戦で再演に存在しない旧メガミのカードを残す必要があるためです。

## 基本手順

### 1. 作業状態を確認

```powershell
git -C E:\furuyoni-deck-tool status --short --branch
```

未コミット変更がある場合は、内容を確認してから進めます。

### 2. 公式素材を事前確認

まず `-PlanOnly` 付きで、件数・不足カード・未登録タロットだけ確認します。ファイル変更は行いません。

```powershell
pwsh -ExecutionPolicy Bypass -File E:\furuyoni-deck-tool\tools\import_official_assets.ps1 `
  -CommonsRoot "C:\Users\fragi\Desktop\furuyoni_commons_re\furuyoni_re" `
  -ArchiveSeason "再演" `
  -NewSeason "次のシーズン名" `
  -NewAssetFolder "next-season" `
  -PlanOnly
```

### 3. 公式素材を取り込む

```powershell
pwsh -ExecutionPolicy Bypass -File E:\furuyoni-deck-tool\tools\import_official_assets.ps1 `
  -CommonsRoot "C:\Users\fragi\Desktop\furuyoni_commons_re\furuyoni_re" `
  -ArchiveSeason "再演" `
  -NewSeason "次のシーズン名" `
  -NewAssetFolder "next-season"
```

このスクリプトは次を行います。

- 現在シーズン素材がFirebase Hosting側に保存済みか確認
- 公式 `cards/*.png` を `images/na_*.png` として上書き・追加
- 公式カードとローカル・公開側のSHA-256を照合し、同名の旧画像が残っていれば処理を停止
- `characters_tarot.json` が参照する旧互換名にも画像をコピー
  - 例: `_s8` 付きの公開名を、公式の接尾辞なし画像から作成
- 公式タロット名を公開側の短い名前へ変換
  - 例: `tarot_19_megumi_a1.png` → `tarot_19_a1.png`
  - AA形式も区別して変換: `tarot_16_yatsuha_aa1.png` → `tarot_16_aa1.png`（`_aa1` を `_a1` や通常版へ縮約しない）
  - 変換処理は `tools/tarot-asset-names.ps1` を共通利用する
- 公式 `tarots/` と `characters_tarot.json` を照合し、完全戦対象の `replayTarotNames` を自動更新
- 同じシーズンの素材差し替えでも `assetVersion` を更新し、ブラウザの旧画像キャッシュを回避
- `season_config.json` のシーズン名と旧画像フォルダ対応を更新
- TL側の `C:\Users\fragi\Desktop\doc\furuyoni-timeline\public\season_config.json` へ設定を同期
- 固定済みの `legacy_id_map.json` をTL側へ同期
- 新シーズン素材を `public/assets/英字フォルダ名/` へ同期

`NewAssetFolder` は画面には表示されない内部名なので英字を使用します。
新シーズンの公開素材フォルダがすでに存在する場合は処理を停止します。
内容を確認済みで再利用する場合だけ `-ReuseExistingArchive` を付けます。

同じシーズン内で公式 `cards/` の内容だけ更新された場合は、シーズン指定なしで再実行します。

```powershell
pwsh -ExecutionPolicy Bypass -File E:\furuyoni-deck-tool\tools\import_official_assets.ps1 -SkipArchive
```

### 4. メガミとカード定義を更新

`characters_tarot.json` を新シーズンに合わせて更新します。

- 新規・変更メガミを追加または修正
- 表示される `weapon` は日本語名にする
- カードパスは `images/na_...png` 形式にする
- 完全戦対象の `replayTarotNames` は取り込みスクリプトが公式タロット一覧から更新する
- 新規メガミが `characters_tarot.json` に未登録の場合は警告が出るため、追加後に再実行する
- 起源戦では名前末尾が `_a1`, `_a2` のメガミが除外される
- 古典戦では全メガミを表示する

### 5. シーズン設定を確認

`season_config.json` の主な項目です。

```json
{
  "currentSeason": "表に表示する新シーズン名",
  "pastSeasons": ["直前シーズン", "それ以前"],
  "imageFoldersBySeason": {
    "直前シーズン": "images_直前シーズン"
  },
  "assetBaseUrl": "https://furuyoni-diary-1918f.web.app/assets",
  "currentAssetFolder": "現在シーズンの英字フォルダ",
  "assetFoldersBySeason": {
    "直前シーズン": "直前シーズンの英字フォルダ"
  },
  "replayTarotNames": [],
  "weaponLabelOverrides": {}
}
```

- `currentSeason`
  - 公開画面に表示する日本語シーズン名
- `pastSeasons`
  - 履歴検索に表示する過去シーズン
- `imageFoldersBySeason`
  - Firebase素材配信へ切り替えられない場合の旧互換設定
- `currentAssetFolder`
  - 現在シーズン素材の内部フォルダ名
- `assetFoldersBySeason`
  - 投稿済み旧デッキを表示するFirebase素材フォルダ対応
- `replayTarotNames`
  - 完全戦で表示するメガミの内部名
- `matchTypeLabels`
  - `完全戦`, `起源戦`, `古典戦` などの日本語表示
- `weaponLabelOverrides`
  - JSON上の旧名を画面上だけ別名表示する場合に使用

### 6. TL側の予備設定を確認

取り込みスクリプトが自動同期します。公開TLはデッキツール側の設定を優先しますが、ローカル確認や一時的な通信失敗に備えて、両ファイルが一致していることを確認します。

### 7. 検証

```powershell
node --check E:\furuyoni-deck-tool\script.js
node --check C:\Users\fragi\Desktop\doc\furuyoni-timeline\public\script.js
node -e "JSON.parse(require('fs').readFileSync('E:/furuyoni-deck-tool/season_config.json','utf8')); JSON.parse(require('fs').readFileSync('E:/furuyoni-deck-tool/characters_tarot.json','utf8')); JSON.parse(require('fs').readFileSync('E:/furuyoni-deck-tool/legacy_id_map.json','utf8')); console.log('json ok')"
```

確認項目:

- 完全戦で対象メガミだけ表示される
- 起源戦で `_a1`, `_a2` が除外される
- 古典戦で全メガミが表示される
- 新カードを選ぶとデッキ欄にも表示される
- 投稿済み旧デッキの画像が表示される
- TL側の対戦形式、環境、武器名が正しい
- クレジットが両サイトに残っている

### 8. 公開

デッキツール:

```powershell
git -C E:\furuyoni-deck-tool add .
git -C E:\furuyoni-deck-tool commit -m "Update season assets"
git -C E:\furuyoni-deck-tool push origin main
```

TL:

```powershell
Set-Location C:\Users\fragi\Desktop\doc\furuyoni-timeline
npx --yes firebase-tools deploy --only hosting --project furuyoni-diary-1918f
```

### 画像が欠けた場合の再同期

現在のカード画像が表示されない場合は、`Furuyoni_RepairAndDeployAssets.bat` を実行します。

- ローカルの `images/` と `tarots/` から現行定義が参照する素材だけをFirebase Hostingへ同期
- ローカルにない現行カード画像は公式コモンズの `cards/` から補完
- `season_config.json` と固定済み `legacy_id_map.json` をTL側へ同期
- Firebase Hostingだけを再デプロイ
- 既存の旧シーズン画像やカード定義は削除・変更しない

## 注意事項

- `images/` と `tarots/` の既存ファイルを一括削除しない
- 投稿済みデッキ用の旧シーズン画像フォルダを削除しない
- `public/assets/` をGitへ追加しない
- `legacy_id_map.json` を次シーズンのJSONから再生成しない
- 表に見える日本語名を英語へ変更しない
- クレジットを削除しない

クレジット:

```text
ふるよに再演コモンズ/BakaFire,TOKIAME（ふるよにコモンズ作成）
https://furuyoni.sekiseiro.com/re/add-contents/commons/
```

## 2026-12-14 再演1-2のカードのみ更新

- 12月12日付の公式ウツロ17枚は `public/assets/s1-2-20261212/images/` の専用領域へ配置。両ツールの `season_config.json` の `cardAssetOverlays["1-2"]` で対象カードだけを切り替える。
- 1-1（再演）/10-2 が参照する既存素材を上書きしない。この更新に従来の `-SkipArchive` 一括素材置換や修復BATを使用しない。既存のパス・カードID・タロットはそのまま。
- 画像の原本ハッシュを検証し、過去シーズンの参照URLが変化しないことを検証する。

## 2026-12-15 再演1-2の追加更新

- 12月14日付の公式コモンズ7枚を `s1-2-20261214` へ追加。12月12日付のウツロ17枚は既存領域を引き続き参照する。
- 問答（コモンズ n_2、既存デッキ n_3）とユキヒA1（n_04/n_4）の別名は1-2の画像参照にのみ適用。カードID・旧シーズン・UI文言は変更しない。

## 2026-12-20 旧版カード参照の修正

- 公式旧シリーズの s10_2 付き12枚と確認済みの4枚を補正専用領域へ配置。10-2には全対象、再演1-1・1-2には再演専用版のないカードのみ適用する。ヒミカの再演版と前回の再演1-2画像はそのまま。過去画像やカードIDを上書きしない。

- 追加承認されたホノカの追加札3枚（桜花眩く輝かん s6_2、突撃霊式 s9_5、両手に華を s5）も修正専用領域へ追加。旧シリーズ修正は計19枚。
