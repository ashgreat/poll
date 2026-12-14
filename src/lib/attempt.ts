import type { ActionResult } from './actions'

/**
 * Runs a server action and turns a failed request (no connection, a timeout,
 * a server that is restarting) into an ordinary "did not work" result. Without
 * this the failure would surface as the full-page error screen and take
 * whatever was typed into the form with it.
 */
export async function attempt<T>(run: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await run()
  } catch (error) {
    console.error(error)
    return {
      ok: false,
      message: 'Could not reach the server. Check your connection and try again.',
      // Lets the caller skip anything that would need the server again straight away.
      unreachable: true,
    }
  }
}
