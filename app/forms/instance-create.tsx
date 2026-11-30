/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useController, useForm, useWatch, type Control } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import * as R from 'remeda'
import { match, P } from 'ts-pattern'
import type { SetRequired } from 'type-fest'

import {
  api,
  DEFAULT_VPC_NAME,
  diskCan,
  genName,
  INSTANCE_MAX_CPU,
  INSTANCE_MAX_RAM_GiB,
  isUnicastPool,
  MAX_DISK_SIZE_GiB,
  poolHasIpVersion,
  q,
  qErrorsAllowed,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type ExternalIpCreate,
  type FloatingIp,
  type Image,
  type InstanceCreate,
  type InstanceDiskAttachment,
  type InstanceNetworkInterfaceAttachment,
  type IpVersion,
  type NameOrId,
  type UnicastIpPool,
  type Vpc,
} from '@oxide/api'
import {
  Images16Icon,
  Instances16Icon,
  Instances24Icon,
  IpGlobal16Icon,
  Storage16Icon,
} from '@oxide/design-system/icons/react'

import { DocsPopover } from '~/components/DocsPopover'
import { CheckboxField } from '~/components/form/fields/CheckboxField'
import { ComboboxField } from '~/components/form/fields/ComboboxField'
import { DescriptionField } from '~/components/form/fields/DescriptionField'
import {
  DisksTableField,
  type DiskTableItem,
} from '~/components/form/fields/DisksTableField'
import { BootDiskImageSelectField as ImageSelectField } from '~/components/form/fields/ImageSelectField'
import { ListboxField } from '~/components/form/fields/ListboxField'
import { NameField } from '~/components/form/fields/NameField'
import { NetworkInterfaceField } from '~/components/form/fields/NetworkInterfaceField'
import { NumberField } from '~/components/form/fields/NumberField'
import { RadioFieldDyn } from '~/components/form/fields/RadioField'
import { SshKeysField } from '~/components/form/fields/SshKeysField'
import { TextFieldInner } from '~/components/form/fields/TextField'
import { Form } from '~/components/form/Form'
import { FullPageForm } from '~/components/form/FullPageForm'
import { HL } from '~/components/HL'
import { toPoolItem } from '~/components/PoolListboxItem'
import { useProjectSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { Button } from '~/ui/lib/Button'
import { toComboboxItems } from '~/ui/lib/Combobox'
import { FormDivider } from '~/ui/lib/Divider'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { FieldLabel } from '~/ui/lib/FieldLabel'
import { FileInput } from '~/ui/lib/FileInput'
import { ItemLabel } from '~/ui/lib/ItemLabel'
import { Listbox } from '~/ui/lib/Listbox'
import { Message } from '~/ui/lib/Message'
import { MiniTable } from '~/ui/lib/MiniTable'
import { Modal } from '~/ui/lib/Modal'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { Radio, RadioCard } from '~/ui/lib/Radio'
import { RadioGroup } from '~/ui/lib/RadioGroup'
import { Slash } from '~/ui/lib/Slash'
import { Tabs } from '~/ui/lib/Tabs'
import { HintLink, TextInputHint } from '~/ui/lib/TextInput'
import { TipIcon } from '~/ui/lib/TipIcon'
import { Tooltip } from '~/ui/lib/Tooltip'
import { Wrap } from '~/ui/util/wrap'
import { ALL_ISH } from '~/util/consts'
import { getCpuPlatformItems, type FormCpuPlatform } from '~/util/cpu-platform'
import { readBlobAsBase64 } from '~/util/file'
import { ipHasVersion } from '~/util/ip'
import { docLinks, links } from '~/util/links'
import { diskSizeNearest10 } from '~/util/math'
import { pb } from '~/util/path-builder'
import { GiB } from '~/util/units'

import type { Route } from './+types/instance-create'

// for referential stability
const EMPTY_NAME_OR_ID_LIST: NameOrId[] = []

const floatingIpTableColumns = [
  { header: 'Name', text: (item: FloatingIp) => item.name },
  { header: 'IP', text: (item: FloatingIp) => item.ip },
]

const getBootDiskAttachment = (
  values: InstanceCreateInput,
  images: Array<Image>
): InstanceDiskAttachment => {
  if (values.bootDiskSourceType === 'disk') {
    return { type: 'attach', name: values.diskSource }
  }
  const source =
    values.bootDiskSourceType === 'siloImage'
      ? values.siloImageSource
      : values.projectImageSource
  const sourceName = images.find((image) => image.id === source)?.name
  return {
    type: 'create',
    name: values.bootDiskName || genName(values.name, sourceName || source),
    description: `Created as a boot disk for ${values.name}`,
    size: values.bootDiskSize * GiB,
    diskBackend: {
      type: 'distributed',
      diskSource: {
        type: 'image',
        imageId: source,
        readOnly: values.bootDiskReadOnly,
      },
    },
  }
}

type BootDiskSourceType = 'siloImage' | 'projectImage' | 'disk'

export type InstanceCreateInput = Assign<
  // API accepts undefined but it's easier if we don't
  SetRequired<Omit<InstanceCreate, 'externalIps'>, 'networkInterfaces'>,
  {
    presetId: (typeof PRESETS)[number]['id']
    otherDisks: DiskTableItem[]
    bootDiskName: string
    bootDiskSize: number

    // bootDiskSourceType is a switch picking between the three sources listed below it
    bootDiskSourceType: BootDiskSourceType
    siloImageSource: string
    projectImageSource: string
    diskSource: string
    bootDiskReadOnly: boolean

    // userDataSource picks which of the two fields below gets submitted
    userDataSource: 'text' | 'file'
    userDataText: string
    userDataFile: File | null
    // ssh keys are always specified. we do not need the undefined case
    sshPublicKeys: NonNullable<InstanceCreate['sshPublicKeys']>
    // Ephemeral IP fields (dual stack support)
    ephemeralIpv4: boolean
    ephemeralIpv4Pool: string
    ephemeralIpv6: boolean
    ephemeralIpv6Pool: string

    // Selected floating IPs to attach on create.
    floatingIps: NameOrId[]

    // CPU platform preference
    cpuPlatform: FormCpuPlatform
  }
>

// Stable array refs to avoid useEffect churn when
// getCompatibleVersionsFromNicType is used in dependency arrays
const IP_VERSIONS_V4: IpVersion[] = ['v4']
const IP_VERSIONS_V6: IpVersion[] = ['v6']
const IP_VERSIONS_DUAL: IpVersion[] = ['v4', 'v6']
const IP_VERSIONS_NONE: IpVersion[] = []

/**
 * Determine compatible IP versions based on network interface configuration.
 * External IPs route through the primary interface, so only its IP stack matters.
 */
function getCompatibleVersionsFromNicType(
  networkInterfaces: InstanceNetworkInterfaceAttachment
): IpVersion[] {
  return match(networkInterfaces)
    .returnType<IpVersion[]>()
    .with({ type: 'default_ipv4' }, () => IP_VERSIONS_V4)
    .with({ type: 'default_ipv6' }, () => IP_VERSIONS_V6)
    .with({ type: 'default_dual_stack' }, () => IP_VERSIONS_DUAL)
    .with({ type: 'none' }, () => IP_VERSIONS_NONE)
    .with({ type: 'create', params: [] }, () => IP_VERSIONS_NONE)
    .with({ type: 'create', params: P.select() }, (params) =>
      // Derive from the first NIC's ipConfig (first NIC becomes primary).
      // ipConfig not provided = defaults to dual-stack
      match(params[0].ipConfig?.type)
        .returnType<IpVersion[]>()
        .with('v4', () => IP_VERSIONS_V4)
        .with('v6', () => IP_VERSIONS_V6)
        .with('dual_stack', () => IP_VERSIONS_DUAL)
        .with(P.nullish, () => IP_VERSIONS_DUAL)
        .exhaustive()
    )
    .exhaustive()
}

const cpuPlatformItems = getCpuPlatformItems()

const baseDefaultValues: InstanceCreateInput = {
  name: '',
  description: '',
  /**
   * This value controls the selector which drives memory and ncpus. It's not actually
   * submitted to the API.
   */
  presetId: 'general-xs',
  memory: 8,
  ncpus: 1,
  hostname: '',

  bootDiskName: '',
  bootDiskSize: 10,

  bootDiskSourceType: 'siloImage',
  siloImageSource: '',
  projectImageSource: '',
  diskSource: '',
  bootDiskReadOnly: false,

  otherDisks: [],
  networkInterfaces: { type: 'default_ipv4' },

  sshPublicKeys: [],

  start: true,

  userDataSource: 'file',
  userDataText: '',
  userDataFile: null,
  ephemeralIpv4: false,
  ephemeralIpv4Pool: '',
  ephemeralIpv6: false,
  ephemeralIpv6Pool: '',
  floatingIps: [],
  cpuPlatform: 'none',
}

// We disable the default_* NIC types in the form if either
// the default VPC or default subnet is missing.
// (Both use the name `default`).
const defaultSubnetView = (project: string) =>
  qErrorsAllowed(
    api.vpcSubnetView,
    { path: { subnet: DEFAULT_VPC_NAME }, query: { project, vpc: DEFAULT_VPC_NAME } },
    {
      errorsExpected: {
        explanation: 'the project may not have a default VPC and subnet.',
        statusCode: 404,
      },
    }
  )

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project } = params
  await Promise.all([
    // fetch both project and silo images
    queryClient.prefetchQuery(q(api.imageList, { query: { project, limit: ALL_ISH } })),
    queryClient.prefetchQuery(q(api.imageList, { query: { limit: ALL_ISH } })),
    queryClient.prefetchQuery(q(api.diskList, { query: { project, limit: ALL_ISH } })),
    queryClient.prefetchQuery(q(api.currentUserSshKeyList, { query: { limit: ALL_ISH } })),
    queryClient.prefetchQuery(q(api.ipPoolList, { query: { limit: ALL_ISH } })),
    queryClient.prefetchQuery(
      q(api.floatingIpList, { query: { project, limit: ALL_ISH } })
    ),
    queryClient.prefetchQuery(q(api.vpcList, { query: { project, limit: ALL_ISH } })),
    queryClient.prefetchQuery(defaultSubnetView(project)),
  ])
  return null
}

