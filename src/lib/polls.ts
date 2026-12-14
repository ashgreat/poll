import 'server-only'
import type { PoolClient } from 'pg'
import { query, transaction } from './db'
import { hashToken, newPollId, newToken, tokenMatches } from './ids'
import { LIMITS } from './limits'

export type Slot = { id: string; startsAt: string; endsAt: string }

export type Participant = { id: string; name: string; slotIds: string[] }

export type Poll = {
  id: string
  title: string
  description: string
  location: string
  timezone: string
  ownerName: string
  status: 'open' | 'closed'
  finalSlotId: string | null
  createdAt: string
  slots: Slot[]
  participants: Participant[]
}

/** Owner fields stay on the server; they are only used for access checks and email. */
export type PollOwner = { ownerEmail: string; ownerUserId: string | null }

export type PollSummary = {
  id: string
  title: string
  status: 'open' | 'closed'
  createdAt: string
  slotCount: number
  participantCount: number
  firstSlotAt: string | null
  lastSlotAt: string | null
}

type PollRow = {
  id: string
  title: string
  description: string
  location: string
  timezone: string
  owner_name: string
  owner_email: string
  owner_user_id: string | null
  status: 'open' | 'closed'
  final_slot_id: string | null
  created_at: Date
}

export class PollError extends Error {
  constructor(
    public code: 'not_found' | 'closed' | 'full' | 'invalid_slots' | 'forbidden',
    message: string,
  ) {
    super(message)
  }
}

const POLL_ID = /^[a-z0-9]{8,24}$/

export function isPollId(id: string): boolean {
  return POLL_ID.test(id)
}

export async function getPoll(id: string): Promise<(Poll & PollOwner) | null> {
  if (!isPollId(id)) return null

  const [pollRows, slotRows, participantRows] = await Promise.all([
    query<PollRow>('select * from polls where id = $1', [id]),
    query<{ id: string; starts_at: Date; ends_at: Date }>(
      'select id, starts_at, ends_at from slots where poll_id = $1 order by starts_at, ends_at',
      [id],
    ),
    query<{ id: string; name: string; slot_ids: string[] }>(
      `select p.id, p.name,
              coalesce(array_agg(v.slot_id::text) filter (where v.slot_id is not null), '{}') as slot_ids
         from participants p
         left join votes v on v.participant_id = p.id
        where p.poll_id = $1
        group by p.id
        order by p.created_at, p.id`,
      [id],
    ),
  ])

  const row = pollRows[0]
  if (!row) return null

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    location: row.location,
    timezone: row.timezone,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    ownerUserId: row.owner_user_id,
    status: row.status,
    finalSlotId: row.final_slot_id,
    createdAt: row.created_at.toISOString(),
    slots: slotRows.map((s) => ({
      id: s.id,
      startsAt: s.starts_at.toISOString(),
      endsAt: s.ends_at.toISOString(),
    })),
    participants: participantRows.map((p) => ({ id: p.id, name: p.name, slotIds: p.slot_ids })),
  }
}

/** Strips the owner's private fields before a poll is handed to the browser. */
export function toPublicPoll(poll: Poll & PollOwner): Poll {
  const { ownerEmail: _ownerEmail, ownerUserId: _ownerUserId, ...rest } = poll
  return rest
}

