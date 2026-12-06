/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { flexRender, type Header, type Table as TableInstance } from '@tanstack/react-table'
import cn from 'classnames'
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import * as R from 'remeda'

import { ACTIONS_COL_ID } from '~/table/columns/action-col'
import { DefaultHeader, defaultHeaderText } from '~/table/default-column'
import { Table as UITable } from '~/ui/lib/Table'

export type TableProps<TData> = JSX.IntrinsicElements['table'] & {
  rowHeight?: 'small' | 'large'
  table: TableInstance<TData>
}

/** Below this, the table scrolls rather than squashing flexible columns */
const FLEX_COL_MIN_WIDTH = 160

/**
 * Past this, flexible columns stop growing and the spacer takes the rest, so
 * on wide screens rows don't stretch into long gaps between values
 */
const FLEX_COL_MAX_WIDTH = 420

/** A column can be dragged to this many times the average column width */
const MAX_COL_WIDTH_FACTOR = 3

/**
 * Px for each visible column, or undefined to share the leftover space.
 * Leftover beyond what flexible columns can take goes to an empty spacer
 * column before the actions, so every column renders at exactly its own width
 * and dragging one never moves the others' widths.
 */
function getColumnWidths<TData>(
  table: TableInstance<TData>,
  visibleWidth: number | undefined
) {
  const leafCols = table.getVisibleLeafColumns()
  const { columnSizing } = table.getState()
  // px for fixed columns, a minimum for flexible ones
  const specs = leafCols.map((col) => {
    if (col.id in columnSizing) return { px: col.getSize() }
    // not TanStack's `size`, which defaults to 150 and so can't mark a column
    // as flexible
    const width = col.columnDef.meta?.width
    if (typeof width === 'number') return { px: width }
    return { flexMin: typeof width === 'object' ? width.flexMin : FLEX_COL_MIN_WIDTH }
  })
  const fixedTotal = R.sumBy(specs, (s) => s.px ?? 0)
  const minWidth = R.sumBy(specs, (s) => s.px ?? s.flexMin ?? 0)
  // past this, flexible columns are capped and the spacer takes the rest
  const maxContentWidth = R.sumBy(specs, (s) =>
    s.px !== undefined ? s.px : Math.max(s.flexMin, FLEX_COL_MAX_WIDTH)
  )

  // Fixed layout splits leftover space evenly between auto columns, ignoring
  // their minimums, so pin any flexible column whose even share would fall
  // below its minimum, and let the rest share what's left
  const pinned = new Set<number>()
  if (visibleWidth !== undefined) {
    for (;;) {
      const free = specs.flatMap((s, i) =>
        s.flexMin !== undefined && !pinned.has(i) ? [i] : []
      )
      const pinnedTotal = R.sumBy([...pinned], (i) => specs[i].flexMin ?? 0)
      const share = (visibleWidth - fixedTotal - pinnedTotal) / free.length
      const under = free.filter((i) => (specs[i].flexMin ?? 0) > share)
      if (under.length === 0) break
      for (const i of under) pinned.add(i)
    }
  }
  const widths = specs.map((s, i) => s.px ?? (pinned.has(i) ? s.flexMin : undefined))

  if (visibleWidth === undefined || visibleWidth <= maxContentWidth) {
    return { widths, minWidth, spacerWidth: undefined, spacerIsNarrow: false }
  }
  // A percentage, not px, and flexible columns stay auto: when the window
  // shrinks, the browser narrows both in the same layout. Pinning them in px
  // would overflow, flashing a scrollbar, until the resize observer catches
  // up. (`calc(100% - Npx)` would be exact, but browsers ignore it on a col.)
  const spacerWidth = `${((visibleWidth - maxContentWidth) / visibleWidth) * 100}%`
  const spacerIsNarrow = visibleWidth - maxContentWidth < SPACER_BORDER_MIN_WIDTH
  return { widths, minWidth, spacerWidth, spacerIsNarrow }
}

const SPACER_KEY = 'ox-table-spacer'

