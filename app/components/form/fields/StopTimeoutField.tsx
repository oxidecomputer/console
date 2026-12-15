/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import type { Control, FieldPathByValue, FieldValues } from 'react-hook-form'

import { INSTANCE_MAX_STOP_TIMEOUT_SECS } from '@oxide/api'

import { NumberField } from './NumberField'

type StopTimeoutFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>
  name: FieldPathByValue<TFieldValues, number>
  disabled?: boolean
}

export function StopTimeoutField<TFieldValues extends FieldValues>({
  control,
  name,
  disabled,
}: StopTimeoutFieldProps<TFieldValues>) {
  return (
    <NumberField
      control={control}
      name={name}
      label="Stop timeout"
      units="seconds"
      description="How long the guest OS is given to shut down after a power button signal before it is forcibly powered off. At 0, power is cut immediately with no signal."
      tip={
        <div className="space-y-2">
          <p>
            Applies to non-forced stops and reboots. Not all guest OSes shut down on a power
            button signal. A long timeout on an unresponsive guest OS can delay system
            updates.
          </p>
          <p>
            Updating this setting affects future stops only. A shutdown already in progress
            keeps its existing timeout. Use Force stop to power off a stopping instance
            immediately.
          </p>
        </div>
      }
      min={0}
      max={INSTANCE_MAX_STOP_TIMEOUT_SECS}
      required
      disabled={disabled}
    />
  )
}
