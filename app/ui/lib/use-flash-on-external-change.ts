/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { useEffect, useRef, type RefObject } from 'react'

/** Animation id, so a flash can be told apart from other transitions */
export const FLASH_ANIMATION_ID = 'flash-on-change'

/** Briefly tint an element's background so a change to it is noticeable */
export function flashElement(el: HTMLElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // a lone keyframe defaults to offset 1, so pin it to the start: the tint
  // then fades back to the element's own background
  el.animate([{ backgroundColor: 'var(--surface-secondary)', offset: 0 }], {
    id: FLASH_ANIMATION_ID,
    duration: 400,
    easing: 'ease-out',
  })
}

/**
 * Flash a controlled input when its value changes from outside, e.g. a form
 * `setValue` from a preset or a value derived from another field, so the user
 * notices. Changes the input made itself (typing, steppers) don't flash.
 *
 * Call the returned function with every value the input emits through its own
 * onChange. A new `value` that doesn't match the last one emitted counts as
 * external. Doesn't flash when the field is cleared or disabled, and does
 * nothing for uncontrolled inputs (`value` undefined).
 */
export function useFlashOnExternalChange<T>(ref: RefObject<HTMLElement | null>, value: T) {
  const lastEmitted = useRef(value)
  const prevValue = useRef(value)

  // an effect because the animation needs the committed DOM element
  useEffect(() => {
    if (Object.is(value, prevValue.current)) return
    prevValue.current = value
    if (value === undefined || Object.is(value, lastEmitted.current)) return
    lastEmitted.current = value
    // clearing a field (e.g. a subform reset after adding an item) has nothing
    // new to point at
    if (value === '' || Number.isNaN(value)) return
    // a disabled input is showing a value derived from something the user is
    // already editing (e.g. the IdP ACS URL tracks the name), so it would
    // flash on every keystroke
    if (ref.current && !ref.current.matches(':disabled')) flashElement(ref.current)
  }, [ref, value])

  return (emitted: T) => {
    lastEmitted.current = emitted
  }
}
