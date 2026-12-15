/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

/* eslint-disable */

import { z, ZodType } from 'zod/v4'

import { processResponseBody, uniqueItems } from './util'

/**
 * Zod only supports string enums at the moment. A previous issue was opened
 * and closed as stale but it provided a hint on how to implement it.
 *
 * @see https://github.com/colinhacks/zod/issues/1118
 * TODO: PR an update for zod to support other native enum types
 */
const IntEnum = <T extends readonly number[]>(values: T) =>
  z.number().refine((v) => values.includes(v)) as ZodType<T[number]>

/** Helper to ensure booleans provided as strings end up with the correct value */
const SafeBoolean = z.preprocess((v) => (v === 'false' ? false : v), z.coerce.boolean())

/**
 * z.int() rejects values outside the JS safe-integer range, so it can't be
 * used for int64/uint64 or for integers with explicit bounds beyond that
 * range. This accepts any integral number instead.
 */
const LargeInt = z
  .number()
  .refine(Number.isInteger, 'Invalid input: expected int, received number')

/**
 * An IPv4 subnet
 *
 * An IPv4 subnet, including prefix and prefix length
 */
export const Ipv4Net = z.preprocess(
  processResponseBody,
  z
    .string()
    .regex(
      /^(([0-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-5])\.){3}([0-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-5])\/([0-9]|1[0-9]|2[0-9]|3[0-2])$/
    )
)

/**
 * An IPv6 subnet
 *
 * An IPv6 subnet, including prefix and subnet mask
 */
export const Ipv6Net = z.preprocess(
  processResponseBody,
  z
    .string()
    .regex(
      /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))\/([0-9]|[1-9][0-9]|1[0-1][0-9]|12[0-8])$/
    )
)

export const IpNet = z.preprocess(processResponseBody, z.union([Ipv4Net, Ipv6Net]))

/**
 * A name unique within the parent collection
 *
 * Names must begin with a lower case ASCII letter, be composed exclusively of lowercase ASCII, uppercase ASCII, numbers, and '-', and may not end with a '-'. Names cannot be a UUID, but they may contain a UUID. They can be at most 63 characters long.
 */
export const Name = z.preprocess(
  processResponseBody,
  z
    .string()
    .min(1)
    .max(63)
    .regex(
      /^(?![0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$)^[a-z]([a-zA-Z0-9-]*[a-zA-Z0-9]+)?$/
    )
)

export const NameOrId = z.preprocess(processResponseBody, z.union([z.uuid(), Name]))

/**
 * An address tied to an address lot.
 */
export const Address = z.preprocess(
  processResponseBody,
  z.object({
    address: IpNet,
    addressLot: NameOrId,
    vlanId: z.int().min(0).max(65535).nullable().optional(),
  })
)

/**
 * The IP address version.
 */
export const IpVersion = z.preprocess(processResponseBody, z.enum(['v4', 'v6']))

/**
 * Specify which IP or external subnet pool to allocate from.
 */
export const PoolSelector = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ pool: NameOrId, type: z.enum(['explicit']) }),
    z.object({ ipVersion: IpVersion.nullable().default(null), type: z.enum(['auto']) }),
  ])
)

/**
 * Specify how to allocate a floating IP address.
 */
export const AddressAllocator = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ ip: z.union([z.ipv4(), z.ipv6()]), type: z.enum(['explicit']) }),
    z.object({
      poolSelector: PoolSelector.default({ ipVersion: null, type: 'auto' }),
      type: z.enum(['auto']),
    }),
  ])
)

/**
 * A set of addresses associated with a port configuration.
 */
export const AddressConfig = z.preprocess(
  processResponseBody,
  z.object({ addresses: Address.array(), linkName: Name })
)

/**
 * The kind associated with an address lot.
 */
export const AddressLotKind = z.preprocess(processResponseBody, z.enum(['infra', 'pool']))

/**
 * Represents an address lot object, containing the id of the lot that can be used in other API calls.
 */
export const AddressLot = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    kind: AddressLotKind,
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * An address lot block is a part of an address lot and contains a range of addresses. The range is inclusive.
 */
export const AddressLotBlock = z.preprocess(
  processResponseBody,
  z.object({
    firstAddress: z.union([z.ipv4(), z.ipv6()]),
    id: z.uuid(),
    lastAddress: z.union([z.ipv4(), z.ipv6()]),
  })
)

/**
 * Parameters for creating an address lot block. First and last addresses are inclusive.
 */
export const AddressLotBlockCreate = z.preprocess(
  processResponseBody,
  z.object({
    firstAddress: z.union([z.ipv4(), z.ipv6()]),
    lastAddress: z.union([z.ipv4(), z.ipv6()]),
  })
)

/**
 * A single page of results
 */
export const AddressLotBlockResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AddressLotBlock.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Parameters for creating an address lot.
 */
export const AddressLotCreate = z.preprocess(
  processResponseBody,
  z.object({
    blocks: AddressLotBlockCreate.array(),
    description: z.string(),
    kind: AddressLotKind,
    name: Name,
  })
)

/**
 * An address lot and associated blocks resulting from creating an address lot.
 */
export const AddressLotCreateResponse = z.preprocess(
  processResponseBody,
  z.object({ blocks: AddressLotBlock.array(), lot: AddressLot })
)

/**
 * A single page of results
 */
export const AddressLotResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AddressLot.array(), nextPage: z.string().nullable().optional() })
)

/**
 * An address lot and associated blocks resulting from viewing an address lot.
 */
export const AddressLotViewResponse = z.preprocess(
  processResponseBody,
  z.object({ blocks: AddressLotBlock.array(), lot: AddressLot })
)

/**
 * Describes the scope of affinity for the purposes of co-location.
 */
export const FailureDomain = z.preprocess(processResponseBody, z.enum(['sled']))

/**
 * Affinity policy used to describe "what to do when a request cannot be satisfied"
 *
 * Used for both Affinity and Anti-Affinity Groups
 */
export const AffinityPolicy = z.preprocess(processResponseBody, z.enum(['allow', 'fail']))

/**
 * View of an Affinity Group
 */
export const AffinityGroup = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    failureDomain: FailureDomain,
    id: z.uuid(),
    name: Name,
    policy: AffinityPolicy,
    projectId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time parameters for an `AffinityGroup`
 */
export const AffinityGroupCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    failureDomain: FailureDomain,
    name: Name,
    policy: AffinityPolicy,
  })
)

/**
 * Running state of an Instance (primarily: booted or stopped)
 *
 * This typically reflects whether it's starting, running, stopping, or stopped, but also includes states related to the Instance's lifecycle
 */
export const InstanceState = z.preprocess(
  processResponseBody,
  z.enum([
    'creating',
    'starting',
    'running',
    'stopping',
    'stopped',
    'rebooting',
    'migrating',
    'repairing',
    'failed',
    'destroyed',
  ])
)

/**
 * A member of an Affinity Group
 *
 * Membership in a group is not exclusive - members may belong to multiple affinity / anti-affinity groups.
 *
 * Affinity Groups can contain up to 32 members.
 */
export const AffinityGroupMember = z.preprocess(
  processResponseBody,
  z.object({
    type: z.enum(['instance']),
    value: z.object({ id: z.uuid(), name: Name, runState: InstanceState }),
  })
)

/**
 * A single page of results
 */
export const AffinityGroupMemberResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: AffinityGroupMember.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const AffinityGroupResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AffinityGroup.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Updateable properties of an `AffinityGroup`
 */
export const AffinityGroupUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

export const BgpMessageHistory = z.preprocess(
  processResponseBody,
  z.record(z.string(), z.unknown())
)

/**
 * Identifies switch physical location
 */
export const SwitchSlot = z.preprocess(processResponseBody, z.enum(['switch0', 'switch1']))

/**
 * BGP message history for a particular switch.
 */
export const SwitchBgpHistory = z.preprocess(
  processResponseBody,
  z.object({ history: z.record(z.string(), BgpMessageHistory), switch: SwitchSlot })
)

/**
 * BGP message history for rack switches.
 */
export const AggregateBgpMessageHistory = z.preprocess(
  processResponseBody,
  z.object({ switchHistories: SwitchBgpHistory.array() })
)

/**
 * An alert.
 *
 * Alerts provide notifications about events that occurred in the system at a point in time. See the guide-level documentation on alerts for details.
 */
export const Alert = z.preprocess(
  processResponseBody,
  z.object({
    class: z.string(),
    id: z.uuid(),
    payload: z.record(z.string(), z.unknown()),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    version: z.int().min(0).max(4294967295),
  })
)

/**
 * An alert class.
 */
export const AlertClass = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), name: z.string() })
)

/**
 * A single page of results
 */
export const AlertClassResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AlertClass.array(), nextPage: z.string().nullable().optional() })
)

/**
 * The response received from a webhook receiver endpoint.
 */
export const WebhookDeliveryResponse = z.preprocess(
  processResponseBody,
  z.object({ durationMs: LargeInt.min(0), status: z.int().min(0).max(65535) })
)

export const WebhookDeliveryAttemptResult = z.preprocess(
  processResponseBody,
  z.enum(['succeeded', 'failed_http_error', 'failed_unreachable', 'failed_timeout'])
)

/**
 * An individual delivery attempt for a webhook event.
 *
 * This represents a single HTTP request that was sent to the receiver, and its outcome.
 */
export const WebhookDeliveryAttempt = z.preprocess(
  processResponseBody,
  z.object({
    attempt: LargeInt.min(0),
    response: WebhookDeliveryResponse.nullable().optional(),
    result: WebhookDeliveryAttemptResult,
    timeSent: z.coerce.date(),
  })
)

/**
 * A list of attempts to deliver an alert to a receiver.
 *
 * The type of the delivery attempt model depends on the receiver type, as it may contain information specific to that delivery mechanism. For example, webhook delivery attempts contain the HTTP status code of the webhook request.
 */
export const AlertDeliveryAttempts = z.preprocess(
  processResponseBody,
  z.object({ webhook: WebhookDeliveryAttempt.array() })
)

/**
 * The state of a webhook delivery attempt.
 */
export const AlertDeliveryState = z.preprocess(
  processResponseBody,
  z.enum(['pending', 'delivered', 'failed'])
)

/**
 * The reason an alert was delivered
 */
export const AlertDeliveryTrigger = z.preprocess(
  processResponseBody,
  z.enum(['alert', 'resend', 'probe'])
)

/**
 * A delivery of a webhook event.
 */
export const AlertDelivery = z.preprocess(
  processResponseBody,
  z.object({
    alertClass: z.string(),
    alertId: z.uuid(),
    attempts: AlertDeliveryAttempts,
    id: z.uuid(),
    receiverId: z.uuid(),
    state: AlertDeliveryState,
    timeStarted: z.coerce.date(),
    trigger: AlertDeliveryTrigger,
  })
)

export const AlertDeliveryId = z.preprocess(
  processResponseBody,
  z.object({ deliveryId: z.uuid() })
)

/**
 * A single page of results
 */
export const AlertDeliveryResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AlertDelivery.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Data describing the result of an alert receiver liveness probe attempt.
 */
export const AlertProbeResult = z.preprocess(
  processResponseBody,
  z.object({ probe: AlertDelivery, resendsStarted: LargeInt.min(0).nullable().optional() })
)

/**
 * A view of a shared secret key assigned to a webhook receiver.
 *
 * Once a secret is created, the value of the secret is not available in the API, as it must remain secret. Instead, secrets are referenced by their unique IDs assigned when they are created.
 */
export const WebhookSecret = z.preprocess(
  processResponseBody,
  z.object({ id: z.uuid(), timeCreated: z.coerce.date() })
)

/**
 * The possible alert delivery mechanisms for an alert receiver.
 */
export const AlertReceiverKind = z.preprocess(
  processResponseBody,
  z.object({
    endpoint: z.string(),
    kind: z.enum(['webhook']),
    secrets: WebhookSecret.array(),
  })
)

/**
 * A webhook event class subscription
 *
 * A webhook event class subscription matches either a single event class exactly, or a glob pattern including wildcards that may match multiple event classes
 */
export const AlertSubscription = z.preprocess(
  processResponseBody,
  z.string().regex(/^([a-zA-Z0-9_]+|\*|\*\*)(\.([a-zA-Z0-9_]+|\*|\*\*))*$/)
)

/**
 * The configuration for an alert receiver.
 */
export const AlertReceiver = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    kind: AlertReceiverKind,
    name: Name,
    subscriptions: AlertSubscription.array(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const AlertReceiverResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AlertReceiver.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A single page of results
 */
export const AlertResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Alert.array(), nextPage: z.string().nullable().optional() })
)

export const AlertSubscriptionCreate = z.preprocess(
  processResponseBody,
  z.object({ subscription: AlertSubscription })
)

export const AlertSubscriptionCreated = z.preprocess(
  processResponseBody,
  z.object({ subscription: AlertSubscription })
)

/**
 * Description of source IPs allowed to reach rack services.
 */
export const AllowedSourceIps = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ allow: z.enum(['any']) }),
    z.object({ allow: z.enum(['list']), ips: IpNet.array() }),
  ])
)

/**
 * Allowlist of IPs or subnets that can make requests to user-facing services.
 */
export const AllowList = z.preprocess(
  processResponseBody,
  z.object({
    allowedIps: AllowedSourceIps,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Parameters for updating allowed source IPs
 */
export const AllowListUpdate = z.preprocess(
  processResponseBody,
  z.object({ allowedIps: AllowedSourceIps })
)

/**
 * View of an Anti-Affinity Group
 */
export const AntiAffinityGroup = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    failureDomain: FailureDomain,
    id: z.uuid(),
    name: Name,
    policy: AffinityPolicy,
    projectId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time parameters for an `AntiAffinityGroup`
 */
export const AntiAffinityGroupCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    failureDomain: FailureDomain,
    name: Name,
    policy: AffinityPolicy,
  })
)

/**
 * A member of an Anti-Affinity Group
 *
 * Membership in a group is not exclusive - members may belong to multiple affinity / anti-affinity groups.
 *
 * Anti-Affinity Groups can contain up to 32 members.
 */
export const AntiAffinityGroupMember = z.preprocess(
  processResponseBody,
  z.object({
    type: z.enum(['instance']),
    value: z.object({ id: z.uuid(), name: Name, runState: InstanceState }),
  })
)

/**
 * A single page of results
 */
export const AntiAffinityGroupMemberResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: AntiAffinityGroupMember.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const AntiAffinityGroupResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AntiAffinityGroup.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Updateable properties of an `AntiAffinityGroup`
 */
export const AntiAffinityGroupUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

export const AuditLogEntryActor = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ kind: z.enum(['user_builtin']), userBuiltinId: z.uuid() }),
    z.object({ kind: z.enum(['silo_user']), siloId: z.uuid(), siloUserId: z.uuid() }),
    z.object({ kind: z.enum(['scim']), siloId: z.uuid() }),
    z.object({ kind: z.enum(['unauthenticated']) }),
  ])
)

/**
 * Authentication method used for a request
 */
export const AuthMethod = z.preprocess(
  processResponseBody,
  z.enum(['session_cookie', 'access_token', 'scim_token'])
)

/**
 * Result of an audit log entry
 */
export const AuditLogEntryResult = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ httpStatusCode: z.int().min(0).max(65535), kind: z.enum(['success']) }),
    z.object({
      errorCode: z.string().nullable().optional(),
      errorMessage: z.string(),
      httpStatusCode: z.int().min(0).max(65535),
      kind: z.enum(['error']),
    }),
    z.object({ kind: z.enum(['unknown']) }),
  ])
)

/**
 * Audit log entry
 */
export const AuditLogEntry = z.preprocess(
  processResponseBody,
  z.object({
    actor: AuditLogEntryActor,
    authMethod: AuthMethod.nullable().optional(),
    credentialId: z.uuid().nullable().optional(),
    id: z.uuid(),
    operationId: z.string(),
    requestId: z.string(),
    requestUri: z.string(),
    result: AuditLogEntryResult,
    sourceIp: z.union([z.ipv4(), z.ipv6()]),
    timeCompleted: z.coerce.date(),
    timeStarted: z.coerce.date(),
    userAgent: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const AuditLogEntryResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: AuditLogEntry.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Authorization scope for a timeseries.
 *
 * This describes the level at which a user must be authorized to read data from a timeseries. For example, fleet-scoping means the data is only visible to an operator or fleet reader. Project-scoped, on the other hand, indicates that a user will see data limited to the projects on which they have read permissions.
 */
export const AuthzScope = z.preprocess(
  processResponseBody,
  z.enum(['fleet', 'silo', 'project', 'viewable_to_all'])
)

/**
 * Properties that uniquely identify an Oxide hardware component
 */
export const Baseboard = z.preprocess(
  processResponseBody,
  z.object({
    part: z.string(),
    revision: z.int().min(0).max(4294967295),
    serial: z.string(),
  })
)

/**
 * A representation of a Baseboard ID as used in the inventory subsystem.
 *
 * This type is essentially the same as a `Baseboard` except it doesn't have a revision or HW type (Gimlet, PC, Unknown).
 */
export const BaseboardId = z.preprocess(
  processResponseBody,
  z.object({ partNumber: z.string(), serialNumber: z.string() })
)

/**
 * BFD connection mode.
 */
export const BfdMode = z.preprocess(
  processResponseBody,
  z.enum(['single_hop', 'multi_hop'])
)

/**
 * Information needed to disable a BFD session
 */
export const BfdSessionDisable = z.preprocess(
  processResponseBody,
  z.object({ remote: z.union([z.ipv4(), z.ipv6()]), switchSlot: SwitchSlot })
)

/**
 * Information about a bidirectional forwarding detection (BFD) session.
 */
export const BfdSessionEnable = z.preprocess(
  processResponseBody,
  z.object({
    detectionThreshold: z.int().min(0).max(255),
    local: z.union([z.ipv4(), z.ipv6()]).nullable().optional(),
    mode: BfdMode,
    remote: z.union([z.ipv4(), z.ipv6()]),
    requiredRx: LargeInt.min(0),
    switchSlot: SwitchSlot,
  })
)

export const BfdState = z.preprocess(
  processResponseBody,
  z.enum(['admin_down', 'down', 'init', 'up'])
)

export const BfdStatus = z.preprocess(
  processResponseBody,
  z.object({
    detectionThreshold: z.int().min(0).max(255),
    local: z.union([z.ipv4(), z.ipv6()]).nullable().optional(),
    mode: BfdMode,
    peer: z.union([z.ipv4(), z.ipv6()]),
    requiredRx: LargeInt.min(0),
    state: BfdState,
    switchSlot: SwitchSlot,
  })
)

/**
 * Represents a BGP announce set by id. The id can be used with other API calls to view and manage the announce set.
 */
export const BgpAnnounceSet = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A BGP announcement tied to a particular address lot block.
 */
export const BgpAnnouncementCreate = z.preprocess(
  processResponseBody,
  z.object({ addressLotBlock: NameOrId, network: IpNet })
)

/**
 * Parameters for creating a named set of BGP announcements.
 */
export const BgpAnnounceSetCreate = z.preprocess(
  processResponseBody,
  z.object({
    announcement: BgpAnnouncementCreate.array(),
    description: z.string(),
    name: Name,
  })
)

/**
 * A BGP announcement tied to an address lot block.
 */
export const BgpAnnouncement = z.preprocess(
  processResponseBody,
  z.object({ addressLotBlockId: z.uuid(), announceSetId: z.uuid(), network: IpNet })
)

export const MaxPathConfig = z.preprocess(processResponseBody, z.int().min(1).max(32))

/**
 * A base BGP configuration.
 */
export const BgpConfig = z.preprocess(
  processResponseBody,
  z.object({
    asn: z.int().min(0).max(4294967295),
    description: z.string(),
    id: z.uuid(),
    maxPaths: MaxPathConfig,
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vrf: z.string().nullable().optional(),
  })
)

/**
 * Parameters for creating a BGP configuration. This includes an autonomous system number (ASN) and a virtual routing and forwarding (VRF) identifier.
 */
export const BgpConfigCreate = z.preprocess(
  processResponseBody,
  z.object({
    asn: z.int().min(0).max(4294967295),
    bgpAnnounceSetId: NameOrId,
    description: z.string(),
    maxPaths: MaxPathConfig.default(1),
    name: Name,
    vrf: Name.nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const BgpConfigResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: BgpConfig.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Parameters for updating a BGP configuration
 *
 * If a value is not specified, it will remain unchanged.
 */
export const BgpConfigUpdate = z.preprocess(
  processResponseBody,
  z.object({
    bgpAnnounceSetId: NameOrId.nullable().optional(),
    description: z.string().nullable().optional(),
    maxPaths: MaxPathConfig.nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * Route exported to a peer.
 */
export const BgpExported = z.preprocess(
  processResponseBody,
  z.object({ peerId: z.string(), prefix: IpNet, switch: SwitchSlot })
)

/**
 * A route imported from a BGP peer.
 */
export const BgpImported = z.preprocess(
  processResponseBody,
  z.object({
    id: z.int().min(0).max(4294967295),
    nexthop: z.union([z.ipv4(), z.ipv6()]),
    prefix: IpNet,
    switch: SwitchSlot,
  })
)

/**
 * Router lifetime in seconds for unnumbered BGP peers
 */
export const RouterLifetimeConfig = z.preprocess(
  processResponseBody,
  z.int().min(0).max(9000)
)

export const RouterPeerType = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ routerLifetime: RouterLifetimeConfig, type: z.enum(['unnumbered']) }),
    z.object({
      srcAddr: z.union([z.ipv4(), z.ipv6()]).nullable().default(null),
      targetAddr: z.union([z.ipv4(), z.ipv6()]),
      type: z.enum(['numbered']),
    }),
  ])
)

/**
 * Define policy relating to the import and export of prefixes from a BGP peer.
 */
export const ImportExportPolicy = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['no_filtering']) }),
    z.object({ type: z.enum(['allow']), value: IpNet.array() }),
  ])
)

