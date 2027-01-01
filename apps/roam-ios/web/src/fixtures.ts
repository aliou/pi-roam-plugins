import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import type { TranscriptEntry } from "./transcript.ts";

export function paperShelf(): TranscriptEntry[] {
  return [
    { id: "shelf-user", role: "user", text: "Everywhere please" },
    {
      id: "shelf-run",
      role: "tool",
      text: "",
      status: "Done",
      title: "Edited 5 files, ran tests",
      runLabel: "Edited 5 files, ran tests",
      runDetail: "22 steps · 3m 10s",
    },
    {
      id: "shelf-answer",
      role: "assistant",
      text: "Done. Every caller now takes the clock as an argument, and the test passed **50 runs out of 50**.\n- `client.ts` and `session.ts` accept a clock\n- The dev server is running so you can try it\n- “reviewer” is checking the import order",
    },
  ];
}

export function paperConversation(): TranscriptEntry[] {
  const timestamp = new Date(2026, 11, 30, 9, 38).getTime();
  const steps = [
    [
      "Thought",
      "One in five suggests ordering, not logic. I’ll run it in a loop first and see which assertion moves.",
      "thinking",
      8,
    ],
    [
      "pnpm test auth --repeat 20",
      "4 failed, 16 passed\nexpected 401, received 200",
      "bash",
      41,
    ],
    ["Searched for Date.now", "14 matches in 5 files", "search", 1],
    ["Read client.ts, session.ts and 4 more", "", "read", 3],
    [
      "Asked “reviewer” to check the theory",
      "Agrees. Points at the import order.",
      "subagent",
      22,
    ],
    ["pnpm test auth --clock", "20 passed", "bash", 19],
  ] as const;
  return [
    {
      id: "paper-user",
      role: "user",
      text: "The auth test fails about one run in five. Find out why and fix it.",
      timestamp,
    },
    ...steps.map(
      ([title, detail, tool, seconds], i): TranscriptEntry => ({
        id: `paper-step-${i}`,
        role: i === 0 ? "reasoning" : "tool",
        title,
        text: detail ?? "",
        status: i === 1 ? "Error" : "Done",
        timestamp: timestamp + i * 10_000,
        endedAt: timestamp + i * 10_000 + seconds * 1000,
        tool,
        runLabel: i === 0 ? "Read 6 files, ran tests" : undefined,
        runDetail: i === 0 ? "11 steps · 1m 40s" : undefined,
      }),
    ),
    {
      id: "paper-answer",
      role: "assistant",
      timestamp,
      text: "Found it. The token refresh and the test clock race each other.\n\n- `auth.test.ts` fakes time after the client has started\n- The client reads the clock once, at import\n\nInjecting the clock fixes both. Want me to do that everywhere or only in the client?",
    },
    { id: "paper-user-2", role: "user", text: "Everywhere please", timestamp },
    ...Array.from(
      { length: 9 },
      (_, i): TranscriptEntry => ({
        id: `paper-active-${i}`,
        role: "tool",
        text: "",
        title: i === 8 ? "pnpm test auth" : "Read file",
        status: i === 8 ? "Running" : "Done",
        timestamp: timestamp + i * 6_000,
        runLabel: i === 0 ? "Running pnpm test auth" : undefined,
        runDetail: i === 0 ? "9 steps · 48s" : undefined,
      }),
    ),
  ];
}

type Message = NonNullable<EntryRecord["model"]>[number];

function fixtureId<T extends EntryRecord["id"] | EntryRecord["conversationId"]>(
  value: number,
): T {
  return value as T;
}

const conversationId = fixtureId<EntryRecord["conversationId"]>(1);
let nextEntry = 0;

export function entry(model: Message[], kind = "pi.entry"): EntryRecord {
  nextEntry++;
  return {
    id: fixtureId<EntryRecord["id"]>(nextEntry),
    conversationId,
    kind,
    model,
  };
}

