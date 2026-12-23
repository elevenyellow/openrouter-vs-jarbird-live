/**
 * Realistic offline fixtures matching live JarBird /api/v1/sightings and /api/v1/models schemas.
 */

export const SAMPLE_SIGHTINGS = {
  prices_as_of: "2026-12-23T00:51:22Z",
  markup_rate: "0",
  birds: [
    { name: "kestrel", status: "admitted", last_audit_at: "2026-12-08T04:16:53Z" },
    { name: "linnet", status: "admitted", last_audit_at: "2026-12-22T13:10:00Z" },
    { name: "martin", status: "admitted", last_audit_at: "2026-12-22T13:07:20Z" },
    { name: "robin", status: "quarantined", last_audit_at: "2026-12-19T16:17:33Z" },
    { name: "finch", status: "banned", last_audit_at: "2026-11-04T07:31:24Z" },
  ],
  models: [
    {
      id: "anthropic/claude-sonnet-5.5",
      name: "Anthropic: Claude Sonnet 5.5",
      list_pricing: {
        prompt: "0.000002",
        completion: "0.00001",
        input_cache_read: "0.0000001",
        input_cache_write: "0.0000025",
      },
      birds: [
        { name: "finch", status: "banned", pricing: null },
        {
          name: "kestrel",
          status: "admitted",
          pricing: {
            prompt: "0.0000010",
            completion: "0.0000050",
            input_cache_read: "0.00000005",
            input_cache_write: "0.00000125",
          },
        },
        {
          name: "linnet",
          status: "admitted",
          pricing: {
            prompt: "0.0000013",
            completion: "0.0000065",
            input_cache_read: "0.000000065",
            input_cache_write: "0.000001625",
          },
        },
        { name: "robin", status: "quarantined", pricing: null },
      ],
    },
    {
      id: "anthropic/claude-opus-5.6",
      name: "Anthropic: Claude Opus 5.6",
      list_pricing: {
        prompt: "0.000004",
        completion: "0.00002",
        input_cache_read: "0.0000002",
        input_cache_write: "0.000005",
      },
      birds: [
        {
          name: "kestrel",
          status: "admitted",
          pricing: {
            prompt: "0.000004",
            completion: "0.00002",
            input_cache_read: "0.0000002",
            input_cache_write: "0.000005",
          },
        },
        { name: "finch", status: "banned", pricing: null },
      ],
    },
    {
      id: "anthropic/claude-opus-5.6:batch",
      name: "Anthropic: Claude Opus 5.6 (batch)",
      list_pricing: {
        prompt: "0.000002",
        completion: "0.00001",
        input_cache_read: "0.0000001",
        input_cache_write: "0.0000025",
      },
      birds: [],
    },
    {
      id: "openai/gpt-6.3-astra",
      name: "OpenAI: GPT-6.3 Astra",
      list_pricing: {
        prompt: "0.000008",
        completion: "0.00004",
        input_cache_read: "0.0000004",
        input_cache_write: "0.00001",
      },
      birds: [
        {
          name: "kestrel",
          status: "admitted",
          pricing: {
            prompt: "0.000004",
            completion: "0.00002",
            input_cache_read: "0.0000002",
            input_cache_write: "0.000005",
          },
        },
      ],
    },
  ],
};

export const SAMPLE_MODELS = [
  {
    id: "anthropic/claude-sonnet-5.5",
    canonical_slug: "anthropic/claude-sonnet-5.5-20261101",
    name: "Anthropic: Claude Sonnet 5.5",
    context_length: 200000,
    endpoints: ["/api/v1/chat/completions"],
  },
  {
    id: "anthropic/claude-opus-5.6",
    canonical_slug: "anthropic/claude-opus-5.6-20261221",
    name: "Anthropic: Claude Opus 5.6",
    context_length: 1000000,
    endpoints: ["/api/v1/chat/completions"],
  },
  {
    id: "anthropic/claude-opus-5.6:batch",
    canonical_slug: "anthropic/claude-opus-5.6-20261221",
    name: "Anthropic: Claude Opus 5.6 (batch)",
    context_length: 1000000,
    endpoints: ["/api/v1/batches"],
  },
  {
    id: "openai/gpt-6.3-astra",
    canonical_slug: "openai/gpt-6.3-astra-20261215",
    name: "OpenAI: GPT-6.3 Astra",
    context_length: 1050000,
    endpoints: ["/api/v1/chat/completions"],
  },
];

export function createMockClient() {
  return {
    async getSightings() {
      return SAMPLE_SIGHTINGS;
    },
    async getModels() {
      return SAMPLE_MODELS;
    },
    async getFeeds() {
      return { sightings: SAMPLE_SIGHTINGS, models: SAMPLE_MODELS };
    },
  };
}
