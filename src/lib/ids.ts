import 'server-only'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

// No vowels and no look-alikes (0/o, 1/l/i): links stay readable aloud and
// cannot spell words by accident.
const ALPHABET = '23456789bcdfghjkmnpqrstvwxz'

/** A hard-to-guess poll id, e.g. "k7m2xq9tbw4d" (about 57 bits). */
export function newPollId(): string {
  let id = ''
  for (let i = 0; i < 12; i++) id += ALPHABET[randomInt(ALPHABET.length)]
  return id
}

export function newToken(): string {
  return randomBytes(24).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function tokenMatches(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashToken(token), 'hex')
  const expected = Buffer.from(expectedHash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
