/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import cn from 'classnames'
import type { ReactNode } from 'react'

import { DescriptionCell } from '~/table/cells/DescriptionCell'
import { EmptyCell } from '~/table/cells/EmptyCell'
import { isOneOf } from '~/util/children'
import { invariant } from '~/util/invariant'

import { CopyToClipboard } from './CopyToClipboard'
import { DateTime } from './DateTime'
import { Truncate } from './Truncate'
import { Size } from './ValueUnit'

export interface PropertiesTableProps {
  className?: string
  children: ReactNode
  columns?: 1 | 2
}

export function PropertiesTable({
  className,
  children,
  columns = 1,
}: PropertiesTableProps) {
  invariant(
    isOneOf(children, [
      PropertiesTable.Row,
      PropertiesTable.ListRow,
      PropertiesTable.TextRow,
      PropertiesTable.IdRow,
      PropertiesTable.DescriptionRow,
      PropertiesTable.DateRow,
      PropertiesTable.SizeRow,
      PropertiesTable.CopyableRow,
      PropertiesTable.ResourceRows,
    ]),
    'PropertiesTable only accepts specific Row components as children'
  )
  return (
    <div
      aria-label="Properties table"
      className={cn(
        className,
        'properties-table bg-default border-default w-full min-w-0 basis-6/12 rounded-lg border 1000:min-w-min',
        '*:border-secondary *:border-t *:pr-6 *:pl-3 [&>*:nth-child(1)]:border-t-0!',
        // stack label above value below the layout breakpoint so long IDs don't overflow
        'grid grid-cols-1',
        'max-1000:[&>*:nth-child(odd)]:pt-2 max-1000:[&>*:nth-child(odd)]:pb-1',
        'max-1000:[&>*:nth-child(even)]:border-t-0 max-1000:[&>*:nth-child(even)]:pb-2',
        columns === 2
          ? '1000:grid-cols-[minmax(min-content,1fr)_3fr_minmax(min-content,1fr)_3fr] 1000:[&>*:nth-child(-n+4)]:border-t-0! 1000:[&>*:nth-child(4n-2)]:border-r'
          : '1000:grid-cols-[minmax(min-content,1fr)_3fr] 1000:[&>*:nth-child(-n+2)]:border-t-0!'
      )}
    >
      {children}
    </div>
  )
}

interface PropertiesTableRowProps {
  label: ReactNode
  children: ReactNode
}
PropertiesTable.Row = ({ label, children }: PropertiesTableRowProps) => (
  <>
    <span className="text-mono-sm text-secondary flex items-center whitespace-nowrap">
      {label}
    </span>
    <div className="text-sans-md text-default max-1000:h-auto flex h-[38px] items-center overflow-hidden pr-4 whitespace-nowrap">
      {children}
    </div>
  </>
)

/**
 * Multi-value counterpart to `Row`, which clips to a single fixed-height line.
 * Matches `Row`'s height for one item, so callers don't need to special-case
 * single-item lists.
 */
PropertiesTable.ListRow = ({ label, items }: { label: string; items: string[] }) => (
  <>
    <span className="text-mono-sm text-secondary 1000:h-[38px] flex items-center self-start whitespace-nowrap">
      {label}
    </span>
    {items.length === 0 ? (
      <div className="1000:h-[38px] flex items-center">
        <EmptyCell />
      </div>
    ) : (
      // wrap-anywhere so a long item wraps instead of widening the grid track
      <ul
        aria-label={label}
        className="text-sans-md text-default 1000:py-2.5 min-w-0 space-y-1.5 pr-4 wrap-anywhere"
      >
        {items.map((item, i) => (
          // items can repeat, e.g., a duplicate SAN
          <li key={i}>{item}</li>
        ))}
      </ul>
    )}
  </>
)

/**
 * For prose that can run to several lines. It wraps where `Row` would clip,
 * and the label stays level with the first line.
 */
PropertiesTable.TextRow = ({ label, children }: PropertiesTableRowProps) => (
  <>
    <span className="text-mono-sm text-secondary max-1000:h-auto flex h-[38px] items-center self-start whitespace-nowrap">
      {label}
    </span>
    <div className="text-sans-md text-default max-1000:pt-0 min-w-0 py-2.5">
      {/* cap the line length here because the outer div has the row border */}
      <div className="max-w-[64ch] text-balance">{children}</div>
    </div>
  </>
)

PropertiesTable.IdRow = ({ id, label = 'ID' }: { id?: string | null; label?: string }) => (
  <PropertiesTable.Row label={label}>
    {id ? <Truncate text={id} position="middle" hasCopyButton /> : <EmptyCell />}
  </PropertiesTable.Row>
)

PropertiesTable.DescriptionRow = ({ description }: { description: string }) => (
  <PropertiesTable.Row label="Description">
    <DescriptionCell text={description} />
  </PropertiesTable.Row>
)

PropertiesTable.DateRow = ({
  date,
  label,
}: {
  date: Date
  label: 'Created' | 'Updated' | 'Last Modified'
}) => (
  <PropertiesTable.Row label={label}>
    <DateTime date={date} />
  </PropertiesTable.Row>
)

PropertiesTable.SizeRow = ({
  bytes,
  label = 'Size',
}: {
  bytes: number
  label?: string
}) => (
  <PropertiesTable.Row label={label}>
    <Size bytes={bytes} />
  </PropertiesTable.Row>
)

PropertiesTable.CopyableRow = ({ label, text }: { label: string; text: string }) => (
  <PropertiesTable.Row label={label}>
    {text}
    <CopyToClipboard className="ml-1" text={text} />
  </PropertiesTable.Row>
)

/** The bits of an API resource `ResourceRows` needs */
export type ResourceMetadata = { id: string; timeCreated: Date; timeModified: Date }

/**
 * The ID + created/updated timestamps every API resource carries. Renders the
 * three rows nearly every edit side modal opens with; pass additional
 * resource-specific `PropertiesTable.*` rows as siblings after it.
 */
PropertiesTable.ResourceRows = ({ resource }: { resource: ResourceMetadata }) => (
  <>
    <PropertiesTable.IdRow id={resource.id} />
    <PropertiesTable.DateRow label="Created" date={resource.timeCreated} />
    <PropertiesTable.DateRow label="Updated" date={resource.timeModified} />
  </>
)