export const handle = { crumb: 'New instance' }

const EPHEMERAL_IP_FIELDS = {
  v4: {
    checkboxName: 'ephemeralIpv4',
    poolFieldName: 'ephemeralIpv4Pool',
    displayVersion: 'IPv4',
  },
  v6: {
    checkboxName: 'ephemeralIpv6',
    poolFieldName: 'ephemeralIpv6Pool',
    displayVersion: 'IPv6',
  },
} as const

function EphemeralIpCheckbox({
  control,
  ipVersion,
  compatibleVersions,
  unicastPools,
  isSubmitting,
}: {
  control: Control<InstanceCreateInput>
  ipVersion: IpVersion
  compatibleVersions: IpVersion[]
  unicastPools: UnicastIpPool[]
  isSubmitting: boolean
}) {
  const { checkboxName, poolFieldName, displayVersion } = EPHEMERAL_IP_FIELDS[ipVersion]
  const ephemeralIpField = useController({ control, name: checkboxName })
  const ephemeralIpPoolField = useController({ control, name: poolFieldName })
  const checked = ephemeralIpField.field.value

  const pools = useMemo(
    () => unicastPools.filter((pool) => pool.ipVersion === ipVersion),
    [unicastPools, ipVersion]
  )
  const isCompatible = compatibleVersions.includes(ipVersion)
  const hasPools = pools.length > 0
  const canAttach = isCompatible && hasPools
  let disabledReason: React.ReactNode
  if (!canAttach) {
    disabledReason = isCompatible ? (
      <>
        No IP{ipVersion} pools available
        <br />
        for this instance’s network interfaces
      </>
    ) : (
      <>
        Add an IP{ipVersion} network interface
        <br />
        to attach an ephemeral IP{ipVersion} address
      </>
    )
  }

  // Track previous canAttach to detect false→true transitions (NIC type
  // change re-enabling this IP version). A ref because we need to compare
  // across renders without triggering re-renders when we update it.
  const prevCanAttachRef = useRef<boolean | undefined>(undefined)
  useEffect(() => {
    if (checked && !canAttach) {
      ephemeralIpField.field.onChange(false)
      ephemeralIpPoolField.field.onChange('')
    } else if (canAttach && prevCanAttachRef.current === false && !checked) {
      const defaultPool = pools.find((p) => p.isDefault)
      if (defaultPool) {
        ephemeralIpField.field.onChange(true)
        ephemeralIpPoolField.field.onChange(defaultPool.name)
      }
    }
    prevCanAttachRef.current = canAttach
  }, [canAttach, checked, pools, ephemeralIpField, ephemeralIpPoolField])

  return (
    <div className="max-w-lg space-y-2">
      <Wrap when={!!disabledReason} with={<Tooltip content={disabledReason} />}>
        {/* span makes tooltip show on label hover, not just the checkbox */}
        <span>
          <CheckboxField
            control={control}
            name={checkboxName}
            disabled={!canAttach || isSubmitting}
          >
            Allocate {displayVersion} address
            {checked && ' from pool:'}
          </CheckboxField>
        </span>
      </Wrap>
      <div className={`my-2 ml-6 ${checked ? '' : 'hidden'}`}>
        <ListboxField
          name={poolFieldName}
          control={control}
          items={pools.map(toPoolItem)}
          disabled={isSubmitting}
          required={checked}
          hideOptionalTag
          label={`${displayVersion} pool`}
          hideLabel
          placeholder="Select a pool"
          noItemsPlaceholder="No pools available"
        />
      </div>
    </div>
  )
}

