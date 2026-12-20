import type { TextareaRenderable } from "@opentui/core"

export type Skill = { id: string; description?: string }

// OpenCode 2.6.6 identifies its main prompt with these editor traits. Ignore
// dialogs, shell commands and the host's own autocomplete sessions.
export function readMention(input: TextareaRenderable) {
  if (input.isDestroyed || !input.focused) return
  const traits = input.traits
  if (!("owner" in traits && traits.owner === "opencode" && "role" in traits && traits.role === "prompt")) return
  if (traits.status === "SHELL" || traits.capture?.includes("submit") || input.hasSelection()) return

  const buffer = input.editBuffer
  const end = input.cursorOffset
  const line = buffer.getTextRange(buffer.getLineStartOffset(input.logicalCursor.row), end)
  const token = /(?:^|\s)(\$[\p{L}\p{M}\p{N}_.:-]*)$/u.exec(line)?.[1]
  // Don't steal Enter for amounts or environment variables such as $HOME.
  if (!token || /^\$(?:[\d.]+|[A-Z_][A-Z0-9_]+)$/.test(token)) return

  const typeId = input.extmarks.getTypeId("prompt-part")
  if (typeId === null) return
  const start = end - buffer.measureText(token)
  const marks = input.extmarks.getAllForTypeId(typeId)
  if (marks.some((mark) => mark.start < end && mark.end > start)) return
  const attached = new Set<string>()
  for (const mark of marks) {
    if (mark.data?.skill) attached.add(mark.data.skill.id)
  }
  return { start, end, typeId, query: token.slice(1), attached }
}

export type Mention = NonNullable<ReturnType<typeof readMention>>

export function suggestions(skills: readonly Skill[], mention: Mention) {
  const query = mention.query.toLowerCase()
  return skills
    .filter((skill) => !mention.attached.has(skill.id))
    .map((skill) => ({ skill, score: rank(skill.id.toLowerCase(), query) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => a.score - b.score || a.skill.id.localeCompare(b.skill.id))
    .map((item) => item.skill)
}

function rank(id: string, query: string) {
  if (id === query) return 0
  if (id.startsWith(query)) return 1
  if (id.includes(query)) return 2
  // Match initials such as "fd" for "frontend-design", then other
  // subsequences. Prefer a tighter match with fewer skipped characters.
  const initials = id.split(/[-_.:]/).map((part) => part[0]).join("")
  if (initials.startsWith(query)) return 3
  let next = 0
  let skipped = 0
  for (const char of query) {
    const index = id.indexOf(char, next)
    if (index < 0) return -1
    if (next > 0) skipped += index - next
    next = index + char.length
  }
  return skipped <= query.length ? 4 + next - query.length : -1
}

export function attach(input: TextareaRenderable, mention: Mention, id: string) {
  const live = readMention(input)
  if (!live || live.start !== mention.start || live.query !== mention.query || live.attached.has(id)) return
  const text = `$${id}`
  const next = input.getTextRange(live.end, live.end + 1)
  input.setSelection(live.start, live.end)
  input.insertText(text + (/\s/.test(next) ? "" : " "))
  const end = live.start + input.editBuffer.measureText(text)

  // The host rebinds prompt-part marks carrying skill data on content
  // change (the same path used to recover a skill after undo).
  input.extmarks.create({
    start: live.start,
    end,
    virtual: true,
    typeId: live.typeId,
    styleId: input.syntaxStyle?.getStyleId("extmark.skill") ?? undefined,
    data: { skill: { id, mention: { start: live.start, end, text } } },
  })
  if (next === " ") input.cursorOffset = end + 1
}
