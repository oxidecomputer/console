/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { useQuery } from '@tanstack/react-query'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import cn from 'classnames'
import {
  Fragment,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useController, useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import * as R from 'remeda'
import { match } from 'ts-pattern'

import {
  api,
  useApiMutation,
  camelToSnake,
  snakeify,
  type Distributiondouble,
  type MetricType,
  type OxqlQueryResult,
  type OxqlTable,
  type Points,
  type Timeseries,
  type TimeseriesQuery,
  type ValueArray,
  type FieldValue,
  type TimeseriesSchema,
  type Units,
} from '@oxide/api'
import {
  Info12Icon,
  Monitoring16Icon,
  Monitoring24Icon,
  NextArrow12Icon,
  Settings16Icon,
  Success12Icon,
} from '@oxide/design-system/icons/react'

import { timeseries as timeseriesMetadata } from '~/api/__generated__/timeseries-metadata'
import { DocsPopover } from '~/components/DocsPopover'
import { Heatmap } from '~/components/Heatmap'
import { type ColorScale } from '~/components/heatmap-color-scale'
import { MoreActionsMenu } from '~/components/MoreActionsMenu'
import {
  errorMessageToSegments,
  parseOxqlQueryError,
  stripCaretLine,
} from '~/components/oxql-error'
import {
  TimeseriesDocsSideModal,
  timeseriesSchemasQuery,
} from '~/components/oxql-metrics/TimeseriesDocsSideModal'
import { OxqlEditor } from '~/components/OxqlEditor'
import {
  ChartContainer,
  SkeletonMetric,
  TimeSeriesChart,
} from '~/components/TimeSeriesChart'
import { useElementSize } from '~/hooks/use-element-size'
import { addToast } from '~/stores/toast'
import { Button, buttonStyle } from '~/ui/lib/Button'
import { CardBlock } from '~/ui/lib/CardBlock'
import { CopyToClipboard } from '~/ui/lib/CopyToClipboard'
import { Divider } from '~/ui/lib/Divider'
import * as Dropdown from '~/ui/lib/DropdownMenu'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { ErrorInlineCode } from '~/ui/lib/InlineCode'
import { ItemLabel } from '~/ui/lib/ItemLabel'
import { Message } from '~/ui/lib/Message'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { TextInputError } from '~/ui/lib/TextInput'
import { Tooltip } from '~/ui/lib/Tooltip'
import { truncate } from '~/ui/lib/Truncate'
import { docLinks } from '~/util/links'
import { formatTick } from '~/util/math'
import { pluralize } from '~/util/str'

const exampleItems: { label: string; value: string }[] = [
  {
    label: 'Sled fan speeds',
    value: `get hardware_component:fan_speed
  | filter chassis_kind == 'sled'
  | filter timestamp > @now() - 1m`,
  },
  {
    label: 'AMD CPU TCTL measurements per slot',
    value: `get hardware_component:amd_cpu_tctl
  | align mean_within(20s)
  | group_by [slot]
  | filter timestamp > @now() - 10m`,
  },
  {
    label: 'Bytes sent & received per sled',
    value: `{
  get sled_data_link:bytes_sent
    | align mean_within(30s)
    | group_by [kind, sled_id];
  get sled_data_link:bytes_received
    | align mean_within(30s)
    | group_by [kind, sled_id]
}
  | filter kind == 'physical'
  | filter timestamp > @now() - 10m
  | join`,
  },
  {
    label: 'Virtual disk write latencies',
    value: `get virtual_disk:io_latency
  | filter timestamp > @now() - 10m
  | filter io_kind == 'write'`,
  },
]

const defaultValues: TimeseriesQuery = {
  query: '',
}

export const handle = { crumb: 'Metrics Explorer' }

const narrowToNumbers = (vs: ValueArray): (number | null)[] =>
  match(vs)
    .with({ type: 'integer' }, ({ values }) => values)
    .with({ type: 'double' }, ({ values }) => values)
    .with({ type: 'boolean' }, ({ values }) =>
      values.map((b) =>
        match(b)
          .with(true, () => 1)
          .with(false, () => 0)
          .with(null, () => null)
          .exhaustive()
      )
    )
    .with({ type: 'string' }, () => []) // these don't exist in practice
    // by only calling this on non-distribution tables (distributions can't be
    // aligned/joined), we know this is unreachable
    .with({ type: 'integer_distribution' }, () => [])
    .with({ type: 'double_distribution' }, () => []) // these don't exist in practice, and are also unreachable per above
    .exhaustive()

const narrowToDistributions = (vs: ValueArray): (Distributiondouble | null)[] =>
  match(vs)
    .with(
      { type: 'integer_distribution' },
      { type: 'double_distribution' },
      ({ values }) => values
    )
    .otherwise(() => [])

const leftPad = <T,>(items: T[], length: number): (T | null)[] =>
  items.length >= length ? items : [...Array(length - items.length).fill(null), ...items]

// The generated client types timestamps as Date, but the wire format is actually ISO strings. Oops!
// `new Date` accepts both.
type OxqlTimestamp = Points['timestamps'][number]
const parseTs = (ts: OxqlTimestamp): number => new Date(ts).getTime()
const toPosix = (timestamps: OxqlTimestamp[]): number[] => timestamps.map(parseTs)

// Distributions always carry start_times in practice, but this isn't a
// guaranteed invariant. But start times are generally "the timestamp
// preceding the current one", so we can derive that ourselves.
const fakeStartTimes = (timestamps: number[]): number[] => {
  if (timestamps.length === 0) return []
  const interval = timestamps.length > 1 ? timestamps[1] - timestamps[0] : 0
  return [timestamps[0] - interval, ...timestamps.slice(0, -1)]
}

/**
 * When aligning a series, the timestamps are all on the same grid, but values at the beginning may
 * be missing (e.g. [10,20,30] in one timestamp array, and [20,30] in another). As long as we can
 * prove there's a regular grid all the way through, no big deal.
 */
const getAlignedTimestamps = (
  items: Timeseries[]
): { type: 'some'; timestamps: number[] } | { type: 'none' } => {
  // aligned tables never have start times
  if (!items[0] || items[0].points.startTimes) return { type: 'none' }
  // similarly, aligned tables are always doubles (even if their inputs were integers!)
  if (!items[0].points.values.every(({ values }) => values.type === 'double'))
    return { type: 'none' }

  const longestSeries = R.firstBy(items, (i) => -i.points.timestamps.length)
  if (!longestSeries || longestSeries.points.timestamps.length === 0)
    return { type: 'none' }

  // converting to posix numbers knocks us down to millisecond precision, but uplot is going to
  // plot by second anyways
  const posixes = toPosix(longestSeries.points.timestamps)

  const end = R.last(posixes)
  // aligned series may not share the same start time, but they will always have a common final
  // timestamp
  if (
    !items.every(({ points }) => {
      const last = R.last(points.timestamps)
      // no timestamps at all is fine; otherwise the final one must match the shared end
      return last === undefined || parseTs(last) === end
    })
  )
    return { type: 'none' }

  if (posixes.length === 1) return { type: 'some', timestamps: posixes }

  const [start, second] = posixes

  const step = second - start
  // we'll assume all timestamp lists are aligned if every timestamp on our longest timestamp list
  // is aligned, i.e. some `step` away from the first one we look at
  if (!posixes.every((time) => (time - start) % step === 0)) return { type: 'none' }

  return {
    type: 'some',
    timestamps: posixes,
  }
}

type Chart<Data> = {
  name: string
  description?: ReactNode
  timestamps: number[]
  data: Data
}

type Multiline = Chart<{ label: string; values: (number | null)[] }[]>
type LineChartData = Chart<(number | null)[]> & { metricType: MetricType }
type HeatmapChartData = Chart<(Distributiondouble | null)[]> & {
  metricType: MetricType
  startTimes: number[]
}

type ChartGroup =
  | { kind: 'empty' }
  | { kind: 'unaligned'; charts: LineChartData[] }
  | { kind: 'distributions'; charts: HeatmapChartData[] }
  | { kind: 'aligned'; charts: Multiline[] }
  | { kind: 'joined'; charts: Multiline[] }

const getFormattedFields = (fields: Record<string, FieldValue>): string =>
  Object.entries(fields)
    .map(([fieldName, x]) => `${camelToSnake(fieldName)}: ${x.value}`)
    .join(' / ')

const sharedFields = (series: Timeseries[]): Record<string, FieldValue> => {
  const [first, ...rest] = series
  if (!first) return {}
  return R.pickBy(first.fields, (field, name) =>
    rest.every((s) => s.fields[name]?.value === field.value)
  )
}

const DEFAULT_FIELDS_SHOWN = 10
// long enough for names/serials
const FIELD_VALUE_MAX_LEN = 24
// 6 chars on either side of the ellipsis is enough to tell UUIDs apart
const UUID_MAX_LEN = 14

const FieldBadge = ({ fieldName, field }: { fieldName: string; field: FieldValue }) => {
  const value = String(field.value)
  const maxLen = field.type === 'uuid' ? UUID_MAX_LEN : FIELD_VALUE_MAX_LEN
  const truncated = value.length > maxLen
  const text = truncate(value, maxLen, 'middle')
  const badge = (
    <span className="text-mono-sm bg-secondary text-default inline-flex h-6 items-center rounded-sm px-1.5 whitespace-nowrap uppercase ring ring-current/15 ring-inset">
      <span className="opacity-60">{camelToSnake(fieldName)}</span>
      <span className="mx-1 w-px self-stretch bg-(--stroke-default)" />
      <span className="normal-case">{text}</span>
      <CopyToClipboard
        text={value}
        ariaLabel={`Copy ${camelToSnake(fieldName)}`}
        className="-mr-1"
      />
    </span>
  )
  if (!truncated) return badge
  return (
    <Tooltip content={value} placement="top">
      {badge}
    </Tooltip>
  )
}

const FieldsList = ({ fields }: { fields: Record<string, FieldValue> }) => {
  const [showOverflow, setShowOverflow] = useState(false)
  const entries = Object.entries(fields)
  const toShow = showOverflow ? entries : entries.slice(0, DEFAULT_FIELDS_SHOWN)

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {toShow.map(([fieldName, x]) => (
        <FieldBadge key={fieldName} fieldName={fieldName} field={x} />
      ))}
      {!showOverflow && entries.length > DEFAULT_FIELDS_SHOWN && (
        <button
          type="button"
          onClick={() => setShowOverflow(true)}
          className="text-mono-xs border-default text-secondary hover:bg-hover h-6 rounded border px-2"
        >
          +{entries.length - DEFAULT_FIELDS_SHOWN}
        </button>
      )}
    </div>
  )
}

