# Code conventions

The repository holds two React apps that grew up separately: the editor (inherited from Scratch GUI and TurboWarp) and the community site (`src/community`). They follow different conventions. Match the code around you rather than mixing them.

## Editor (`src/components`, `src/containers`, `src/lib`, `src/playground`)

- **File names are kebab-case**: `menu-bar.jsx`, `menu-bar.css`. Presentational components live in `src/components`, and components connected to Redux or the VM live in `src/containers`.
- **Plain `.css` files are CSS modules.** `vite.config.mjs` resolves `import styles from './menu-bar.css'` as a CSS module even though the name has no `.module`. Class names are camelCased on import (`.menu-bar-item` becomes `styles.menuBarItem`). Only `@fontsource` and `jsoneditor` CSS is global.
- **Text goes through react-intl.** Use `<FormattedMessage>` or `defineMessages` + `intl.formatMessage` with an `id`, `defaultMessage` and `description`. The `react/jsx-no-literals` lint rule rejects bare strings in JSX. After adding or changing a message, run `pnpm run i18n:editor:extract` and commit `src/lib/tw-translations/default-messages.json`. Other languages come from `@turbowarp/scratch-l10n` and `src/lib/tw-translations`.
- Get Scratch Blocks through `src/lib/tw-lazy-scratch-blocks.js`, which loads it on demand, rather than importing `scratch-blocks` directly.

## Community site (`src/community`)

- **File names are PascalCase** for components and pages: `src/community/components/CommentThread.jsx` with `CommentThread.module.css` next to it. Helpers and hooks are kebab-case `.js` files (`use-escape.js`, `search-rank.js`).
- **Styles use explicit `.module.css` files.** Shared design tokens are in `src/community/styles/`. `pnpm run check:community-css` enforces the community CSS rules.
- **Text goes through the community catalog**: `const {text} = useCommunityIntl()` from `src/community/i18n.jsx`, then `text('English text')`. The English text is the key. Run `pnpm run i18n:community:extract` after adding strings. Catalogs are in `src/community/translations/`.
- The community override in `oxlint.config.mts` turns off `jsx-no-literals`, `jsx-no-bind` and `prop-types`, so those are not required here.
- API calls go through `src/community/api` (one file per resource, composed in `index.js`), which wraps `src/lib/community/api.js`.

## Modules and TypeScript (`src/modules`)

New shared code goes in `src/modules/<name>/`, written in TypeScript. A module is a folder with an `index.ts` that is its only public entry point. Everything else in the folder is private to it.

- **Import a module through its index.** Write `import {local} from '../modules/storage'`, never `'../modules/storage/store'`. Lint rejects deep imports between modules.
- **Modules sit below both apps.** A module may not import from `components`, `containers`, `community`, `playground`, `reducers` or `addons`. If it needs something from the UI, take it as an argument.
- **TypeScript is strict.** `pnpm run typecheck` runs `tsc` over the repository. JavaScript files are not type checked, but TypeScript files get `strict`, `noUncheckedIndexedAccess`, and the typescript-eslint strict and stylistic rule sets. Export types alongside the functions that use them.
- **Only Jest reads `babel.config.cjs`.** Vite compiles the site with Rolldown and Oxc, which do not use Babel.
- **Oxlint runs the lint rules.** `oxlint.config.mts` says which rules apply where, and `scripts/oxlint/rules.mjs` lists them. Oxlint has no version of some ESLint, React and import rules, or one that catches less, so `scripts/oxlint/eslint-*.mjs` runs the originals inside it under the `eslint-core/`, `eslint-react/` and `eslint-import/` prefixes. Disable comments use the original names, such as `max-len` or `react/prop-types`. Set a rule for one file or folder in the config, because Oxlint ignores `/* eslint rule: */` and `/* global */` comments.
- **Tests for a module** go in `test/unit/modules/<name>.test.ts` and import from `@jest/globals`.

Current modules:

