/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { addHours } from 'date-fns'
import { delay, HttpResponse } from 'msw'
import * as R from 'remeda'
import { lt as semverLessThan, rcompare as semverRCompare } from 'semver'
import { match } from 'ts-pattern'

import {
  DEFAULT_VPC_NAME,
  diskCan,
  FLEET_ID,
  fleetRoles,
  INSTANCE_MAX_CPU,
  INSTANCE_MAX_RAM_GiB,
  INSTANCE_MIN_RAM_GiB,
  MAX_DISKS_PER_INSTANCE,
  MAX_NICS_PER_INSTANCE,
  type AffinityGroupMember,
  type AntiAffinityGroupMember,
  type ApiTypes as Api,
  type FleetRole,
  type InstanceDiskAttachment,
  type SamlIdentityProvider,
} from '@oxide/api'

import { json, makeHandlers, type Json } from '~/api/__generated__/msw-handlers'
import {
  instanceCan,
  isGlobPattern,
  isSubscribableClass,
  MAX_BUNDLE_COMMENT_BYTES,
  OXQL_GROUP_BY_ERROR,
  subscriptionRegex,
  utf8ByteLength,
} from '~/api/util'
import { parseIpNet } from '~/util/ip'
import { commaSeries } from '~/util/str'
import { GiB } from '~/util/units'

import { alertClasses, PROBE_ALERT_ID } from '../alert'
import { defaultSilo, toIdp } from '../silo'
import { SUPPORT_BUNDLE_SIZE } from '../support-bundle'
import { idleNotes, plannerErrorNotes } from '../system-update'
import { timeseriesSchemas } from '../timeseries-schema'
import { getTimestamps, isUuid } from '../util'
import { resendableAlerts, retryPendingDeliveries, validateSubscription } from './alert'
import {
  db,
  getIpFromPool,
  lookup,
  lookupById,
  notFoundErr,
  resolvePoolSelector,
  utilizationForSilo,
} from './db'
import {
  alreadyExistsErr,
  createVpc,
  currentUser,
  errIfExists,
  errIfInvalidDiskSize,
  forbiddenErr,
  getBlockSize,
  handleMetrics,
  handleOxqlMetrics,
  internalError,
  invalidRequest,
  ipInAnyRange,
  ipRangeLen,
  mockFlags,
  NotImplemented,
  paginated,
  randomHex,
  requireFleetAdmin,
  requireFleetCollab,
  requireFleetRoleOrSiloAdmin,
  requireFleetViewer,
  requireRole,
  resolveIpStack,
  unauthorizedErr,
  unavailableErr,
  updateDesc,
  userHasRole,
} from './util'

// Note the *JSON types. Those represent actual API request and response bodies,
// the snake-cased objects coming straight from the API before the generated
// client camel-cases the keys and parses date fields. Inside the mock API everything
// is *JSON type.

// Omicron matches routes on the serialized target `inetgw:<name>` globally,
// not scoped to the gateway's VPC, so we match on name globally too
// https://github.com/oxidecomputer/omicron/blob/99249b4/nexus/db-queries/src/db/datastore/vpc.rs#L2030-L2038
const routesTargetGateway = (gateway: Json<Api.InternetGateway>) =>
  db.vpcRouterRoutes.some(
    (r) => r.target.type === 'internet_gateway' && r.target.value === gateway.name
  )

// external IPs (ephemeral, SNAT, attached floating) on instances with a NIC in
// the given VPC, used for the internet gateway detach dependency checks
const vpcInstanceExternalIps = (vpcId: string) => {
  const instanceIds = new Set(
    db.networkInterfaces.filter((n) => n.vpc_id === vpcId).map((n) => n.instance_id)
  )
  return [
    ...db.ephemeralIps
      .filter((e) => instanceIds.has(e.instance_id))
      .map((e) => e.external_ip.ip),
    ...db.snatIps
      .filter((s) => instanceIds.has(s.instance_id))
      .map((s) => s.external_ip.ip),
    ...db.floatingIps
      .filter((f) => f.instance_id && instanceIds.has(f.instance_id))
      .map((f) => f.ip),
  ]
}

