# MistWarp editor and community

React 16, Redux, Vite, pnpm and Jest. The GUI pins engine commits. In a fresh worktree copy `src/generated/` from a checkout that has run Vite. For unmerged engines place forks alongside this repo and use `pnpm run link`. Only `pnpm run deps:sync` moves pins.

## Verify

- Iterate with focused tests. Run `pnpm check` once on the final code. It includes lint, typecheck, conventions, both i18n checks, community CSS and unit tests. `pnpm test` repeats it. Enable the hook with `pnpm run hooks:install`.
- Keep existing tests passing unchanged during refactors. Test new code. Module tests use `@jest/globals` in `test/unit/modules/<name>.test.ts`.
- Verify visible changes in `pnpm run build:deploy`. Production drops unused CSS module imports. Capture screenshots in Chromium and Firefox and record motion or interaction.

## Boundaries

- New shared code belongs in strict TypeScript under `src/modules/<name>/`. Import only through `index.ts`. Keep modules independent of UI, containers, community, playground, reducers and addons. Respect `noUncheckedIndexedAccess` and strict stylistic lint. Migrate substantial `src/lib/` edits into modules. See [conventions](docs/conventions.md).
- Keep components presentational, using hooks for new ones. Containers connect Redux and the VM. Use `src/reducers/` for state, `src/playground/` for entry points and `src/community/` for the React Router site.
- Never hand-edit `src/generated/`, `src/addons/addons/` or `src/addons/generated/`. Edit `src/packager/` directly in upstream style. Oxlint skips it. `scripts/vite-packager.mjs` rebuilds player scripts.
- Use `local` and `session` from `src/modules/storage`. No em dashes or code comments except tool directives.

## UI

- Use react-intl with a single literal `defaultMessage` in the editor and whole sentences through `useCommunityIntl().text` in community. Run and commit the matching `pnpm run i18n:editor:extract` or `pnpm run i18n:community:extract` output.
- Use `src/components/dropdown/select-menu.jsx` for choices and `dropdown.jsx` for menus. Avoid native selects, gradients, left accents on rounded surfaces and eyebrow labels. Use one sentence-case heading per section.
- Community UI uses `src/community/styles/tokens.module.css`, filled surfaces, `components/UnderlineTabs.jsx` and `components/ui/` primitives.

## Pull requests

Open against this fork with `gh pr create -R MistWarp/scratch-gui --base develop`. Keep commits and PRs free of tool attribution. Keep READMEs brief and put documentation in [MistWarp/docs](https://mistwarp.org/docs/).