| Module | What it owns |
| --- | --- |
| `game-items` | Which picture of a portable item may be shown. `itemPicture` allows pictures embedded in the item and costumes the API serves from our own storage, and leaves out pictures from other sites. |
| `platform-api` | The MistWarp API transport: `createPlatformApi` gives `request`, `requestRaw`, `upload` and `logout`, plus the session (stored token, session providers, the Rotur validator exchange) and the GET response cache. Error construction, analytics and sign-in side effects are passed in. `src/lib/community/api.js` composes it for the app. |
| `storage` | `local` and `session` stores that never throw: `readString`, `readJSON` (typed only when given a type guard, `unknown` otherwise), `readBoolean`, the matching writes, `remove`, `keys`, and `isAvailable` for code that must tell blocked storage from a missing key. `createStore` wraps any other Storage, such as one passed in by a caller. Also reads the legacy `tw:addons` settings blob. |
| `project-session` | Editor state that belongs to the open project, kept beside the VM rather than on it. `projectSession(vm)` returns its record (unsaved imported changes, which git remotes may be pushed, and history hydration). `detachProjectSession(vm)` detaches the workspace. `setLoadHandoff` and `takeLoadHandoff` pass the release, rollback and history callbacks from the project fetcher to the VM manager. |
| `extension-access` | What the open project's code may reach without asking. `extensionAccess(vm)` lists what was held back because it needs the whole page (`withhold`, `release`, `isWithheld`, `withheld`, `subscribe`), with `PROJECT_CODE` standing for raw JavaScript blocks, and `beginProject` clears it for a new project. `canEmbedPage`, `canOpenPage` and `downloadAction` decide which addresses a project may embed, open or download. `containers/tw-security-manager.jsx` applies both. |
| `blocks-registry` | The loaded scratch-blocks library and the editor's active workspace. `setScratchBlocks`, `getScratchBlocks` and `whenScratchBlocks` (a promise for code that runs before the library loads), and `setActiveWorkspace`, `getActiveWorkspace` and `onActiveWorkspace` (called with the new workspace, or `null` when the blocks pane unmounts). `containers/blocks.jsx` is the only writer. `limitBlockKeys` keeps block shortcuts such as Delete from acting while blocks do not have the keyboard. |
| `block-drawing` | What the blocks editor leaves out of the page while scripts are off screen. `drawOffscreenBlocks(script)` draws a whole script until the current task ends, so call it before copying a script's SVG, and `withWholeScripts` does the same around context menu items that addons add. `installBlockDragOverflow(workspace)` marks the elements around the drag surface with `data-holds-block-drag` during a drag. |
| `editor-layout` | The editor shell's size rules. `chooseEditorArrangement` picks `side` (stage beside the code), `stacked` (stage above the code, for portrait tablets) or `phone` (one pane at a time) from the space the editor has, never from the device. The rest are minimum editor pane and page sizes, the stage panel clamps for resizing, dragging and keyboard steps, and phone and player stages. Callers measure the DOM and pass numbers in. CSS reads the result from `data-editor-arrangement`. |
| `workspace-pinch` | Two-finger pinch and pan on the blocks workspace. `attachWorkspacePinch(workspace)` turns touches into the wheel events the workspace already zooms and scrolls with, and returns the function that removes it. |
| `paused-audio` | Silencing a runtime's audio while it is paused: `silenceAudioWhilePaused(runtime)` follows `RUNTIME_PAUSED` and `RUNTIME_UNPAUSED`, sets `audioEngine.paused` and suspends or resumes the audio context. The debugger and the packager pause button use it beside the VM's own pause. |
| `sound-compression` | Storing large WAV sounds as Ogg Opus without anyone having to ask. `compressSounds(files, {compressed, findMissing, hash, onError})` takes the files of a saved project and swaps each uncompressed WAV that is worth it, and that the server does not hold yet, for Opus; `compressed` remembers the results so `withCompressedSounds` gives history the same files. The open project keeps its WAVs. `turnOpusIntoWav` converts an exported sb3 back, because Scratch refuses Ogg, and `addOpusSupport(audioContext)` decodes Opus with `libopus-wasm` where the browser cannot (Safari before 18.4). The Ogg file pads its start so that nothing has to be trimmed from its end. Reading, resampling and encoding never use the browser's own decoder, so the same WAV gives the same Ogg file everywhere, and the file names the WAV it came from. A converted WAV carries its Opus file along (`readKeptOpus`), so opening a download and saving it again loses nothing. `src/lib/saved-sounds.js` composes it for the editor and the community site; `makePortable` and `makeSoundPortable` belong on every path that hands a file to the user, and `src/lib/git/history-sounds.js` finds sounds the history already holds. |
| `player-sounds` | The small Ogg Opus copies the API keeps of large WAV sounds, used only where a project is played. `readPlayerSounds` checks the list in an API response, `playerSoundsToParam` and `playerSoundsFromParam` carry it in an embed's address, and `fetchPlayerFile` asks for the copy first and the sound itself when that fails. The editor, remixes and downloads never use copies. |
| `project-metadata` | The MistWarp keys in a saved project's `meta`: `installProjectMetadata(vm)` registers `created`, `edited`, `agent` and `author` with `vm.registerProjectMetadata`, and writes the other keys a loaded project had into its next save when the VM does not write them itself. State is kept per VM. `setProjectAuthor` sets the byline and `getLoadedProjectMeta(vm)` returns the open project's meta. |
| `device-sign-in` | Connecting to a server by a code its owner approves there (RFC 8628). `createDeviceSignIn` gives `start` (the code to show and a promise for the answer), `current`, `signOut` (also ends the token on the server), `forget` and `subscribe`. The host, app id and store are passed in. `src/lib/rotur/git-api.js` composes it for Rotur Git. |
| `jump-to-definition` | Shift+Click or middle-click on a custom block scrolls to its define block. `getJumpToDefinition` and `setJumpToDefinition` hold the setting (`mw:jump-to-definition`, on by default, taken from the retired `jump-to-def` addon the first time it is read), and `installJumpToDefinition(ScratchBlocks, {findDefinition, showDefinition})` patches the block click gesture and returns the function that removes it. The find bar installs it. |
| `editor-search` | Searching the open project, for the find bar and the Ctrl+K palette. `createMatcher` ranks text and gives the ranges to highlight, `createShapeReader` and `createBlockTextReader` write a block as people read it (`set score to (speed + 1)`), and `createProjectIndex` indexes one sprite at a time and answers `search`, `outline` and `placesOf`. `calculate` does sums and unit conversions without running code, `readRecents` and `rememberRecent` keep recent choices (`mw:spotlight-recents`), and the gesture functions patch the workspace clicks that open search and return the function that removes them. |
| `rotur-shop` | The Rotur cosmetics store as MistWarp shows it. `fetchStorefront` and `normalizeStorefront` read the public storefront, `shopLayout` mirrors it with overlays and backgrounds first, `fetchWardrobe` reads what the account owns and wears (`cosmetics:view`), `fetchWorn` reads what anyone wears, and `openCheckout` opens rotur.dev's checkout window for an item and reports `rotur:cosmetic` results and the window closing. The window and timers are passed in. |
| `rotur-ui` | The only place that touches `@rotur/ui`, Rotur's shared Preact components. `mountCardPreview(element, preview)` draws the real Rotur profile card wearing a background or profile overlay and returns `update` and `unmount`. The element needs the `rotur-ui` class, which the package's styles are scoped to, and its colours come from `--color-*` tokens set on it. `mountProfileCard(element, options)` draws someone's own card for their profile page, with everything they wear; the caller passes a `body` element that the card places under the name, so React can render into it with a portal. Import the module only from lazy pages or with `import()`: it brings Preact with it. |
| `script-placement` | Where scripts written in code mode land on the blocks canvas. `placeScripts` puts new scripts below the ones already there, with a margin, using estimated heights. |
| `scene-editing` | Geometry for arranging sprites in the Scene tab of code mode: `spriteShapeOf` and `cornersOf` give the outline of a sprite, `sizeTowards` and `directionTowards` turn a drag into a size or a direction. |
| `live-code` | When code mode text goes live. `createLiveQueue` waits for typing to pause and runs one update at a time per file, `asksFirst` picks the changes that need a yes first (many blocks, cloud variables, lists with items), and `runningScripts` with `restartStopped` keeps scripts running across an update. `mergeLines` joins edits made to different lines of one script in the code and in the blocks. |
| `render-pacing` | Holds back re-renders caused only by fast changing sprite details. `onlyTargetDetailsChanged` compares two sets of props, `createRenderPacer` lets one render through at a time and schedules the last one. |
| `block-drop` | Dropping real blocks into code. `watchBlockDrag` follows a block dragged out of the blocks area, `droppedCode` takes the block's code out of its emitted script, `insertionFor` works out where it goes in the text, and `dropMarkerExtension` with `setDropMarker` shows that place. |
| `tile-layout` | How the tiles of code mode are divided: a tree of rows and columns with a share for each tile. `insertTile` splits a tile on one side, `keepTiles` drops closed ones, `arrangeTiles` makes columns, rows or a grid, `moveDivider` resizes, and `measureTiles` gives where every tile and divider goes, as fractions of the whole area. |
| `saved-tiles` | The tile layout of each recent project, kept in local storage. `rememberLayout` saves it with a description of every tab, and `recallLayout` finds the tabs again after a reload and closes the tiles whose tabs are gone. The caller describes and locates tabs, because sprite ids change on every load. |
| `project-data` | Keeping a project's IndexedDB databases between visits. The locked player only has an in-memory IndexedDB, so `keepProjectDatabases` restores the saved databases before the project starts and sends each changed one to the project page, except MistWarp's own git databases (`GIT_DATABASE`). There, `answerPlayer` answers those messages from `createProjectDataStore(projectId)`, which holds up to `PROJECT_DATA_LIMIT` per project. |
| `ai-disclosure` | What a project says about AI: the levels (`none`, `assisted`, `generated`) and uses, `aiLevelOf` for project pages and cards, `asksBeforeSharing` for the question at the first share, and the visitor's list filter (`mw:ai-filter`) with `readAiFilter`, `writeAiFilter` and `passesAiFilter`. |
| `build-kind` | How the API says a project was built (`code`, `javascript`, or nothing for blocks): `buildKindOf`, and the list filter with `readBuildFilter`, `writeBuildFilter` (remembers only Blocks, as `mw:blocks-only`) and `passesBuildFilter`. |
| `sprite-undo` | Block undo history for each sprite. `spriteUndo` keeps a sprite's undo and redo steps when the workspace reloads or shows another sprite, and puts them back only if the blocks they mention have not been changed by something else. |
| `line-problems` | Problems shown at the end of their line in a CodeMirror editor, with quick fix buttons: `lineProblemsExtension` follows the editor's diagnostics, and `shiftEdits` moves a fix's edits along with typing. |
| `theme-values` | What a theme may contain. `isThemeValue` allows only colours, filters and linear gradients, `readThemeAccent` keeps the allowed parts of an accent, `readProjectTheme` cleans a theme stored in a project and leaves out web fonts and wallpapers from other sites, `fontFamilyList` and `imageAddress` write font names and picture addresses safely into CSS. Read themes through these where they come in; `CustomTheme` and `buildProjectTheme` already do. |
| `collab-document` | A project as live collaboration sees it: targets, blocks, variables, comments, costumes and sounds as small records, changed by JSON edits. `applyEdits` applies edits and repairs the result the same way everywhere, `revertChange` takes them back, `hashOf` compares copies, and `diffRecord` finds the smallest edit. The editor and `collab-server` run this same code. |
| `collab-protocol` | The messages between the editor and `collab-server`, their limits, and the framing that compresses and splits large ones. |
| `collab-client` | The editor's side of a live session. `Session` connects, reconnects and keeps the shared document with unsent edits on top, `VmBridge` carries edits between that document and the VM, `WorkspaceView` redraws only the scripts that changed, and `captureBase`, `zipBase` and `adoptBase` share and load the whole project. `src/lib/collaboration/index.js` composes them for the app. |
| `theme-import` | Opening a theme someone else shared. `readThemeLink` reads an address and says whether it is the MistWarp theme site, `downloadTheme` fetches it with size and time limits and no credentials, and fails with a `ThemeImportError` that names the problem, `readSharedTheme` keeps only checked values from the file, and `hasSameLook` compares two exported themes. |