export default function CreateInstanceForm() {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { project } = useProjectSelector()
  const navigate = useNavigate()

  const createInstance = useApiMutation(api.instanceCreate, {
    onSuccess(instance) {
      // refetch list of instances
      queryClient.invalidateEndpoint('instanceList')
      // avoid the instance fetch when the instance page loads since we have the data
      const instanceView = q(api.instanceView, {
        path: { instance: instance.name },
        query: { project },
      })
      queryClient.setQueryData(instanceView.queryKey, instance)
      // prettier-ignore
      addToast(<>Instance <HL>{instance.name}</HL> created</>)
      navigate(pb.instance({ project, instance: instance.name }))
    },
  })

  const siloImages = usePrefetchedQuery(q(api.imageList, { query: { limit: ALL_ISH } }))
    .data.items
  const projectImages = usePrefetchedQuery(
    q(api.imageList, { query: { project, limit: ALL_ISH } })
  ).data.items
  const allImages = [...siloImages, ...projectImages]

  const defaultImage = allImages[0]

  const allDisks = usePrefetchedQuery(
    q(api.diskList, { query: { project, limit: ALL_ISH } })
  ).data.items
  const disks = useMemo(() => toComboboxItems(allDisks.filter(diskCan.attach)), [allDisks])

  const { data: sshKeys } = usePrefetchedQuery(
    q(api.currentUserSshKeyList, { query: { limit: ALL_ISH } })
  )
  const allKeys = useMemo(() => sshKeys.items.map((key) => key.id), [sshKeys])

  // ipPoolList fetches the pools linked to the current silo
  const { data: siloPools } = usePrefetchedQuery(
    q(api.ipPoolList, { query: { limit: ALL_ISH } })
  )

  // Only unicast pools can be used for ephemeral IPs. Sort once here so
  // downstream filters (default pool pick, compatible pool list) preserve
  // the order without needing to re-sort.
  const unicastPools = useMemo(
    () =>
      R.sortBy(
        (siloPools?.items || []).filter(isUnicastPool),
        (p) => !p.isDefault, // defaults first
        (p) => p.ipVersion, // v4 first
        (p) => p.name
      ),
    [siloPools]
  )

  const { data: vpcs } = usePrefetchedQuery(
    q(api.vpcList, { query: { project, limit: ALL_ISH } })
  )
  const { data: defaultSubnet } = usePrefetchedQuery(defaultSubnetView(project))
  const defaultNetworkingAvailable = defaultSubnet.type === 'success'

  // Determine default network interface type:
  // - If a default VPC and subnet exist: default to dual-stack (API default, works with both IPv4 and IPv6 subnets)
  // - Otherwise: default to 'none' (user must create a VPC first or use custom NICs)
  // Note: Decoupled from external IP pool configuration, as NIC IP stack and external IPs are separate concerns
  const defaultNetworkInterfaceType: InstanceNetworkInterfaceAttachment['type'] =
    defaultNetworkingAvailable ? 'default_dual_stack' : 'none'

  const defaultSource =
    siloImages.length > 0 ? 'siloImage' : projectImages.length > 0 ? 'projectImage' : 'disk'

  const defaultCompatibleVersions = getCompatibleVersionsFromNicType({
    type: defaultNetworkInterfaceType,
  })
  const compatibleDefaultPools = unicastPools
    .filter(poolHasIpVersion(defaultCompatibleVersions))
    .filter((p) => p.isDefault)

  // Get default pools for initial values
  const defaultV4Pool = compatibleDefaultPools.find((p) => p.ipVersion === 'v4')
  const defaultV6Pool = compatibleDefaultPools.find((p) => p.ipVersion === 'v6')

  const defaultValues: InstanceCreateInput = {
    ...baseDefaultValues,
    networkInterfaces: { type: defaultNetworkInterfaceType },
    bootDiskSourceType: defaultSource,
    sshPublicKeys: allKeys,
    bootDiskSize: diskSizeNearest10(defaultImage?.size / GiB),
    ephemeralIpv4: !!defaultV4Pool && defaultCompatibleVersions.includes('v4'),
    ephemeralIpv4Pool: defaultV4Pool?.name || '',
    ephemeralIpv6: !!defaultV6Pool && defaultCompatibleVersions.includes('v6'),
    ephemeralIpv6Pool: defaultV6Pool?.name || '',
    floatingIps: [],
  }

  const form = useForm({ defaultValues })
  const { control, setValue } = form

  const bootDiskSourceType = useWatch({ control: control, name: 'bootDiskSourceType' })
  const siloImageSource = useWatch({ control: control, name: 'siloImageSource' })
  const projectImageSource = useWatch({ control: control, name: 'projectImageSource' })
  const diskSource = useWatch({ control: control, name: 'diskSource' })
  const bootDiskSource =
    bootDiskSourceType === 'siloImage'
      ? siloImageSource
      : bootDiskSourceType === 'projectImage'
        ? projectImageSource
        : diskSource
  const bootDiskSize = useWatch({ control: control, name: 'bootDiskSize' })
  const image = allImages.find((i) => i.id === bootDiskSource)
  const imageSizeGiB = image?.size ? Math.ceil(image.size / GiB) : undefined

  useEffect(() => {
    if (createInstance.error) {
      setIsSubmitting(false)
    }
  }, [createInstance.error])

  const otherDisks = useWatch({ control, name: 'otherDisks' })
  const unavailableDiskNames = [
    ...allDisks, // existing disks from the API
    ...otherDisks.filter((disk) => disk.action === 'create'), // disks being created here
  ].map((d) => d.name)

  // additional form elements for projectImage and siloImage tabs
  const bootDiskSizeAndName = (
    <>
      <div key="divider1" className="my-6! content-['a']" />
      <NumberField
        key="diskSizeField"
        label="Disk size"
        name="bootDiskSize"
        control={control}
        units="GiB"
        required
        min={imageSizeGiB || 1}
        // Max size applies: this disk can only be distributed
        max={MAX_DISK_SIZE_GiB}
        validate={(diskSizeGiB: number) => {
          if (imageSizeGiB && diskSizeGiB < imageSizeGiB) {
            return `Must be as large as selected image (min. ${imageSizeGiB} GiB)`
          }
        }}
        disabled={isSubmitting}
      />
      <div key="divider2" className="my-6! content-['a']" />
      <NameField
        key="bootDiskName"
        name="bootDiskName"
        label="Disk name"
        // TODO: would be cool to generate the name already and use it as a placeholder
        description="A name will be generated if left blank"
        required={false}
        control={control}
        disabled={isSubmitting}
        validate={(name) => {
          // don't allow the user to use an existing disk name for the boot disk's name
          if (unavailableDiskNames.includes(name)) {
            return 'Name is already in use'
          }
        }}
      />
      <div key="divider3" className="my-6! content-['a']" />
      <CheckboxField
        key="bootDiskReadOnly"
        name="bootDiskReadOnly"
        control={control}
        disabled={isSubmitting}
      >
        Make disk read-only
      </CheckboxField>
    </>
  )

  const bootDiskName = useWatch({ control, name: 'bootDiskName' })

  return (
    <>
      <PageHeader>
        <PageTitle icon={<Instances24Icon />}>Create instance</PageTitle>
        <DocsPopover
          heading="instances"
          icon={<Instances16Icon />}
          summary="Instances are virtual machines that run on the Oxide platform."
          links={[docLinks.instances, docLinks.instanceActions, docLinks.quickStart]}
        />
      </PageHeader>
      <FullPageForm
        submitDisabled={allImages.length ? undefined : 'Image required'}
        id="create-instance-form"
        form={form}
        onSubmit={async (values) => {
          setIsSubmitting(true)
          // we should never have a presetId that's not in the list
          const preset = PRESETS.find((option) => option.id === values.presetId)!
          const instance =
            values.presetId === 'custom'
              ? { memory: values.memory, ncpus: values.ncpus }
              : { memory: preset.memory, ncpus: preset.ncpus }

          const bootDisk = getBootDiskAttachment(values, allImages)

          const externalIps: ExternalIpCreate[] = []
          if (values.ephemeralIpv4) {
            externalIps.push({
              type: 'ephemeral',
              poolSelector: { type: 'explicit', pool: values.ephemeralIpv4Pool },
            })
          }
          if (values.ephemeralIpv6) {
            externalIps.push({
              type: 'ephemeral',
              poolSelector: { type: 'explicit', pool: values.ephemeralIpv6Pool },
            })
          }
          for (const floatingIp of values.floatingIps) {
            externalIps.push({ type: 'floating', floatingIp })
          }

          const userData = await match(values.userDataSource)
            .with('text', () =>
              values.userDataText.trim()
                ? readBlobAsBase64(new Blob([values.userDataText]))
                : undefined
            )
            .with('file', () =>
              values.userDataFile ? readBlobAsBase64(values.userDataFile) : undefined
            )
            .exhaustive()

          await createInstance.mutateAsync({
            query: { project },
            body: {
              name: values.name,
              hostname: values.name,
              description: values.description,
              memory: instance.memory * GiB,
              ncpus: instance.ncpus,
              cpuPlatform: values.cpuPlatform === 'none' ? null : values.cpuPlatform,
              disks: values.otherDisks.map((d): InstanceDiskAttachment =>
                d.action === 'attach'
                  ? { type: 'attach', name: d.name }
                  : {
                      type: 'create',
                      name: d.name,
                      description: d.description,
                      size: d.size,
                      diskBackend: d.diskBackend,
                    }
              ),
              bootDisk,
              externalIps,
              start: values.start,
              networkInterfaces: values.networkInterfaces,
              sshPublicKeys: values.sshPublicKeys,
              userData,
            },
          })
        }}
        loading={createInstance.isPending || createInstance.isSuccess}
        submitError={createInstance.error}
      >
        <NameField name="name" control={control} disabled={isSubmitting} />
        <DescriptionField name="description" control={control} disabled={isSubmitting} />
        <CheckboxField
          id="start-instance"
          name="start"
          control={control}
          disabled={isSubmitting}
        >
          Start Instance
        </CheckboxField>
        <FormDivider />
        <Form.Heading id="hardware">Hardware</Form.Heading>
        <TextInputHint id="hw-gp-help-text" className="text-sans-md mb-12 max-w-xl">
          Pick a pre-configured machine type that offers balanced vCPU and memory for most
          workloads or create a custom machine.
        </TextInputHint>
        <Tabs.Root
          id="choose-cpu-ram"
          className="full-width"
          defaultValue="general"
          onValueChange={(val) => {
            // Having an option selected from a non-current tab is confusing,
            // especially in combination with the custom inputs. So we auto
            // select the first option from the current tab
            const firstOption = PRESETS.find((preset) => preset.category === val)
            if (firstOption) {
              setValue('presetId', firstOption.id)
            }
          }}
        >
          <Tabs.List aria-labelledby="hardware">
            <Tabs.Trigger value="general" disabled={isSubmitting}>
              General Purpose
            </Tabs.Trigger>
            <Tabs.Trigger value="custom" disabled={isSubmitting}>
              Custom
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="general">
            <RadioFieldDyn name="presetId" control={control} disabled={isSubmitting}>
              {renderLargeRadioCards('general')}
            </RadioFieldDyn>
          </Tabs.Content>

          <Tabs.Content value="custom">
            <NumberField
              required
              label="CPUs"
              name="ncpus"
              min={1}
              control={control}
              validate={(cpus) => {
                if (cpus < 1) {
                  return `Must be at least 1 vCPU`
                }
                if (cpus > INSTANCE_MAX_CPU) {
                  return `Can be at most ${INSTANCE_MAX_CPU}`
                }
              }}
              disabled={isSubmitting}
            />
            <NumberField
              units="GiB"
              required
              label="Memory"
              name="memory"
              min={1}
              control={control}
              validate={(memory) => {
                if (memory < 1) {
                  return `Must be at least 1 GiB`
                }
                if (memory > INSTANCE_MAX_RAM_GiB) {
                  return `Can be at most ${INSTANCE_MAX_RAM_GiB} GiB`
                }
              }}
              disabled={isSubmitting}
            />
          </Tabs.Content>
        </Tabs.Root>

        <FormDivider />

        <Form.Heading id="boot-disk">Boot disk</Form.Heading>
        <Tabs.Root
          id="boot-disk-tabs"
          className="full-width"
          // default to the project images tab if there are only project images
          defaultValue={defaultSource}
          onValueChange={(val) => {
            const sourceType = val as BootDiskSourceType
            setValue('bootDiskSourceType', sourceType)
            // size the disk for the image selected on the new tab, not the old one
            const newImageId = match(sourceType)
              .with('siloImage', () => siloImageSource)
              .with('projectImage', () => projectImageSource)
              .with('disk', () => undefined)
              .exhaustive()
            const newImage = allImages.find((i) => i.id === newImageId)
            if (!newImage) return
            const newImageSizeGiB = newImage.size / GiB
            if (newImageSizeGiB > bootDiskSize) {
              setValue('bootDiskSize', diskSizeNearest10(newImageSizeGiB))
            }
          }}
        >
          <Tabs.List aria-describedby="boot-disk">
            <Tabs.Trigger
              value={'siloImage' satisfies BootDiskSourceType}
              disabled={isSubmitting}
            >
              Silo images
            </Tabs.Trigger>
            <Tabs.Trigger
              value={'projectImage' satisfies BootDiskSourceType}
              disabled={isSubmitting}
            >
              Project images
            </Tabs.Trigger>
            <Tabs.Trigger
              value={'disk' satisfies BootDiskSourceType}
              disabled={isSubmitting}
            >
              Existing disks
            </Tabs.Trigger>
          </Tabs.List>
          {allImages.length === 0 && disks.length === 0 && (
            <Message
              className="mb-8 ml-10 max-w-lg"
              variant="notice"
              content="Images or disks are required to create or attach a boot disk."
            />
          )}
          <Tabs.Content
            value={'siloImage' satisfies BootDiskSourceType}
            className="space-y-4"
          >
            {siloImages.length === 0 ? (
              <div className="border-default flex max-w-lg items-center justify-center rounded-lg border p-6">
                <EmptyMessage
                  icon={<Images16Icon />}
                  title="No silo images found"
                  body="Promote a project image to see it here"
                />
              </div>
            ) : (
              <>
                <ImageSelectField
                  images={siloImages}
                  control={control}
                  disabled={isSubmitting}
                  name="siloImageSource"
                />
                {bootDiskSizeAndName}
              </>
            )}
          </Tabs.Content>
          <Tabs.Content
            value={'projectImage' satisfies BootDiskSourceType}
            className="space-y-4"
          >
            {projectImages.length === 0 ? (
              <div className="border-default flex max-w-lg items-center justify-center rounded-lg border p-6">
                <EmptyMessage
                  icon={<Images16Icon />}
                  title="No project images found"
                  body="Upload an image to see it here"
                  buttonText="Upload image"
                  onClick={() => navigate(pb.projectImagesNew({ project }))}
                />
              </div>
            ) : (
              <>
                <ImageSelectField
                  images={projectImages}
                  control={control}
                  disabled={isSubmitting}
                  name="projectImageSource"
                />
                {bootDiskSizeAndName}
              </>
            )}
          </Tabs.Content>

          <Tabs.Content value={'disk' satisfies BootDiskSourceType} className="space-y-4">
            {disks.length === 0 ? (
              <div className="border-default flex max-w-lg items-center justify-center rounded-lg border p-6">
                <EmptyMessage
                  icon={<Storage16Icon />}
                  title="No detached disks found"
                  body="Only detached disks can be used as a boot disk"
                />
              </div>
            ) : (
              <ComboboxField
                label="Disk"
                name="diskSource"
                description="Existing disks that are not attached to an instance"
                items={disks}
                required
                control={control}
                placeholder="Select a disk"
              />
            )}
          </Tabs.Content>
        </Tabs.Root>
        <FormDivider />
        <Form.Heading id="additional-disks">Additional disks</Form.Heading>
        <DisksTableField
          control={control}
          disabled={isSubmitting}
          // Don't allow the user to create a new disk with a name that matches other disk names (either the boot disk,
          // the names of disks that will be created and attached to this instance, or disks that already exist).
          unavailableDiskNames={[bootDiskName, ...unavailableDiskNames]}
        />
        <FormDivider />
        <Form.Heading id="authentication">Authentication</Form.Heading>
        <SshKeysField control={control} isSubmitting={isSubmitting} />
        <FormDivider />
        <Form.Heading id="networking">Networking</Form.Heading>
        <NetworkingSection
          control={control}
          isSubmitting={isSubmitting}
          unicastPools={unicastPools}
          vpcs={vpcs.items}
          defaultNetworkingAvailable={defaultNetworkingAvailable}
        />
        <FormDivider />
        <Form.Heading id="advanced">Advanced</Form.Heading>
        <ListboxField
          control={control}
          name="cpuPlatform"
          label="CPU platform"
          description="If a CPU platform is specified, the instance will only be placed on compatible hosts."
          items={cpuPlatformItems}
          className="max-w-lg"
          disabled={isSubmitting}
        />
        <UserDataField control={control} disabled={isSubmitting} />
        <Form.Actions>
          <Form.Submit loading={createInstance.isPending || createInstance.isSuccess}>
            Create instance
          </Form.Submit>
          <Form.Cancel onClick={() => navigate(pb.instances({ project }))} />
        </Form.Actions>
      </FullPageForm>
    </>
  )
}

