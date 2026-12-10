import { Effect, FileSystem } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import * as NodeRuntime from '@effect/platform-node-shared/NodeRuntime';
import { fileURLToPath } from 'node:url';
import { toReasoningPanelProps, toToolCallCardProps, toTranscriptEntries } from '@ahling_dev/agent-ui-ag-ui';
import { replayUiMessages } from './ui-message.mts';

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = process.argv[2] ?? fileURLToPath(new URL('../../fixtures/vercel/ui-message.sse', import.meta.url));
  const body = yield* fs.readFileString(path);
  const response = new Response(body, { headers: {
    'content-type': 'text/event-stream',
    'x-vercel-ai-ui-message-stream': 'v1',
  } });
  const { snapshot, approvals, unsupported } = yield* replayUiMessages(response, { threadId: 'demo', runId: 'demo' });
  const projected = {
    status: snapshot.status,
    transcript: toTranscriptEntries(snapshot),
    reasoning: toReasoningPanelProps(snapshot),
    tools: snapshot.toolCalls.map(tool => toToolCallCardProps(snapshot, tool.id)),
    approvals,
    unsupported,
    issues: snapshot.validationIssues,
  };
  process.stdout.write(JSON.stringify(projected, null, 2) + '\n');
});

NodeRuntime.runMain(program.pipe(Effect.provide(NodeFileSystem.layer)));
