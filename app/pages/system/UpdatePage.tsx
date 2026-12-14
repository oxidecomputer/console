/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { differenceInMinutes } from 'date-fns'
import { useCallback, useId, useMemo, useState } from 'react'
import * as R from 'remeda'
import { lt as semverLt } from 'semver'

import {
  Images24Icon,
  OpenLink12Icon,
  SoftwareUpdate16Icon,
  SoftwareUpdate24Icon,
} from '@oxide/design-system/icons/react'
import { Badge } from '@oxide/design-system/ui'

import {
  api,
  q,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type UpdateStatus,
} from '~/api'
import { DocsPopover } from '~/components/DocsPopover'
import { HL } from '~/components/HL'
import { MoreActionsMenu } from '~/components/MoreActionsMenu'
import { RefreshButton } from '~/components/RefreshButton'
import { makeCrumb } from '~/hooks/use-crumbs'
import { confirmAction } from '~/stores/confirm-action'
import { addToast } from '~/stores/toast'
import { EmptyCell } from '~/table/cells/EmptyCell'
import { CardBlock } from '~/ui/lib/CardBlock'
import { CopyToClipboard } from '~/ui/lib/CopyToClipboard'
import { DateTime } from '~/ui/lib/DateTime'
import { Divider } from '~/ui/lib/Divider'
import * as DropdownMenu from '~/ui/lib/DropdownMenu'
import { ExternalLink } from '~/ui/lib/ExternalLink'
import { Message } from '~/ui/lib/Message'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { PropertiesTable } from '~/ui/lib/PropertiesTable'
import { TipIcon } from '~/ui/lib/TipIcon'
import { ALL_ISH } from '~/util/consts'
import { docLinks } from '~/util/links'
import { percentage, round } from '~/util/math'

export const handle = makeCrumb('System Update')

const SEC = 1000 // ms, obviously
const POLL_FAST = 20 * SEC
const POLL_SLOW = 60 * SEC

/**
 * Status messages contain UUIDs and serial numbers, and the browser would
 * otherwise wrap them at their hyphens.
 */
const NoBreakIds = ({ text }: { text: string }) =>
  text.split(/(\S*-\S*)/).map((part, i) =>
    // split with a capture group puts the matches at odd indices
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    )
  )

const statusQuery = q(
  api.systemUpdateStatus,
  {},
  {
    refetchInterval({ state: { data: status } }) {
      if (!status) return false // should be impossible due to prefetch

      const now = new Date()
      const minSinceTargetSet = status.targetRelease
        ? differenceInMinutes(now, status.targetRelease.timeRequested)
        : null
      const minSinceLastStepPlanned = differenceInMinutes(now, status.timeLastStepPlanned)
      return minSinceLastStepPlanned < 30 ||
        (minSinceTargetSet !== null && minSinceTargetSet < 30)
        ? POLL_FAST
        : POLL_SLOW
    },
    refetchOnWindowFocus: true,
  }
)
const reposQuery = q(api.systemUpdateRepositoryList, {
  query: { limit: ALL_ISH },
})

const refreshData = () =>
  Promise.all([
    queryClient.invalidateEndpoint('systemUpdateStatus'),
    queryClient.invalidateEndpoint('systemUpdateRepositoryList'),
  ])

export async function clientLoader() {
  await Promise.all([
    queryClient.prefetchQuery(statusQuery),
    queryClient.prefetchQuery(reposQuery),
  ])
  return null
}

function calcProgress(status: UpdateStatus) {
  const targetVersion = status.targetRelease?.version
  if (!targetVersion) return null

  const total = R.sum(Object.values(status.componentsByReleaseVersion))
  const current = status.componentsByReleaseVersion[targetVersion] || 0

  if (!total) return null // avoid dividing by zero

  return {
    current,
    total,
    // trunc prevents, e.g., 999/1000 being reported as 100%
    percentage: round(percentage(current, total), 0, 'trunc'),
  }
}

/**
 * The page's status fields as plain text, for pasting into a support ticket. Times
 * are UTC so support doesn't have to guess the operator's time zone.
 */
