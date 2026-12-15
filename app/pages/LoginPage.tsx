/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import cn from 'classnames'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate, useSearchParams } from 'react-router'

import {
  api,
  q,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type UsernamePasswordCredentials,
} from '@oxide/api'

import { TextFieldInner } from '~/components/form/fields/TextField'
import { useSiloSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { Button } from '~/ui/lib/Button'
import { Identicon } from '~/ui/lib/Identicon'
import { pb } from '~/util/path-builder'

const loginAgreementQ = q(api.loginAgreement, {})

export async function clientLoader() {
  // Should we fail to load the agreement text, we throw so that users can't log
  // in without seeing it.
  await queryClient.fetchQuery(loginAgreementQ)
  return null
}

const defaultValues: UsernamePasswordCredentials = {
  username: '',
  password: '',
}

/**
 * Username/password form for local silo login, with login agreement if
 * configured
 */
export default function LoginPage() {
  const { silo } = useSiloSelector()

  const { data: agreement } = usePrefetchedQuery(loginAgreementQ)
  const agreementText = agreement.agreementText?.trim()

  const [agreed, setAgreed] = useState(false)

  const mustAgree =
    // right now we interpret "" and `null` as equivalent
    agreementText && !agreed

  return (
    <div
      className={cn(
        'flex w-[320px] flex-col items-center',
        mustAgree && '600:w-[480px] max-800:pb-20 max-h-full py-8'
      )}
    >
      <div className="mb-3 flex shrink-0 items-end space-x-3">
        <Identicon
          className="text-accent bg-accent-hover flex h-[34px] w-[34px] items-center justify-center rounded-md"
          name={silo}
        />
        <div className="text-sans-2xl text-raise">{silo}</div>
      </div>

      <hr className="border-b-secondary my-6 w-full shrink-0 border-0 border-b" />

      {mustAgree ? (
        <AgreementStep text={agreementText} onAgree={() => setAgreed(true)} />
      ) : (
        <LoginForm silo={silo} autoFocusUsername={agreed} />
      )}
    </div>
  )
}

function AgreementStep({ text, onAgree }: { text: string; onAgree: () => void }) {
  return (
    <div className="flex min-h-0 w-full flex-col gap-4">
      <section
        aria-label="Login agreement"
        // adding a tabindex lets keyboard users focus this and arrow-scroll
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="text-sans-md scrollbar-styled max-h-[65vh] overflow-y-auto rounded-md py-1 pr-3 break-words whitespace-pre-wrap"
      >
        {text}
      </section>
      <Button className="w-full shrink-0" onClick={onAgree}>
        I agree
      </Button>
    </div>
  )
}

function LoginForm({
  silo,
  autoFocusUsername,
}: {
  silo: string
  autoFocusUsername: boolean
}) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const form = useForm({ defaultValues })

  const loginPost = useApiMutation(api.loginLocal)

  useEffect(() => {
    if (loginPost.isSuccess) {
      addToast('Logged in')
      navigate(searchParams.get('redirect_uri') || pb.projects())
    }
  }, [loginPost.isSuccess, navigate, searchParams])

  return (
    <form
      className="w-full space-y-4"
      onSubmit={form.handleSubmit((body) => {
        loginPost.mutate({ body, path: { siloName: silo } })
      })}
    >
      <div>
        <TextFieldInner
          name="username"
          placeholder="Username"
          autoComplete="username"
          // When agreeing, since the button unmounts, focus would fall back to
          // <body> when a user clearly wants to move on to the login form.
          // oxlint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={autoFocusUsername}
          required
          control={form.control}
        />
      </div>
      <div>
        <TextFieldInner
          name="password"
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          required
          control={form.control}
        />
      </div>
      <Button type="submit" className="w-full" disabled={loginPost.isPending}>
        Sign in
      </Button>
      {loginPost.isError && (
        <div className="text-error text-center">Could not sign in. Please try again.</div>
      )}
    </form>
  )
}