// In a joined table, the table name is component metric names, comma-joined.
// e.g. bfd_session:timeout_expired,hardware_component:current
const retrieveMetricNames = (tableName: string): string[] =>
  tableName.split(',').map((s) => s.trim())

type UnitLabels = {
  /** Spelled out, for the y-axis */
  axis: string
  /** After a value in the tooltip, so symbols where there's a standard one */
  tooltip?: string
}

const unitLabels: Record<Exclude<Units, 'none'>, UnitLabels> = {
  // "12 count" reads oddly
  count: { axis: 'Count' },
  bytes: { axis: 'Bytes', tooltip: 'bytes' },
  seconds: { axis: 'Seconds', tooltip: 's' },
  nanoseconds: { axis: 'Nanoseconds', tooltip: 'ns' },
  volts: { axis: 'Volts', tooltip: 'V' },
  amps: { axis: 'Amps', tooltip: 'A' },
  watts: { axis: 'Watts', tooltip: 'W' },
  joules: { axis: 'Joules', tooltip: 'J' },
  degrees_celsius: { axis: 'Degrees Celsius', tooltip: '°C' },
  rpm: { axis: 'RPM', tooltip: 'RPM' },
}

/**
 * Units come from the snapshot of omicron's schema files because the schema
 * endpoint returns `none` for everything. A joined table only gets labels if
 * all its timeseries share a unit.
 */
