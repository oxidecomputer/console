/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { getCoreRowModel } from '@tanstack/react-table'

import type { Group } from '@oxide/api'
import { Settings24Icon } from '@oxide/design-system/icons/react'

import { useCurrentUser } from '~/hooks/use-current-user'
import { createColumnHelper } from '~/table/column-helper'
import { getActionsCol } from '~/table/columns/action-col'
import { ColWidth } from '~/table/columns/common'
import { Table } from '~/table/Table'
import { useTable } from '~/table/use-table'
import { CopyToClipboard } from '~/ui/lib/CopyToClipboard'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { PropertiesTable } from '~/ui/lib/PropertiesTable'
import { TableTitle } from '~/ui/lib/Table'

const colHelper = createColumnHelper<Group>()

const columns = [
  colHelper.accessor('displayName', { meta: { width: ColWidth.name }, header: 'Name' }),
  // use _row to prevent eslint from complaining about the unused variable
  getActionsCol((_row: Group) => []),
]

export const handle = { crumb: 'Profile' }

export default function ProfilePage() {
  const { me, myGroups } = useCurrentUser()

  const groupsTable = useTable({
    id: 'profile-groups',
    columns,
    data: myGroups.items,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <>
      <PageHeader>
        <PageTitle icon={<Settings24Icon />}>Profile</PageTitle>
      </PageHeader>

      <PropertiesTable className="-mt-8 mb-8">
        <PropertiesTable.Row label="Display name">{me.displayName}</PropertiesTable.Row>
        <PropertiesTable.Row label="User ID">
          {me.id}
          <CopyToClipboard className="ml-1" text={me.id} />
        </PropertiesTable.Row>
      </PropertiesTable>

      <TableTitle id="groups-label" className="mb-4">
        Groups
      </TableTitle>
      <Table table={groupsTable} aria-labelledby="groups-label" />
      <p className="text-sans-md text-default inline-block max-w-md">
        Your user information is managed by your organization.{' '}
        <span className="800:block">
          To update your information, contact your administrator.
        </span>
      </p>
    </>
  )
}