/**
 * Don't want to show spacer border below this because a
 * really narrow spacer cell looks strange
 */
const SPACER_BORDER_MIN_WIDTH = 24

/**
 * Insert the empty spacer before the actions column, or at the end if there
 * is none. Hidden from screen readers since it's only there to fill space.
 */
function withSpacer(show: boolean, ids: string[], nodes: ReactNode[], spacer: ReactNode) {
  if (!show) return nodes
  const i = ids.indexOf(ACTIONS_COL_ID)
  const at = i === -1 ? nodes.length : i
  return [...nodes.slice(0, at), spacer, ...nodes.slice(at)]
}

function headerText<TData>(header: Header<TData, unknown>) {
  const def = header.column.columnDef.header
  // merged into any def without its own header (see `defaultColumn`)
  if (def === DefaultHeader) return defaultHeaderText(header.column) ?? undefined
  return typeof def === 'string' && def ? def : undefined
}

/**
 * Width of the scroll container, which unlike the table's own width doesn't
 * grow when columns overflow. Measured before paint, so the first frame
 * already has the final widths. Resize observer callbacks run between layout
 * and paint, and `flushSync` commits inside that window, so the browser lays
 * out the new widths before painting rather than showing a frame of the old
 * ones (a flashing scrollbar or a squashed column).
 */
function useVisibleWidth(tableRef: RefObject<HTMLTableElement | null>) {
  const [width, setWidth] = useState<number>()
  useLayoutEffect(() => {
    const scroller = tableRef.current?.closest('.ox-table-scroller')
    if (!scroller) return
    const observer = new ResizeObserver(() =>
      flushSync(() => setWidth(scroller.clientWidth))
    )
    observer.observe(scroller)
    setWidth(scroller.clientWidth)
    return () => observer.disconnect()
  }, [tableRef])
  return width
}

function ResizeHandle<TData>({
  header,
  maxWidth,
  atTableEdge,
}: {
  header: Header<TData, unknown>
  maxWidth: number
  /** Nothing to its right, so it can't straddle a border without overflowing */
  atTableEdge: boolean
}) {
  const { column } = header
  const { table } = header.getContext()

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    // a right-click or macOS ctrl-click opens a context menu that can swallow
    // the pointerup, leaving the drag stuck
    if (e.button !== 0 || e.ctrlKey) return
    const handle = e.currentTarget
    // a flexible column has no size of its own to start from
    const th = handle.closest('th')
    const startWidth = th ? th.getBoundingClientRect().width : column.getSize()
    const startX = e.clientX
    const minSize = column.columnDef.minSize ?? 0
    // a flexible column can already be wider than the max, so don't snap it down
    const maxSize = Math.max(minSize, maxWidth, startWidth)

    const onMove = (ev: PointerEvent) => {
      const width = Math.round(startWidth + ev.clientX - startX)
      const clamped = R.clamp(width, { min: minSize, max: maxSize })
      table.setColumnSizing((old) => ({ ...old, [column.id]: clamped }))
    }
    // Capture keeps events coming when the pointer leaves the handle, and is
    // released on pointerup and pointercancel alike (e.g. a touch the OS takes
    // over), so this one event ends every drag
    const onEnd = () => {
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('lostpointercapture', onEnd)
      table.setColumnSizingInfo((old) => ({ ...old, isResizingColumn: false }))
    }
    handle.setPointerCapture(e.pointerId)
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('lostpointercapture', onEnd)
    table.setColumnSizingInfo((old) => ({ ...old, isResizingColumn: column.id }))
  }

  // pointer-only: keyboard resizing would make every header a tab stop
  return (
    <div
      aria-hidden
      title="Drag to resize, double-click to reset"
      className={cn('ox-table-resize-handle target-4', {
        'is-resizing': column.getIsResizing(),
        'at-table-edge': atTableEdge,
      })}
      onPointerDown={startResize}
      onDoubleClick={() => column.resetSize()}
    />
  )
}