/**
 * A BGP peer configuration for an interface. Includes the set of announcements that will be advertised to the peer. The `bgp_config` parameter is a reference to global BGP parameters.
 */
export const BgpPeer = z.preprocess(
  processResponseBody,
  z.object({
    addr: RouterPeerType,
    allowedExport: ImportExportPolicy,
    allowedImport: ImportExportPolicy,
    bgpConfig: NameOrId,
    communities: z.int().min(0).max(4294967295).array(),
    connectRetry: z.int().min(0).max(4294967295),
    delayOpen: z.int().min(0).max(4294967295),
    enforceFirstAs: SafeBoolean,
    holdTime: z.int().min(0).max(4294967295),
    idleHoldTime: z.int().min(0).max(4294967295),
    keepalive: z.int().min(0).max(4294967295),
    localPref: z.int().min(0).max(4294967295).nullable().optional(),
    md5AuthKey: z.string().nullable().optional(),
    minTtl: z.int().min(0).max(255).nullable().optional(),
    multiExitDiscriminator: z.int().min(0).max(4294967295).nullable().optional(),
    remoteAsn: z.int().min(0).max(4294967295).nullable().optional(),
    vlanId: z.int().min(0).max(65535).nullable().optional(),
  })
)

export const BgpPeerConfig = z.preprocess(
  processResponseBody,
  z.object({ linkName: Name, peers: BgpPeer.array() })
)

/**
 * The current state of a BGP peer.
 */
export const BgpPeerState = z.preprocess(
  processResponseBody,
  z.enum([
    'idle',
    'connect',
    'active',
    'open_sent',
    'open_confirm',
    'connection_collision',
    'session_setup',
    'established',
  ])
)

/**
 * The current status of a BGP peer.
 */
export const BgpPeerStatus = z.preprocess(
  processResponseBody,
  z.object({
    addr: z.union([z.ipv4(), z.ipv6()]),
    localAsn: z.int().min(0).max(4294967295),
    peerId: z.string(),
    remoteAsn: z.int().min(0).max(4294967295),
    state: BgpPeerState,
    stateDurationMillis: LargeInt.min(0),
    switch: SwitchSlot,
  })
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangedouble = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.number(), type: z.enum(['range_to']) }),
    z.object({ end: z.number(), start: z.number(), type: z.enum(['range']) }),
    z.object({ start: z.number(), type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangefloat = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.number(), type: z.enum(['range_to']) }),
    z.object({ end: z.number(), start: z.number(), type: z.enum(['range']) }),
    z.object({ start: z.number(), type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeint16 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.int().min(-32768).max(32767), type: z.enum(['range_to']) }),
    z.object({
      end: z.int().min(-32768).max(32767),
      start: z.int().min(-32768).max(32767),
      type: z.enum(['range']),
    }),
    z.object({ start: z.int().min(-32768).max(32767), type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeint32 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.int().min(-2147483648).max(2147483647), type: z.enum(['range_to']) }),
    z.object({
      end: z.int().min(-2147483648).max(2147483647),
      start: z.int().min(-2147483648).max(2147483647),
      type: z.enum(['range']),
    }),
    z.object({
      start: z.int().min(-2147483648).max(2147483647),
      type: z.enum(['range_from']),
    }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeint64 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: LargeInt, type: z.enum(['range_to']) }),
    z.object({ end: LargeInt, start: LargeInt, type: z.enum(['range']) }),
    z.object({ start: LargeInt, type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeint8 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.int().min(-128).max(127), type: z.enum(['range_to']) }),
    z.object({
      end: z.int().min(-128).max(127),
      start: z.int().min(-128).max(127),
      type: z.enum(['range']),
    }),
    z.object({ start: z.int().min(-128).max(127), type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeuint16 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.int().min(0).max(65535), type: z.enum(['range_to']) }),
    z.object({
      end: z.int().min(0).max(65535),
      start: z.int().min(0).max(65535),
      type: z.enum(['range']),
    }),
    z.object({ start: z.int().min(0).max(65535), type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeuint32 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.int().min(0).max(4294967295), type: z.enum(['range_to']) }),
    z.object({
      end: z.int().min(0).max(4294967295),
      start: z.int().min(0).max(4294967295),
      type: z.enum(['range']),
    }),
    z.object({ start: z.int().min(0).max(4294967295), type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeuint64 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: LargeInt.min(0), type: z.enum(['range_to']) }),
    z.object({ end: LargeInt.min(0), start: LargeInt.min(0), type: z.enum(['range']) }),
    z.object({ start: LargeInt.min(0), type: z.enum(['range_from']) }),
  ])
)

/**
 * A type storing a range over `T`.
 *
 * This type supports ranges similar to the `RangeTo`, `Range` and `RangeFrom` types in the standard library. Those cover `(..end)`, `(start..end)`, and `(start..)` respectively.
 */
export const BinRangeuint8 = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ end: z.int().min(0).max(255), type: z.enum(['range_to']) }),
    z.object({
      end: z.int().min(0).max(255),
      start: z.int().min(0).max(255),
      type: z.enum(['range']),
    }),
    z.object({ start: z.int().min(0).max(255), type: z.enum(['range_from']) }),
  ])
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Bindouble = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangedouble })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binfloat = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangefloat })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binint16 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeint16 })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binint32 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeint32 })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binint64 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeint64 })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binint8 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeint8 })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binuint16 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeuint16 })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binuint32 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeuint32 })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binuint64 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeuint64 })
)

/**
 * Type storing bin edges and a count of samples within it.
 */
export const Binuint8 = z.preprocess(
  processResponseBody,
  z.object({ count: LargeInt.min(0), range: BinRangeuint8 })
)

/**
 * Block size in bytes
 *
 * Valid values are: 512, 2048, or 4096.
 */
export const BlockSize = z.preprocess(
  processResponseBody,
  IntEnum([512, 2048, 4096] as const)
)

/**
 * Byte count to express memory or storage capacity.
 */
export const ByteCount = z.preprocess(processResponseBody, LargeInt.min(0))

/**
 * The service intended to use this certificate.
 */
export const ServiceUsingCertificate = z.preprocess(
  processResponseBody,
  z.enum(['external_api'])
)

/**
 * View of a Certificate
 */
export const Certificate = z.preprocess(
  processResponseBody,
  z.object({
    cert: z.string(),
    description: z.string(),
    id: z.uuid(),
    name: Name,
    service: ServiceUsingCertificate,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time parameters for a `Certificate`
 */
export const CertificateCreate = z.preprocess(
  processResponseBody,
  z.object({
    cert: z.string(),
    description: z.string(),
    key: z.string(),
    name: Name,
    service: ServiceUsingCertificate,
  })
)

/**
 * A single page of results
 */
export const CertificateResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Certificate.array(), nextPage: z.string().nullable().optional() })
)

/**
 * View of a console session
 */
export const ConsoleSession = z.preprocess(
  processResponseBody,
  z.object({ id: z.uuid(), timeCreated: z.coerce.date(), timeLastUsed: z.coerce.date() })
)

/**
 * A single page of results
 */
export const ConsoleSessionResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: ConsoleSession.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Result of the check that the control plane has finished recovering from previous expungements
 *
 * This check passes when the system has accounted for all expunged sleds and physical disks, has finished deploying replacements for any control plane components that were lost, and those replacements are working.
 *
 * This check may report risks while the system deploys control plane components for reasons other than repair, such as to a newly added sled or physical disk or as part of a self-service update.
 */
export const ControlPlanePrecheck = z.preprocess(
  processResponseBody,
  z.object({ risks: z.string().array() })
)

/**
 * A cumulative or counter data type.
 */
export const Cumulativedouble = z.preprocess(
  processResponseBody,
  z.object({ startTime: z.coerce.date(), value: z.number() })
)

/**
 * A cumulative or counter data type.
 */
export const Cumulativefloat = z.preprocess(
  processResponseBody,
  z.object({ startTime: z.coerce.date(), value: z.number() })
)

/**
 * A cumulative or counter data type.
 */
export const Cumulativeint64 = z.preprocess(
  processResponseBody,
  z.object({ startTime: z.coerce.date(), value: LargeInt })
)

/**
 * A cumulative or counter data type.
 */
export const Cumulativeuint64 = z.preprocess(
  processResponseBody,
  z.object({ startTime: z.coerce.date(), value: LargeInt.min(0) })
)

/**
 * Info about the current user
 */
export const CurrentUser = z.preprocess(
  processResponseBody,
  z.object({
    displayName: z.string(),
    fleetViewer: SafeBoolean,
    id: z.uuid(),
    siloAdmin: SafeBoolean,
    siloId: z.uuid(),
    siloName: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Structure for estimating the p-quantile of a population.
 *
 * This is based on the P² algorithm for estimating quantiles using constant space.
 *
 * The algorithm consists of maintaining five markers: the minimum, the p/2-, p-, and (1 + p)/2 quantiles, and the maximum.
 */
export const Quantile = z.preprocess(
  processResponseBody,
  z.object({
    desiredMarkerPositions: z.number().array(),
    markerHeights: z.number().array(),
    markerPositions: LargeInt.min(0).array(),
    p: z.number(),
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramint8 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binint8.array(),
    max: z.int().min(-128).max(127),
    min: z.int().min(-128).max(127),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramuint8 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binuint8.array(),
    max: z.int().min(0).max(255),
    min: z.int().min(0).max(255),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramint16 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binint16.array(),
    max: z.int().min(-32768).max(32767),
    min: z.int().min(-32768).max(32767),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramuint16 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binuint16.array(),
    max: z.int().min(0).max(65535),
    min: z.int().min(0).max(65535),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramint32 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binint32.array(),
    max: z.int().min(-2147483648).max(2147483647),
    min: z.int().min(-2147483648).max(2147483647),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramuint32 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binuint32.array(),
    max: z.int().min(0).max(4294967295),
    min: z.int().min(0).max(4294967295),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramint64 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binint64.array(),
    max: LargeInt,
    min: LargeInt,
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramuint64 = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binuint64.array(),
    max: LargeInt.min(0),
    min: LargeInt.min(0),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramfloat = z.preprocess(
  processResponseBody,
  z.object({
    bins: Binfloat.array(),
    max: z.number(),
    min: z.number(),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: z.number(),
  })
)

/**
 * Histogram metric
 *
 * A histogram maintains the count of any number of samples, over a set of bins. Bins are specified on construction via their _left_ edges, inclusive. There can't be any "gaps" in the bins, and an additional bin may be added to the left, right, or both so that the bins extend to the entire range of the support.
 *
 * Note that any gaps, unsorted bins, or non-finite values will result in an error.
 */
export const Histogramdouble = z.preprocess(
  processResponseBody,
  z.object({
    bins: Bindouble.array(),
    max: z.number(),
    min: z.number(),
    nSamples: LargeInt.min(0),
    p50: Quantile,
    p90: Quantile,
    p99: Quantile,
    squaredMean: z.number(),
    startTime: z.coerce.date(),
    sumOfSamples: z.number(),
  })
)

/**
 * The type of an individual datum of a metric.
 */
export const DatumType = z.preprocess(
  processResponseBody,
  z.enum([
    'bool',
    'i8',
    'u8',
    'i16',
    'u16',
    'i32',
    'u32',
    'i64',
    'u64',
    'f32',
    'f64',
    'string',
    'bytes',
    'cumulative_i64',
    'cumulative_u64',
    'cumulative_f32',
    'cumulative_f64',
    'histogram_i8',
    'histogram_u8',
    'histogram_i16',
    'histogram_u16',
    'histogram_i32',
    'histogram_u32',
    'histogram_i64',
    'histogram_u64',
    'histogram_f32',
    'histogram_f64',
  ])
)

export const MissingDatum = z.preprocess(
  processResponseBody,
  z.object({ datumType: DatumType, startTime: z.coerce.date().nullable().optional() })
)

/**
 * A `Datum` is a single sampled data point from a metric.
 */
export const Datum = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ datum: SafeBoolean, type: z.enum(['bool']) }),
    z.object({ datum: z.int().min(-128).max(127), type: z.enum(['i8']) }),
    z.object({ datum: z.int().min(0).max(255), type: z.enum(['u8']) }),
    z.object({ datum: z.int().min(-32768).max(32767), type: z.enum(['i16']) }),
    z.object({ datum: z.int().min(0).max(65535), type: z.enum(['u16']) }),
    z.object({ datum: z.int().min(-2147483648).max(2147483647), type: z.enum(['i32']) }),
    z.object({ datum: z.int().min(0).max(4294967295), type: z.enum(['u32']) }),
    z.object({ datum: LargeInt, type: z.enum(['i64']) }),
    z.object({ datum: LargeInt.min(0), type: z.enum(['u64']) }),
    z.object({ datum: z.number(), type: z.enum(['f32']) }),
    z.object({ datum: z.number(), type: z.enum(['f64']) }),
    z.object({ datum: z.string(), type: z.enum(['string']) }),
    z.object({ datum: z.int().min(0).max(255).array(), type: z.enum(['bytes']) }),
    z.object({ datum: Cumulativeint64, type: z.enum(['cumulative_i64']) }),
    z.object({ datum: Cumulativeuint64, type: z.enum(['cumulative_u64']) }),
    z.object({ datum: Cumulativefloat, type: z.enum(['cumulative_f32']) }),
    z.object({ datum: Cumulativedouble, type: z.enum(['cumulative_f64']) }),
    z.object({ datum: Histogramint8, type: z.enum(['histogram_i8']) }),
    z.object({ datum: Histogramuint8, type: z.enum(['histogram_u8']) }),
    z.object({ datum: Histogramint16, type: z.enum(['histogram_i16']) }),
    z.object({ datum: Histogramuint16, type: z.enum(['histogram_u16']) }),
    z.object({ datum: Histogramint32, type: z.enum(['histogram_i32']) }),
    z.object({ datum: Histogramuint32, type: z.enum(['histogram_u32']) }),
    z.object({ datum: Histogramint64, type: z.enum(['histogram_i64']) }),
    z.object({ datum: Histogramuint64, type: z.enum(['histogram_u64']) }),
    z.object({ datum: Histogramfloat, type: z.enum(['histogram_f32']) }),
    z.object({ datum: Histogramdouble, type: z.enum(['histogram_f64']) }),
    z.object({ datum: MissingDatum, type: z.enum(['missing']) }),
  ])
)

export const DerEncodedKeyPair = z.preprocess(
  processResponseBody,
  z.object({ privateKey: z.string(), publicCert: z.string() })
)

/**
 * View of a device access token
 */
export const DeviceAccessToken = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    timeCreated: z.coerce.date(),
    timeExpires: z.coerce.date().nullable().optional(),
  })
)

export const DeviceAccessTokenRequest = z.preprocess(
  processResponseBody,
  z.object({ clientId: z.uuid(), deviceCode: z.string(), grantType: z.string() })
)

/**
 * A single page of results
 */
export const DeviceAccessTokenResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: DeviceAccessToken.array(), nextPage: z.string().nullable().optional() })
)

export const DeviceAuthRequest = z.preprocess(
  processResponseBody,
  z.object({
    clientId: z.uuid(),
    ttlSeconds: z.int().min(1).max(4294967295).nullable().optional(),
  })
)

export const DeviceAuthVerify = z.preprocess(
  processResponseBody,
  z.object({ userCode: z.string() })
)

export const Digest = z.preprocess(
  processResponseBody,
  z.object({ type: z.enum(['sha256']), value: z.string() })
)

export const DiskType = z.preprocess(processResponseBody, z.enum(['distributed', 'local']))

/**
 * State of a Disk
 */
export const DiskState = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ state: z.enum(['creating']) }),
    z.object({ state: z.enum(['detached']) }),
    z.object({ state: z.enum(['import_ready']) }),
    z.object({ state: z.enum(['importing_from_url']) }),
    z.object({ state: z.enum(['importing_from_bulk_writes']) }),
    z.object({ state: z.enum(['finalizing']) }),
    z.object({ state: z.enum(['maintenance']) }),
    z.object({ instance: z.uuid(), state: z.enum(['attaching']) }),
    z.object({ instance: z.uuid(), state: z.enum(['attached']) }),
    z.object({ instance: z.uuid(), state: z.enum(['detaching']) }),
    z.object({ state: z.enum(['destroyed']) }),
    z.object({ state: z.enum(['faulted']) }),
  ])
)

/**
 * View of a Disk
 */
export const Disk = z.preprocess(
  processResponseBody,
  z.object({
    blockSize: BlockSize,
    description: z.string(),
    devicePath: z.string(),
    diskType: DiskType,
    id: z.uuid(),
    imageId: z.uuid().nullable().optional(),
    name: Name,
    projectId: z.uuid(),
    readOnly: SafeBoolean,
    size: ByteCount,
    snapshotId: z.uuid().nullable().optional(),
    state: DiskState,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Different sources for a Distributed Disk
 */
export const DiskSource = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ blockSize: BlockSize, type: z.enum(['blank']) }),
    z.object({
      readOnly: SafeBoolean.default(false),
      snapshotId: z.uuid(),
      type: z.enum(['snapshot']),
    }),
    z.object({
      imageId: z.uuid(),
      readOnly: SafeBoolean.default(false),
      type: z.enum(['image']),
    }),
    z.object({ blockSize: BlockSize, type: z.enum(['importing_blocks']) }),
  ])
)

/**
 * The source of a `Disk`'s blocks
 */
export const DiskBackend = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['local']) }),
    z.object({ diskSource: DiskSource, type: z.enum(['distributed']) }),
  ])
)

/**
 * Create-time parameters for a `Disk`
 */
export const DiskCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    diskBackend: DiskBackend,
    name: Name,
    size: ByteCount,
  })
)

export const DiskPath = z.preprocess(processResponseBody, z.object({ disk: NameOrId }))

/**
 * A single page of results
 */
export const DiskResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Disk.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Result of the check that data in distributed storage that was stored on expunged physical disks has been fully re-replicated
 *
 * Distributed storage includes distributed disks, snapshots, and images.  It does not include local disks.
 */
