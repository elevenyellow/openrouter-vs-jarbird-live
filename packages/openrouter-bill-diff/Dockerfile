FROM node:22-alpine

WORKDIR /app

COPY package.json LICENSE README.md ./
COPY bin ./bin
COPY src ./src

USER node

ENTRYPOINT ["node", "bin/mcp.mjs"]
