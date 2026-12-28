# Release notes

For a user-visible release, prepend its package version and a short list of user-facing changes to [notes.json](../src/modules/updates/notes.json). Keep the six most recent entries. The app bundles them for offline reading and the build includes them in version.json so older tabs can show the new notes before updating.

Routine builds stay quiet. For a critical release only, set MW_CRITICAL_UPDATE=true for that build. Every other value, including an unset variable, defaults to silent. The notice can be dismissed and never reloads a tab.