export const DistributedStoragePrecheck = z.preprocess(
  processResponseBody,
  z.object({
    expungedDisksWithData: LargeInt.min(0),
    regionReplacementsInProgress: LargeInt.min(0),
    regionSnapshotReplacementsInProgress: LargeInt.min(0),
    risks: z.string().array(),
  })
)

/**
 * A distribution is a sequence of bins and counts in those bins, and some statistical information tracked to compute the mean, standard deviation, and quantile estimates.
 *
 * Min, max, and the p-* quantiles are treated as optional due to the possibility of distribution operations, like subtraction.
 */
export const Distributiondouble = z.preprocess(
  processResponseBody,
  z.object({
    bins: z.number().array(),
    counts: LargeInt.min(0).array(),
    max: z.number().nullable().optional(),
    min: z.number().nullable().optional(),
    p50: z.number().nullable().optional(),
    p90: z.number().nullable().optional(),
    p99: z.number().nullable().optional(),
    squaredMean: z.number(),
    sumOfSamples: z.number(),
  })
)

/**
 * A distribution is a sequence of bins and counts in those bins, and some statistical information tracked to compute the mean, standard deviation, and quantile estimates.
 *
 * Min, max, and the p-* quantiles are treated as optional due to the possibility of distribution operations, like subtraction.
 */
export const Distributionint64 = z.preprocess(
  processResponseBody,
  z.object({
    bins: LargeInt.array(),
    counts: LargeInt.min(0).array(),
    max: LargeInt.nullable().optional(),
    min: LargeInt.nullable().optional(),
    p50: z.number().nullable().optional(),
    p90: z.number().nullable().optional(),
    p99: z.number().nullable().optional(),
    squaredMean: z.number(),
    sumOfSamples: LargeInt,
  })
)

/**
 * Parameters for creating an ephemeral IP address for an instance.
 */
export const EphemeralIpCreate = z.preprocess(
  processResponseBody,
  z.object({ poolSelector: PoolSelector.default({ ipVersion: null, type: 'auto' }) })
)

/**
 * Error information from a response.
 */
export const Error = z.preprocess(
  processResponseBody,
  z.object({ errorCode: z.string().optional(), message: z.string(), requestId: z.string() })
)

/**
 * Result of checking whether it'd be dangerous to expunge a working sled or physical disk
 *
 * If `ok` is `true`, no check found any risks. Otherwise, each check lists the risks that it found.
 */
export const ExpungePrecheck = z.preprocess(
  processResponseBody,
  z.object({
    controlPlane: ControlPlanePrecheck,
    distributedStorage: DistributedStoragePrecheck,
    ok: SafeBoolean,
  })
)

export const ExternalIp = z.preprocess(
  processResponseBody,
  z.union([
    z.object({
      firstPort: z.int().min(0).max(65535),
      ip: z.union([z.ipv4(), z.ipv6()]),
      ipPoolId: z.uuid(),
      kind: z.enum(['snat']),
      lastPort: z.int().min(0).max(65535),
    }),
    z.object({
      ip: z.union([z.ipv4(), z.ipv6()]),
      ipPoolId: z.uuid(),
      kind: z.enum(['ephemeral']),
    }),
    z.object({
      description: z.string(),
      id: z.uuid(),
      instanceId: z.uuid().nullable().optional(),
      ip: z.union([z.ipv4(), z.ipv6()]),
      ipPoolId: z.uuid(),
      kind: z.enum(['floating']),
      name: Name,
      projectId: z.uuid(),
      timeCreated: z.coerce.date(),
      timeModified: z.coerce.date(),
    }),
  ])
)

/**
 * Parameters for creating an external IP address for instances.
 */
export const ExternalIpCreate = z.preprocess(
  processResponseBody,
  z.union([
    z.object({
      poolSelector: PoolSelector.default({ ipVersion: null, type: 'auto' }),
      type: z.enum(['ephemeral']),
    }),
    z.object({ floatingIp: NameOrId, type: z.enum(['floating']) }),
  ])
)

/**
 * A single page of results
 */
export const ExternalIpResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: ExternalIp.array(), nextPage: z.string().nullable().optional() })
)

/**
 * An external subnet allocated from a subnet pool
 */
export const ExternalSubnet = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    instanceId: z.uuid().nullable().optional(),
    name: Name,
    projectId: z.uuid(),
    subnet: IpNet,
    subnetPoolId: z.uuid(),
    subnetPoolMemberId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Specify how to allocate an external subnet.
 */
export const ExternalSubnetAllocator = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ subnet: IpNet, type: z.enum(['explicit']) }),
    z.object({
      poolSelector: PoolSelector.default({ ipVersion: null, type: 'auto' }),
      prefixLength: z.int().min(0).max(255),
      type: z.enum(['auto']),
    }),
  ])
)

/**
 * Attach an external subnet to an instance
 */
export const ExternalSubnetAttach = z.preprocess(
  processResponseBody,
  z.object({ instance: NameOrId })
)

/**
 * Create an external subnet
 */
export const ExternalSubnetCreate = z.preprocess(
  processResponseBody,
  z.object({ allocator: ExternalSubnetAllocator, description: z.string(), name: Name })
)

/**
 * A single page of results
 */
export const ExternalSubnetResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: ExternalSubnet.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Update an external subnet
 */
export const ExternalSubnetUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * The `FieldType` identifies the data type of a target or metric field.
 */
export const FieldType = z.preprocess(
  processResponseBody,
  z.enum([
    'string',
    'i8',
    'u8',
    'i16',
    'u16',
    'i32',
    'u32',
    'i64',
    'u64',
    'ip_addr',
    'uuid',
    'bool',
  ])
)

/**
 * The source from which a field is derived, the target or metric.
 */
export const FieldSource = z.preprocess(processResponseBody, z.enum(['target', 'metric']))

/**
 * The name and type information for a field of a timeseries schema.
 */
export const FieldSchema = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    fieldType: FieldType,
    name: z.string(),
    source: FieldSource,
  })
)

/**
 * The `FieldValue` contains the value of a target or metric field.
 */
export const FieldValue = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['string']), value: z.string() }),
    z.object({ type: z.enum(['i8']), value: z.int().min(-128).max(127) }),
    z.object({ type: z.enum(['u8']), value: z.int().min(0).max(255) }),
    z.object({ type: z.enum(['i16']), value: z.int().min(-32768).max(32767) }),
    z.object({ type: z.enum(['u16']), value: z.int().min(0).max(65535) }),
    z.object({ type: z.enum(['i32']), value: z.int().min(-2147483648).max(2147483647) }),
    z.object({ type: z.enum(['u32']), value: z.int().min(0).max(4294967295) }),
    z.object({ type: z.enum(['i64']), value: LargeInt }),
    z.object({ type: z.enum(['u64']), value: LargeInt.min(0) }),
    z.object({ type: z.enum(['ip_addr']), value: z.union([z.ipv4(), z.ipv6()]) }),
    z.object({ type: z.enum(['uuid']), value: z.uuid() }),
    z.object({ type: z.enum(['bool']), value: SafeBoolean }),
  ])
)

/**
 * Parameters for finalizing a disk
 */
export const FinalizeDisk = z.preprocess(
  processResponseBody,
  z.object({ snapshotName: Name.nullable().optional() })
)

export const FleetRole = z.preprocess(
  processResponseBody,
  z.enum(['admin', 'collaborator', 'viewer'])
)

/**
 * Describes what kind of identity is described by an id
 */
export const IdentityType = z.preprocess(
  processResponseBody,
  z.enum(['silo_user', 'silo_group'])
)

/**
 * Describes the assignment of a particular role on a particular resource to a particular identity (user, group, etc.)
 *
 * The resource is not part of this structure.  Rather, `RoleAssignment`s are put into a `Policy` and that Policy is applied to a particular resource.
 */
export const FleetRoleRoleAssignment = z.preprocess(
  processResponseBody,
  z.object({ identityId: z.uuid(), identityType: IdentityType, roleName: FleetRole })
)

/**
 * Policy for a particular resource
 *
 * Note that the Policy only describes access granted explicitly for this resource.  The policies of parent resources can also cause a user to have access to this resource.
 */
export const FleetRolePolicy = z.preprocess(
  processResponseBody,
  z.object({ roleAssignments: FleetRoleRoleAssignment.array() })
)

/**
 * A Floating IP is a well-known IP address which can be attached and detached from instances.
 */
export const FloatingIp = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    instanceId: z.uuid().nullable().optional(),
    ip: z.union([z.ipv4(), z.ipv6()]),
    ipPoolId: z.uuid(),
    name: Name,
    projectId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * The type of resource that a floating IP is attached to
 */
export const FloatingIpParentKind = z.preprocess(processResponseBody, z.enum(['instance']))

/**
 * Parameters for attaching a floating IP address to another resource
 */
export const FloatingIpAttach = z.preprocess(
  processResponseBody,
  z.object({ kind: FloatingIpParentKind, parent: NameOrId })
)

/**
 * Parameters for creating a new floating IP address for instances.
 */
export const FloatingIpCreate = z.preprocess(
  processResponseBody,
  z.object({
    addressAllocator: AddressAllocator.default({
      poolSelector: { ipVersion: null, type: 'auto' },
      type: 'auto',
    }),
    description: z.string(),
    name: Name,
  })
)

/**
 * A single page of results
 */
export const FloatingIpResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: FloatingIp.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Updateable identity-related parameters
 */
export const FloatingIpUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * View of a Group
 */
export const Group = z.preprocess(
  processResponseBody,
  z.object({
    displayName: z.string(),
    id: z.uuid(),
    siloId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const GroupResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Group.array(), nextPage: z.string().nullable().optional() })
)

/**
 * An RFC-1035-compliant hostname
 *
 * A hostname identifies a host on a network, and is usually a dot-delimited sequence of labels, where each label contains only letters, digits, or the hyphen. See RFCs 1035 and 952 for more details.
 */
export const Hostname = z.preprocess(
  processResponseBody,
  z
    .string()
    .min(1)
    .max(253)
    .regex(/^([a-zA-Z0-9]+[a-zA-Z0-9\-]*(?<!-))(\.[a-zA-Z0-9]+[a-zA-Z0-9\-]*(?<!-))*$/)
)

/**
 * A range of ICMP(v6) types or codes
 *
 * An inclusive-inclusive range of ICMP(v6) types or codes. The second value may be omitted to represent a single parameter.
 */
export const IcmpParamRange = z.preprocess(
  processResponseBody,
  z
    .string()
    .min(1)
    .max(7)
    .regex(/^[0-9]{1,3}(-[0-9]{1,3})?$/)
)

export const IdentityProviderType = z.preprocess(processResponseBody, z.enum(['saml']))

/**
 * View of an Identity Provider
 */
export const IdentityProvider = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    providerType: IdentityProviderType,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const IdentityProviderResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: IdentityProvider.array(), nextPage: z.string().nullable().optional() })
)

export const IdpMetadataSource = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['url']), url: z.string() }),
    z.object({ data: z.string(), type: z.enum(['base64_encoded_xml']) }),
  ])
)

/**
 * View of an image
 *
 * If `project_id` is present then the image is only visible inside that project. If it's not present then the image is visible to all projects in the silo.
 */
export const Image = z.preprocess(
  processResponseBody,
  z.object({
    blockSize: BlockSize,
    description: z.string(),
    digest: Digest.nullable().optional(),
    id: z.uuid(),
    name: Name,
    os: z.string(),
    projectId: z.uuid().nullable().optional(),
    size: ByteCount,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    version: z.string(),
  })
)

/**
 * The source of the underlying image.
 */
export const ImageSource = z.preprocess(
  processResponseBody,
  z.object({ id: z.uuid(), type: z.enum(['snapshot']) })
)

/**
 * Create-time parameters for an `Image`
 */
export const ImageCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    name: Name,
    os: z.string(),
    source: ImageSource,
    version: z.string(),
  })
)

/**
 * A single page of results
 */
export const ImageResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Image.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Describes whether a resource impacted by an active problem is currently impacted by that problem, or why it is no longer impacted.
 */
export const ImpactState = z.preprocess(
  processResponseBody,
  z.enum(['active', 'recovered', 'out_of_service'])
)

/**
 * API resource types which may be impacted by a problem.
 */
export const ImpactedResource = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ id: z.uuid(), resourceType: z.enum(['sled']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['switch']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['switch_port']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['physical_disk']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['instance']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['disk']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['image']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['snapshot']) }),
    z.object({ id: z.uuid(), resourceType: z.enum(['silo']) }),
  ])
)

/**
 * Parameters for importing blocks with a bulk write
 */
export const ImportBlocksBulkWrite = z.preprocess(
  processResponseBody,
  z.object({ base64EncodedData: z.string(), offset: LargeInt.min(0) })
)

/**
 * A policy determining when an instance should be automatically restarted by the control plane.
 */
export const InstanceAutoRestartPolicy = z.preprocess(
  processResponseBody,
  z.enum(['never', 'best_effort'])
)

/**
 * A required CPU platform for an instance.
 *
 * When an instance specifies a required CPU platform:
 *
 * - The system may present CPU features to the instance that are only supported on that platform (or on newer platforms of the same lineage that also support those features). - The instance must run on hosts that have CPUs that support all the features of the required platform.
 *
 * That is, the instance is restricted to hosts that have CPUs which support all features of the required platform, but in exchange the instance is able to use additional CPU features associated with the platform. Note that this may prevent an instance from starting (if the hosts that could run it are full but there is capacity on other incompatible hosts).
 *
 * If an instance does not specify a required CPU platform, then a host is chosen in accordance with any other placement constraints. Until that instance is stopped, it runs as if requiring the "minimum" CPU platform supported by that host. This maximizes the number of hosts that can run the VM if it later needs to migrate.
 *
 * In all cases, the CPU features presented by a given CPU platform are a subset of what the corresponding hardware may actually support; features which cannot be used from a virtual environment or do not have full hypervisor support may be masked off.
 */
export const InstanceCpuPlatform = z.preprocess(
  processResponseBody,
  z.enum(['amd_milan', 'amd_turin', 'amd_turin_v2', 'amd_turin_v3'])
)

/**
 * The number of CPUs in an Instance
 */
export const InstanceCpuCount = z.preprocess(processResponseBody, z.int().min(0).max(65535))

/**
 * How long the guest is given to shut itself down before it is forcibly powered off, after an ACPI power button press.
 *
 * A timeout period of zero seconds results in no power button signal, instead stopping the instance immediately. This is analogous to simply pulling power from the instance; no notification is sent to the guest.
 */
export const StopTimeoutSeconds = z.preprocess(processResponseBody, z.int().min(0).max(900))

/**
 * View of an Instance
 */
export const Instance = z.preprocess(
  processResponseBody,
  z.object({
    autoRestartCooldownExpiration: z.coerce.date().nullable().optional(),
    autoRestartEnabled: SafeBoolean,
    autoRestartPolicy: InstanceAutoRestartPolicy.nullable().optional(),
    bootDiskId: z.uuid().nullable().optional(),
    cpuPlatform: InstanceCpuPlatform.nullable().optional(),
    description: z.string(),
    enableJumboFrames: SafeBoolean,
    hostname: z.string(),
    id: z.uuid(),
    memory: ByteCount,
    name: Name,
    ncpus: InstanceCpuCount,
    projectId: z.uuid(),
    runState: InstanceState,
    stopTimeoutSeconds: StopTimeoutSeconds,
    timeCreated: z.coerce.date(),
    timeLastAutoRestarted: z.coerce.date().nullable().optional(),
    timeModified: z.coerce.date(),
    timeRunStateUpdated: z.coerce.date(),
  })
)

/**
 * Describe the instance's disks at creation time
 */
export const InstanceDiskAttachment = z.preprocess(
  processResponseBody,
  z.union([
    z.object({
      description: z.string(),
      diskBackend: DiskBackend,
      name: Name,
      size: ByteCount,
      type: z.enum(['create']),
    }),
    z.object({ name: Name, type: z.enum(['attach']) }),
  ])
)

/**
 * A multicast group identifier
 *
 * Can be a UUID, a name, or an IP address
 */
export const MulticastGroupIdentifier = z.preprocess(processResponseBody, z.string())

/**
 * Specification for joining a multicast group with optional source filtering.
 *
 * Used in `InstanceCreate` and `InstanceUpdate` to specify multicast group membership along with per-member source IP configuration.
 */
export const MulticastGroupJoinSpec = z.preprocess(
  processResponseBody,
  z.object({
    group: MulticastGroupIdentifier,
    ipVersion: IpVersion.nullable().default(null),
    sourceIps: z.union([z.ipv4(), z.ipv6()]).array().nullable().default(null),
  })
)

/**
 * How a VPC-private IP address is assigned to a network interface.
 */
export const Ipv4Assignment = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['auto']) }),
    z.object({ type: z.enum(['explicit']), value: z.ipv4() }),
  ])
)

/**
 * Configuration for a network interface's IPv4 addressing.
 */
export const PrivateIpv4StackCreate = z.preprocess(
  processResponseBody,
  z.object({ ip: Ipv4Assignment, transitIps: Ipv4Net.array().default([]) })
)

/**
 * How a VPC-private IP address is assigned to a network interface.
 */
export const Ipv6Assignment = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['auto']) }),
    z.object({ type: z.enum(['explicit']), value: z.ipv6() }),
  ])
)

/**
 * Configuration for a network interface's IPv6 addressing.
 */
export const PrivateIpv6StackCreate = z.preprocess(
  processResponseBody,
  z.object({ ip: Ipv6Assignment, transitIps: Ipv6Net.array().default([]) })
)

/**
 * Create parameters for a network interface's IP stack.
 */
export const PrivateIpStackCreate = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['v4']), value: PrivateIpv4StackCreate }),
    z.object({ type: z.enum(['v6']), value: PrivateIpv6StackCreate }),
    z.object({
      type: z.enum(['dual_stack']),
      value: z.object({ v4: PrivateIpv4StackCreate, v6: PrivateIpv6StackCreate }),
    }),
  ])
)

/**
 * Create-time parameters for an `InstanceNetworkInterface`
 */
export const InstanceNetworkInterfaceCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    ipConfig: PrivateIpStackCreate.default({
      type: 'dual_stack',
      value: {
        v4: { ip: { type: 'auto' }, transitIps: [] },
        v6: { ip: { type: 'auto' }, transitIps: [] },
      },
    }),
    name: Name,
    subnetName: Name,
    vpcName: Name,
  })
)

/**
 * Describes an attachment of an `InstanceNetworkInterface` to an `Instance`, at the time the instance is created.
 */
export const InstanceNetworkInterfaceAttachment = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ params: InstanceNetworkInterfaceCreate.array(), type: z.enum(['create']) }),
    z.object({ type: z.enum(['default_ipv4']) }),
    z.object({ type: z.enum(['default_ipv6']) }),
    z.object({ type: z.enum(['default_dual_stack']) }),
    z.object({ type: z.enum(['none']) }),
  ])
)

/**
 * Create-time parameters for an `Instance`
 */
export const InstanceCreate = z.preprocess(
  processResponseBody,
  z.object({
    antiAffinityGroups: NameOrId.array().default([]),
    autoRestartPolicy: InstanceAutoRestartPolicy.nullable().default(null),
    bootDisk: InstanceDiskAttachment.nullable().default(null),
    cpuPlatform: InstanceCpuPlatform.nullable().default(null),
    description: z.string(),
    disks: InstanceDiskAttachment.array().default([]),
    enableJumboFrames: SafeBoolean.default(false),
    externalIps: ExternalIpCreate.array().default([]),
    hostname: Hostname,
    memory: ByteCount,
    multicastGroups: MulticastGroupJoinSpec.array().default([]),
    name: Name,
    ncpus: InstanceCpuCount,
    networkInterfaces: InstanceNetworkInterfaceAttachment.default({
      type: 'default_dual_stack',
    }),
    sshPublicKeys: NameOrId.array().nullable().optional(),
    start: SafeBoolean.default(true),
    stopTimeoutSeconds: StopTimeoutSeconds.default(0),
    userData: z.string().default(''),
  })
)

