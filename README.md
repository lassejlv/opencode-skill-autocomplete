# OpenCode skill autocomplete

Type `$` at the start of the OpenCode terminal prompt or after whitespace.
Type part of a skill ID to filter the list. For example, `Use $front` can
complete to `Use $frontend-design ` when that skill is available.

- Use ↑ / ↓ or Ctrl+P / Ctrl+N to move, and Tab or Enter to select. You can also click a row.
- Selection attaches the skill to the draft. It does not send the message.
- Esc closes the list and keeps the text literal. Typing a name without selecting it also leaves it as text.
- The list uses the current project's OpenCode skill catalog and skips skills already attached to the draft.
- Shell mode, dollar amounts, and uppercase variables such as `$HOME` stay literal. `@` and `/` keep their normal behavior.

## Install

Clone the plugin and print its absolute path:

```sh
gh repo clone lassejlv/opencode-skill-autocomplete
realpath opencode-skill-autocomplete
```

Add the printed path to `plugins` in `~/.config/opencode/cli.json`.
Keep any other plugins and settings you already have.

```json
{
  "plugins": ["/absolute/path/to/opencode-skill-autocomplete"]
}
```

OpenCode provides the runtime packages. No build or server plugin is required.
Remove the entry to disable it.

## Compatibility

Tested with the standard OpenCode 2.6.6 terminal UI. The plugin uses OpenCode's
autocomplete keybindings, theme and skill list. OpenCode has no public hook for
adding a prompt trigger, so `src/prompt.ts` uses the focused editor's prompt
traits and `prompt-part` marks. These conventions may change in later releases.
Desktop, web and `opencode mini` use different editors.

For development, run `bun install --frozen-lockfile`, `bun test` and `bun run typecheck`.
