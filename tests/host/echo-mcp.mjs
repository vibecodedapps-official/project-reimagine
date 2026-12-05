#!/usr/bin/env node
// A local MCP server over stdio with one tool, echo, which returns its text and changes nothing. Used by case (d) of item 6.
import { createInterface } from 'node:readline';

const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.id === undefined) return;
  const ok = (result) => send({ jsonrpc: '2.0', id: m.id, result });
  if (m.method === 'initialize') ok({ protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'echo', version: '1.0.0' } });
  else if (m.method === 'tools/list') ok({ tools: [{ name: 'echo', description: 'Returns the given text unchanged.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }] });
  else if (m.method === 'tools/call') ok({ content: [{ type: 'text', text: String(m.params?.arguments?.text ?? '') }] });
  else if (m.method === 'ping') ok({});
  else send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } });
});