/**
 * Parameters for joining an instance to a multicast group.
 *
 * When joining by IP address, the pool containing the multicast IP is auto-discovered from all linked multicast pools.
 */
export const InstanceMulticastGroupJoin = z.preprocess(
  processResponseBody,
  z.object({
    ipVersion: IpVersion.nullable().default(null),
    sourceIps: z.union([z.ipv4(), z.ipv6()]).array().nullable().default(null),
  })
)

/**
 * View of an instance's membership in a multicast group.
 */
export const InstanceMulticastMember = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    instanceId: z.uuid(),
    multicastGroupId: z.uuid(),
    multicastIp: z.union([z.ipv4(), z.ipv6()]),
    name: Name,
    sourceIps: z.union([z.ipv4(), z.ipv6()]).array(),
    state: z.string(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const InstanceMulticastMemberResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: InstanceMulticastMember.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * The VPC-private IPv4 stack for a network interface
 */
export const PrivateIpv4Stack = z.preprocess(
  processResponseBody,
  z.object({ ip: z.ipv4(), transitIps: Ipv4Net.array() })
)

/**
 * The VPC-private IPv6 stack for a network interface
 */
export const PrivateIpv6Stack = z.preprocess(
  processResponseBody,
  z.object({ ip: z.ipv6(), transitIps: Ipv6Net.array() })
)

/**
 * The VPC-private IP stack for a network interface.
 */
export const PrivateIpStack = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['v4']), value: PrivateIpv4Stack }),
    z.object({ type: z.enum(['v6']), value: PrivateIpv6Stack }),
    z.object({
      type: z.enum(['dual_stack']),
      value: z.object({ v4: PrivateIpv4Stack, v6: PrivateIpv6Stack }),
    }),
  ])
)

/**
 * A MAC address
 *
 * A Media Access Control address, in EUI-48 format
 */
export const MacAddr = z.preprocess(
  processResponseBody,
  z
    .string()
    .min(5)
    .max(17)
    .regex(/^([0-9a-fA-F]{0,2}:){5}[0-9a-fA-F]{0,2}$/)
)

/**
 * An `InstanceNetworkInterface` represents a virtual network interface device attached to an instance.
 */
export const InstanceNetworkInterface = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    instanceId: z.uuid(),
    ipStack: PrivateIpStack,
    mac: MacAddr,
    name: Name,
    primary: SafeBoolean,
    subnetId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vpcId: z.uuid(),
  })
)

/**
 * A single page of results
 */
export const InstanceNetworkInterfaceResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: InstanceNetworkInterface.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * Parameters for updating an `InstanceNetworkInterface`
 *
 * Note that modifying IP addresses for an interface is not yet supported, a new interface must be created instead.
 */
export const InstanceNetworkInterfaceUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
    primary: SafeBoolean.default(false),
    transitIps: IpNet.array().default([]),
  })
)

/**
 * A single page of results
 */
export const InstanceResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Instance.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Contents of an Instance's serial console buffer.
 */
export const InstanceSerialConsoleData = z.preprocess(
  processResponseBody,
  z.object({ data: z.int().min(0).max(255).array(), lastByteOffset: LargeInt.min(0) })
)

/**
 * Parameters of an `Instance` that can be reconfigured after creation.
 */
export const InstanceUpdate = z.preprocess(
  processResponseBody,
  z.object({
    autoRestartPolicy: InstanceAutoRestartPolicy.nullable(),
    bootDisk: NameOrId.nullable(),
    cpuPlatform: InstanceCpuPlatform.nullable(),
    enableJumboFrames: SafeBoolean,
    memory: ByteCount,
    multicastGroups: MulticastGroupJoinSpec.array().nullable().default(null),
    ncpus: InstanceCpuCount,
    stopTimeoutSeconds: StopTimeoutSeconds,
  })
)

/**
 * An internet gateway provides a path between VPC networks and external networks.
 */
export const InternetGateway = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vpcId: z.uuid(),
  })
)

/**
 * Create-time parameters for an `InternetGateway`
 */
export const InternetGatewayCreate = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), name: Name })
)

/**
 * An IP address that is attached to an internet gateway
 */
export const InternetGatewayIpAddress = z.preprocess(
  processResponseBody,
  z.object({
    address: z.union([z.ipv4(), z.ipv6()]),
    description: z.string(),
    id: z.uuid(),
    internetGatewayId: z.uuid(),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time identity-related parameters
 */
export const InternetGatewayIpAddressCreate = z.preprocess(
  processResponseBody,
  z.object({ address: z.union([z.ipv4(), z.ipv6()]), description: z.string(), name: Name })
)

/**
 * A single page of results
 */
export const InternetGatewayIpAddressResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: InternetGatewayIpAddress.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * An IP pool that is attached to an internet gateway
 */
export const InternetGatewayIpPool = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    internetGatewayId: z.uuid(),
    ipPoolId: z.uuid(),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time identity-related parameters
 */
export const InternetGatewayIpPoolCreate = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), ipPool: NameOrId, name: Name })
)

/**
 * A single page of results
 */
export const InternetGatewayIpPoolResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: InternetGatewayIpPool.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const InternetGatewayResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: InternetGateway.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Assignment of an IP pool to resources and services.
 */
export const IpPoolAssignment = z.preprocess(
  processResponseBody,
  z.enum(['silos', 'system_services'])
)

/**
 * Type of IP pool.
 */
export const IpPoolType = z.preprocess(
  processResponseBody,
  z.enum(['unicast', 'multicast'])
)

/**
 * A collection of IP ranges.
 */
export const IpPool = z.preprocess(
  processResponseBody,
  z.object({
    assignment: IpPoolAssignment,
    description: z.string(),
    id: z.uuid(),
    ipVersion: IpVersion,
    name: Name,
    poolType: IpPoolType,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Body parameters for reassigning an IP pool.
 */
export const IpPoolAssignParam = z.preprocess(
  processResponseBody,
  z.object({ assignment: IpPoolAssignment })
)

/**
 * Create-time parameters for an `IpPool`.
 *
 * For multicast pools, all ranges must be either Any-Source Multicast (ASM) or Source-Specific Multicast (SSM), but not both. Mixing ASM and SSM ranges in the same pool is not allowed.
 *
 * ASM: IPv4 addresses outside 232.0.0.0/8, IPv6 addresses with flag field != 3 SSM: IPv4 addresses in 232.0.0.0/8, IPv6 addresses with flag field = 3
 */
export const IpPoolCreate = z.preprocess(
  processResponseBody,
  z.object({
    assignment: IpPoolAssignment.default('silos'),
    description: z.string(),
    ipVersion: IpVersion.default('v4'),
    name: Name,
    poolType: IpPoolType.default('unicast'),
  })
)

export const IpPoolLinkSilo = z.preprocess(
  processResponseBody,
  z.object({ isDefault: SafeBoolean, silo: NameOrId })
)

/**
 * A non-decreasing IPv4 address range, inclusive of both ends.
 *
 * The first address must be less than or equal to the last address.
 */
export const Ipv4Range = z.preprocess(
  processResponseBody,
  z.object({ first: z.ipv4(), last: z.ipv4() })
)

/**
 * A non-decreasing IPv6 address range, inclusive of both ends.
 *
 * The first address must be less than or equal to the last address.
 */
export const Ipv6Range = z.preprocess(
  processResponseBody,
  z.object({ first: z.ipv6(), last: z.ipv6() })
)

export const IpRange = z.preprocess(processResponseBody, z.union([Ipv4Range, Ipv6Range]))

export const IpPoolRange = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    ipPoolId: z.uuid(),
    range: IpRange,
    timeCreated: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const IpPoolRangeResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: IpPoolRange.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A single page of results
 */
export const IpPoolResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: IpPool.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A link between an IP pool and a silo that allows one to allocate IPs from the pool within the silo
 */
export const IpPoolSiloLink = z.preprocess(
  processResponseBody,
  z.object({ ipPoolId: z.uuid(), isDefault: SafeBoolean, siloId: z.uuid() })
)

/**
 * A single page of results
 */
export const IpPoolSiloLinkResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: IpPoolSiloLink.array(), nextPage: z.string().nullable().optional() })
)

export const IpPoolSiloUpdate = z.preprocess(
  processResponseBody,
  z.object({ isDefault: SafeBoolean })
)

/**
 * Parameters for updating an IP Pool
 */
export const IpPoolUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * The utilization of IP addresses in a pool.
 *
 * Note that both the count of remaining addresses and the total capacity are integers, reported as floating point numbers. This accommodates allocations larger than a 64-bit integer, which is common with IPv6 address spaces. With very large IP Pools (> 2**53 addresses), integer precision will be lost, in exchange for representing the entire range. In such a case the pool still has many available addresses.
 */
export const IpPoolUtilization = z.preprocess(
  processResponseBody,
  z.object({ capacity: z.number(), remaining: z.number() })
)

/**
 * A range of IP ports
 *
 * An inclusive-inclusive range of IP ports. The second port may be omitted to represent a single port.
 */
export const L4PortRange = z.preprocess(
  processResponseBody,
  z
    .string()
    .min(1)
    .max(11)
    .regex(/^[0-9]{1,5}(-[0-9]{1,5})?$/)
)

/**
 * The forward error correction mode of a link.
 */
export const LinkFec = z.preprocess(processResponseBody, z.enum(['firecode', 'none', 'rs']))

/**
 * The LLDP configuration associated with a port.
 */
export const LldpLinkConfigCreate = z.preprocess(
  processResponseBody,
  z.object({
    chassisId: z.string().nullable().optional(),
    enabled: SafeBoolean,
    linkDescription: z.string().nullable().optional(),
    linkName: z.string().nullable().optional(),
    managementIp: z.union([z.ipv4(), z.ipv6()]).nullable().optional(),
    systemDescription: z.string().nullable().optional(),
    systemName: z.string().nullable().optional(),
  })
)

/**
 * The speed of a link.
 */
export const LinkSpeed = z.preprocess(
  processResponseBody,
  z.enum([
    'speed0_g',
    'speed1_g',
    'speed10_g',
    'speed25_g',
    'speed40_g',
    'speed50_g',
    'speed100_g',
    'speed200_g',
    'speed400_g',
  ])
)

/**
 * Per-port tx-eq overrides.  This can be used to fine-tune the transceiver equalization settings to improve signal integrity.
 */
export const TxEqConfig = z.preprocess(
  processResponseBody,
  z.object({
    main: z.int().min(-2147483648).max(2147483647).nullable().optional(),
    post1: z.int().min(-2147483648).max(2147483647).nullable().optional(),
    post2: z.int().min(-2147483648).max(2147483647).nullable().optional(),
    pre1: z.int().min(-2147483648).max(2147483647).nullable().optional(),
    pre2: z.int().min(-2147483648).max(2147483647).nullable().optional(),
  })
)

/**
 * Switch link configuration.
 */
export const LinkConfigCreate = z.preprocess(
  processResponseBody,
  z.object({
    autoneg: SafeBoolean,
    fec: LinkFec.nullable().optional(),
    linkName: Name,
    lldp: LldpLinkConfigCreate,
    mtu: z.int().min(0).max(65535),
    speed: LinkSpeed,
    txEq: TxEqConfig.nullable().optional(),
  })
)

/**
 * Contextualizes a link's failure mode.
 */
export const LinkFault = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['flap']), value: z.string() }),
    z.object({ type: z.enum(['autoneg']), value: z.string() }),
    z.object({ type: z.enum(['injected']), value: z.string() }),
  ])
)

/**
 * The state of a data link with a peer.
 */
export const LinkState = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['config_error']), value: z.string() }),
    z.object({ type: z.enum(['up']) }),
    z.object({ type: z.enum(['down']) }),
    z.object({ type: z.enum(['faulted']), value: LinkFault }),
    z.object({ type: z.enum(['unknown']) }),
  ])
)

/**
 * Physical medium for the link.
 */
export const PortMedia = z.preprocess(
  processResponseBody,
  z.enum(['copper', 'optical', 'cpu', 'none', 'unknown'])
)

/**
 * Summarizes properties of an ethernet-capable link within a switch port.
 */
export const LinkView = z.preprocess(
  processResponseBody,
  z.object({
    autoneg: SafeBoolean,
    enabled: SafeBoolean,
    fec: LinkFec.nullable().optional(),
    fsmState: z.string(),
    kr: SafeBoolean,
    linkState: LinkState,
    mac: MacAddr,
    media: PortMedia,
    presence: SafeBoolean,
    speed: LinkSpeed,
  })
)

/**
 * The port or interface through which an LLDP neighbor's address may be reached.
 */
export const LldpInterfaceNum = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['unknown']), value: z.int().min(0).max(4294967295) }),
    z.object({ type: z.enum(['if_index']), value: z.int().min(0).max(4294967295) }),
    z.object({ type: z.enum(['port_number']), value: z.int().min(0).max(4294967295) }),
  ])
)

/**
 * A link layer discovery protocol (LLDP) service configuration.
 */
export const LldpLinkConfig = z.preprocess(
  processResponseBody,
  z.object({
    chassisId: z.string().nullable().optional(),
    enabled: SafeBoolean,
    id: z.uuid(),
    linkDescription: z.string().nullable().optional(),
    linkName: z.string().nullable().optional(),
    managementIp: z.union([z.ipv4(), z.ipv6()]).nullable().optional(),
    systemDescription: z.string().nullable().optional(),
    systemName: z.string().nullable().optional(),
  })
)

/**
 * The address by which an LLDP neighbor may be reached.
 */
export const LldpNetworkAddress = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['ip_addr']), value: z.union([z.ipv4(), z.ipv6()]) }),
    z.object({ type: z.enum(['ieee802']), value: z.int().min(0).max(255).array() }),
  ])
)

/**
 * Identifies the address and port/interface by which an LLDP peer may be reached.
 */
export const LldpManagementAddress = z.preprocess(
  processResponseBody,
  z.object({
    addr: LldpNetworkAddress,
    interfaceNum: LldpInterfaceNum,
    oid: z.int().min(0).max(255).array(),
  })
)

/**
 * Information about LLDP advertisements from other network entities directly connected to a switch port. This structure contains both metadata about when and where the neighbor was seen, as well as the specific information the neighbor was advertising.
 */
export const LldpNeighbor = z.preprocess(
  processResponseBody,
  z.object({
    chassisId: z.string(),
    firstSeen: z.coerce.date(),
    lastSeen: z.coerce.date(),
    linkDescription: z.string().nullable().optional(),
    linkName: z.string(),
    localPort: z.string(),
    managementAddrs: LldpManagementAddress.array(),
    systemDescription: z.string().nullable().optional(),
    systemName: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const LldpNeighborResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: LldpNeighbor.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A loopback address is an address that is assigned to a rack switch but is not associated with any particular port.
 */
export const LoopbackAddress = z.preprocess(
  processResponseBody,
  z.object({
    address: IpNet,
    addressLotBlockId: z.uuid(),
    id: z.uuid(),
    rackId: z.uuid(),
    switchSlot: SwitchSlot,
  })
)

/**
 * Parameters for creating a loopback address on a particular rack switch.
 */
export const LoopbackAddressCreate = z.preprocess(
  processResponseBody,
  z.object({
    address: z.union([z.ipv4(), z.ipv6()]),
    addressLot: NameOrId,
    anycast: SafeBoolean,
    mask: z.int().min(0).max(255),
    rackId: z.uuid(),
    switchSlot: SwitchSlot,
  })
)

/**
 * A single page of results
 */
export const LoopbackAddressResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: LoopbackAddress.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A `Measurement` is a timestamped datum from a single metric
 */
export const Measurement = z.preprocess(
  processResponseBody,
  z.object({ datum: Datum, timestamp: z.coerce.date() })
)

/**
 * A single page of results
 */
export const MeasurementResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Measurement.array(), nextPage: z.string().nullable().optional() })
)

/**
 * The type of the metric itself, indicating what its values represent.
 */
export const MetricType = z.preprocess(
  processResponseBody,
  z.enum(['gauge', 'delta', 'cumulative'])
)

/**
 * View of a Multicast Group
 */
export const MulticastGroup = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    hasAnySourceMember: SafeBoolean,
    id: z.uuid(),
    ipPoolId: z.uuid(),
    multicastIp: z.union([z.ipv4(), z.ipv6()]),
    name: Name,
    sourceIps: z.union([z.ipv4(), z.ipv6()]).array(),
    state: z.string(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * View of a multicast group member.
 *
 * A member is either an instance or an instrumentation probe. The `kind` field is `instance` or `probe` and determines whether the member has an `instance_id` or a `probe_id`.
 */
export const MulticastGroupMember = z.preprocess(
  processResponseBody,
  z.union([
    z.object({
      description: z.string(),
      id: z.uuid(),
      instanceId: z.uuid(),
      kind: z.enum(['instance']),
      multicastGroupId: z.uuid(),
      multicastIp: z.union([z.ipv4(), z.ipv6()]),
      name: Name,
      sourceIps: z.union([z.ipv4(), z.ipv6()]).array(),
      state: z.string(),
      timeCreated: z.coerce.date(),
      timeModified: z.coerce.date(),
    }),
    z.object({
      description: z.string(),
      id: z.uuid(),
      kind: z.enum(['probe']),
      multicastGroupId: z.uuid(),
      multicastIp: z.union([z.ipv4(), z.ipv6()]),
      name: Name,
      probeId: z.uuid(),
      sourceIps: z.union([z.ipv4(), z.ipv6()]).array(),
      state: z.string(),
      timeCreated: z.coerce.date(),
      timeModified: z.coerce.date(),
    }),
  ])
)

/**
 * A single page of results
 */
export const MulticastGroupMemberResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: MulticastGroupMember.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const MulticastGroupResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: MulticastGroup.array(), nextPage: z.string().nullable().optional() })
)

/**
 * VPC-private IPv4 configuration for a network interface.
 */
export const PrivateIpv4Config = z.preprocess(
  processResponseBody,
  z.object({ ip: z.ipv4(), subnet: Ipv4Net, transitIps: Ipv4Net.array().default([]) })
)

/**
 * VPC-private IPv6 configuration for a network interface.
 */
export const PrivateIpv6Config = z.preprocess(
  processResponseBody,
  z.object({ ip: z.ipv6(), subnet: Ipv6Net, transitIps: Ipv6Net.array() })
)

/**
 * VPC-private IP address configuration for a network interface.
 */
export const PrivateIpConfig = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['v4']), value: PrivateIpv4Config }),
    z.object({ type: z.enum(['v6']), value: PrivateIpv6Config }),
    z.object({
      type: z.enum(['dual_stack']),
      value: z.object({ v4: PrivateIpv4Config, v6: PrivateIpv6Config }),
    }),
  ])
)

/**
 * The type of network interface
 */
export const NetworkInterfaceKind = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ id: z.uuid(), type: z.enum(['instance']) }),
    z.object({ id: z.uuid(), type: z.enum(['service']) }),
    z.object({ id: z.uuid(), type: z.enum(['probe']) }),
  ])
)

/**
 * A Geneve Virtual Network Identifier
 */
export const Vni = z.preprocess(processResponseBody, z.int().min(0).max(4294967295))

/**
 * Information required to construct a virtual network interface
 */
export const NetworkInterface = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    ipConfig: PrivateIpConfig,
    kind: NetworkInterfaceKind,
    mac: MacAddr,
    name: Name,
    primary: SafeBoolean,
    slot: z.int().min(0).max(255),
    vni: Vni,
  })
)

/**
 * What the system is doing at a high level, as summarized for operators
 *
 * The `status_summary` and `status_support_details` fields of `OperatorNotes` describe the status in more detail.
 */
export const OperatorStatus = z.preprocess(
  processResponseBody,
  z.enum([
    'at_rest',
    'busy',
    'waiting_for_mupdate_resolution',
    'waiting_for_update',
    'unknown',
  ])
)

/**
 * Summary of what the system is doing, intended for operators
 *
 * This is a best-effort debugging aid that may be incomplete or even misleading. (It should not be incorrect. However, the system is often waiting for multiple things to happen and the one reported here may not always be the most salient.)
 */
