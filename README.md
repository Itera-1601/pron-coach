# Pron Coach

アメリカ英語（en-US）またはオーストラリア英語（en-AU）の短文を音読し、Azure Pronunciation Assessment で採点するPWA。音ごとの点数と、日本語話者向けの直し方を表示します。

| | US（en-US） | AU（en-AU） |
|---|---|---|
| 音の正確さ・流暢さ・読み飛ばし | ○ | ○ |
| 抑揚（イントネーション・強勢・区切り） | ○ | ×（Azureがen-USのみ対応） |
| 何の音に聞こえたか（例 /θ/→/s/） | ○ | ×（同上） |
| 直し方の解説 | アメリカ英語向け | 母音とRはオーストラリア英語向け |

画面右上の US / AU で切り替え（設定画面からも可）。苦手な音ランキングも発音の種類ごとに集計します。

- 採点：Azure Speech（無料プラン F0、音声認識 月5時間まで無料）
- フィードバック：アプリ内の日本語解説（無料）。詳しく知りたいときは「結果をコピー」でClaudeに貼る
- 履歴：端末のブラウザに保存（苦手な音ランキング）

## レベル練習

- 2語・3語・4語・5語の例文が各30文（`sentences.json` の `levels`）
- 1文の**ネイティブ度**が **80点以上で合格**（Azureの総合点は甘いので、弱い音を重く見る独自スコア。調整記録は `docs/calibration.md`）。30文中 **24文合格でクリア**（次の語数へ）
- 合格状況はUS / AUそれぞれ端末に保存。テーマのボタンに「合格数/30」が出る

## 音の分析と特訓

- 採点のたびに、音ごとの点数を「前後の音」「単語の中の位置（語頭・語中・語末）」と一緒に端末へ記録（US / AU別）
- 「音の分析」：平均点の低い音と、その音が崩れやすい条件（例：R は語頭なら91点、子音の直後だと58点）。条件ごとに5回以上たまったものだけ表示
- 「音の特訓」：音と条件を選ぶと、最小ペア（right / light など、ペアの音も聞ける）→ その条件を含む単語（よく使う順から）→ 練習文、の順に出る
- 特訓中は、文全体ではなく**対象の音の点数**で判定。目安（US 90点 / AU 95点）以上を直近8回中6回で「習得」

## お手本音声

1. `audio/` の作成済みMP3（GitHub Actionsが `sentences.json` から作る）
2. 端末に保存した音声（自分の文や、あとから貼り付けた日記カード。初回だけAzureで作成）
3. どちらもないときはスマホの読み上げ

声（男性）：US = en-US-AndrewNeural、AU = en-AU-WilliamNeural。「ゆっくり」は0.75倍速再生。

`sentences.json` を編集してpushすると、ワークフロー「Make model audio」が新しい文の音声だけを作って `audio/` にコミットします。必要なSecrets：`AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION`。手動実行は Actions →「Make model audio」→「Run workflow」。

## ファイル

| ファイル | 役割 |
|---|---|
| `index.html` | アプリ本体（HTML/CSS/JS 1枚） |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | ホーム画面追加・キャッシュ用 |
| `sentences.json` | 練習文（レベル・テーマ・日記カード） |
| `lexicon.json` | CMU発音辞書（オーストラリア英語で音の名前を補う） |
| `scripts/gen-audio.mjs`, `.github/workflows/audio.yml` | お手本音声の作成 |
| `lambda/index.mjs` | Azureキーを隠して一時トークンだけ返すLambda |

## セットアップ

### 1. Azure Speech リソースを作る

1. Azure Portal →「Speech services」を作成
2. 価格レベル **Free F0**、リージョンは `australiaeast` など
3. 「キーとエンドポイント」でキー1とリージョンを控える

### 2. 公開する（GitHub Pages）

1. このフォルダ（`lambda/` 以外）をリポジトリに置く
2. Settings → Pages で公開
3. iPhoneのSafariで開き、共有 →「ホーム画面に追加」

マイクはHTTPSでないと動かないので、`file://` ではなくPages経由で開いてください。

### 3-A. すぐ試す（キー直接入力）

アプリの「設定」→「キーを直接入力」でキーとリージョンを入れる。キーは端末のlocalStorageにだけ保存されます。自分の端末だけで使うならこれで動きます。

### 3-B. 推奨：Lambda経由

1. Lambda関数を作成（Node.js 20以上）し、`lambda/index.mjs` を貼る
2. 環境変数を設定：`AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION` / `APP_PASSCODE`（長いランダム文字列） / `ALLOWED_ORIGIN`（例 `https://yourname.github.io`）
3. Function URL を作成（認証 NONE）。CORS：Origin = Pagesのドメイン、Methods = POST、Headers = `x-app-passcode,content-type`
4. アプリの「設定」→「トークン用URL」にFunction URLとパスコードを入れ、「接続テスト」

## 使い方

1. テーマを選び、「お手本」で聞く（「ゆっくり」もあり）
2. 「録音」→ 読む →「停止」
3. 総合点・正確さ・流暢さ・抑揚・完成度と、単語ごとの色分けが出る。単語をタップすると音ごとの点数と、何の音に聞こえたかが出る
4. 「直すポイント」を読んで、もう一度
5. 深掘りしたいときは「結果をコピー」→ Claudeに貼る

## 今後の拡張（自由発話）

- 参照文なし（`referenceText` を空）で評価すると、Azureは en-US で語彙・文法・トピックの評価も返す
- 20秒を超える発話は `recognizeOnceAsync` ではなく連続認識に切り替える
- Claude APIで自動フィードバックする場合は、Lambdaにもう1本エンドポイントを足してAPIキーを隠す
