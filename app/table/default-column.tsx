/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import type { CellContext, Column, HeaderContext } from '@tanstack/react-table'

import { Truncate } from '~/ui/lib/Truncate'

const MIN_COL_WIDTH = 96

/**
 * Text TanStack's default header shows: the accessor key, or for an accessor
 * function, the column ID
 */
export function defaultHeaderText<TData>(column: Column<TData, unknown>) {
  const def = column.columnDef
  if ('accessorKey' in def && def.accessorKey) return String(def.accessorKey)
  if ('accessorFn' in def) return column.id
  return null
}

/** TanStack's default header, but `Table` can recognize it by identity */
export const DefaultHeader = <TData,>({ column }: HeaderContext<TData, unknown>) =>
  defaultHeaderText(column)

/** A bare string in the cell's flex container can't show an ellipsis */
function DefaultCell<TData>({ renderValue }: CellContext<TData, unknown>) {
  const value = renderValue()
  return typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean' ? (
    <Truncate text={value.toString()} />
  ) : null
}

/**
 * Module-level so its functions keep their identity. TanStack merges these
 * into column defs once, when the columns are first built, but rebuilds its
 * own defaults whenever `defaultColumn` changes identity, so comparing
 * against TanStack's defaults stops matching after a re-render.
 */
export const defaultColumn = {
  minSize: MIN_COL_WIDTH,
  header: DefaultHeader,
  cell: DefaultCell,
}