function supportReport(status: UpdateStatus) {
  // Catch new API fields at compile time so we don't silently omit them from the report.
  const {
    notes,
    targetRelease,
    componentsByReleaseVersion,
    timeLastStepPlanned,
    suspended,
    contactSupport,
    ...statusRest
  } = status
  const {
    status: noteStatus,
    statusSummary,
    statusSupportDetails,
    timeUpdated,
    ...notesRest
  } = notes
  statusRest satisfies Record<string, never>
  notesRest satisfies Record<string, never>

  let target = 'None'
  if (targetRelease) {
    const { version, timeRequested, ...targetRest } = targetRelease
    targetRest satisfies Record<string, never>
    target = `${version} (set ${timeRequested.toISOString()})`
  }

  const progress = calcProgress(status)
  const versionCounts = Object.entries(componentsByReleaseVersion)
    .map(([version, count]) => `${version}: ${count}`)
    .join(', ')
  const yesNo = (b: boolean) => (b ? 'Yes' : 'No')
  const fields = [
    ['Target release', target],
    [
      'Progress',
      progress
        ? `${progress.percentage}% (${progress.current} of ${progress.total} components)`
        : 'Unknown',
    ],
    ['Components by version', versionCounts],
    ['Status', noteStatus],
    ['Summary', statusSummary],
    ['Support details', statusSupportDetails || 'None'],
    ['Status updated', timeUpdated.toISOString()],
    ['Last step planned', timeLastStepPlanned.toISOString()],
    ['Suspended', yesNo(suspended)],
    ['Support required', yesNo(contactSupport)],
  ]
  return fields.map(([label, value]) => `${label}: ${value}`).join('\n')
}

// wrapper div keeps the link out of the Message content's [&>a]:tint-underline
const ContactSupportCta = () => (
  <div>
    <ExternalLink
      href="https://support.oxide.computer"
      className="text-mono-xs text-accent mt-3 inline-flex items-center gap-1.5"
    >
      Contact Support
      <OpenLink12Icon />
    </ExternalLink>
  </div>
)

/**
 * Most details are a short phrase and show in full. A planner error includes
 * its whole cause chain, so anything past one line is cut off until expanded.
 * The copy button copies the whole report because support needs the versions
 * and times as well.
 */
