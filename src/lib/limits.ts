// Bounds shared by the forms (as hints) and the server (as rules).
export const LIMITS = {
  title: 120,
  description: 2000,
  location: 200,
  name: 60,
  email: 254,
  slotsPerPoll: 60,
  participantsPerPoll: 300,
  slotMaxMinutes: 24 * 60,
  slotMinMinutes: 5,
} as const