Never add fields to the VM object. Lint rejects `_mw*` and `__mw*` fields on the VM and its runtime, apart from the ones scratch-vm defines itself; put project state in `project-session`, and install guards in a `WeakSet` or `WeakMap` in the file that installs them.

Don't replace VM or runtime methods to run code around them. Use the extension points scratch-vm provides and keep the function they return to undo it: `runtime.addStepListener({before, after})` for work around each frame, `vm.setPaused` and `vm.isPaused` with the `RUNTIME_PAUSED` and `RUNTIME_UNPAUSED` events for pausing, `vm.addLoadProjectInterceptor` to check or follow project loads, `vm.registerProjectMetadata` for extra `meta` keys, and `vm.setProjectName` for the title extensions see.

Code that needs the loaded library or the active workspace reads it from `blocks-registry`, not from globals. Lint rejects `window.ScratchBlocks`, `window.Blockly`, `AddonHooks.blockly` and `AddonHooks.blocklyWorkspace` outside `containers/blocks.jsx`, which still sets them for addons and userscripts.

Code outside `src/modules/storage` must not touch `localStorage` or `sessionStorage` directly, and lint enforces this across `src`.

## Shared code

- `src/lib` holds code used by both apps or by the editor alone: `src/lib/community` (API client, cached fetch, whether the community build is on), `src/lib/rotur` (Rotur accounts), `src/lib/utils` (small pure helpers), `src/lib/themes`, `src/lib/settings`.
- Reuse the shared helpers in `src/lib/utils` instead of writing local copies: `bytes.js` (`formatBytes`, binary units such as "1.5 MB"; pass `{decimal: true}` for limits sold in decimal units), `async.js` (`sleep`), `copy-text.js` (clipboard copy with a fallback for when the Clipboard API is missing or refused; pass `{document}` for content shown in another window) and `safe-url.js` (`safeUrl`, which keeps only absolute http(s) links). `src/community/format.js` and `src/community/copy-text.js` re-export them for community code.
- Code under `src/community` may import from `src/lib`. Some editor code imports community modules (`src/community/api`, `Markdown.jsx`); for new code that both apps need, prefer a module in `src/lib`.
- Configuration that differs between environments comes from `process.env.*` values that `vite.config.mjs` defines (see `.env.example`). Always give a fallback, as in `process.env.MW_API_BASE || 'https://api.mistwarp.org/v1'`, because Jest does not run the Vite `define` step.
- `src/addons/addons` and `src/generated` are vendored or generated. Oxlint skips them; keep changes to them minimal.
- `src/packager` is the imported TurboWarp Packager and owns packaging behaviour, so change it there (see `src/packager/README.md`); `scripts/vite-packager.mjs` rebuilds the player scripts. Oxlint skips it and it keeps its upstream style, so lint does not check those changes; cover them with unit tests instead.

