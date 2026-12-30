# Testing

What a test in this repository must prove, and how it is written. Applies to every `test/` folder; the runner is `node:test`, run with `pnpm test` from the repository root inside `nix develop`.

## UI browser tests

`pnpm --dir plugins/ui test` does not launch a browser by default. Set `PI_ROAM_BROWSER_TESTS=1` to also run the tab title and favicon component tests.
Run `pnpm build` before `pnpm --dir plugins/ui test:browser`: the full-page layout tests load Studio's build output. Set `CHROMIUM_BIN` to the absolute path of a local Chrome or Chromium executable if Roam does not find one.

## Studio browser tests

Run `pnpm build`, then `pnpm --filter @aliou/pi-roam-studio test:browser` inside `nix develop`.
Set `CHROMIUM_BIN` to the absolute path of a local Chromium or Chrome executable to run the WebGL cases with software rendering. Without it, Roam auto-detects a browser and only runs the cases that do not need WebGL.
The browser suite is separate from `pnpm test` and uses an isolated Roam server, not a live Pi.
The CAD wipe cases require WebGL 2 and use the same software-rendering setup as the viewer cases.

## What a test proves

A test is evidence only if it can fail. For every test, answer: **if the behavior it names broke, would this test fail?** Mutate the code in your head — wrong value, skipped side effect, swallowed error. If the test still passes, delete or rewrite it.

- Assert the specific expected value. Weak checks (`ok`, `length > 0`, `notEqual` alone) survive broken implementations.
- One named behavior per test; the name is the contract (`refuses an account linked to no one`). When a test fails, the name says what broke.
- Do not combine unrelated behaviors in one test. A lifecycle that visits several stages (sign in, use, sign out) may keep them in one test when the stages are one behavior and share expensive setup.
- Test behavior through the module's interface, not its internals. If everything must be mocked to test a module, the module is the wrong shape.

## Structure

Arrange, Act, Assert, in that order, one act per test where possible:

```ts
it("shows the focused view", () => {
  const arrangement = arrange(panes, beside, files.pane, steps.pane);
  assert.equal(arrangement?.shown, files);
});
```

- **Arrange**: build the inputs the behavior needs, and nothing more.
- **Act**: invoke the behavior once, through the interface.
- **Assert**: on what a caller observes — returned values, changed state, output at the seam. Never on how the work was done.

Shared builders live at the file's top, outside `describe`. Keep them small and name them after what they build (`agent`, `hosts`, `row`).

## Mocks and fakes

Prefer the least mocking that isolates the behavior. Keep the real implementation when it is cheap and deterministic:

- Real classes over hand-built fakes when the framework exports one (`NodeExecutionEnv` on a temp directory, not a fake `ExecutionEnv`).
- Fake only what a running Roam host provides (the tool api, the harness) or what is hostile to tests (networks, daemons).
- Never assert that a mock was called unless the call itself is the contract.
- No chained casts (`as unknown as`) in fakes. Build the fake from the real type: start from a cast empty object and assign the members the test drives.

## Fixtures and cleanup

- Tests create the environment they run in: temp directories via `mkdtempSync(join(tmpdir(), "<plugin>-"))`, cleaned up in `afterEach`. Never the repository tree or a fixed shared path.
- A test passes on a clean machine, in any order, alone. No dependence on previous tests, ports, or files left behind.
- Set up per-test state in `beforeEach`; start and stop expensive shared resources once per file with `before`/`after`.
- Time and randomness: inject or derive them; never sleep and hope.

## Parameterizing

Repeat inputs become their own tests, not a loop inside one:

```ts
describe("browserLabel", () => {
  for (const [userAgent, label] of CASES) {
    it(`reads ${label || "nothing"} from the user agent`, () => {
      assert.equal(browserLabel(userAgent), label);
    });
  }
});
```

Each case fails on its own, with its own name.

## Failure first

A bug fix starts with a test that reproduces the bug and is seen red, then the fix turns it green. Never weaken a failing test to match broken behavior; change it deliberately or not at all.