export const handlers = makeHandlers({
  logout: () => 204,
  ping: () => ({ status: 'ok' }),
  deviceAuthRequest: () => 200,
  deviceAuthConfirm: ({ body }) => (body.user_code === 'ERRO-RABC' ? 400 : 200),
  deviceAccessToken: () => 200,
  loginLocal: ({ body: { password } }) => (password === 'bad' ? 401 : 200),
  loginAgreement({ req }) {
    // Nexus picks the silo from the host header. We can't do that here, so we
    // instead match on the silo name in the URL of the page making the request
    const siloName = URL.parse(req.referrer)?.pathname.match(/^\/login\/([^/]+)\//)?.[1]
    if (siloName === 'error-503') throw unavailableErr()
    const silo = db.silos.find((s) => s.name === siloName)
    const settings = db.siloSettings.find((s) => s.silo_id === silo?.id)
    return { agreement_text: settings?.agreement_text ?? null }
  },
  groupList: (params) => paginated(params.query, db.userGroups),
  groupView: (params) => lookupById(db.userGroups, params.path.groupId),
  userView: (params) => lookupById(db.users, params.path.userId),
  projectList: ({ query, cookies }) => {
    // this is used to test for the IdP misconfig situation where the user has
    // no role on the silo (see error-pages.e2e.ts). requireRole checks for _at
    // least_ viewer, and viewer is the weakest role, so checking for viewer
    // effectively means "do I have any role at all"
    const user = currentUser(cookies)
    requireRole(cookies, 'silo', user.silo_id, 'viewer')
    // Filter projects by the current user's silo, strip internal silo_id field
    const siloProjects = db.projects
      .filter((p) => p.silo_id === user.silo_id)
      .map((p) => R.omit(p, ['silo_id']))
    return paginated(query, siloProjects)
  },
  projectCreate({ body, cookies }) {
    const user = currentUser(cookies)
    errIfExists(db.projects, { name: body.name, silo_id: user.silo_id }, 'project')

    const { defaults, ...rest } = body
    const newProject = {
      id: crypto.randomUUID(),
      ...rest,
      ...getTimestamps(),
      silo_id: user.silo_id,
    }
    db.projects.push(newProject)

    // omitting `defaults` creates all of them. otherwise only the ones listed
    if (!defaults || defaults.vpc) {
      createVpc(newProject.id, {
        name: 'default',
        dns_name: 'default',
        description: 'Default VPC',
        defaults: defaults?.vpc?.type === 'explicit' ? defaults.vpc.defaults : undefined,
      })
    }

    return json(R.omit(newProject, ['silo_id']), { status: 201 })
  },
  projectView: ({ path }) => {
    if (path.project.endsWith('error-503')) {
      throw unavailableErr()
    } else if (path.project.endsWith('error-403')) {
      throw forbiddenErr()
    } else if (path.project.endsWith('error-401')) {
      throw unauthorizedErr()
    }

    return R.omit(lookup.project({ ...path }), ['silo_id'])
  },
  projectUpdate({ body, path }) {
    const project = lookup.project({ ...path })
    if (body.name) {
      // only check for existing name if it's being changed
      if (body.name !== project.name) {
        errIfExists(db.projects, { name: body.name })
      }
      project.name = body.name
    }
    updateDesc(project, body)

    return R.omit(project, ['silo_id'])
  },
  projectDelete({ path }) {
    const project = lookup.project({ ...path })

    // imitate API logic (TODO: check for every other kind of project child)
    if (db.vpcs.some((vpc) => vpc.project_id === project.id)) {
      throw 'Project to be deleted contains a VPC'
    }

    db.projects = db.projects.filter((p) => p.id !== project.id)

    return 204
  },
  diskList({ query }) {
    const project = lookup.project(query)
    const disks = db.disks.filter((d) => d.project_id === project.id)

    return paginated(query, disks)
  },
  diskCreate({ body, query }) {
    const project = lookup.project(query)

    errIfExists(db.disks, { name: body.name, project_id: project.id })

    errIfInvalidDiskSize(body)

    if (body.name === 'disk-create-500') throw internalError('disk create failed')

    // Mirrors the InsufficientCapacity error from omicron's virtual
    // provisioning collection update when a project's storage quota is
    // exceeded. See NOT_ENOUGH_STORAGE_SENTINEL in
    // https://github.com/oxidecomputer/omicron/blob/aa608203/nexus/db-queries/src/db/queries/virtual_provisioning_collection_update.rs#L61-L67
    if (body.name === 'disk-create-quota') {
      throw json(
        {
          error_code: 'InsufficientCapacity',
          message:
            'Storage Limit Exceeded: Not enough storage to complete request. Either remove unneeded disks and snapshots to free up resources or contact the rack operator to request a capacity increase.',
        },
        { status: 507 }
      )
    }

    const { name, description, size, disk_backend } = body
    const diskSource = disk_backend.type === 'distributed' ? disk_backend.disk_source : null
    const { image_id, snapshot_id, read_only, state } = match(diskSource)
      .with({ type: 'image' }, (s) => ({
        image_id: s.image_id,
        snapshot_id: null,
        read_only: s.read_only === true,
        state: { state: 'detached' } as const,
      }))
      .with({ type: 'snapshot' }, (s) => ({
        image_id: null,
        snapshot_id: s.snapshot_id,
        read_only: s.read_only === true,
        state: { state: 'detached' } as const,
      }))
      .with({ type: 'importing_blocks' }, () => ({
        image_id: null,
        snapshot_id: null,
        read_only: false,
        // https://github.com/oxidecomputer/omicron/blob/dd74446/nexus/src/app/sagas/disk_create.rs#L805-L850
        state: { state: 'import_ready' } as const,
      }))
      .otherwise(() => ({
        image_id: null,
        snapshot_id: null,
        read_only: false,
        state: { state: 'detached' } as const,
      }))
    const newDisk: Json<Api.Disk> = {
      id: crypto.randomUUID(),
      project_id: project.id,
      state,
      device_path: '/mnt/disk',
      name,
      description,
      size,
      block_size: getBlockSize(disk_backend),
      disk_type: disk_backend.type,
      image_id,
      snapshot_id,
      read_only,
      ...getTimestamps(),
    }
    db.disks.push(newDisk)

    return json(newDisk, { status: 201 })
  },
  diskView: ({ path, query }) => lookup.disk({ ...path, ...query }),
  diskDelete({ path, query }) {
    const disk = lookup.disk({ ...path, ...query })

    if (!diskCan.delete(disk)) {
      throw 'Cannot delete disk in state ' + disk.state.state
    }

    db.disks = db.disks.filter((d) => d.id !== disk.id)
    return 204
  },
  async diskBulkWriteImportStart({ path, query }) {
    const disk = lookup.disk({ ...path, ...query })

    if (disk.name === 'import-start-500') throw internalError('import start failed')

    if (disk.state.state !== 'import_ready') {
      throw 'Can only enter state importing_from_bulk_write from import_ready'
    }

    await delay(2000) // slow it down for the tests

    db.diskBulkImportState.set(disk.id, { blocks: {} })
    disk.state = { state: 'importing_from_bulk_writes' }
    return 204
  },
  async diskBulkWriteImportStop({ path, query }) {
    const disk = lookup.disk({ ...path, ...query })

    if (disk.name === 'import-stop-500') throw internalError('import stop failed')

    if (disk.state.state !== 'importing_from_bulk_writes') {
      throw 'Can only stop import for disk in state importing_from_bulk_write'
    }
    await delay(2000) // slow it down for the tests

    db.diskBulkImportState.delete(disk.id)
    disk.state = { state: 'import_ready' }
    return 204
  },
  async diskBulkWriteImport({ path, query, body }) {
    const disk = lookup.disk({ ...path, ...query })
    const diskImport = db.diskBulkImportState.get(disk.id)
    if (!diskImport) throw notFoundErr(`disk import for disk '${disk.id}'`)
    await delay(1000) // slow it down for the tests
    // if (Math.random() < 0.01) throw 400
    diskImport.blocks[body.offset] = true
    return 204
  },
  diskFinalizeImport: ({ path, query, body }) => {
    const disk = lookup.disk({ ...path, ...query })

    if (disk.name === 'disk-finalize-500' || disk.name === 'disk-finalize-fail') {
      throw internalError('disk finalize failed')
    }

    if (disk.state.state !== 'import_ready') {
      throw `Cannot finalize disk in state ${disk.state.state}. Must be import_ready.`
    }

    // for now, don't check that the file is complete. the API doesn't

    disk.state = { state: 'detached' }

    if (body.snapshot_name) {
      const newSnapshot: Json<Api.Snapshot> = {
        id: crypto.randomUUID(),
        name: body.snapshot_name,
        description: 'temporary snapshot for making an image',
        ...getTimestamps(),
        state: 'ready',
        project_id: disk.project_id,
        disk_id: disk.id,
        size: disk.size,
      }
      db.snapshots.push(newSnapshot)
    }

    return 204
  },
  externalSubnetList({ query }) {
    const project = lookup.project(query)
    const subnets = db.externalSubnets.filter((s) => s.project_id === project.id)
    return paginated(query, subnets)
  },
  externalSubnetCreate({ body, query }) {
    const project = lookup.project(query)
    errIfExists(db.externalSubnets, { name: body.name, project_id: project.id })

    const { pool, subnet } = match(body.allocator)
      .with({ type: 'explicit' }, (a) => ({
        // Real API infers pool from the subnet; mock just uses default
        pool: lookup.defaultSubnetPool(),
        subnet: a.subnet,
      }))
      .with({ type: 'auto' }, (a) => {
        const pool = match(a.pool_selector)
          .with({ type: 'explicit' }, (ps) => lookup.subnetPool({ subnetPool: ps.pool }))
          .with({ type: 'auto' }, () => lookup.defaultSubnetPool())
          .with(undefined, () => lookup.defaultSubnetPool())
          .exhaustive()
        const idx = db.externalSubnets.length + 1
        return { pool, subnet: `10.128.${idx}.0/${a.prefix_length}` }
      })
      .exhaustive()

    // Use first matching member; real API picks based on CIDR availability
    const member = db.subnetPoolMembers.find((m) => m.subnet_pool_id === pool.id)
    if (!member) throw notFoundErr(`subnet pool member for pool '${pool.id}'`)

    const newSubnet: Json<Api.ExternalSubnet> = {
      id: crypto.randomUUID(),
      project_id: project.id,
      instance_id: undefined,
      name: body.name,
      description: body.description,
      subnet,
      subnet_pool_id: pool.id,
      subnet_pool_member_id: member.id,
      ...getTimestamps(),
    }
    db.externalSubnets.push(newSubnet)
    return json(newSubnet, { status: 201 })
  },
  externalSubnetView: ({ path, query }) => lookup.externalSubnet({ ...path, ...query }),
  externalSubnetUpdate: ({ path, query, body }) => {
    const externalSubnet = lookup.externalSubnet({ ...path, ...query })
    if (body.name) {
      if (body.name !== externalSubnet.name) {
        errIfExists(db.externalSubnets, {
          name: body.name,
          project_id: externalSubnet.project_id,
        })
      }
      externalSubnet.name = body.name
    }
    updateDesc(externalSubnet, body)
    return externalSubnet
  },
  externalSubnetDelete({ path, query }) {
    const externalSubnet = lookup.externalSubnet({ ...path, ...query })
    if (externalSubnet.instance_id) {
      throw invalidRequest(
        'external subnet cannot be deleted while attached to an instance'
      )
    }
    db.externalSubnets = db.externalSubnets.filter((s) => s.id !== externalSubnet.id)
    return 204
  },
  externalSubnetAttach({ path: { externalSubnet }, query: { project }, body }) {
    const dbSubnet = lookup.externalSubnet({ externalSubnet, project })
    if (dbSubnet.instance_id) {
      throw invalidRequest(
        'external subnet cannot be attached to one instance while still attached to another'
      )
    }
    const dbInstance = lookup.instance({
      instance: body.instance,
      project: isUuid(body.instance) ? undefined : project,
    })
    dbSubnet.instance_id = dbInstance.id
    return dbSubnet
  },
  externalSubnetDetach({ path, query }) {
    const externalSubnet = lookup.externalSubnet({ ...path, ...query })
    externalSubnet.instance_id = undefined
    return externalSubnet
  },
  floatingIpCreate({ body, query }) {
    const project = lookup.project(query)
    errIfExists(db.floatingIps, { name: body.name, project_id: project.id })

    const addressAllocator = body.address_allocator || { type: 'auto' }

    // Determine the pool and IP
    // Floating IPs must use unicast pools
    let pool: Json<Api.IpPool>
    let ip: string

    if (addressAllocator.type === 'explicit') {
      // Pool is inferred from the IP address since IP pools cannot have overlapping ranges
      ip = addressAllocator.ip
      // Find the pool that contains this IP by checking all ranges
      const poolWithIp = db.ipPools.find((p) => {
        if (p.pool_type !== 'unicast') return false
        const ranges = db.ipPoolRanges.filter((r) => r.ip_pool_id === p.id)
        return ranges.some(() => {
          // Simple check - in real API this would do proper IP range comparison
          return true // For mock purposes, just use first unicast pool
        })
      })
      pool = poolWithIp || resolvePoolSelector(undefined, 'unicast', project.silo_id)
    } else {
      // type === 'auto'
      pool = resolvePoolSelector(addressAllocator.pool_selector, 'unicast', project.silo_id)
      ip = getIpFromPool(pool)
    }

    const newFloatingIp: Json<Api.FloatingIp> = {
      id: crypto.randomUUID(),
      project_id: project.id,
      ip,
      ip_pool_id: pool.id,
      description: body.description,
      name: body.name,
      ...getTimestamps(),
    }
    db.floatingIps.push(newFloatingIp)
    return json(newFloatingIp, { status: 201 })
  },
  floatingIpList({ query }) {
    const project = lookup.project(query)
    const ips = db.floatingIps.filter((i) => i.project_id === project.id)
    return paginated(query, ips)
  },
  floatingIpView: ({ path, query }) => lookup.floatingIp({ ...path, ...query }),
  floatingIpUpdate: ({ path, query, body }) => {
    const floatingIp = lookup.floatingIp({ ...path, ...query })
    if (body.name) {
      // only check for existing name if it's being changed
      if (body.name !== floatingIp.name) {
        errIfExists(db.floatingIps, { name: body.name, project_id: floatingIp.project_id })
      }
      floatingIp.name = body.name
    }
    updateDesc(floatingIp, body)
    return floatingIp
  },
  floatingIpDelete({ path, query }) {
    const floatingIp = lookup.floatingIp({ ...path, ...query })
    db.floatingIps = db.floatingIps.filter((i) => i.id !== floatingIp.id)

    return 204
  },
  floatingIpAttach({ path: { floatingIp }, query: { project }, body }) {
    const dbFloatingIp = lookup.floatingIp({ floatingIp, project })
    if (dbFloatingIp.instance_id) {
      throw 'floating IP cannot be attached to one instance while still attached to another'
    }
    // Following the API logic here, which says that when the instance is passed
    // by name, we pull the project ID off the floating IP.
    //
    // https://github.com/oxidecomputer/omicron/blob/e434307/nexus/src/app/external_ip.rs#L171-L201
    const dbInstance = lookup.instance({
      instance: body.parent,
      project: isUuid(body.parent) ? undefined : project,
    })
    dbFloatingIp.instance_id = dbInstance.id

    return dbFloatingIp
  },
  floatingIpDetach({ path, query }) {
    const floatingIp = lookup.floatingIp({ ...path, ...query })
    floatingIp.instance_id = undefined
    return floatingIp
  },
  imageList({ query }) {
    if (query.project) {
      const project = lookup.project(query)
      const images = db.images.filter((i) => i.project_id === project.id)
      return paginated(query, images)
    }

    // silo images
    const images = db.images.filter((i) => !i.project_id)
    return paginated(query, images)
  },
  imageCreate({ body, query }) {
    let project_id: string | undefined = undefined
    if (query.project) {
      project_id = lookup.project(query).id
    }
    errIfExists(db.images, { name: body.name, project_id })

    const size =
      body.source.type === 'snapshot'
        ? lookup.snapshot({ snapshot: body.source.id }).size
        : 100

    const newImage: Json<Api.Image> = {
      id: crypto.randomUUID(),
      project_id,
      size,
      block_size: 512,
      ...body,
      ...getTimestamps(),
    }
    db.images.push(newImage)
    return json(newImage, { status: 201 })
  },
  imageView: ({ path, query }) => lookup.image({ ...path, ...query }),
  imageDelete({ path, query, cookies }) {
    // if it's a silo image, you need silo write to delete it
    if (!query.project) {
      requireRole(cookies, 'silo', defaultSilo.id, 'collaborator')
    }

    const image = lookup.image({ ...path, ...query })
    db.images = db.images.filter((i) => i.id !== image.id)

    return 204
  },
  imagePromote({ path, query }) {
    const image = lookup.image({ ...path, ...query })

    delete image.project_id

    return json(image, { status: 202 })
  },
  imageDemote({ path: { image }, query: { project } }) {
    // unusual case because the project is never used to resolve the image. you
    // can only demote silo images, and whether we have an image name or ID, if
    // there is no project specified, the lookup assumes it's a silo image
    const dbImage = lookup.image({ image })
    const dbProject = lookup.project({ project })

    dbImage.project_id = dbProject.id

    return json(dbImage, { status: 202 })
  },
  instanceList({ query }) {
    const project = lookup.project(query)
    const instances = db.instances.filter((i) => i.project_id === project.id)
    return paginated(query, instances)
  },
  instanceCreate({ body, query }) {
    const project = lookup.project(query)

    if (body.name === 'no-default-pool') {
      throw notFoundErr('default IP pool for current silo')
    }

    errIfExists(db.instances, { name: body.name, project_id: project.id }, 'instance')

    const instanceId = crypto.randomUUID()

    // https://github.com/oxidecomputer/omicron/blob/17e6fee/nexus/src/app/instance.rs#L2894-L2908
    if (body.memory % GiB !== 0) throw 'Memory must be a multiple of 1 GiB'

    if (body.memory > INSTANCE_MAX_RAM_GiB * GiB) {
      throw `Memory can be at most ${INSTANCE_MAX_RAM_GiB} GiB`
    }

    if (body.memory < INSTANCE_MIN_RAM_GiB * GiB) {
      throw `Memory must be at least ${INSTANCE_MIN_RAM_GiB} GiB`
    }

    if (body.ncpus > INSTANCE_MAX_CPU) {
      throw `vCPUs must be less than ${INSTANCE_MAX_CPU}`
    }

    if (body.ncpus < 1) {
      throw `Must have at least 1 vCPU`
    }

    /**
     * Eagerly check for disk errors. Execution will stop early and prevent orphaned disks from
     * being created if there's a failure. In omicron this is done automatically via an undo on the saga.
     */
    const allDisks: Json<InstanceDiskAttachment>[] = []
    if (body.disks) allDisks.push(...body.disks)
    if (body.boot_disk) allDisks.push(body.boot_disk)

    if (allDisks.length > MAX_DISKS_PER_INSTANCE) {
      throw `Cannot attach more than ${MAX_DISKS_PER_INSTANCE} disks to an instance`
    }

    for (const diskParams of allDisks) {
      if (diskParams.type === 'create') {
        errIfExists(db.disks, { name: diskParams.name, project_id: project.id }, 'disk')
        errIfInvalidDiskSize(diskParams)
      } else {
        const disk = lookup.disk({ ...query, disk: diskParams.name })
        if (disk.state.state !== 'detached')
          throw `Disk '${diskParams.name}' is already attached to an instance`
      }
    }

    /**
     * Eagerly check for nic lookup failures. Execution will stop early and prevent orphaned nics from
     * being created if there's a failure. In omicron this is done automatically via an undo on the saga.
     */
    if (body.network_interfaces?.type === 'create') {
      if (body.network_interfaces.params.length > MAX_NICS_PER_INSTANCE) {
        throw `Cannot create more than ${MAX_NICS_PER_INSTANCE} nics per instance`
      }
      body.network_interfaces.params.forEach(({ vpc_name, subnet_name }) => {
        lookup.vpc({ ...query, vpc: vpc_name })
        lookup.vpcSubnet({ ...query, vpc: vpc_name, subnet: subnet_name })
      })
    } else if (body.network_interfaces?.type.startsWith('default_')) {
      // The default attachment types resolve a VPC and subnet both named
      // literally 'default', so they 404 when that VPC doesn't exist, even if
      // the project has other VPCs.
      // https://github.com/oxidecomputer/omicron/blob/7a15082/nexus/src/app/sagas/instance_create.rs#L739-L773
      lookup.vpc({ ...query, vpc: DEFAULT_VPC_NAME })
      lookup.vpcSubnet({ ...query, vpc: DEFAULT_VPC_NAME, subnet: DEFAULT_VPC_NAME })
    }

    // validate floating IP attachments before we actually do anything
    // Determine what IP stacks the instance will have based on network interfaces
    let hasIpv4Nic = false
    let hasIpv6Nic = false

    const nicType = body.network_interfaces?.type
    if (nicType === 'default_ipv4') {
      hasIpv4Nic = true
    } else if (nicType === 'default_ipv6') {
      hasIpv6Nic = true
    } else if (nicType === 'default_dual_stack') {
      hasIpv4Nic = true
      hasIpv6Nic = true
    } else if (nicType === 'create' && body.network_interfaces) {
      // Derive from the first NIC's ip_config (first NIC becomes primary)
      const primaryNicConfig = body.network_interfaces.params[0]?.ip_config
      if (primaryNicConfig?.type === 'v4') {
        hasIpv4Nic = true
      } else if (primaryNicConfig?.type === 'v6') {
        hasIpv6Nic = true
      } else if (primaryNicConfig?.type === 'dual_stack') {
        hasIpv4Nic = true
        hasIpv6Nic = true
      } else {
        // ip_config not provided = defaults to dual-stack
        hasIpv4Nic = true
        hasIpv6Nic = true
      }
    }
    // If nicType is 'none' or undefined, both remain false

    body.external_ips?.forEach((ip) => {
      if (ip.type === 'floating') {
        // throw if floating IP doesn't exist
        const floatingIp = lookup.floatingIp({
          project: project.id,
          floatingIp: ip.floating_ip,
        })
        if (floatingIp.instance_id) {
          throw 'floating IP cannot be attached to one instance while still attached to another'
        }
      } else {
        // just make sure we can get one. technically this will only throw
        // if there are no ranges in the pool or if the pool doesn't exist,
        // which aren't quite as good as checking that there are actually IPs
        // available, but they are good things to check
        // Ephemeral IPs must use unicast pools
        const pool = resolvePoolSelector(ip.pool_selector, 'unicast', project.silo_id)
        getIpFromPool(pool)

        // Validate that external IP version matches NIC's IP stack
        // Based on Omicron validation in nexus/db-queries/src/db/datastore/external_ip.rs:544-661
        const ipVersion = pool.ip_version
        if (ipVersion === 'v4' && !hasIpv4Nic) {
          throw invalidRequest(
            `The ephemeral external IP is an IPv4 address, but the instance with ID ${body.name} does not have a primary network interface with a VPC-private IPv4 address. Add a VPC-private IPv4 address to the interface, or attach a different IP address`
          )
        }
        if (ipVersion === 'v6' && !hasIpv6Nic) {
          throw invalidRequest(
            `The ephemeral external IP is an IPv6 address, but the instance with ID ${body.name} does not have a primary network interface with a VPC-private IPv6 address. Add a VPC-private IPv6 address to the interface, or attach a different IP address`
          )
        }
      }
    })

    //////////////////////////////////////////////////////////////////////////
    // DB WRITES START HERE
    //
    // We don't have transactions or sagas, so we need to make sure we do all
    // our validation and throw any errors about bad input before we make any
    // changes to the DB that would have to be undone on failure.
    //////////////////////////////////////////////////////////////////////////

    for (const diskParams of allDisks) {
      if (diskParams.type === 'create') {
        const { size, name, description, disk_backend } = diskParams
        const diskSource =
          disk_backend.type === 'distributed' ? disk_backend.disk_source : null
        const read_only = match(diskSource)
          .with({ type: 'image', read_only: true }, () => true)
          .with({ type: 'snapshot', read_only: true }, () => true)
          .otherwise(() => false)
        const newDisk: Json<Api.Disk> = {
          id: crypto.randomUUID(),
          name,
          description,
          size,
          project_id: project.id,
          state: { state: 'attached', instance: instanceId },
          device_path: '/mnt/disk',
          block_size: getBlockSize(disk_backend),
          disk_type: disk_backend.type,
          read_only,
          ...getTimestamps(),
        }
        db.disks.push(newDisk)
      } else {
        const disk = lookup.disk({ ...query, disk: diskParams.name })
        disk.state = { state: 'attached', instance: instanceId }
      }
    }

    // at this point, the boot disk has been created, so just retrieve it again
    const bootDiskId = body.boot_disk?.name
      ? lookup.disk({ disk: body.boot_disk.name, project: project.id }).id
      : undefined

    // just use the first VPC in the project and first subnet in the VPC. bit of
    // a hack but not very important
    const anyVpc = db.vpcs.find((v) => v.project_id === project.id)
    const anySubnet = db.vpcSubnets.find((s) => s.vpc_id === anyVpc?.id)
    const niType = body.network_interfaces?.type
    if (
      (niType === 'default_ipv4' ||
        niType === 'default_ipv6' ||
        niType === 'default_dual_stack') &&
      anyVpc &&
      anySubnet
    ) {
      db.networkInterfaces.push({
        id: crypto.randomUUID(),
        description: 'The default network interface',
        instance_id: instanceId,
        primary: true,
        mac: '00:00:00:00:00:00',
        ip_stack:
          niType === 'default_dual_stack'
            ? {
                type: 'dual_stack',
                value: {
                  v4: { ip: '127.0.0.1', transit_ips: [] },
                  v6: { ip: '::1', transit_ips: [] },
                },
              }
            : niType === 'default_ipv6'
              ? { type: 'v6', value: { ip: '::1', transit_ips: [] } }
              : { type: 'v4', value: { ip: '127.0.0.1', transit_ips: [] } },
        name: 'default',
        vpc_id: anyVpc.id,
        subnet_id: anySubnet.id,
        ...getTimestamps(),
      })
    } else if (body.network_interfaces?.type === 'create') {
      body.network_interfaces.params.forEach(
        ({ name, description, ip_config, subnet_name, vpc_name }, i) => {
          db.networkInterfaces.push({
            id: crypto.randomUUID(),
            name,
            description,
            instance_id: instanceId,
            primary: i === 0,
            mac: '00:00:00:00:00:00',
            ip_stack: ip_config
              ? resolveIpStack(ip_config)
              : {
                  type: 'v4',
                  value: { ip: '127.0.0.1', transit_ips: [] },
                },
            vpc_id: lookup.vpc({ ...query, vpc: vpc_name }).id,
            subnet_id: lookup.vpcSubnet({ ...query, vpc: vpc_name, subnet: subnet_name })
              .id,
            ...getTimestamps(),
          })
        }
      )
    }

    // actually set up IPs. looks very similar to validation step but this time
    // we are writing to the DB
    body.external_ips?.forEach((ip) => {
      if (ip.type === 'floating') {
        const floatingIp = lookup.floatingIp({
          project: project.id,
          floatingIp: ip.floating_ip,
        })
        // we've already validated that the IP isn't attached
        floatingIp.instance_id = instanceId
      } else if (ip.type === 'ephemeral') {
        // Ephemeral IPs must use unicast pools
        const pool = resolvePoolSelector(ip.pool_selector, 'unicast', project.silo_id)
        const firstAvailableAddress = getIpFromPool(pool)

        db.ephemeralIps.push({
          instance_id: instanceId,
          external_ip: {
            ip: firstAvailableAddress,
            ip_pool_id: pool.id,
            kind: 'ephemeral',
          },
        })
      }
    })

    const newInstance: Json<Api.Instance> = {
      id: instanceId,
      project_id: project.id,
      ...R.pick(body, ['name', 'description', 'hostname', 'memory', 'ncpus']),
      ...getTimestamps(),
      run_state: 'creating',
      time_run_state_updated: new Date().toISOString(),
      boot_disk_id: bootDiskId,
      auto_restart_enabled: true,
      enable_jumbo_frames: body.enable_jumbo_frames ?? false,
      stop_timeout_seconds: body.stop_timeout_seconds ?? 0,
      virtual_platform: body.virtual_platform ?? 'generic_v0_latest',
    }

    if (body.start) {
      setTimeout(() => {
        newInstance.run_state = 'starting'
      }, 1500)

      setTimeout(() => {
        newInstance.run_state = 'running'
      }, 4000)
    }

    db.instances.push(newInstance)

    return json(newInstance, { status: 201 })
  },
  instanceView: ({ path, query }) => lookup.instance({ ...path, ...query }),
  instanceUpdate({ path, query, body }) {
    const instance = lookup.instance({ ...path, ...query })

    if (instance.name === 'instance-update-error') {
      throw 'Cannot update instance'
    }

    if (body.memory % GiB !== 0) throw 'Memory must be a multiple of 1 GiB'

    const resize = body.ncpus !== instance.ncpus || body.memory !== instance.memory
    if (resize && !instanceCan.resize({ runState: instance.run_state })) {
      const states = instanceCan.resize.states
      throw `Instance can only be resized if ${commaSeries(states, 'or')}`
    }

    // always present on the body, always set them
    instance.ncpus = body.ncpus
    instance.memory = body.memory
    instance.stop_timeout_seconds = body.stop_timeout_seconds
    instance.virtual_platform = body.virtual_platform

    const rejectSetBootDisk = `Boot disk can only be changed if instance is ${commaSeries(instanceCan.updateBootDisk.states, 'or')}`

    if (body.boot_disk) {
      // Only include project if it's a name, otherwise lookup will error.
      // This will 404 if the disk doesn't exist, which I think is right.
      const disk = lookup.disk({
        disk: body.boot_disk,
        project: isUuid(body.boot_disk) ? undefined : query.project,
      })

      // blow up if we're trying to change the boot disk but instance isn't stopped
      if (
        disk.id !== instance.boot_disk_id &&
        !instanceCan.updateBootDisk({ runState: instance.run_state })
      ) {
        throw rejectSetBootDisk
      }

      const isAttached =
        disk.state.state === 'attached' && disk.state.instance === instance.id
      if (!(diskCan.setAsBootDisk(disk) && isAttached)) {
        throw 'Boot disk must be attached to the instance'
      }

      instance.boot_disk_id = disk.id
    } else {
      // we're clearing the boot disk!

      // if we already have a boot disk, the request is trying to unset it, so blow
      // up if that's not allowed
      if (
        instance.boot_disk_id &&
        !instanceCan.updateBootDisk({ runState: instance.run_state })
      ) {
        throw rejectSetBootDisk
      }
      instance.boot_disk_id = undefined
    }

    // AUTO RESTART

    // null is meaningful: it unsets the value
    instance.auto_restart_policy = body.auto_restart_policy
    instance.cpu_platform = body.cpu_platform

    // required on the body, so always set it (effective on next restart in nexus)
    instance.enable_jumbo_frames = body.enable_jumbo_frames

    // We depart here from nexus in that nexus does both of the following
    // calculations at view time (when converting model to view). We can't
    // do that/don't need because our mock DB stores and returns the view
    // representation directly.

    // https://github.com/oxidecomputer/omicron/blob/0c6ab099e/nexus/db-queries/src/db/datastore/instance.rs#L228-L239
    instance.auto_restart_enabled = match(instance.auto_restart_policy)
      .with(null, () => true)
      .with('best_effort', () => true)
      .with('never', () => false)
      .exhaustive()

    // Nexus has something slightly more complicated because it's possible the
    // default cooldown of one hour can be overridden at the instance level, but
    // that is currently only used in tests, so we should assume all instances
    // have the default of 1 hour. It's worth noting this may never come into
    // effect unless we deliberately set time_last_auto_restarted on a mock
    // instance because the mock API has no ability to actually auto-restart
    // an instance.
    // https://github.com/oxidecomputer/omicron/blob/0c6ab099e/nexus/db-queries/src/db/datastore/instance.rs#L206-L226
    instance.auto_restart_cooldown_expiration = instance.time_last_auto_restarted
      ? addHours(instance.time_last_auto_restarted, 1).toISOString()
      : undefined

    return instance
  },
  instanceDelete({ path, query }) {
    const instance = lookup.instance({ ...path, ...query })
    db.instances = db.instances.filter((i) => i.id !== instance.id)
    // delete instance from any affinity / anti-affinity groups with it as a member
    db.affinityGroupMemberLists = db.affinityGroupMemberLists.filter(
      (member) => member.affinity_group_member.id !== instance.id
    )
    db.antiAffinityGroupMemberLists = db.antiAffinityGroupMemberLists.filter(
      (member) => member.anti_affinity_group_member.id !== instance.id
    )
    return 204
  },
  instanceDiskList({ path, query }) {
    const instance = lookup.instance({ ...path, ...query })
    // TODO: Should disk instance state be `instance_id` instead of `instance`?
    const disks = db.disks.filter(
      (d) => 'instance' in d.state && d.state.instance === instance.id
    )
    return paginated(query, disks)
  },
  instanceDiskAttach({ body, path, query: projectParams }) {
    const instance = lookup.instance({ ...path, ...projectParams })
    if (instance.run_state !== 'stopped') {
      throw 'Cannot attach disk to instance that is not stopped'
    }
    const attachedDisks = db.disks.filter(
      (d) => 'instance' in d.state && d.state.instance === instance.id
    )
    if (attachedDisks.length >= MAX_DISKS_PER_INSTANCE) {
      throw `Cannot attach more than ${MAX_DISKS_PER_INSTANCE} disks to an instance`
    }
    const disk = lookup.disk({ ...projectParams, disk: body.disk })
    disk.state = {
      state: 'attached',
      instance: instance.id,
    }
    return disk
  },
  instanceDiskDetach({ body, path, query: projectParams }) {
    const instance = lookup.instance({ ...path, ...projectParams })
    if (!instanceCan.detachDisk({ runState: instance.run_state })) {
      const states = commaSeries(instanceCan.detachDisk.states, 'or')
      throw `Can only detach disk from instance that is ${states}`
    }
    const disk = lookup.disk({
      disk: body.disk,
      // use instance project ID because project may not be specified in params
      project: isUuid(body.disk) ? undefined : instance.project_id,
    })
    if (!diskCan.detach(disk)) {
      const states = commaSeries(diskCan.detach.states, 'or')
      throw `Can only detach disk that is ${states}`
    }
    disk.state = { state: 'detached' }
    return disk
  },
  instanceEphemeralIpAttach({ path, query: projectParams, body }) {
    const instance = lookup.instance({ ...path, ...projectParams })
    const instanceProject = lookup.project(projectParams)
    // Ephemeral IPs must use unicast pools
    const pool = resolvePoolSelector(body.pool_selector, 'unicast', instanceProject.silo_id)

    // Sentinel: see ipPoolEphemeralAttachFail in ../ip-pool.ts
    if (pool.name === 'attach-fail') throw 'Cannot attach ephemeral IP'

    const ip = getIpFromPool(pool)

    // Validate that external IP version matches primary NIC's IP stack
    // https://github.com/oxidecomputer/omicron/blob/558f89e/nexus/db-queries/src/db/datastore/external_ip.rs#L673-L687
    const nics = db.networkInterfaces.filter((n) => n.instance_id === instance.id)
    const primaryNic = nics.find((n) => n.primary)

    if (!primaryNic) {
      throw invalidRequest(`Instance ${instance.name} has no primary network interface`)
    }

    const ipVersion = pool.ip_version
    const stackType = primaryNic.ip_stack.type

    if (ipVersion === 'v4' && stackType !== 'v4' && stackType !== 'dual_stack') {
      throw invalidRequest(
        `The ephemeral external IP is an IPv4 address, but the instance with ID ${instance.name} does not have a primary network interface with a VPC-private IPv4 address. Add a VPC-private IPv4 address to the interface, or attach a different IP address`
      )
    }

    if (ipVersion === 'v6' && stackType !== 'v6' && stackType !== 'dual_stack') {
      throw invalidRequest(
        `The ephemeral external IP is an IPv6 address, but the instance with ID ${instance.name} does not have a primary network interface with a VPC-private IPv6 address. Add a VPC-private IPv6 address to the interface, or attach a different IP address`
      )
    }

    const externalIp = { ip, ip_pool_id: pool.id, kind: 'ephemeral' as const }
    db.ephemeralIps.push({
      instance_id: instance.id,
      external_ip: externalIp,
    })

    return externalIp
  },
  instanceEphemeralIpDetach({ path, query }) {
    // When an instance has both IPv4 and IPv6 ephemeral IPs attached, Omicron
    // requires an explicit `ipVersion` query param to disambiguate which to
    // detach.
    // https://github.com/oxidecomputer/omicron/blob/558f89e/nexus/types/src/external_api/params.rs#L267-L277
    // https://github.com/oxidecomputer/omicron/blob/558f89e/nexus/src/app/sagas/instance_ip_detach.rs#L75-L99
    // https://github.com/oxidecomputer/omicron/blob/558f89e/nexus/src/external_api/http_entrypoints.rs#L4913-L4939
    const { ipVersion, ...instanceQuery } = query
    const instance = lookup.instance({ ...path, ...instanceQuery })

    const attachedIps = db.ephemeralIps.filter((eip) => eip.instance_id === instance.id)
    if (attachedIps.length === 0) {
      throw notFoundErr(`ephemeral IP for instance ${instance.name}`)
    }

    const versionOf = (ip: string) => (ip.includes(':') ? 'v6' : 'v4')
    const attachedVersions = new Set(
      attachedIps.map((eip) => versionOf(eip.external_ip.ip))
    )

    if (attachedVersions.size > 1 && !ipVersion) {
      throw invalidRequest(
        `Instance ${instance.name} has both IPv4 and IPv6 ephemeral IPs; ipVersion is required to detach one`
      )
    }

    const ip =
      ipVersion === undefined
        ? attachedIps[0]
        : attachedIps.find((eip) => versionOf(eip.external_ip.ip) === ipVersion)

    if (!ip) throw notFoundErr(`ephemeral IP (${ipVersion}) for instance ${instance.name}`)

    db.ephemeralIps = db.ephemeralIps.filter((eip) => eip !== ip)
    return 204
  },
  instanceExternalIpList({ path, query }) {
    const instance = lookup.instance({ ...path, ...query })

    const ephemeralIps = db.ephemeralIps
      .filter((eip) => eip.instance_id === instance.id)
      .map((eip) => eip.external_ip)

    const snatIps = db.snatIps
      .filter((sip) => sip.instance_id === instance.id)
      .map((sip) => sip.external_ip)

    // floating IPs are missing their `kind` field in the DB so we add it
    const floatingIps = db.floatingIps
      .filter((f) => f.instance_id === instance.id)
      .map((f) => ({ kind: 'floating' as const, ...f }))

    // endpoint is not paginated. or rather, it's fake paginated
    return { items: [...ephemeralIps, ...snatIps, ...floatingIps] }
  },
  instanceExternalSubnetList({ path, query }) {
    const instance = lookup.instance({ ...path, ...query })
    const items = db.externalSubnets.filter((s) => s.instance_id === instance.id)
    return { items, next_page: null }
  },
  instanceNetworkInterfaceList({ query }) {
    const instance = lookup.instance(query)
    const nics = db.networkInterfaces.filter((n) => n.instance_id === instance.id)
    return paginated(query, nics)
  },
  instanceNetworkInterfaceCreate({ body, query }) {
    const instance = lookup.instance(query)
    const nicsForInstance = db.networkInterfaces.filter(
      (n) => n.instance_id === instance.id
    )
    errIfExists(nicsForInstance, { name: body.name })

    const { name, description, subnet_name, vpc_name, ip_config } = body

    const vpc = lookup.vpc({ ...query, vpc: vpc_name })
    const subnet = lookup.vpcSubnet({ ...query, vpc: vpc_name, subnet: subnet_name })

    const newNic: Json<Api.InstanceNetworkInterface> = {
      id: crypto.randomUUID(),
      // matches API logic: https://github.com/oxidecomputer/omicron/blob/ae22982/nexus/src/db/queries/network_interface.rs#L982-L1015
      primary: nicsForInstance.length === 0,
      instance_id: instance.id,
      name,
      description,
      ip_stack: ip_config
        ? resolveIpStack(ip_config, '123.45.68.8', 'fd12:3456::')
        : // Default is dual-stack with auto-assigned IPs
          {
            type: 'dual_stack',
            value: {
              v4: { ip: '123.45.68.8', transit_ips: [] },
              v6: { ip: 'fd12:3456::', transit_ips: [] },
            },
          },
      vpc_id: vpc.id,
      subnet_id: subnet.id,
      mac: '',
      ...getTimestamps(),
    }
    db.networkInterfaces.push(newNic)

    return newNic
  },
  instanceNetworkInterfaceView: ({ path, query }) =>
    lookup.networkInterface({ ...path, ...query }),
  instanceNetworkInterfaceUpdate({ body, path, query }) {
    const nic = lookup.networkInterface({ ...path, ...query })

    if (body.name) {
      nic.name = body.name
    }
    updateDesc(nic, body)

    // We used to error here if body.primary was false and nic.primary was true
    // on the grounds that you can't unset the primary interface. But this turns
    // out not to match the real API, which ignores primary: false.
    // https://github.com/oxidecomputer/omicron/blob/61ad056c/nexus/db-queries/src/db/datastore/network_interface.rs?plain=1#L804-L808

    if (typeof body.primary === 'boolean' && body.primary && !nic.primary) {
      db.networkInterfaces
        .filter((n) => n.instance_id === nic.instance_id)
        .forEach((n) => {
          n.primary = false
        })
      nic.primary = !!body.primary
    }

    if (body.transit_ips) {
      if (nic.ip_stack.type === 'dual_stack') {
        // Parse and separate IPv4 and IPv6 transit IPs using proper IP parsing
        // This matches how the real API routes IpNet[] to the appropriate stacks
        const [v6TransitIps, v4TransitIps] = R.partition(body.transit_ips, (ipNet) => {
          const parsed = parseIpNet(ipNet)
          return parsed.type === 'v6'
        })
        nic.ip_stack.value.v4.transit_ips = v4TransitIps
        nic.ip_stack.value.v6.transit_ips = v6TransitIps
      } else {
        nic.ip_stack.value.transit_ips = body.transit_ips
      }
    }

    return nic
  },
  instanceNetworkInterfaceDelete({ path, query }) {
    const nic = lookup.networkInterface({ ...path, ...query })
    db.networkInterfaces = db.networkInterfaces.filter((n) => n.id !== nic.id)
    return 204
  },
  instanceReboot({ path, query }) {
    const instance = lookup.instance({ ...path, ...query })
    instance.run_state = 'rebooting'

    // same timing as instanceStop, guarded so a stale 10s timer can't clobber
    // a later state change after a forced reboot finishes early
    const powerButton = instance.stop_timeout_seconds > 0 && !query.force
    setTimeout(
      () => {
        if (instance.run_state === 'rebooting') instance.run_state = 'running'
      },
      powerButton ? 10_000 : 3000
    )

    return json(instance, { status: 202 })
  },
  instanceStart({ path, query }) {
    const instance = lookup.instance({ ...path, ...query })
    instance.run_state = 'starting'

    setTimeout(() => {
      instance.run_state = 'running'
    }, 3000)

    return json(instance, { status: 202 })
  },
  instanceStop({ path, query }) {
    const instance = lookup.instance({ ...path, ...query })
    instance.run_state = 'stopping'

    // a power button shutdown waits on the guest, so it takes longer. a forced
    // stop cuts it short, so guard against the slow timer firing after the
    // instance has already stopped and maybe started again
    const powerButton = instance.stop_timeout_seconds > 0 && !query.force
    setTimeout(
      () => {
        if (instance.run_state === 'stopping') instance.run_state = 'stopped'
      },
      powerButton ? 10_000 : 3000
    )

    return json(instance, { status: 202 })
  },
  systemIpPoolList: ({ query, cookies }) => {
    requireFleetViewer(cookies)
    const pools = query.assignment
      ? db.ipPools.filter((pool) => pool.assignment === query.assignment)
      : db.ipPools
    return paginated(query, pools)
  },
  systemIpPoolUtilizationView({ path, cookies }) {
    requireFleetViewer(cookies)
    // note: a given pool is either all IPv4 or all IPv6, but the logic is the
    // same. we do everything in bigints and then convert to float at the end,
    // like the API

    const pool = lookup.ipPool(path)

    const allocatedIps = R.pipe(
      [
        ...db.floatingIps.filter((fip) => fip.ip_pool_id === pool.id).map((fip) => fip.ip),
        ...db.ephemeralIps
          .filter((eip) => eip.external_ip.ip_pool_id === pool.id)
          .map((eip) => eip.external_ip.ip),
        ...db.snatIps
          .filter((sip) => sip.external_ip.ip_pool_id === pool.id)
          .map((sip) => sip.external_ip.ip),
      ],
      // Dedupe by IP address since multiple instances can share the same SNAT
      // IP with different port ranges
      R.unique(),
      R.length()
    )

    const ranges = db.ipPoolRanges
      .filter((r) => r.ip_pool_id === pool.id)
      .map((r) => r.range)
    // ipRangeLen returns a bigint, so R.sum will too unless the array is empty,
    // in which case it returns 0. So the fallback is for that case.
    const exactCapacity = R.sum(ranges.map(ipRangeLen)) || 0n
    // always going to be small but also make it a bigint so we can subtract
    const exactRemaining = exactCapacity - BigInt(allocatedIps)

    return {
      capacity: Number(exactCapacity),
      remaining: Number(exactRemaining),
    }
  },
  siloIpPoolList({ path, query, cookies }) {
    requireFleetViewer(cookies)
    const pools = lookup.siloIpPools(path)
    return paginated(query, pools)
  },
  ipPoolList({ query, cookies }) {
    const user = currentUser(cookies)
    const pools = lookup.siloIpPools({ silo: user.silo_id })
    return paginated(query, pools)
  },
  ipPoolView: ({ path: { pool }, cookies }) => {
    const user = currentUser(cookies)
    return lookup.siloIpPool({ pool, silo: user.silo_id })
  },
  systemIpPoolView: ({ path, cookies }) => {
    requireFleetViewer(cookies)
    return lookup.ipPool(path)
  },
  systemIpPoolSiloList({ path, cookies /*query*/ }) {
    requireFleetViewer(cookies)
    // TODO: paginated wants an id field, but this is a join table, so it  has a
    // composite pk
    // return paginated(query, db.ipPoolResources)

    const pool = lookup.ipPool(path)
    const assocs = db.ipPoolSilos.filter((ipr) => ipr.ip_pool_id === pool.id)
    return { items: assocs }
  },
  systemIpPoolSiloLink({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.ipPool(path)
    const silo_id = lookup.silo({ silo: body.silo }).id

    // Re-linking the same (pool, silo) pair hits the ip_pool_resource PK
    // (ip_pool_id, resource_type, resource_id); linking as default when the silo
    // already has a default for this IP version and pool type hits the partial
    // unique index one_default_ip_pool_per_resource_type_version. The IP pool
    // API does not inspect the constraint name, so both conflicts surface as the
    // same 400 ObjectAlreadyExists.
    // https://github.com/oxidecomputer/omicron/blob/13937a1/nexus/db-queries/src/db/datastore/ip_pool.rs#L1127-L1141
    // https://github.com/oxidecomputer/omicron/blob/13937a1/schema/crdb/dbinit.sql#L2402-L2412
    const alreadyLinked = db.ipPoolSilos.some(
      (ips) => ips.ip_pool_id === pool.id && ips.silo_id === silo_id
    )
    const defaultConflict =
      body.is_default &&
      db.ipPoolSilos.some((ips) => {
        if (ips.silo_id !== silo_id || !ips.is_default) return false
        const other = db.ipPools.find((p) => p.id === ips.ip_pool_id)
        return (
          other &&
          other.ip_version === pool.ip_version &&
          other.pool_type === pool.pool_type
        )
      })
    if (alreadyLinked || defaultConflict) {
      throw alreadyExistsErr(
        `already exists: ip_pool_resource "ip_pool_id: ${pool.id}, resource_id: ${silo_id}, resource_type: Silo"`
      )
    }

    const assoc = {
      ip_pool_id: pool.id,
      silo_id,
      is_default: body.is_default,
    }
    db.ipPoolSilos.push(assoc)

    return json(assoc, { status: 201 })
  },
  systemIpPoolSiloUnlink({ path, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.ipPool(path)
    const silo = lookup.silo(path)

    // ignore is_default when deleting, it's not part of the pk
    db.ipPoolSilos = db.ipPoolSilos.filter(
      (ips) => !(ips.ip_pool_id === pool.id && ips.silo_id === silo.id)
    )

    return 204
  },
  systemIpPoolSiloUpdate: ({ path, body, cookies }) => {
    requireFleetAdmin(cookies)
    const ipPoolSilo = lookup.ipPoolSiloLink(path)

    // if we're setting default, we need to set is_default false on the existing default
    // for the same IP version and pool type (a silo can have separate defaults for v4/v6)
    if (body.is_default) {
      const silo = lookup.silo(path)
      const currentPool = lookup.ipPool({ pool: ipPoolSilo.ip_pool_id })

      // Find existing default with same version and type
      const existingDefault = db.ipPoolSilos.find((ips) => {
        if (ips.silo_id !== silo.id || !ips.is_default) return false
        const pool = db.ipPools.find((p) => p.id === ips.ip_pool_id)
        return (
          pool &&
          pool.ip_version === currentPool.ip_version &&
          pool.pool_type === currentPool.pool_type
        )
      })

      if (existingDefault) {
        existingDefault.is_default = false
      }
    }

    ipPoolSilo.is_default = body.is_default

    return ipPoolSilo
  },
  systemIpPoolRangeList({ path, query, cookies }) {
    requireFleetViewer(cookies)
    const pool = lookup.ipPool(path)
    const ranges = db.ipPoolRanges.filter((r) => r.ip_pool_id === pool.id)
    return paginated(query, ranges)
  },
  systemIpPoolRangeAdd({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.ipPool(path)

    // TODO: reject IPv6 ranges to match API behavior, but designate a special
    // address that will let us bypass that to test IPv6 handling

    const newRange: Json<Api.IpPoolRange> = {
      id: crypto.randomUUID(),
      ip_pool_id: pool.id,
      range: body,
      time_created: new Date().toISOString(),
    }

    // TODO: validate that it doesn't overlap with existing ranges
    db.ipPoolRanges.push(newRange)

    return json(newRange, { status: 201 })
  },
  systemIpPoolRangeRemove({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.ipPool(path)

    // TODO: use ips in range helpers to refuse to remove a range with IPs
    // outstanding

    const idsToDelete = db.ipPoolRanges
      .filter(
        (r) =>
          r.ip_pool_id === pool.id &&
          r.range.first === body.first &&
          r.range.last === body.last
      )
      .map((r) => r.id)

    // if nothing in the DB matches, 404
    if (idsToDelete.length === 0) throw notFoundErr(`IP range ${body.first}-${body.last}`)

    db.ipPoolRanges = db.ipPoolRanges.filter((r) => !idsToDelete.includes(r.id))

    return 204
  },
  systemIpPoolCreate({ body, cookies }) {
    requireFleetAdmin(cookies)
    errIfExists(db.ipPools, { name: body.name }, 'IP pool')

    const newPool: Json<Api.IpPool> = {
      id: crypto.randomUUID(),
      description: body.description,
      name: body.name,
      // It might not be possible to hit this fallback because the zod
      // validator we use to parse this has default('v4') on it. But it also
      // has `optional()` on it, which means the types think it can still be
      // undefined.
      // See https://zod.dev/v4/changelog?id=defaults-applied-within-optional-fields#defaults-applied-within-optional-fields
      ip_version: body.ip_version || 'v4',
      pool_type: body.pool_type || 'unicast',
      assignment: body.assignment || 'silos',
      ...getTimestamps(),
    }
    db.ipPools.push(newPool)

    return json(newPool, { status: 201 })
  },
  systemIpPoolDelete({ path, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.ipPool(path)

    if (db.ipPoolRanges.some((r) => r.ip_pool_id === pool.id)) {
      throw 'IP pool cannot be deleted while it contains IP ranges'
    }

    // delete pools and silo links
    db.ipPools = db.ipPools.filter((p) => p.id !== pool.id)
    db.ipPoolSilos = db.ipPoolSilos.filter((s) => s.ip_pool_id !== pool.id)

    return 204
  },
  systemIpPoolUpdate({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.ipPool(path)

    if (body.name) {
      // only check for existing name if it's being changed
      if (body.name !== pool.name) {
        errIfExists(db.ipPools, { name: body.name })
      }
      pool.name = body.name
    }

    updateDesc(pool, body)

    return pool
  },
  projectPolicyView({ path }) {
    const project = lookup.project(path)

    const role_assignments = db.roleAssignments
      .filter((r) => r.resource_type === 'project' && r.resource_id === project.id)
      .map((r) => R.pick(r, ['identity_id', 'identity_type', 'role_name']))

    return { role_assignments }
  },
  projectPolicyUpdate({ body, path }) {
    const project = lookup.project(path)

    const newAssignments = body.role_assignments.map((r) => ({
      resource_type: 'project' as const,
      resource_id: project.id,
      ...R.pick(r, ['identity_id', 'identity_type', 'role_name']),
    }))

    const unrelatedAssignments = db.roleAssignments.filter(
      (r) => !(r.resource_type === 'project' && r.resource_id === project.id)
    )

    db.roleAssignments = [...unrelatedAssignments, ...newAssignments]

    // TODO: Is this the right thing to return?
    return body
  },
  snapshotList(params) {
    const project = lookup.project(params.query)
    const snapshots = db.snapshots.filter((i) => i.project_id === project.id)
    return paginated(params.query, snapshots)
  },
  snapshotCreate({ body, query }) {
    const project = lookup.project(query)

    if (body.disk === 'disk-snapshot-error') {
      throw 'Cannot snapshot disk'
    }

    errIfExists(db.snapshots, { name: body.name, project_id: project.id })

    const disk = lookup.disk({ ...query, disk: body.disk })
    if (!diskCan.snapshot(disk)) {
      if (disk.read_only) throw "Read-only disks don't support snapshots"
      throw match(disk.disk_type)
        .with('distributed', () => 'Cannot snapshot disk in state ' + disk.state.state)
        .with('local', () => "Local disks don't support snapshots")
        .exhaustive()
    }

    const newSnapshot: Json<Api.Snapshot> = {
      id: crypto.randomUUID(),
      ...body,
      ...getTimestamps(),
      state: 'ready',
      project_id: project.id,
      disk_id: disk.id,
      size: disk.size,
    }
    db.snapshots.push(newSnapshot)

    return json(newSnapshot, { status: 201 })
  },
  snapshotView: ({ path, query }) => lookup.snapshot({ ...path, ...query }),
  snapshotDelete({ path, query }) {
    if (path.snapshot === 'delete-500') return 500

    const snapshot = lookup.snapshot({ ...path, ...query })
    db.snapshots = db.snapshots.filter((s) => s.id !== snapshot.id)
    return 204
  },
  utilizationView() {
    const { allocated: capacity, provisioned } = utilizationForSilo(defaultSilo)
    return { capacity, provisioned }
  },
  siloUtilizationView({ path }) {
    const silo = lookup.silo(path)
    return utilizationForSilo(silo)
  },
  siloUtilizationList({ query }) {
    const { items: silos, next_page } = paginated(query, db.silos)
    return {
      items: silos.map(utilizationForSilo),
      next_page,
    }
  },
  vpcList({ query }) {
    const project = lookup.project(query)
    const vpcs = db.vpcs.filter((v) => v.project_id === project.id)
    return paginated(query, vpcs)
  },
  vpcCreate({ body, query, cookies }) {
    const project = lookup.project(query)
    requireRole(cookies, 'project', project.id, 'collaborator')
    errIfExists(db.vpcs, { name: body.name, project_id: project.id })

    const newVpc = createVpc(project.id, body)
    return json(newVpc, { status: 201 })
  },
  vpcView: ({ path, query }) => lookup.vpc({ ...path, ...query }),
  vpcUpdate({ body, path, query }) {
    const vpc = lookup.vpc({ ...path, ...query })

    if (body.name) {
      vpc.name = body.name
    }

    updateDesc(vpc, body)

    if (body.dns_name) {
      vpc.dns_name = body.dns_name
    }
    return vpc
  },
  vpcDelete({ path, query }) {
    const vpc = lookup.vpc({ ...path, ...query })

    db.vpcs = db.vpcs.filter((v) => v.id !== vpc.id)
    db.vpcSubnets = db.vpcSubnets.filter((s) => s.vpc_id !== vpc.id)
    db.vpcFirewallRules = db.vpcFirewallRules.filter((r) => r.vpc_id !== vpc.id)

    return 204
  },
  vpcFirewallRulesView({ query }) {
    const vpc = lookup.vpc(query)
    const rules = db.vpcFirewallRules.filter((r) => r.vpc_id === vpc.id)

    return { rules: R.sortBy(rules, (r) => r.name) }
  },
  vpcFirewallRulesUpdate({ body, query }) {
    const vpc = lookup.vpc(query)

    const rules = (body.rules ?? []).map((rule) => ({
      vpc_id: vpc.id,
      id: crypto.randomUUID(),
      ...rule,
      ...getTimestamps(),
    }))

    // replace existing rules for this VPC with the new ones
    db.vpcFirewallRules = [
      ...db.vpcFirewallRules.filter((r) => r.vpc_id !== vpc.id),
      ...rules,
    ]

    return { rules: R.sortBy(rules, (r) => r.name) }
  },
  internetGatewayList({ query }) {
    const vpc = lookup.vpc(query)
    const gateways = db.internetGateways.filter((g) => g.vpc_id === vpc.id)
    return paginated(query, gateways)
  },
  internetGatewayView: ({ path, query }) => lookup.internetGateway({ ...path, ...query }),
  internetGatewayCreate({ body, query }) {
    const vpc = lookup.vpc(query)
    errIfExists(db.internetGateways, { vpc_id: vpc.id, name: body.name })

    const newGateway: Json<Api.InternetGateway> = {
      id: crypto.randomUUID(),
      vpc_id: vpc.id,
      ...body,
      ...getTimestamps(),
    }
    db.internetGateways.push(newGateway)
    return json(newGateway, { status: 201 })
  },
  internetGatewayDelete({ path, query }) {
    const gateway = lookup.internetGateway({ ...path, ...query })

    const hasPools = db.internetGatewayIpPools.some(
      (p) => p.internet_gateway_id === gateway.id
    )
    const hasAddresses = db.internetGatewayIpAddresses.some(
      (a) => a.internet_gateway_id === gateway.id
    )
    // without cascade, deletion fails if any IP pools or addresses are
    // attached. Omicron checks pools first, so a gateway with both attached
    // gets the pools message.
    // https://github.com/oxidecomputer/omicron/blob/99249b4/nexus/db-queries/src/db/datastore/vpc.rs#L1645-L1711
    if (!query.cascade && (hasPools || hasAddresses)) {
      const attached = hasPools ? 'Ip pools' : 'Ip addresses'
      throw invalidRequest(
        `${attached} referencing this gateway exist. To perform a cascading delete set the cascade option`
      )
    }

    db.internetGateways = db.internetGateways.filter((g) => g.id !== gateway.id)
    db.internetGatewayIpPools = db.internetGatewayIpPools.filter(
      (p) => p.internet_gateway_id !== gateway.id
    )
    db.internetGatewayIpAddresses = db.internetGatewayIpAddresses.filter(
      (a) => a.internet_gateway_id !== gateway.id
    )
    // only cascade deletes routes targeting the gateway (scoped to the VPC's
    // routers); a plain delete leaves them dangling
    // https://github.com/oxidecomputer/omicron/blob/99249b4/nexus/db-queries/src/db/datastore/vpc.rs#L1713-L1791
    if (query.cascade) {
      const routerIds = new Set(
        db.vpcRouters.filter((r) => r.vpc_id === gateway.vpc_id).map((r) => r.id)
      )
      db.vpcRouterRoutes = db.vpcRouterRoutes.filter(
        (r) =>
          !(
            routerIds.has(r.vpc_router_id) &&
            r.target.type === 'internet_gateway' &&
            r.target.value === gateway.name
          )
      )
    }
    return 204
  },
  internetGatewayIpPoolCreate({ body, query }) {
    const gateway = lookup.internetGateway(query)
    const ipPool = lookup.ipPool({ pool: body.ip_pool })

    const newGatewayIpPool: Json<Api.InternetGatewayIpPool> = {
      id: crypto.randomUUID(),
      internet_gateway_id: gateway.id,
      ip_pool_id: ipPool.id,
      name: body.name,
      description: body.description,
      ...getTimestamps(),
    }
    db.internetGatewayIpPools.push(newGatewayIpPool)
    return json(newGatewayIpPool, { status: 201 })
  },
  internetGatewayIpPoolDelete({ path, query }) {
    const pool = lookup.internetGatewayIpPool({ ...path, ...query })
    // without cascade, detach fails if routes target the parent gateway and an
    // instance in the VPC has an external IP from the pool being detached.
    // Cascade skips the check; it does not delete the routes.
    // https://github.com/oxidecomputer/omicron/blob/99249b4/nexus/db-queries/src/db/datastore/vpc.rs#L2009-L2109
    if (!query.cascade) {
      const gateway = lookupById(db.internetGateways, pool.internet_gateway_id)
      if (routesTargetGateway(gateway)) {
        const ranges = db.ipPoolRanges
          .filter((r) => r.ip_pool_id === pool.ip_pool_id)
          .map((r) => r.range)
        const dependent = vpcInstanceExternalIps(gateway.vpc_id).some((ip) =>
          ipInAnyRange(ip, ranges)
        )
        if (dependent) {
          throw invalidRequest(
            'VPC routes dependent on this IP pool. To perform a cascading delete set the cascade option'
          )
        }
      }
    }
    db.internetGatewayIpPools = db.internetGatewayIpPools.filter((p) => p.id !== pool.id)
    return 204
  },
  internetGatewayIpAddressCreate({ body, query }) {
    const gateway = lookup.internetGateway(query)
    // a gateway can have at most one IP address attached: the unique index is
    // on internet_gateway_id alone
    // https://github.com/oxidecomputer/omicron/blob/99249b4/schema/crdb/dbinit.sql#L2314-L2317
    if (db.internetGatewayIpAddresses.some((a) => a.internet_gateway_id === gateway.id)) {
      throw alreadyExistsErr(`already exists: internet-gateway-ip-address "${body.name}"`)
    }

    const newGatewayIpAddress: Json<Api.InternetGatewayIpAddress> = {
      id: crypto.randomUUID(),
      internet_gateway_id: gateway.id,
      ...body,
      ...getTimestamps(),
    }
    db.internetGatewayIpAddresses.push(newGatewayIpAddress)
    return json(newGatewayIpAddress, { status: 201 })
  },
  internetGatewayIpAddressDelete({ path, query }) {
    const address = lookup.internetGatewayIpAddress({ ...path, ...query })
    // same dependency check as pool detach, but against this exact address.
    // The error message says "IP pool" even here, matching Omicron.
    // https://github.com/oxidecomputer/omicron/blob/99249b4/nexus/db-queries/src/db/datastore/vpc.rs#L2174-L2253
    if (!query.cascade) {
      const gateway = lookupById(db.internetGateways, address.internet_gateway_id)
      if (routesTargetGateway(gateway)) {
        const dependent = vpcInstanceExternalIps(gateway.vpc_id).some(
          (ip) => ip === address.address
        )
        if (dependent) {
          throw invalidRequest(
            'VPC routes dependent on this IP pool. To perform a cascading delete set the cascade option'
          )
        }
      }
    }
    db.internetGatewayIpAddresses = db.internetGatewayIpAddresses.filter(
      (a) => a.id !== address.id
    )
    return 204
  },
  internetGatewayIpPoolList({ query }) {
    const gateway = lookup.internetGateway(query)
    const pools = db.internetGatewayIpPools.filter(
      (p) => p.internet_gateway_id === gateway.id
    )
    return paginated(query, pools)
  },
  internetGatewayIpAddressList({ query }) {
    const gateway = lookup.internetGateway(query)
    const addresses = db.internetGatewayIpAddresses.filter(
      (a) => a.internet_gateway_id === gateway.id
    )
    return paginated(query, addresses)
  },
  vpcRouterList({ query }) {
    const vpc = lookup.vpc(query)
    const routers = db.vpcRouters.filter((r) => r.vpc_id === vpc.id)
    return paginated(query, routers)
  },
  vpcRouterCreate({ body, query }) {
    const vpc = lookup.vpc(query)
    errIfExists(db.vpcRouters, { vpc_id: vpc.id, name: body.name })

    const newRouter: Json<Api.VpcRouter> = {
      id: crypto.randomUUID(),
      vpc_id: vpc.id,
      kind: 'custom',
      ...body,
      ...getTimestamps(),
    }
    db.vpcRouters.push(newRouter)
    return json(newRouter, { status: 201 })
  },
  vpcRouterView: ({ path, query }) => lookup.vpcRouter({ ...path, ...query }),
  vpcRouterUpdate({ body, path, query }) {
    const router = lookup.vpcRouter({ ...path, ...query })
    if (body.name) {
      // Error if changing the router name and that router name already exists
      if (body.name !== router.name) {
        errIfExists(db.vpcRouters, {
          vpc_id: router.vpc_id,
          name: body.name,
        })
      }
      router.name = body.name
    }
    updateDesc(router, body)
    return router
  },
  vpcRouterDelete({ path, query }) {
    const router = lookup.vpcRouter({ ...path, ...query })
    db.vpcRouters = db.vpcRouters.filter((r) => r.id !== router.id)
    return 204
  },
  vpcRouterRouteList: ({ query }) => {
    const { project, router, vpc } = query
    const vpcRouter = lookup.vpcRouter({ project, router, vpc })
    const routes = db.vpcRouterRoutes.filter((r) => r.vpc_router_id === vpcRouter.id)
    return paginated(query, routes)
  },
  vpcRouterRouteCreate({ body, query }) {
    const vpcRouter = lookup.vpcRouter(query)
    errIfExists(db.vpcRouterRoutes, { vpc_router_id: vpcRouter.id, name: body.name })
    const newRoute: Json<Api.RouterRoute> = {
      id: crypto.randomUUID(),
      vpc_router_id: vpcRouter.id,
      kind: 'custom',
      ...body,
      ...getTimestamps(),
    }
    db.vpcRouterRoutes.push(newRoute)
    return json(newRoute, { status: 201 })
  },
  vpcRouterRouteView: ({ path, query }) => lookup.vpcRouterRoute({ ...path, ...query }),
  vpcRouterRouteUpdate({ body, path, query }) {
    const route = lookup.vpcRouterRoute({ ...path, ...query })
    if (body.name) {
      // Error if changing the route name and that route name already exists
      if (body.name !== route.name) {
        errIfExists(db.vpcRouterRoutes, {
          vpc_router_id: route.vpc_router_id,
          name: body.name,
        })
      }
      route.name = body.name
    }
    updateDesc(route, body)
    if (body.destination) {
      route.destination = body.destination
    }
    if (body.target) {
      route.target = body.target
    }
    return route
  },
  vpcRouterRouteDelete: ({ path, query }) => {
    const route = lookup.vpcRouterRoute({ ...path, ...query })
    db.vpcRouterRoutes = db.vpcRouterRoutes.filter((r) => r.id !== route.id)
    return 204
  },
  vpcSubnetList({ query }) {
    const vpc = lookup.vpc(query)
    const subnets = db.vpcSubnets.filter((s) => s.vpc_id === vpc.id)
    return paginated(query, subnets)
  },

  vpcSubnetCreate({ body, query }) {
    const vpc = lookup.vpc(query)
    errIfExists(db.vpcSubnets, { vpc_id: vpc.id, name: body.name })

    // TODO: Create a route for the subnet in the default router
    const newSubnet: Json<Api.VpcSubnet> = {
      id: crypto.randomUUID(),
      vpc_id: vpc.id,
      name: body.name,
      description: body.description,
      ipv4_block: body.ipv4_block,
      custom_router_id: body.custom_router,
      // required in subnet create but not in update, so we need a fallback.
      // API says "A random `/64` block will be assigned if one is not
      // provided." Our fallback is not random, but it should be good enough.
      ipv6_block: body.ipv6_block || 'fd2d:4569:88b1::/64',
      ...getTimestamps(),
    }
    db.vpcSubnets.push(newSubnet)
    return json(newSubnet, { status: 201 })
  },
  vpcSubnetView: ({ path, query }) => lookup.vpcSubnet({ ...path, ...query }),
  vpcSubnetUpdate({ body, path, query }) {
    const subnet = lookup.vpcSubnet({ ...path, ...query })

    if (body.name) {
      subnet.name = body.name
    }
    updateDesc(subnet, body)

    // match the API's arguably undesirable behavior -- key
    // not present and value of null are treated the same
    subnet.custom_router_id = body.custom_router

    return subnet
  },
  vpcSubnetDelete({ path, query }) {
    const subnet = lookup.vpcSubnet({ ...path, ...query })
    db.vpcSubnets = db.vpcSubnets.filter((s) => s.id !== subnet.id)

    return 204
  },
  vpcSubnetListNetworkInterfaces({ path, query }) {
    const subnet = lookup.vpcSubnet({ ...path, ...query })
    const nics = db.networkInterfaces.filter((n) => n.subnet_id === subnet.id)
    return paginated(query, nics)
  },
  sledPhysicalDiskList({ path, query, cookies }) {
    requireFleetViewer(cookies)
    const sled = lookup.sled(path)
    const disks = db.physicalDisks.filter((n) => n.sled_id === sled.id)
    return paginated(query, disks)
  },
  physicalDiskList({ query, cookies }) {
    requireFleetViewer(cookies)
    return paginated(query, db.physicalDisks)
  },
  policyView() {
    // assume we're in the default silo
    const siloId = defaultSilo.id
    const role_assignments = db.roleAssignments
      .filter((r) => r.resource_type === 'silo' && r.resource_id === siloId)
      .map((r) => R.pick(r, ['identity_id', 'identity_type', 'role_name']))

    return { role_assignments }
  },
  policyUpdate({ body }) {
    const siloId = defaultSilo.id
    const newAssignments = body.role_assignments.map((r) => ({
      resource_type: 'silo' as const,
      resource_id: siloId,
      ...R.pick(r, ['identity_id', 'identity_type', 'role_name']),
    }))

    const unrelatedAssignments = db.roleAssignments.filter(
      (r) => !(r.resource_type === 'silo' && r.resource_id === siloId)
    )

    db.roleAssignments = [...unrelatedAssignments, ...newAssignments]

    return body
  },
  // assume every silo has a settings entry in both of these
  authSettingsUpdate({ body }) {
    const settings = db.siloSettings.find((s) => s.silo_id === defaultSilo.id)!
    settings.device_token_max_ttl_seconds = body.device_token_max_ttl_seconds
    settings.agreement_text = body.agreement_text
    return settings
  },
  authSettingsView() {
    return db.siloSettings.find((s) => s.silo_id === defaultSilo.id)!
  },
  rackList: ({ query, cookies }) => {
    requireFleetViewer(cookies)
    return paginated(query, db.racks)
  },
  currentUserView({ cookies }) {
    const user = currentUser(cookies)
    const silo = db.silos.find((s) => s.id === user.silo_id)
    return {
      ...user,
      silo_name: silo?.name ?? 'unknown',
      fleet_viewer: userHasRole(user, 'fleet', FLEET_ID, 'viewer'),
      silo_admin: userHasRole(user, 'silo', user.silo_id, 'admin'),
    }
  },
  currentUserGroups({ cookies }) {
    const user = currentUser(cookies)
    const memberships = db.groupMemberships.filter((gm) => gm.userId === user.id)
    const groupIds = new Set(memberships.map((gm) => gm.groupId))
    const groups = db.userGroups.filter((g) => groupIds.has(g.id))
    return { items: groups }
  },
  currentUserSshKeyList({ query, cookies }) {
    const user = currentUser(cookies)
    const keys = db.sshKeys.filter((k) => k.silo_user_id === user.id)
    return paginated(query, keys)
  },
  currentUserSshKeyCreate({ body, cookies }) {
    const user = currentUser(cookies)
    errIfExists(db.sshKeys, { silo_user_id: user.id, name: body.name })

    const newSshKey: Json<Api.SshKey> = {
      id: crypto.randomUUID(),
      silo_user_id: user.id,
      ...body,
      ...getTimestamps(),
    }
    db.sshKeys.push(newSshKey)
    return json(newSshKey, { status: 201 })
  },
  currentUserSshKeyView: ({ path }) => lookup.sshKey(path),
  currentUserSshKeyDelete({ path }) {
    const sshKey = lookup.sshKey(path)
    db.sshKeys = db.sshKeys.filter((i) => i.id !== sshKey.id)
    return 204
  },
  currentUserAccessTokenDelete({ path }) {
    db.deviceTokens = db.deviceTokens.filter((token) => token.id !== path.tokenId)
    return 204
  },
  currentUserAccessTokenList: ({ query }) => paginated(query, db.deviceTokens),
  sledView({ path, cookies }) {
    requireFleetViewer(cookies)
    return lookup.sled(path)
  },
  sledList({ query, cookies }) {
    requireFleetViewer(cookies)
    return paginated(query, db.sleds)
  },
  sledInstanceList({ query, path, cookies }) {
    requireFleetViewer(cookies)
    const sled = lookupById(db.sleds, path.sledId)
    return paginated(
      query,
      db.instances.map((i) => {
        const project = lookupById(db.projects, i.project_id)
        return {
          ...R.pick(i, ['id', 'name', 'time_created', 'time_modified', 'memory', 'ncpus']),
          state: 'running',
          active_sled_id: sled.id,
          project_name: project.name,
          silo_name: defaultSilo.name,
        }
      })
    )
  },
  siloList({ query, cookies }) {
    requireFleetViewer(cookies)
    return paginated(query, db.silos)
  },
  siloCreate({ body: { quotas, tls_certificates, ...body }, cookies }) {
    requireFleetViewer(cookies)
    errIfExists(db.silos, { name: body.name })
    const newSilo: Json<Api.Silo> = {
      id: crypto.randomUUID(),
      ...getTimestamps(),
      ...body,
      // discoverable was removed from SiloCreate, but it's still on the Silo
      // view. Silo creation through the API hardcodes discoverable: true in
      // the DB model
      // https://github.com/oxidecomputer/omicron/blob/71f52a3/nexus/db-queries/src/db/datastore/silo.rs#L164
      discoverable: true,
      mapped_fleet_roles: body.mapped_fleet_roles || {},
    }
    db.silos.push(newSilo)
    db.siloQuotas.push({ silo_id: newSilo.id, ...quotas })
    db.siloProvisioned.push({ silo_id: newSilo.id, cpus: 0, memory: 0, storage: 0 })
    db.siloSettings.push({ silo_id: newSilo.id, device_token_max_ttl_seconds: null })
    for (const { key: _key, ...cert } of tls_certificates) {
      db.certificates.push({
        id: crypto.randomUUID(),
        ...getTimestamps(),
        ...cert,
        siloId: newSilo.id,
      })
    }
    return json(newSilo, { status: 201 })
  },
  siloView({ path, cookies }) {
    requireFleetViewer(cookies)
    return lookup.silo(path)
  },
  siloUserView({ path, query, cookies }) {
    requireFleetViewer(cookies)
    const silo = lookup.silo({ silo: query.silo })
    const user = db.users.find((u) => u.id === path.userId && u.silo_id === silo.id)
    if (!user) throw notFoundErr(`user '${path.userId}'`)
    return user
  },
  siloDelete({ path, cookies }) {
    requireFleetViewer(cookies)
    const silo = lookup.silo(path)
    db.silos = db.silos.filter((i) => i.id !== silo.id)
    db.ipPoolSilos = db.ipPoolSilos.filter((i) => i.silo_id !== silo.id)
    db.siloSettings = db.siloSettings.filter((i) => i.silo_id !== silo.id)
    return 204
  },
  siloIdentityProviderList({ query, cookies }) {
    requireFleetViewer(cookies)
    const silo = lookup.silo(query)
    const idps = db.identityProviders.filter(({ siloId }) => siloId === silo.id).map(toIdp)
    return { items: idps }
  },
  siloQuotasUpdate({ body, path, cookies }) {
    requireFleetCollab(cookies)
    const quotas = lookup.siloQuotas(path)

    if (body.cpus != null) quotas.cpus = body.cpus
    if (body.memory != null) quotas.memory = body.memory
    if (body.storage != null) quotas.storage = body.storage

    return quotas
  },
  siloQuotasView({ path, cookies }) {
    requireFleetViewer(cookies)
    return lookup.siloQuotas(path)
  },
  samlIdentityProviderCreate({ query, body, cookies }) {
    requireFleetViewer(cookies)
    const silo = lookup.silo(query)

    // this is a bit silly, but errIfExists doesn't handle nested keys like
    // provider.name, so to do the check we make a flatter object
    errIfExists(
      db.identityProviders.map(({ siloId, provider }) => ({ siloId, name: provider.name })),
      { siloId: silo.id, name: body.name }
    )

    // we just decode to string and store that, which is probably fine for local
    // dev, but note that the API decodes to bytes and passes that to
    // https://docs.rs/openssl/latest/openssl/x509/struct.X509.html#method.from_der
    // and that will error if can't be parsed that way
    let public_cert = body.signing_keypair?.public_cert
    public_cert = public_cert ? atob(public_cert) : undefined

    // we ignore the private key because it's not returned in the get response,
    // so you'll never see it again. But worth noting that in the real thing
    // it is parsed with this
    // https://docs.rs/openssl/latest/openssl/rsa/struct.Rsa.html#method.private_key_from_der

    const provider: Json<SamlIdentityProvider> = {
      id: crypto.randomUUID(),
      ...R.pick(body, [
        'name',
        'acs_url',
        'description',
        'idp_entity_id',
        'slo_url',
        'sp_client_id',
        'technical_contact_email',
        'group_attribute_name',
      ]),
      public_cert,
      ...getTimestamps(),
    }

    db.identityProviders.push({ type: 'saml', siloId: silo.id, provider })
    return provider
  },
  samlIdentityProviderView: ({ path, query }) => lookup.samlIdp({ ...path, ...query }),

  userList: ({ query }) => {
    // query.group is validated by generated code to be a UUID if present
    if (query.group) {
      const group = lookupById(db.userGroups, query.group) // 404 if doesn't exist
      const memberships = db.groupMemberships.filter((gm) => gm.groupId === group.id)
      const userIds = new Set(memberships.map((gm) => gm.userId))
      const users = db.users.filter((u) => userIds.has(u.id))
      return paginated(query, users)
    }

    return paginated(query, db.users)
  },

  supportBundleList({ query, cookies }) {
    requireFleetViewer(cookies)
    const bundles =
      query.sortBy === 'time_and_id_descending'
        ? R.sortBy(
            db.supportBundles,
            [(b) => b.time_created, 'desc'],
            [(b) => b.id, 'desc']
          )
        : db.supportBundles
    return paginated(query, bundles)
  },
  supportBundleView({ path, cookies }) {
    requireFleetViewer(cookies)
    return lookupById(db.supportBundles, path.bundleId)
  },
  supportBundleCreate({ body, cookies }) {
    requireFleetAdmin(cookies)

    // sentinel for testing the one-bundle-per-external-disk policy error
    // https://github.com/oxidecomputer/omicron/blob/99249b4/nexus/db-queries/src/db/datastore/support_bundle.rs#L47-L49
    if (body.user_comment === 'no space') {
      throw json(
        {
          error_code: 'InsufficientCapacity',
          message:
            "Insufficient capacity: Current policy limits support bundle creation to 'one per external disk', and no disks are available. You must delete old support bundles before new ones can be created",
        },
        { status: 507 }
      )
    }

    const newBundle: Json<Api.SupportBundleInfo> = {
      id: crypto.randomUUID(),
      reason_for_creation: 'Created by external API',
      state: 'collecting',
      time_created: new Date().toISOString(),
      user_comment: body.user_comment,
    }
    db.supportBundles.push(newBundle)

    // simulate collection finishing, with a sentinel to exercise failure
    setTimeout(() => {
      if (body.user_comment === 'fail collection') {
        newBundle.state = 'failed'
        newBundle.reason_for_failure = 'Bundle collection failed'
      } else {
        newBundle.state = 'active'
      }
    }, 3000)

    return json(newBundle, { status: 201 })
  },
  supportBundleUpdate({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const bundle = lookupById(db.supportBundles, path.bundleId)
    if (body.user_comment && utf8ByteLength(body.user_comment) > MAX_BUNDLE_COMMENT_BYTES) {
      throw invalidRequest(`User comment cannot exceed ${MAX_BUNDLE_COMMENT_BYTES} bytes`)
    }
    bundle.user_comment = body.user_comment
    return bundle
  },
  supportBundleDelete({ path, cookies }) {
    requireFleetAdmin(cookies)
    const bundle = lookupById(db.supportBundles, path.bundleId)

    // a failed bundle's storage is already reclaimed, so it's deleted
    // immediately. otherwise the bundle sits in state 'destroying' until a
    // background task frees its storage, which we simulate with a timeout
    if (bundle.state === 'failed') {
      db.supportBundles = db.supportBundles.filter((b) => b.id !== bundle.id)
    } else {
      bundle.state = 'destroying'
      setTimeout(() => {
        db.supportBundles = db.supportBundles.filter((b) => b.id !== bundle.id)
      }, 3000)
    }

    return 204
  },
  supportBundleDownload({ path, cookies }) {
    requireFleetViewer(cookies)
    const bundle = lookupById(db.supportBundles, path.bundleId)
    if (bundle.state !== 'active') {
      throw invalidRequest('Cannot download bundle in non-active state')
    }
    // end-of-central-directory record: the smallest valid (empty) zip
    const emptyZip = new Uint8Array(22)
    emptyZip.set([0x50, 0x4b, 0x05, 0x06])
    return new HttpResponse(emptyZip, { headers: { 'Content-Type': 'application/zip' } })
  },
  supportBundleHead({ path, cookies }) {
    requireFleetViewer(cookies)
    const bundle = lookupById(db.supportBundles, path.bundleId)
    if (bundle.state !== 'active') {
      throw invalidRequest('Cannot download bundle in non-active state')
    }
    return new HttpResponse(null, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Length': SUPPORT_BUNDLE_SIZE.toString(),
      },
    })
  },
  switchList: ({ query, cookies }) => {
    requireFleetViewer(cookies)
    return paginated(query, db.switches)
  },

  systemPolicyView({ cookies }) {
    requireFleetViewer(cookies)

    const role_assignments = db.roleAssignments
      .filter((r) => r.resource_type === 'fleet' && r.resource_id === FLEET_ID)
      .filter((r) => fleetRoles.some((role) => role === r.role_name))
      .map((r) => ({
        identity_id: r.identity_id,
        identity_type: r.identity_type,
        role_name: r.role_name as FleetRole,
      }))

    return { role_assignments }
  },
  systemPolicyUpdate({ body, cookies }) {
    requireFleetAdmin(cookies)

    const newAssignments = body.role_assignments
      .filter((r) => fleetRoles.some((role) => role === r.role_name))
      .map((r) => ({
        resource_type: 'fleet' as const,
        resource_id: FLEET_ID,
        ...R.pick(r, ['identity_id', 'identity_type', 'role_name']),
      }))

    const unrelatedAssignments = db.roleAssignments.filter(
      (r) => !(r.resource_type === 'fleet' && r.resource_id === FLEET_ID)
    )

    db.roleAssignments = [...unrelatedAssignments, ...newAssignments]

    return body
  },
  systemMetric(params) {
    requireFleetViewer(params.cookies)
    return handleMetrics(params)
  },
  async timeseriesQuery({ body, query }) {
    lookup.project(query) // 404 if project doesn't exist

    // We could try to do something analogous to what the API does, namely
    // adding on silo and project to the oxql query to make sure only allowed
    // data turns up, but since this endpoint is always called from within a
    // project and constructed with project IDs, this would be unlikely to catch
    // console bugs.
    // https://github.com/oxidecomputer/omicron/blob/cf38148d/nexus/src/app/metrics.rs#L154-L179

    // timeseries queries are slower than most other queries
    await delay(1000)
    const data = handleOxqlMetrics(body)

    // we use other-project to test certain response cases
    if (query.project === 'other-project') {
      // 1. return only one data point
      const points = data.tables[0].timeseries[0].points
      if (body.query.includes('state == "run"')) {
        points.timestamps = points.timestamps.slice(0, 2)
        points.values = points.values.slice(0, 2)
      } else if (body.query.includes('state == "emulation"')) {
        points.timestamps = points.timestamps.slice(0, 1)
        points.values = points.values.slice(0, 1)
      } else if (body.query.includes('state == "idle"')) {
        throw OXQL_GROUP_BY_ERROR
      }
    }

    return data
  },
  async systemTimeseriesQuery({ cookies, body }) {
    requireFleetViewer(cookies)
    // timeseries queries are slower than most other queries
    await delay(1000)
    return handleOxqlMetrics(body)
  },
  systemTimeseriesSchemaList({ cookies }) {
    requireFleetViewer(cookies)
    return { items: timeseriesSchemas }
  },
  siloMetric: handleMetrics,
  systemUpdateRepositoryList: ({ cookies }) => {
    requireFleetViewer(cookies)
    // we could sort based on the query params, but it's unnecessary as long as
    // default sort is what the console relies on

    // no real pagination because pagination helper works on IDs, and these are
    // paginated by version
    return {
      // sort by version descending
      items: R.sort(db.tufRepos, (a, b) =>
        semverRCompare(a.system_version, b.system_version)
      ),
    }
  },
  systemUpdateRepositoryUpload: ({ query, cookies }) => {
    requireFleetCollab(cookies)
    const { fileName } = query

    // TODO: imitate API error messages more closely
    if (!fileName.endsWith('.zip')) {
      throw 'Must be a .zip file'
    }

    // Generate a simple hash based on the file name for mock purposes
    const hash = fileName
      .split('')
      .reduce((acc, char) => ((acc << 5) - acc + char.charCodeAt(0)) | 0, 0)
      .toString(16)

    // Check if repo with this hash already exists
    const existingRepo = db.tufRepos.find((r) => r.hash === hash)

    if (existingRepo) {
      return json(
        { repo: existingRepo, status: 'already_exists' as const },
        { status: 200 }
      )
    }

    // Extract version from filename (e.g., "rack-1.2.0.zip" -> "1.2.0")
    const versionMatch = fileName.match(/(\d+\.\d+\.\d+)/)
    const systemVersion = versionMatch ? versionMatch[1] : '0.0.0'

    const newRepo: Json<Api.TufRepo> = {
      system_version: systemVersion,
      file_name: fileName,
      hash,
      time_created: new Date().toISOString(),
    }

    db.tufRepos.push(newRepo)

    return json({ repo: newRepo, status: 'inserted' as const }, { status: 201 })
  },
  systemUpdateStatus: ({ cookies }) => {
    requireFleetViewer(cookies)
    const flags = mockFlags(cookies)
    let notes = db.updateStatus.notes
    if (flags.plannerError) notes = plannerErrorNotes
    if (flags.updateIdle) notes = idleNotes
    return {
      ...db.updateStatus,
      notes,
      contact_support: db.updateStatus.contact_support || flags.contactSupport,
    }
  },
  targetReleaseUpdate: ({ body, cookies }) => {
    requireFleetAdmin(cookies)

    if (db.updateStatus.target_release) {
      const currentVersion = db.updateStatus.target_release.version
      const newVersion = body.system_version
      // new version must be greater than or equal to current version
      if (semverLessThan(newVersion, currentVersion)) {
        throw `Requested target release (${newVersion}) must not be older than current target release (${currentVersion}).`
      }
    }

    db.updateStatus.target_release = {
      version: body.system_version,
      time_requested: new Date().toISOString(),
    }
    db.updateStatus.time_last_step_planned = new Date().toISOString()

    return 204
  },
  affinityGroupList: ({ query }) => {
    const project = lookup.project({ ...query })
    const affinityGroups = db.affinityGroups.filter((i) => i.project_id === project.id)
    return paginated(query, affinityGroups)
  },
  affinityGroupView: ({ path, query }) => lookup.affinityGroup({ ...path, ...query }),
  affinityGroupMemberList: ({ path, query }) => {
    const affinityGroup = lookup.affinityGroup({ ...path, ...query })
    const members: Json<AffinityGroupMember>[] = db.affinityGroupMemberLists
      .filter((i) => i.affinity_group_id === affinityGroup.id)
      .map((i) => {
        const { id, name, run_state } = lookup.instance({
          instance: i.affinity_group_member.id,
        })
        return { type: 'instance', value: { id, name, run_state } }
      })
    return { items: members }
  },
  antiAffinityGroupCreate(params) {
    const project = lookup.project(params.query)
    errIfExists(db.antiAffinityGroups, { name: params.body.name, project_id: project.id })

    const newAntiAffinityGroup: Json<Api.AntiAffinityGroup> = {
      id: crypto.randomUUID(),
      project_id: project.id,
      ...params.body,
      ...getTimestamps(),
    }
    db.antiAffinityGroups.push(newAntiAffinityGroup)

    return json(newAntiAffinityGroup, { status: 201 })
  },
  antiAffinityGroupUpdate({ body, path, query }) {
    const antiAffinityGroup = lookup.antiAffinityGroup({ ...path, ...query })
    if (body.name) {
      // Error if changing the group name and that group name already exists
      if (body.name !== antiAffinityGroup.name) {
        errIfExists(db.antiAffinityGroups, {
          project_id: antiAffinityGroup.project_id,
          name: body.name,
        })
      }
      antiAffinityGroup.name = body.name
    }
    updateDesc(antiAffinityGroup, body)
    return antiAffinityGroup
  },
  antiAffinityGroupList: ({ query }) => {
    const project = lookup.project({ ...query })
    const antiAffinityGroups = db.antiAffinityGroups.filter(
      (i) => i.project_id === project.id
    )
    return paginated(query, antiAffinityGroups)
  },
  antiAffinityGroupView: ({ path, query }) =>
    lookup.antiAffinityGroup({ ...path, ...query }),
  antiAffinityGroupDelete: ({ path, query }) => {
    const group = lookup.antiAffinityGroup({ ...path, ...query })
    db.antiAffinityGroups = db.antiAffinityGroups.filter((i) => i.id !== group.id)
    return 204
  },
  antiAffinityGroupMemberList: ({ path, query }) => {
    const antiAffinityGroup = lookup.antiAffinityGroup({ ...path, ...query })
    const members: Json<AntiAffinityGroupMember>[] = db.antiAffinityGroupMemberLists
      .filter((i) => i.anti_affinity_group_id === antiAffinityGroup.id)
      .map((i) => {
        const { id, name, run_state } = lookup.instance({
          instance: i.anti_affinity_group_member.id,
        })
        return { type: 'instance', value: { id, name, run_state } }
      })
    return { items: members }
  },
  antiAffinityGroupMemberInstanceAdd({ path, query }) {
    const project = lookup.project({ ...query })
    const instance = lookup.instance({ ...query, instance: path.instance })
    const antiAffinityGroup = lookup.antiAffinityGroup({
      project: project.id,
      antiAffinityGroup: path.antiAffinityGroup,
    })
    const alreadyThere = db.antiAffinityGroupMemberLists.some(
      (i) =>
        i.anti_affinity_group_id === antiAffinityGroup.id &&
        i.anti_affinity_group_member.id === instance.id
    )
    if (alreadyThere) {
      throw 'Instance already in anti-affinity group'
    }
    const newMember: Json<Api.AntiAffinityGroupMember> = {
      type: 'instance',
      value: {
        id: instance.id,
        name: instance.name,
        run_state: instance.run_state,
      },
    }
    db.antiAffinityGroupMemberLists.push({
      anti_affinity_group_id: antiAffinityGroup.id,
      anti_affinity_group_member: { type: 'instance', id: instance.id },
    })
    return json(newMember, { status: 201 })
  },
  antiAffinityGroupMemberInstanceDelete: ({ path, query }) => {
    const project = lookup.project({ ...query })
    const instance = lookup.instance({ ...query, instance: path.instance })
    const antiAffinityGroup = lookup.antiAffinityGroup({
      project: project.id,
      antiAffinityGroup: path.antiAffinityGroup,
    })
    db.antiAffinityGroupMemberLists = db.antiAffinityGroupMemberLists.filter(
      (i) =>
        i.anti_affinity_group_id !== antiAffinityGroup.id ||
        i.anti_affinity_group_member.id !== instance.id
    )
    return 204
  },
  instanceAntiAffinityGroupList: ({ path, query }) => {
    const instance = lookup.instance({ ...path, ...query })
    const antiAffinityGroups = db.antiAffinityGroups.filter((group) =>
      db.antiAffinityGroupMemberLists.some(
        (member) =>
          member.anti_affinity_group_id === group.id &&
          member.anti_affinity_group_member.id === instance.id
      )
    )
    return paginated(query, antiAffinityGroups)
  },
  instanceAffinityGroupList: ({ path, query }) => {
    const instance = lookup.instance({ ...path, ...query })
    const affinityGroups = db.affinityGroups.filter((group) =>
      db.affinityGroupMemberLists.some(
        (member) =>
          member.affinity_group_id === group.id &&
          member.affinity_group_member.id === instance.id
      )
    )
    return paginated(query, affinityGroups)
  },
  alertList: ({ query, cookies }) => {
    requireFleetViewer(cookies)
    const { startTime, endTime, alertClass } = query
    let final = db.alerts.filter((d) => d.class !== 'probe')

    if (startTime)
      final = final.filter((alert) => new Date(alert.time_created) >= startTime)
    if (endTime) final = final.filter((alert) => new Date(alert.time_created) <= endTime)
    if (alertClass) {
      // Nexus parses the param as a subscription, which 400s on probe,
      // malformed values, and unrecognized exact classes
      // https://github.com/oxidecomputer/omicron/blob/7e18e52/nexus/db-model/src/alert_subscription.rs#L62-L98
      if (alertClass === 'probe')
        throw invalidRequest(
          `unsupported value for "alert_class": the 'probe' alert class is a synthetic alert used only for webhook liveness probes, and is not included in alert lists and cannot be subscribed to`
        )
      const matcher = subscriptionRegex(alertClass)
      if (
        !matcher ||
        (!isGlobPattern(alertClass) && !alertClasses.some((c) => c.name === alertClass))
      ) {
        throw invalidRequest(`'${alertClass}' is not a valid alert class`)
      }
      // a well-formed glob matching no classes is a 404
      // https://github.com/oxidecomputer/omicron/blob/7e18e52/nexus/db-queries/src/db/datastore/alert.rs#L261-L272
      if (!alertClasses.filter(isSubscribableClass).some((c) => matcher.test(c.name))) {
        throw notFoundErr(
          `alert class glob '${alertClass}' does not match any existing alert classes`
        )
      }

      final = final.filter((alert) => matcher.test(alert.class))
    }

    final = match(query.sortBy)
      .with(undefined, () => final)
      .with('time_and_id_descending', () =>
        R.reverse(R.sortBy(final, ({ time_created, id }) => `${time_created}|${id}`))
      )
      .with('time_and_id_ascending', () =>
        R.sortBy(final, ({ time_created, id }) => `${time_created}|${id}`)
      )
      .exhaustive()

    return paginated(query, final)
  },
  alertView({ path, cookies }) {
    requireFleetViewer(cookies)
    return lookupById(db.alerts, path.alertId)
  },
  auditLogList: ({ query, cookies }) => {
    requireFleetViewer(cookies)

    // same semantics as Nexus: start_time <= time_completed < end_time
    // https://github.com/oxidecomputer/omicron/blob/17e6fee/nexus/db-queries/src/db/datastore/audit_log.rs
    const { startTime, endTime } = query
    let filteredLogs = db.auditLog
    if (startTime) {
      filteredLogs = filteredLogs.filter((log) => new Date(log.time_completed) >= startTime)
    }
    if (endTime) {
      filteredLogs = filteredLogs.filter((log) => new Date(log.time_completed) < endTime)
    }

    return paginated(query, filteredLogs)
  },

  // https://github.com/oxidecomputer/omicron/blob/2cd516a/nexus/auth/src/authz/omicron.polar#L235-L245
  // https://github.com/oxidecomputer/omicron/blob/2cd516a/nexus/auth/src/authz/omicron.polar#L665-L676
  siloCertificateList({ query, cookies }) {
    const silo = lookup.silo({ silo: query.silo })
    requireFleetRoleOrSiloAdmin(cookies, 'viewer', silo.id)
    const certs = db.certificates
      .filter((c) => c.siloId === silo.id)
      .map(({ siloId: _siloId, ...cert }) => cert)
    return paginated(query, certs)
  },
  siloCertificateCreate({ query, body, cookies }) {
    const silo = lookup.silo({ silo: query.silo })
    requireFleetRoleOrSiloAdmin(cookies, 'admin', silo.id)
    errIfExists(
      db.certificates.filter((c) => c.siloId === silo.id),
      { name: body.name },
      'certificate'
    )
    const { key: _key, ...rest } = body
    const newCert: Json<Api.Certificate> = {
      id: crypto.randomUUID(),
      ...getTimestamps(),
      ...rest,
    }
    db.certificates.push({ ...newCert, siloId: silo.id })
    return json(newCert, { status: 201 })
  },
  siloCertificateView({ path, query, cookies }) {
    const { siloId, ...cert } = lookup.siloCertificate({ ...path, ...query })
    requireFleetRoleOrSiloAdmin(cookies, 'viewer', siloId)
    return cert
  },
  siloCertificateDelete({ path, query, cookies }) {
    const cert = lookup.siloCertificate({ ...path, ...query })
    requireFleetRoleOrSiloAdmin(cookies, 'admin', cert.siloId)
    // https://github.com/oxidecomputer/omicron/blob/8ec9af4/nexus/db-queries/src/db/datastore/certificate.rs#L146-L180
    const remaining = db.certificates.filter((c) => c.id !== cert.id)
    if (!remaining.some((c) => c.siloId === cert.siloId && c.service === cert.service)) {
      throw invalidRequest(
        'cannot delete the last certificate for a silo; create another certificate first'
      )
    }
    db.certificates = remaining
    return 204
  },
  // SCIM token endpoints
  scimTokenList({ query, cookies }) {
    const silo = lookup.silo({ silo: query.silo })
    requireFleetRoleOrSiloAdmin(cookies, 'admin', silo.id)
    // Filter by silo and strip out the siloId before returning
    const tokens = db.scimTokens
      .filter((t) => t.siloId === silo.id)
      .map(({ siloId: _siloId, ...token }) => token)
    return tokens
  },
  scimTokenCreate({ query, cookies }) {
    const silo = lookup.silo({ silo: query.silo })
    requireFleetRoleOrSiloAdmin(cookies, 'admin', silo.id)

    const newToken: Json<Api.ScimClientBearerTokenValue> = {
      id: crypto.randomUUID(),
      bearer_token: `oxide-scim-${randomHex(40)}`,
      time_created: new Date().toISOString(),
    }

    // Store without the bearer_token but with siloId for filtering
    const { bearer_token: _bearerToken, ...tokenWithoutBearer } = newToken
    db.scimTokens.push({ ...tokenWithoutBearer, siloId: silo.id })

    return json(newToken, { status: 201 })
  },
  scimTokenView({ path, cookies }) {
    const token = lookupById(db.scimTokens, path.tokenId)
    requireFleetRoleOrSiloAdmin(cookies, 'admin', token.siloId)
    // Strip out siloId before returning
    const { siloId: _siloId, ...tokenResponse } = token
    return tokenResponse
  },
  scimTokenDelete({ path, cookies }) {
    const token = lookupById(db.scimTokens, path.tokenId)
    requireFleetRoleOrSiloAdmin(cookies, 'admin', token.siloId)
    db.scimTokens = db.scimTokens.filter((t) => t.id !== token.id)
    return 204
  },
  subnetPoolList({ query, cookies }) {
    const user = currentUser(cookies)
    const pools = lookup.siloSubnetPools({ silo: user.silo_id })
    return paginated(query, pools)
  },
  subnetPoolView: ({ path: { pool }, cookies }) => {
    const user = currentUser(cookies)
    return lookup.siloSubnetPool({ subnetPool: pool, silo: user.silo_id })
  },
  systemSubnetPoolList({ query, cookies }) {
    requireFleetViewer(cookies)
    // Return system-scoped pools (without is_default)
    const pools = db.subnetPools.map(({ is_default: _, ...p }) => p)
    return paginated(query, pools)
  },
  systemSubnetPoolView({ path, cookies }) {
    requireFleetViewer(cookies)
    return lookup.systemSubnetPool({ subnetPool: path.pool })
  },
  systemSubnetPoolCreate({ body, cookies }) {
    requireFleetAdmin(cookies)
    errIfExists(db.subnetPools, { name: body.name }, 'subnet pool')

    const newPool: Json<Api.SiloSubnetPool> = {
      id: crypto.randomUUID(),
      description: body.description,
      name: body.name,
      ip_version: body.ip_version,
      is_default: false,
      ...getTimestamps(),
    }
    db.subnetPools.push(newPool)

    const { is_default: _, ...systemPool } = newPool
    return json(systemPool, { status: 201 })
  },
  systemSubnetPoolUpdate({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })

    if (body.name) {
      if (body.name !== pool.name) {
        errIfExists(db.subnetPools, { name: body.name })
      }
      pool.name = body.name
    }

    updateDesc(pool, body)

    const { is_default: _, ...systemPool } = pool
    return systemPool
  },
  systemSubnetPoolDelete({ path, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })

    if (db.subnetPoolMembers.some((m) => m.subnet_pool_id === pool.id)) {
      throw 'Subnet pool cannot be deleted while it contains members'
    }

    db.subnetPools = db.subnetPools.filter((p) => p.id !== pool.id)
    db.subnetPoolSilos = db.subnetPoolSilos.filter((s) => s.subnet_pool_id !== pool.id)

    return 204
  },
  systemSubnetPoolMemberList({ path, query, cookies }) {
    requireFleetViewer(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })
    const members = db.subnetPoolMembers.filter((m) => m.subnet_pool_id === pool.id)
    return paginated(query, members)
  },
  systemSubnetPoolMemberAdd({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })

    const parsed = parseIpNet(body.subnet)
    if (parsed.type === 'error') {
      throw `Invalid subnet CIDR: ${parsed.message}`
    }
    if (parsed.type !== pool.ip_version) {
      throw `IP${parsed.type} subnet not allowed in IP${pool.ip_version} pool`
    }

    const maxBound = pool.ip_version === 'v4' ? 32 : 128
    const minPL = body.min_prefix_length ?? parsed.width
    const maxPL = body.max_prefix_length ?? maxBound

    if (minPL > maxPL) {
      throw 'min_prefix_length must be <= max_prefix_length'
    }
    if (minPL < parsed.width || maxPL < parsed.width) {
      throw `Prefix lengths must be >= subnet prefix length (${parsed.width})`
    }

    // reject overlapping members within the same pool
    const existing = db.subnetPoolMembers.filter((m) => m.subnet_pool_id === pool.id)
    for (const m of existing) {
      if (m.subnet === body.subnet) {
        throw `Overlapping member: ${body.subnet} already exists in pool`
      }
    }

    const newMember: Json<Api.SubnetPoolMember> = {
      id: crypto.randomUUID(),
      subnet_pool_id: pool.id,
      subnet: body.subnet,
      min_prefix_length: minPL,
      max_prefix_length: maxPL,
      time_created: new Date().toISOString(),
    }

    db.subnetPoolMembers.push(newMember)

    return json(newMember, { status: 201 })
  },
  systemSubnetPoolMemberRemove({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })

    const memberIdsToDelete = db.subnetPoolMembers
      .filter((m) => m.subnet_pool_id === pool.id && m.subnet === body.subnet)
      .map((m) => m.id)

    if (memberIdsToDelete.length === 0) throw notFoundErr(`subnet member ${body.subnet}`)

    const inUse = db.externalSubnets.some((s) =>
      memberIdsToDelete.includes(s.subnet_pool_member_id)
    )
    if (inUse) {
      throw 'Subnet pool member cannot be removed while subnets are allocated from it'
    }

    db.subnetPoolMembers = db.subnetPoolMembers.filter(
      (m) => !memberIdsToDelete.includes(m.id)
    )

    return 204
  },
  systemSubnetPoolSiloList({ path, cookies }) {
    requireFleetViewer(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })
    const assocs = db.subnetPoolSilos.filter((sps) => sps.subnet_pool_id === pool.id)
    return { items: assocs }
  },
  systemSubnetPoolSiloLink({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })
    const silo_id = lookup.silo({ silo: body.silo }).id

    // Re-linking the same (pool, silo) pair hits the subnet_pool_silo_link PK
    // (subnet_pool_id, silo_id) and 400s as ObjectAlreadyExists.
    // https://github.com/oxidecomputer/omicron/blob/13937a1/nexus/db-queries/src/db/datastore/external_subnet.rs#L316-L329
    // https://github.com/oxidecomputer/omicron/blob/13937a1/schema/crdb/dbinit.sql#L2807
    const alreadyLinked = db.subnetPoolSilos.some(
      (sps) => sps.subnet_pool_id === pool.id && sps.silo_id === silo_id
    )
    if (alreadyLinked) {
      throw alreadyExistsErr(
        `already exists: subnet_pool_silo_link "subnet_pool_id: ${pool.id}, silo_id: ${silo_id}"`
      )
    }

    // Linking as default when the silo already has a default for this IP version
    // hits the partial unique index single_default_per_silo. Unlike the IP pool
    // API, this case is detected by constraint name and returns a distinct 400
    // invalid_request with a message pointing the caller at the link-then-promote
    // workflow.
    // https://github.com/oxidecomputer/omicron/blob/13937a1/nexus/db-queries/src/db/datastore/external_subnet.rs#L305-L315
    // https://github.com/oxidecomputer/omicron/blob/13937a1/schema/crdb/dbinit.sql#L2810-L2813
    if (body.is_default) {
      const defaultConflict = db.subnetPoolSilos.some((sps) => {
        if (sps.silo_id !== silo_id || !sps.is_default) return false
        const other = db.subnetPools.find((p) => p.id === sps.subnet_pool_id)
        return other && other.ip_version === pool.ip_version
      })
      if (defaultConflict) {
        throw invalidRequest(
          'Silo already has a default subnet pool for this IP version. Link the pool as non-default, then make it the default, which will demote the existing one.'
        )
      }
    }

    const assoc: Json<Api.SubnetPoolSiloLink> = {
      subnet_pool_id: pool.id,
      silo_id,
      is_default: body.is_default,
    }
    db.subnetPoolSilos.push(assoc)

    return json(assoc, { status: 201 })
  },
  systemSubnetPoolSiloUnlink({ path, cookies }) {
    requireFleetAdmin(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })
    const silo = lookup.silo(path)

    // Reject if any external subnets from this pool are in projects owned by this silo
    const siloProjectIds = new Set(
      db.projects.filter((p) => p.silo_id === silo.id).map((p) => p.id)
    )
    const hasAllocatedSubnets = db.externalSubnets.some(
      (s) => s.subnet_pool_id === pool.id && siloProjectIds.has(s.project_id)
    )
    if (hasAllocatedSubnets) {
      throw 'Cannot unlink silo: external subnets from this pool are still allocated in the silo'
    }

    db.subnetPoolSilos = db.subnetPoolSilos.filter(
      (sps) => !(sps.subnet_pool_id === pool.id && sps.silo_id === silo.id)
    )

    return 204
  },
  systemSubnetPoolSiloUpdate({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const link = lookup.subnetPoolSiloLink({ subnetPool: path.pool, ...path })

    // if setting default, clear existing default for same IP version
    if (body.is_default) {
      const silo = lookup.silo(path)
      const currentPool = lookup.subnetPool({ subnetPool: link.subnet_pool_id })

      const existingDefault = db.subnetPoolSilos.find((sps) => {
        if (sps.silo_id !== silo.id || !sps.is_default) return false
        const pool = db.subnetPools.find((p) => p.id === sps.subnet_pool_id)
        return pool && pool.ip_version === currentPool.ip_version
      })

      if (existingDefault) {
        existingDefault.is_default = false
      }
    }

    link.is_default = body.is_default

    return link
  },
  systemSubnetPoolUtilizationView({ path, cookies }) {
    requireFleetViewer(cookies)
    const pool = lookup.subnetPool({ subnetPool: path.pool })
    const bits = pool.ip_version === 'v4' ? 32 : 128

    // Unlike IP pool utilization (which uses bigint arithmetic because IP
    // ranges have arbitrary sizes), subnet sizes are always powers of 2, which
    // are exactly representable as f64 up to 2^1023. So Math.pow is exact for
    // each term and we don't need bigint intermediate arithmetic.
    const subnetSize = (cidr: string) => {
      const parsed = parseIpNet(cidr)
      // mock data is always valid, so this is just for the type narrowing
      if (parsed.type === 'error') return 0
      return Math.pow(2, bits - parsed.width)
    }

    const capacity = R.pipe(
      db.subnetPoolMembers,
      R.filter((m) => m.subnet_pool_id === pool.id),
      R.sumBy((m) => subnetSize(m.subnet))
    )
    const allocated = R.pipe(
      db.externalSubnets,
      R.filter((s) => s.subnet_pool_id === pool.id),
      R.sumBy((s) => subnetSize(s.subnet))
    )

    return { capacity, remaining: capacity - allocated }
  },
  siloSubnetPoolList({ path, query, cookies }) {
    requireFleetViewer(cookies)
    const pools = lookup.siloSubnetPools(path)
    return paginated(query, pools)
  },

  alertClassList({ query, cookies }) {
    requireFleetViewer(cookies)
    const filter = query.filter ? subscriptionRegex(query.filter) : null
    // can't use paginated() because alert classes have no ID
    return { items: alertClasses.filter((c) => !filter || filter.test(c.name)) }
  },
  alertReceiverList({ query, cookies }) {
    requireFleetViewer(cookies)
    return paginated(query, db.alertReceivers)
  },
  alertReceiverView({ path, cookies }) {
    requireFleetViewer(cookies)
    return lookup.alertReceiver(path)
  },
  alertReceiverDelete({ path, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = lookup.alertReceiver(path)
    db.alertReceivers = db.alertReceivers.filter((r) => r.id !== receiver.id)
    db.alertDeliveries = db.alertDeliveries.filter((d) => d.receiver_id !== receiver.id)
    return 204
  },
  alertDeliveryList({ path, query, cookies }) {
    requireFleetViewer(cookies)
    const receiver = lookup.alertReceiver(path)
    retryPendingDeliveries(receiver)
    // probe deliveries are stored like any other but never listed, matching
    // omicron, which only queries the alert and resend triggers here
    // https://github.com/oxidecomputer/omicron/blob/17e6fee/nexus/src/app/alert.rs#L355-L365
    let deliveries = db.alertDeliveries.filter(
      (d) => d.receiver_id === receiver.id && d.trigger !== 'probe'
    )
    // if any state filters are specified, only include deliveries in those states
    const states = [
      query.delivered && 'delivered',
      query.failed && 'failed',
      query.pending && 'pending',
    ].filter((s) => !!s)
    if (states.length > 0) {
      deliveries = deliveries.filter((d) => states.includes(d.state))
    }
    return paginated(query, deliveries)
  },
  alertReceiverProbe({ path, query, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = lookup.alertReceiver(path)
    const now = new Date().toISOString()
    // sentinel to let tests exercise the failure path
    const success = !receiver.kind.endpoint.includes('unreachable')
    const probe: Json<Api.AlertDelivery> = {
      id: crypto.randomUUID(),
      // all probes reference the singleton probe alert, mirroring omicron
      alert_id: PROBE_ALERT_ID,
      alert_class: 'probe',
      receiver_id: receiver.id,
      state: success ? 'delivered' : 'failed',
      trigger: 'probe',
      time_started: now,
      attempts: {
        webhook: [
          success
            ? {
                attempt: 1,
                result: 'succeeded',
                response: { status: 200, duration_ms: 123 },
                time_sent: now,
              }
            : { attempt: 1, result: 'failed_unreachable', response: null, time_sent: now },
        ],
      },
    }
    db.alertDeliveries.unshift(probe)

    // a successful probe with resend=true re-queues every alert that has not
    // yet been delivered successfully to this receiver
    let resendsStarted = null
    if (query.resend && success) {
      const alerts = resendableAlerts(receiver)
      for (const d of alerts) {
        db.alertDeliveries.unshift({
          id: crypto.randomUUID(),
          alert_id: d.alert_id,
          alert_class: d.alert_class,
          receiver_id: receiver.id,
          state: 'pending',
          trigger: 'resend',
          time_started: now,
          attempts: { webhook: [] },
        })
      }
      resendsStarted = alerts.length
    }
    return { probe, resends_started: resendsStarted }
  },
  alertReceiverSubscriptionAdd({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = lookup.alertReceiver(path)
    validateSubscription(body.subscription)
    if (!receiver.subscriptions.includes(body.subscription)) {
      receiver.subscriptions.push(body.subscription)
      receiver.time_modified = new Date().toISOString()
    }
    return json({ subscription: body.subscription }, { status: 201 })
  },
  alertReceiverSubscriptionRemove({ path, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = lookup.alertReceiver({ receiver: path.receiver })
    if (!receiver.subscriptions.includes(path.subscription)) {
      throw notFoundErr(`subscription '${path.subscription}'`)
    }
    receiver.subscriptions = receiver.subscriptions.filter((s) => s !== path.subscription)
    receiver.time_modified = new Date().toISOString()
    return 204
  },
  alertDeliveryResend({ path, query, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = lookup.alertReceiver({ receiver: query.receiver })
    const delivery = db.alertDeliveries.find(
      (d) => d.alert_id === path.alertId && d.receiver_id === receiver.id
    )
    if (!delivery) throw notFoundErr(`alert ${path.alertId}`)
    // the real API rejects resends of alerts the receiver is no longer subscribed to
    // https://github.com/oxidecomputer/omicron/blob/32615a35/nexus/src/app/alert.rs#L439-L449
    const subscribed = receiver.subscriptions.some((s) =>
      subscriptionRegex(s)?.test(delivery.alert_class)
    )
    if (!subscribed) {
      throw invalidRequest(
        `cannot resend alert: receiver is not subscribed to the '${delivery.alert_class}' alert class`
      )
    }
    const now = new Date().toISOString()
    const newDelivery: Json<Api.AlertDelivery> = {
      id: crypto.randomUUID(),
      alert_id: delivery.alert_id,
      alert_class: delivery.alert_class,
      receiver_id: receiver.id,
      state: 'pending',
      trigger: 'resend',
      time_started: now,
      attempts: { webhook: [] },
    }
    db.alertDeliveries.unshift(newDelivery)
    return json({ delivery_id: newDelivery.id }, { status: 201 })
  },
  webhookReceiverCreate({ body, cookies }) {
    requireFleetAdmin(cookies)
    errIfExists(db.alertReceivers, { name: body.name }, 'webhook receiver')
    for (const subscription of body.subscriptions || []) {
      validateSubscription(subscription)
    }

    const now = new Date().toISOString()
    const newReceiver: Json<Api.AlertReceiver> = {
      id: crypto.randomUUID(),
      name: body.name,
      description: body.description,
      kind: {
        kind: 'webhook',
        endpoint: body.endpoint,
        // secret values are write-only; only IDs are stored
        secrets: body.secrets.map(() => ({ id: crypto.randomUUID(), time_created: now })),
      },
      subscriptions: body.subscriptions || [],
      ...getTimestamps(),
    }
    db.alertReceivers.push(newReceiver)
    const { kind, ...rest } = newReceiver
    return json(
      { ...rest, endpoint: kind.endpoint, secrets: kind.secrets },
      { status: 201 }
    )
  },
  webhookReceiverUpdate({ path, body, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = lookup.alertReceiver(path)

    if (body.name && body.name !== receiver.name) {
      errIfExists(db.alertReceivers, { name: body.name })
      receiver.name = body.name
    }
    updateDesc(receiver, body)
    if (body.endpoint) {
      receiver.kind.endpoint = body.endpoint
    }
    receiver.time_modified = new Date().toISOString()
    return 204
  },
  webhookSecretsList({ query, cookies }) {
    requireFleetViewer(cookies)
    const receiver = lookup.alertReceiver({ receiver: query.receiver })
    return { secrets: receiver.kind.secrets }
  },
  webhookSecretsAdd({ query, body: _body, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = lookup.alertReceiver({ receiver: query.receiver })
    const secret: Json<Api.WebhookSecret> = {
      id: crypto.randomUUID(),
      time_created: new Date().toISOString(),
    }
    receiver.kind.secrets.push(secret)
    return json(secret, { status: 201 })
  },
  webhookSecretsDelete({ path, cookies }) {
    requireFleetAdmin(cookies)
    const receiver = db.alertReceivers.find((r) =>
      r.kind.secrets.some((s) => s.id === path.secretId)
    )
    if (!receiver) throw notFoundErr(`secret ${path.secretId}`)
    receiver.kind.secrets = receiver.kind.secrets.filter((s) => s.id !== path.secretId)
    return 204
  },

  // Misc endpoints we're not using yet in the console
  affinityGroupCreate: NotImplemented,
  affinityGroupDelete: NotImplemented,
  affinityGroupMemberInstanceAdd: NotImplemented,
  affinityGroupMemberInstanceDelete: NotImplemented,
  affinityGroupMemberInstanceView: NotImplemented,
  affinityGroupUpdate: NotImplemented,
  antiAffinityGroupMemberInstanceView: NotImplemented,
  certificateCreate: NotImplemented,
  certificateDelete: NotImplemented,
  certificateList: NotImplemented,
  certificateView: NotImplemented,
  expungePrecheckView: NotImplemented,
  instanceMulticastGroupJoin: NotImplemented,
  instanceMulticastGroupLeave: NotImplemented,
  instanceMulticastGroupList: NotImplemented,
  instanceSerialConsole: NotImplemented,
  instanceSerialConsoleStream: NotImplemented,
  instanceSshPublicKeyList: NotImplemented,
  localIdpUserCreate: NotImplemented,
  localIdpUserDelete: NotImplemented,
  localIdpUserSetPassword: NotImplemented,
  loginSaml: NotImplemented,
  multicastGroupList: NotImplemented,
  multicastGroupMemberList: NotImplemented,
  multicastGroupView: NotImplemented,
  networkingAddressLotBlockList: NotImplemented,
  networkingAddressLotCreate: NotImplemented,
  networkingAddressLotDelete: NotImplemented,
  networkingAddressLotList: NotImplemented,
  networkingAddressLotView: NotImplemented,
  networkingAllowListUpdate: NotImplemented,
  networkingAllowListView: NotImplemented,
  networkingBfdDisable: NotImplemented,
  networkingBfdEnable: NotImplemented,
  networkingBfdStatus: NotImplemented,
  networkingBgpAnnounceSetDelete: NotImplemented,
  networkingBgpAnnounceSetList: NotImplemented,
  networkingBgpAnnounceSetUpdate: NotImplemented,
  networkingBgpAnnouncementList: NotImplemented,
  networkingBgpConfigCreate: NotImplemented,
  networkingBgpConfigDelete: NotImplemented,
  networkingBgpConfigList: NotImplemented,
  networkingBgpConfigUpdate: NotImplemented,
  networkingBgpExported: NotImplemented,
  networkingBgpImported: NotImplemented,
  networkingBgpMessageHistory: NotImplemented,
  networkingBgpStatus: NotImplemented,
  networkingInboundIcmpUpdate: NotImplemented,
  networkingInboundIcmpView: NotImplemented,
  networkingLoopbackAddressCreate: NotImplemented,
  networkingLoopbackAddressDelete: NotImplemented,
  networkingLoopbackAddressList: NotImplemented,
  networkingSwitchPortApplySettings: NotImplemented,
  networkingSwitchPortClearSettings: NotImplemented,
  networkingSwitchPortList: NotImplemented,
  networkingSwitchPortLldpConfigUpdate: NotImplemented,
  networkingSwitchPortLldpConfigView: NotImplemented,
  networkingSwitchPortLldpNeighbors: NotImplemented,
  networkingSwitchPortSettingsCreate: NotImplemented,
  networkingSwitchPortSettingsDelete: NotImplemented,
  networkingSwitchPortSettingsList: NotImplemented,
  networkingSwitchPortSettingsView: NotImplemented,
  networkingSwitchPortStatus: NotImplemented,
  physicalDiskDisableAdoption: NotImplemented,
  physicalDiskEnableAdoption: NotImplemented,
  physicalDiskListAdoptionRequests: NotImplemented,
  physicalDiskListUnadopted: NotImplemented,
  physicalDiskView: NotImplemented,
  probeCreate: NotImplemented,
  probeDelete: NotImplemented,
  probeList: NotImplemented,
  probeView: NotImplemented,
  problemAlertList: NotImplemented,
  problemCausesList: NotImplemented,
  problemConsequencesList: NotImplemented,
  problemImpactList: NotImplemented,
  problemList: NotImplemented,
  problemSupportBundlesList: NotImplemented,
  problemView: NotImplemented,
  rackAdopt: NotImplemented,
  rackListUnadopted: NotImplemented,
  rackMembershipAbort: NotImplemented,
  rackMembershipAddSleds: NotImplemented,
  rackMembershipStatus: NotImplemented,
  rackView: NotImplemented,
  siloPolicyUpdate: NotImplemented,
  siloPolicyView: NotImplemented,
  siloUserList: NotImplemented,
  sledExpunge: NotImplemented,
  sledExpungeRequestList: NotImplemented,
  sledExpungeRequestView: NotImplemented,
  sledListUninitialized: NotImplemented,
  sledSetProvisionPolicy: NotImplemented,
  supportBundleDownloadFile: NotImplemented,
  supportBundleHeadFile: NotImplemented,
  supportBundleIndex: NotImplemented,
  switchView: NotImplemented,
  systemIpPoolAssign: NotImplemented,
  systemNetworkingSettingsUpdate: NotImplemented,
  systemNetworkingSettingsView: NotImplemented,
  systemQuotasList: NotImplemented,
  systemUpdateRecoveryFinish: NotImplemented,
  systemUpdateRepositoryView: NotImplemented,
  systemUpdateTrustRootCreate: NotImplemented,
  systemUpdateTrustRootDelete: NotImplemented,
  systemUpdateTrustRootList: NotImplemented,
  systemUpdateTrustRootView: NotImplemented,
  systemVersion: NotImplemented,
  userBuiltinList: NotImplemented,
  userBuiltinView: NotImplemented,
  userLogout: NotImplemented,
  userSessionList: NotImplemented,
  userTokenList: NotImplemented,
  wicketSshAuthCreate: NotImplemented,
  wicketSshAuthStatus: NotImplemented,
  wicketSshAuthView: NotImplemented,
})
