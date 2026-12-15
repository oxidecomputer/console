/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import cn from 'classnames'

import { Question12Icon } from '@oxide/design-system/icons/react'

import { Tooltip } from './Tooltip'

type TipIconProps = {
  children: React.ReactNode
  className?: string
  /** Override the default question-mark glyph (e.g. a domain-specific icon). */
  icon?: React.ReactNode
}
export function TipIcon({ children, className, icon }: TipIconProps) {
  return (
    <Tooltip content={children} placement="top">
      <button
        className={cn('target-4 inline-flex [&>svg]:pointer-events-none', className)}
        type="button"
        aria-label="Tip"
      >
        {icon ?? <Question12Icon className="text-quaternary" />}
      </button>
    </Tooltip>
  )
}
