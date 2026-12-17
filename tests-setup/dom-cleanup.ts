// Unmount everything a component test rendered, after every test, in every jsdom test file (F-01).
// Vitest runs here without globals, so Testing Library's own automatic cleanup is not registered; a file that forgot
// its own afterEach(cleanup) left React trees mounted until the environment was destroyed, and React's scheduled
// work could then run without a `window`. Node-environment tests never render, so nothing is imported for them.
import { afterEach } from "vitest";

if (typeof document !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  afterEach(() => cleanup());
}