## Components and state

- Write new components as function components with hooks. Class components remain in older editor code; convert them only when you are changing them substantially anyway.
- Editor state that several components share lives in Redux (`src/reducers`). Community state lives in React context (`UserContext.jsx`) and component state.

## Dropdowns

The editor and the community site share one dropdown in `src/components/dropdown`. Do not use a native `<select>` or position a menu by hand; `pnpm run check:conventions` rejects new native selects.

- `select-menu.jsx` picks one value from a list. Pass `options` (`value`, `label`, and optionally `icon`, `group` and `disabled`), `value` and `onChange(value)`. Put it inside a `<label>`, give it an `id` for one, or pass `ariaLabel`. `compact` makes it shorter and `plain` drops the field background.
- `dropdown.jsx` opens a menu from any button: `renderTrigger` draws the button, and `DropdownItem` or `DropdownOption` are the rows.
- `dropdown-surface.jsx` is the panel on its own, for suggestions under a text field.

The panel opens in the page body, flips above the button when there is no room below, and becomes a bottom sheet on phones. Its colours come from the community tokens where they exist and from the editor theme elsewhere.

## Windows and dialogs

Windows share one look with the editor panels, so build new ones from the shared pieces instead of styling them again:

- `src/containers/windowed-modal.jsx` draws the frame. Pass `fitContent` for dialogs; leave it off only for windows with their own scrolling area.
- `src/css/window.css` has the body, footer, field, input, textarea, choice, tabs, warning and error styles. Import it as `windowStyles`, above the component's own stylesheet.
- `src/components/button/button.jsx` with a `variant` (`primary`, `secondary`, `danger`, `dangerOutline`) is the only text button. Use one primary button per view.
- `src/components/modal-sidebar` is the sidebar for windows with several pages.
- Sizes come from `src/css/units.css`: `$radius` for controls and panels, `$radius-small` for key caps and badges, `$radius-round` for pills, `$control-height`, `$window-padding`, and `$text-small`, `$text-body`, `$text-title` and `$text-large`.
- A selected tab, sidebar item or row has an accent outline, never a filled block.

## Tests

- Unit tests live in `test/unit` and run with Jest and jsdom. Name them after what they cover (`community-comment-thread.test.jsx`, `lib/starter-projects.test.js`).
- The test setup uses Enzyme with the React 16 adapter. React Testing Library is not installed yet, so prefer to put logic in plain functions or hooks and test those directly, and keep component tests to rendering and the main interactions.
- `test/integration` holds Selenium tests that run against a build (`pnpm run test:integration`). Plain `jest` skips them.

## Planned tooling changes

These need new packages, so they are follow-ups rather than current practice: React Testing Library in place of Enzyme, Playwright in place of Selenium for the browser tests, a component workshop (Storybook or Ladle), and Mock Service Worker for API mocks in tests.
