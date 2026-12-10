/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import type { ReactNode } from 'react'

type ExternalLinkProps = { href: string; className?: string; children: ReactNode }

/**
 * Link that opens in a new tab. It has no style and no icon. Wrappers like
 * `MessageLink`, `HintLink`, and `ModalLink` add classes/icons as necessary.
 */
export const ExternalLink = ({ href, className, children }: ExternalLinkProps) => (
  <a href={href} target="_blank" rel="noreferrer" className={className}>
    {children}
  </a>
)
