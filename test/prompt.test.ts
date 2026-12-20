import { expect, test } from "bun:test"
import { TextareaRenderable } from "@opentui/core"
import { createTestRenderer } from "@opentui/core/testing"
import { attach, readMention, suggestions } from "../src/prompt"

async function prompt(text: string) {
  const setup = await createTestRenderer({ width: 80, height: 10 })
  const input = new TextareaRenderable(setup.renderer, {})
  setup.renderer.root.add(input)
  input.focus()
  const traits = { owner: "opencode", role: "prompt", capture: ["tab"] } as const
  input.traits = traits
  input.extmarks.registerType("prompt-part")
  input.insertText(text)
  return { input, [Symbol.asyncDispose]: () => setup.dispose() }
}

test("bare $ lists skills; an exact ID, prefix and substring precede fuzzy matches", async () => {
  await using field = await prompt("$")
  const input = field.input
  const skills = ["test-review", "review-notes", "review", "frontend-design"].map((id) => ({ id }))
  const ids = () => suggestions(skills, readMention(input)!).map((skill) => skill.id)
  expect(ids()).toEqual(["frontend-design", "review", "review-notes", "test-review"])
  input.insertText("Review")
  expect(ids()).toEqual(["review", "review-notes", "test-review"])
  input.insertText(" $fd")
  expect(ids()).toEqual(["frontend-design"])
  input.insertText(" $rvwxyz")
  expect(ids()).toEqual([])
})

test("only triggers at the start of a word in the normal prompt", async () => {
  await using field = await prompt("")
  const input = field.input
  for (const text of ["@docs", "/skills", "foo$docs", "\\$docs", "$$", "$25.50", "${VAR}", "$HOME", "$docs "]) {
    input.insertText(text)
    expect(readMention(input)).toBeUndefined()
    input.clear()
  }
  input.insertText("test $team:dep")
  expect(readMention(input)?.query).toBe("team:dep")
  input.traits = { ...input.traits, status: "SHELL" }
  expect(readMention(input)).toBeUndefined()
  input.traits = { ...input.traits, status: undefined, capture: ["submit", "tab"] }
  expect(readMention(input)).toBeUndefined()
  input.traits = { capture: ["tab"] }
  expect(readMention(input)).toBeUndefined()
})

test("inserts a native skill mark at the cursor with correct multiline and wide-character offsets", async () => {
  const prefix = "first line\n🌱 æøå "
  await using field = await prompt(prefix + "$fr here")
  const input = field.input
  const start = input.editBuffer.measureText(prefix)
  input.cursorOffset = start + 3
  attach(input, readMention(input)!, "frontend-design")
  expect(input.plainText).toBe(prefix + "$frontend-design here")
  expect(input.cursorOffset).toBe(start + 17)
  expect(input.extmarks.getAllForTypeId(input.extmarks.getTypeId("prompt-part")!)).toMatchObject([
    {
      start,
      end: start + 16,
      virtual: true,
      data: { skill: { id: "frontend-design", mention: { start, end: start + 16, text: "$frontend-design" } } },
    },
  ])
})

test("keeps earlier attachments, skips duplicates and allows undoing a skill deletion", async () => {
  await using field = await prompt("@docs $gi")
  const input = field.input
  input.extmarks.create({
    start: 0, end: 5, virtual: true, typeId: input.extmarks.getTypeId("prompt-part")!,
    data: { skill: { id: "docs" } },
  })
  attach(input, readMention(input)!, "gitty")
  expect(input.plainText).toBe("@docs $gitty ")
  input.deleteCharBackward()
  expect(readMention(input)).toBeUndefined()
  input.deleteCharBackward()
  expect(input.plainText).toBe("@docs ")
  input.undo()
  expect(input.plainText).toBe("@docs $gitty")
  input.insertText(" $")
  const skills = [{ id: "docs" }, { id: "gitty" }, { id: "other" }]
  expect(suggestions(skills, readMention(input)!)).toEqual([{ id: "other" }])
})

test("does not overwrite a changed prompt or a selection", async () => {
  await using field = await prompt("use $fr")
  const input = field.input
  const mention = readMention(input)!
  input.insertText("ont")
  attach(input, mention, "frontend-design")
  expect(input.plainText).toBe("use $front")
  input.setSelection(0, 3)
  expect(readMention(input)).toBeUndefined()
  input.clearSelection()
  input.blur()
  expect(readMention(input)).toBeUndefined()
})