const FloatingIpLabel = ({ ip }: { ip: FloatingIp }) => (
  <ItemLabel name={ip.name}>
    {ip.ip}
    {ip.description && (
      <>
        <Slash />
        {ip.description}
      </>
    )}
  </ItemLabel>
)

const NetworkingSection = ({
  control,
  isSubmitting,
  unicastPools,
  vpcs,
  defaultNetworkingAvailable,
}: {
  control: Control<InstanceCreateInput>
  isSubmitting: boolean
  unicastPools: UnicastIpPool[]
  vpcs: Vpc[]
  defaultNetworkingAvailable: boolean
}) => {
  const networkInterfaces = useWatch({ control, name: 'networkInterfaces' })
  const [floatingIpModalOpen, setFloatingIpModalOpen] = useState(false)
  const [selectedFloatingIp, setSelectedFloatingIp] = useState<FloatingIp | undefined>()
  const floatingIpsField = useController({ control, name: 'floatingIps' })

  const attachedFloatingIpNames = floatingIpsField.field.value ?? EMPTY_NAME_OR_ID_LIST

  // Calculate compatible IP versions based on NIC type
  const compatibleVersions = useMemo(
    () => getCompatibleVersionsFromNicType(networkInterfaces),
    [networkInterfaces]
  )

  const { project } = useProjectSelector()
  const { data: floatingIpList } = usePrefetchedQuery(
    q(api.floatingIpList, { query: { project, limit: ALL_ISH } })
  )

  // Derive attached+available lists from one indexed pass to avoid repeated
  // lookups
  const { attachedFloatingIps, availableFloatingIps } = useMemo(() => {
    // Filter out the IPs that are already attached to an instance
    const attachableFloatingIps = floatingIpList.items.filter((ip) => !ip.instanceId)
    const attachedNames = new Set(attachedFloatingIpNames)
    const attachableByName = new Map(
      attachableFloatingIps.map((ip) => [ip.name, ip] as const)
    )
    const attachedFloatingIps = attachedFloatingIpNames
      .map((name) => attachableByName.get(name))
      .filter((ip) => !!ip)

    // To find available floating IPs, remove the ones already committed to this
    // instance and filter by IP version compatibility with configured NICs.
    const availableFloatingIps = attachableFloatingIps
      .filter((ip) => !attachedNames.has(ip.name))
      .filter(ipHasVersion(compatibleVersions))

    return { attachedFloatingIps, availableFloatingIps }
  }, [floatingIpList.items, attachedFloatingIpNames, compatibleVersions])

  const closeFloatingIpModal = () => {
    setFloatingIpModalOpen(false)
    setSelectedFloatingIp(undefined)
  }

  const attachFloatingIp = () => {
    if (selectedFloatingIp) {
      const current = floatingIpsField.field.value || []
      const next = current.includes(selectedFloatingIp.name)
        ? current
        : [...current, selectedFloatingIp.name]
      floatingIpsField.field.onChange(next)
    }
    closeFloatingIpModal()
  }

  const detachFloatingIp = (name: string) => {
    const current = floatingIpsField.field.value || []
    floatingIpsField.field.onChange(current.filter((floatingIp) => floatingIp !== name))
  }

  const selectedFloatingIpMessage = (
    <>
      This instance will be reachable at{' '}
      {selectedFloatingIp ? <HL>{selectedFloatingIp.ip}</HL> : 'the selected IP'}
    </>
  )

  const vpcMessage =
    vpcs.length === 0 ? (
      <>
        A VPC is required to add network interfaces.{' '}
        <Link to={pb.vpcsNew({ project })}>Create a VPC</Link> to enable networking.
      </>
    ) : null

  return (
    <>
      {vpcMessage && (
        <Message className="mb-4 max-w-lg" variant="notice" content={vpcMessage} />
      )}
      <NetworkInterfaceField
        control={control}
        disabled={isSubmitting}
        vpcs={vpcs}
        defaultNetworkingAvailable={defaultNetworkingAvailable}
      />

      <div className="flex flex-1 flex-col gap-4">
        <h2 className="text-sans-md flex items-center">
          Ephemeral IP{' '}
          <TipIcon className="ml-1.5">
            Ephemeral IPs are allocated when the instance is created and deallocated when it
            is deleted
          </TipIcon>
        </h2>

        <div className="flex flex-col gap-2">
          <EphemeralIpCheckbox
            control={control}
            ipVersion="v4"
            compatibleVersions={compatibleVersions}
            unicastPools={unicastPools}
            isSubmitting={isSubmitting}
          />
          <EphemeralIpCheckbox
            control={control}
            ipVersion="v6"
            compatibleVersions={compatibleVersions}
            unicastPools={unicastPools}
            isSubmitting={isSubmitting}
          />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4">
        <h2 className="text-sans-md flex items-center">
          Floating IPs{' '}
          <TipIcon className="ml-1.5">
            Floating IPs exist independently of instances and can be attached to and
            detached from them as needed
          </TipIcon>
        </h2>
        {floatingIpList.items.length === 0 ? (
          <div className="border-default flex max-w-lg items-center justify-center rounded-lg border">
            <EmptyMessage
              icon={<IpGlobal16Icon />}
              title="No floating IPs found"
              body="Create a floating IP to attach it to this instance"
            />
          </div>
        ) : (
          <div className="flex max-w-lg flex-col items-start gap-3">
            <MiniTable
              ariaLabel="Floating IPs"
              items={attachedFloatingIps}
              columns={floatingIpTableColumns}
              rowKey={(item) => item.name}
              onRemoveItem={(item) => detachFloatingIp(item.name)}
              removeLabel={(item) => `remove floating IP ${item.name}`}
            />
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              disabled={
                availableFloatingIps.length === 0 || compatibleVersions.length === 0
              }
              disabledReason={
                compatibleVersions.length === 0 ? (
                  <>
                    A network interface is required
                    <br />
                    to attach a floating IP
                  </>
                ) : availableFloatingIps.length === 0 ? (
                  'No floating IPs available'
                ) : undefined
              }
              onClick={() => setFloatingIpModalOpen(true)}
            >
              Attach floating IP
            </Button>
          </div>
        )}
        <Modal
          isOpen={floatingIpModalOpen}
          onDismiss={closeFloatingIpModal}
          title="Attach floating IP"
        >
          <Modal.Body>
            <Modal.Section>
              <Message variant="info" content={selectedFloatingIpMessage} />
              {/* No <form> here: this modal is inside the instance create form in
                  the React tree, so a submit event would bubble through the portal
                  and submit the whole instance create form */}
              <Listbox
                name="floatingIp"
                items={availableFloatingIps.map((i) => ({
                  value: i.name,
                  label: <FloatingIpLabel ip={i} />,
                  selectedLabel: `${i.name} (${i.ip})`,
                }))}
                label="Floating IP"
                onChange={(name) => {
                  setSelectedFloatingIp(availableFloatingIps.find((i) => i.name === name))
                }}
                required
                placeholder="Select a floating IP"
                selected={selectedFloatingIp?.name || ''}
              />
            </Modal.Section>
          </Modal.Body>
          <Modal.Footer
            actionText="Attach"
            disabled={!selectedFloatingIp}
            onAction={attachFloatingIp}
            onDismiss={closeFloatingIpModal}
          ></Modal.Footer>
        </Modal>
      </div>
    </>
  )
}

