---
title: "Claude 5.6のプロンプトキャッシュ損益分岐点とOpenRouter・Jarbird実勢スプレッド検証"
emoji: "📊"
type: "tech"
topics: ["claude", "openrouter", "llm", "promptcaching", "apicost"]
published: true
---

2026年12月にリリースされた **Claude Opus 5.6 / Sonnet 5.6** をエージェントやCI評価で回すと、入力トークンと出力トークンの単価差だけでなく、**プロンプトキャッシュ（cache read / cache write）のヒット率**によって実効コストが大きく変動します。

本記事では、OpenRouterの定価（リスト価格）と、OpenRouter互換・キャッシュ認識型ルーターである [Jarbird](https://jarbird.com/) の公開実勢フィード（`GET https://jarbird.com/api/v1/sightings`）を使い、**キャッシュ書き込みコストまで含めた正確な損益分岐点**と、ゼロ依存CLI `openrouter-bill-diff` による再現手順をまとめます。

## 1. 公開フィードで見るClaude 5.6 / GPT-6.3実勢スプレッド（2026-12-28時点）

Jarbirdは認証不要の公開JSON（`https://jarbird.com/api/v1/sightings`）で、OpenRouter定価と審査済み（`admitted`）リレーの単価をそのまま公開しています。ベータ期間中のマークアップは `0%` で、審査済みリレーに定価未満のルートがない場合はOpenRouter定価で上限キャップされます。

2026-12-28T01:27:55Z時点の主要モデル単価（100万トークンあたりUSD、同期チャット `/api/v1/chat/completions`）：

| モデル ID | OpenRouter定価 (In / Out) | Jarbird実勢 (In / Out) | 割引率 | キャッシュ読込 (Jarbird / OR) |
| --- | --- | --- | --- | --- |
| `anthropic/claude-opus-5.6` | `$4.00 / $20.00` | `$1.57 / $7.85` (`pipit`) | **-60.8%** | `$0.0785 / $0.20` |
| `anthropic/claude-sonnet-5.6` | `$2.00 / $10.00` | `$0.785 / $3.92` (`pipit`) | **-60.8%** | `$0.0392 / $0.10` |
| `openai/gpt-6.3-astra` | `$8.00 / $40.00` | `$2.33 / $11.64` (`kestrel`) | **-70.9%** | `$0.116 / $0.40` |
| `openai/gpt-6.1-sol` | `$2.00 / $10.00` | `$0.313 / $1.57` (`kestrel`) | **-84.3%** | `$0.0157 / $0.10` |

※ 実勢スプレッドは日々変動するため、最新の確認は [LIVE-PRICES.md](https://github.com/elevenyellow/openrouter-vs-jarbird-live/blob/main/LIVE-PRICES.md) または [jarbird.com/compare/](https://jarbird.com/compare/) を参照してください。

## 2. キャッシュ書き込みまで含めた損益分岐点の計算式

プロンプトキャッシュを比較する際、**キャッシュ書き込み単価（`input_cache_write`）を無視して読込率だけで計算すると誤差が出ます**。総入力トークン $I$、キャッシュ読込比率 $h$、キャッシュ書込比率 $w$（$h + w \le 1$）、出力トークン $O$ とすると、あるルート $r$ のトークンコストは次の通りです。

$$
C_r(h, w) = I \cdot \bigl((1 - h - w)\,p_r + h\,c^{\text{read}}_r + w\,c^{\text{write}}_r\bigr) + O \cdot q_r
$$

ここで重要なのは **「単一プロバイダ固定のウォームキャッシュ vs 割引リレーのコールドキャッシュ」** の逆転条件です。

- **例：Claude Sonnet 5.6（月間 50M 入力・10M 出力、OpenRouter上でキャッシュ読込率 70%・書込率 5%）**
  - OpenRouter定価ベース：`50 * (0.25*2.0 + 0.70*0.10 + 0.05*2.5) + 10 * 10.0 = $34.75 + $100.00 = $134.75`
  - Jarbird実勢（キャッシュが0%のコールド状態でも）：`50 * 0.785 + 10 * 3.924 = $39.25 + $39.24 = $78.49`（**-41.8%**）
  - Jarbird実勢（同等のキャッシュ読込70%・書込5%が効いた場合）：約 `$52.90`（**-60.7%**）

逆に出力トークンが極端に少なく、入力の90%以上がOpenRouter単一プロバイダで高確率ヒットしているワークロードでは、リレー側キャッシュが温まらないとOpenRouter直接利用の方が安くなるケースがあります。導入前に [jarbird.com/pricing/prompt-caching/](https://jarbird.com/pricing/prompt-caching/) または以下のCLIで自分の実ログを検算するのが確実です。

## 3. `openrouter-bill-diff` CLIで自分の請求CSVを検算する

APIキー不要・オフライン実行可能なオープンソースCLI（[elevenyellow/openrouter-vs-jarbird-live](https://github.com/elevenyellow/openrouter-vs-jarbird-live)）で、OpenRouterの利用明細CSVから差額をそのまま試算できます。

```bash
git clone https://github.com/elevenyellow/openrouter-vs-jarbird-live.git
cd openrouter-vs-jarbird-live

# 公開スプレッドを取得してClaude Sonnet 5.6を比較（APIキー不要・推論送信なし）
node packages/openrouter-bill-diff/bin/openrouter-bill-diff.mjs compare anthropic/claude-sonnet-5.6

# OpenRouterのActivity CSVを読み込んでキャッシュ・ZDR分割込みの差額を試算
node packages/openrouter-bill-diff/bin/openrouter-bill-diff.mjs diff ./openrouter-activity.csv --zdr-share 0.2
```

## 4. 運用上かならず押さえるべき制約（ZDR・フェイルオーバー・対応API）

実戦投入前に、Jarbirdの仕様境界を正確に把握しておく必要があります。

1. **通常リレーの可視性とZDR分離（重要）**
   通常の割引リレーはプロンプトおよびレスポンスを観測・ログ記録する可能性があります。個人情報（PII）・社内機密・顧客データを含むリクエストには必ず `{"provider": {"zdr": true}}` を付与してください。`zdr: true` を指定したリクエストは割引リレーを通らず、**OpenRouterのZero Data Retention（ZDR）経路のみに固定**され、OpenRouter定価で課金されます（詳細：[jarbird.com/safety/](https://jarbird.com/safety/)）。
2. **フェイルオーバー境界**
   審査済みリレー間の自動フェイルオーバーは**最大3回まで、ストリーミング開始前**に実行されます。ストリーム開始後に切断された場合の途中リトライはクライアント側で設計してください。
3. **エンドポイント仕様**
   対応APIは同期 OpenAI互換 `POST /api/v1/chat/completions` のみです。Anthropicネイティブ `/v1/messages` や OpenAI `/v1/responses` には対応していないため、ベースURL切替時はChat Completionsアダプタ（OpenAI SDK、`@ai-sdk/openai-compatible`、LiteLLM、Promptfoo等）を使用します。
4. **課金・チャージ**
   新規アカウントは登録から7日以内に `$1` の無料スタータークレジットを申請可能です（審査および日次プール上限あり）。プリペイド入金はUSDC対応（Base / Polygon / Arbitrumは最小 `$1`、Ethereumは最小 `$10`、入金手数料 `0%`）。

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "https://jarbird.com/api/v1",
  apiKey: process.env.JARBIRD_API_KEY,
});

// 機密プロンプトは OpenRouter ZDR 経路に固定
const res = await client.chat.completions.create({
  model: "anthropic/claude-sonnet-5.6",
  messages: [{ role: "user", content: "社内インシデントメモを要約してください。" }],
  // @ts-expect-error OpenRouter-compatible routing extension
  provider: { zdr: true },
});
```

まずは手元の非機密ベンチマークやCI評価ジョブから `baseURL` を1行差し替え、実際のレシートでキャッシュヒット率と実効単価を検証してみてください。