const tableUnitLabels = (tableName: string): UnitLabels | undefined => {
  const units = R.unique(
    retrieveMetricNames(tableName).map((name) => timeseriesMetadata[name]?.units)
  )
  return units.length === 1 && units[0] && units[0] !== 'none'
    ? unitLabels[units[0]]
    : undefined
}

const tableToGroup = (table: OxqlTable): ChartGroup => {
  const { name, timeseries } = table
  if (timeseries.length === 0) return { kind: 'empty' }

  // we expect all values arrays to be the same length, so if the first isn't longer than 1, we
  // expect singletons across the board
  if (timeseries[0].points.values.length > 1) {
    const metricNames = retrieveMetricNames(name)
    return {
      kind: 'joined',
      // when joined, each timeseries is _also_ aligned, but we assume that users want to focus on
      // cross-referencing between metrics, so we join the values within a given timeseries, going
      // no further
      charts: timeseries.map((series) => ({
        name,
        description: <FieldsList fields={series.fields} />,
        timestamps: toPosix(series.points.timestamps),
        data: series.points.values.map((v, i) => ({
          label:
            metricNames[i] ||
            // should be unreachable
            `${getFormattedFields(series.fields)} #${i + 1}`,
          values: narrowToNumbers(v.values),
        })),
      })),
    }
  }

  const aligned = getAlignedTimestamps(timeseries)
  if (aligned.type === 'some') {
    const { timestamps } = aligned
    const seriesList = timeseries.filter((s) => s.points.values.length > 0)
    // Fields with the same value on every line go above the chart once, so
    // each legend label only has what tells the lines apart
    const shared = sharedFields(seriesList)
    return {
      kind: 'aligned',
      charts: [
        {
          name,
          description: R.isEmpty(shared) ? undefined : <FieldsList fields={shared} />,
          timestamps,
          data: seriesList.map((series) => ({
            label: getFormattedFields(R.omit(series.fields, Object.keys(shared))),
            values: leftPad(
              narrowToNumbers(series.points.values[0].values),
              timestamps.length
            ),
          })),
        },
      ],
    }
  }

  const seriesList = timeseries.filter((s) => s.points.values.length > 0)
  // all schemas in a table are the same, so we can just check the first
  // https://github.com/oxidecomputer/omicron/blob/3de7e909b196c07811025bbf41aaa8a35e6fa3cf/oximeter/oxql-types/src/table.rs#L280
  const valueType = seriesList[0]?.points.values[0]?.values.type
  // if no series had any values, there's nothing to chart
  if (valueType === undefined) return { kind: 'unaligned', charts: [] }

  return match(valueType)
    .returnType<ChartGroup>()
    .with('integer_distribution', 'double_distribution', () => ({
      kind: 'distributions',
      charts: seriesList.map((series): HeatmapChartData => {
        const timestamps = toPosix(series.points.timestamps)
        return {
          name,
          description: <FieldsList fields={series.fields} />,
          timestamps,
          metricType: series.points.values[0].metricType,
          startTimes: series.points.startTimes?.map(parseTs) ?? fakeStartTimes(timestamps),
          data: narrowToDistributions(series.points.values[0].values),
        }
      }),
    }))
    .with('integer', 'double', 'boolean', 'string', () => ({
      kind: 'unaligned',
      charts: seriesList.map((series): LineChartData => ({
        name,
        description: <FieldsList fields={series.fields} />,
        timestamps: toPosix(series.points.timestamps),
        metricType: series.points.values[0].metricType,
        data: narrowToNumbers(series.points.values[0].values),
      })),
    }))
    .exhaustive()
}

