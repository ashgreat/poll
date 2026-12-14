'use client'

import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import type { ReactNode, RefObject } from 'react'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  children?: ReactNode
  /** Buttons, right-aligned. The safe choice goes first. */
  actions: ReactNode
  /** Where focus goes when the dialog closes, if not back to what opened it. */
  finalFocus?: RefObject<HTMLElement | null>
}

/**
 * A centred modal built on Base UI, which handles focus trapping, Escape,
 * scroll locking and returning focus to whatever opened it.
 */
export function Dialog({ open, onOpenChange, title, description, children, actions, finalFocus }: Props) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="dialog-backdrop" />
        <BaseDialog.Popup className="dialog-popup" finalFocus={finalFocus}>
          <BaseDialog.Title className="display display-md display-ink">{title}</BaseDialog.Title>
          {description ? <BaseDialog.Description className="dialog-description">{description}</BaseDialog.Description> : null}
          {children}
          <div className="dialog-actions">{actions}</div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
