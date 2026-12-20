import { Plugin } from "@opencode/plugin/tui"
import { CliRenderEvents, TextareaRenderable, type BoxRenderable } from "@opentui/core"
import { createEffect, createMemo, createSignal, Index, on, onCleanup, onMount, Show } from "solid-js"
import { attach, readMention, suggestions, type Mention, type Skill } from "./prompt"

export default Plugin.define({
  id: "skill-autocomplete",
  setup(context) {
    return context.ui.slot({ append: "app", render: () => <Completion context={context} /> })
  },
})

function Completion(props: { context: Plugin.Context }) {
  const ctx = props.context
  const renderer = ctx.renderer
  const [editor, setEditor] = createSignal<TextareaRenderable>()
  const [mention, setMention] = createSignal<Mention>()
  const close = () => setMention(undefined)

  function focus() {
    close()
    const input = renderer.currentFocusedEditor
    setEditor(input instanceof TextareaRenderable ? input : undefined)
  }
  renderer.on(CliRenderEvents.FOCUSED_EDITOR, focus)
  onCleanup(() => renderer.off(CliRenderEvents.FOCUSED_EDITOR, focus))
  focus()

  createEffect(() => {
    const input = editor()
    if (!input) return
    const change = () => setMention(readMention(input))
    const cursor = () => {
      const current = mention()
      if (!current || input.isDestroyed || input.cursorOffset === current.end) return
      // Edits emit cursor-changed first. Let content-changed update the
      // open menu in place, and dismiss only for a standalone cursor move.
      queueMicrotask(() => {
        if (mention() === current) close()
      })
    }
    const traits = () => {
      if (mention() && !readMention(input)) close()
    }
    input.editBuffer.on("content-changed", change)
    input.editBuffer.on("cursor-changed", cursor)
    input.on("traits-changed", traits)
    onCleanup(() => {
      input.editBuffer.off("content-changed", change)
      input.editBuffer.off("cursor-changed", cursor)
      input.off("traits-changed", traits)
    })
  })

  // The TUI keeps this location-scoped list in sync, including project
  // skills, MCP skills and changes arriving while the menu is open.
  const items = createMemo(() => {
    const current = mention()
    if (!current) return []
    return suggestions(ctx.data.location.skill.list(ctx.location) ?? [], current)
  })
  function choose(skill: Skill) {
    const input = editor()
    const current = mention()
    close()
    if (input && current) attach(input, current, skill.id)
  }
  return (
    <Show when={items().length > 0}>
      <Menu context={ctx} input={editor()!} items={items()} choose={choose} close={close} />
    </Show>
  )
}

function Menu(props: {
  context: Plugin.Context
  input: TextareaRenderable
  items: Skill[]
  choose: (skill: Skill) => void
  close: () => void
}) {
  const ctx = props.context
  const [selected, setSelected] = createSignal(0)
  const [position, setPosition] = createSignal({ x: 0, y: 0, width: 0 })
  const height = () => Math.min(10, props.items.length, Math.max(1, position().y))
  let box: BoxRenderable

  // Position relative to the app slot, including any sidebar or vertical tabs.
  onMount(() => {
    const layout = () => {
      if (props.input.isDestroyed || box.isDestroyed) return
      const anchor = props.input.parent?.parent ?? props.input
      const x = anchor.x - (box.parent?.x ?? 0)
      const y = anchor.y - (box.parent?.y ?? 0)
      const width = anchor.width
      setPosition((old) => old.x === x && old.y === y && old.width === width ? old : { x, y, width })
    }
    layout()
    ctx.renderer.on(CliRenderEvents.FRAME, layout)
    onCleanup(() => ctx.renderer.off(CliRenderEvents.FRAME, layout))
  })

  createEffect(on(() => props.items, () => setSelected(0)))
  const offset = createMemo((start: number) => {
    const index = selected()
    const size = height()
    const last = Math.max(0, props.items.length - size)
    return Math.min(last, index, Math.max(start, index - size + 1))
  }, 0)
  function move(delta: number) {
    const count = props.items.length
    setSelected((index) => (index + delta + count) % count)
  }
  function accept() {
    const skill = props.items[selected()]
    if (skill) props.choose(skill)
  }

  // Reuse OpenCode's configured @ shortcuts, scoped to this menu and editor.
  const mode = "skill-autocomplete"
  onCleanup(ctx.keymap.mode.push(mode))
  ctx.keymap.layer(() => ({
    mode,
    target: () => props.input,
    commands: [
      { id: "prompt.autocomplete.prev", run: () => move(-1) },
      { id: "prompt.autocomplete.next", run: () => move(1) },
      { id: "prompt.autocomplete.select", run: accept },
      { id: "prompt.autocomplete.complete", run: accept },
      { id: "prompt.autocomplete.hide", run: props.close },
      { id: "prompt.clear", run: props.close },
    ],
  }))

  return (
    <box
      ref={(node: BoxRenderable) => (box = node)}
      position="absolute"
      left={position().x}
      top={position().y - height()}
      width={position().width}
      height={height()}
      zIndex={100}
      backgroundColor={ctx.theme.background.raised.high}
      onMouseScroll={(event) => {
        event.stopPropagation()
        if (event.scroll?.direction === "up") setSelected((index) => Math.max(0, index - 1))
        if (event.scroll?.direction === "down") setSelected((index) => Math.min(props.items.length - 1, index + 1))
      }}
    >
      <Index each={props.items.slice(offset(), offset() + height())}>
        {(item, row) => {
          const index = () => row + offset()
          const active = () => index() === selected()
          return (
            <box
              height={1}
              flexDirection="row"
              onMouseMove={() => setSelected(index())}
              onMouseDown={(event) => {
                if (event.button === 0) props.choose(item())
              }}
            >
              <text fg={active() ? ctx.theme.text.formfield.focused : ctx.theme.border.base}>┃</text>
              <box
                flexDirection="row"
                flexGrow={1}
                minWidth={0}
                paddingX={1}
                gap={1}
                backgroundColor={active() ? ctx.theme.background.action.primary.focused : ctx.theme.background.raised.high}
              >
                <text
                  fg={active() ? ctx.theme.text.action.primary.focused : ctx.theme.text.base}
                  flexShrink={0}
                  maxWidth={Math.max(1, position().width - 5)}
                  wrapMode="none"
                  truncate
                >
                  {`$${item().id}`}
                </text>
                <text
                  fg={active() ? ctx.theme.text.action.primary.focused : ctx.theme.text.muted}
                  wrapMode="none"
                  flexShrink={1}
                  minWidth={0}
                >
                  {item().description?.replace(/\s+/g, " ").trim()}
                </text>
              </box>
              <text fg={ctx.theme.border.base}>┃</text>
            </box>
          )
        }}
      </Index>
    </box>
  )
}
