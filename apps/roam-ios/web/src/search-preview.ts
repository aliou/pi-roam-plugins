import type { SearchResults } from "./search.ts";

const more = [
  "Inject the clock into the client.",
  "Run the tests with the fake clock.",
  "Read the clock only after initialization.",
  "The session clock stalled on refresh.",
  "Use a single clock for retries.",
  "The clock advance is part of the test setup.",
  "The clock mock ran before the request.",
  "Replace Date.now with the injected clock.",
  "The client clock was cached at import.",
  "The clock patch removed the flaky timeout.",
  "Move the clock binding into the constructor.",
  "Reset the clock after the test completes.",
];

export function searchPreview(query: string): SearchResults {
  const now = Date.now();
  return {
    messages: [
      {
        session: "conversation",
        title: "Fix flaky auth test",
        text: "The client reads the clock once, at import",
        time: now - 120_000,
      },
      {
        session: "vite",
        title: "Upgrade to Vite 9",
        text: "…fake timers replace the clock before setup",
        time: now - 10_800_000,
      },
      ...more.map((text, index) => ({
        session: "conversation",
        title: "Fix flaky auth test",
        text,
        time: now - (index + 4) * 3_600_000,
      })),
    ]
      .map((hit, index) => ({ ...hit, conversation: "1", entry: index + 1 }))
      .filter(({ text }) => text.toLowerCase().includes(query.toLowerCase())),
    files: [
      { path: "src/lib/useClock.ts", name: "useClock.ts", folder: "src/lib" },
      {
        path: "src/lib/clock.test.ts",
        name: "clock.test.ts",
        folder: "src/lib",
      },
    ].filter(({ name }) => name.toLowerCase().includes(query.toLowerCase())),
    unavailable: [],
  };
}