const renderLargeRadioCards = (category: string) => {
  return PRESETS.filter((option) => option.category === category).map((option) => (
    <RadioCard key={option.id} value={option.id}>
      <div>
        {option.ncpus} <RadioCard.Unit aria-label="CPU">vCPUs</RadioCard.Unit>
      </div>
      <div>
        {option.memory} <RadioCard.Unit aria-label="gibibytes RAM">GiB RAM</RadioCard.Unit>
      </div>
    </RadioCard>
  ))
}

// 1 vCPU to 8 GiB RAM
const PRESETS = [
  { category: 'general', id: 'general-xs', memory: 8, ncpus: 1 },
  { category: 'general', id: 'general-sm', memory: 16, ncpus: 2 },
  { category: 'general', id: 'general-md', memory: 32, ncpus: 4 },
  { category: 'general', id: 'general-lg', memory: 64, ncpus: 8 },

  { category: 'custom', id: 'custom', memory: 0, ncpus: 0 },
] as const

const UserDataDescription = () => (
  <>
    Data or scripts to be passed to cloud-init as{' '}
    <HintLink href={links.cloudInitFormat}>user data</HintLink>{' '}
    <HintLink href={links.cloudInitExamples}>(examples)</HintLink> if the selected boot
    image supports it. Maximum size 32 KiB.
  </>
)

