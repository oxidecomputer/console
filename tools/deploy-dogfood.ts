#! /usr/bin/env node

/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { parseArgs } from 'node:util'

import $ from 'dax'

// This script will not work unless you have the following helpful bits in your SSH config:
//
// Host gc*
// StrictHostKeyChecking no
// UserKnownHostsFile /dev/null
// User root
// ProxyCommand ssh castle.eng.oxide.computer pilot -r rack2 tp nc any $(echo "%h" | sed s/gc//) %p
// ServerAliveInterval 15
// ForwardAgent yes
//
// host castle
// hostname %h.eng.oxide.computer
// user <your actual username>
// ForwardAgent yes

const DOGFOOD_HOST = 'https://oxide.sys.rack2.eng.oxide.computer'

/** The version endpoint requires no auth. API versions have the form `<YYYYMMDDNN>.0.0`. */
async function getDogfoodApiVersion(): Promise<string> {
  const res = await fetch(`${DOGFOOD_HOST}/v1/version`)
  if (!res.ok) {
    throw new Error(
      `Failed to fetch dogfood API version: ${res.status} ${await res.text()}`
    )
  }
  const { api_version }: { api_version: string } = await res.json()
  return api_version
}

const apiMajor = (version: string) => Number(version.split('.')[0])

const USAGE = `
Usage:

  tools/deploy-dogfood.ts <console commit hash>
`.trim()

const { positionals } = parseArgs({ allowPositionals: true, strict: false })
const consoleRevision = positionals[0]

if (!consoleRevision) {
  console.error('Error: Console commit hash is required\n')
  console.info(USAGE)
  process.exit(1)
}

const isTag = (await $`git cat-file -t ${consoleRevision}`.noThrow().text()) === 'tag'

// if console commit is a tag we use ^{} to get the hash of the commit
// underneath the tag, not of the tag itself
const fullCommit = await $`git rev-parse ${consoleRevision}${isTag ? '^{}' : ''}`.text()

if (consoleRevision !== fullCommit) {
  console.info(`Resolved ${consoleRevision} to ${fullCommit}`)
}

const consoleApiVersion = (
  await $`git show ${fullCommit}:app/api/__generated__/API_VERSION`.text()
).trim()

const dogfoodApiVersion = await getDogfoodApiVersion()
console.info(`Dogfood API version: ${dogfoodApiVersion}`)
console.info(`Console API version: ${consoleApiVersion}\n`)

if (apiMajor(consoleApiVersion) > apiMajor(dogfoodApiVersion)) {
  console.error(
    "Error: dogfood would reject API requests from this console build. Pick a commit with app/api/__generated__/API_VERSION at or below dogfood's."
  )
  process.exit(1)
}

console.info('Finding nexus zones...')
const zones: string = await $`./tools/dogfood/find-zone.sh nexus`.text()
const gimletNums = zones
  .split('\n')
  .filter((line) => line.includes('nexus'))
  .map((line) => line.trim().split(' ')[0])

console.info(`Found: ${JSON.stringify(gimletNums)}\n`)

const TARBALL_URL = `https://dl.oxide.computer/releases/console/${fullCommit}.tar.gz`
const TARBALL_FILE = '/tmp/console.tar.gz'

console.info(`Downloading tarball to ${TARBALL_FILE}`)
const download = await $`curl --silent --show-error --fail --location \
  --write-out '%{http_code}' --output ${TARBALL_FILE} ${TARBALL_URL}`
  .quiet()
  .noThrow()

if (download.code !== 0) {
  if (download.stdout === '404') {
    console.error(
      `Error: Console tarball for ${consoleRevision} not found (HTTP 404).\n` +
        "This usually means the revision isn't on main. We only build and upload tarballs on pushes to main."
    )
  } else {
    console.error(download.stderr.trim())
  }
  process.exit(1)
}

console.info(`Done downloading.\n`)

const go = await $.confirm(`Deploy console to gimlets ${JSON.stringify(gimletNums)}?`)
if (!go) {
  console.info('Deploy aborted')
  process.exit()
}

async function deploy(num: string) {
  console.info(`Deploying to gimlet ${num}...`)
  await $`./tools/dogfood/scp-assets.sh gc${num} ${TARBALL_FILE}`
  console.info(`Done with gimlet ${num}...`)
}

await Promise.all(gimletNums.map(deploy))
