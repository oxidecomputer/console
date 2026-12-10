/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import type { ReactNode } from 'react'

import { OpenLink12Icon } from '@oxide/design-system/icons/react'

import { FormDivider } from '~/ui/lib/Divider'
import { ExternalLink } from '~/ui/lib/ExternalLink'
import { classed } from '~/util/classed'
import type { DocLink } from '~/util/links'

const DOC_BASE = 'https://docs.oxide.computer'

export const ModalLinks = ({
  heading,
  children,
}: {
  heading: string
  children: ReactNode
}) => (
  <div>
    <h3 className="text-sans-semi-md text-raise mb-2">{heading}</h3>
    <ul className="text-sans-md text-secondary space-y-1">{children}</ul>
  </div>
)

export const ModalLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <li>
    <ExternalLink href={href} className="group flex items-center space-x-2">
      <OpenLink12Icon className="text-accent" />
      <span className="group-hover:text-raise">{children}</span>
    </ExternalLink>
  </li>
)

const DocCode = classed.code`text-mono-sm tracking-normal! normal-case!`

/**
 * `apiOp` is a snake_case operation ID, e.g., "project_create".
 * `cliCmd` is a slash-delimited CLI path, e.g., "project/create".
 */
export const SideModalFormDocs = ({
  docs,
  apiOp,
  cliCmd,
}: {
  docs: DocLink[]
  apiOp?: string
  cliCmd?: string
}) => (
  <>
    <FormDivider />
    <ModalLinks heading="Relevant docs">
      {docs.map(({ href, linkText }) => (
        <ModalLink key={href} href={href}>
          {linkText}
        </ModalLink>
      ))}
      {apiOp && (
        <ModalLink href={`${DOC_BASE}/api/${apiOp}`}>
          API: <DocCode>{apiOp}</DocCode>
        </ModalLink>
      )}
      {cliCmd && (
        <ModalLink href={`${DOC_BASE}/cli/${cliCmd}`}>
          CLI: <DocCode>oxide {cliCmd.replaceAll('/', ' ')}</DocCode>
        </ModalLink>
      )}
    </ModalLinks>
  </>
)
