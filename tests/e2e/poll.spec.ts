import { expect, test, type Browser, type Page } from '@playwright/test'

const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`

/** Fills in the create form with three days next month and submits it. */
async function createPoll(page: Page, title: string, ownerEmail: string): Promise<string> {
  await page.goto('/new')
  await page.getByRole('textbox', { name: 'Title' }).fill(title)
  await page.getByRole('textbox', { name: /^Where/ }).fill('Cafe Milo')
  await page.getByRole('button', { name: 'Next month' }).click()
  for (const day of ['12', '14', '15']) await page.getByRole('button', { name: new RegExp(` ${day}$`) }).click()
  await page.getByRole('button', { name: 'Add a time' }).first().click()
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ash')
  await page.getByRole('textbox', { name: 'Your email' }).fill(ownerEmail)
  await page.getByRole('button', { name: 'Create poll' }).click()
  await page.waitForURL(/\/p\/[a-z0-9]+$/)
  await expect(page.getByRole('heading', { name: 'Your poll is ready.' })).toBeVisible()
  return new URL(page.url()).pathname
}

/** Ticks the nth time. The checkbox itself is visually hidden, so click its label as a person would. */
async function tick(page: Page, index: number) {
  const box = page.getByRole('checkbox').nth(index)
  await box.locator('xpath=..').click()
  await expect(box).toBeChecked()
}

async function visitor(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL, locale: 'en-US', timezoneId: 'Europe/Berlin' })
  return { context, page: await context.newPage() }
}

async function signIn(page: Page, email: string, next: string) {
  await page.goto(`/signin?next=${encodeURIComponent(next)}`)
  await page.getByRole('textbox', { name: 'Sign in as any email' }).fill(email)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((url) => url.pathname === next)
}

test('create a poll, answer it, change the answer', async ({ page, browser, baseURL }) => {
  const title = `Team lunch ${unique()}`
  const path = await createPoll(page, title, `owner-${unique()}@example.com`)

  // The link in the share box is the poll's own address.
  await expect(page.getByRole('textbox', { name: 'Link to this poll' })).toHaveValue(new RegExp(`${path}$`))
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(page.getByText('No answers yet.')).toBeVisible()
  // Four times were offered: two on the first day, one on each of the others.
  await expect(page.getByRole('checkbox')).toHaveCount(4)

  // Nothing about having just created it is left in the address.
  expect(new URL(page.url()).search).toBe('')

  // A name is required.
  await tick(page, 0)
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(page.getByText('Add your name.')).toBeVisible()

  await page.getByRole('textbox', { name: 'Your name' }).fill('Bea')
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(page.getByText('Your answer is saved')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your answer' })).toBeVisible()
  const table = page.getByRole('table')
  await expect(table.getByRole('row', { name: /Bea/ })).toBeVisible()
  await expect(page.getByText('1 answer', { exact: true })).toBeVisible()

  // The answer survives a reload and can be changed.
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Bea')
  await expect(page.getByRole('checkbox').first()).toBeChecked()
  await tick(page, 2)
  await page.getByRole('button', { name: 'Update my answer' }).click()
  await expect(page.getByText('Your answer is updated')).toBeVisible()
  await expect(table.getByRole('row', { name: /Bea/ }).getByText('Yes')).toHaveCount(2)

  // Somebody else, in another browser and another time zone.
  const other = await visitor(browser, baseURL)
  await other.page.goto(path)
  await expect(other.page.getByText(/Times shown for/)).toContainText('Berlin')
  await expect(other.page.getByRole('heading', { name: 'Your poll is ready.' })).toHaveCount(0)
  await other.page.getByRole('textbox', { name: 'Your name' }).fill('Cy')
  await other.page.getByRole('button', { name: 'None of these work for me' }).click()
  await expect(other.page.getByText('Your answer is saved')).toBeVisible()
  await expect(other.page.getByText('2 answers', { exact: true })).toBeVisible()
  // Visitors get no organizer controls.
  await expect(other.page.getByRole('region', { name: 'Organizer controls' })).toHaveCount(0)

  // Removing an answer takes it out of the table.
  await other.page.getByRole('button', { name: 'Remove my answer' }).click()
  await other.page.getByRole('dialog').getByRole('button', { name: 'Remove my answer' }).click()
  await expect(other.page.getByText('1 answer', { exact: true })).toBeVisible()
  await expect(other.page.getByRole('textbox', { name: 'Your name' })).toHaveValue('')
  await other.context.close()
})

test('only the organizer can edit, close, reopen and delete', async ({ page, browser, baseURL }) => {
  const ownerEmail = `owner-${unique()}@example.com`
  const title = `Board meeting ${unique()}`
  const path = await createPoll(page, title, ownerEmail)

  // An answer to work with.
  await tick(page, 1)
  await page.getByRole('textbox', { name: 'Your name' }).fill('Dee')
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(page.getByText('Your answer is saved')).toBeVisible()

  // Not signed in: the edit page sends you to sign in.
  await page.goto(`${path}/edit`)
  await page.waitForURL(/\/signin\?next=/)

  // Signed in as someone else: no controls, and the edit page refuses.
  const stranger = await visitor(browser, baseURL)
  await signIn(stranger.page, `stranger-${unique()}@example.com`, path)
  await expect(stranger.page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(stranger.page.getByRole('region', { name: 'Organizer controls' })).toHaveCount(0)
  await stranger.page.goto(`${path}/edit`)
  await expect(stranger.page.getByRole('heading', { name: 'This poll belongs to someone else.' })).toBeVisible()
  await stranger.context.close()

  // Signed in with the organizer's address: the controls appear.
  await signIn(page, ownerEmail, path)
  const controls = page.getByRole('region', { name: 'Organizer controls' })
  await expect(controls).toBeVisible()

  // Edit the title and drop a day.
  await controls.getByRole('link', { name: 'Edit' }).click()
  await page.waitForURL(`${path}/edit`)
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(title)
  await page.getByRole('textbox', { name: 'Title' }).fill(`${title} (moved)`)
  await page.getByRole('button', { name: /^Remove .*15.*time 1$/ }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.waitForURL(path)
  await expect(page.getByRole('heading', { level: 1, name: `${title} (moved)` })).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(3)
  // The existing answer kept its tick.
  await expect(page.getByRole('table').getByRole('row', { name: /Dee/ }).getByText('Yes')).toHaveCount(1)

  // Going back to the edit form shows what was saved, not what was there before.
  await page.goBack()
  await page.waitForURL(`${path}/edit`)
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(`${title} (moved)`)
  await page.goForward()
  await page.waitForURL(path)

  // Close with the suggested time.
  await controls.getByRole('button', { name: 'Close poll' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('radio').nth(2)).toBeChecked()
  await dialog.getByRole('button', { name: 'Close poll' }).click()
  await expect(page.getByRole('heading', { name: 'The chosen time', exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(0)

  // Reopen.
  await controls.getByRole('button', { name: 'Reopen' }).click()
  await expect(page.getByRole('heading', { name: 'Your answer' })).toBeVisible()

  // The poll is listed under "My polls".
  await page.goto('/polls')
  await expect(page.getByRole('link', { name: new RegExp(`${title} \\(moved\\)`) })).toBeVisible()

  // Remove a participant, then delete the poll.
  await page.goto(path)
  await page.getByRole('button', { name: 'Remove the answer from Dee' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove answer' }).click()
  await expect(page.getByText('0 answers', { exact: true })).toBeVisible()

  await controls.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete poll' }).click()
  await page.waitForURL('/polls')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto(path)
  await expect(page.getByRole('heading', { name: 'We could not find that page.' })).toBeVisible()
})
