/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import cn from 'classnames'
import { useEffect, useRef, type Ref } from 'react'
import {
  useButton,
  useLocale,
  useNumberField,
  useNumberFormatter,
  type AriaButtonProps,
  type AriaNumberFieldProps,
} from 'react-aria'
import { mergeRefs } from 'react-merge-refs'
import { useNumberFieldState } from 'react-stately'

import { useFlashOnExternalChange } from './use-flash-on-external-change'

type NumberInputProps = AriaNumberFieldProps & {
  className?: string
  error?: boolean
  ref?: Ref<HTMLInputElement>
}

export function NumberInput(rawProps: NumberInputProps) {
  // 'validate' turns off clamping on commit and on the incoming value. A typed
  // value outside min/max stays as typed and it is the form's job to reject it
  // with a validation message. The steppers still stop at the bounds.
  // https://github.com/adobe/react-spectrum/pull/9679
  const inputRef = useRef<HTMLInputElement>(null)
  // every change react-aria emits came from the user (typing, steppers, arrow
  // keys), so anything else arriving through props.value is external
  const markEmitted = useFlashOnExternalChange(inputRef, rawProps.value)
  const props = {
    ...rawProps,
    commitBehavior: 'validate' as const,
    onChange: (value: number) => {
      markEmitted(value)
      rawProps.onChange?.(value)
    },
  }
  const { locale } = useLocale()
  const state = useNumberFieldState({ ...props, locale })

  const { groupProps, inputProps, incrementButtonProps, decrementButtonProps } =
    useNumberField(props, state, inputRef)

  // react-aria only fires props.onChange on commit (blur / Enter / stepper),
  // but we want form state to update on every keystroke that produces a
  // different number. Committing whenever state.inputValue changes to an
  // unambiguous number lets react-aria keep control, but forces it to be more
  // eager. https://github.com/adobe/react-spectrum/issues/7984
  //
  // Commit would still reformat the text (e.g. "1.0" -> "1", "007" -> "7"),
  // which would fight the user mid-edit, so hold off until the text is already
  // in canonical form.
  const formatter = useNumberFormatter(props.formatOptions)
  useEffect(() => {
    if (state.inputValue === '') {
      state.commit()
      return
    }
    if (Number.isNaN(state.numberValue)) return
    if (formatter.format(state.numberValue) !== state.inputValue) return
    state.commit()
    // eslint-disable-next-line exhaustive-deps
  }, [state.inputValue])

  return (
    <div
      className={cn(
        'relative flex rounded-md border',
        props.error
          ? 'border-error-secondary hover:border-error'
          : 'border-default hover:border-raise',
        props.isDisabled && 'border-default!',
        props.className
      )}
      {...groupProps}
    >
      <input
        {...inputProps}
        ref={mergeRefs([props.ref, inputRef])}
        className={cn(
          `text-sans-md text-raise bg-default placeholder:text-tertiary disabled:text-secondary disabled:bg-disabled w-full rounded-md border-none px-3 py-2.75 outline-offset-1! focus:outline-hidden disabled:cursor-not-allowed`,
          props.error && 'focus-error',
          props.isDisabled && 'text-disabled bg-disabled'
        )}
      />
      <div className="border-default absolute top-0 right-0 bottom-0 flex flex-col border-l">
        <IncrementButton {...incrementButtonProps}>
          <InputArrowIcon />
        </IncrementButton>
        <div className="border-t-default h-px w-full border-t" />
        <IncrementButton {...decrementButtonProps}>
          <InputArrowIcon className="rotate-180" />
        </IncrementButton>
      </div>
    </div>
  )
}

function IncrementButton(props: AriaButtonProps<'button'> & { className?: string }) {
  const ref = useRef(null)
  const { buttonProps } = useButton(props, ref)

  return (
    <button
      type="button"
      {...buttonProps}
      className={cn(
        'hover:bg-hover flex h-1/2 w-8 items-center justify-center',
        buttonProps.disabled ? 'text-tertiary bg-disabled' : 'bg-default'
      )}
      ref={ref}
    >
      {props.children}
    </button>
  )
}

const InputArrowIcon = ({ className }: { className?: string }) => (
  <svg
    width="6"
    height="6"
    viewBox="0 0 6 6"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M2.67844 0.535946C2.82409 0.293194 3.17591 0.293194 3.32156 0.535946L5.65924 4.43208C5.80921 4.68202 5.62917 5.00001 5.33768 5.00001L0.662322 5.00001C0.370837 5.00001 0.190795 4.68202 0.340763 4.43208L2.67844 0.535946Z"
      fill="currentColor"
    />
  </svg>
)