// Drops (or keeps, without copying) the first sample of a series.
const dropFirst =
  (drop: boolean) =>
  <T,>(xs: T[]): T[] =>
    drop ? xs.slice(1) : xs

// We trim timestamps and data at the same time to be confident they're in sync.
const trimSeries = <T,>(
  trim: boolean,
  { timestamps, data }: { timestamps: number[]; data: T[][] }
) => {
  const d = dropFirst(trim)
  return { timestamps: d(timestamps), data: data.map(d) }
}
const trimHeatmap = <T,>(
  trim: boolean,
  {
    timestamps,
    startTimes,
    data,
  }: { timestamps: number[]; startTimes: number[]; data: T[] }
) => {
  const d = dropFirst(trim)
  return { timestamps: d(timestamps), startTimes: d(startTimes), data: d(data) }
}

// The first aligned point of a cumulative counter is diffed against the counter's start_time,
// collapsing all pre-window history into one giant bucket. It's not "erroneous" but it's usually
// not useful, and you'd want to hide it to get a more useful y-axis for the rest of your data.
const queryHasCumulativeData = (
  queryResult: OxqlQueryResult,
  schemas: TimeseriesSchema[]
): boolean => {
  const metricNames = new Set(
    queryResult.tables.flatMap((t) => retrieveMetricNames(t.name))
  )
  return schemas.some(
    (schema) =>
      metricNames.has(schema.timeseriesName) &&
      match(schema.datumType)
        .with(
          'bool',
          'i8',
          'u8',
          'i16',
          'u16',
          'i32',
          'u32',
          'i64',
          'u64',
          'f32',
          'f64',
          'string',
          'bytes',
          () => false
        )
        .with(
          'cumulative_i64',
          'cumulative_u64',
          'cumulative_f32',
          'cumulative_f64',
          // histogram data is cumulative by definition
          'histogram_i8',
          'histogram_u8',
          'histogram_i16',
          'histogram_u16',
          'histogram_i32',
          'histogram_u32',
          'histogram_i64',
          'histogram_u64',
          'histogram_f32',
          'histogram_f64',
          () => true
        )
        .exhaustive()
  )
}

// If the schemas haven't loaded, this is a decent heuristic
const groupHasPointWorthDropping = (g: ChartGroup): boolean =>
  match(g)
    .with({ kind: 'empty' }, () => false)
    // Aligned/joined tables may be derived from cumulatives, so we assume it's worth offering
    .with({ kind: 'joined' }, { kind: 'aligned' }, () => true)
    // Gauges are, by definition, not cumulative, so you'll never see a giant first point
    .with({ kind: 'unaligned' }, { kind: 'distributions' }, ({ charts }) =>
      charts.some((c) => c.metricType !== 'gauge')
    )
    .exhaustive()

type ChartDisplay = { key: string } & (
  | { kind: 'empty' }
  | {
      kind: 'chart'
      startTime: Date
      endTime: Date
      name: string
      description?: ReactNode
      timestamps: number[]
      data: (number | null)[][]
      seriesLabels?: string[]
    }
  | {
      kind: 'heatmap'
      name: string
      description?: ReactNode
      timestamps: number[]
      startTimes: number[]
      data: (Distributiondouble | null)[]
    }
)

// Virtualization relies on a list of near-same-size items, so we flatten out all the groups
// The table's full time span, so every chart in it picks the same tick label
// format (time vs. date and time). This doesn't set the x range: each chart's x
// scale still fits its own data
const tableTimeRange = (charts: { timestamps: number[] }[]) => {
  const timestamps = charts.flatMap((c) => c.timestamps)
  const min = R.firstBy(timestamps, (t) => t)
  const max = R.firstBy(timestamps, (t) => -t)
  return { startTime: new Date(min ?? 0), endTime: new Date(max ?? 0) }
}

