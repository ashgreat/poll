import { describe, expect, it } from 'vitest'
import { createPollSchema, fieldErrors, updatePollSchema, voteSchema } from '@/lib/validation'

const soon = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString()

const base = {
  title: '  Team   offsite ',
  description: 'Line one\r\nLine two',
  location: '',
  timezone: 'Europe/Amsterdam',
  ownerName: ' Ada  Lovelace ',
  ownerEmail: ' Ada@Example.COM ',
  slots: [{ startsAt: soon(24), endsAt: soon(25) }],
}

describe('createPollSchema', () => {
  it('normalises text, email and slots', () => {
    const parsed = createPollSchema.parse(base)
    expect(parsed.title).toBe('Team offsite')
    expect(parsed.description).toBe('Line one\nLine two')
    expect(parsed.ownerName).toBe('Ada Lovelace')
    expect(parsed.ownerEmail).toBe('ada@example.com')
    expect(parsed.slots[0].startsAt).toBeInstanceOf(Date)
  })

  it('reports one message per field', () => {
    const result = createPollSchema.safeParse({ ...base, title: '   ', ownerEmail: 'nope', slots: [] })
    expect(result.success).toBe(false)
    if (!result.success) {
      const errors = fieldErrors(result.error)
      expect(errors.title).toBe('Give the poll a title.')
      expect(errors.ownerEmail).toMatch(/email/)
      expect(errors.slots).toBe('Add at least one time.')
    }
  })

  it('rejects slots that end before they start, repeat, or sit in the past', () => {
    const backwards = createPollSchema.safeParse({ ...base, slots: [{ startsAt: soon(25), endsAt: soon(24) }] })
    expect(backwards.success).toBe(false)

    const slot = { startsAt: soon(24), endsAt: soon(25) }
    const repeated = createPollSchema.safeParse({ ...base, slots: [slot, slot] })
    expect(repeated.success).toBe(false)

    const past = createPollSchema.safeParse({ ...base, slots: [{ startsAt: soon(-72), endsAt: soon(-71) }] })
    expect(past.success).toBe(false)

    // Editing an older poll may keep a time that has since passed.
    const { ownerEmail: _ownerEmail, ...withoutEmail } = base
    const edited = updatePollSchema.safeParse({ ...withoutEmail, slots: [{ startsAt: soon(-72), endsAt: soon(-71) }] })
    expect(edited.success).toBe(true)
  })

  it('rejects unknown time zones and a filled honeypot', () => {
    expect(createPollSchema.safeParse({ ...base, timezone: 'Mars/Olympus' }).success).toBe(false)
    expect(createPollSchema.safeParse({ ...base, website: 'http://spam.test' }).success).toBe(false)
  })

  it('caps the number of slots', () => {
    const slots = Array.from({ length: 61 }, (_, i) => ({ startsAt: soon(24 + i * 2), endsAt: soon(25 + i * 2) }))
    expect(createPollSchema.safeParse({ ...base, slots }).success).toBe(false)
  })
})

describe('voteSchema', () => {
  it('accepts a name with no email and no picks', () => {
    const parsed = voteSchema.parse({ name: ' J ', email: '', slotIds: [] })
    expect(parsed.name).toBe('J')
    expect(parsed.email).toBe('')
  })

  it('accepts unusual but valid names and emails', () => {
    for (const name of ['Aleksandra Wiśniewska-Kowalczyk', '王秀英', 'نور الهدى عبد الرحمن', '🦊 Fox']) {
      expect(voteSchema.safeParse({ name, slotIds: ['1'] }).success).toBe(true)
    }
    const parsed = voteSchema.parse({ name: 'Sam', email: 'First.Last+poll@Example.com', slotIds: ['12', '13'] })
    expect(parsed.email).toBe('first.last+poll@example.com')
  })

  it('rejects empty names, bad emails and non-numeric slot ids', () => {
    expect(voteSchema.safeParse({ name: '   ', slotIds: [] }).success).toBe(false)
    expect(voteSchema.safeParse({ name: 'Sam', email: 'sam@', slotIds: [] }).success).toBe(false)
    expect(voteSchema.safeParse({ name: 'Sam', slotIds: ['1; drop table'] }).success).toBe(false)
  })
})
