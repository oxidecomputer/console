/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useCallback, useMemo } from 'react'
import { Link, Outlet, useNavigate } from 'react-router'

import { api, getListQFn, queryClient, useApiMutation, type SshKey } from '@oxide/api'
import { Key16Icon, Key24Icon } from '@oxide/design-system/icons/react'

import { DocsPopover } from '~/components/DocsPopover'
import { HL } from '~/components/HL'
import { makeCrumb } from '~/hooks/use-crumbs'
import { useQuickActions } from '~/hooks/use-quick-actions'
import { confirmDelete } from '~/stores/confirm-delete'
import { addToast } from '~/stores/toast'
import { makeLinkCell } from '~/table/cells/LinkCell'
import { createColumnHelper } from '~/table/column-helper'
import { getActionsCol, type MenuAction } from '~/table/columns/action-col'
import { ColWidth, Columns } from '~/table/columns/common'
import { useQueryTable } from '~/table/QueryTable'
import { buttonStyle } from '~/ui/lib/Button'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { TableActions } from '~/ui/lib/Table'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'

const sshKeyList = getListQFn(api.currentUserSshKeyList, {})
export const handle = makeCrumb('SSH Keys', pb.sshKeys)

export async function clientLoader() {
  await queryClient.prefetchQuery(sshKeyList.optionsFn())
  return null
}

const colHelper = createColumnHelper<SshKey>()

export default function SSHKeysPage() {
  const navigate = useNavigate()

  const { mutateAsync: deleteSshKey } = useApiMutation(api.currentUserSshKeyDelete, {
    onSuccess: (_data, variables) => {
      queryClient.invalidateEndpoint('currentUserSshKeyList')
      // prettier-ignore
      addToast(<>SSH key <HL>{variables.path.sshKey}</HL> deleted</>)
    },
  })

  const makeActions = useCallback(
    (sshKey: SshKey): MenuAction[] => [
      {
        label: 'Copy public key',
        onActivate() {
          window.navigator.clipboard.writeText(sshKey.publicKey)
        },
      },
      {
        label: 'Delete',
        onActivate: confirmDelete({
          doDelete: () => deleteSshKey({ path: { sshKey: sshKey.name } }),
          label: sshKey.name,
          resourceKind: 'SSH key',
        }),
      },
    ],
    [deleteSshKey]
  )

  const columns = useMemo(() => {
    return [
      colHelper.accessor('name', {
        meta: { width: ColWidth.name },
        cell: makeLinkCell((sshKey) => pb.sshKeyEdit({ sshKey: sshKey })),
      }),
      colHelper.accessor('description', Columns.description),
      getActionsCol(makeActions),
    ]
  }, [makeActions])

  const emptyState = (
    <EmptyMessage
      icon={<Key24Icon />}
      title="No SSH keys"
      body="Add an SSH key to see it here"
      buttonText="Add SSH key"
      onClick={() => navigate(pb.sshKeysNew())}
    />
  )
  useQuickActions(
    () => [{ value: 'Add SSH key', navGroup: 'Actions', action: pb.sshKeysNew() }],
    []
  )

  const { table } = useQueryTable({
    id: 'ssh-keys',
    query: sshKeyList,
    columns,
    emptyState,
  })

  return (
    <>
      <PageHeader>
        <PageTitle icon={<Key24Icon />}>SSH Keys</PageTitle>
        <DocsPopover
          heading="SSH keys"
          icon={<Key16Icon />}
          summary="SSH keys are used to securely access VM instances."
          links={[docLinks.sshKeys]}
        />
      </PageHeader>
      <TableActions>
        <Link className={buttonStyle({ size: 'sm' })} to={pb.sshKeysNew()}>
          Add SSH key
        </Link>
      </TableActions>
      {table}
      <Outlet />
    </>
  )
}