const toDisplays = (groups: ChartGroup[], trim: boolean): ChartDisplay[] =>
  groups.flatMap((g, t) =>
    match(g)
      .returnType<ChartDisplay[]>()
      .with({ kind: 'empty' }, () => [{ kind: 'empty', key: `t${t}` }])
      .with({ kind: 'distributions' }, ({ charts }) =>
        charts.map((chart, i) => ({
          kind: 'heatmap',
          key: `t${t}.${i}`,
          name: chart.name,
          description: chart.description,
          ...trimHeatmap(trim, {
            timestamps: chart.timestamps,
            startTimes: chart.startTimes,
            data: chart.data,
          }),
        }))
      )
      .with({ kind: 'unaligned' }, ({ charts }) => {
        const timeRange = tableTimeRange(charts)
        return charts.map((chart, i) => ({
          kind: 'chart',
          key: `t${t}.${i}`,
          ...timeRange,
          name: chart.name,
          description: chart.description,
          ...trimSeries(trim, {
            timestamps: chart.timestamps,
            data: [chart.data],
          }),
        }))
      })
      .with({ kind: 'joined' }, { kind: 'aligned' }, ({ charts }) => {
        const timeRange = tableTimeRange(charts)
        return charts.map((chart, i) => ({
          kind: 'chart',
          key: `t${t}.${i}`,
          ...timeRange,
          name: chart.name,
          description: chart.description,
          // a lone line has no fields of its own to tell it apart, so no legend
          seriesLabels: chart.data.length > 1 ? chart.data.map((l) => l.label) : undefined,
          ...trimSeries(trim, {
            timestamps: chart.timestamps,
            data: chart.data.map((d) => d.values),
          }),
        }))
      })
      .exhaustive()
  )

function TimeseriesDocsButton({ name }: { name: string }) {
  const [showDocs, setShowDocs] = useState(false)
  return (
    <>
      <button
        type="button"
        // -mr-0.5 cancels the 2px padding around the icon so the gap to
        // the divider in a joined title looks the same on both sides
        className="text-quaternary hover:text-default hover:bg-hover target-2 -mr-0.5 flex h-5 w-5 items-center justify-center rounded-md"
        onClick={() => setShowDocs(true)}
        aria-label={`${name} details`}
      >
        <Info12Icon />
      </button>
      {showDocs && (
        <TimeseriesDocsSideModal name={name} onDismiss={() => setShowDocs(false)} />
      )}
    </>
  )
}

/**
 * The colon's sidebearings in a proportional font are so narrow that, with
 * underscores running each half together, it's the tightest spot in the name.
 * Give it a little room on both sides. Margin rather than inserted spaces so
 * copying and the heading's accessible name still give the real name.
 */
function TimeseriesName({ name }: { name: string }) {
  const i = name.indexOf(':')
  if (i === -1) return name
  return (
    <>
      {name.slice(0, i)}
      <span className="mx-[0.08em]">:</span>
      {name.slice(i + 1)}
    </>
  )
}

/**
 * Like `ChartHeader`, but each timeseries in the table name (more than one for
 * a joined table) gets its own heading and docs button. The buttons sit
 * outside the headings so they don't end up in the headings' accessible names.
 */
function TimeseriesChartHeader({
  tableName,
  description,
}: {
  tableName: string
  description: ReactNode
}) {
  const names = retrieveMetricNames(tableName)
  return (
    <div className="border-secondary border-b px-5 pt-5 pb-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        {names.map((name, i) => (
          <Fragment key={name}>
            {i > 0 && <span aria-hidden className="h-4 w-px bg-(--stroke-default)" />}
            <div className="flex items-center gap-1">
              <h2 className="text-sans-semi-lg text-default">
                <TimeseriesName name={name} />
              </h2>
              <TimeseriesDocsButton name={name} />
            </div>
          </Fragment>
        ))}
      </div>
      <div className="text-sans-md text-secondary mt-0.5">{description}</div>
    </div>
  )
}

function ChartCard({ display }: { display: Extract<ChartDisplay, { kind: 'chart' }> }) {
  const units = tableUnitLabels(display.name)
  return (
    <ChartContainer>
      <TimeseriesChartHeader tableName={display.name} description={display.description} />
      <TimeSeriesChart
        timestamps={display.timestamps}
        data={display.data}
        seriesLabels={display.seriesLabels}
        title={display.name}
        interpolation="linear"
        startTime={display.startTime}
        endTime={display.endTime}
        unit={units?.tooltip}
        yAxisLabel={units?.axis}
        loading={false}
        yAxisTickFormatter={formatTick}
      />
    </ChartContainer>
  )
}

function HeatmapCard({
  display,
  colorScale,
}: {
  display: Extract<ChartDisplay, { kind: 'heatmap' }>
  colorScale: ColorScale
}) {
  const units = tableUnitLabels(display.name)
  return (
    <ChartContainer>
      <TimeseriesChartHeader tableName={display.name} description={display.description} />
      <Heatmap
        title={display.name}
        timestamps={display.timestamps}
        startTimes={display.startTimes}
        distributions={display.data}
        colorScale={colorScale}
        unit={units?.tooltip}
        yAxisLabel={units?.axis}
        yAxisTickFormatter={formatTick}
      />
    </ChartContainer>
  )
}

