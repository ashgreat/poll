# Design rules

How this site looks and behaves, and why. Read this before building or
changing any UI. Tokens live in `src/app/globals.css`.

These rules were seeded when the site was first built, from two sources: the
visual reference the owner gave (soverin.com) and the owner's
`designer-skills` repository. Each rule names its source. When the owner
corrects something, add or tighten the rule here and note the date and their
words in a comment under it.

## Surfaces

- **A page opens with a butter band (`.band`) and its content sits on a paper sheet (`.sheet`) that rises over it with 48px top corners (28px on phones).**
  Why: the band-and-sheet is the reference site's signature shape; repeating it on every page is what makes the pages feel like one site.
  <!-- seed: soverin.com reference -->

- **Cards are white, radius 16px, with a 1px `--rule-soft` outline and no drop shadow. The only shadows are hard, unblurred offsets (`5px 5px 0 var(--coral)`, `8px 8px 0 var(--ink)`), reserved for the one or two things on a page that should feel like physical objects: keycaps, the organizer bar, dialogs.**
  Why: soft shadows on everything read as generic; a hard offset used rarely reads as deliberate.
  <!-- seed: soverin.com reference -->

- **Hairlines that separate regions are cyan (`--cyan`). Cyan is never used for text or fills.**
  Why: on butter and paper it is a quiet accent as a 1px line, and fails contrast as anything else.
  <!-- seed: soverin.com reference -->

## Color

- **Use the tokens, never raw hex values in component CSS: paper, white, butter, ink, red, coral, sky, cyan, teal.**
  Why: the palette is small on purpose; a one-off colour is how a design drifts.
  <!-- seed: soverin.com reference -->

- **Text is always `--ink` (or `--ink-soft` for secondary text), never black or grey.**
  Why: the warm brown ink on warm paper is the palette's character; neutral grey looks like a different site.
  <!-- seed: soverin.com reference -->

- **A "yes" tick in real UI is white on `--red` or ink on `--sky`. White on `--coral` is not allowed for anything that must be read.**
  Why: white on coral measures about 3:1, below the 4.5:1 needed for text and small icons.
  <!-- seed: contrast check during the first build -->

- **The focus ring is 3px `--teal` with a 2px offset, on every focusable element.**
  Why: teal is the one colour in the palette that stays visible on butter, paper, sky and white alike.
  <!-- seed: designer-skills, emil-design-eng -->

## Typography

- **Headings use the display serif (Newsreader 800) through `.display`; everything else uses Barlow at 400, 500 or 600.**
  Why: a heavy serif over a DIN-like sans is the reference's voice. They stand in for the reference's commercial typefaces.
  <!-- seed: soverin.com reference -->

- **Labels and eyebrows are small capitals: uppercase, 600 weight, letter-spacing 0.08em or more.**
  Why: they mark structure without competing with headings.
  <!-- seed: soverin.com reference -->

- **Any number that can change or sits in a column uses `.tabular`.**
  Why: proportional digits make counts and times jitter and misalign.
  <!-- seed: designer-skills, emil-design-eng -->

- **Inputs are never smaller than 16px.**
  Why: iOS zooms the page when a smaller input gets focus.
  <!-- seed: designer-skills, mobile-native -->

## Spacing & layout

- **Nothing may make the page scroll sideways at 320px wide. Wide content (the results table) scrolls inside its own container.**
  Why: a sideways-scrolling page on a phone feels broken, and one stray element causes it for the whole page.
  <!-- seed: designer-skills, mobile-native -->

- **Anything tappable is at least 44px tall and wide, or has an invisible hit area that size.**
  Why: smaller targets are missed with a thumb.
  <!-- seed: designer-skills, mobile-native -->

- **Reserve the space for text that appears later: the note under an input always occupies its line, and a button that changes its label stacks every label in one grid cell (`.btn-labels`).**
  Why: an error or "Saving…" that pushes the layout makes people mis-tap and looks unfinished.
  <!-- seed: designer-skills, emil-design-eng -->

