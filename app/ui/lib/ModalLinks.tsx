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

export const ModalLink = ({ to, label }: { to: string; label: ReactNode }) => (
  <li>
    <ExternalLink href={to} className="group flex items-center space-x-2">
      <OpenLink12Icon className="text-accent group-hover:text-accent" />
      <span className="group-hover:text-raise">{label}</span>
    </ExternalLink>
  </li>
)

const DocCode = classed.code`text-mono-sm tracking-normal! normal-case!`

type DocLink = { href: string; linkText: string }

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
        <ModalLink key={href} to={href} label={linkText} />
      ))}
      {apiOp && (
        <ModalLink
          to={`${DOC_BASE}/api/${apiOp}`}
          label={
            <>
              API: <DocCode>{apiOp}</DocCode>
            </>
          }
        />
      )}
      {cliCmd && (
        <ModalLink
          to={`${DOC_BASE}/cli/${cliCmd}`}
          label={
            <>
              CLI: <DocCode>oxide {cliCmd.replaceAll('/', ' ')}</DocCode>
            </>
          }
        />
      )}
    </ModalLinks>
  </>
)