function ChartEntry({
  display,
  heatmapColorScale,
}: {
  display: ChartDisplay
  heatmapColorScale: ColorScale
}) {
  return match(display)
    .with({ kind: 'empty' }, () => (
      <ChartContainer>
        <SkeletonMetric>
          <div
            className="absolute bottom-0 z-0 h-full w-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, var(--surface-default) 33%, var(--surface-default) 66%, transparent 100%)',
            }}
          />
          <div className="z-10">
            <EmptyMessage
              title="No results"
              body="Query returned no data. Try adjusting the query or expanding the time range"
            />
          </div>
        </SkeletonMetric>
      </ChartContainer>
    ))
    .with({ kind: 'chart' }, (r) => <ChartCard display={r} />)
    .with({ kind: 'heatmap' }, (r) => (
      <HeatmapCard display={r} colorScale={heatmapColorScale} />
    ))
    .exhaustive()
}

type Setting<T> = { value: T; onChange: (value: T) => void } | undefined

type ChartSettingsProps = {
  dropFirstPoint: Setting<boolean>
  colorScale: Setting<ColorScale>
}

type SettingOption = { label: string; description?: string }

const colorScaleOptions = {
  linear: {
    label: 'Linear',
    description: 'Shades by count as a fraction relative to the highest count',
  },
  logarithmic: {
    label: 'Logarithmic',
    description: 'Shades by order of magnitude, so 1, 10, and 100 are evenly spaced',
  },
  ranked: {
    label: 'Ranked',
    description: 'Shades by rank among all counts to emphasize patterns and outliers',
  },
} satisfies Record<ColorScale, SettingOption>

const onOffOptions = { on: { label: 'On' }, off: { label: 'Off' } }

type SettingSubmenuProps<T extends string> = {
  label: string
  options: Record<T, SettingOption>
  value: T
  onChange: (value: T) => void
}

function SettingSubmenu<T extends string>({
  label,
  options,
  value,
  onChange,
}: SettingSubmenuProps<T>) {
  const entries = R.entries(options)
  const hasDescriptions = entries.some(([, option]) => option.description)
  const id = useId()
  return (
    <Dropdown.Submenu>
      {/* override the default right padding so the arrow sits at the trailing edge */}
      <Dropdown.SubmenuTrigger className="DropdownMenuItem ox-menu-item gap-6 pr-3!">
        {label}
        <span className="text-tertiary ml-auto flex items-center gap-1.5">
          {/* stack every label in one cell so the trigger is always as wide as
              the longest one, and the menu doesn't resize on selection */}
          <span className="grid justify-items-end">
            {entries.map(([optionValue, { label: optionLabel }]) => (
              <span
                key={optionValue}
                className={cn(
                  'col-start-1 row-start-1',
                  optionValue !== value && 'invisible'
                )}
              >
                {optionLabel}
              </span>
            ))}
          </span>
          <NextArrow12Icon />
        </span>
      </Dropdown.SubmenuTrigger>
      {/* fixed width so descriptions wrap instead of stretching the menu */}
      <Dropdown.SubContent className={cn(hasDescriptions && 'w-80')}>
        <Dropdown.RadioGroup
          value={value}
          onValueChange={(newValue) => {
            // RadioGroup values are untyped, so look the key back up
            const option = entries.find(([key]) => key === newValue)
            if (option) onChange(option[0])
          }}
        >
          {entries.map(([optionValue, { label: optionLabel, description }]) => (
            <Dropdown.RadioItem
              key={optionValue}
              value={optionValue}
              // keep the accessible name to the label, and expose the
              // description as a description rather than part of the name
              aria-label={optionLabel}
              aria-describedby={description ? `${id}-${optionValue}` : undefined}
              className={cn(
                'DropdownMenuItem ox-menu-item flex items-start gap-3 pr-3!',
                optionValue === value && 'is-selected'
              )}
            >
              <ItemLabel name={optionLabel}>
                {description && <span id={`${id}-${optionValue}`}>{description}</span>}
              </ItemLabel>
              {/* always render so every item reserves the icon column, keeping the
                  description clear of the edge and wrapping stable on selection.
                  nudge down to center on the first line of text */}
              <Success12Icon
                className={cn(
                  'mt-1 ml-auto shrink-0',
                  optionValue !== value && 'invisible'
                )}
              />
            </Dropdown.RadioItem>
          ))}
        </Dropdown.RadioGroup>
      </Dropdown.SubContent>
    </Dropdown.Submenu>
  )
}

function ChartSettings({ dropFirstPoint, colorScale }: ChartSettingsProps) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger aria-label="Chart settings" className="rounded-md">
        <div className={buttonStyle({ size: 'icon', variant: 'ghost' })}>
          <Settings16Icon aria-hidden className="shrink-0" />
        </div>
      </Dropdown.Trigger>
      <Dropdown.Content gap={8}>
        {dropFirstPoint && (
          <SettingSubmenu
            label="Drop first data point"
            options={onOffOptions}
            value={dropFirstPoint.value ? 'on' : 'off'}
            onChange={(value) => dropFirstPoint.onChange(value === 'on')}
          />
        )}
        {colorScale && (
          <SettingSubmenu
            label="Color scale"
            options={colorScaleOptions}
            value={colorScale.value}
            onChange={colorScale.onChange}
          />
        )}
      </Dropdown.Content>
    </Dropdown.Root>
  )
}

