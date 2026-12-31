FROM node:22-alpine

WORKDIR /app

COPY packages/openrouter-bill-diff/package.json packages/openrouter-bill-diff/LICENSE packages/openrouter-bill-diff/README.md ./
COPY packages/openrouter-bill-diff/bin ./bin
COPY packages/openrouter-bill-diff/src ./src

USER node

ENTRYPOINT ["node", "bin/mcp.mjs"]
