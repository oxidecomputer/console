/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { api, qErrorsAllowed } from '@oxide/api'

import { ALL_ISH } from '~/util/consts'

/**
 * A silo has a handful of certs at most, so fetch all of them: the delete
 * confirm needs the count and the create form needs every name. Only fleet and
 * silo admins can list them, so a 403 is expected.
 */
export const siloCertsQuery = (silo: string) =>
  qErrorsAllowed(
    api.siloCertificateList,
    { query: { silo, limit: ALL_ISH } },
    {
      errorsExpected: {
        explanation: 'the current user may not have permission to list certificates.',
        statusCode: 403,
      },
    }
  )
