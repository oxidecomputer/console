/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { http, type HttpHandler, HttpResponse, type PathParams } from 'msw'
import type { SnakeCasedPropertiesDeep as Snakify, Promisable } from 'type-fest'
import { type ZodType } from 'zod/v4'

import type * as Api from './Api'
import { snakeify } from './util'
import * as schema from './validate'

type HandlerResult<T> = Json<T> | HttpResponse<Json<T>>
type StatusCode = number
// For endpoints that respond with something other than JSON or a 204 (e.g.,
// binary download, HEAD, redirect). The handler can return a Response to
// set headers or a body.
type StatusOrResponse = StatusCode | Response

// these are used for turning our nice JS-ified API types back into the original
// API JSON types (snake cased and dates as strings) for use in our mock API

type StringifyDates<T> = T extends Date
  ? string
  : {
      [K in keyof T]: T[K] extends Array<infer U>
        ? Array<StringifyDates<U>>
        : StringifyDates<T[K]>
    }

/**
 * Snake case fields and convert dates to strings. Not intended to be a general
 * purpose JSON type!
 */
export type Json<B> = Snakify<StringifyDates<B>>
export const json = HttpResponse.json

// Shortcut to reduce number of imports required in consumers
export { HttpResponse }

export interface MSWHandlers {
  /** `POST /device/auth` */
  deviceAuthRequest: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `POST /device/confirm` */
  deviceAuthConfirm: (params: {
    body: Json<Api.DeviceAuthVerify>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /device/token` */
  deviceAccessToken: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `GET /experimental/v1/probes` */
  probeList: (params: {
    query: Api.ProbeListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ProbeInfoResultsPage>>
  /** `POST /experimental/v1/probes` */
  probeCreate: (params: {
    query: Api.ProbeCreateQueryParams
    body: Json<Api.ProbeCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Probe>>
  /** `GET /experimental/v1/probes/:probe` */
  probeView: (params: {
    path: Api.ProbeViewPathParams
    query: Api.ProbeViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ProbeInfo>>
  /** `DELETE /experimental/v1/probes/:probe` */
  probeDelete: (params: {
    path: Api.ProbeDeletePathParams
    query: Api.ProbeDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /login/:siloName/saml/:providerName` */
  loginSaml: (params: {
    path: Api.LoginSamlPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `GET /v1/affinity-groups` */
  affinityGroupList: (params: {
    query: Api.AffinityGroupListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroupResultsPage>>
  /** `POST /v1/affinity-groups` */
  affinityGroupCreate: (params: {
    query: Api.AffinityGroupCreateQueryParams
    body: Json<Api.AffinityGroupCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroup>>
  /** `GET /v1/affinity-groups/:affinityGroup` */
  affinityGroupView: (params: {
    path: Api.AffinityGroupViewPathParams
    query: Api.AffinityGroupViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroup>>
  /** `PUT /v1/affinity-groups/:affinityGroup` */
  affinityGroupUpdate: (params: {
    path: Api.AffinityGroupUpdatePathParams
    query: Api.AffinityGroupUpdateQueryParams
    body: Json<Api.AffinityGroupUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroup>>
  /** `DELETE /v1/affinity-groups/:affinityGroup` */
  affinityGroupDelete: (params: {
    path: Api.AffinityGroupDeletePathParams
    query: Api.AffinityGroupDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/affinity-groups/:affinityGroup/members` */
  affinityGroupMemberList: (params: {
    path: Api.AffinityGroupMemberListPathParams
    query: Api.AffinityGroupMemberListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroupMemberResultsPage>>
  /** `GET /v1/affinity-groups/:affinityGroup/members/instance/:instance` */
  affinityGroupMemberInstanceView: (params: {
    path: Api.AffinityGroupMemberInstanceViewPathParams
    query: Api.AffinityGroupMemberInstanceViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroupMember>>
  /** `POST /v1/affinity-groups/:affinityGroup/members/instance/:instance` */
  affinityGroupMemberInstanceAdd: (params: {
    path: Api.AffinityGroupMemberInstanceAddPathParams
    query: Api.AffinityGroupMemberInstanceAddQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroupMember>>
  /** `DELETE /v1/affinity-groups/:affinityGroup/members/instance/:instance` */
  affinityGroupMemberInstanceDelete: (params: {
    path: Api.AffinityGroupMemberInstanceDeletePathParams
    query: Api.AffinityGroupMemberInstanceDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/alert-classes` */
  alertClassList: (params: {
    query: Api.AlertClassListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertClassResultsPage>>
  /** `GET /v1/alert-receivers` */
  alertReceiverList: (params: {
    query: Api.AlertReceiverListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertReceiverResultsPage>>
  /** `GET /v1/alert-receivers/:receiver` */
  alertReceiverView: (params: {
    path: Api.AlertReceiverViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertReceiver>>
  /** `DELETE /v1/alert-receivers/:receiver` */
  alertReceiverDelete: (params: {
    path: Api.AlertReceiverDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/alert-receivers/:receiver/deliveries` */
  alertDeliveryList: (params: {
    path: Api.AlertDeliveryListPathParams
    query: Api.AlertDeliveryListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertDeliveryResultsPage>>
  /** `POST /v1/alert-receivers/:receiver/probe` */
  alertReceiverProbe: (params: {
    path: Api.AlertReceiverProbePathParams
    query: Api.AlertReceiverProbeQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertProbeResult>>
  /** `POST /v1/alert-receivers/:receiver/subscriptions` */
  alertReceiverSubscriptionAdd: (params: {
    path: Api.AlertReceiverSubscriptionAddPathParams
    body: Json<Api.AlertSubscriptionCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertSubscriptionCreated>>
  /** `DELETE /v1/alert-receivers/:receiver/subscriptions/:subscription` */
  alertReceiverSubscriptionRemove: (params: {
    path: Api.AlertReceiverSubscriptionRemovePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/alerts` */
  alertList: (params: {
    query: Api.AlertListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertResultsPage>>
  /** `GET /v1/alerts/:alertId` */
  alertView: (params: {
    path: Api.AlertViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Alert>>
  /** `POST /v1/alerts/:alertId/resend` */
  alertDeliveryResend: (params: {
    path: Api.AlertDeliveryResendPathParams
    query: Api.AlertDeliveryResendQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertDeliveryId>>
  /** `GET /v1/anti-affinity-groups` */
  antiAffinityGroupList: (params: {
    query: Api.AntiAffinityGroupListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroupResultsPage>>
  /** `POST /v1/anti-affinity-groups` */
  antiAffinityGroupCreate: (params: {
    query: Api.AntiAffinityGroupCreateQueryParams
    body: Json<Api.AntiAffinityGroupCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroup>>
  /** `GET /v1/anti-affinity-groups/:antiAffinityGroup` */
  antiAffinityGroupView: (params: {
    path: Api.AntiAffinityGroupViewPathParams
    query: Api.AntiAffinityGroupViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroup>>
  /** `PUT /v1/anti-affinity-groups/:antiAffinityGroup` */
  antiAffinityGroupUpdate: (params: {
    path: Api.AntiAffinityGroupUpdatePathParams
    query: Api.AntiAffinityGroupUpdateQueryParams
    body: Json<Api.AntiAffinityGroupUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroup>>
  /** `DELETE /v1/anti-affinity-groups/:antiAffinityGroup` */
  antiAffinityGroupDelete: (params: {
    path: Api.AntiAffinityGroupDeletePathParams
    query: Api.AntiAffinityGroupDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/anti-affinity-groups/:antiAffinityGroup/members` */
  antiAffinityGroupMemberList: (params: {
    path: Api.AntiAffinityGroupMemberListPathParams
    query: Api.AntiAffinityGroupMemberListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroupMemberResultsPage>>
  /** `GET /v1/anti-affinity-groups/:antiAffinityGroup/members/instance/:instance` */
  antiAffinityGroupMemberInstanceView: (params: {
    path: Api.AntiAffinityGroupMemberInstanceViewPathParams
    query: Api.AntiAffinityGroupMemberInstanceViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroupMember>>
  /** `POST /v1/anti-affinity-groups/:antiAffinityGroup/members/instance/:instance` */
  antiAffinityGroupMemberInstanceAdd: (params: {
    path: Api.AntiAffinityGroupMemberInstanceAddPathParams
    query: Api.AntiAffinityGroupMemberInstanceAddQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroupMember>>
  /** `DELETE /v1/anti-affinity-groups/:antiAffinityGroup/members/instance/:instance` */
  antiAffinityGroupMemberInstanceDelete: (params: {
    path: Api.AntiAffinityGroupMemberInstanceDeletePathParams
    query: Api.AntiAffinityGroupMemberInstanceDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/auth-settings` */
  authSettingsView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloAuthSettings>>
  /** `PUT /v1/auth-settings` */
  authSettingsUpdate: (params: {
    body: Json<Api.SiloAuthSettingsUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloAuthSettings>>
  /** `GET /v1/certificates` */
  certificateList: (params: {
    query: Api.CertificateListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.CertificateResultsPage>>
  /** `POST /v1/certificates` */
  certificateCreate: (params: {
    body: Json<Api.CertificateCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Certificate>>
  /** `GET /v1/certificates/:certificate` */
  certificateView: (params: {
    path: Api.CertificateViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Certificate>>
  /** `DELETE /v1/certificates/:certificate` */
  certificateDelete: (params: {
    path: Api.CertificateDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/disks` */
  diskList: (params: {
    query: Api.DiskListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.DiskResultsPage>>
  /** `POST /v1/disks` */
  diskCreate: (params: {
    query: Api.DiskCreateQueryParams
    body: Json<Api.DiskCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Disk>>
  /** `GET /v1/disks/:disk` */
  diskView: (params: {
    path: Api.DiskViewPathParams
    query: Api.DiskViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Disk>>
  /** `DELETE /v1/disks/:disk` */
  diskDelete: (params: {
    path: Api.DiskDeletePathParams
    query: Api.DiskDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/disks/:disk/bulk-write` */
  diskBulkWriteImport: (params: {
    path: Api.DiskBulkWriteImportPathParams
    query: Api.DiskBulkWriteImportQueryParams
    body: Json<Api.ImportBlocksBulkWrite>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/disks/:disk/bulk-write-start` */
  diskBulkWriteImportStart: (params: {
    path: Api.DiskBulkWriteImportStartPathParams
    query: Api.DiskBulkWriteImportStartQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/disks/:disk/bulk-write-stop` */
  diskBulkWriteImportStop: (params: {
    path: Api.DiskBulkWriteImportStopPathParams
    query: Api.DiskBulkWriteImportStopQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/disks/:disk/finalize` */
  diskFinalizeImport: (params: {
    path: Api.DiskFinalizeImportPathParams
    query: Api.DiskFinalizeImportQueryParams
    body: Json<Api.FinalizeDisk>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/external-subnets` */
  externalSubnetList: (params: {
    query: Api.ExternalSubnetListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalSubnetResultsPage>>
  /** `POST /v1/external-subnets` */
  externalSubnetCreate: (params: {
    query: Api.ExternalSubnetCreateQueryParams
    body: Json<Api.ExternalSubnetCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalSubnet>>
  /** `GET /v1/external-subnets/:externalSubnet` */
  externalSubnetView: (params: {
    path: Api.ExternalSubnetViewPathParams
    query: Api.ExternalSubnetViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalSubnet>>
  /** `PUT /v1/external-subnets/:externalSubnet` */
  externalSubnetUpdate: (params: {
    path: Api.ExternalSubnetUpdatePathParams
    query: Api.ExternalSubnetUpdateQueryParams
    body: Json<Api.ExternalSubnetUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalSubnet>>
  /** `DELETE /v1/external-subnets/:externalSubnet` */
  externalSubnetDelete: (params: {
    path: Api.ExternalSubnetDeletePathParams
    query: Api.ExternalSubnetDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/external-subnets/:externalSubnet/attach` */
  externalSubnetAttach: (params: {
    path: Api.ExternalSubnetAttachPathParams
    query: Api.ExternalSubnetAttachQueryParams
    body: Json<Api.ExternalSubnetAttach>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalSubnet>>
  /** `POST /v1/external-subnets/:externalSubnet/detach` */
  externalSubnetDetach: (params: {
    path: Api.ExternalSubnetDetachPathParams
    query: Api.ExternalSubnetDetachQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalSubnet>>
  /** `GET /v1/floating-ips` */
  floatingIpList: (params: {
    query: Api.FloatingIpListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FloatingIpResultsPage>>
  /** `POST /v1/floating-ips` */
  floatingIpCreate: (params: {
    query: Api.FloatingIpCreateQueryParams
    body: Json<Api.FloatingIpCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FloatingIp>>
  /** `GET /v1/floating-ips/:floatingIp` */
  floatingIpView: (params: {
    path: Api.FloatingIpViewPathParams
    query: Api.FloatingIpViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FloatingIp>>
  /** `PUT /v1/floating-ips/:floatingIp` */
  floatingIpUpdate: (params: {
    path: Api.FloatingIpUpdatePathParams
    query: Api.FloatingIpUpdateQueryParams
    body: Json<Api.FloatingIpUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FloatingIp>>
  /** `DELETE /v1/floating-ips/:floatingIp` */
  floatingIpDelete: (params: {
    path: Api.FloatingIpDeletePathParams
    query: Api.FloatingIpDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/floating-ips/:floatingIp/attach` */
  floatingIpAttach: (params: {
    path: Api.FloatingIpAttachPathParams
    query: Api.FloatingIpAttachQueryParams
    body: Json<Api.FloatingIpAttach>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FloatingIp>>
  /** `POST /v1/floating-ips/:floatingIp/detach` */
  floatingIpDetach: (params: {
    path: Api.FloatingIpDetachPathParams
    query: Api.FloatingIpDetachQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FloatingIp>>
  /** `GET /v1/groups` */
  groupList: (params: {
    query: Api.GroupListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.GroupResultsPage>>
  /** `GET /v1/groups/:groupId` */
  groupView: (params: {
    path: Api.GroupViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Group>>
  /** `GET /v1/images` */
  imageList: (params: {
    query: Api.ImageListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ImageResultsPage>>
  /** `POST /v1/images` */
  imageCreate: (params: {
    query: Api.ImageCreateQueryParams
    body: Json<Api.ImageCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Image>>
  /** `GET /v1/images/:image` */
  imageView: (params: {
    path: Api.ImageViewPathParams
    query: Api.ImageViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Image>>
  /** `DELETE /v1/images/:image` */
  imageDelete: (params: {
    path: Api.ImageDeletePathParams
    query: Api.ImageDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/images/:image/demote` */
  imageDemote: (params: {
    path: Api.ImageDemotePathParams
    query: Api.ImageDemoteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Image>>
  /** `POST /v1/images/:image/promote` */
  imagePromote: (params: {
    path: Api.ImagePromotePathParams
    query: Api.ImagePromoteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Image>>
  /** `GET /v1/instances` */
  instanceList: (params: {
    query: Api.InstanceListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceResultsPage>>
  /** `POST /v1/instances` */
  instanceCreate: (params: {
    query: Api.InstanceCreateQueryParams
    body: Json<Api.InstanceCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Instance>>
  /** `GET /v1/instances/:instance` */
  instanceView: (params: {
    path: Api.InstanceViewPathParams
    query: Api.InstanceViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Instance>>
  /** `PUT /v1/instances/:instance` */
  instanceUpdate: (params: {
    path: Api.InstanceUpdatePathParams
    query: Api.InstanceUpdateQueryParams
    body: Json<Api.InstanceUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Instance>>
  /** `DELETE /v1/instances/:instance` */
  instanceDelete: (params: {
    path: Api.InstanceDeletePathParams
    query: Api.InstanceDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/instances/:instance/affinity-groups` */
  instanceAffinityGroupList: (params: {
    path: Api.InstanceAffinityGroupListPathParams
    query: Api.InstanceAffinityGroupListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AffinityGroupResultsPage>>
  /** `GET /v1/instances/:instance/anti-affinity-groups` */
  instanceAntiAffinityGroupList: (params: {
    path: Api.InstanceAntiAffinityGroupListPathParams
    query: Api.InstanceAntiAffinityGroupListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AntiAffinityGroupResultsPage>>
  /** `GET /v1/instances/:instance/disks` */
  instanceDiskList: (params: {
    path: Api.InstanceDiskListPathParams
    query: Api.InstanceDiskListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.DiskResultsPage>>
  /** `POST /v1/instances/:instance/disks/attach` */
  instanceDiskAttach: (params: {
    path: Api.InstanceDiskAttachPathParams
    query: Api.InstanceDiskAttachQueryParams
    body: Json<Api.DiskPath>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Disk>>
  /** `POST /v1/instances/:instance/disks/detach` */
  instanceDiskDetach: (params: {
    path: Api.InstanceDiskDetachPathParams
    query: Api.InstanceDiskDetachQueryParams
    body: Json<Api.DiskPath>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Disk>>
  /** `GET /v1/instances/:instance/external-ips` */
  instanceExternalIpList: (params: {
    path: Api.InstanceExternalIpListPathParams
    query: Api.InstanceExternalIpListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalIpResultsPage>>
  /** `POST /v1/instances/:instance/external-ips/ephemeral` */
  instanceEphemeralIpAttach: (params: {
    path: Api.InstanceEphemeralIpAttachPathParams
    query: Api.InstanceEphemeralIpAttachQueryParams
    body: Json<Api.EphemeralIpCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalIp>>
  /** `DELETE /v1/instances/:instance/external-ips/ephemeral` */
  instanceEphemeralIpDetach: (params: {
    path: Api.InstanceEphemeralIpDetachPathParams
    query: Api.InstanceEphemeralIpDetachQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/instances/:instance/external-subnets` */
  instanceExternalSubnetList: (params: {
    path: Api.InstanceExternalSubnetListPathParams
    query: Api.InstanceExternalSubnetListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExternalSubnetResultsPage>>
  /** `GET /v1/instances/:instance/multicast-groups` */
  instanceMulticastGroupList: (params: {
    path: Api.InstanceMulticastGroupListPathParams
    query: Api.InstanceMulticastGroupListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceMulticastMemberResultsPage>>
  /** `PUT /v1/instances/:instance/multicast-groups/:multicastGroup` */
  instanceMulticastGroupJoin: (params: {
    path: Api.InstanceMulticastGroupJoinPathParams
    query: Api.InstanceMulticastGroupJoinQueryParams
    body: Json<Api.InstanceMulticastGroupJoin>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceMulticastMember>>
  /** `DELETE /v1/instances/:instance/multicast-groups/:multicastGroup` */
  instanceMulticastGroupLeave: (params: {
    path: Api.InstanceMulticastGroupLeavePathParams
    query: Api.InstanceMulticastGroupLeaveQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/instances/:instance/reboot` */
  instanceReboot: (params: {
    path: Api.InstanceRebootPathParams
    query: Api.InstanceRebootQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Instance>>
  /** `GET /v1/instances/:instance/serial-console` */
  instanceSerialConsole: (params: {
    path: Api.InstanceSerialConsolePathParams
    query: Api.InstanceSerialConsoleQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceSerialConsoleData>>
  /** `GET /v1/instances/:instance/serial-console/stream` */
  instanceSerialConsoleStream: (params: {
    path: Api.InstanceSerialConsoleStreamPathParams
    query: Api.InstanceSerialConsoleStreamQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `GET /v1/instances/:instance/ssh-public-keys` */
  instanceSshPublicKeyList: (params: {
    path: Api.InstanceSshPublicKeyListPathParams
    query: Api.InstanceSshPublicKeyListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SshKeyResultsPage>>
  /** `POST /v1/instances/:instance/start` */
  instanceStart: (params: {
    path: Api.InstanceStartPathParams
    query: Api.InstanceStartQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Instance>>
  /** `POST /v1/instances/:instance/stop` */
  instanceStop: (params: {
    path: Api.InstanceStopPathParams
    query: Api.InstanceStopQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Instance>>
  /** `GET /v1/internet-gateway-ip-addresses` */
  internetGatewayIpAddressList: (params: {
    query: Api.InternetGatewayIpAddressListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InternetGatewayIpAddressResultsPage>>
  /** `POST /v1/internet-gateway-ip-addresses` */
  internetGatewayIpAddressCreate: (params: {
    query: Api.InternetGatewayIpAddressCreateQueryParams
    body: Json<Api.InternetGatewayIpAddressCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InternetGatewayIpAddress>>
  /** `DELETE /v1/internet-gateway-ip-addresses/:address` */
  internetGatewayIpAddressDelete: (params: {
    path: Api.InternetGatewayIpAddressDeletePathParams
    query: Api.InternetGatewayIpAddressDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/internet-gateway-ip-pools` */
  internetGatewayIpPoolList: (params: {
    query: Api.InternetGatewayIpPoolListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InternetGatewayIpPoolResultsPage>>
  /** `POST /v1/internet-gateway-ip-pools` */
  internetGatewayIpPoolCreate: (params: {
    query: Api.InternetGatewayIpPoolCreateQueryParams
    body: Json<Api.InternetGatewayIpPoolCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InternetGatewayIpPool>>
  /** `DELETE /v1/internet-gateway-ip-pools/:pool` */
  internetGatewayIpPoolDelete: (params: {
    path: Api.InternetGatewayIpPoolDeletePathParams
    query: Api.InternetGatewayIpPoolDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/internet-gateways` */
  internetGatewayList: (params: {
    query: Api.InternetGatewayListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InternetGatewayResultsPage>>
  /** `POST /v1/internet-gateways` */
  internetGatewayCreate: (params: {
    query: Api.InternetGatewayCreateQueryParams
    body: Json<Api.InternetGatewayCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InternetGateway>>
  /** `GET /v1/internet-gateways/:gateway` */
  internetGatewayView: (params: {
    path: Api.InternetGatewayViewPathParams
    query: Api.InternetGatewayViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InternetGateway>>
  /** `DELETE /v1/internet-gateways/:gateway` */
  internetGatewayDelete: (params: {
    path: Api.InternetGatewayDeletePathParams
    query: Api.InternetGatewayDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/ip-pools` */
  ipPoolList: (params: {
    query: Api.IpPoolListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloIpPoolResultsPage>>
  /** `GET /v1/ip-pools/:pool` */
  ipPoolView: (params: {
    path: Api.IpPoolViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloIpPool>>
  /** `POST /v1/login/:siloName/local` */
  loginLocal: (params: {
    path: Api.LoginLocalPathParams
    body: Json<Api.UsernamePasswordCredentials>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/login-agreement` */
  loginAgreement: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloLoginAgreement>>
  /** `POST /v1/logout` */
  logout: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/me` */
  currentUserView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.CurrentUser>>
  /** `GET /v1/me/access-tokens` */
  currentUserAccessTokenList: (params: {
    query: Api.CurrentUserAccessTokenListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.DeviceAccessTokenResultsPage>>
  /** `DELETE /v1/me/access-tokens/:tokenId` */
  currentUserAccessTokenDelete: (params: {
    path: Api.CurrentUserAccessTokenDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/me/groups` */
  currentUserGroups: (params: {
    query: Api.CurrentUserGroupsQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.GroupResultsPage>>
  /** `GET /v1/me/ssh-keys` */
  currentUserSshKeyList: (params: {
    query: Api.CurrentUserSshKeyListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SshKeyResultsPage>>
  /** `POST /v1/me/ssh-keys` */
  currentUserSshKeyCreate: (params: {
    body: Json<Api.SshKeyCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SshKey>>
  /** `GET /v1/me/ssh-keys/:sshKey` */
  currentUserSshKeyView: (params: {
    path: Api.CurrentUserSshKeyViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SshKey>>
  /** `DELETE /v1/me/ssh-keys/:sshKey` */
  currentUserSshKeyDelete: (params: {
    path: Api.CurrentUserSshKeyDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/metrics/:metricName` */
  siloMetric: (params: {
    path: Api.SiloMetricPathParams
    query: Api.SiloMetricQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.MeasurementResultsPage>>
  /** `GET /v1/multicast-groups` */
  multicastGroupList: (params: {
    query: Api.MulticastGroupListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.MulticastGroupResultsPage>>
  /** `GET /v1/multicast-groups/:multicastGroup` */
  multicastGroupView: (params: {
    path: Api.MulticastGroupViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.MulticastGroup>>
  /** `GET /v1/multicast-groups/:multicastGroup/members` */
  multicastGroupMemberList: (params: {
    path: Api.MulticastGroupMemberListPathParams
    query: Api.MulticastGroupMemberListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.MulticastGroupMemberResultsPage>>
  /** `GET /v1/network-interfaces` */
  instanceNetworkInterfaceList: (params: {
    query: Api.InstanceNetworkInterfaceListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceNetworkInterfaceResultsPage>>
  /** `POST /v1/network-interfaces` */
  instanceNetworkInterfaceCreate: (params: {
    query: Api.InstanceNetworkInterfaceCreateQueryParams
    body: Json<Api.InstanceNetworkInterfaceCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceNetworkInterface>>
  /** `GET /v1/network-interfaces/:interface` */
  instanceNetworkInterfaceView: (params: {
    path: Api.InstanceNetworkInterfaceViewPathParams
    query: Api.InstanceNetworkInterfaceViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceNetworkInterface>>
  /** `PUT /v1/network-interfaces/:interface` */
  instanceNetworkInterfaceUpdate: (params: {
    path: Api.InstanceNetworkInterfaceUpdatePathParams
    query: Api.InstanceNetworkInterfaceUpdateQueryParams
    body: Json<Api.InstanceNetworkInterfaceUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceNetworkInterface>>
  /** `DELETE /v1/network-interfaces/:interface` */
  instanceNetworkInterfaceDelete: (params: {
    path: Api.InstanceNetworkInterfaceDeletePathParams
    query: Api.InstanceNetworkInterfaceDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/ping` */
  ping: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Ping>>
  /** `GET /v1/policy` */
  policyView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloRolePolicy>>
  /** `PUT /v1/policy` */
  policyUpdate: (params: {
    body: Json<Api.SiloRolePolicy>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloRolePolicy>>
  /** `GET /v1/projects` */
  projectList: (params: {
    query: Api.ProjectListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ProjectResultsPage>>
  /** `POST /v1/projects` */
  projectCreate: (params: {
    body: Json<Api.ProjectCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Project>>
  /** `GET /v1/projects/:project` */
  projectView: (params: {
    path: Api.ProjectViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Project>>
  /** `PUT /v1/projects/:project` */
  projectUpdate: (params: {
    path: Api.ProjectUpdatePathParams
    body: Json<Api.ProjectUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Project>>
  /** `DELETE /v1/projects/:project` */
  projectDelete: (params: {
    path: Api.ProjectDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/projects/:project/policy` */
  projectPolicyView: (params: {
    path: Api.ProjectPolicyViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ProjectRolePolicy>>
  /** `PUT /v1/projects/:project/policy` */
  projectPolicyUpdate: (params: {
    path: Api.ProjectPolicyUpdatePathParams
    body: Json<Api.ProjectRolePolicy>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ProjectRolePolicy>>
  /** `GET /v1/snapshots` */
  snapshotList: (params: {
    query: Api.SnapshotListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SnapshotResultsPage>>
  /** `POST /v1/snapshots` */
  snapshotCreate: (params: {
    query: Api.SnapshotCreateQueryParams
    body: Json<Api.SnapshotCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Snapshot>>
  /** `GET /v1/snapshots/:snapshot` */
  snapshotView: (params: {
    path: Api.SnapshotViewPathParams
    query: Api.SnapshotViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Snapshot>>
  /** `DELETE /v1/snapshots/:snapshot` */
  snapshotDelete: (params: {
    path: Api.SnapshotDeletePathParams
    query: Api.SnapshotDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/subnet-pools` */
  subnetPoolList: (params: {
    query: Api.SubnetPoolListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloSubnetPoolResultsPage>>
  /** `GET /v1/subnet-pools/:pool` */
  subnetPoolView: (params: {
    path: Api.SubnetPoolViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloSubnetPool>>
  /** `GET /v1/system/audit-log` */
  auditLogList: (params: {
    query: Api.AuditLogListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AuditLogEntryResultsPage>>
  /** `GET /v1/system/certificates` */
  siloCertificateList: (params: {
    query: Api.SiloCertificateListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.CertificateResultsPage>>
  /** `POST /v1/system/certificates` */
  siloCertificateCreate: (params: {
    query: Api.SiloCertificateCreateQueryParams
    body: Json<Api.CertificateCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Certificate>>
  /** `GET /v1/system/certificates/:certificate` */
  siloCertificateView: (params: {
    path: Api.SiloCertificateViewPathParams
    query: Api.SiloCertificateViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Certificate>>
  /** `DELETE /v1/system/certificates/:certificate` */
  siloCertificateDelete: (params: {
    path: Api.SiloCertificateDeletePathParams
    query: Api.SiloCertificateDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `PUT /v1/system/hardware/disk-adoption-request` */
  physicalDiskEnableAdoption: (params: {
    body: Json<Api.PhysicalDiskManufacturerIdentity>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.PhysicalDiskAdoptionRequest>>
  /** `DELETE /v1/system/hardware/disk-adoption-request/:physicalDiskAdoptionReqId` */
  physicalDiskDisableAdoption: (params: {
    path: Api.PhysicalDiskDisableAdoptionPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/hardware/disk-adoption-requests` */
  physicalDiskListAdoptionRequests: (params: {
    query: Api.PhysicalDiskListAdoptionRequestsQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.PhysicalDiskAdoptionRequestResultsPage>>
  /** `GET /v1/system/hardware/disks` */
  physicalDiskList: (params: {
    query: Api.PhysicalDiskListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.PhysicalDiskResultsPage>>
  /** `GET /v1/system/hardware/disks/:diskId` */
  physicalDiskView: (params: {
    path: Api.PhysicalDiskViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.PhysicalDisk>>
  /** `GET /v1/system/hardware/disks-unadopted` */
  physicalDiskListUnadopted: (params: {
    query: Api.PhysicalDiskListUnadoptedQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UnadoptedPhysicalDiskResultsPage>>
  /** `GET /v1/system/hardware/expunge-precheck` */
  expungePrecheckView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ExpungePrecheck>>
  /** `GET /v1/system/hardware/rack-switch-port/:rackId/:switchSlot/:port/lldp/neighbors` */
  networkingSwitchPortLldpNeighbors: (params: {
    path: Api.NetworkingSwitchPortLldpNeighborsPathParams
    query: Api.NetworkingSwitchPortLldpNeighborsQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.LldpNeighborResultsPage>>
  /** `GET /v1/system/hardware/racks` */
  rackList: (params: {
    query: Api.RackListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RackResultsPage>>
  /** `POST /v1/system/hardware/racks` */
  rackAdopt: (params: {
    body: Json<Api.RackToAdopt>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Rack>>
  /** `GET /v1/system/hardware/racks/:rackId` */
  rackView: (params: {
    path: Api.RackViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Rack>>
  /** `GET /v1/system/hardware/racks/:rackId/membership` */
  rackMembershipStatus: (params: {
    path: Api.RackMembershipStatusPathParams
    query: Api.RackMembershipStatusQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RackMembershipStatus>>
  /** `POST /v1/system/hardware/racks/:rackId/membership/abort` */
  rackMembershipAbort: (params: {
    path: Api.RackMembershipAbortPathParams
    query: Api.RackMembershipAbortQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RackMembershipStatus>>
  /** `POST /v1/system/hardware/racks/:rackId/membership/add` */
  rackMembershipAddSleds: (params: {
    path: Api.RackMembershipAddSledsPathParams
    body: Json<Api.RackMembershipAddSledsRequest>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RackMembershipStatus>>
  /** `GET /v1/system/hardware/racks-unadopted` */
  rackListUnadopted: (params: {
    query: Api.RackListUnadoptedQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UnadoptedRackResultsPage>>
  /** `GET /v1/system/hardware/sled-expunge-requests` */
  sledExpungeRequestList: (params: {
    query: Api.SledExpungeRequestListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SledExpungeRequestResultsPage>>
  /** `GET /v1/system/hardware/sled-expunge-requests/:sledExpungeRequestId` */
  sledExpungeRequestView: (params: {
    path: Api.SledExpungeRequestViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SledExpungeRequest>>
  /** `GET /v1/system/hardware/sleds` */
  sledList: (params: {
    query: Api.SledListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SledResultsPage>>
  /** `GET /v1/system/hardware/sleds/:sledId` */
  sledView: (params: {
    path: Api.SledViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Sled>>
  /** `GET /v1/system/hardware/sleds/:sledId/disks` */
  sledPhysicalDiskList: (params: {
    path: Api.SledPhysicalDiskListPathParams
    query: Api.SledPhysicalDiskListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.PhysicalDiskResultsPage>>
  /** `POST /v1/system/hardware/sleds/:sledId/expunge` */
  sledExpunge: (params: {
    path: Api.SledExpungePathParams
    body: Json<Api.SledExpunge>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SledExpungeResponse>>
  /** `GET /v1/system/hardware/sleds/:sledId/instances` */
  sledInstanceList: (params: {
    path: Api.SledInstanceListPathParams
    query: Api.SledInstanceListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SledInstanceResultsPage>>
  /** `PUT /v1/system/hardware/sleds/:sledId/provision-policy` */
  sledSetProvisionPolicy: (params: {
    path: Api.SledSetProvisionPolicyPathParams
    body: Json<Api.SledProvisionPolicyParams>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SledProvisionPolicyResponse>>
  /** `GET /v1/system/hardware/sleds-uninitialized` */
  sledListUninitialized: (params: {
    query: Api.SledListUninitializedQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UninitializedSledResultsPage>>
  /** `GET /v1/system/hardware/switch-port` */
  networkingSwitchPortList: (params: {
    query: Api.NetworkingSwitchPortListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SwitchPortResultsPage>>
  /** `GET /v1/system/hardware/switch-port/:port/lldp/config` */
  networkingSwitchPortLldpConfigView: (params: {
    path: Api.NetworkingSwitchPortLldpConfigViewPathParams
    query: Api.NetworkingSwitchPortLldpConfigViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.LldpLinkConfig>>
  /** `POST /v1/system/hardware/switch-port/:port/lldp/config` */
  networkingSwitchPortLldpConfigUpdate: (params: {
    path: Api.NetworkingSwitchPortLldpConfigUpdatePathParams
    query: Api.NetworkingSwitchPortLldpConfigUpdateQueryParams
    body: Json<Api.LldpLinkConfig>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/system/hardware/switch-port/:port/settings` */
  networkingSwitchPortApplySettings: (params: {
    path: Api.NetworkingSwitchPortApplySettingsPathParams
    query: Api.NetworkingSwitchPortApplySettingsQueryParams
    body: Json<Api.SwitchPortApplySettings>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `DELETE /v1/system/hardware/switch-port/:port/settings` */
  networkingSwitchPortClearSettings: (params: {
    path: Api.NetworkingSwitchPortClearSettingsPathParams
    query: Api.NetworkingSwitchPortClearSettingsQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/hardware/switch-port/:port/status` */
  networkingSwitchPortStatus: (params: {
    path: Api.NetworkingSwitchPortStatusPathParams
    query: Api.NetworkingSwitchPortStatusQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SwitchLinkState>>
  /** `GET /v1/system/hardware/switches` */
  switchList: (params: {
    query: Api.SwitchListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SwitchResultsPage>>
  /** `GET /v1/system/hardware/switches/:switchId` */
  switchView: (params: {
    path: Api.SwitchViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Switch>>
  /** `GET /v1/system/identity-providers` */
  siloIdentityProviderList: (params: {
    query: Api.SiloIdentityProviderListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IdentityProviderResultsPage>>
  /** `POST /v1/system/identity-providers/local/users` */
  localIdpUserCreate: (params: {
    query: Api.LocalIdpUserCreateQueryParams
    body: Json<Api.UserCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.User>>
  /** `DELETE /v1/system/identity-providers/local/users/:userId` */
  localIdpUserDelete: (params: {
    path: Api.LocalIdpUserDeletePathParams
    query: Api.LocalIdpUserDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/system/identity-providers/local/users/:userId/set-password` */
  localIdpUserSetPassword: (params: {
    path: Api.LocalIdpUserSetPasswordPathParams
    query: Api.LocalIdpUserSetPasswordQueryParams
    body: Json<Api.UserPassword>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/system/identity-providers/saml` */
  samlIdentityProviderCreate: (params: {
    query: Api.SamlIdentityProviderCreateQueryParams
    body: Json<Api.SamlIdentityProviderCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SamlIdentityProvider>>
  /** `GET /v1/system/identity-providers/saml/:provider` */
  samlIdentityProviderView: (params: {
    path: Api.SamlIdentityProviderViewPathParams
    query: Api.SamlIdentityProviderViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SamlIdentityProvider>>
  /** `GET /v1/system/ip-pools` */
  systemIpPoolList: (params: {
    query: Api.SystemIpPoolListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPoolResultsPage>>
  /** `POST /v1/system/ip-pools` */
  systemIpPoolCreate: (params: {
    body: Json<Api.IpPoolCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPool>>
  /** `GET /v1/system/ip-pools/:pool` */
  systemIpPoolView: (params: {
    path: Api.SystemIpPoolViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPool>>
  /** `PUT /v1/system/ip-pools/:pool` */
  systemIpPoolUpdate: (params: {
    path: Api.SystemIpPoolUpdatePathParams
    body: Json<Api.IpPoolUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPool>>
  /** `DELETE /v1/system/ip-pools/:pool` */
  systemIpPoolDelete: (params: {
    path: Api.SystemIpPoolDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/system/ip-pools/:pool/assignment` */
  systemIpPoolAssign: (params: {
    path: Api.SystemIpPoolAssignPathParams
    body: Json<Api.IpPoolAssignParam>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPool>>
  /** `GET /v1/system/ip-pools/:pool/ranges` */
  systemIpPoolRangeList: (params: {
    path: Api.SystemIpPoolRangeListPathParams
    query: Api.SystemIpPoolRangeListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPoolRangeResultsPage>>
  /** `POST /v1/system/ip-pools/:pool/ranges/add` */
  systemIpPoolRangeAdd: (params: {
    path: Api.SystemIpPoolRangeAddPathParams
    body: Json<Api.IpRange>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPoolRange>>
  /** `POST /v1/system/ip-pools/:pool/ranges/remove` */
  systemIpPoolRangeRemove: (params: {
    path: Api.SystemIpPoolRangeRemovePathParams
    body: Json<Api.IpRange>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/ip-pools/:pool/silos` */
  systemIpPoolSiloList: (params: {
    path: Api.SystemIpPoolSiloListPathParams
    query: Api.SystemIpPoolSiloListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPoolSiloLinkResultsPage>>
  /** `POST /v1/system/ip-pools/:pool/silos` */
  systemIpPoolSiloLink: (params: {
    path: Api.SystemIpPoolSiloLinkPathParams
    body: Json<Api.IpPoolLinkSilo>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPoolSiloLink>>
  /** `PUT /v1/system/ip-pools/:pool/silos/:silo` */
  systemIpPoolSiloUpdate: (params: {
    path: Api.SystemIpPoolSiloUpdatePathParams
    body: Json<Api.IpPoolSiloUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPoolSiloLink>>
  /** `DELETE /v1/system/ip-pools/:pool/silos/:silo` */
  systemIpPoolSiloUnlink: (params: {
    path: Api.SystemIpPoolSiloUnlinkPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/ip-pools/:pool/utilization` */
  systemIpPoolUtilizationView: (params: {
    path: Api.SystemIpPoolUtilizationViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.IpPoolUtilization>>
  /** `GET /v1/system/metrics/:metricName` */
  systemMetric: (params: {
    path: Api.SystemMetricPathParams
    query: Api.SystemMetricQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.MeasurementResultsPage>>
  /** `GET /v1/system/networking/address-lot` */
  networkingAddressLotList: (params: {
    query: Api.NetworkingAddressLotListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AddressLotResultsPage>>
  /** `POST /v1/system/networking/address-lot` */
  networkingAddressLotCreate: (params: {
    body: Json<Api.AddressLotCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AddressLotCreateResponse>>
  /** `GET /v1/system/networking/address-lot/:addressLot` */
  networkingAddressLotView: (params: {
    path: Api.NetworkingAddressLotViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AddressLotViewResponse>>
  /** `DELETE /v1/system/networking/address-lot/:addressLot` */
  networkingAddressLotDelete: (params: {
    path: Api.NetworkingAddressLotDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/networking/address-lot/:addressLot/blocks` */
  networkingAddressLotBlockList: (params: {
    path: Api.NetworkingAddressLotBlockListPathParams
    query: Api.NetworkingAddressLotBlockListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AddressLotBlockResultsPage>>
  /** `GET /v1/system/networking/allow-list` */
  networkingAllowListView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AllowList>>
  /** `PUT /v1/system/networking/allow-list` */
  networkingAllowListUpdate: (params: {
    body: Json<Api.AllowListUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AllowList>>
  /** `POST /v1/system/networking/bfd-disable` */
  networkingBfdDisable: (params: {
    body: Json<Api.BfdSessionDisable>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/system/networking/bfd-enable` */
  networkingBfdEnable: (params: {
    body: Json<Api.BfdSessionEnable>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/networking/bfd-status` */
  networkingBfdStatus: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BfdStatus[]>>
  /** `GET /v1/system/networking/bgp` */
  networkingBgpConfigList: (params: {
    query: Api.NetworkingBgpConfigListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpConfigResultsPage>>
  /** `PUT /v1/system/networking/bgp` */
  networkingBgpConfigUpdate: (params: {
    query: Api.NetworkingBgpConfigUpdateQueryParams
    body: Json<Api.BgpConfigUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpConfig>>
  /** `POST /v1/system/networking/bgp` */
  networkingBgpConfigCreate: (params: {
    body: Json<Api.BgpConfigCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpConfig>>
  /** `DELETE /v1/system/networking/bgp` */
  networkingBgpConfigDelete: (params: {
    query: Api.NetworkingBgpConfigDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/networking/bgp-announce-set` */
  networkingBgpAnnounceSetList: (params: {
    query: Api.NetworkingBgpAnnounceSetListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpAnnounceSet[]>>
  /** `PUT /v1/system/networking/bgp-announce-set` */
  networkingBgpAnnounceSetUpdate: (params: {
    body: Json<Api.BgpAnnounceSetCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpAnnounceSet>>
  /** `DELETE /v1/system/networking/bgp-announce-set/:announceSet` */
  networkingBgpAnnounceSetDelete: (params: {
    path: Api.NetworkingBgpAnnounceSetDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/networking/bgp-announce-set/:announceSet/announcement` */
  networkingBgpAnnouncementList: (params: {
    path: Api.NetworkingBgpAnnouncementListPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpAnnouncement[]>>
  /** `GET /v1/system/networking/bgp-exported` */
  networkingBgpExported: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpExported[]>>
  /** `GET /v1/system/networking/bgp-imported` */
  networkingBgpImported: (params: {
    query: Api.NetworkingBgpImportedQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpImported[]>>
  /** `GET /v1/system/networking/bgp-message-history` */
  networkingBgpMessageHistory: (params: {
    query: Api.NetworkingBgpMessageHistoryQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AggregateBgpMessageHistory>>
  /** `GET /v1/system/networking/bgp-status` */
  networkingBgpStatus: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.BgpPeerStatus[]>>
  /** `GET /v1/system/networking/inbound-icmp` */
  networkingInboundIcmpView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ServiceIcmpConfig>>
  /** `PUT /v1/system/networking/inbound-icmp` */
  networkingInboundIcmpUpdate: (params: {
    body: Json<Api.ServiceIcmpConfig>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/networking/loopback-address` */
  networkingLoopbackAddressList: (params: {
    query: Api.NetworkingLoopbackAddressListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.LoopbackAddressResultsPage>>
  /** `POST /v1/system/networking/loopback-address` */
  networkingLoopbackAddressCreate: (params: {
    body: Json<Api.LoopbackAddressCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.LoopbackAddress>>
  /** `DELETE /v1/system/networking/loopback-address/:rackId/:switchSlot/:address/:subnetMask` */
  networkingLoopbackAddressDelete: (params: {
    path: Api.NetworkingLoopbackAddressDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/networking/settings` */
  systemNetworkingSettingsView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SystemNetworkingSettings>>
  /** `PUT /v1/system/networking/settings` */
  systemNetworkingSettingsUpdate: (params: {
    body: Json<Api.SystemNetworkingSettingsUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SystemNetworkingSettings>>
  /** `GET /v1/system/networking/switch-port-settings` */
  networkingSwitchPortSettingsList: (params: {
    query: Api.NetworkingSwitchPortSettingsListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SwitchPortSettingsIdentityResultsPage>>
  /** `POST /v1/system/networking/switch-port-settings` */
  networkingSwitchPortSettingsCreate: (params: {
    body: Json<Api.SwitchPortSettingsCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SwitchPortSettings>>
  /** `DELETE /v1/system/networking/switch-port-settings` */
  networkingSwitchPortSettingsDelete: (params: {
    query: Api.NetworkingSwitchPortSettingsDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/networking/switch-port-settings/:port` */
  networkingSwitchPortSettingsView: (params: {
    path: Api.NetworkingSwitchPortSettingsViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SwitchPortSettings>>
  /** `GET /v1/system/policy` */
  systemPolicyView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FleetRolePolicy>>
  /** `PUT /v1/system/policy` */
  systemPolicyUpdate: (params: {
    body: Json<Api.FleetRolePolicy>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.FleetRolePolicy>>
  /** `GET /v1/system/problems` */
  problemList: (params: {
    query: Api.ProblemListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ProblemResultsPage>>
  /** `GET /v1/system/problems/:problemId` */
  problemView: (params: {
    path: Api.ProblemViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Problem>>
  /** `GET /v1/system/problems/:problemId/alerts` */
  problemAlertList: (params: {
    path: Api.ProblemAlertListPathParams
    query: Api.ProblemAlertListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.AlertResultsPage>>
  /** `GET /v1/system/problems/:problemId/causes` */
  problemCausesList: (params: {
    path: Api.ProblemCausesListPathParams
    query: Api.ProblemCausesListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RelatedProblemResultsPage>>
  /** `GET /v1/system/problems/:problemId/consequences` */
  problemConsequencesList: (params: {
    path: Api.ProblemConsequencesListPathParams
    query: Api.ProblemConsequencesListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RelatedProblemResultsPage>>
  /** `GET /v1/system/problems/:problemId/impacts` */
  problemImpactList: (params: {
    path: Api.ProblemImpactListPathParams
    query: Api.ProblemImpactListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ProblemImpactResultsPage>>
  /** `GET /v1/system/problems/:problemId/support-bundles` */
  problemSupportBundlesList: (params: {
    path: Api.ProblemSupportBundlesListPathParams
    query: Api.ProblemSupportBundlesListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SupportBundleInfoResultsPage>>
  /** `GET /v1/system/scim/tokens` */
  scimTokenList: (params: {
    query: Api.ScimTokenListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ScimClientBearerToken[]>>
  /** `POST /v1/system/scim/tokens` */
  scimTokenCreate: (params: {
    query: Api.ScimTokenCreateQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ScimClientBearerTokenValue>>
  /** `GET /v1/system/scim/tokens/:tokenId` */
  scimTokenView: (params: {
    path: Api.ScimTokenViewPathParams
    query: Api.ScimTokenViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ScimClientBearerToken>>
  /** `DELETE /v1/system/scim/tokens/:tokenId` */
  scimTokenDelete: (params: {
    path: Api.ScimTokenDeletePathParams
    query: Api.ScimTokenDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/silo-quotas` */
  systemQuotasList: (params: {
    query: Api.SystemQuotasListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloQuotasResultsPage>>
  /** `GET /v1/system/silos` */
  siloList: (params: {
    query: Api.SiloListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloResultsPage>>
  /** `POST /v1/system/silos` */
  siloCreate: (params: {
    body: Json<Api.SiloCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Silo>>
  /** `GET /v1/system/silos/:silo` */
  siloView: (params: {
    path: Api.SiloViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Silo>>
  /** `DELETE /v1/system/silos/:silo` */
  siloDelete: (params: {
    path: Api.SiloDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/silos/:silo/ip-pools` */
  siloIpPoolList: (params: {
    path: Api.SiloIpPoolListPathParams
    query: Api.SiloIpPoolListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloIpPoolResultsPage>>
  /** `GET /v1/system/silos/:silo/policy` */
  siloPolicyView: (params: {
    path: Api.SiloPolicyViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloRolePolicy>>
  /** `PUT /v1/system/silos/:silo/policy` */
  siloPolicyUpdate: (params: {
    path: Api.SiloPolicyUpdatePathParams
    body: Json<Api.SiloRolePolicy>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloRolePolicy>>
  /** `GET /v1/system/silos/:silo/quotas` */
  siloQuotasView: (params: {
    path: Api.SiloQuotasViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloQuotas>>
  /** `PUT /v1/system/silos/:silo/quotas` */
  siloQuotasUpdate: (params: {
    path: Api.SiloQuotasUpdatePathParams
    body: Json<Api.SiloQuotasUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloQuotas>>
  /** `GET /v1/system/silos/:silo/subnet-pools` */
  siloSubnetPoolList: (params: {
    path: Api.SiloSubnetPoolListPathParams
    query: Api.SiloSubnetPoolListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloSubnetPoolResultsPage>>
  /** `GET /v1/system/subnet-pools` */
  systemSubnetPoolList: (params: {
    query: Api.SystemSubnetPoolListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPoolResultsPage>>
  /** `POST /v1/system/subnet-pools` */
  systemSubnetPoolCreate: (params: {
    body: Json<Api.SubnetPoolCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPool>>
  /** `GET /v1/system/subnet-pools/:pool` */
  systemSubnetPoolView: (params: {
    path: Api.SystemSubnetPoolViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPool>>
  /** `PUT /v1/system/subnet-pools/:pool` */
  systemSubnetPoolUpdate: (params: {
    path: Api.SystemSubnetPoolUpdatePathParams
    body: Json<Api.SubnetPoolUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPool>>
  /** `DELETE /v1/system/subnet-pools/:pool` */
  systemSubnetPoolDelete: (params: {
    path: Api.SystemSubnetPoolDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/subnet-pools/:pool/members` */
  systemSubnetPoolMemberList: (params: {
    path: Api.SystemSubnetPoolMemberListPathParams
    query: Api.SystemSubnetPoolMemberListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPoolMemberResultsPage>>
  /** `POST /v1/system/subnet-pools/:pool/members/add` */
  systemSubnetPoolMemberAdd: (params: {
    path: Api.SystemSubnetPoolMemberAddPathParams
    body: Json<Api.SubnetPoolMemberAdd>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPoolMember>>
  /** `POST /v1/system/subnet-pools/:pool/members/remove` */
  systemSubnetPoolMemberRemove: (params: {
    path: Api.SystemSubnetPoolMemberRemovePathParams
    body: Json<Api.SubnetPoolMemberRemove>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/subnet-pools/:pool/silos` */
  systemSubnetPoolSiloList: (params: {
    path: Api.SystemSubnetPoolSiloListPathParams
    query: Api.SystemSubnetPoolSiloListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPoolSiloLinkResultsPage>>
  /** `POST /v1/system/subnet-pools/:pool/silos` */
  systemSubnetPoolSiloLink: (params: {
    path: Api.SystemSubnetPoolSiloLinkPathParams
    body: Json<Api.SubnetPoolLinkSilo>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPoolSiloLink>>
  /** `PUT /v1/system/subnet-pools/:pool/silos/:silo` */
  systemSubnetPoolSiloUpdate: (params: {
    path: Api.SystemSubnetPoolSiloUpdatePathParams
    body: Json<Api.SubnetPoolSiloUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPoolSiloLink>>
  /** `DELETE /v1/system/subnet-pools/:pool/silos/:silo` */
  systemSubnetPoolSiloUnlink: (params: {
    path: Api.SystemSubnetPoolSiloUnlinkPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/subnet-pools/:pool/utilization` */
  systemSubnetPoolUtilizationView: (params: {
    path: Api.SystemSubnetPoolUtilizationViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SubnetPoolUtilization>>
  /** `GET /v1/system/support-bundles` */
  supportBundleList: (params: {
    query: Api.SupportBundleListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SupportBundleInfoResultsPage>>
  /** `POST /v1/system/support-bundles` */
  supportBundleCreate: (params: {
    body: Json<Api.SupportBundleCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SupportBundleInfo>>
  /** `GET /v1/system/support-bundles/:bundleId` */
  supportBundleView: (params: {
    path: Api.SupportBundleViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SupportBundleInfo>>
  /** `PUT /v1/system/support-bundles/:bundleId` */
  supportBundleUpdate: (params: {
    path: Api.SupportBundleUpdatePathParams
    body: Json<Api.SupportBundleUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SupportBundleInfo>>
  /** `DELETE /v1/system/support-bundles/:bundleId` */
  supportBundleDelete: (params: {
    path: Api.SupportBundleDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/support-bundles/:bundleId/download` */
  supportBundleDownload: (params: {
    path: Api.SupportBundleDownloadPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `HEAD /v1/system/support-bundles/:bundleId/download` */
  supportBundleHead: (params: {
    path: Api.SupportBundleHeadPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `GET /v1/system/support-bundles/:bundleId/download/:file` */
  supportBundleDownloadFile: (params: {
    path: Api.SupportBundleDownloadFilePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `HEAD /v1/system/support-bundles/:bundleId/download/:file` */
  supportBundleHeadFile: (params: {
    path: Api.SupportBundleHeadFilePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `GET /v1/system/support-bundles/:bundleId/index` */
  supportBundleIndex: (params: {
    path: Api.SupportBundleIndexPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusOrResponse>
  /** `POST /v1/system/timeseries/query` */
  systemTimeseriesQuery: (params: {
    body: Json<Api.TimeseriesQuery>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.OxqlQueryResult>>
  /** `GET /v1/system/timeseries/schemas` */
  systemTimeseriesSchemaList: (params: {
    query: Api.SystemTimeseriesSchemaListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.TimeseriesSchemaResultsPage>>
  /** `PUT /v1/system/update/recovery-finish` */
  systemUpdateRecoveryFinish: (params: {
    body: Json<Api.SetTargetReleaseParams>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/update/repositories` */
  systemUpdateRepositoryList: (params: {
    query: Api.SystemUpdateRepositoryListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.TufRepoResultsPage>>
  /** `PUT /v1/system/update/repositories` */
  systemUpdateRepositoryUpload: (params: {
    query: Api.SystemUpdateRepositoryUploadQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.TufRepoUpload>>
  /** `GET /v1/system/update/repositories/:systemVersion` */
  systemUpdateRepositoryView: (params: {
    path: Api.SystemUpdateRepositoryViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.TufRepo>>
  /** `GET /v1/system/update/status` */
  systemUpdateStatus: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UpdateStatus>>
  /** `PUT /v1/system/update/target-release` */
  targetReleaseUpdate: (params: {
    body: Json<Api.SetTargetReleaseParams>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/update/trust-roots` */
  systemUpdateTrustRootList: (params: {
    query: Api.SystemUpdateTrustRootListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UpdatesTrustRootResultsPage>>
  /** `POST /v1/system/update/trust-roots` */
  systemUpdateTrustRootCreate: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UpdatesTrustRoot>>
  /** `GET /v1/system/update/trust-roots/:trustRootId` */
  systemUpdateTrustRootView: (params: {
    path: Api.SystemUpdateTrustRootViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UpdatesTrustRoot>>
  /** `DELETE /v1/system/update/trust-roots/:trustRootId` */
  systemUpdateTrustRootDelete: (params: {
    path: Api.SystemUpdateTrustRootDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/system/users` */
  siloUserList: (params: {
    query: Api.SiloUserListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UserResultsPage>>
  /** `GET /v1/system/users/:userId` */
  siloUserView: (params: {
    path: Api.SiloUserViewPathParams
    query: Api.SiloUserViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.User>>
  /** `GET /v1/system/users-builtin` */
  userBuiltinList: (params: {
    query: Api.UserBuiltinListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UserBuiltinResultsPage>>
  /** `GET /v1/system/users-builtin/:user` */
  userBuiltinView: (params: {
    path: Api.UserBuiltinViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UserBuiltin>>
  /** `GET /v1/system/utilization/silos` */
  siloUtilizationList: (params: {
    query: Api.SiloUtilizationListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloUtilizationResultsPage>>
  /** `GET /v1/system/utilization/silos/:silo` */
  siloUtilizationView: (params: {
    path: Api.SiloUtilizationViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SiloUtilization>>
  /** `GET /v1/system/wicket/ssh-auth` */
  wicketSshAuthView: (params: {
    query: Api.WicketSshAuthViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.WicketSshAuth>>
  /** `POST /v1/system/wicket/ssh-auth` */
  wicketSshAuthCreate: (params: {
    body: Json<Api.WicketSshAuthCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.WicketSshAuth>>
  /** `GET /v1/system/wicket/ssh-auth/status` */
  wicketSshAuthStatus: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.WicketSshAuthStatus>>
  /** `POST /v1/timeseries/query` */
  timeseriesQuery: (params: {
    query: Api.TimeseriesQueryQueryParams
    body: Json<Api.TimeseriesQuery>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.OxqlQueryResult>>
  /** `GET /v1/users` */
  userList: (params: {
    query: Api.UserListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.UserResultsPage>>
  /** `GET /v1/users/:userId` */
  userView: (params: {
    path: Api.UserViewPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.User>>
  /** `GET /v1/users/:userId/access-tokens` */
  userTokenList: (params: {
    path: Api.UserTokenListPathParams
    query: Api.UserTokenListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.DeviceAccessTokenResultsPage>>
  /** `POST /v1/users/:userId/logout` */
  userLogout: (params: {
    path: Api.UserLogoutPathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/users/:userId/sessions` */
  userSessionList: (params: {
    path: Api.UserSessionListPathParams
    query: Api.UserSessionListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.ConsoleSessionResultsPage>>
  /** `GET /v1/utilization` */
  utilizationView: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Utilization>>
  /** `GET /v1/version` */
  systemVersion: (params: {
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.SystemVersion>>
  /** `GET /v1/vpc-firewall-rules` */
  vpcFirewallRulesView: (params: {
    query: Api.VpcFirewallRulesViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcFirewallRules>>
  /** `PUT /v1/vpc-firewall-rules` */
  vpcFirewallRulesUpdate: (params: {
    query: Api.VpcFirewallRulesUpdateQueryParams
    body: Json<Api.VpcFirewallRuleUpdateParams>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcFirewallRules>>
  /** `GET /v1/vpc-router-routes` */
  vpcRouterRouteList: (params: {
    query: Api.VpcRouterRouteListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RouterRouteResultsPage>>
  /** `POST /v1/vpc-router-routes` */
  vpcRouterRouteCreate: (params: {
    query: Api.VpcRouterRouteCreateQueryParams
    body: Json<Api.RouterRouteCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RouterRoute>>
  /** `GET /v1/vpc-router-routes/:route` */
  vpcRouterRouteView: (params: {
    path: Api.VpcRouterRouteViewPathParams
    query: Api.VpcRouterRouteViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RouterRoute>>
  /** `PUT /v1/vpc-router-routes/:route` */
  vpcRouterRouteUpdate: (params: {
    path: Api.VpcRouterRouteUpdatePathParams
    query: Api.VpcRouterRouteUpdateQueryParams
    body: Json<Api.RouterRouteUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.RouterRoute>>
  /** `DELETE /v1/vpc-router-routes/:route` */
  vpcRouterRouteDelete: (params: {
    path: Api.VpcRouterRouteDeletePathParams
    query: Api.VpcRouterRouteDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/vpc-routers` */
  vpcRouterList: (params: {
    query: Api.VpcRouterListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcRouterResultsPage>>
  /** `POST /v1/vpc-routers` */
  vpcRouterCreate: (params: {
    query: Api.VpcRouterCreateQueryParams
    body: Json<Api.VpcRouterCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcRouter>>
  /** `GET /v1/vpc-routers/:router` */
  vpcRouterView: (params: {
    path: Api.VpcRouterViewPathParams
    query: Api.VpcRouterViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcRouter>>
  /** `PUT /v1/vpc-routers/:router` */
  vpcRouterUpdate: (params: {
    path: Api.VpcRouterUpdatePathParams
    query: Api.VpcRouterUpdateQueryParams
    body: Json<Api.VpcRouterUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcRouter>>
  /** `DELETE /v1/vpc-routers/:router` */
  vpcRouterDelete: (params: {
    path: Api.VpcRouterDeletePathParams
    query: Api.VpcRouterDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/vpc-subnets` */
  vpcSubnetList: (params: {
    query: Api.VpcSubnetListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcSubnetResultsPage>>
  /** `POST /v1/vpc-subnets` */
  vpcSubnetCreate: (params: {
    query: Api.VpcSubnetCreateQueryParams
    body: Json<Api.VpcSubnetCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcSubnet>>
  /** `GET /v1/vpc-subnets/:subnet` */
  vpcSubnetView: (params: {
    path: Api.VpcSubnetViewPathParams
    query: Api.VpcSubnetViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcSubnet>>
  /** `PUT /v1/vpc-subnets/:subnet` */
  vpcSubnetUpdate: (params: {
    path: Api.VpcSubnetUpdatePathParams
    query: Api.VpcSubnetUpdateQueryParams
    body: Json<Api.VpcSubnetUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcSubnet>>
  /** `DELETE /v1/vpc-subnets/:subnet` */
  vpcSubnetDelete: (params: {
    path: Api.VpcSubnetDeletePathParams
    query: Api.VpcSubnetDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/vpc-subnets/:subnet/network-interfaces` */
  vpcSubnetListNetworkInterfaces: (params: {
    path: Api.VpcSubnetListNetworkInterfacesPathParams
    query: Api.VpcSubnetListNetworkInterfacesQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.InstanceNetworkInterfaceResultsPage>>
  /** `GET /v1/vpcs` */
  vpcList: (params: {
    query: Api.VpcListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.VpcResultsPage>>
  /** `POST /v1/vpcs` */
  vpcCreate: (params: {
    query: Api.VpcCreateQueryParams
    body: Json<Api.VpcCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Vpc>>
  /** `GET /v1/vpcs/:vpc` */
  vpcView: (params: {
    path: Api.VpcViewPathParams
    query: Api.VpcViewQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Vpc>>
  /** `PUT /v1/vpcs/:vpc` */
  vpcUpdate: (params: {
    path: Api.VpcUpdatePathParams
    query: Api.VpcUpdateQueryParams
    body: Json<Api.VpcUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.Vpc>>
  /** `DELETE /v1/vpcs/:vpc` */
  vpcDelete: (params: {
    path: Api.VpcDeletePathParams
    query: Api.VpcDeleteQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `POST /v1/webhook-receivers` */
  webhookReceiverCreate: (params: {
    body: Json<Api.WebhookCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.WebhookReceiver>>
  /** `PUT /v1/webhook-receivers/:receiver` */
  webhookReceiverUpdate: (params: {
    path: Api.WebhookReceiverUpdatePathParams
    body: Json<Api.WebhookReceiverUpdate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
  /** `GET /v1/webhook-secrets` */
  webhookSecretsList: (params: {
    query: Api.WebhookSecretsListQueryParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.WebhookSecrets>>
  /** `POST /v1/webhook-secrets` */
  webhookSecretsAdd: (params: {
    query: Api.WebhookSecretsAddQueryParams
    body: Json<Api.WebhookSecretCreate>
    req: Request
    cookies: Record<string, string>
  }) => Promisable<HandlerResult<Api.WebhookSecret>>
  /** `DELETE /v1/webhook-secrets/:secretId` */
  webhookSecretsDelete: (params: {
    path: Api.WebhookSecretsDeletePathParams
    req: Request
    cookies: Record<string, string>
  }) => Promisable<StatusCode>
}

function validateParams<S extends ZodType>(
  schema: S,
  req: Request,
  pathParams: PathParams
) {
  const rawParams = new URLSearchParams(new URL(req.url).search)
  const params: [string, unknown][] = []

  // Ensure numeric params like `limit` are parsed as numbers
  for (const [name, value] of rawParams) {
    params.push([name, isNaN(Number(value)) ? value : Number(value)])
  }

  const result = schema.safeParse({
    path: pathParams,
    query: Object.fromEntries(params),
  })

  if (result.success) {
    return { params: result.data }
  }

  // if any of the errors come from path params, just 404 — the resource cannot
  // exist if there's no valid name
  const status = result.error.issues.some((e) => e.path[0] === 'path') ? 404 : 400
  const error_code = status === 404 ? 'NotFound' : 'InvalidRequest'
  const message = 'Zod error for params: ' + JSON.stringify(result.error)
  return { paramsErr: json({ error_code, message }, { status }) }
}

const handler =
  (
    handler: MSWHandlers[keyof MSWHandlers],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    paramSchema: ZodType<any> | null,
    bodySchema: ZodType | null
  ) =>
  async ({
    request: req,
    params: pathParams,
    cookies,
  }: {
    request: Request
    params: PathParams
    cookies: Record<string, string | string[]>
  }) => {
    const { params, paramsErr } = paramSchema
      ? validateParams(paramSchema, req, pathParams)
      : { params: {}, paramsErr: undefined }
    if (paramsErr) return paramsErr

    const { path, query } = params

    let body = undefined
    if (bodySchema) {
      const rawBody = await req.json()
      const result = bodySchema.transform(snakeify).safeParse(rawBody)
      if (!result.success) {
        const message = 'Zod error for body: ' + JSON.stringify(result.error)
        return json({ error_code: 'InvalidRequest', message }, { status: 400 })
      }
      body = result.data
    }

    try {
      // TypeScript can't narrow the handler down because there's not an explicit relationship between the schema
      // being present and the shape of the handler API. The type of this function could be resolved such that the
      // relevant schema is required if and only if the handler has a type that matches the inferred schema
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await (handler as any).apply(null, [
        { path, query, body, req, cookies },
      ])
      if (typeof result === 'number') {
        return new HttpResponse(null, { status: result })
      }
      if (result instanceof Response) {
        return result
      }
      return json(result)
    } catch (thrown) {
      if (typeof thrown === 'number') {
        return new HttpResponse(null, { status: thrown })
      }
      if (typeof thrown === 'string') {
        return json({ message: thrown }, { status: 400 })
      }
      if (thrown instanceof Response) {
        return thrown
      }

      // if it's not one of those, then we don't know what to do with it
      console.error('Unexpected mock error', thrown)
      if (typeof thrown === 'function') {
        console.error(
          "It looks like you've accidentally thrown an error constructor function from a mock handler without calling it!"
        )
      }
      // rethrow so everything breaks because this isn't supposed to happen
      throw thrown
    }
  }

export function makeHandlers(handlers: MSWHandlers): HttpHandler[] {
  return [
    http.post('/device/auth', handler(handlers['deviceAuthRequest'], null, null)),
    http.post(
      '/device/confirm',
      handler(handlers['deviceAuthConfirm'], null, schema.DeviceAuthVerify)
    ),
    http.post('/device/token', handler(handlers['deviceAccessToken'], null, null)),
    http.get(
      '/experimental/v1/probes',
      handler(handlers['probeList'], schema.params.probeList, null)
    ),
    http.post(
      '/experimental/v1/probes',
      handler(handlers['probeCreate'], schema.params.probeCreate, schema.ProbeCreate)
    ),
    http.get(
      '/experimental/v1/probes/:probe',
      handler(handlers['probeView'], schema.params.probeView, null)
    ),
    http.delete(
      '/experimental/v1/probes/:probe',
      handler(handlers['probeDelete'], schema.params.probeDelete, null)
    ),
    http.post(
      '/login/:siloName/saml/:providerName',
      handler(handlers['loginSaml'], schema.params.loginSaml, null)
    ),
    http.get(
      '/v1/affinity-groups',
      handler(handlers['affinityGroupList'], schema.params.affinityGroupList, null)
    ),
    http.post(
      '/v1/affinity-groups',
      handler(
        handlers['affinityGroupCreate'],
        schema.params.affinityGroupCreate,
        schema.AffinityGroupCreate
      )
    ),
    http.get(
      '/v1/affinity-groups/:affinityGroup',
      handler(handlers['affinityGroupView'], schema.params.affinityGroupView, null)
    ),
    http.put(
      '/v1/affinity-groups/:affinityGroup',
      handler(
        handlers['affinityGroupUpdate'],
        schema.params.affinityGroupUpdate,
        schema.AffinityGroupUpdate
      )
    ),
    http.delete(
      '/v1/affinity-groups/:affinityGroup',
      handler(handlers['affinityGroupDelete'], schema.params.affinityGroupDelete, null)
    ),
    http.get(
      '/v1/affinity-groups/:affinityGroup/members',
      handler(
        handlers['affinityGroupMemberList'],
        schema.params.affinityGroupMemberList,
        null
      )
    ),
    http.get(
      '/v1/affinity-groups/:affinityGroup/members/instance/:instance',
      handler(
        handlers['affinityGroupMemberInstanceView'],
        schema.params.affinityGroupMemberInstanceView,
        null
      )
    ),
    http.post(
      '/v1/affinity-groups/:affinityGroup/members/instance/:instance',
      handler(
        handlers['affinityGroupMemberInstanceAdd'],
        schema.params.affinityGroupMemberInstanceAdd,
        null
      )
    ),
    http.delete(
      '/v1/affinity-groups/:affinityGroup/members/instance/:instance',
      handler(
        handlers['affinityGroupMemberInstanceDelete'],
        schema.params.affinityGroupMemberInstanceDelete,
        null
      )
    ),
    http.get(
      '/v1/alert-classes',
      handler(handlers['alertClassList'], schema.params.alertClassList, null)
    ),
    http.get(
      '/v1/alert-receivers',
      handler(handlers['alertReceiverList'], schema.params.alertReceiverList, null)
    ),
    http.get(
      '/v1/alert-receivers/:receiver',
      handler(handlers['alertReceiverView'], schema.params.alertReceiverView, null)
    ),
    http.delete(
      '/v1/alert-receivers/:receiver',
      handler(handlers['alertReceiverDelete'], schema.params.alertReceiverDelete, null)
    ),
    http.get(
      '/v1/alert-receivers/:receiver/deliveries',
      handler(handlers['alertDeliveryList'], schema.params.alertDeliveryList, null)
    ),
    http.post(
      '/v1/alert-receivers/:receiver/probe',
      handler(handlers['alertReceiverProbe'], schema.params.alertReceiverProbe, null)
    ),
    http.post(
      '/v1/alert-receivers/:receiver/subscriptions',
      handler(
        handlers['alertReceiverSubscriptionAdd'],
        schema.params.alertReceiverSubscriptionAdd,
        schema.AlertSubscriptionCreate
      )
    ),
    http.delete(
      '/v1/alert-receivers/:receiver/subscriptions/:subscription',
      handler(
        handlers['alertReceiverSubscriptionRemove'],
        schema.params.alertReceiverSubscriptionRemove,
        null
      )
    ),
    http.get('/v1/alerts', handler(handlers['alertList'], schema.params.alertList, null)),
    http.get(
      '/v1/alerts/:alertId',
      handler(handlers['alertView'], schema.params.alertView, null)
    ),
    http.post(
      '/v1/alerts/:alertId/resend',
      handler(handlers['alertDeliveryResend'], schema.params.alertDeliveryResend, null)
    ),
    http.get(
      '/v1/anti-affinity-groups',
      handler(handlers['antiAffinityGroupList'], schema.params.antiAffinityGroupList, null)
    ),
    http.post(
      '/v1/anti-affinity-groups',
      handler(
        handlers['antiAffinityGroupCreate'],
        schema.params.antiAffinityGroupCreate,
        schema.AntiAffinityGroupCreate
      )
    ),
    http.get(
      '/v1/anti-affinity-groups/:antiAffinityGroup',
      handler(handlers['antiAffinityGroupView'], schema.params.antiAffinityGroupView, null)
    ),
    http.put(
      '/v1/anti-affinity-groups/:antiAffinityGroup',
      handler(
        handlers['antiAffinityGroupUpdate'],
        schema.params.antiAffinityGroupUpdate,
        schema.AntiAffinityGroupUpdate
      )
    ),
    http.delete(
      '/v1/anti-affinity-groups/:antiAffinityGroup',
      handler(
        handlers['antiAffinityGroupDelete'],
        schema.params.antiAffinityGroupDelete,
        null
      )
    ),
    http.get(
      '/v1/anti-affinity-groups/:antiAffinityGroup/members',
      handler(
        handlers['antiAffinityGroupMemberList'],
        schema.params.antiAffinityGroupMemberList,
        null
      )
    ),
    http.get(
      '/v1/anti-affinity-groups/:antiAffinityGroup/members/instance/:instance',
      handler(
        handlers['antiAffinityGroupMemberInstanceView'],
        schema.params.antiAffinityGroupMemberInstanceView,
        null
      )
    ),
    http.post(
      '/v1/anti-affinity-groups/:antiAffinityGroup/members/instance/:instance',
      handler(
        handlers['antiAffinityGroupMemberInstanceAdd'],
        schema.params.antiAffinityGroupMemberInstanceAdd,
        null
      )
    ),
    http.delete(
      '/v1/anti-affinity-groups/:antiAffinityGroup/members/instance/:instance',
      handler(
        handlers['antiAffinityGroupMemberInstanceDelete'],
        schema.params.antiAffinityGroupMemberInstanceDelete,
        null
      )
    ),
    http.get('/v1/auth-settings', handler(handlers['authSettingsView'], null, null)),
    http.put(
      '/v1/auth-settings',
      handler(handlers['authSettingsUpdate'], null, schema.SiloAuthSettingsUpdate)
    ),
    http.get(
      '/v1/certificates',
      handler(handlers['certificateList'], schema.params.certificateList, null)
    ),
    http.post(
      '/v1/certificates',
      handler(handlers['certificateCreate'], null, schema.CertificateCreate)
    ),
    http.get(
      '/v1/certificates/:certificate',
      handler(handlers['certificateView'], schema.params.certificateView, null)
    ),
    http.delete(
      '/v1/certificates/:certificate',
      handler(handlers['certificateDelete'], schema.params.certificateDelete, null)
    ),
    http.get('/v1/disks', handler(handlers['diskList'], schema.params.diskList, null)),
    http.post(
      '/v1/disks',
      handler(handlers['diskCreate'], schema.params.diskCreate, schema.DiskCreate)
    ),
    http.get(
      '/v1/disks/:disk',
      handler(handlers['diskView'], schema.params.diskView, null)
    ),
    http.delete(
      '/v1/disks/:disk',
      handler(handlers['diskDelete'], schema.params.diskDelete, null)
    ),
    http.post(
      '/v1/disks/:disk/bulk-write',
      handler(
        handlers['diskBulkWriteImport'],
        schema.params.diskBulkWriteImport,
        schema.ImportBlocksBulkWrite
      )
    ),
    http.post(
      '/v1/disks/:disk/bulk-write-start',
      handler(
        handlers['diskBulkWriteImportStart'],
        schema.params.diskBulkWriteImportStart,
        null
      )
    ),
    http.post(
      '/v1/disks/:disk/bulk-write-stop',
      handler(
        handlers['diskBulkWriteImportStop'],
        schema.params.diskBulkWriteImportStop,
        null
      )
    ),
    http.post(
      '/v1/disks/:disk/finalize',
      handler(
        handlers['diskFinalizeImport'],
        schema.params.diskFinalizeImport,
        schema.FinalizeDisk
      )
    ),
    http.get(
      '/v1/external-subnets',
      handler(handlers['externalSubnetList'], schema.params.externalSubnetList, null)
    ),
    http.post(
      '/v1/external-subnets',
      handler(
        handlers['externalSubnetCreate'],
        schema.params.externalSubnetCreate,
        schema.ExternalSubnetCreate
      )
    ),
    http.get(
      '/v1/external-subnets/:externalSubnet',
      handler(handlers['externalSubnetView'], schema.params.externalSubnetView, null)
    ),
    http.put(
      '/v1/external-subnets/:externalSubnet',
      handler(
        handlers['externalSubnetUpdate'],
        schema.params.externalSubnetUpdate,
        schema.ExternalSubnetUpdate
      )
    ),
    http.delete(
      '/v1/external-subnets/:externalSubnet',
      handler(handlers['externalSubnetDelete'], schema.params.externalSubnetDelete, null)
    ),
    http.post(
      '/v1/external-subnets/:externalSubnet/attach',
      handler(
        handlers['externalSubnetAttach'],
        schema.params.externalSubnetAttach,
        schema.ExternalSubnetAttach
      )
    ),
    http.post(
      '/v1/external-subnets/:externalSubnet/detach',
      handler(handlers['externalSubnetDetach'], schema.params.externalSubnetDetach, null)
    ),
    http.get(
      '/v1/floating-ips',
      handler(handlers['floatingIpList'], schema.params.floatingIpList, null)
    ),
    http.post(
      '/v1/floating-ips',
      handler(
        handlers['floatingIpCreate'],
        schema.params.floatingIpCreate,
        schema.FloatingIpCreate
      )
    ),
    http.get(
      '/v1/floating-ips/:floatingIp',
      handler(handlers['floatingIpView'], schema.params.floatingIpView, null)
    ),
    http.put(
      '/v1/floating-ips/:floatingIp',
      handler(
        handlers['floatingIpUpdate'],
        schema.params.floatingIpUpdate,
        schema.FloatingIpUpdate
      )
    ),
    http.delete(
      '/v1/floating-ips/:floatingIp',
      handler(handlers['floatingIpDelete'], schema.params.floatingIpDelete, null)
    ),
    http.post(
      '/v1/floating-ips/:floatingIp/attach',
      handler(
        handlers['floatingIpAttach'],
        schema.params.floatingIpAttach,
        schema.FloatingIpAttach
      )
    ),
    http.post(
      '/v1/floating-ips/:floatingIp/detach',
      handler(handlers['floatingIpDetach'], schema.params.floatingIpDetach, null)
    ),
    http.get('/v1/groups', handler(handlers['groupList'], schema.params.groupList, null)),
    http.get(
      '/v1/groups/:groupId',
      handler(handlers['groupView'], schema.params.groupView, null)
    ),
    http.get('/v1/images', handler(handlers['imageList'], schema.params.imageList, null)),
    http.post(
      '/v1/images',
      handler(handlers['imageCreate'], schema.params.imageCreate, schema.ImageCreate)
    ),
    http.get(
      '/v1/images/:image',
      handler(handlers['imageView'], schema.params.imageView, null)
    ),
    http.delete(
      '/v1/images/:image',
      handler(handlers['imageDelete'], schema.params.imageDelete, null)
    ),
    http.post(
      '/v1/images/:image/demote',
      handler(handlers['imageDemote'], schema.params.imageDemote, null)
    ),
    http.post(
      '/v1/images/:image/promote',
      handler(handlers['imagePromote'], schema.params.imagePromote, null)
    ),
    http.get(
      '/v1/instances',
      handler(handlers['instanceList'], schema.params.instanceList, null)
    ),
    http.post(
      '/v1/instances',
      handler(
        handlers['instanceCreate'],
        schema.params.instanceCreate,
        schema.InstanceCreate
      )
    ),
    http.get(
      '/v1/instances/:instance',
      handler(handlers['instanceView'], schema.params.instanceView, null)
    ),
    http.put(
      '/v1/instances/:instance',
      handler(
        handlers['instanceUpdate'],
        schema.params.instanceUpdate,
        schema.InstanceUpdate
      )
    ),
    http.delete(
      '/v1/instances/:instance',
      handler(handlers['instanceDelete'], schema.params.instanceDelete, null)
    ),
    http.get(
      '/v1/instances/:instance/affinity-groups',
      handler(
        handlers['instanceAffinityGroupList'],
        schema.params.instanceAffinityGroupList,
        null
      )
    ),
    http.get(
      '/v1/instances/:instance/anti-affinity-groups',
      handler(
        handlers['instanceAntiAffinityGroupList'],
        schema.params.instanceAntiAffinityGroupList,
        null
      )
    ),
    http.get(
      '/v1/instances/:instance/disks',
      handler(handlers['instanceDiskList'], schema.params.instanceDiskList, null)
    ),
    http.post(
      '/v1/instances/:instance/disks/attach',
      handler(
        handlers['instanceDiskAttach'],
        schema.params.instanceDiskAttach,
        schema.DiskPath
      )
    ),
    http.post(
      '/v1/instances/:instance/disks/detach',
      handler(
        handlers['instanceDiskDetach'],
        schema.params.instanceDiskDetach,
        schema.DiskPath
      )
    ),
    http.get(
      '/v1/instances/:instance/external-ips',
      handler(
        handlers['instanceExternalIpList'],
        schema.params.instanceExternalIpList,
        null
      )
    ),
    http.post(
      '/v1/instances/:instance/external-ips/ephemeral',
      handler(
        handlers['instanceEphemeralIpAttach'],
        schema.params.instanceEphemeralIpAttach,
        schema.EphemeralIpCreate
      )
    ),
    http.delete(
      '/v1/instances/:instance/external-ips/ephemeral',
      handler(
        handlers['instanceEphemeralIpDetach'],
        schema.params.instanceEphemeralIpDetach,
        null
      )
    ),
    http.get(
      '/v1/instances/:instance/external-subnets',
      handler(
        handlers['instanceExternalSubnetList'],
        schema.params.instanceExternalSubnetList,
        null
      )
    ),
    http.get(
      '/v1/instances/:instance/multicast-groups',
      handler(
        handlers['instanceMulticastGroupList'],
        schema.params.instanceMulticastGroupList,
        null
      )
    ),
    http.put(
      '/v1/instances/:instance/multicast-groups/:multicastGroup',
      handler(
        handlers['instanceMulticastGroupJoin'],
        schema.params.instanceMulticastGroupJoin,
        schema.InstanceMulticastGroupJoin
      )
    ),
    http.delete(
      '/v1/instances/:instance/multicast-groups/:multicastGroup',
      handler(
        handlers['instanceMulticastGroupLeave'],
        schema.params.instanceMulticastGroupLeave,
        null
      )
    ),
    http.post(
      '/v1/instances/:instance/reboot',
      handler(handlers['instanceReboot'], schema.params.instanceReboot, null)
    ),
    http.get(
      '/v1/instances/:instance/serial-console',
      handler(handlers['instanceSerialConsole'], schema.params.instanceSerialConsole, null)
    ),
    http.get(
      '/v1/instances/:instance/serial-console/stream',
      handler(
        handlers['instanceSerialConsoleStream'],
        schema.params.instanceSerialConsoleStream,
        null
      )
    ),
    http.get(
      '/v1/instances/:instance/ssh-public-keys',
      handler(
        handlers['instanceSshPublicKeyList'],
        schema.params.instanceSshPublicKeyList,
        null
      )
    ),
    http.post(
      '/v1/instances/:instance/start',
      handler(handlers['instanceStart'], schema.params.instanceStart, null)
    ),
    http.post(
      '/v1/instances/:instance/stop',
      handler(handlers['instanceStop'], schema.params.instanceStop, null)
    ),
    http.get(
      '/v1/internet-gateway-ip-addresses',
      handler(
        handlers['internetGatewayIpAddressList'],
        schema.params.internetGatewayIpAddressList,
        null
      )
    ),
    http.post(
      '/v1/internet-gateway-ip-addresses',
      handler(
        handlers['internetGatewayIpAddressCreate'],
        schema.params.internetGatewayIpAddressCreate,
        schema.InternetGatewayIpAddressCreate
      )
    ),
    http.delete(
      '/v1/internet-gateway-ip-addresses/:address',
      handler(
        handlers['internetGatewayIpAddressDelete'],
        schema.params.internetGatewayIpAddressDelete,
        null
      )
    ),
    http.get(
      '/v1/internet-gateway-ip-pools',
      handler(
        handlers['internetGatewayIpPoolList'],
        schema.params.internetGatewayIpPoolList,
        null
      )
    ),
    http.post(
      '/v1/internet-gateway-ip-pools',
      handler(
        handlers['internetGatewayIpPoolCreate'],
        schema.params.internetGatewayIpPoolCreate,
        schema.InternetGatewayIpPoolCreate
      )
    ),
    http.delete(
      '/v1/internet-gateway-ip-pools/:pool',
      handler(
        handlers['internetGatewayIpPoolDelete'],
        schema.params.internetGatewayIpPoolDelete,
        null
      )
    ),
    http.get(
      '/v1/internet-gateways',
      handler(handlers['internetGatewayList'], schema.params.internetGatewayList, null)
    ),
    http.post(
      '/v1/internet-gateways',
      handler(
        handlers['internetGatewayCreate'],
        schema.params.internetGatewayCreate,
        schema.InternetGatewayCreate
      )
    ),
    http.get(
      '/v1/internet-gateways/:gateway',
      handler(handlers['internetGatewayView'], schema.params.internetGatewayView, null)
    ),
    http.delete(
      '/v1/internet-gateways/:gateway',
      handler(handlers['internetGatewayDelete'], schema.params.internetGatewayDelete, null)
    ),
    http.get(
      '/v1/ip-pools',
      handler(handlers['ipPoolList'], schema.params.ipPoolList, null)
    ),
    http.get(
      '/v1/ip-pools/:pool',
      handler(handlers['ipPoolView'], schema.params.ipPoolView, null)
    ),
    http.post(
      '/v1/login/:siloName/local',
      handler(
        handlers['loginLocal'],
        schema.params.loginLocal,
        schema.UsernamePasswordCredentials
      )
    ),
    http.get('/v1/login-agreement', handler(handlers['loginAgreement'], null, null)),
    http.post('/v1/logout', handler(handlers['logout'], null, null)),
    http.get('/v1/me', handler(handlers['currentUserView'], null, null)),
    http.get(
      '/v1/me/access-tokens',
      handler(
        handlers['currentUserAccessTokenList'],
        schema.params.currentUserAccessTokenList,
        null
      )
    ),
    http.delete(
      '/v1/me/access-tokens/:tokenId',
      handler(
        handlers['currentUserAccessTokenDelete'],
        schema.params.currentUserAccessTokenDelete,
        null
      )
    ),
    http.get(
      '/v1/me/groups',
      handler(handlers['currentUserGroups'], schema.params.currentUserGroups, null)
    ),
    http.get(
      '/v1/me/ssh-keys',
      handler(handlers['currentUserSshKeyList'], schema.params.currentUserSshKeyList, null)
    ),
    http.post(
      '/v1/me/ssh-keys',
      handler(handlers['currentUserSshKeyCreate'], null, schema.SshKeyCreate)
    ),
    http.get(
      '/v1/me/ssh-keys/:sshKey',
      handler(handlers['currentUserSshKeyView'], schema.params.currentUserSshKeyView, null)
    ),
    http.delete(
      '/v1/me/ssh-keys/:sshKey',
      handler(
        handlers['currentUserSshKeyDelete'],
        schema.params.currentUserSshKeyDelete,
        null
      )
    ),
    http.get(
      '/v1/metrics/:metricName',
      handler(handlers['siloMetric'], schema.params.siloMetric, null)
    ),
    http.get(
      '/v1/multicast-groups',
      handler(handlers['multicastGroupList'], schema.params.multicastGroupList, null)
    ),
    http.get(
      '/v1/multicast-groups/:multicastGroup',
      handler(handlers['multicastGroupView'], schema.params.multicastGroupView, null)
    ),
    http.get(
      '/v1/multicast-groups/:multicastGroup/members',
      handler(
        handlers['multicastGroupMemberList'],
        schema.params.multicastGroupMemberList,
        null
      )
    ),
    http.get(
      '/v1/network-interfaces',
      handler(
        handlers['instanceNetworkInterfaceList'],
        schema.params.instanceNetworkInterfaceList,
        null
      )
    ),
    http.post(
      '/v1/network-interfaces',
      handler(
        handlers['instanceNetworkInterfaceCreate'],
        schema.params.instanceNetworkInterfaceCreate,
        schema.InstanceNetworkInterfaceCreate
      )
    ),
    http.get(
      '/v1/network-interfaces/:interface',
      handler(
        handlers['instanceNetworkInterfaceView'],
        schema.params.instanceNetworkInterfaceView,
        null
      )
    ),
    http.put(
      '/v1/network-interfaces/:interface',
      handler(
        handlers['instanceNetworkInterfaceUpdate'],
        schema.params.instanceNetworkInterfaceUpdate,
        schema.InstanceNetworkInterfaceUpdate
      )
    ),
    http.delete(
      '/v1/network-interfaces/:interface',
      handler(
        handlers['instanceNetworkInterfaceDelete'],
        schema.params.instanceNetworkInterfaceDelete,
        null
      )
    ),
    http.get('/v1/ping', handler(handlers['ping'], null, null)),
    http.get('/v1/policy', handler(handlers['policyView'], null, null)),
    http.put('/v1/policy', handler(handlers['policyUpdate'], null, schema.SiloRolePolicy)),
    http.get(
      '/v1/projects',
      handler(handlers['projectList'], schema.params.projectList, null)
    ),
    http.post(
      '/v1/projects',
      handler(handlers['projectCreate'], null, schema.ProjectCreate)
    ),
    http.get(
      '/v1/projects/:project',
      handler(handlers['projectView'], schema.params.projectView, null)
    ),
    http.put(
      '/v1/projects/:project',
      handler(handlers['projectUpdate'], schema.params.projectUpdate, schema.ProjectUpdate)
    ),
    http.delete(
      '/v1/projects/:project',
      handler(handlers['projectDelete'], schema.params.projectDelete, null)
    ),
    http.get(
      '/v1/projects/:project/policy',
      handler(handlers['projectPolicyView'], schema.params.projectPolicyView, null)
    ),
    http.put(
      '/v1/projects/:project/policy',
      handler(
        handlers['projectPolicyUpdate'],
        schema.params.projectPolicyUpdate,
        schema.ProjectRolePolicy
      )
    ),
    http.get(
      '/v1/snapshots',
      handler(handlers['snapshotList'], schema.params.snapshotList, null)
    ),
    http.post(
      '/v1/snapshots',
      handler(
        handlers['snapshotCreate'],
        schema.params.snapshotCreate,
        schema.SnapshotCreate
      )
    ),
    http.get(
      '/v1/snapshots/:snapshot',
      handler(handlers['snapshotView'], schema.params.snapshotView, null)
    ),
    http.delete(
      '/v1/snapshots/:snapshot',
      handler(handlers['snapshotDelete'], schema.params.snapshotDelete, null)
    ),
    http.get(
      '/v1/subnet-pools',
      handler(handlers['subnetPoolList'], schema.params.subnetPoolList, null)
    ),
    http.get(
      '/v1/subnet-pools/:pool',
      handler(handlers['subnetPoolView'], schema.params.subnetPoolView, null)
    ),
    http.get(
      '/v1/system/audit-log',
      handler(handlers['auditLogList'], schema.params.auditLogList, null)
    ),
    http.get(
      '/v1/system/certificates',
      handler(handlers['siloCertificateList'], schema.params.siloCertificateList, null)
    ),
    http.post(
      '/v1/system/certificates',
      handler(
        handlers['siloCertificateCreate'],
        schema.params.siloCertificateCreate,
        schema.CertificateCreate
      )
    ),
    http.get(
      '/v1/system/certificates/:certificate',
      handler(handlers['siloCertificateView'], schema.params.siloCertificateView, null)
    ),
    http.delete(
      '/v1/system/certificates/:certificate',
      handler(handlers['siloCertificateDelete'], schema.params.siloCertificateDelete, null)
    ),
    http.put(
      '/v1/system/hardware/disk-adoption-request',
      handler(
        handlers['physicalDiskEnableAdoption'],
        null,
        schema.PhysicalDiskManufacturerIdentity
      )
    ),
    http.delete(
      '/v1/system/hardware/disk-adoption-request/:physicalDiskAdoptionReqId',
      handler(
        handlers['physicalDiskDisableAdoption'],
        schema.params.physicalDiskDisableAdoption,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/disk-adoption-requests',
      handler(
        handlers['physicalDiskListAdoptionRequests'],
        schema.params.physicalDiskListAdoptionRequests,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/disks',
      handler(handlers['physicalDiskList'], schema.params.physicalDiskList, null)
    ),
    http.get(
      '/v1/system/hardware/disks/:diskId',
      handler(handlers['physicalDiskView'], schema.params.physicalDiskView, null)
    ),
    http.get(
      '/v1/system/hardware/disks-unadopted',
      handler(
        handlers['physicalDiskListUnadopted'],
        schema.params.physicalDiskListUnadopted,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/expunge-precheck',
      handler(handlers['expungePrecheckView'], null, null)
    ),
    http.get(
      '/v1/system/hardware/rack-switch-port/:rackId/:switchSlot/:port/lldp/neighbors',
      handler(
        handlers['networkingSwitchPortLldpNeighbors'],
        schema.params.networkingSwitchPortLldpNeighbors,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/racks',
      handler(handlers['rackList'], schema.params.rackList, null)
    ),
    http.post(
      '/v1/system/hardware/racks',
      handler(handlers['rackAdopt'], null, schema.RackToAdopt)
    ),
    http.get(
      '/v1/system/hardware/racks/:rackId',
      handler(handlers['rackView'], schema.params.rackView, null)
    ),
    http.get(
      '/v1/system/hardware/racks/:rackId/membership',
      handler(handlers['rackMembershipStatus'], schema.params.rackMembershipStatus, null)
    ),
    http.post(
      '/v1/system/hardware/racks/:rackId/membership/abort',
      handler(handlers['rackMembershipAbort'], schema.params.rackMembershipAbort, null)
    ),
    http.post(
      '/v1/system/hardware/racks/:rackId/membership/add',
      handler(
        handlers['rackMembershipAddSleds'],
        schema.params.rackMembershipAddSleds,
        schema.RackMembershipAddSledsRequest
      )
    ),
    http.get(
      '/v1/system/hardware/racks-unadopted',
      handler(handlers['rackListUnadopted'], schema.params.rackListUnadopted, null)
    ),
    http.get(
      '/v1/system/hardware/sled-expunge-requests',
      handler(
        handlers['sledExpungeRequestList'],
        schema.params.sledExpungeRequestList,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/sled-expunge-requests/:sledExpungeRequestId',
      handler(
        handlers['sledExpungeRequestView'],
        schema.params.sledExpungeRequestView,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/sleds',
      handler(handlers['sledList'], schema.params.sledList, null)
    ),
    http.get(
      '/v1/system/hardware/sleds/:sledId',
      handler(handlers['sledView'], schema.params.sledView, null)
    ),
    http.get(
      '/v1/system/hardware/sleds/:sledId/disks',
      handler(handlers['sledPhysicalDiskList'], schema.params.sledPhysicalDiskList, null)
    ),
    http.post(
      '/v1/system/hardware/sleds/:sledId/expunge',
      handler(handlers['sledExpunge'], schema.params.sledExpunge, schema.SledExpunge)
    ),
    http.get(
      '/v1/system/hardware/sleds/:sledId/instances',
      handler(handlers['sledInstanceList'], schema.params.sledInstanceList, null)
    ),
    http.put(
      '/v1/system/hardware/sleds/:sledId/provision-policy',
      handler(
        handlers['sledSetProvisionPolicy'],
        schema.params.sledSetProvisionPolicy,
        schema.SledProvisionPolicyParams
      )
    ),
    http.get(
      '/v1/system/hardware/sleds-uninitialized',
      handler(handlers['sledListUninitialized'], schema.params.sledListUninitialized, null)
    ),
    http.get(
      '/v1/system/hardware/switch-port',
      handler(
        handlers['networkingSwitchPortList'],
        schema.params.networkingSwitchPortList,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/switch-port/:port/lldp/config',
      handler(
        handlers['networkingSwitchPortLldpConfigView'],
        schema.params.networkingSwitchPortLldpConfigView,
        null
      )
    ),
    http.post(
      '/v1/system/hardware/switch-port/:port/lldp/config',
      handler(
        handlers['networkingSwitchPortLldpConfigUpdate'],
        schema.params.networkingSwitchPortLldpConfigUpdate,
        schema.LldpLinkConfig
      )
    ),
    http.post(
      '/v1/system/hardware/switch-port/:port/settings',
      handler(
        handlers['networkingSwitchPortApplySettings'],
        schema.params.networkingSwitchPortApplySettings,
        schema.SwitchPortApplySettings
      )
    ),
    http.delete(
      '/v1/system/hardware/switch-port/:port/settings',
      handler(
        handlers['networkingSwitchPortClearSettings'],
        schema.params.networkingSwitchPortClearSettings,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/switch-port/:port/status',
      handler(
        handlers['networkingSwitchPortStatus'],
        schema.params.networkingSwitchPortStatus,
        null
      )
    ),
    http.get(
      '/v1/system/hardware/switches',
      handler(handlers['switchList'], schema.params.switchList, null)
    ),
    http.get(
      '/v1/system/hardware/switches/:switchId',
      handler(handlers['switchView'], schema.params.switchView, null)
    ),
    http.get(
      '/v1/system/identity-providers',
      handler(
        handlers['siloIdentityProviderList'],
        schema.params.siloIdentityProviderList,
        null
      )
    ),
    http.post(
      '/v1/system/identity-providers/local/users',
      handler(
        handlers['localIdpUserCreate'],
        schema.params.localIdpUserCreate,
        schema.UserCreate
      )
    ),
    http.delete(
      '/v1/system/identity-providers/local/users/:userId',
      handler(handlers['localIdpUserDelete'], schema.params.localIdpUserDelete, null)
    ),
    http.post(
      '/v1/system/identity-providers/local/users/:userId/set-password',
      handler(
        handlers['localIdpUserSetPassword'],
        schema.params.localIdpUserSetPassword,
        schema.UserPassword
      )
    ),
    http.post(
      '/v1/system/identity-providers/saml',
      handler(
        handlers['samlIdentityProviderCreate'],
        schema.params.samlIdentityProviderCreate,
        schema.SamlIdentityProviderCreate
      )
    ),
    http.get(
      '/v1/system/identity-providers/saml/:provider',
      handler(
        handlers['samlIdentityProviderView'],
        schema.params.samlIdentityProviderView,
        null
      )
    ),
    http.get(
      '/v1/system/ip-pools',
      handler(handlers['systemIpPoolList'], schema.params.systemIpPoolList, null)
    ),
    http.post(
      '/v1/system/ip-pools',
      handler(handlers['systemIpPoolCreate'], null, schema.IpPoolCreate)
    ),
    http.get(
      '/v1/system/ip-pools/:pool',
      handler(handlers['systemIpPoolView'], schema.params.systemIpPoolView, null)
    ),
    http.put(
      '/v1/system/ip-pools/:pool',
      handler(
        handlers['systemIpPoolUpdate'],
        schema.params.systemIpPoolUpdate,
        schema.IpPoolUpdate
      )
    ),
    http.delete(
      '/v1/system/ip-pools/:pool',
      handler(handlers['systemIpPoolDelete'], schema.params.systemIpPoolDelete, null)
    ),
    http.post(
      '/v1/system/ip-pools/:pool/assignment',
      handler(
        handlers['systemIpPoolAssign'],
        schema.params.systemIpPoolAssign,
        schema.IpPoolAssignParam
      )
    ),
    http.get(
      '/v1/system/ip-pools/:pool/ranges',
      handler(handlers['systemIpPoolRangeList'], schema.params.systemIpPoolRangeList, null)
    ),
    http.post(
      '/v1/system/ip-pools/:pool/ranges/add',
      handler(
        handlers['systemIpPoolRangeAdd'],
        schema.params.systemIpPoolRangeAdd,
        schema.IpRange
      )
    ),
    http.post(
      '/v1/system/ip-pools/:pool/ranges/remove',
      handler(
        handlers['systemIpPoolRangeRemove'],
        schema.params.systemIpPoolRangeRemove,
        schema.IpRange
      )
    ),
    http.get(
      '/v1/system/ip-pools/:pool/silos',
      handler(handlers['systemIpPoolSiloList'], schema.params.systemIpPoolSiloList, null)
    ),
    http.post(
      '/v1/system/ip-pools/:pool/silos',
      handler(
        handlers['systemIpPoolSiloLink'],
        schema.params.systemIpPoolSiloLink,
        schema.IpPoolLinkSilo
      )
    ),
    http.put(
      '/v1/system/ip-pools/:pool/silos/:silo',
      handler(
        handlers['systemIpPoolSiloUpdate'],
        schema.params.systemIpPoolSiloUpdate,
        schema.IpPoolSiloUpdate
      )
    ),
    http.delete(
      '/v1/system/ip-pools/:pool/silos/:silo',
      handler(
        handlers['systemIpPoolSiloUnlink'],
        schema.params.systemIpPoolSiloUnlink,
        null
      )
    ),
    http.get(
      '/v1/system/ip-pools/:pool/utilization',
      handler(
        handlers['systemIpPoolUtilizationView'],
        schema.params.systemIpPoolUtilizationView,
        null
      )
    ),
    http.get(
      '/v1/system/metrics/:metricName',
      handler(handlers['systemMetric'], schema.params.systemMetric, null)
    ),
    http.get(
      '/v1/system/networking/address-lot',
      handler(
        handlers['networkingAddressLotList'],
        schema.params.networkingAddressLotList,
        null
      )
    ),
    http.post(
      '/v1/system/networking/address-lot',
      handler(handlers['networkingAddressLotCreate'], null, schema.AddressLotCreate)
    ),
    http.get(
      '/v1/system/networking/address-lot/:addressLot',
      handler(
        handlers['networkingAddressLotView'],
        schema.params.networkingAddressLotView,
        null
      )
    ),
    http.delete(
      '/v1/system/networking/address-lot/:addressLot',
      handler(
        handlers['networkingAddressLotDelete'],
        schema.params.networkingAddressLotDelete,
        null
      )
    ),
    http.get(
      '/v1/system/networking/address-lot/:addressLot/blocks',
      handler(
        handlers['networkingAddressLotBlockList'],
        schema.params.networkingAddressLotBlockList,
        null
      )
    ),
    http.get(
      '/v1/system/networking/allow-list',
      handler(handlers['networkingAllowListView'], null, null)
    ),
    http.put(
      '/v1/system/networking/allow-list',
      handler(handlers['networkingAllowListUpdate'], null, schema.AllowListUpdate)
    ),
    http.post(
      '/v1/system/networking/bfd-disable',
      handler(handlers['networkingBfdDisable'], null, schema.BfdSessionDisable)
    ),
    http.post(
      '/v1/system/networking/bfd-enable',
      handler(handlers['networkingBfdEnable'], null, schema.BfdSessionEnable)
    ),
    http.get(
      '/v1/system/networking/bfd-status',
      handler(handlers['networkingBfdStatus'], null, null)
    ),
    http.get(
      '/v1/system/networking/bgp',
      handler(
        handlers['networkingBgpConfigList'],
        schema.params.networkingBgpConfigList,
        null
      )
    ),
    http.put(
      '/v1/system/networking/bgp',
      handler(
        handlers['networkingBgpConfigUpdate'],
        schema.params.networkingBgpConfigUpdate,
        schema.BgpConfigUpdate
      )
    ),
    http.post(
      '/v1/system/networking/bgp',
      handler(handlers['networkingBgpConfigCreate'], null, schema.BgpConfigCreate)
    ),
    http.delete(
      '/v1/system/networking/bgp',
      handler(
        handlers['networkingBgpConfigDelete'],
        schema.params.networkingBgpConfigDelete,
        null
      )
    ),
    http.get(
      '/v1/system/networking/bgp-announce-set',
      handler(
        handlers['networkingBgpAnnounceSetList'],
        schema.params.networkingBgpAnnounceSetList,
        null
      )
    ),
    http.put(
      '/v1/system/networking/bgp-announce-set',
      handler(handlers['networkingBgpAnnounceSetUpdate'], null, schema.BgpAnnounceSetCreate)
    ),
    http.delete(
      '/v1/system/networking/bgp-announce-set/:announceSet',
      handler(
        handlers['networkingBgpAnnounceSetDelete'],
        schema.params.networkingBgpAnnounceSetDelete,
        null
      )
    ),
    http.get(
      '/v1/system/networking/bgp-announce-set/:announceSet/announcement',
      handler(
        handlers['networkingBgpAnnouncementList'],
        schema.params.networkingBgpAnnouncementList,
        null
      )
    ),
    http.get(
      '/v1/system/networking/bgp-exported',
      handler(handlers['networkingBgpExported'], null, null)
    ),
    http.get(
      '/v1/system/networking/bgp-imported',
      handler(handlers['networkingBgpImported'], schema.params.networkingBgpImported, null)
    ),
    http.get(
      '/v1/system/networking/bgp-message-history',
      handler(
        handlers['networkingBgpMessageHistory'],
        schema.params.networkingBgpMessageHistory,
        null
      )
    ),
    http.get(
      '/v1/system/networking/bgp-status',
      handler(handlers['networkingBgpStatus'], null, null)
    ),
    http.get(
      '/v1/system/networking/inbound-icmp',
      handler(handlers['networkingInboundIcmpView'], null, null)
    ),
    http.put(
      '/v1/system/networking/inbound-icmp',
      handler(handlers['networkingInboundIcmpUpdate'], null, schema.ServiceIcmpConfig)
    ),
    http.get(
      '/v1/system/networking/loopback-address',
      handler(
        handlers['networkingLoopbackAddressList'],
        schema.params.networkingLoopbackAddressList,
        null
      )
    ),
    http.post(
      '/v1/system/networking/loopback-address',
      handler(
        handlers['networkingLoopbackAddressCreate'],
        null,
        schema.LoopbackAddressCreate
      )
    ),
    http.delete(
      '/v1/system/networking/loopback-address/:rackId/:switchSlot/:address/:subnetMask',
      handler(
        handlers['networkingLoopbackAddressDelete'],
        schema.params.networkingLoopbackAddressDelete,
        null
      )
    ),
    http.get(
      '/v1/system/networking/settings',
      handler(handlers['systemNetworkingSettingsView'], null, null)
    ),
    http.put(
      '/v1/system/networking/settings',
      handler(
        handlers['systemNetworkingSettingsUpdate'],
        null,
        schema.SystemNetworkingSettingsUpdate
      )
    ),
    http.get(
      '/v1/system/networking/switch-port-settings',
      handler(
        handlers['networkingSwitchPortSettingsList'],
        schema.params.networkingSwitchPortSettingsList,
        null
      )
    ),
    http.post(
      '/v1/system/networking/switch-port-settings',
      handler(
        handlers['networkingSwitchPortSettingsCreate'],
        null,
        schema.SwitchPortSettingsCreate
      )
    ),
    http.delete(
      '/v1/system/networking/switch-port-settings',
      handler(
        handlers['networkingSwitchPortSettingsDelete'],
        schema.params.networkingSwitchPortSettingsDelete,
        null
      )
    ),
    http.get(
      '/v1/system/networking/switch-port-settings/:port',
      handler(
        handlers['networkingSwitchPortSettingsView'],
        schema.params.networkingSwitchPortSettingsView,
        null
      )
    ),
    http.get('/v1/system/policy', handler(handlers['systemPolicyView'], null, null)),
    http.put(
      '/v1/system/policy',
      handler(handlers['systemPolicyUpdate'], null, schema.FleetRolePolicy)
    ),
    http.get(
      '/v1/system/problems',
      handler(handlers['problemList'], schema.params.problemList, null)
    ),
    http.get(
      '/v1/system/problems/:problemId',
      handler(handlers['problemView'], schema.params.problemView, null)
    ),
    http.get(
      '/v1/system/problems/:problemId/alerts',
      handler(handlers['problemAlertList'], schema.params.problemAlertList, null)
    ),
    http.get(
      '/v1/system/problems/:problemId/causes',
      handler(handlers['problemCausesList'], schema.params.problemCausesList, null)
    ),
    http.get(
      '/v1/system/problems/:problemId/consequences',
      handler(
        handlers['problemConsequencesList'],
        schema.params.problemConsequencesList,
        null
      )
    ),
    http.get(
      '/v1/system/problems/:problemId/impacts',
      handler(handlers['problemImpactList'], schema.params.problemImpactList, null)
    ),
    http.get(
      '/v1/system/problems/:problemId/support-bundles',
      handler(
        handlers['problemSupportBundlesList'],
        schema.params.problemSupportBundlesList,
        null
      )
    ),
    http.get(
      '/v1/system/scim/tokens',
      handler(handlers['scimTokenList'], schema.params.scimTokenList, null)
    ),
    http.post(
      '/v1/system/scim/tokens',
      handler(handlers['scimTokenCreate'], schema.params.scimTokenCreate, null)
    ),
    http.get(
      '/v1/system/scim/tokens/:tokenId',
      handler(handlers['scimTokenView'], schema.params.scimTokenView, null)
    ),
    http.delete(
      '/v1/system/scim/tokens/:tokenId',
      handler(handlers['scimTokenDelete'], schema.params.scimTokenDelete, null)
    ),
    http.get(
      '/v1/system/silo-quotas',
      handler(handlers['systemQuotasList'], schema.params.systemQuotasList, null)
    ),
    http.get(
      '/v1/system/silos',
      handler(handlers['siloList'], schema.params.siloList, null)
    ),
    http.post('/v1/system/silos', handler(handlers['siloCreate'], null, schema.SiloCreate)),
    http.get(
      '/v1/system/silos/:silo',
      handler(handlers['siloView'], schema.params.siloView, null)
    ),
    http.delete(
      '/v1/system/silos/:silo',
      handler(handlers['siloDelete'], schema.params.siloDelete, null)
    ),
    http.get(
      '/v1/system/silos/:silo/ip-pools',
      handler(handlers['siloIpPoolList'], schema.params.siloIpPoolList, null)
    ),
    http.get(
      '/v1/system/silos/:silo/policy',
      handler(handlers['siloPolicyView'], schema.params.siloPolicyView, null)
    ),
    http.put(
      '/v1/system/silos/:silo/policy',
      handler(
        handlers['siloPolicyUpdate'],
        schema.params.siloPolicyUpdate,
        schema.SiloRolePolicy
      )
    ),
    http.get(
      '/v1/system/silos/:silo/quotas',
      handler(handlers['siloQuotasView'], schema.params.siloQuotasView, null)
    ),
    http.put(
      '/v1/system/silos/:silo/quotas',
      handler(
        handlers['siloQuotasUpdate'],
        schema.params.siloQuotasUpdate,
        schema.SiloQuotasUpdate
      )
    ),
    http.get(
      '/v1/system/silos/:silo/subnet-pools',
      handler(handlers['siloSubnetPoolList'], schema.params.siloSubnetPoolList, null)
    ),
    http.get(
      '/v1/system/subnet-pools',
      handler(handlers['systemSubnetPoolList'], schema.params.systemSubnetPoolList, null)
    ),
    http.post(
      '/v1/system/subnet-pools',
      handler(handlers['systemSubnetPoolCreate'], null, schema.SubnetPoolCreate)
    ),
    http.get(
      '/v1/system/subnet-pools/:pool',
      handler(handlers['systemSubnetPoolView'], schema.params.systemSubnetPoolView, null)
    ),
    http.put(
      '/v1/system/subnet-pools/:pool',
      handler(
        handlers['systemSubnetPoolUpdate'],
        schema.params.systemSubnetPoolUpdate,
        schema.SubnetPoolUpdate
      )
    ),
    http.delete(
      '/v1/system/subnet-pools/:pool',
      handler(
        handlers['systemSubnetPoolDelete'],
        schema.params.systemSubnetPoolDelete,
        null
      )
    ),
    http.get(
      '/v1/system/subnet-pools/:pool/members',
      handler(
        handlers['systemSubnetPoolMemberList'],
        schema.params.systemSubnetPoolMemberList,
        null
      )
    ),
    http.post(
      '/v1/system/subnet-pools/:pool/members/add',
      handler(
        handlers['systemSubnetPoolMemberAdd'],
        schema.params.systemSubnetPoolMemberAdd,
        schema.SubnetPoolMemberAdd
      )
    ),
    http.post(
      '/v1/system/subnet-pools/:pool/members/remove',
      handler(
        handlers['systemSubnetPoolMemberRemove'],
        schema.params.systemSubnetPoolMemberRemove,
        schema.SubnetPoolMemberRemove
      )
    ),
    http.get(
      '/v1/system/subnet-pools/:pool/silos',
      handler(
        handlers['systemSubnetPoolSiloList'],
        schema.params.systemSubnetPoolSiloList,
        null
      )
    ),
    http.post(
      '/v1/system/subnet-pools/:pool/silos',
      handler(
        handlers['systemSubnetPoolSiloLink'],
        schema.params.systemSubnetPoolSiloLink,
        schema.SubnetPoolLinkSilo
      )
    ),
    http.put(
      '/v1/system/subnet-pools/:pool/silos/:silo',
      handler(
        handlers['systemSubnetPoolSiloUpdate'],
        schema.params.systemSubnetPoolSiloUpdate,
        schema.SubnetPoolSiloUpdate
      )
    ),
    http.delete(
      '/v1/system/subnet-pools/:pool/silos/:silo',
      handler(
        handlers['systemSubnetPoolSiloUnlink'],
        schema.params.systemSubnetPoolSiloUnlink,
        null
      )
    ),
    http.get(
      '/v1/system/subnet-pools/:pool/utilization',
      handler(
        handlers['systemSubnetPoolUtilizationView'],
        schema.params.systemSubnetPoolUtilizationView,
        null
      )
    ),
    http.get(
      '/v1/system/support-bundles',
      handler(handlers['supportBundleList'], schema.params.supportBundleList, null)
    ),
    http.post(
      '/v1/system/support-bundles',
      handler(handlers['supportBundleCreate'], null, schema.SupportBundleCreate)
    ),
    http.get(
      '/v1/system/support-bundles/:bundleId',
      handler(handlers['supportBundleView'], schema.params.supportBundleView, null)
    ),
    http.put(
      '/v1/system/support-bundles/:bundleId',
      handler(
        handlers['supportBundleUpdate'],
        schema.params.supportBundleUpdate,
        schema.SupportBundleUpdate
      )
    ),
    http.delete(
      '/v1/system/support-bundles/:bundleId',
      handler(handlers['supportBundleDelete'], schema.params.supportBundleDelete, null)
    ),
    http.get(
      '/v1/system/support-bundles/:bundleId/download',
      handler(handlers['supportBundleDownload'], schema.params.supportBundleDownload, null)
    ),
    http.head(
      '/v1/system/support-bundles/:bundleId/download',
      handler(handlers['supportBundleHead'], schema.params.supportBundleHead, null)
    ),
    http.get(
      '/v1/system/support-bundles/:bundleId/download/:file',
      handler(
        handlers['supportBundleDownloadFile'],
        schema.params.supportBundleDownloadFile,
        null
      )
    ),
    http.head(
      '/v1/system/support-bundles/:bundleId/download/:file',
      handler(handlers['supportBundleHeadFile'], schema.params.supportBundleHeadFile, null)
    ),
    http.get(
      '/v1/system/support-bundles/:bundleId/index',
      handler(handlers['supportBundleIndex'], schema.params.supportBundleIndex, null)
    ),
    http.post(
      '/v1/system/timeseries/query',
      handler(handlers['systemTimeseriesQuery'], null, schema.TimeseriesQuery)
    ),
    http.get(
      '/v1/system/timeseries/schemas',
      handler(
        handlers['systemTimeseriesSchemaList'],
        schema.params.systemTimeseriesSchemaList,
        null
      )
    ),
    http.put(
      '/v1/system/update/recovery-finish',
      handler(handlers['systemUpdateRecoveryFinish'], null, schema.SetTargetReleaseParams)
    ),
    http.get(
      '/v1/system/update/repositories',
      handler(
        handlers['systemUpdateRepositoryList'],
        schema.params.systemUpdateRepositoryList,
        null
      )
    ),
    http.put(
      '/v1/system/update/repositories',
      handler(
        handlers['systemUpdateRepositoryUpload'],
        schema.params.systemUpdateRepositoryUpload,
        null
      )
    ),
    http.get(
      '/v1/system/update/repositories/:systemVersion',
      handler(
        handlers['systemUpdateRepositoryView'],
        schema.params.systemUpdateRepositoryView,
        null
      )
    ),
    http.get(
      '/v1/system/update/status',
      handler(handlers['systemUpdateStatus'], null, null)
    ),
    http.put(
      '/v1/system/update/target-release',
      handler(handlers['targetReleaseUpdate'], null, schema.SetTargetReleaseParams)
    ),
    http.get(
      '/v1/system/update/trust-roots',
      handler(
        handlers['systemUpdateTrustRootList'],
        schema.params.systemUpdateTrustRootList,
        null
      )
    ),
    http.post(
      '/v1/system/update/trust-roots',
      handler(handlers['systemUpdateTrustRootCreate'], null, null)
    ),
    http.get(
      '/v1/system/update/trust-roots/:trustRootId',
      handler(
        handlers['systemUpdateTrustRootView'],
        schema.params.systemUpdateTrustRootView,
        null
      )
    ),
    http.delete(
      '/v1/system/update/trust-roots/:trustRootId',
      handler(
        handlers['systemUpdateTrustRootDelete'],
        schema.params.systemUpdateTrustRootDelete,
        null
      )
    ),
    http.get(
      '/v1/system/users',
      handler(handlers['siloUserList'], schema.params.siloUserList, null)
    ),
    http.get(
      '/v1/system/users/:userId',
      handler(handlers['siloUserView'], schema.params.siloUserView, null)
    ),
    http.get(
      '/v1/system/users-builtin',
      handler(handlers['userBuiltinList'], schema.params.userBuiltinList, null)
    ),
    http.get(
      '/v1/system/users-builtin/:user',
      handler(handlers['userBuiltinView'], schema.params.userBuiltinView, null)
    ),
    http.get(
      '/v1/system/utilization/silos',
      handler(handlers['siloUtilizationList'], schema.params.siloUtilizationList, null)
    ),
    http.get(
      '/v1/system/utilization/silos/:silo',
      handler(handlers['siloUtilizationView'], schema.params.siloUtilizationView, null)
    ),
    http.get(
      '/v1/system/wicket/ssh-auth',
      handler(handlers['wicketSshAuthView'], schema.params.wicketSshAuthView, null)
    ),
    http.post(
      '/v1/system/wicket/ssh-auth',
      handler(handlers['wicketSshAuthCreate'], null, schema.WicketSshAuthCreate)
    ),
    http.get(
      '/v1/system/wicket/ssh-auth/status',
      handler(handlers['wicketSshAuthStatus'], null, null)
    ),
    http.post(
      '/v1/timeseries/query',
      handler(
        handlers['timeseriesQuery'],
        schema.params.timeseriesQuery,
        schema.TimeseriesQuery
      )
    ),
    http.get('/v1/users', handler(handlers['userList'], schema.params.userList, null)),
    http.get(
      '/v1/users/:userId',
      handler(handlers['userView'], schema.params.userView, null)
    ),
    http.get(
      '/v1/users/:userId/access-tokens',
      handler(handlers['userTokenList'], schema.params.userTokenList, null)
    ),
    http.post(
      '/v1/users/:userId/logout',
      handler(handlers['userLogout'], schema.params.userLogout, null)
    ),
    http.get(
      '/v1/users/:userId/sessions',
      handler(handlers['userSessionList'], schema.params.userSessionList, null)
    ),
    http.get('/v1/utilization', handler(handlers['utilizationView'], null, null)),
    http.get('/v1/version', handler(handlers['systemVersion'], null, null)),
    http.get(
      '/v1/vpc-firewall-rules',
      handler(handlers['vpcFirewallRulesView'], schema.params.vpcFirewallRulesView, null)
    ),
    http.put(
      '/v1/vpc-firewall-rules',
      handler(
        handlers['vpcFirewallRulesUpdate'],
        schema.params.vpcFirewallRulesUpdate,
        schema.VpcFirewallRuleUpdateParams
      )
    ),
    http.get(
      '/v1/vpc-router-routes',
      handler(handlers['vpcRouterRouteList'], schema.params.vpcRouterRouteList, null)
    ),
    http.post(
      '/v1/vpc-router-routes',
      handler(
        handlers['vpcRouterRouteCreate'],
        schema.params.vpcRouterRouteCreate,
        schema.RouterRouteCreate
      )
    ),
    http.get(
      '/v1/vpc-router-routes/:route',
      handler(handlers['vpcRouterRouteView'], schema.params.vpcRouterRouteView, null)
    ),
    http.put(
      '/v1/vpc-router-routes/:route',
      handler(
        handlers['vpcRouterRouteUpdate'],
        schema.params.vpcRouterRouteUpdate,
        schema.RouterRouteUpdate
      )
    ),
    http.delete(
      '/v1/vpc-router-routes/:route',
      handler(handlers['vpcRouterRouteDelete'], schema.params.vpcRouterRouteDelete, null)
    ),
    http.get(
      '/v1/vpc-routers',
      handler(handlers['vpcRouterList'], schema.params.vpcRouterList, null)
    ),
    http.post(
      '/v1/vpc-routers',
      handler(
        handlers['vpcRouterCreate'],
        schema.params.vpcRouterCreate,
        schema.VpcRouterCreate
      )
    ),
    http.get(
      '/v1/vpc-routers/:router',
      handler(handlers['vpcRouterView'], schema.params.vpcRouterView, null)
    ),
    http.put(
      '/v1/vpc-routers/:router',
      handler(
        handlers['vpcRouterUpdate'],
        schema.params.vpcRouterUpdate,
        schema.VpcRouterUpdate
      )
    ),
    http.delete(
      '/v1/vpc-routers/:router',
      handler(handlers['vpcRouterDelete'], schema.params.vpcRouterDelete, null)
    ),
    http.get(
      '/v1/vpc-subnets',
      handler(handlers['vpcSubnetList'], schema.params.vpcSubnetList, null)
    ),
    http.post(
      '/v1/vpc-subnets',
      handler(
        handlers['vpcSubnetCreate'],
        schema.params.vpcSubnetCreate,
        schema.VpcSubnetCreate
      )
    ),
    http.get(
      '/v1/vpc-subnets/:subnet',
      handler(handlers['vpcSubnetView'], schema.params.vpcSubnetView, null)
    ),
    http.put(
      '/v1/vpc-subnets/:subnet',
      handler(
        handlers['vpcSubnetUpdate'],
        schema.params.vpcSubnetUpdate,
        schema.VpcSubnetUpdate
      )
    ),
    http.delete(
      '/v1/vpc-subnets/:subnet',
      handler(handlers['vpcSubnetDelete'], schema.params.vpcSubnetDelete, null)
    ),
    http.get(
      '/v1/vpc-subnets/:subnet/network-interfaces',
      handler(
        handlers['vpcSubnetListNetworkInterfaces'],
        schema.params.vpcSubnetListNetworkInterfaces,
        null
      )
    ),
    http.get('/v1/vpcs', handler(handlers['vpcList'], schema.params.vpcList, null)),
    http.post(
      '/v1/vpcs',
      handler(handlers['vpcCreate'], schema.params.vpcCreate, schema.VpcCreate)
    ),
    http.get('/v1/vpcs/:vpc', handler(handlers['vpcView'], schema.params.vpcView, null)),
    http.put(
      '/v1/vpcs/:vpc',
      handler(handlers['vpcUpdate'], schema.params.vpcUpdate, schema.VpcUpdate)
    ),
    http.delete(
      '/v1/vpcs/:vpc',
      handler(handlers['vpcDelete'], schema.params.vpcDelete, null)
    ),
    http.post(
      '/v1/webhook-receivers',
      handler(handlers['webhookReceiverCreate'], null, schema.WebhookCreate)
    ),
    http.put(
      '/v1/webhook-receivers/:receiver',
      handler(
        handlers['webhookReceiverUpdate'],
        schema.params.webhookReceiverUpdate,
        schema.WebhookReceiverUpdate
      )
    ),
    http.get(
      '/v1/webhook-secrets',
      handler(handlers['webhookSecretsList'], schema.params.webhookSecretsList, null)
    ),
    http.post(
      '/v1/webhook-secrets',
      handler(
        handlers['webhookSecretsAdd'],
        schema.params.webhookSecretsAdd,
        schema.WebhookSecretCreate
      )
    ),
    http.delete(
      '/v1/webhook-secrets/:secretId',
      handler(handlers['webhookSecretsDelete'], schema.params.webhookSecretsDelete, null)
    ),
  ]
}