/**
 * User data can be pasted as text or uploaded as a file. A file is still useful
 * for content that isn't plain text, like gzipped cloud-init config. Both inputs
 * stay mounted (just hidden) so switching back and forth doesn't lose anything,
 * which matters for the file input because it tracks its own selected file.
 */
const UserDataField = ({
  control,
  disabled,
}: {
  control: Control<InstanceCreateInput>
  disabled: boolean
}) => {
  const sourceField = useController({ control, name: 'userDataSource' })
  const {
    field: { value: _, ...fileField },
  } = useController({ control, name: 'userDataFile' })
  const source = sourceField.field.value
  return (
    <div className="max-w-lg">
      <div className="mb-4">
        <FieldLabel id="user-data-label" htmlFor={`user-data-${source}`} optional>
          User data
        </FieldLabel>
        <TextInputHint id="user-data-help-text">
          <UserDataDescription />
        </TextInputHint>
      </div>
      <RadioGroup
        name="userDataSource"
        className="mb-4"
        aria-labelledby="user-data-label"
        defaultChecked={source}
        onChange={(e) => sourceField.field.onChange(e.target.value)}
        disabled={disabled}
      >
        <Radio value="file">Upload file</Radio>
        <Radio value="text">Paste text</Radio>
      </RadioGroup>
      <div hidden={source !== 'text'}>
        <TextFieldInner
          id="user-data-text"
          as="textarea"
          rows={8}
          name="userDataText"
          label="User data"
          aria-labelledby="user-data-label user-data-help-text"
          // user data is usually YAML or a script, where indentation matters
          fieldClassName="text-mono-code!"
          control={control}
          disabled={disabled}
        />
      </div>
      <div hidden={source !== 'file'}>
        <FileInput
          id="user-data-file"
          aria-labelledby="user-data-label user-data-help-text"
          disabled={disabled}
          {...fileField}
        />
      </div>
    </div>
  )
}