export async function createPoll(input: {
  title: string
  description: string
  location: string
  timezone: string
  ownerName: string
  ownerEmail: string
  ownerUserId: string | null
  slots: { startsAt: Date; endsAt: Date }[]
}): Promise<string> {
  return transaction(async (client) => {
    const id = newPollId()
    await client.query(
      `insert into polls (id, title, description, location, timezone, owner_name, owner_email, owner_user_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id,
        input.title,
        input.description,
        input.location,
        input.timezone,
        input.ownerName,
        input.ownerEmail,
        input.ownerUserId,
      ],
    )
    await insertSlots(client, id, input.slots)
    return id
  })
}

async function insertSlots(client: PoolClient, pollId: string, slots: { startsAt: Date; endsAt: Date }[]) {
  if (slots.length === 0) return
  await client.query(
    `insert into slots (poll_id, starts_at, ends_at)
     select $1, s, e from unnest($2::timestamptz[], $3::timestamptz[]) as t(s, e)
     on conflict do nothing`,
    [pollId, slots.map((s) => s.startsAt.toISOString()), slots.map((s) => s.endsAt.toISOString())],
  )
}

/**
 * Replaces a poll's details and times. Times that are unchanged keep their id,
 * and therefore their votes; removed times take their votes with them.
 */
export async function updatePoll(
  id: string,
  input: {
    title: string
    description: string
    location: string
    timezone: string
    ownerName: string
    slots: { startsAt: Date; endsAt: Date }[]
  },
): Promise<void> {
  await transaction(async (client) => {
    const updated = await client.query(
      `update polls
          set title = $2, description = $3, location = $4, timezone = $5, owner_name = $6, updated_at = now()
        where id = $1`,
      [id, input.title, input.description, input.location, input.timezone, input.ownerName],
    )
    if (updated.rowCount === 0) throw new PollError('not_found', 'This poll no longer exists.')

    await client.query(
      `delete from slots
        where poll_id = $1
          and (starts_at, ends_at) not in (
            select s, e from unnest($2::timestamptz[], $3::timestamptz[]) as t(s, e)
          )`,
      [id, input.slots.map((s) => s.startsAt.toISOString()), input.slots.map((s) => s.endsAt.toISOString())],
    )
    await insertSlots(client, id, input.slots)
  })
}

export async function setPollStatus(
  id: string,
  status: 'open' | 'closed',
  finalSlotId: string | null,
): Promise<void> {
  if (status === 'closed' && finalSlotId !== null) {
    const owned = await query('select 1 from slots where id = $1 and poll_id = $2', [finalSlotId, id])
    if (owned.length === 0) throw new PollError('invalid_slots', 'That time is not part of this poll.')
  }
  await query(
    `update polls set status = $2, final_slot_id = $3, updated_at = now() where id = $1`,
    [id, status, status === 'closed' ? finalSlotId : null],
  )
}

export async function deletePoll(id: string): Promise<void> {
  await query('delete from polls where id = $1', [id])
}

export async function listPollsForOwner(owner: { email: string | null; userId: string }): Promise<PollSummary[]> {
  const rows = await query<{
    id: string
    title: string
    status: 'open' | 'closed'
    created_at: Date
    slot_count: number
    participant_count: number
    first_slot_at: Date | null
    last_slot_at: Date | null
  }>(
    `select p.id, p.title, p.status, p.created_at,
            (select count(*)::int from slots s where s.poll_id = p.id) as slot_count,
            (select count(*)::int from participants x where x.poll_id = p.id) as participant_count,
            (select min(s.starts_at) from slots s where s.poll_id = p.id) as first_slot_at,
            (select max(s.ends_at) from slots s where s.poll_id = p.id) as last_slot_at
       from polls p
      where p.owner_user_id = $1 or ($2::text is not null and p.owner_email = $2)
      order by p.created_at desc
      limit 200`,
    [owner.userId, owner.email],
  )
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    createdAt: r.created_at.toISOString(),
    slotCount: r.slot_count,
    participantCount: r.participant_count,
    firstSlotAt: r.first_slot_at?.toISOString() ?? null,
    lastSlotAt: r.last_slot_at?.toISOString() ?? null,
  }))
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** "<participant id>.<secret>": what the browser cookie and the email link carry. */
export type ResponseKey = { participantId: string; token: string }

export function parseResponseKey(value: string | undefined): ResponseKey | null {
  if (!value) return null
  const match = /^(\d{1,18})\.([A-Za-z0-9_-]{20,64})$/.exec(value)
  return match ? { participantId: match[1], token: match[2] } : null
}

export function formatResponseKey(key: ResponseKey): string {
  return `${key.participantId}.${key.token}`
}

/** The participant a response key belongs to, if the secret is right. */
export async function findParticipantByKey(
  pollId: string,
  key: ResponseKey | null,
): Promise<{ id: string; name: string; email: string | null } | null> {
  if (!key) return null
  const rows = await query<{ id: string; name: string; email: string | null; token_hash: string }>(
    'select id, name, email, token_hash from participants where id = $1 and poll_id = $2',
    [key.participantId, pollId],
  )
  const row = rows[0]
  if (!row || !tokenMatches(key.token, row.token_hash)) return null
  return { id: row.id, name: row.name, email: row.email }
}

/**
 * Records one person's picks. With a valid key the existing response is
 * replaced; otherwise a new response is created and its key returned.
 */
export async function saveResponse(input: {
  pollId: string
  key: ResponseKey | null
  name: string
  email: string | null
  slotIds: string[]
}): Promise<{ key: ResponseKey; created: boolean }> {
  return transaction(async (client) => {
    // Lock the poll row so closing a poll and a late vote cannot interleave.
    const pollRows = await client.query<{ status: string }>('select status from polls where id = $1 for update', [
      input.pollId,
    ])
    const poll = pollRows.rows[0]
    if (!poll) throw new PollError('not_found', 'This poll no longer exists.')
    if (poll.status !== 'open') throw new PollError('closed', 'This poll is closed.')

    const slotIds = [...new Set(input.slotIds)]
    if (slotIds.length > 0) {
      const valid = await client.query<{ id: string }>(
        'select id from slots where poll_id = $1 and id = any($2::bigint[])',
        [input.pollId, slotIds],
      )
      if (valid.rowCount !== slotIds.length) {
        throw new PollError('invalid_slots', 'The times in this poll changed. Reload the page and pick again.')
      }
    }

    let participantId: string | null = null
    let token = input.key?.token ?? ''

    if (input.key) {
      const existing = await client.query<{ id: string; token_hash: string }>(
        'select id, token_hash from participants where id = $1 and poll_id = $2',
        [input.key.participantId, input.pollId],
      )
      const row = existing.rows[0]
      if (row && tokenMatches(input.key.token, row.token_hash)) participantId = row.id
    }

    const created = participantId === null
    if (participantId === null) {
      const count = await client.query<{ n: number }>(
        'select count(*)::int as n from participants where poll_id = $1',
        [input.pollId],
      )
      if (count.rows[0].n >= LIMITS.participantsPerPoll) {
        throw new PollError('full', 'This poll has reached its limit of responses.')
      }
      token = newToken()
      const inserted = await client.query<{ id: string }>(
        'insert into participants (poll_id, name, email, token_hash) values ($1, $2, $3, $4) returning id',
        [input.pollId, input.name, input.email, hashToken(token)],
      )
      participantId = inserted.rows[0].id
    } else {
      await client.query('update participants set name = $2, email = $3, updated_at = now() where id = $1', [
        participantId,
        input.name,
        input.email,
      ])
      await client.query('delete from votes where participant_id = $1', [participantId])
    }

    if (slotIds.length > 0) {
      await client.query(
        'insert into votes (participant_id, slot_id) select $1, unnest($2::bigint[]) on conflict do nothing',
        [participantId, slotIds],
      )
    }

    return { key: { participantId, token }, created }
  })
}

export async function deleteParticipant(pollId: string, participantId: string): Promise<boolean> {
  const rows = await query('delete from participants where id = $1 and poll_id = $2 returning id', [
    participantId,
    pollId,
  ])
  return rows.length > 0
}

/** Email addresses of people who asked for a confirmation, for the final-time notice. */
export async function listParticipantEmails(pollId: string): Promise<{ name: string; email: string }[]> {
  return query<{ name: string; email: string }>(
    `select distinct on (email) name, email from participants
      where poll_id = $1 and email is not null
      order by email, created_at
      limit 300`,
    [pollId],
  )
}