- **User-written text (titles, names, places) gets `overflow-wrap: anywhere`, `min-width: 0` in flex and grid children, and `dir="auto"`.**
  Why: one long word or a right-to-left name must not break a layout.
  <!-- seed: designer-skills, break-ui -->

- **Element ids come from `useId()`, never a fixed string.**
  Why: Next keeps pages you navigate away from in the document, hidden. A fixed id then exists twice and labels attach to the hidden copy.
  <!-- seed: found by the browser tests during the first build -->

## Motion

- **Easing comes from two tokens: `--ease-out` for things entering or responding, `--ease-in-out` for things moving on screen. Never `transition: all`; list the properties.**
  Why: ease-out feels immediate; naming properties avoids animating layout by accident.
  <!-- seed: designer-skills, emil-design-eng -->

- **Buttons press with `scale(0.97)` over 160ms. Nothing ever animates from `scale(0)`.**
  Why: a small press confirms the tap; growing from nothing looks cartoonish.
  <!-- seed: designer-skills, emil-design-eng -->

- **Things done many times in a row get no movement: ticking a time, picking calendar days, keyboard actions. They change colour in 150ms or less.**
  Why: animation on a repeated action becomes a delay by the third time.
  <!-- seed: designer-skills, emil-design-eng -->

- **Dialogs enter from `scale(0.96)` with opacity over 250ms and leave faster. Each page has at most one entrance animation.**
  Why: entrances draw attention, exits should get out of the way, and several entrances at once compete.
  <!-- seed: designer-skills, emil-design-eng -->

- **Hover styles sit inside `@media (hover: hover) and (pointer: fine)`.**
  Why: on touch screens a hover style sticks after a tap.
  <!-- seed: designer-skills, emil-design-eng -->

- **With `prefers-reduced-motion`, keep fades and colour changes and drop movement and scaling.**
  Why: the setting is about motion sickness, not about removing feedback.
  <!-- seed: designer-skills, emil-design-eng -->

## Interaction

- **Buttons are pills with a 2px ink border. One primary (red) action per view; everything else is plain, sky or quiet.**
  Why: one loud button tells people what the page is for.
  <!-- seed: soverin.com reference -->

- **Text inputs are underlined (cyan bottom border), not boxed.**
  Why: it is the reference's form style and keeps long forms light.
  <!-- seed: soverin.com reference -->

- **A busy button stays enabled-looking and focusable (`aria-disabled`), swaps its label, and ignores further clicks. It is never removed or replaced by a spinner alone.**
  Why: a disabled button drops keyboard focus and says nothing about what is happening.
  <!-- seed: designer-skills, emil-design-eng -->

- **Anything that destroys data asks first in a dialog whose safe choice comes first and whose destructive button says exactly what it does ("Delete poll", not "OK").**
  Why: deleting a poll or an answer cannot be undone.
  <!-- seed: designer-skills, emil-design-eng -->

- **Feedback for a finished action is a toast (Sonner, one `<Toaster />` in the layout). Errors that belong to a field are shown under that field instead.**
  Why: a toast confirms without moving the page; a field error has to be next to what needs fixing.
  <!-- seed: designer-skills, pick-ui-library -->

- **Nothing on the page may look saved before it is. Counts and the results table show saved answers only.**
  Why: someone who ticks a time and leaves must not believe they answered.
  <!-- seed: decision during the first build -->

## Copy

- **Plain words, sentence case, no exclamation marks. Say what a thing does: "Save my answer", "None of these work for me", "Remove my answer".**
  Why: people answering a poll are doing someone a favour in a spare minute; the page should not make them think.
  <!-- seed: the owner's brief: "the website is to be kept simple" -->

- **Say who can see what, where the data is entered: "Shown to everyone with the link", "Never shown to anyone".**
  Why: names are public on a poll and emails are not; people decide what to type based on that.
  <!-- seed: decision during the first build -->

- **The person who makes a poll is the "organizer"; what a participant gives is an "answer"; a slot is a "time". Use only these words.**
  Why: mixing "vote", "response" and "answer" makes people wonder whether they are different things.
  <!-- seed: decision during the first build -->
