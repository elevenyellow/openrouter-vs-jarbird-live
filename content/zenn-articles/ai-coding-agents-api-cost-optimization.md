---
title: "AIコーディングエージェントのAPI費用を抑える設計：キャッシュ・日次上限・ZDR分離"
emoji: "🛠️"
type: "tech"
topics: ["aiagent", "cline", "opencode", "openrouter", "costoptimization"]
published: true
---

Cline、Continue、OpenCode、OpenClawなどのAIコーディングエージェントを日常的に回すと、1タスクあたり数十万トークンを消費し、月間API請求が簡単に数百ドル規模へ膨らみます。

本記事では、モデルの品質を落とさずにAPI費用を大幅に圧縮する**3層の実践設計（1. キャッシュ認識型ルーティング、2. キー単位の日次上限・予算ガード、3. 機密コード向けZDR分離）**を、OpenAI互換ルーター [Jarbird](https://jarbird.com/) とオープンソース検証ツールを例に解説します。

## 1. なぜエージェントのAPIコストが跳ね上がるのか

コーディングエージェントは、以下の3要因で通常のチャットよりトークン消費が急増します。

- **コンテキストの再送：** ファイルツリー・ツール定義・会話履歴が毎ターン再送される。
- **高単価モデルへの固定：** 単純なgrep結果の整理やテスト出力の要約まで最高位モデルで実行してしまう。
- **キャッシュの分断とリトライ：** 429/500エラーやプロバイダ切替でキャッシュが外れ、非キャッシュ入力単価で再課金される。

## 2. OpenAI互換エンドポイントの1行差し替えで実効単価を下げる

OpenCode、Cline、Continue、LiteLLM、Promptfoo、Open WebUIなど **OpenAI互換のChat Completions（`POST /api/v1/chat/completions`）** を使うクライアントでは、`baseURL` を `https://jarbird.com/api/v1` に向けるだけで、審査済み（`admitted`）リレーのスポット単価（ベータ期間マークアップ `0%`、OpenRouter定価上限キャップ）を利用できます。

> **重要な対応範囲：** Jarbirdは同期 `POST /api/v1/chat/completions` のみを提供しています。Anthropicネイティブ `/v1/messages`（例：素のClaude Code直結）やOpenAI `/v1/responses` には未対応です。Claude Codeから使う場合は、OpenAI互換プロキシ／ゲートウェイ経由か、OpenCode / Cline / Continue / LiteLLMなどのChat Completionsクライアントから利用してください。

### OpenCode（`@ai-sdk/openai-compatible`）の設定例

```json
{
  "provider": {
    "jarbird": {
      "npm": "@ai-sdk/openai-compatible",
      "options": {
        "baseURL": "https://jarbird.com/api/v1",
        "apiKey": "{env:JARBIRD_API_KEY}"
      },
      "models": {
        "anthropic/claude-sonnet-5.6": { "name": "Claude Sonnet 5.6" },
        "anthropic/claude-opus-5.6": { "name": "Claude Opus 5.6" },
        "openai/gpt-6.1-sol": { "name": "GPT-6.1 Sol" }
      }
    }
  }
}
```

### Cline / Continue での設定ポイント

- **API Provider:** `OpenAI Compatible`
- **Base URL:** `https://jarbird.com/api/v1`
- **Model ID:** `anthropic/claude-sonnet-5.6`（通常実装）、`anthropic/claude-opus-5.6`（設計・難所デバッグ）、`openai/gpt-6.1-sol`（軽量タスク）

2026-12-28時点の公開スプレッド（`GET https://jarbird.com/api/v1/sightings`）では、Claude Sonnet 5.6 / Opus 5.6 がOpenRouter定価比 **-60.8%**、GPT-6.1 Sol が **-84.3%** で推移しています（最新の数値は [jarbird.com/calculator/](https://jarbird.com/calculator/) でAPIキー不要で確認可能）。

## 3. 暴走を防ぐキー単位の日次キャップとCI予算チェック

エージェントの無限ループによる課金暴走は、クライアント側だけでなく**キー側とCI側の両方**で止めるのが鉄則です。

1. **APIキー単位の上限管理：** 開発用・CI評価用・検証用でキーを分け、プリペイド残高で物理上限を設ける（JarbirdはUSDCプリペイド入金：Base / Polygon / Arbitrumは最小 `$1`、Ethereumは最小 `$10`、入金手数料 `0%`。新規登録後7日以内は `$1` 無料スタータークレジットも申請可能、審査・日次プール上限あり）。
2. **PRごとのコスト差分チェック：** GitHub Action [`elevenyellow/openrouter-bill-diff-action@v1`](https://github.com/elevenyellow/openrouter-bill-diff-action) を入れ、設定ファイルやPromptfoo評価でモデル変更が入ったPRに自動で月額試算をコメントする。
3. **フェイルオーバーの理解：** Jarbirdはストリーミング開始前に最大3回まで審査済みリレーへ自動フェイルオーバーします。ストリーム開始後の切断対策として、エージェント側のツール呼び出しを冪等にしておくと再実行コストを最小化できます。

## 4. 機密リポジトリは必ず `provider.zdr: true` で分離する

割引リレーは低コストである一方、**通常の割引リレーはプロンプトやコードを観測・ログ保存する可能性があります**。現場では次のようにレーンを明確に分離するのが安全です。

| ワークロード | 推奨レーン | リクエスト指定 | 課金 |
| --- | --- | --- | --- |
| OSS開発・公開ドキュメント・合成ベンチマーク・非PIIのCI評価 | Jarbird Spot（通常レーン） | 指定なし | 審査済みリレー実勢（定価上限） |
| 非公開業務コード・顧客データ・PII・認証情報周辺 | Jarbird ZDRレーン または ベンダー直契約 | `{"provider": {"zdr": true}}` | OpenRouter ZDR定価固定 |

`{"provider": {"zdr": true}}` を指定すると、割引リレーを一切経由せず **OpenRouterのZDRエンドポイントのみに固定**されます（[jarbird.com/safety/](https://jarbird.com/safety/)）。

### Promptfoo / LiteLLM での分離例

```yaml
# 非機密の合成CI評価（通常スポットレーン）
providers:
  - id: openrouter:anthropic/claude-sonnet-5.6
    config:
      apiBaseUrl: https://jarbird.com/api/v1
      apiKeyEnvar: JARBIRD_API_KEY

# 機密フィクスチャ専用（必ず別ファイルに分離し ZDR を強制）
# promptfooconfig.zdr.yaml
providers:
  - id: openrouter:anthropic/claude-opus-5.6
    config:
      apiBaseUrl: https://jarbird.com/api/v1
      apiKeyEnvar: JARBIRD_API_KEY
      provider:
        zdr: true
```

## まとめ

- **非機密タスクのモデル単価圧縮**（Chat Completions互換クライアントの `baseURL` 1行切替）
- **プリペイド残高とPRコストActionによる暴走防止**
- **機密コードに対する `provider.zdr: true` の明確な分離**

この3つを組み合わせることで、セキュリティ境界を曖昧にせずにAIコーディングエージェントのAPI費用を大きく抑えられます。手元の利用実績に対する試算は [openrouter-vs-jarbird-live](https://github.com/elevenyellow/openrouter-vs-jarbird-live) のCLIと [jarbird.com/calculator/](https://jarbird.com/calculator/) でAPIキー不要ですぐに検証できます。
