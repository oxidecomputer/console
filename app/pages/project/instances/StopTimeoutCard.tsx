/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useId } from 'react'
import { useForm } from 'react-hook-form'

import { api, q, queryClient, useApiMutation, usePrefetchedQuery } from '~/api'
import { StopTimeoutField } from '~/components/form/fields/StopTimeoutField'
import { useInstanceSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { Button } from '~/ui/lib/Button'
import { CardBlock, LearnMore } from '~/ui/lib/CardBlock'
import { docLinks } from '~/util/links'

export function StopTimeoutCard() {
  const instanceSelector = useInstanceSelector()
  const titleId = useId()

  const { data: instance } = usePrefetchedQuery(
    q(api.instanceView, {
      path: { instance: instanceSelector.instance },
      query: { project: instanceSelector.project },
    })
  )

  const instanceUpdate = useApiMutation(api.instanceUpdate, {
    onSuccess() {
      queryClient.invalidateEndpoint('instanceView')
      addToast({ content: 'Instance stop timeout updated' })
    },
    onError(err) {
      addToast({
        title: 'Could not update stop timeout',
        content: err.message,
        variant: 'error',
      })
    },
  })

  const form = useForm({
    defaultValues: { stopTimeoutSeconds: instance.stopTimeoutSeconds },
    mode: 'onChange',
  })

  // like auto restart, there are no instance state restrictions on updating
  // the stop timeout, so there is no instanceCan helper for it
  const unchanged = form.watch('stopTimeoutSeconds') === instance.stopTimeoutSeconds
  // read isValid on every render, not behind a short circuit, so RHF
  // subscribes to it from the start
  const { isValid } = form.formState
  const disableSubmit = unchanged || !isValid

  const onSubmit = form.handleSubmit(({ stopTimeoutSeconds }) => {
    instanceUpdate.mutate({
      path: { instance: instanceSelector.instance },
      query: { project: instanceSelector.project },
      body: {
        stopTimeoutSeconds,
        ncpus: instance.ncpus,
        memory: instance.memory,
        cpuPlatform: instance.cpuPlatform || null,
        bootDisk: instance.bootDiskId || null,
        autoRestartPolicy: instance.autoRestartPolicy || null,
        enableJumboFrames: instance.enableJumboFrames,
      },
    })
  })

  return (
    <form onSubmit={onSubmit} aria-labelledby={titleId}>
      <CardBlock>
        <CardBlock.Header
          title="Shutdown"
          titleId={titleId}
          description="How this instance is stopped and rebooted"
        />
        <CardBlock.Body>
          <StopTimeoutField control={form.control} name="stopTimeoutSeconds" />
        </CardBlock.Body>
        <CardBlock.Footer>
          <LearnMore doc={docLinks.stopTimeout} />
          <Button
            size="sm"
            type="submit"
            disabled={disableSubmit}
            loading={instanceUpdate.isPending}
          >
            Save
          </Button>
        </CardBlock.Footer>
      </CardBlock>
    </form>
  )
}