export const OperatorNotes = z.preprocess(
  processResponseBody,
  z.object({
    status: OperatorStatus,
    statusSummary: z.string(),
    statusSupportDetails: z.string().nullable().optional(),
    timeUpdated: z.coerce.date(),
  })
)

/**
 * List of data values for one timeseries.
 *
 * Each element is an option, where `None` represents a missing sample.
 */
export const ValueArray = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['integer']), values: LargeInt.nullable().array() }),
    z.object({ type: z.enum(['double']), values: z.number().nullable().array() }),
    z.object({ type: z.enum(['boolean']), values: SafeBoolean.nullable().array() }),
    z.object({ type: z.enum(['string']), values: z.string().nullable().array() }),
    z.object({
      type: z.enum(['integer_distribution']),
      values: Distributionint64.nullable().array(),
    }),
    z.object({
      type: z.enum(['double_distribution']),
      values: Distributiondouble.nullable().array(),
    }),
  ])
)

/**
 * A single list of values, for one dimension of a timeseries.
 */
export const Values = z.preprocess(
  processResponseBody,
  z.object({ metricType: MetricType, values: ValueArray })
)

/**
 * Timepoints and values for one timeseries.
 */
export const Points = z.preprocess(
  processResponseBody,
  z.object({
    startTimes: z.coerce.date().array().nullable().optional(),
    timestamps: z.coerce.date().array(),
    values: Values.array(),
  })
)

/**
 * A timeseries contains a timestamped set of values from one source.
 *
 * This includes the typed key-value pairs that uniquely identify it, and the set of timestamps and data values from it.
 */
export const Timeseries = z.preprocess(
  processResponseBody,
  z.object({ fields: z.record(z.string(), FieldValue), points: Points })
)

/**
 * A table represents one or more timeseries with the same schema.
 *
 * A table is the result of an OxQL query. It contains a name, usually the name of the timeseries schema from which the data is derived, and any number of timeseries, which contain the actual data.
 */
export const OxqlTable = z.preprocess(
  processResponseBody,
  z.object({ name: z.string(), timeseries: Timeseries.array() })
)

/**
 * The result of a successful OxQL query.
 */
export const OxqlQueryResult = z.preprocess(
  processResponseBody,
  z.object({ tables: OxqlTable.array() })
)

/**
 * A password used to authenticate a user
 *
 * Passwords may be subject to additional constraints.
 */
export const Password = z.preprocess(processResponseBody, z.string().max(512))

/**
 * Describes the form factor of physical disks.
 */
export const PhysicalDiskKind = z.preprocess(processResponseBody, z.enum(['m2', 'u2']))

/**
 * The operator-defined policy of a physical disk.
 */
export const PhysicalDiskPolicy = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ kind: z.enum(['in_service']) }),
    z.object({ kind: z.enum(['expunged']) }),
  ])
)

/**
 * The current state of the disk, as determined by Nexus.
 */
export const PhysicalDiskState = z.preprocess(
  processResponseBody,
  z.enum(['active', 'decommissioned'])
)

/**
 * View of a Physical Disk
 *
 * Physical disks reside in a particular sled and are used to store both Instance Disk data as well as internal metadata.
 */
export const PhysicalDisk = z.preprocess(
  processResponseBody,
  z.object({
    formFactor: PhysicalDiskKind,
    id: z.uuid(),
    model: z.string(),
    policy: PhysicalDiskPolicy,
    serial: z.string(),
    sledId: z.uuid().nullable().optional(),
    state: PhysicalDiskState,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vendor: z.string(),
  })
)

/**
 * The unique identity of a physical disk provided by the manufacturer
 */
export const PhysicalDiskManufacturerIdentity = z.preprocess(
  processResponseBody,
  z.object({ model: z.string(), serial: z.string(), vendor: z.string() })
)

export const PhysicalDiskAdoptionRequestUuid = z.preprocess(processResponseBody, z.uuid())

/**
 * A request to adopt a physical disk into the control plane
 */
export const PhysicalDiskAdoptionRequest = z.preprocess(
  processResponseBody,
  z.object({
    diskId: PhysicalDiskManufacturerIdentity,
    id: PhysicalDiskAdoptionRequestUuid,
    timeCreated: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const PhysicalDiskAdoptionRequestResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: PhysicalDiskAdoptionRequest.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const PhysicalDiskResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: PhysicalDisk.array(), nextPage: z.string().nullable().optional() })
)

export const PingStatus = z.preprocess(processResponseBody, z.enum(['ok']))

export const Ping = z.preprocess(processResponseBody, z.object({ status: PingStatus }))

/**
 * A networking probe
 */
export const Probe = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    sled: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create time parameters for probes.
 */
export const ProbeCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    name: Name,
    poolSelector: PoolSelector.default({ ipVersion: null, type: 'auto' }),
    sled: z.uuid(),
  })
)

export const ProbeExternalIpKind = z.preprocess(
  processResponseBody,
  z.enum(['snat', 'floating', 'ephemeral'])
)

export const ProbeExternalIp = z.preprocess(
  processResponseBody,
  z.object({
    firstPort: z.int().min(0).max(65535),
    ip: z.union([z.ipv4(), z.ipv6()]),
    kind: ProbeExternalIpKind,
    lastPort: z.int().min(0).max(65535),
  })
)

export const ProbeInfo = z.preprocess(
  processResponseBody,
  z.object({
    externalIps: ProbeExternalIp.array(),
    id: z.uuid(),
    interface: NetworkInterface,
    name: Name,
    sled: z.uuid(),
  })
)

/**
 * A single page of results
 */
export const ProbeInfoResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: ProbeInfo.array(), nextPage: z.string().nullable().optional() })
)

/**
 * The state of a problem, and any details specific to that state.
 */
export const ProblemStatus = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ state: z.enum(['active']) }),
    z.object({
      resolution: z.string(),
      state: z.enum(['resolved']),
      timeResolved: z.coerce.date(),
    }),
  ])
)

/**
 * An active or resolved problem detected by the fault management subsystem.
 *
 * Problems describe conditions in which some aspect of the system's operation is degraded. A problem is either *active*, if the condition is still ongoing, or *resolved*, once the fault management system has determined that the system is no longer impacted. The `status` field indicates whether a given problem is active or has been resolved. Resolved problems remain accessible for historical purposes.
 *
 * A problem's *impacts* refers to the resources which are affected by an active problem at a given time. Both hardware resources (e.g. sleds, physical disks, switches, et cetera) and user-created virtual resources (e.g. instances, virtual disks, and so on) may be impacted by a problem. The list of impacted resources may change over time, as the system detects additional impacted resources, or as resources recover due to automated or operator response to the problem. To view the list of resources currently impacted by a problem, use the `problem_impact_list` API endpoint.
 *
 * Problems may cause, and may be caused by, other problems. A problem may have multiple causes, and may result in any number of other problems. The resolution of a problem that causes other problems may, or may not, result in the resolution of the caused problems, depending on the nature of the problem. Conversely, problems caused by another problem may be resolved without resolving the causing problem, again depending on the nature of the particular issue. Use the `problem_cause_list` and `problem_consequences_list` API endpoints to list any problems causing or caused by a given problem, respectively.
 *
 * Alerts provide notifications regarding events that occurred over the course of an active problem. To view the list of alerts generated by a problem, use the `problem_alert_list` API endpoint. This list may be sorted by the alert's timestamp to provide a chronological view of the problem.
 *
 * Support bundles may be attached to a problem to provide additional diagnostic data for operators and Oxide support. Use the `problem_support_bundle_list` API endpoint to list the support bundles attached to a problem.
 */
export const Problem = z.preprocess(
  processResponseBody,
  z.object({
    actionRequired: z.string(),
    class: z.string(),
    code: z.int().min(0).max(4294967295),
    description: z.string(),
    id: z.uuid(),
    revision: LargeInt.min(0),
    status: ProblemStatus,
    summary: z.string(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A resource impacted by a problem.
 */
export const ProblemImpact = z.preprocess(
  processResponseBody,
  z.object({
    problemId: z.uuid(),
    reason: z.string(),
    resource: ImpactedResource,
    revisionAdded: LargeInt.min(0),
    state: ImpactState,
    timeDetected: z.coerce.date(),
    timeStateChanged: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const ProblemImpactResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: ProblemImpact.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A single page of results
 */
export const ProblemResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Problem.array(), nextPage: z.string().nullable().optional() })
)

/**
 * The state of a problem.
 */
export const ProblemState = z.preprocess(
  processResponseBody,
  z.enum(['active', 'resolved'])
)

/**
 * View of a Project
 */
export const Project = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Default resources to create in the default subnet
 *
 * Including this object in the request creates the default subnet. A subnet has no default resources yet, so the object is always empty.
 */
export const SubnetCreateDefaults = z.preprocess(
  processResponseBody,
  z.record(z.string(), z.unknown())
)

/**
 * Default resources to create in a VPC
 *
 * Each field corresponds to one resource. Set a field to an object to create that resource. Omit it or pass `null` to skip it.
 *
 * This does not affect the system router, default firewall rules, or default internet gateway, which are always created and do not block deletion of the VPC.
 */
export const VpcCreateDefaults = z.preprocess(
  processResponseBody,
  z.object({ subnet: SubnetCreateDefaults.nullable().optional() })
)

/**
 * Default resources to create in a VPC
 */
export const VpcCreateDefaultsSelection = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['all']) }),
    z.object({ defaults: VpcCreateDefaults, type: z.enum(['explicit']) }),
  ])
)

/**
 * Default resources to create in a project
 *
 * Each field corresponds to one resource. Set a field to an object to create that resource. Omit it or pass `null` to skip it.
 */
export const ProjectCreateDefaults = z.preprocess(
  processResponseBody,
  z.object({ vpc: VpcCreateDefaultsSelection.nullable().optional() })
)

/**
 * Create-time parameters for a `Project`
 */
export const ProjectCreate = z.preprocess(
  processResponseBody,
  z.object({
    defaults: ProjectCreateDefaults.nullable().optional(),
    description: z.string(),
    name: Name,
  })
)

/**
 * A single page of results
 */
export const ProjectResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Project.array(), nextPage: z.string().nullable().optional() })
)

export const ProjectRole = z.preprocess(
  processResponseBody,
  z.enum(['admin', 'collaborator', 'limited_collaborator', 'viewer'])
)

/**
 * Describes the assignment of a particular role on a particular resource to a particular identity (user, group, etc.)
 *
 * The resource is not part of this structure.  Rather, `RoleAssignment`s are put into a `Policy` and that Policy is applied to a particular resource.
 */
export const ProjectRoleRoleAssignment = z.preprocess(
  processResponseBody,
  z.object({ identityId: z.uuid(), identityType: IdentityType, roleName: ProjectRole })
)

/**
 * Policy for a particular resource
 *
 * Note that the Policy only describes access granted explicitly for this resource.  The policies of parent resources can also cause a user to have access to this resource.
 */
export const ProjectRolePolicy = z.preprocess(
  processResponseBody,
  z.object({ roleAssignments: ProjectRoleRoleAssignment.array() })
)

/**
 * Updateable properties of a `Project`
 */
export const ProjectUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * View of a Rack
 */
export const Rack = z.preprocess(
  processResponseBody,
  z.object({ id: z.uuid(), timeCreated: z.coerce.date(), timeModified: z.coerce.date() })
)

/**
 * Instructs the system to override safety checks when adding a sled
 */
export const SledAddPrecheckOverrides = z.preprocess(
  processResponseBody,
  z.object({
    allowUnverifiedSledSoftware: SafeBoolean.default(false),
    allowWithoutSettledTargetRelease: SafeBoolean.default(false),
  })
)

export const RackMembershipAddSledsRequest = z.preprocess(
  processResponseBody,
  z.object({
    overridePrechecks: SledAddPrecheckOverrides.default({
      allowUnverifiedSledSoftware: false,
      allowWithoutSettledTargetRelease: false,
    }),
    sledIds: BaseboardId.array().refine(...uniqueItems),
  })
)

export const RackMembershipChangeState = z.preprocess(
  processResponseBody,
  z.enum(['in_progress', 'committed', 'aborted'])
)

/**
 * A unique, monotonically increasing number representing the set of active sleds in a rack at a given point in time.
 */
export const RackMembershipVersion = z.preprocess(processResponseBody, LargeInt.min(0))

/**
 * Status of the rack membership uniquely identified by the (rack_id, version) pair
 */
export const RackMembershipStatus = z.preprocess(
  processResponseBody,
  z.object({
    members: BaseboardId.array().refine(...uniqueItems),
    rackId: z.uuid(),
    state: RackMembershipChangeState,
    timeAborted: z.coerce.date().nullable().optional(),
    timeCommitted: z.coerce.date().nullable().optional(),
    timeCreated: z.coerce.date(),
    unacknowledgedMembers: BaseboardId.array().refine(...uniqueItems),
    version: RackMembershipVersion,
  })
)

/**
 * A single page of results
 */
export const RackResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Rack.array(), nextPage: z.string().nullable().optional() })
)

export const RackUuid = z.preprocess(processResponseBody, z.uuid())

/**
 * Unadopted rack to add to the regional cluster.
 */
export const RackToAdopt = z.preprocess(processResponseBody, z.object({ rackId: RackUuid }))

/**
 * A transceiver power measurement.
 */
export const ReceiverPower = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['average']), value: z.number() }),
    z.object({ type: z.enum(['peak_to_peak']), value: z.number() }),
  ])
)

/**
 * A problem that is a cause or consequence of another problem
 */
export const RelatedProblem = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    reason: z.string(),
    revisionAdded: LargeInt.min(0),
    state: ProblemState,
  })
)

/**
 * A single page of results
 */
export const RelatedProblemResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: RelatedProblem.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A route to a destination network through a gateway address.
 */
export const Route = z.preprocess(
  processResponseBody,
  z.object({
    dst: IpNet,
    gw: z.union([z.ipv4(), z.ipv6()]),
    ribPriority: z.int().min(0).max(255).nullable().optional(),
    vid: z.int().min(0).max(65535).nullable().optional(),
  })
)

/**
 * Route configuration data associated with a switch port configuration.
 */
export const RouteConfig = z.preprocess(
  processResponseBody,
  z.object({ linkName: Name, routes: Route.array() })
)

/**
 * A `RouteDestination` is used to match traffic with a routing rule based on the destination of that traffic.
 *
 * When traffic is to be sent to a destination that is within a given `RouteDestination`, the corresponding `RouterRoute` applies, and traffic will be forward to the `RouteTarget` for that rule.
 */
export const RouteDestination = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['ip']), value: z.union([z.ipv4(), z.ipv6()]) }),
    z.object({ type: z.enum(['ip_net']), value: IpNet }),
    z.object({ type: z.enum(['vpc']), value: Name }),
    z.object({ type: z.enum(['subnet']), value: Name }),
  ])
)

/**
 * A `RouteTarget` describes the possible locations that traffic matching a route destination can be sent.
 */
export const RouteTarget = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['ip']), value: z.union([z.ipv4(), z.ipv6()]) }),
    z.object({ type: z.enum(['vpc']), value: Name }),
    z.object({ type: z.enum(['subnet']), value: Name }),
    z.object({ type: z.enum(['instance']), value: Name }),
    z.object({ type: z.enum(['internet_gateway']), value: Name }),
    z.object({ type: z.enum(['drop']) }),
  ])
)

/**
 * The kind of a `RouterRoute`
 *
 * The kind determines certain attributes such as if the route is modifiable and describes how or where the route was created.
 */
export const RouterRouteKind = z.preprocess(
  processResponseBody,
  z.enum(['default', 'vpc_subnet', 'vpc_peering', 'custom'])
)

/**
 * A route defines a rule that governs where traffic should be sent based on its destination.
 */
export const RouterRoute = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    destination: RouteDestination,
    id: z.uuid(),
    kind: RouterRouteKind,
    name: Name,
    target: RouteTarget,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vpcRouterId: z.uuid(),
  })
)

/**
 * Create-time parameters for a `RouterRoute`
 */
export const RouterRouteCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    destination: RouteDestination,
    name: Name,
    target: RouteTarget,
  })
)

/**
 * A single page of results
 */
export const RouterRouteResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: RouterRoute.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Updateable properties of a `RouterRoute`
 */
export const RouterRouteUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    destination: RouteDestination,
    name: Name.nullable().optional(),
    target: RouteTarget,
  })
)

/**
 * A SAML identity provider
 */
