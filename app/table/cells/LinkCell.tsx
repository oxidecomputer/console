/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import type { CellContext } from '@tanstack/react-table'
import { Link } from 'react-router'

import { Truncate } from '~/ui/lib/Truncate'
import { classed } from '~/util/classed'

const linkClass =
  'link-with-underline group flex h-full w-full min-w-0 items-center text-sans-md'

/** Pushes out the link area to the entire cell for improved clickability™ */
const Pusher = classed.div`absolute inset-0 group-hover:bg-raise`

/** Plain text gets a tooltip with the full text when it's cut off */
const CellContent = ({ children }: { children: React.ReactNode }) =>
  typeof children === 'string' ? (
    <div className="relative min-w-0">
      <Truncate text={children} />
    </div>
  ) : (
    <div className="relative truncate">{children}</div>
  )

/**
 * Because this returns a component, it should only be used in a static context
 * or memoized with useCallback. It should not be used unmemoized inside the
 * render loop. It's probably better to inline the contents directly at the call
 * site if it needs to be called inside render.
 */
export const makeLinkCell =
  (makeHref: (value: string) => string) =>
  <T, U extends string>(props: CellContext<T, U>) => {
    const value = props.getValue()
    return <LinkCell to={makeHref(value)}>{value}</LinkCell>
  }

export function LinkCell({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link className={linkClass} to={to}>
      <Pusher />
      <CellContent>{children}</CellContent>
    </Link>
  )
}

export const ButtonCell = ({ children, ...props }: React.ComponentProps<'button'>) => {
  return (
    <button type="button" className={linkClass} {...props}>
      <Pusher />
      <CellContent>{children}</CellContent>
    </button>
  )
}
