/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { useState } from 'react'
import { expect, test } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'

import { NumberInput } from './NumberInput'
import { TextInput } from './TextInput'
import { FLASH_ANIMATION_ID } from './use-flash-on-external-change'

// a flash has no accessible representation, so check for its animation. Match
// by id because focusing an input also starts a focus ring transition
const isFlashing = (el: Element) =>
  el.getAnimations().some((a) => a.id === FLASH_ANIMATION_ID)

function NumberHarness() {
  const [value, setValue] = useState(1)
  return (
    <>
      <NumberInput aria-label="CPUs" value={value} onChange={setValue} />
      <button type="button" onClick={() => setValue(8)}>
        Set externally
      </button>
    </>
  )
}

function TextHarness({
  initialValue = '',
  disabled,
}: {
  initialValue?: string
  disabled?: boolean
}) {
  const [value, setValue] = useState(initialValue)
  return (
    <>
      <TextInput
        disabled={disabled}
        aria-label="Name"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="button" onClick={() => setValue('generated')}>
        Set externally
      </button>
      <button type="button" onClick={() => setValue('')}>
        Clear externally
      </button>
    </>
  )
}

test('number input flashes on an external change', async () => {
  const screen = await render(<NumberHarness />)
  const input = screen.getByRole('textbox', { name: 'CPUs' })

  await screen.getByRole('button', { name: 'Set externally' }).click()

  await expect.element(input).toHaveValue('8')
  expect(isFlashing(input.element())).toBe(true)
})

test('number input does not flash when the user types or steps', async () => {
  const screen = await render(<NumberHarness />)
  const input = screen.getByRole('textbox', { name: 'CPUs' })

  await userEvent.type(input, '2')
  await expect.element(input).toHaveValue('12')
  await userEvent.keyboard('{ArrowUp}')
  await expect.element(input).toHaveValue('13')

  expect(isFlashing(input.element())).toBe(false)
})

test('text input flashes on an external change but not when typing', async () => {
  const screen = await render(<TextHarness />)
  const input = screen.getByRole('textbox', { name: 'Name' })

  await userEvent.type(input, 'abc')
  await expect.element(input).toHaveValue('abc')
  expect(isFlashing(input.element())).toBe(false)

  await screen.getByRole('button', { name: 'Set externally' }).click()
  await expect.element(input).toHaveValue('generated')
  expect(isFlashing(input.element())).toBe(true)
})

test('text input does not flash when cleared externally', async () => {
  const screen = await render(<TextHarness initialValue="abc" />)
  const input = screen.getByRole('textbox', { name: 'Name' })

  await screen.getByRole('button', { name: 'Clear externally' }).click()

  await expect.element(input).toHaveValue('')
  expect(isFlashing(input.element())).toBe(false)
})

test('disabled input does not flash on an external change', async () => {
  const screen = await render(<TextHarness disabled />)
  const input = screen.getByRole('textbox', { name: 'Name' })

  await screen.getByRole('button', { name: 'Set externally' }).click()

  await expect.element(input).toHaveValue('generated')
  expect(isFlashing(input.element())).toBe(false)
})