export function conversationFixture(): EntryRecord[] {
  return [
    entry([
      {
        role: "user",
        content:
          "Can you make the transcript easier to scan? Tool calls need to stay inspectable without pushing the answer off the screen.",
        timestamp: 1,
      },
    ]),
    entry([
      {
        role: "assistant",
        content: [
          {
            type: "thinking",
            thinking:
              "Keep the conversation primary. Group reasoning and tool activity between messages, and let people open a result when they need its details.",
          },
          {
            type: "text",
            text: "I’m reviewing the conversation flow, the activity presentation, and the phone-sized spacing.",
          },
          {
            type: "toolCall",
            id: "fixture-read-transcript",
            name: "read",
            arguments: { path: "acme/transcript.ts" },
          },
        ],
        api: "messages",
        provider: "fixture",
        model: "fixture",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "toolUse",
        timestamp: 2,
      },
      {
        role: "toolResult",
        toolCallId: "fixture-read-transcript",
        toolName: "read",
        content: [
          {
            type: "text",
            text: "rendered reasoning\nrendered tool activity\nrendered results",
          },
        ],
        details: {},
        isError: false,
        timestamp: 3,
      },
      {
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "fixture-validation",
            name: "bash",
            arguments: { command: "pnpm check && pnpm test" },
          },
        ],
        api: "messages",
        provider: "fixture",
        model: "fixture",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "toolUse",
        timestamp: 4,
      },
      {
        role: "toolResult",
        toolCallId: "fixture-validation",
        toolName: "bash",
        content: [
          {
            type: "text",
            text: "TypeScript passed\n4 transcript tests passed\nNo failing assertions",
          },
        ],
        details: {},
        isError: false,
        timestamp: 5,
      },
      {
        role: "assistant",
        content: [
          {
            type: "text",
            text: "The key distinction is **activity versus conversation**. Activity stays compact and expandable; the response keeps normal reading width and typography.\n\n### Recommended hierarchy\n\n- A quiet label identifies each speaker.\n- Tools share one activity surface rather than separate oversized cards.\n- Errors are visible in the collapsed summary.\n- Markdown supports lists, code, links and tables.\n\nThis keeps the thread useful during both short exchanges and longer work.",
          },
        ],
        api: "messages",
        provider: "fixture",
        model: "fixture",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: 6,
      },
    ]),
    entry([
      {
        role: "user",
        content:
          "Show the longer example too, including a failed command and enough text to test the outline and jump-to-latest control.",
        timestamp: 7,
      },
    ]),
    entry([
      {
        role: "assistant",
        content: [
          {
            type: "thinking",
            thinking:
              "A completed check is useful, but people also need to notice failures without expanding every item.\n\nThe failed row should state what happened while leaving its full output one tap away.",
          },
          {
            type: "toolCall",
            id: "fixture-render-error",
            name: "bash",
            arguments: { command: "pnpm test -- --name renderer" },
          },
        ],
        api: "messages",
        provider: "fixture",
        model: "fixture",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "toolUse",
        timestamp: 8,
      },
      {
        role: "toolResult",
        toolCallId: "fixture-render-error",
        toolName: "bash",
        content: [
          {
            type: "text",
            text: "Renderer check failed\nExpected a collapsed activity summary\nReceived an expanded result\n\nCommand exited with code 1",
          },
        ],
        details: {},
        isError: true,
        timestamp: 9,
      },
      {
        role: "assistant",
        content: [
          {
            type: "text",
            text: "## What to check on a phone\n\nReading should remain the default. Details should be deliberate.\n\n| Element | Default | Interaction |\n| --- | --- | --- |\n| Conversation | Fully visible | Scroll naturally |\n| Activity | Compact | Tap to expand |\n| Failed tool | Highlighted | Inspect output inline |\n| Outline | Closed | Jump to a message |\n\nLong responses also reveal whether the composer is crowding the transcript, whether headings are too large, and whether code can scroll horizontally without moving the entire conversation.\n\n> Keep the context visible. The interface should help a person understand the agent’s work without making them reconstruct it.\n\nFor implementation, the shared renderer can use a small, predictable shape:\n\n```ts\nconst transcript = new TranscriptView(element, (atBottom) => {\n  updateUnreadState(atBottom);\n});\ntranscript.render(entries);\n```\n\nThat leaves transport and lifecycle outside the presentation module.\n\nFinally, switching sessions should restore the intended conversation, preserve local interaction state, and make the current composer target unmistakable.",
          },
        ],
        api: "messages",
        provider: "fixture",
        model: "fixture",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: 10,
      },
    ]),
    entry([], "preview.unknown-entry"),
  ];
}

export function workingFixture(): EntryRecord[] {
  return [
    entry([
      {
        role: "assistant",
        content: [
          {
            type: "thinking",
            thinking:
              "Check session selection before reviewing the presentation of live activity.",
          },
          {
            type: "toolCall",
            id: "fixture-running",
            name: "bash",
            arguments: { command: "pnpm check" },
          },
        ],
        api: "messages",
        provider: "fixture",
        model: "fixture",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "toolUse",
        timestamp: 11,
      },
    ]),
  ];
}