/** Render a React Table table instance */
export const Table = <TData,>({
  rowHeight = 'small',
  table,
  className,
  style,
  ...tableProps
}: TableProps<TData>) => {
  const leafCols = table.getVisibleLeafColumns()
  const tableRef = useRef<HTMLTableElement>(null)
  const visibleWidth = useVisibleWidth(tableRef)
  const { widths, minWidth, spacerWidth, spacerIsNarrow } = getColumnWidths(
    table,
    visibleWidth
  )
  const spacerClass = cn('ox-table-spacer', { 'is-narrow': spacerIsNarrow })
  const hasSpacer = spacerWidth !== undefined
  const headerGroups = table.getHeaderGroups()
  const lastColId = leafCols.at(-1)?.id
  const maxColWidth = visibleWidth
    ? (visibleWidth / leafCols.length) * MAX_COL_WIDTH_FACTOR
    : Infinity
  const isResizing = !!table.getState().columnSizingInfo.isResizingColumn

  // Widths live on the colgroup, so resizing a column or the window never
  // changes the body. Reusing the element lets React skip re-rendering every
  // row on each frame of a resize, which on a 1000-row table was ~150ms of
  // script per frame. Cells must not read table state the deps don't cover.
  const rows = table.getRowModel().rows
  const body = useMemo(
    () => (
      <UITable.Body>
        {rows.map((row) => (
          <UITable.Row key={row.id}>
            {withSpacer(
              hasSpacer,
              leafCols.map((col) => col.id),
              row.getVisibleCells().map((cell) => (
                <UITable.Cell
                  key={cell.column.id}
                  className={cell.column.columnDef.meta?.tdClassName}
                  height={rowHeight}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </UITable.Cell>
              )),
              <UITable.Cell
                key={SPACER_KEY}
                className={spacerClass}
                height={rowHeight}
                aria-hidden
              />
            )}
          </UITable.Row>
        ))}
      </UITable.Body>
    ),
    [rows, leafCols, hasSpacer, spacerClass, rowHeight]
  )

  return (
    <UITable
      className={cn(className, 'ox-table-fixed', { 'ox-table-resizing': isResizing })}
      style={{ ...style, minWidth }}
      ref={tableRef}
      {...tableProps}
    >
      <colgroup>
        {withSpacer(
          hasSpacer,
          leafCols.map((col) => col.id),
          leafCols.map((col, i) => <col key={col.id} style={{ width: widths[i] }} />),
          <col key={SPACER_KEY} style={{ width: spacerWidth }} />
        )}
      </colgroup>
      <UITable.Header>
        {headerGroups.map((headerGroup, rowIndex) => (
          <UITable.HeaderRow key={headerGroup.id}>
            {withSpacer(
              // one cell spanning every header row, which later rows flow around
              hasSpacer && rowIndex === 0,
              headerGroup.headers.map((header) => header.column.id),
              headerGroup.headers.map((header) => (
                <UITable.HeadCell
                  key={header.id}
                  className={header.column.columnDef.meta?.thClassName}
                  colSpan={header.colSpan}
                >
                  {
                    // Placeholder concept is for when grouped columns are
                    // combined with regular columns. The regular column only
                    // needs one entry in the stack of header cells, so the others
                    // have isPlacholder=true. See sleds table for an example.
                    header.isPlaceholder ? null : (
                      <span className="min-w-0 truncate" title={headerText(header)}>
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </span>
                    )
                  }
                  {/* leaf headers only: a group header would resize all its columns at once */}
                  {!header.isPlaceholder &&
                    header.subHeaders.length === 0 &&
                    header.column.getCanResize() && (
                      <ResizeHandle
                        header={header}
                        maxWidth={maxColWidth}
                        atTableEdge={!hasSpacer && header.column.id === lastColId}
                      />
                    )}
                </UITable.HeadCell>
              )),
              <UITable.HeadCell
                key={SPACER_KEY}
                className={spacerClass}
                rowSpan={headerGroups.length}
                aria-hidden
              />
            )}
          </UITable.HeaderRow>
        ))}
      </UITable.Header>
      {body}
    </UITable>
  )
}
