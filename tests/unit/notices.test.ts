import { describe, expect, it } from 'vitest'
import { newAnswerNotice } from '@/lib/notices'

const base = {
  to: 'organizer@example.com',
  siteName: 'Overlap',
  pollUrl: 'https://polls.example/p/abc123',
  pollTitle: 'Team dinner',
  timeZone: 'America/Chicago',
  answerName: 'Bo',
  picked: [{ startsAt: '2027-01-12T15:00:00.000Z', endsAt: '2027-01-12T16:00:00.000Z' }],
  answerCount: 3,
  pausing: false,
}

describe('newAnswerNotice', () => {
  it('names the person, the poll and the times in the poll\'s own zone', () => {
    const message = newAnswerNotice(base)
    expect(message.to).toBe('organizer@example.com')
    expect(message.subject).toBe('Bo answered: Team dinner')
    expect(message.lines[0]).toBe('Bo answered your poll "Team dinner".')
    expect(message.lines[1]).toContain('Times that work for Bo')
    expect(message.list).toHaveLength(1)
    // 15:00 UTC is 9:00 in Chicago in January.
    expect(message.list?.[0]).toMatch(/January 12/)
    expect(message.list?.[0]).toMatch(/9:00/)
    expect(message.closing).toEqual(['3 people have answered so far.'])
    expect(message.action).toEqual({ label: 'See all answers', url: 'https://polls.example/p/abc123' })
  })

  it('says so when none of the times work', () => {
    const message = newAnswerNotice({ ...base, picked: [], answerCount: 1 })
    expect(message.lines[1]).toBe('Bo said that none of the times work.')
    expect(message.list).toEqual([])
    expect(message.closing).toEqual(['This is the first answer.'])
  })

  it('warns on the last email before a pause', () => {
    const message = newAnswerNotice({ ...base, pausing: true })
    expect(message.closing?.[1]).toMatch(/paused for a while/)
  })
})
