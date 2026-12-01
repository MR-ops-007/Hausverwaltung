import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['tests/setup/sheet-dates.js'],
    // Arbeitskopien paralleler Sessions (git worktree unter .claude/worktrees) nicht mittesten.
    exclude: [...configDefaults.exclude, '.claude/**']
  }
});