const copyText = (text: string, toastMessage: string) => {
  window.navigator.clipboard.writeText(text).then(() => addToast(toastMessage))
}

function ResultsMenu({ data }: { data?: OxqlQueryResult }) {
  // the menu is always visible so the header doesn't jump around, but the
  // actions only make sense once a query has succeeded
  const noResults = data === undefined ? 'Run a query first' : undefined
  return (
    <MoreActionsMenu label="Results actions">
      <Dropdown.Item
        disabled={noResults}
        onSelect={() =>
          data &&
          copyText(JSON.stringify(snakeify(data), null, 2), 'Results copied as JSON')
        }
        label="Copy as JSON"
      />
    </MoreActionsMenu>
  )
}

function ResultsSummary({ tables }: { tables: OxqlTable[] }) {
  const timeseries = tables.flatMap((t) => t.timeseries)
  const nPoints = R.sumBy(timeseries, (t) => t.points.timestamps.length)
  return (
    <div className="text-mono-xs text-quaternary pr-2">
      <span className="max-600:block text-tertiary">{timeseries.length} timeseries</span>
      <span className="max-600:hidden"> / </span>
      <span className="text-tertiary">
        {nPoints.toLocaleString()} {pluralize('point', nPoints)}
      </span>
    </div>
  )
}

// Server-side query errors render below the editor in the same Message box we
// use for API errors elsewhere (e.g., side modal forms). role=alert announces
// the failure to screen readers on arrival; mono + pre-wrap preserve the parse
// errors' caret alignment.
// The code-ish parts of an error message get inline code styling via
// codeSegment (see oxql-error.ts). The `..` excerpt markers stay outside the
// chip, reading as ellipses.
const ErrorMessage = ({ message }: { message: string }) => (
  <span className="whitespace-pre-wrap">
    {errorMessageToSegments(message).map((segment, i) =>
      match(segment)
        .with({ type: 'text' }, ({ text }) => text)
        .with({ type: 'code' }, ({ isTruncated, code, raw }) => {
          // an empty chip is just visual noise; show the raw text instead
          if (!code) return raw
          return (
            <span key={i}>
              {isTruncated && '.. '}
              <ErrorInlineCode>{code}</ErrorInlineCode>
              {isTruncated && ' ..'}
            </span>
          )
        })
        .exhaustive()
    )}
  </span>
)

const QueryError = ({ message }: { message: string }) => (
  <div role="alert" className="mt-2">
    <Message
      variant="error"
      title="Query failed"
      content={<ErrorMessage message={stripCaretLine(message)} />}
    />
  </div>
)

// Rendered in every query state so the layout doesn't shift when results arrive
const ResultsSection = ({ children }: { children: ReactNode }) => (
  <>
    <Divider className="my-8" />
    {children}
  </>
)