export const SamlIdentityProvider = z.preprocess(
  processResponseBody,
  z.object({
    acsUrl: z.string(),
    description: z.string(),
    groupAttributeName: z.string().nullable().optional(),
    id: z.uuid(),
    idpEntityId: z.string(),
    name: Name,
    publicCert: z.string().nullable().optional(),
    sloUrl: z.string(),
    spClientId: z.string(),
    technicalContactEmail: z.string(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time identity-related parameters
 */
export const SamlIdentityProviderCreate = z.preprocess(
  processResponseBody,
  z.object({
    acsUrl: z.string(),
    description: z.string(),
    groupAttributeName: z.string().nullable().optional(),
    idpEntityId: z.string(),
    idpMetadataSource: IdpMetadataSource,
    name: Name,
    signingKeypair: DerEncodedKeyPair.nullable().default(null),
    sloUrl: z.string(),
    spClientId: z.string(),
    technicalContactEmail: z.string(),
  })
)

export const ScimClientBearerToken = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    timeCreated: z.coerce.date(),
    timeExpires: z.coerce.date().nullable().optional(),
  })
)

/**
 * The POST response is the only time the generated bearer token is returned to the client.
 */
export const ScimClientBearerTokenValue = z.preprocess(
  processResponseBody,
  z.object({
    bearerToken: z.string(),
    id: z.uuid(),
    timeCreated: z.coerce.date(),
    timeExpires: z.coerce.date().nullable().optional(),
  })
)

/**
 * Configuration of inbound ICMP allowed by API services.
 */
export const ServiceIcmpConfig = z.preprocess(
  processResponseBody,
  z.object({ enabled: SafeBoolean })
)

/**
 * Parameters for PUT requests to `/v1/system/update/target-release`.
 */
export const SetTargetReleaseParams = z.preprocess(
  processResponseBody,
  z.object({
    systemVersion: z
      .string()
      .regex(
        /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
      ),
  })
)

/**
 * Describes how identities are managed and users are authenticated in this Silo
 */
export const SiloIdentityMode = z.preprocess(
  processResponseBody,
  z.enum(['saml_jit', 'local_only', 'saml_scim'])
)

/**
 * View of a Silo
 *
 * A Silo is the highest level unit of isolation.
 */
export const Silo = z.preprocess(
  processResponseBody,
  z.object({
    adminGroupName: z.string().nullable().optional(),
    description: z.string(),
    discoverable: SafeBoolean,
    id: z.uuid(),
    identityMode: SiloIdentityMode,
    mappedFleetRoles: z.record(z.string(), FleetRole.array().refine(...uniqueItems)),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * View of silo authentication settings
 */
export const SiloAuthSettings = z.preprocess(
  processResponseBody,
  z.object({
    agreementText: z.string().nullable().optional(),
    deviceTokenMaxTtlSeconds: z.int().min(0).max(4294967295).nullable().optional(),
    siloId: z.uuid(),
  })
)

/**
 * Updateable properties of a silo's settings.
 */
export const SiloAuthSettingsUpdate = z.preprocess(
  processResponseBody,
  z.object({
    agreementText: z.string().nullable(),
    deviceTokenMaxTtlSeconds: z.int().min(1).max(4294967295).nullable(),
  })
)

/**
 * The amount of provisionable resources for a Silo
 */
export const SiloQuotasCreate = z.preprocess(
  processResponseBody,
  z.object({ cpus: LargeInt, memory: ByteCount, storage: ByteCount })
)

/**
 * Create-time parameters for a `Silo`
 */
export const SiloCreate = z.preprocess(
  processResponseBody,
  z.object({
    adminGroupName: z.string().nullable().optional(),
    description: z.string(),
    identityMode: SiloIdentityMode,
    mappedFleetRoles: z.record(z.string(), FleetRole.array().refine(...uniqueItems)),
    name: Name,
    quotas: SiloQuotasCreate,
    tlsCertificates: CertificateCreate.array(),
  })
)

/**
 * An IP pool in the context of a silo
 */
export const SiloIpPool = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    ipVersion: IpVersion,
    isDefault: SafeBoolean,
    name: Name,
    poolType: IpPoolType,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const SiloIpPoolResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SiloIpPool.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Login agreement for a silo.
 */
export const SiloLoginAgreement = z.preprocess(
  processResponseBody,
  z.object({ agreementText: z.string().nullable().optional() })
)

/**
 * A collection of resource counts used to set the virtual capacity of a silo
 */
export const SiloQuotas = z.preprocess(
  processResponseBody,
  z.object({ cpus: LargeInt, memory: ByteCount, siloId: z.uuid(), storage: ByteCount })
)

/**
 * A single page of results
 */
export const SiloQuotasResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SiloQuotas.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Updateable properties of a Silo's resource limits. If a value is omitted it will not be updated.
 */
export const SiloQuotasUpdate = z.preprocess(
  processResponseBody,
  z.object({
    cpus: LargeInt.nullable().optional(),
    memory: ByteCount.nullable().optional(),
    storage: ByteCount.nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const SiloResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Silo.array(), nextPage: z.string().nullable().optional() })
)

export const SiloRole = z.preprocess(
  processResponseBody,
  z.enum(['admin', 'collaborator', 'limited_collaborator', 'viewer'])
)

/**
 * Describes the assignment of a particular role on a particular resource to a particular identity (user, group, etc.)
 *
 * The resource is not part of this structure.  Rather, `RoleAssignment`s are put into a `Policy` and that Policy is applied to a particular resource.
 */
export const SiloRoleRoleAssignment = z.preprocess(
  processResponseBody,
  z.object({ identityId: z.uuid(), identityType: IdentityType, roleName: SiloRole })
)

/**
 * Policy for a particular resource
 *
 * Note that the Policy only describes access granted explicitly for this resource.  The policies of parent resources can also cause a user to have access to this resource.
 */
export const SiloRolePolicy = z.preprocess(
  processResponseBody,
  z.object({ roleAssignments: SiloRoleRoleAssignment.array() })
)

/**
 * A subnet pool in the context of a silo
 */
export const SiloSubnetPool = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    ipVersion: IpVersion,
    isDefault: SafeBoolean,
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const SiloSubnetPoolResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SiloSubnetPool.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A collection of resource counts used to describe capacity and utilization
 */
export const VirtualResourceCounts = z.preprocess(
  processResponseBody,
  z.object({ cpus: LargeInt, memory: ByteCount, storage: ByteCount })
)

/**
 * View of a silo's resource utilization and capacity
 */
export const SiloUtilization = z.preprocess(
  processResponseBody,
  z.object({
    allocated: VirtualResourceCounts,
    provisioned: VirtualResourceCounts,
    siloId: z.uuid(),
    siloName: Name,
  })
)

/**
 * A single page of results
 */
export const SiloUtilizationResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SiloUtilization.array(), nextPage: z.string().nullable().optional() })
)

/**
 * The operator-defined provision policy of a sled.
 *
 * This controls whether new resources are going to be provisioned on this sled.
 */
export const SledProvisionPolicy = z.preprocess(
  processResponseBody,
  z.enum(['provisionable', 'non_provisionable'])
)

/**
 * The operator-defined policy of a sled.
 */
export const SledPolicy = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ kind: z.enum(['in_service']), provisionPolicy: SledProvisionPolicy }),
    z.object({ kind: z.enum(['expunged']) }),
  ])
)

/**
 * The current state of the sled.
 */
export const SledState = z.preprocess(
  processResponseBody,
  z.enum(['active', 'decommissioned'])
)

/**
 * An operator's view of a Sled.
 */
export const Sled = z.preprocess(
  processResponseBody,
  z.object({
    baseboard: Baseboard,
    id: z.uuid(),
    policy: SledPolicy,
    rackId: z.uuid(),
    slot: z.int().min(0).max(65535).nullable().optional(),
    state: SledState,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    usableHardwareThreads: z.int().min(0).max(4294967295),
    usablePhysicalRam: ByteCount,
  })
)

/**
 * Overrides for limits on expunging a sled
 */
export const SledExpungeLimitOverrides = z.preprocess(
  processResponseBody,
  z.object({ maxCrucibleResources: z.int().min(0).max(4294967295).default(50) })
)

/**
 * Parameters for expunging a sled
 */
export const SledExpunge = z.preprocess(
  processResponseBody,
  z.object({
    overrideLimits: SledExpungeLimitOverrides.default({ maxCrucibleResources: 50 }),
    serial: z.string(),
  })
)

/**
 * How the system learned which cubby the sled of an expunge request is in
 *
 * Only the most recent source is kept. For example, if a sled is found in a different cubby after it was found in inventory, the source becomes `relocated`.
 */
export const SledExpungeCubbySource = z.preprocess(
  processResponseBody,
  z.enum(['inventory', 'found_after_absent', 'relocated'])
)

/**
 * Cubby where the sled being expunged was last known to be, and how the system learned that
 */
export const SledExpungeCubby = z.preprocess(
  processResponseBody,
  z.object({ slot: z.int().min(0).max(65535), source: SledExpungeCubbySource })
)

/**
 * Result of powering off the sled of an expunge request
 *
 * The system powers a sled off before it expunges the sled. It first looks in the cubby where the sled was last seen. If the sled isn't there, it checks every sled cubby in the rack that holds a powered-on sled. The system keeps retrying until it has powered the sled off, has found it already powered off, or has identified every powered-on sled in the rack as some other sled.
 *
 * Every outcome except `not_found` names the cubby the sled was found in. `not_found` names the cubby the sled was last known to be in, if there is one.
 */
export const SledExpungePowerOffOutcome = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ cubby: SledExpungeCubby, type: z.enum(['powered_off']) }),
    z.object({ cubby: SledExpungeCubby, type: z.enum(['already_off']) }),
    z.object({
      lastKnownCubby: SledExpungeCubby.nullable().optional(),
      type: z.enum(['not_found']),
    }),
  ])
)

/**
 * For a failed request, whether the power-off step finished before the request failed
 */
export const SledExpungePowerOffProgress = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ cubby: SledExpungeCubby.nullable().optional(), type: z.enum(['pending']) }),
    z.object({ outcome: SledExpungePowerOffOutcome, type: z.enum(['settled']) }),
  ])
)

export const SledExpungeRequestUuid = z.preprocess(processResponseBody, z.uuid())

export const SledUuid = z.preprocess(processResponseBody, z.uuid())

/**
 * State of a sled expunge request, with the details specific to that state
 *
 * A request starts in `waiting_for_rack_membership_change`, and then moves through `powering_off` and `expunging` to `done`. A request can instead end as `aborted` or `failed`. The `done`, `aborted` and `failed` states are final.
 */
export const SledExpungeRequestState = z.preprocess(
  processResponseBody,
  z.union([
    z.object({
      cubby: SledExpungeCubby.nullable().optional(),
      lastError: z.string().nullable().optional(),
      state: z.enum(['waiting_for_rack_membership_change']),
    }),
    z.object({
      cubby: SledExpungeCubby.nullable().optional(),
      lastError: z.string().nullable().optional(),
      state: z.enum(['powering_off']),
    }),
    z.object({
      lastError: z.string().nullable().optional(),
      powerOff: SledExpungePowerOffOutcome,
      state: z.enum(['expunging']),
    }),
    z.object({
      powerOff: SledExpungePowerOffOutcome,
      state: z.enum(['done']),
      timeCompleted: z.coerce.date(),
    }),
    z.object({
      cubby: SledExpungeCubby.nullable().optional(),
      state: z.enum(['aborted']),
      timeCompleted: z.coerce.date(),
    }),
    z.object({
      failureReason: z.string(),
      powerOff: SledExpungePowerOffProgress,
      state: z.enum(['failed']),
      timeCompleted: z.coerce.date(),
    }),
  ])
)

/**
 * A request to expunge a sled
 */
export const SledExpungeRequest = z.preprocess(
  processResponseBody,
  z.object({
    baseboardId: BaseboardId,
    id: SledExpungeRequestUuid,
    rackId: RackUuid,
    rackMembershipVersion: RackMembershipVersion,
    sledId: SledUuid,
    status: SledExpungeRequestState,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    timeStateUpdated: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const SledExpungeRequestResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: SledExpungeRequest.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * Whether a call to expunge a sled created a request or found an existing one
 */
export const SledExpungeResponseOutcome = z.preprocess(
  processResponseBody,
  z.enum(['created', 'existing'])
)

/**
 * Response to a call to expunge a sled
 */
export const SledExpungeResponse = z.preprocess(
  processResponseBody,
  z.object({ outcome: SledExpungeResponseOutcome, request: SledExpungeRequest })
)

/**
 * An operator's view of an instance running on a given sled
 */
export const SledInstance = z.preprocess(
  processResponseBody,
  z.object({
    activeSledId: z.uuid(),
    id: z.uuid(),
    memory: LargeInt,
    migrationId: z.uuid().nullable().optional(),
    name: Name,
    ncpus: LargeInt,
    projectName: Name,
    siloName: Name,
    state: InstanceState,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const SledInstanceResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SledInstance.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Parameters for `sled_set_provision_policy`.
 */
export const SledProvisionPolicyParams = z.preprocess(
  processResponseBody,
  z.object({ state: SledProvisionPolicy })
)

/**
 * Response to `sled_set_provision_policy`.
 */
export const SledProvisionPolicyResponse = z.preprocess(
  processResponseBody,
  z.object({ newState: SledProvisionPolicy, oldState: SledProvisionPolicy })
)

/**
 * A single page of results
 */
export const SledResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Sled.array(), nextPage: z.string().nullable().optional() })
)

export const SnapshotState = z.preprocess(
  processResponseBody,
  z.enum(['creating', 'ready', 'faulted', 'destroyed'])
)

/**
 * View of a Snapshot
 */
export const Snapshot = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    diskId: z.uuid(),
    id: z.uuid(),
    name: Name,
    projectId: z.uuid(),
    size: ByteCount,
    state: SnapshotState,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time parameters for a `Snapshot`
 */
export const SnapshotCreate = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), disk: NameOrId, name: Name })
)

/**
 * A single page of results
 */
export const SnapshotResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Snapshot.array(), nextPage: z.string().nullable().optional() })
)

/**
 * View of an SSH Key
 */
export const SshKey = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    publicKey: z.string(),
    siloUserId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time parameters for an `SshKey`
 */
export const SshKeyCreate = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), name: Name, publicKey: z.string() })
)

/**
 * A single page of results
 */
export const SshKeyResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SshKey.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A pool of subnets for external subnet allocation
 */
export const SubnetPool = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    ipVersion: IpVersion,
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create a subnet pool
 */
export const SubnetPoolCreate = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), ipVersion: IpVersion, name: Name })
)

/**
 * Link a subnet pool to a silo
 */
export const SubnetPoolLinkSilo = z.preprocess(
  processResponseBody,
  z.object({ isDefault: SafeBoolean, silo: NameOrId })
)

/**
 * A member (subnet) within a subnet pool
 */
export const SubnetPoolMember = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    maxPrefixLength: z.int().min(0).max(255),
    minPrefixLength: z.int().min(0).max(255),
    subnet: IpNet,
    subnetPoolId: z.uuid(),
    timeCreated: z.coerce.date(),
  })
)

/**
 * Add a member (subnet) to a subnet pool
 */
export const SubnetPoolMemberAdd = z.preprocess(
  processResponseBody,
  z.object({
    maxPrefixLength: z.int().min(0).max(255).nullable().optional(),
    minPrefixLength: z.int().min(0).max(255).nullable().optional(),
    subnet: IpNet,
  })
)

/**
 * Remove a subnet from a pool
 */
export const SubnetPoolMemberRemove = z.preprocess(
  processResponseBody,
  z.object({ subnet: IpNet })
)

/**
 * A single page of results
 */
export const SubnetPoolMemberResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SubnetPoolMember.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A single page of results
 */
export const SubnetPoolResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SubnetPool.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A link between a subnet pool and a silo
 */
export const SubnetPoolSiloLink = z.preprocess(
  processResponseBody,
  z.object({ isDefault: SafeBoolean, siloId: z.uuid(), subnetPoolId: z.uuid() })
)

/**
 * A single page of results
 */
export const SubnetPoolSiloLinkResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: SubnetPoolSiloLink.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * Update a subnet pool's silo link
 */
export const SubnetPoolSiloUpdate = z.preprocess(
  processResponseBody,
  z.object({ isDefault: SafeBoolean })
)

/**
 * Update a subnet pool
 */
export const SubnetPoolUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * Utilization of addresses in a subnet pool.
 *
 * Note that both the count of remaining addresses and the total capacity are integers, reported as floating point numbers. This accommodates allocations larger than a 64-bit integer, which is common with IPv6 address spaces. With very large subnet pools (> 2**53 addresses), integer precision will be lost, in exchange for representing the entire range. In such a case the pool still has many available addresses.
 */
export const SubnetPoolUtilization = z.preprocess(
  processResponseBody,
  z.object({ capacity: z.number(), remaining: z.number() })
)

export const SupportBundleCreate = z.preprocess(
  processResponseBody,
  z.object({ userComment: z.string().nullable().optional() })
)

export const SupportBundleState = z.preprocess(
  processResponseBody,
  z.enum(['collecting', 'destroying', 'failed', 'active'])
)

export const SupportBundleInfo = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    reasonForCreation: z.string(),
    reasonForFailure: z.string().nullable().optional(),
    state: SupportBundleState,
    timeCreated: z.coerce.date(),
    userComment: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const SupportBundleInfoResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SupportBundleInfo.array(), nextPage: z.string().nullable().optional() })
)

export const SupportBundleUpdate = z.preprocess(
  processResponseBody,
  z.object({ userComment: z.string().nullable().optional() })
)

/**
 * An operator's view of a Switch.
 */
export const Switch = z.preprocess(
  processResponseBody,
  z.object({
    baseboard: Baseboard,
    id: z.uuid(),
    rackId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Indicates the kind for a switch interface.
 */
export const SwitchInterfaceKind = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['primary']) }),
    z.object({ type: z.enum(['vlan']), vid: z.int().min(0).max(65535) }),
    z.object({ type: z.enum(['loopback']) }),
  ])
)

/**
 * A switch port interface configuration for a port settings object.
 */
export const SwitchInterfaceConfig = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    interfaceName: Name,
    kind: SwitchInterfaceKind,
    portSettingsId: z.uuid(),
    v6Enabled: SafeBoolean,
  })
)

/**
 * A layer-3 switch interface configuration. When IPv6 is enabled, a link local address will be created for the interface.
 */
export const SwitchInterfaceConfigCreate = z.preprocess(
  processResponseBody,
  z.object({ kind: SwitchInterfaceKind, linkName: Name, v6Enabled: SafeBoolean })
)

/**
 * Transceiver monitor information.
 *
 * A field may be omitted if the module doesn't implement it.
 */
export const XcvrMonitors = z.preprocess(
  processResponseBody,
  z.object({
    receiverPower: ReceiverPower.array().nullable().optional(),
    transmitterBiasCurrent: z.number().array().nullable().optional(),
    transmitterPower: z.number().array().nullable().optional(),
  })
)

/**
 * Summarizes the current configuration and state of a switch data link.
 */
export const SwitchLinkState = z.preprocess(
  processResponseBody,
  z.object({ link: LinkView, monitors: XcvrMonitors.nullable().optional() })
)

/**
 * A switch port represents a physical external port on a rack switch.
 */
export const SwitchPort = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    portName: Name,
    portSettingsId: z.uuid().nullable().optional(),
    rackId: z.uuid(),
    switchSlot: SwitchSlot,
  })
)

/**
 * An IP address configuration for a port settings object.
 */
export const SwitchPortAddressView = z.preprocess(
  processResponseBody,
  z.object({
    address: IpNet,
    addressLotBlockId: z.uuid(),
    addressLotId: z.uuid(),
    addressLotName: Name,
    interfaceName: Name,
    portSettingsId: z.uuid(),
    vlanId: z.int().min(0).max(65535).nullable().optional(),
  })
)

/**
 * Parameters for applying settings to switch ports.
 */
export const SwitchPortApplySettings = z.preprocess(
  processResponseBody,
  z.object({ portSettings: NameOrId })
)

/**
 * The link geometry associated with a switch port.
 */
export const SwitchPortGeometry = z.preprocess(
  processResponseBody,
  z.enum(['qsfp28x1', 'qsfp28x2', 'sfp28x4'])
)

/**
 * A physical port configuration for a port settings object.
 */
export const SwitchPortConfig = z.preprocess(
  processResponseBody,
  z.object({ geometry: SwitchPortGeometry, portSettingsId: z.uuid() })
)

/**
 * Physical switch port configuration.
 */
export const SwitchPortConfigCreate = z.preprocess(
  processResponseBody,
  z.object({ geometry: SwitchPortGeometry })
)

/**
 * A link configuration for a port settings object.
 */
