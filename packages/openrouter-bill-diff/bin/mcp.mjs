#!/usr/bin/env node
/**
 * openrouter-bill-diff-mcp — stdio MCP server entrypoint.
 */

import { McpServer } from "../src/mcp-server.mjs";

const server = new McpServer();
server.startStdio();
