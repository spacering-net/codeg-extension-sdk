import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    // The UI kit's tests ask for jsdom themselves (`@vitest-environment`).
    environment: "node",
  },
})