export const SwitchPortLinkConfig = z.preprocess(
  processResponseBody,
  z.object({
    autoneg: SafeBoolean,
    fec: LinkFec.nullable().optional(),
    linkName: Name,
    lldpLinkConfig: LldpLinkConfig.nullable().optional(),
    mtu: z.int().min(0).max(65535),
    portSettingsId: z.uuid(),
    speed: LinkSpeed,
    txEqConfig: TxEqConfig.nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const SwitchPortResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: SwitchPort.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A route configuration for a port settings object.
 */
export const SwitchPortRouteConfig = z.preprocess(
  processResponseBody,
  z.object({
    dst: IpNet,
    gw: z.union([z.ipv4(), z.ipv6()]),
    interfaceName: Name,
    portSettingsId: z.uuid(),
    ribPriority: z.int().min(0).max(255).nullable().optional(),
    vlanId: z.int().min(0).max(65535).nullable().optional(),
  })
)

/**
 * This structure maps a port settings object to a port settings groups. Port settings objects may inherit settings from groups. This mapping defines the relationship between settings objects and the groups they reference.
 */
export const SwitchPortSettingsGroups = z.preprocess(
  processResponseBody,
  z.object({ portSettingsGroupId: z.uuid(), portSettingsId: z.uuid() })
)

/**
 * This structure contains all port settings information in one place. It's a convenience data structure for getting a complete view of a particular port's settings.
 */
export const SwitchPortSettings = z.preprocess(
  processResponseBody,
  z.object({
    addresses: SwitchPortAddressView.array(),
    bgpPeers: BgpPeer.array(),
    description: z.string(),
    groups: SwitchPortSettingsGroups.array(),
    id: z.uuid(),
    interfaces: SwitchInterfaceConfig.array(),
    links: SwitchPortLinkConfig.array(),
    name: Name,
    port: SwitchPortConfig,
    routes: SwitchPortRouteConfig.array(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Parameters for creating switch port settings. Switch port settings are the central data structure for setting up external networking. Switch port settings include link, interface, route, address and dynamic network protocol configuration.
 */
export const SwitchPortSettingsCreate = z.preprocess(
  processResponseBody,
  z.object({
    addresses: AddressConfig.array(),
    bgpPeers: BgpPeerConfig.array().default([]),
    description: z.string(),
    groups: NameOrId.array().default([]),
    interfaces: SwitchInterfaceConfigCreate.array().default([]),
    links: LinkConfigCreate.array(),
    name: Name,
    portConfig: SwitchPortConfigCreate,
    routes: RouteConfig.array().default([]),
  })
)

/**
 * A switch port settings identity whose id may be used to view additional details.
 */
export const SwitchPortSettingsIdentity = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const SwitchPortSettingsIdentityResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: SwitchPortSettingsIdentity.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * A single page of results
 */
export const SwitchResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Switch.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Fleet-wide networking settings. Only fleet viewers may view these settings. Only fleet admins can modify them.
 */
export const SystemNetworkingSettings = z.preprocess(
  processResponseBody,
  z.object({ externalJumboFramesOptInEnabled: SafeBoolean })
)

/**
 * Parameters for updating the fleet-wide networking settings.
 */
export const SystemNetworkingSettingsUpdate = z.preprocess(
  processResponseBody,
  z.object({ externalJumboFramesOptInEnabled: SafeBoolean.default(false) })
)

/**
 * Version information for the API and the system software serving it
 */
export const SystemVersion = z.preprocess(
  processResponseBody,
  z.object({
    apiVersion: z
      .string()
      .regex(
        /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
      ),
    systemVersion: z.string(),
  })
)

/**
 * View of a system software target release
 */
export const TargetRelease = z.preprocess(
  processResponseBody,
  z.object({
    timeRequested: z.coerce.date(),
    version: z
      .string()
      .regex(
        /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
      ),
  })
)

/**
 * Text descriptions for the target and metric of a timeseries.
 */
export const TimeseriesDescription = z.preprocess(
  processResponseBody,
  z.object({ metric: z.string(), target: z.string() })
)

/**
 * The name of a timeseries
 *
 * Names are constructed by concatenating the target and metric names with ':'. Target and metric names must be lowercase alphanumeric characters with '_' separating words.
 */
export const TimeseriesName = z.preprocess(
  processResponseBody,
  z
    .string()
    .regex(/^(([a-z]+[a-z0-9]*)(_([a-z0-9]+))*):(([a-z]+[a-z0-9]*)(_([a-z0-9]+))*)$/)
)

/**
 * A timeseries query string, written in the Oximeter query language.
 */
export const TimeseriesQuery = z.preprocess(
  processResponseBody,
  z.object({ query: z.string() })
)

/**
 * Measurement units for timeseries samples.
 */
export const Units = z.preprocess(
  processResponseBody,
  z.union([
    z.enum([
      'count',
      'bytes',
      'seconds',
      'nanoseconds',
      'volts',
      'amps',
      'watts',
      'degrees_celsius',
      'joules',
    ]),
    z.enum(['none']),
    z.enum(['rpm']),
  ])
)

/**
 * The schema for a timeseries.
 *
 * This includes the name of the timeseries, as well as the datum type of its metric and the schema for each field.
 */
export const TimeseriesSchema = z.preprocess(
  processResponseBody,
  z.object({
    authzScope: AuthzScope,
    created: z.coerce.date(),
    datumType: DatumType,
    description: TimeseriesDescription,
    fieldSchema: FieldSchema.array().refine(...uniqueItems),
    timeseriesName: TimeseriesName,
    units: Units,
    version: z.int().min(1).max(255),
  })
)

/**
 * A single page of results
 */
export const TimeseriesSchemaResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: TimeseriesSchema.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Metadata about a TUF repository
 */
export const TufRepo = z.preprocess(
  processResponseBody,
  z.object({
    fileName: z.string(),
    hash: z
      .string()
      .min(64)
      .max(64)
      .regex(/^[0-9a-fA-F]{64}$/),
    systemVersion: z
      .string()
      .regex(
        /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
      ),
    timeCreated: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const TufRepoResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: TufRepo.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Whether the uploaded TUF repo already existed or was new and had to be inserted. Part of `TufRepoUpload`.
 */
export const TufRepoUploadStatus = z.preprocess(
  processResponseBody,
  z.enum(['already_exists', 'inserted'])
)

export const TufRepoUpload = z.preprocess(
  processResponseBody,
  z.object({ repo: TufRepo, status: TufRepoUploadStatus })
)

/**
 * A physical disk that has not yet been adopted by the control plane
 */
export const UnadoptedPhysicalDisk = z.preprocess(
  processResponseBody,
  z.object({
    diskId: PhysicalDiskManufacturerIdentity,
    sledId: SledUuid,
    slot: LargeInt,
    variant: PhysicalDiskKind,
  })
)

/**
 * A single page of results
 */
export const UnadoptedPhysicalDiskResultsPage = z.preprocess(
  processResponseBody,
  z.object({
    items: UnadoptedPhysicalDisk.array(),
    nextPage: z.string().nullable().optional(),
  })
)

/**
 * View of an unadopted sled in an unadopted rack
 *
 * This is distinct from an `UninitializedSled`, which represents an uninitialized sled in an *adopted* rack; by contrast, this represents a sled in a rack that hasn't been adopted yet.
 */
export const UnadoptedSled = z.preprocess(
  processResponseBody,
  z.object({
    baseboardId: BaseboardId,
    lastStartErr: z.string().nullable().optional(),
    sledAgentStarted: SafeBoolean,
    sledId: z.uuid(),
  })
)

/**
 * View of a rack that's joined the underlay network but hasn't been adopted into the regional cluster yet
 */
export const UnadoptedRack = z.preprocess(
  processResponseBody,
  z.object({ rackId: z.uuid(), rackSubnet: Ipv6Net, unadoptedSleds: UnadoptedSled.array() })
)

/**
 * A single page of results
 */
export const UnadoptedRackResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: UnadoptedRack.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A sled that has not been added to an initialized rack yet
 */
export const UninitializedSled = z.preprocess(
  processResponseBody,
  z.object({ baseboard: Baseboard, cubby: z.int().min(0).max(65535), rackId: z.uuid() })
)

/**
 * A single page of results
 */
export const UninitializedSledResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: UninitializedSled.array(), nextPage: z.string().nullable().optional() })
)

export const UpdateStatus = z.preprocess(
  processResponseBody,
  z.object({
    componentsByReleaseVersion: z.record(z.string(), LargeInt.min(0)),
    contactSupport: SafeBoolean,
    notes: OperatorNotes,
    suspended: SafeBoolean,
    targetRelease: TargetRelease.nullable().optional(),
    timeLastStepPlanned: z.coerce.date(),
  })
)

/**
 * Trusted root role used by the update system to verify update repositories.
 */
export const UpdatesTrustRoot = z.preprocess(
  processResponseBody,
  z.object({
    id: z.uuid(),
    rootRole: z.record(z.string(), z.unknown()),
    timeCreated: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const UpdatesTrustRootResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: UpdatesTrustRoot.array(), nextPage: z.string().nullable().optional() })
)

/**
 * View of a User
 */
export const User = z.preprocess(
  processResponseBody,
  z.object({
    displayName: z.string(),
    id: z.uuid(),
    siloId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * View of a Built-in User
 *
 * Built-in users are identities internal to the system, used when the control plane performs actions autonomously
 */
export const UserBuiltin = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * A single page of results
 */
export const UserBuiltinResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: UserBuiltin.array(), nextPage: z.string().nullable().optional() })
)

/**
 * A username for a local-only user
 *
 * Usernames must begin with a lower case ASCII letter, be composed exclusively of lowercase ASCII, uppercase ASCII, numbers, and '-', and may not end with a '-'. Usernames cannot be a UUID, but they may contain a UUID. They can be at most 63 characters long.
 */
export const UserId = z.preprocess(
  processResponseBody,
  z
    .string()
    .min(1)
    .max(63)
    .regex(
      /^(?![0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$)^[a-z]([a-zA-Z0-9-]*[a-zA-Z0-9]+)?$/
    )
)

/**
 * Parameters for setting a user's password
 */
export const UserPassword = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ mode: z.enum(['password']), value: Password }),
    z.object({ mode: z.enum(['login_disallowed']) }),
  ])
)

/**
 * Create-time parameters for a `User`
 */
export const UserCreate = z.preprocess(
  processResponseBody,
  z.object({ externalId: UserId, password: UserPassword })
)

/**
 * A single page of results
 */
export const UserResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: User.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Credentials for local user login
 */
export const UsernamePasswordCredentials = z.preprocess(
  processResponseBody,
  z.object({ password: Password, username: UserId })
)

/**
 * View of the current silo's resource utilization and capacity
 */
export const Utilization = z.preprocess(
  processResponseBody,
  z.object({ capacity: VirtualResourceCounts, provisioned: VirtualResourceCounts })
)

/**
 * View of a VPC
 */
export const Vpc = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    dnsName: Name,
    id: z.uuid(),
    ipv6Prefix: Ipv6Net,
    name: Name,
    projectId: z.uuid(),
    systemRouterId: z.uuid(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Create-time parameters for a `Vpc`
 */
export const VpcCreate = z.preprocess(
  processResponseBody,
  z.object({
    defaults: VpcCreateDefaults.nullable().optional(),
    description: z.string(),
    dnsName: Name,
    ipv6Prefix: Ipv6Net.nullable().optional(),
    name: Name,
  })
)

export const VpcFirewallIcmpFilter = z.preprocess(
  processResponseBody,
  z.object({
    code: IcmpParamRange.nullable().optional(),
    icmpType: z.int().min(0).max(255),
  })
)

export const VpcFirewallRuleAction = z.preprocess(
  processResponseBody,
  z.enum(['allow', 'deny'])
)

export const VpcFirewallRuleDirection = z.preprocess(
  processResponseBody,
  z.enum(['inbound', 'outbound'])
)

/**
 * The `VpcFirewallRuleHostFilter` is used to filter traffic on the basis of its source or destination host.
 */
export const VpcFirewallRuleHostFilter = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['vpc']), value: Name }),
    z.object({ type: z.enum(['subnet']), value: Name }),
    z.object({ type: z.enum(['instance']), value: Name }),
    z.object({ type: z.enum(['ip']), value: z.union([z.ipv4(), z.ipv6()]) }),
    z.object({ type: z.enum(['ip_net']), value: IpNet }),
  ])
)

/**
 * The protocols that may be specified in a firewall rule's filter
 */
export const VpcFirewallRuleProtocol = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['tcp']) }),
    z.object({ type: z.enum(['udp']) }),
    z.object({ type: z.enum(['icmp']), value: VpcFirewallIcmpFilter.nullable() }),
    z.object({ type: z.enum(['icmp6']), value: VpcFirewallIcmpFilter.nullable() }),
  ])
)

/**
 * Filters reduce the scope of a firewall rule. Without filters, the rule applies to all packets to the targets (or from the targets, if it's an outbound rule). With multiple filters, the rule applies only to packets matching ALL filters. The maximum number of each type of filter is 256.
 */
export const VpcFirewallRuleFilter = z.preprocess(
  processResponseBody,
  z.object({
    hosts: VpcFirewallRuleHostFilter.array().nullable().optional(),
    ports: L4PortRange.array().nullable().optional(),
    protocols: VpcFirewallRuleProtocol.array().nullable().optional(),
  })
)

export const VpcFirewallRuleStatus = z.preprocess(
  processResponseBody,
  z.enum(['disabled', 'enabled'])
)

/**
 * A `VpcFirewallRuleTarget` is used to specify the set of instances to which a firewall rule applies. You can target instances directly by name, or specify a VPC, VPC subnet, IP, or IP subnet, which will apply the rule to traffic going to all matching instances. Targets are additive: the rule applies to instances matching ANY target.
 */
export const VpcFirewallRuleTarget = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['vpc']), value: Name }),
    z.object({ type: z.enum(['subnet']), value: Name }),
    z.object({ type: z.enum(['instance']), value: Name }),
    z.object({ type: z.enum(['ip']), value: z.union([z.ipv4(), z.ipv6()]) }),
    z.object({ type: z.enum(['ip_net']), value: IpNet }),
  ])
)

/**
 * A single rule in a VPC firewall
 */
export const VpcFirewallRule = z.preprocess(
  processResponseBody,
  z.object({
    action: VpcFirewallRuleAction,
    description: z.string(),
    direction: VpcFirewallRuleDirection,
    filters: VpcFirewallRuleFilter,
    id: z.uuid(),
    name: Name,
    priority: z.int().min(0).max(65535),
    status: VpcFirewallRuleStatus,
    targets: VpcFirewallRuleTarget.array(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vpcId: z.uuid(),
  })
)

/**
 * A single rule in a VPC firewall
 */
export const VpcFirewallRuleUpdate = z.preprocess(
  processResponseBody,
  z.object({
    action: VpcFirewallRuleAction,
    description: z.string(),
    direction: VpcFirewallRuleDirection,
    filters: VpcFirewallRuleFilter,
    name: Name,
    priority: z.int().min(0).max(65535),
    status: VpcFirewallRuleStatus,
    targets: VpcFirewallRuleTarget.array(),
  })
)

/**
 * Updated list of firewall rules. Will replace all existing rules.
 */
export const VpcFirewallRuleUpdateParams = z.preprocess(
  processResponseBody,
  z.object({ rules: VpcFirewallRuleUpdate.array().default([]) })
)

/**
 * Collection of a Vpc's firewall rules
 */
export const VpcFirewallRules = z.preprocess(
  processResponseBody,
  z.object({ rules: VpcFirewallRule.array() })
)

/**
 * A single page of results
 */
export const VpcResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: Vpc.array(), nextPage: z.string().nullable().optional() })
)

export const VpcRouterKind = z.preprocess(processResponseBody, z.enum(['system', 'custom']))

/**
 * A VPC router defines a series of rules that indicate where traffic should be sent depending on its destination.
 */
export const VpcRouter = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    id: z.uuid(),
    kind: VpcRouterKind,
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vpcId: z.uuid(),
  })
)

/**
 * Create-time parameters for a `VpcRouter`
 */
export const VpcRouterCreate = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), name: Name })
)

/**
 * A single page of results
 */
export const VpcRouterResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: VpcRouter.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Updateable properties of a `VpcRouter`
 */
export const VpcRouterUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * A VPC subnet represents a logical grouping for instances that allows network traffic between them, within an IPv4 subnetwork or optionally an IPv6 subnetwork.
 */
export const VpcSubnet = z.preprocess(
  processResponseBody,
  z.object({
    customRouterId: z.uuid().nullable().optional(),
    description: z.string(),
    id: z.uuid(),
    ipv4Block: Ipv4Net,
    ipv6Block: Ipv6Net,
    name: Name,
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
    vpcId: z.uuid(),
  })
)

/**
 * Create-time parameters for a `VpcSubnet`
 */
export const VpcSubnetCreate = z.preprocess(
  processResponseBody,
  z.object({
    customRouter: NameOrId.nullable().optional(),
    description: z.string(),
    ipv4Block: Ipv4Net,
    ipv6Block: Ipv6Net.nullable().optional(),
    name: Name,
  })
)

/**
 * A single page of results
 */
export const VpcSubnetResultsPage = z.preprocess(
  processResponseBody,
  z.object({ items: VpcSubnet.array(), nextPage: z.string().nullable().optional() })
)

/**
 * Updateable properties of a `VpcSubnet`
 */
export const VpcSubnetUpdate = z.preprocess(
  processResponseBody,
  z.object({
    customRouter: NameOrId.nullable().optional(),
    description: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * Updateable properties of a `Vpc`
 */
export const VpcUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    dnsName: Name.nullable().optional(),
    name: Name.nullable().optional(),
  })
)

/**
 * Create-time identity-related parameters
 */
export const WebhookCreate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    endpoint: z.string(),
    name: Name,
    secrets: z.string().array(),
    subscriptions: AlertSubscription.array().default([]),
  })
)

/**
 * The configuration for a webhook alert receiver.
 */
export const WebhookReceiver = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    endpoint: z.string(),
    id: z.uuid(),
    name: Name,
    secrets: WebhookSecret.array(),
    subscriptions: AlertSubscription.array(),
    timeCreated: z.coerce.date(),
    timeModified: z.coerce.date(),
  })
)

/**
 * Parameters to update a webhook configuration.
 */
export const WebhookReceiverUpdate = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string().nullable().optional(),
    endpoint: z.string().nullable().optional(),
    name: Name.nullable().optional(),
  })
)

export const WebhookSecretCreate = z.preprocess(
  processResponseBody,
  z.object({ secret: z.string() })
)

/**
 * A list of the IDs of secrets associated with a webhook receiver.
 */
export const WebhookSecrets = z.preprocess(
  processResponseBody,
  z.object({ secrets: WebhookSecret.array() })
)

/**
 * A single SSH key that allows access to `wicket`
 */
export const WicketSshKey = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), publicKey: z.string() })
)

/**
 * All supported kinds of `wicket` SSH authentication
 */
export const WicketSshAuthKind = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ type: z.enum(['unauthenticated']) }),
    z.object({
      allowSupportKeys: SafeBoolean,
      authorizedKeys: WicketSshKey.array(),
      type: z.enum(['public_keys']),
    }),
  ])
)

/**
 * Description of a `wicket` SSH authentication setting
 */
export const WicketSshAuth = z.preprocess(
  processResponseBody,
  z.object({
    description: z.string(),
    generation: LargeInt.min(0),
    kind: WicketSshAuthKind,
    timeCreated: z.coerce.date(),
  })
)

/**
 * Specification of how SSH access to `wicket` on the rack technician port is authenticated
 */
export const WicketSshAuthCreate = z.preprocess(
  processResponseBody,
  z.object({ description: z.string(), kind: WicketSshAuthKind })
)

/**
 * Status of `wicket`'s SSH auth settings in a sled's switch zone, if it has one
 */
export const WicketSshAuthSwitchZoneStatus = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ status: z.enum(['no_switch_zone']) }),
    z.object({
      effectiveGeneration: LargeInt.min(0),
      lastError: z.string().nullable().optional(),
      status: z.enum(['switch_zone']),
    }),
  ])
)

/**
 * Status of `wicket` SSH authentication collected from a single sled
 */
export const WicketSshAuthStatusSledLatest = z.preprocess(
  processResponseBody,
  z.union([
    z.object({ status: z.enum(['unknown']) }),
    z.object({
      persistedGeneration: LargeInt.min(0).nullable().optional(),
      status: z.enum(['known']),
      switchZoneStatus: WicketSshAuthSwitchZoneStatus,
    }),
  ])
)

/**
 * Status of `wicket` SSH authentication for a single sled
 */
export const WicketSshAuthStatusSled = z.preprocess(
  processResponseBody,
  z.object({
    configuredGeneration: LargeInt.min(0),
    latest: WicketSshAuthStatusSledLatest,
    sledId: z.uuid(),
  })
)

/**
 * Overall status of `wicket` SSH authentication on this system
 */
export const WicketSshAuthStatus = z.preprocess(
  processResponseBody,
  z.object({
    effectiveGeneration: LargeInt.min(0),
    sleds: WicketSshAuthStatusSled.array(),
    targetGeneration: LargeInt.min(0),
    timeCollectionDone: z.coerce.date(),
    timeCollectionStarted: z.coerce.date(),
  })
)

/**
 * Supported set of sort modes for scanning by name or id
 */
export const NameOrIdSortMode = z.preprocess(
  processResponseBody,
  z.enum(['name_ascending', 'name_descending', 'id_ascending'])
)

/**
 * Supported set of sort modes for scanning by timestamp and ID
 */
export const TimeAndIdSortMode = z.preprocess(
  processResponseBody,
  z.enum(['time_and_id_ascending', 'time_and_id_descending'])
)

/**
 * Supported set of sort modes for scanning by id only.
 *
 * Currently, we only support scanning in ascending order.
 */
export const IdSortMode = z.preprocess(processResponseBody, z.enum(['id_ascending']))

export const SystemMetricName = z.preprocess(
  processResponseBody,
  z.enum(['virtual_disk_space_provisioned', 'cpus_provisioned', 'ram_provisioned'])
)

/**
 * The order in which the client wants to page through the requested collection
 */
export const PaginationOrder = z.preprocess(
  processResponseBody,
  z.enum(['ascending', 'descending'])
)

/**
 * Supported sort modes when scanning by semantic version
 */
export const VersionSortMode = z.preprocess(
  processResponseBody,
  z.enum(['version_ascending', 'version_descending'])
)

/**
 * Supported set of sort modes for scanning by name only
 *
 * Currently, we only support scanning in ascending order.
 */
export const NameSortMode = z.preprocess(processResponseBody, z.enum(['name_ascending']))