function SupportDetails({ details, report }: { details: string; report: string }) {
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const textId = useId()

  // Only the collapsed text is measured. While expanded, `overflows` keeps its
  // last value so the toggle stays.
  const truncatedRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const observer = new ResizeObserver(() => setOverflows(el.scrollWidth > el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const toggle = overflows && (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={textId}
      onClick={() => setExpanded((e) => !e)}
      className="tint-underline hover:text-default shrink-0 whitespace-nowrap"
    >
      {expanded ? 'Show less' : 'Show more'}
    </button>
  )
  const copy = (className: string) => (
    <CopyToClipboard className={className} text={report} ariaLabel="Copy status report" />
  )

  if (expanded) {
    return (
      <div id={textId} className="text-secondary text-pretty break-words">
        <NoBreakIds text={details} /> {toggle}
        {copy('ml-1 align-top')}
      </div>
    )
  }
  return (
    // contain-inline-size keeps the unwrapped text from widening the table
    <div className="text-secondary flex items-center gap-1.5 contain-inline-size">
      <div ref={truncatedRef} id={textId} className="min-w-0 truncate">
        <NoBreakIds text={details} />
      </div>
      {toggle}
      {copy('shrink-0')}
    </div>
  )
}

export default function UpdatePage() {
  const { data: status } = usePrefetchedQuery(statusQuery)
  const { data: repos } = usePrefetchedQuery(reposQuery)

  const { mutateAsync: setTargetRelease } = useApiMutation(api.targetReleaseUpdate, {
    onSuccess() {
      refreshData()
      addToast({ content: 'Target release updated' })
    },
    // error handled by confirm modal
  })

  const { notes } = status
  const details = notes.statusSupportDetails
  const componentProgress = useMemo(() => calcProgress(status), [status])

  return (
    <>
      <PageHeader>
        <PageTitle icon={<SoftwareUpdate24Icon />}>System Update</PageTitle>
        <div className="flex items-center gap-2">
          <RefreshButton onClick={refreshData} />
          <DocsPopover
            heading="system update"
            icon={<SoftwareUpdate16Icon />}
            summary="The update system automatically updates components to the target release."
            links={[docLinks.systemUpdate]}
          />
        </div>
      </PageHeader>
      <PropertiesTable className="-mt-8">
        {/* targetRelease will never be null on a customer system after the
            first time it is set. */}
        <PropertiesTable.Row label="Target release">
          {status.targetRelease?.version ?? <EmptyCell />}
        </PropertiesTable.Row>
        <PropertiesTable.Row label="Target set">
          {status.targetRelease?.timeRequested ? (
            <DateTime date={status.targetRelease.timeRequested} />
          ) : (
            <EmptyCell />
          )}
        </PropertiesTable.Row>
        <PropertiesTable.Row
          label={
            <>
              Progress
              <TipIcon className="ml-1.5">
                Number of components updated to the target release
              </TipIcon>
            </>
          }
        >
          {componentProgress ? (
            <div className="flex gap-1.5">
              {componentProgress.percentage}%
              <span className="text-tertiary">
                ({componentProgress.current} of {componentProgress.total})
              </span>
            </div>
          ) : (
            <EmptyCell />
          )}
        </PropertiesTable.Row>
        <PropertiesTable.TextRow label="Status">
          <NoBreakIds text={notes.statusSummary} />
        </PropertiesTable.TextRow>
        {details && (
          <PropertiesTable.TextRow
            label={
              <>
                Support details
                <TipIcon className="ml-1.5">
                  Internal details to include when contacting Oxide support
                </TipIcon>
              </>
            }
          >
            {/* key resets the expanded state when the details change */}
            <SupportDetails
              key={details}
              details={details}
              report={supportReport(status)}
            />
          </PropertiesTable.TextRow>
        )}
        <PropertiesTable.Row
          label={
            <>
              Last step planned{' '}
              <TipIcon className="ml-1.5">
                A rough indicator of the last time the update planner did something
              </TipIcon>
            </>
          }
        >
          <DateTime date={status.timeLastStepPlanned} />
        </PropertiesTable.Row>
        <PropertiesTable.Row
          label={
            <>
              Suspended{' '}
              <TipIcon className="ml-1.5">
                Whether automatic update is suspended due to manual update activity
              </TipIcon>
            </>
          }
        >
          {status.suspended ? 'Yes' : 'No'}
        </PropertiesTable.Row>
      </PropertiesTable>

      {status.contactSupport && (
        <Message
          className="mt-4"
          variant="notice"
          title="Support required"
          content={
            <>
              The system has detected one or more known conditions that require Oxide
              support to resolve.
              <ContactSupportCta />
            </>
          }
        />
      )}

      <Divider className="my-8" />

      <CardBlock>
        <CardBlock.Header title="Releases" />
        <CardBlock.Body>
          <ul className="space-y-3">
            {repos.items.map((repo) => {
              const targetVersion = status.targetRelease?.version
              const isTarget = repo.systemVersion === targetVersion
              // semverLt looks at prerelease meta but not build meta. In prod
              // it doesn't matter either way because there will be neither. On
              // dogfood it shouldn't matter because the versions will usually
              // be the same and with the same prelease meta and only differing
              // build meta, so semverLt will return false and we don't disable
              // any. Very important this is
              const olderThanTarget = targetVersion
                ? semverLt(repo.systemVersion, targetVersion)
                : false
              return (
                <li
                  key={repo.hash}
                  className="border-default @container flex items-center gap-2 rounded-md border pl-4"
                >
                  <Images24Icon className="text-quaternary shrink-0" aria-hidden />
                  <div className="flex min-w-0 flex-1 flex-col flex-wrap items-start gap-x-4 gap-y-1 py-3 @md:flex-row @md:items-center">
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sans-semi-lg text-raise">
                          {repo.systemVersion}
                        </span>
                        {isTarget && <Badge color="default">Target</Badge>}
                      </div>
                    </div>
                    <div className="flex flex-col items-start gap-0.5 pr-2 @md:items-end">
                      <DateTime date={repo.timeCreated} />
                      <div>{repo.fileName}</div>
                    </div>
                  </div>
                  <div className="border-secondary flex items-center justify-center self-stretch border-l">
                    <MoreActionsMenu
                      label={`${repo.systemVersion} actions`}
                      variant="filled"
                    >
                      <DropdownMenu.Item
                        label="Set as target release"
                        onSelect={() => {
                          confirmAction({
                            actionType: 'primary',
                            doAction: () =>
                              setTargetRelease({
                                body: { systemVersion: repo.systemVersion },
                              }),
                            modalTitle: 'Set target release',
                            modalContent: (
                              <div className="space-y-4">
                                {status.contactSupport && (
                                  <Message
                                    variant="notice"
                                    // title="Support required"
                                    content={
                                      <>
                                        The system has detected known conditions that
                                        require Oxide support to resolve. Starting an update
                                        before talking to support is{' '}
                                        <HL>strongly discouraged</HL>.
                                      </>
                                    }
                                  />
                                )}
                                <p>
                                  Are you sure you want to set <HL>{repo.systemVersion}</HL>{' '}
                                  as the target release?
                                </p>
                              </div>
                            ),
                            errorTitle: `Error setting target release to ${repo.systemVersion}`,
                          })
                        }}
                        disabled={
                          isTarget
                            ? 'Already set as target'
                            : olderThanTarget
                              ? 'Cannot set older release as target'
                              : false
                        }
                      />
                    </MoreActionsMenu>
                  </div>
                </li>
              )
            })}
          </ul>
        </CardBlock.Body>
      </CardBlock>
    </>
  )
}