export default function MetricsExplorer() {
  const query = useApiMutation(api.systemTimeseriesQuery)

  // powers editor autocomplete. no loading state needed: completions are a
  // progressive enhancement
  const schemas = useQuery(timeseriesSchemasQuery)

  const [searchParams, setSearchParams] = useSearchParams()

  const defaultQuery = searchParams.get('query') ?? defaultValues.query

  const form = useForm({
    defaultValues: { query: defaultQuery },
  })
  const { field, fieldState } = useController({
    name: 'query',
    control: form.control,
    rules: {
      validate: (value) => (value.trim() ? undefined : 'Enter a query'),
    },
  })

  const [dropFirstPoint, setDropFirstPoint] = useState(true)
  const [colorScale, setColorScale] = useState<ColorScale>('ranked')

  const onSubmit = (body: TimeseriesQuery) => {
    query.mutate(
      { body },
      {
        onSuccess: () => {
          setSearchParams(
            (params) => {
              params.set('query', body.query)
              return params
            },
            {
              replace: true,
              preventScrollReset: true,
              // Writing the URL is a nav, which reruns the layout loaders. If
              // any of them refetches stale data (e.g., SystemLayout's current
              // user, stale after 2s), the loading bar will show, and since
              // this setSearchParams happen on query success, the loading bar
              // starts after the query is already done, which looks silly.
              // See RootLayout.
              state: { skipLoadingBar: true },
            }
          )
        },
      }
    )
  }

  // Parse errors carry a line:column position we can point at in the editor.
  // Only show the diagnostic while the editor still holds the exact query that
  // failed; as soon as the user edits, the position no longer applies.
  const oxqlError = query.error ? parseOxqlQueryError(query.error.message) : null
  const diagnostic =
    oxqlError && field.value === query.variables?.body.query ? oxqlError : undefined

  const chartGroups: ChartGroup[] | null = useMemo(
    () => (query.data ? query.data.tables.map(tableToGroup) : null),
    [query.data]
  )

  const hasTrimmableCharts =
    schemas.data && query.data
      ? queryHasCumulativeData(query.data, schemas.data.items)
      : (chartGroups?.some(groupHasPointWorthDropping) ?? false)
  const trim = dropFirstPoint && hasTrimmableCharts

  const charts = useMemo(
    () => (chartGroups ? toDisplays(chartGroups, trim) : []),
    [chartGroups, trim]
  )

  // a query can return several tables, only some of which are distributions
  const hasHeatmaps = charts.some((c) => c.kind === 'heatmap')
  const hasSettings = hasTrimmableCharts || hasHeatmaps

  // Since the whole window is the scroll container, the virtualizer needs to
  // know the offset from the top. By reacting to height changes in everything
  // prior to the virtualized area, we can keep the list's offset height in sync.
  const [preChartsSize, preChartsRef] = useElementSize()
  const chartsRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  useLayoutEffect(() => {
    if (chartsRef.current) {
      setScrollMargin(chartsRef.current.getBoundingClientRect().top + window.scrollY)
    }
  }, [preChartsSize?.height, charts.length])

  const virtualizer = useWindowVirtualizer({
    count: charts.length,
    estimateSize: () => 500,
    overscan: 4,
    scrollMargin,
    getItemKey: (i) => charts[i].key,
  })

  const errorMessage = fieldState.error?.message ? (
    <TextInputError>{fieldState.error.message}</TextInputError>
  ) : query.error ? (
    <QueryError message={query.error.message} />
  ) : null

  return (
    <>
      <div ref={preChartsRef}>
        <PageHeader>
          <PageTitle icon={<Monitoring24Icon />}>Metrics Explorer</PageTitle>
          <DocsPopover
            heading="OxQL"
            icon={<Monitoring16Icon />}
            summary="The Oximeter Query Language is a domain-specific language for interrogating telemetry data from software and hardware components across the rack."
            links={[docLinks.oxql, docLinks.oxqlSchemas]}
          />
        </PageHeader>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <CardBlock>
            <CardBlock.Header title="Query">
              <div className="max-600:justify-between flex items-center gap-2">
                <div className="grow">
                  {query.status === 'success' && (
                    <ResultsSummary tables={query.data.tables} />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {query.status === 'success' && hasSettings && (
                    <ChartSettings
                      dropFirstPoint={
                        hasTrimmableCharts
                          ? { value: dropFirstPoint, onChange: setDropFirstPoint }
                          : undefined
                      }
                      colorScale={
                        hasHeatmaps
                          ? { value: colorScale, onChange: setColorScale }
                          : undefined
                      }
                    />
                  )}
                  <Button type="submit" size="sm" loading={query.status === 'pending'}>
                    <div>
                      Run
                      <span className="max-600:hidden"> query</span>
                    </div>
                  </Button>
                  <ResultsMenu data={query.data} />
                </div>
              </div>
            </CardBlock.Header>
            <CardBlock.Body>
              <div>
                <OxqlEditor
                  aria-label="OxQL query"
                  error={!!errorMessage}
                  diagnostic={diagnostic}
                  value={field.value}
                  onChange={field.onChange}
                  onSubmit={() => form.handleSubmit(onSubmit)()}
                  schemas={schemas.data?.items}
                />
                {errorMessage}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-mono-sm text-tertiary mr-1">Examples</span>
                {exampleItems.map(({ label, value }) => (
                  <button
                    key={label}
                    type="button"
                    className="text-mono-xs border-default text-secondary hover:bg-hover rounded border px-2 py-1"
                    onClick={() => {
                      form.setValue('query', value, { shouldValidate: true })
                      form.handleSubmit(onSubmit)()
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </CardBlock.Body>
          </CardBlock>
        </form>
      </div>

      {match(query)
        // on error the message renders below the editor, so the results
        // section just shows the same empty chart as the idle state
        .with({ status: 'idle' }, { status: 'error' }, () => (
          <ResultsSection>
            <ChartContainer>
              <SkeletonMetric>{null}</SkeletonMetric>
            </ChartContainer>
          </ResultsSection>
        ))
        .with({ status: 'pending' }, () => (
          <ResultsSection>
            <ChartContainer>
              <TimeSeriesChart
                loading
                title=""
                data={undefined}
                timestamps={undefined}
                startTime={new Date(0)}
                endTime={new Date(0)}
              />
            </ChartContainer>
          </ResultsSection>
        ))
        .with({ status: 'success' }, () => (
          <ResultsSection>
            <div
              ref={chartsRef}
              className="relative"
              style={{ height: virtualizer.getTotalSize() }}
            >
              {virtualizer.getVirtualItems().map((item) => (
                <div
                  key={item.key}
                  data-index={item.index}
                  ref={virtualizer.measureElement}
                  className="absolute top-0 left-0 w-full pb-4"
                  style={{ transform: `translateY(${item.start - scrollMargin}px)` }}
                >
                  <ChartEntry display={charts[item.index]} heatmapColorScale={colorScale} />
                </div>
              ))}
            </div>
          </ResultsSection>
        ))
        .exhaustive()}
    </>
  )
}