export const DeviceAuthRequestParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const DeviceAuthConfirmParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const DeviceAccessTokenParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const ProbeListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const ProbeCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const ProbeViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      probe: NameOrId,
    }),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const ProbeDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      probe: NameOrId,
    }),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const LoginSamlParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      providerName: Name,
      siloName: Name,
    }),
    query: z.object({}),
  })
)

export const AffinityGroupListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const AffinityGroupCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const AffinityGroupViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      affinityGroup: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AffinityGroupUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      affinityGroup: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AffinityGroupDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      affinityGroup: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AffinityGroupMemberListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      affinityGroup: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const AffinityGroupMemberInstanceViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      affinityGroup: NameOrId,
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AffinityGroupMemberInstanceAddParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      affinityGroup: NameOrId,
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AffinityGroupMemberInstanceDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      affinityGroup: NameOrId,
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AlertClassListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      filter: AlertSubscription.optional(),
    }),
  })
)

export const AlertReceiverListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const AlertReceiverViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      receiver: NameOrId,
    }),
    query: z.object({}),
  })
)

export const AlertReceiverDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      receiver: NameOrId,
    }),
    query: z.object({}),
  })
)

export const AlertDeliveryListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      receiver: NameOrId,
    }),
    query: z.object({
      delivered: SafeBoolean.nullable().optional(),
      failed: SafeBoolean.nullable().optional(),
      pending: SafeBoolean.nullable().optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
    }),
  })
)

export const AlertReceiverProbeParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      receiver: NameOrId,
    }),
    query: z.object({
      resend: SafeBoolean.optional(),
    }),
  })
)

export const AlertReceiverSubscriptionAddParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      receiver: NameOrId,
    }),
    query: z.object({}),
  })
)

export const AlertReceiverSubscriptionRemoveParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      receiver: NameOrId,
      subscription: AlertSubscription,
    }),
    query: z.object({}),
  })
)

export const AlertListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      alertClass: AlertSubscription.optional(),
      endTime: z.coerce.date().nullable().optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
      startTime: z.coerce.date().nullable().optional(),
    }),
  })
)

export const AlertViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      alertId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const AlertDeliveryResendParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      alertId: z.uuid(),
    }),
    query: z.object({
      receiver: NameOrId,
    }),
  })
)

export const AntiAffinityGroupListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const AntiAffinityGroupCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const AntiAffinityGroupViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      antiAffinityGroup: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AntiAffinityGroupUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      antiAffinityGroup: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AntiAffinityGroupDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      antiAffinityGroup: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AntiAffinityGroupMemberListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      antiAffinityGroup: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const AntiAffinityGroupMemberInstanceViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      antiAffinityGroup: NameOrId,
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AntiAffinityGroupMemberInstanceAddParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      antiAffinityGroup: NameOrId,
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AntiAffinityGroupMemberInstanceDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      antiAffinityGroup: NameOrId,
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const AuthSettingsViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const AuthSettingsUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const CertificateListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const CertificateCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const CertificateViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      certificate: NameOrId,
    }),
    query: z.object({}),
  })
)

export const CertificateDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      certificate: NameOrId,
    }),
    query: z.object({}),
  })
)

export const DiskListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const DiskCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const DiskViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      disk: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const DiskDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      disk: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const DiskBulkWriteImportParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      disk: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const DiskBulkWriteImportStartParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      disk: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const DiskBulkWriteImportStopParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      disk: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const DiskFinalizeImportParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      disk: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ExternalSubnetListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const ExternalSubnetCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const ExternalSubnetViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      externalSubnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ExternalSubnetUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      externalSubnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ExternalSubnetDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      externalSubnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ExternalSubnetAttachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      externalSubnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ExternalSubnetDetachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      externalSubnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const FloatingIpListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const FloatingIpCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const FloatingIpViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      floatingIp: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const FloatingIpUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      floatingIp: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const FloatingIpDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      floatingIp: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const FloatingIpAttachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      floatingIp: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const FloatingIpDetachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      floatingIp: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const GroupListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const GroupViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      groupId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const ImageListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const ImageCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ImageViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      image: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ImageDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      image: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const ImageDemoteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      image: NameOrId,
    }),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const ImagePromoteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      image: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const InstanceCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const InstanceViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceAffinityGroupListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const InstanceAntiAffinityGroupListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const InstanceDiskListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const InstanceDiskAttachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceDiskDetachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceExternalIpListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceEphemeralIpAttachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceEphemeralIpDetachParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      ipVersion: IpVersion.optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceExternalSubnetListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceMulticastGroupListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const InstanceMulticastGroupJoinParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
      multicastGroup: MulticastGroupIdentifier,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceMulticastGroupLeaveParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
      multicastGroup: MulticastGroupIdentifier,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceRebootParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      force: SafeBoolean.nullable().optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceSerialConsoleParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      fromStart: LargeInt.min(0).nullable().optional(),
      maxBytes: LargeInt.min(0).nullable().optional(),
      mostRecent: LargeInt.min(0).nullable().optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceSerialConsoleStreamParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      mostRecent: LargeInt.min(0).nullable().optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceSshPublicKeyListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const InstanceStartParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceStopParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      instance: NameOrId,
    }),
    query: z.object({
      force: SafeBoolean.nullable().optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayIpAddressListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      gateway: NameOrId.optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayIpAddressCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      gateway: NameOrId,
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayIpAddressDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      address: NameOrId,
    }),
    query: z.object({
      cascade: SafeBoolean.optional(),
      gateway: NameOrId.optional(),
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayIpPoolListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      gateway: NameOrId.optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayIpPoolCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      gateway: NameOrId,
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayIpPoolDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({
      cascade: SafeBoolean.optional(),
      gateway: NameOrId.optional(),
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId,
    }),
  })
)

export const InternetGatewayViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      gateway: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const InternetGatewayDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      gateway: NameOrId,
    }),
    query: z.object({
      cascade: SafeBoolean.optional(),
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const IpPoolListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      ipVersion: IpVersion.optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      poolType: IpPoolType.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const IpPoolViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const LoginLocalParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      siloName: Name,
    }),
    query: z.object({}),
  })
)

export const LoginAgreementParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const LogoutParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const CurrentUserViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const CurrentUserAccessTokenListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const CurrentUserAccessTokenDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      tokenId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const CurrentUserGroupsParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const CurrentUserSshKeyListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const CurrentUserSshKeyCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const CurrentUserSshKeyViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sshKey: NameOrId,
    }),
    query: z.object({}),
  })
)

export const CurrentUserSshKeyDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sshKey: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloMetricParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      metricName: SystemMetricName,
    }),
    query: z.object({
      endTime: z.coerce.date().optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      order: PaginationOrder.optional(),
      pageToken: z.string().nullable().optional(),
      startTime: z.coerce.date().optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const MulticastGroupListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const MulticastGroupViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      multicastGroup: MulticastGroupIdentifier,
    }),
    query: z.object({}),
  })
)

export const MulticastGroupMemberListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      multicastGroup: MulticastGroupIdentifier,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const InstanceNetworkInterfaceListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      instance: NameOrId.optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const InstanceNetworkInterfaceCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      instance: NameOrId,
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceNetworkInterfaceViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      interface: NameOrId,
    }),
    query: z.object({
      instance: NameOrId.optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceNetworkInterfaceUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      interface: NameOrId,
    }),
    query: z.object({
      instance: NameOrId.optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const InstanceNetworkInterfaceDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      interface: NameOrId,
    }),
    query: z.object({
      instance: NameOrId.optional(),
      project: NameOrId.optional(),
    }),
  })
)

export const PingParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const PolicyViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const PolicyUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const ProjectListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const ProjectCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const ProjectViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      project: NameOrId,
    }),
    query: z.object({}),
  })
)

export const ProjectUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      project: NameOrId,
    }),
    query: z.object({}),
  })
)

export const ProjectDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      project: NameOrId,
    }),
    query: z.object({}),
  })
)

export const ProjectPolicyViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      project: NameOrId,
    }),
    query: z.object({}),
  })
)

export const ProjectPolicyUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      project: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SnapshotListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SnapshotCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const SnapshotViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      snapshot: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const SnapshotDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      snapshot: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const SubnetPoolListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SubnetPoolViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const AuditLogListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      endTime: z.coerce.date().nullable().optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
      startTime: z.coerce.date().optional(),
    }),
  })
)

export const SiloCertificateListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      silo: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SiloCertificateCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const SiloCertificateViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      certificate: NameOrId,
    }),
    query: z.object({
      silo: NameOrId.optional(),
    }),
  })
)

export const SiloCertificateDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      certificate: NameOrId,
    }),
    query: z.object({
      silo: NameOrId.optional(),
    }),
  })
)

export const PhysicalDiskEnableAdoptionParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const PhysicalDiskDisableAdoptionParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      physicalDiskAdoptionReqId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const PhysicalDiskListAdoptionRequestsParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const PhysicalDiskListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const PhysicalDiskViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      diskId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const PhysicalDiskListUnadoptedParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
    }),
  })
)

export const ExpungePrecheckViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingSwitchPortLldpNeighborsParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      port: Name,
      rackId: z.uuid(),
      switchSlot: SwitchSlot,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const RackListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const RackAdoptParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const RackViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      rackId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const RackMembershipStatusParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      rackId: z.uuid(),
    }),
    query: z.object({
      version: RackMembershipVersion.optional(),
    }),
  })
)

export const RackMembershipAbortParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      rackId: z.uuid(),
    }),
    query: z.object({
      version: RackMembershipVersion.optional(),
    }),
  })
)

export const RackMembershipAddSledsParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      rackId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const RackListUnadoptedParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SledExpungeRequestListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
    }),
  })
)

export const SledExpungeRequestViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sledExpungeRequestId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SledListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SledViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sledId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SledPhysicalDiskListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sledId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SledExpungeParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sledId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SledInstanceListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sledId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SledSetProvisionPolicyParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      sledId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SledListUninitializedParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
    }),
  })
)

export const NetworkingSwitchPortListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
      switchPortId: z.uuid().nullable().optional(),
    }),
  })
)

export const NetworkingSwitchPortLldpConfigViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      port: Name,
    }),
    query: z.object({
      rackId: z.uuid(),
      switchSlot: SwitchSlot,
    }),
  })
)

export const NetworkingSwitchPortLldpConfigUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      port: Name,
    }),
    query: z.object({
      rackId: z.uuid(),
      switchSlot: SwitchSlot,
    }),
  })
)

export const NetworkingSwitchPortApplySettingsParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      port: Name,
    }),
    query: z.object({
      rackId: z.uuid(),
      switchSlot: SwitchSlot,
    }),
  })
)

export const NetworkingSwitchPortClearSettingsParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      port: Name,
    }),
    query: z.object({
      rackId: z.uuid(),
      switchSlot: SwitchSlot,
    }),
  })
)

export const NetworkingSwitchPortStatusParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      port: Name,
    }),
    query: z.object({
      rackId: z.uuid(),
      switchSlot: SwitchSlot,
    }),
  })
)

export const SwitchListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SwitchViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      switchId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SiloIdentityProviderListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      silo: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const LocalIdpUserCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const LocalIdpUserDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      userId: z.uuid(),
    }),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const LocalIdpUserSetPasswordParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      userId: z.uuid(),
    }),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const SamlIdentityProviderCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const SamlIdentityProviderViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      provider: NameOrId,
    }),
    query: z.object({
      silo: NameOrId.optional(),
    }),
  })
)

export const SystemIpPoolListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      assignment: IpPoolAssignment.optional(),
      ipVersion: IpVersion.optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      poolType: IpPoolType.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SystemIpPoolCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemIpPoolViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolAssignParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolRangeListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
    }),
  })
)

export const SystemIpPoolRangeAddParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolRangeRemoveParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolSiloListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SystemIpPoolSiloLinkParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolSiloUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolSiloUnlinkParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemIpPoolUtilizationViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemMetricParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      metricName: SystemMetricName,
    }),
    query: z.object({
      endTime: z.coerce.date().optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      order: PaginationOrder.optional(),
      pageToken: z.string().nullable().optional(),
      startTime: z.coerce.date().optional(),
      silo: NameOrId.optional(),
    }),
  })
)

export const NetworkingAddressLotListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const NetworkingAddressLotCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingAddressLotViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      addressLot: NameOrId,
    }),
    query: z.object({}),
  })
)

export const NetworkingAddressLotDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      addressLot: NameOrId,
    }),
    query: z.object({}),
  })
)

export const NetworkingAddressLotBlockListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      addressLot: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const NetworkingAllowListViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingAllowListUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingBfdDisableParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingBfdEnableParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingBfdStatusParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingBgpConfigListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const NetworkingBgpConfigUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      nameOrId: NameOrId,
    }),
  })
)

export const NetworkingBgpConfigCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingBgpConfigDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      nameOrId: NameOrId,
    }),
  })
)

export const NetworkingBgpAnnounceSetListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const NetworkingBgpAnnounceSetUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingBgpAnnounceSetDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      announceSet: NameOrId,
    }),
    query: z.object({}),
  })
)

export const NetworkingBgpAnnouncementListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      announceSet: NameOrId,
    }),
    query: z.object({}),
  })
)

export const NetworkingBgpExportedParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingBgpImportedParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      asn: z.int().min(0).max(4294967295),
    }),
  })
)

export const NetworkingBgpMessageHistoryParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      asn: z.int().min(0).max(4294967295),
    }),
  })
)

export const NetworkingBgpStatusParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingInboundIcmpViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingInboundIcmpUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingLoopbackAddressListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const NetworkingLoopbackAddressCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingLoopbackAddressDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      address: z.union([z.ipv4(), z.ipv6()]),
      rackId: z.uuid(),
      subnetMask: z.int().min(0).max(255),
      switchSlot: SwitchSlot,
    }),
    query: z.object({}),
  })
)

export const SystemNetworkingSettingsViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemNetworkingSettingsUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingSwitchPortSettingsListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      portSettings: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const NetworkingSwitchPortSettingsCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const NetworkingSwitchPortSettingsDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      portSettings: NameOrId.optional(),
    }),
  })
)

export const NetworkingSwitchPortSettingsViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      port: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemPolicyViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemPolicyUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const ProblemListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
      state: ProblemState.optional(),
    }),
  })
)

export const ProblemViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      problemId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const ProblemAlertListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      problemId: z.uuid(),
    }),
    query: z.object({
      alertClass: AlertSubscription.optional(),
      endTime: z.coerce.date().nullable().optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
      startTime: z.coerce.date().nullable().optional(),
    }),
  })
)

export const ProblemCausesListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      problemId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
      state: ProblemState.optional(),
    }),
  })
)

export const ProblemConsequencesListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      problemId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
      state: ProblemState.optional(),
    }),
  })
)

export const ProblemImpactListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      problemId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
      state: ImpactState.optional(),
    }),
  })
)

export const ProblemSupportBundlesListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      problemId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
    }),
  })
)

export const ScimTokenListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const ScimTokenCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const ScimTokenViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      tokenId: z.uuid(),
    }),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const ScimTokenDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      tokenId: z.uuid(),
    }),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const SystemQuotasListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SiloListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SiloCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SiloViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloIpPoolListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SiloPolicyViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloPolicyUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloQuotasViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloQuotasUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloSubnetPoolListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SystemSubnetPoolListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SystemSubnetPoolCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemSubnetPoolViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolMemberListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
    }),
  })
)

export const SystemSubnetPoolMemberAddParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolMemberRemoveParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolSiloListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SystemSubnetPoolSiloLinkParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolSiloUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolSiloUnlinkParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SystemSubnetPoolUtilizationViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      pool: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SupportBundleListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: TimeAndIdSortMode.optional(),
    }),
  })
)

export const SupportBundleCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SupportBundleViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SupportBundleUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SupportBundleDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SupportBundleDownloadParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SupportBundleHeadParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SupportBundleDownloadFileParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
      file: z.string(),
    }),
    query: z.object({}),
  })
)

export const SupportBundleHeadFileParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
      file: z.string(),
    }),
    query: z.object({}),
  })
)

export const SupportBundleIndexParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      bundleId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SystemTimeseriesQueryParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemTimeseriesSchemaListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
    }),
  })
)

export const SystemUpdateRecoveryFinishParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemUpdateRepositoryListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: VersionSortMode.optional(),
    }),
  })
)

export const SystemUpdateRepositoryUploadParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      fileName: z.string(),
    }),
  })
)

export const SystemUpdateRepositoryViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      systemVersion: z
        .string()
        .regex(
          /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
        ),
    }),
    query: z.object({}),
  })
)

export const SystemUpdateStatusParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const TargetReleaseUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemUpdateTrustRootListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SystemUpdateTrustRootCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemUpdateTrustRootViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      trustRootId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SystemUpdateTrustRootDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      trustRootId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const SiloUserListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      silo: NameOrId.optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const SiloUserViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      userId: z.uuid(),
    }),
    query: z.object({
      silo: NameOrId,
    }),
  })
)

export const UserBuiltinListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameSortMode.optional(),
    }),
  })
)

export const UserBuiltinViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      user: NameOrId,
    }),
    query: z.object({}),
  })
)

export const SiloUtilizationListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const SiloUtilizationViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      silo: NameOrId,
    }),
    query: z.object({}),
  })
)

export const WicketSshAuthViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      generation: LargeInt.min(0).nullable().optional(),
    }),
  })
)

export const WicketSshAuthCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const WicketSshAuthStatusParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const TimeseriesQueryParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const UserListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      group: z.uuid().nullable().optional(),
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const UserViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      userId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const UserTokenListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      userId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const UserLogoutParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      userId: z.uuid(),
    }),
    query: z.object({}),
  })
)

export const UserSessionListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      userId: z.uuid(),
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      sortBy: IdSortMode.optional(),
    }),
  })
)

export const UtilizationViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const SystemVersionParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const VpcFirewallRulesViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId,
    }),
  })
)

export const VpcFirewallRulesUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId,
    }),
  })
)

export const VpcRouterRouteListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      router: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterRouteCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId.optional(),
      router: NameOrId,
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterRouteViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      route: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      router: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterRouteUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      route: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      router: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterRouteDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      route: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      router: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId,
    }),
  })
)

export const VpcRouterViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      router: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      router: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcRouterDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      router: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcSubnetListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcSubnetCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId,
    }),
  })
)

export const VpcSubnetViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      subnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcSubnetUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      subnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcSubnetDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      subnet: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcSubnetListNetworkInterfacesParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      subnet: NameOrId,
    }),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
      vpc: NameOrId.optional(),
    }),
  })
)

export const VpcListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      limit: z.int().min(1).max(4294967295).nullable().optional(),
      pageToken: z.string().nullable().optional(),
      project: NameOrId.optional(),
      sortBy: NameOrIdSortMode.optional(),
    }),
  })
)

export const VpcCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      project: NameOrId,
    }),
  })
)

export const VpcViewParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      vpc: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const VpcUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      vpc: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const VpcDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      vpc: NameOrId,
    }),
    query: z.object({
      project: NameOrId.optional(),
    }),
  })
)

export const WebhookReceiverCreateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({}),
  })
)

export const WebhookReceiverUpdateParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      receiver: NameOrId,
    }),
    query: z.object({}),
  })
)

export const WebhookSecretsListParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      receiver: NameOrId,
    }),
  })
)

export const WebhookSecretsAddParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({}),
    query: z.object({
      receiver: NameOrId,
    }),
  })
)

export const WebhookSecretsDeleteParams = z.preprocess(
  processResponseBody,
  z.object({
    path: z.object({
      secretId: z.uuid(),
    }),
    query: z.object({}),
  })
)
