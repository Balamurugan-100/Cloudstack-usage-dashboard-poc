import { useEffect, useState } from 'react'

import api from '../services/api'

const emptyMetrics = { vms: 0, cpu: 0, memory: 0, storage: 0, usedStorage: 0, upload: 0, download: 0, currentCpu: 0, currentCpuUtilization: 0, currentMemory: 0 }

function dateInput(date) {
  return new Date(date).toISOString().slice(0, 16)
}

function number(value) {
  const parsed = Number(value || 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function gbFromMb(value) {
  return `${(number(value) / 1024).toFixed(2)} GB`
}

function gbFromBytes(value) {
  return `${(number(value) / (1024 ** 3)).toFixed(2)} GB`
}

function volumesFrom(response) {
  return response?.listvolumesresponse?.volume || []
}

function vmVolumes(vm, volumes = []) {
  const byId = volumes.filter((volume) => volume.virtualmachineid === vm.id)
  const matching = byId.length ? byId : volumes.filter((volume) => volume.vmname === vm.name || volume.vmdisplayname === vm.name)
  return matching.filter((volume) => !volume.type || String(volume.type).toUpperCase() === 'ROOT')
}

function rootDisk(vm, volumes) {
  const rootVolumes = vmVolumes(vm, volumes)
  const bytes = rootVolumes.reduce((total, volume) => total + number(volume.size), 0) || number(vm.rootdisksize)
  return bytes ? gbFromBytes(bytes) : '—'
}

function usedDisk(vm, volumes) {
  const bytes = vmVolumes(vm, volumes).reduce((total, volume) => total + number(volume.physicalsize), 0)
  return bytes ? gbFromBytes(bytes) : '—'
}

function bandwidthTotalsGb(records) {
  return records.reduce((totals, record) => {
    const bytes = number(record.rawusage)
    if (String(record.usagetype) === '4') totals.upload += bytes
    if (String(record.usagetype) === '5') totals.download += bytes
    return totals
  }, { upload: 0, download: 0 })
}

function currentCpuPercent(vm) {
  return number(String(vm.cpuused || '0').replace('%', ''))
}

function currentMemoryGb(vm) {
  const allocated = number(vm.memorykbs)
  const free = number(vm.memoryintfreekbs)
  const used = free ? allocated - free : allocated
  return Math.max(0, used) / (1024 ** 2)
}

function currentBandwidthGbPerSecond(vm) {
  return {
    upload: number(vm.networkkbswrite) / (1024 ** 2),
    download: number(vm.networkkbsread) / (1024 ** 2),
  }
}

function formatRate(value) {
  const rate = number(value)
  if (rate >= 1024) return `${(rate / 1024).toFixed(2)} MB/s`
  return `${rate.toFixed(2)} KiB/s`
}

function cumulativeBandwidthGb(records, vm) {
  // CloudStack usage type 4 is network bytes sent. These records are network-level,
  // so they are the authoritative cumulative total for the domain/client.
  const usageBytes = bandwidthTotalsGb(records).upload
  if (usageBytes) return usageBytes / (1024 ** 3)

  const received = number(vm.receivedbytes)
  const sent = number(vm.sentbytes)
  return received || sent ? (received + sent) / (1024 ** 3) : null
}

function recordsForVm(records, vm) {
  return records.filter((record) => record.virtualmachineid === vm.id)
}

function vmMetrics(vms, volumes, usage) {
  const totals = vms.reduce(
    (total, vm) => ({
      vms: total.vms + 1,
      cpu: total.cpu + number(vm.cpunumber),
      memory: total.memory + number(vm.memory),
      storage: total.storage + vmVolumes(vm, volumes).reduce((size, volume) => size + number(volume.size), 0),
      usedStorage: total.usedStorage + vmVolumes(vm, volumes).reduce((size, volume) => size + number(volume.physicalsize), 0),
      upload: total.upload + currentBandwidthGbPerSecond(vm).upload,
      download: total.download + currentBandwidthGbPerSecond(vm).download,
      currentCpu: total.currentCpu + number(vm.cpunumber) * currentCpuPercent(vm) / 100,
      currentMemory: total.currentMemory + currentMemoryGb(vm),
    }),
    { ...emptyMetrics },
  )
  const cumulative = bandwidthTotalsGb(usage)
  return {
    ...totals,
    currentCpuUtilization: totals.cpu ? (totals.currentCpu / totals.cpu) * 100 : 0,
    upload: cumulative.upload / (1024 ** 3),
    download: cumulative.download / (1024 ** 3),
  }
}

function usageTotal(records) {
  return records.reduce((total, record) => total + number(record.usage || record.rawusage), 0)
}

function recordsFrom(response) {
  return response?.listusagerecordsresponse?.usagerecord || []
}

function vmsFrom(response) {
  return response?.listvirtualmachinesresponse?.virtualmachine || []
}

function Stat({ label, value }) {
  return (
    <div className="rounded border border-gray-200 bg-white p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  )
}

export default function DomainUsage() {
  const [domains, setDomains] = useState([])
  const [selectedDomain, setSelectedDomain] = useState(null)
  const [selectedVm, setSelectedVm] = useState(null)
  const [details, setDetails] = useState(null)
  const [vmDetails, setVmDetails] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [startDate, setStartDate] = useState(dateInput(Date.now() - 30 * 24 * 60 * 60 * 1000))
  const [endDate, setEndDate] = useState(dateInput(Date.now()))
  const [snapshots, setSnapshots] = useState({})

  useEffect(() => {
    api.getDomains()
      .then((response) => setDomains(response?.domains?.listdomainsresponse?.domain || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  async function openDomain(domain, start = startDate, end = endDate) {
    if (new Date(start) >= new Date(end)) {
      setError('The start date must be before the end date.')
      return
    }
    setError(null)
    setSelectedDomain(domain)
    setSelectedVm(null)
    setVmDetails(null)
    setDetails(null)
    try {
      const detail = await api.getDomainDetails(domain.id, new Date(start).toISOString(), new Date(end).toISOString())
      setDetails(detail)
      const domainVms = vmsFrom(detail.vms)
      const snapshotResponse = await api.getSnapshots(domainVms.map((vm) => vm.id), new Date(start).toISOString(), new Date(end).toISOString())
      setSnapshots(snapshotResponse.snapshots || {})
    } catch (err) {
      setError(err.message)
    }
  }

  async function openVm(vm) {
    setSelectedVm(vm)
    try {
      setVmDetails(await api.getVmDetails(vm.id))
    } catch (err) {
      setError(err.message)
    }
  }

  if (loading) return <p className="py-10 text-center text-gray-500">Loading domains…</p>
  if (error) return <ErrorMessage message={error} />

  if (!selectedDomain) {
    return (
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Domains</h2>
          <p className="text-sm text-gray-500">Select a domain to view allocated and used resources.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {domains.map((domain) => (
            <button
              key={domain.id}
              onClick={() => openDomain(domain)}
              className="rounded border border-gray-200 bg-white p-5 text-left hover:border-indigo-500 hover:shadow-sm"
            >
              <p className="font-medium">{domain.name}</p>
              <p className="mt-1 text-sm text-gray-500">{domain.path || domain.id}</p>
            </button>
          ))}
        </div>
      </section>
    )
  }

  const vms = vmsFrom(details?.vms)
  const usage = recordsFrom(details?.usage)
  const volumes = volumesFrom(details?.volumes)
  const metrics = vmMetrics(vms, volumes, usage)

  if (selectedVm) {
    const vm = vmsFrom(vmDetails?.vm)[0] || selectedVm
    const vmUsage = recordsFrom(vmDetails?.usage)
    const detailVolumes = volumesFrom(vmDetails?.volumes)
    const vmVolumesList = detailVolumes.length ? detailVolumes : volumes.filter((volume) => volume.virtualmachineid === vm.id || volume.vmname === vm.name || volume.vmdisplayname === vm.name)
    return (
      <section className="space-y-5">
        <BackButton onClick={() => setSelectedVm(null)} label={`Back to ${selectedDomain.name}`} />
        <div>
          <h2 className="text-xl font-semibold">{vm.name}</h2>
          <p className="text-sm text-gray-500">{selectedDomain.name} · {vm.state}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Allocated vCPU" value={vm.cpunumber || 0} />
          <Stat label="Allocated memory" value={gbFromMb(vm.memory)} />
          <Stat label="Current CPU" value={`${currentCpuPercent(vm).toFixed(2)}%`} />
          <Stat label="Current memory" value={`${currentMemoryGb(vm).toFixed(2)} GB`} />
          <Stat label="Root disk size" value={rootDisk(vm, vmVolumesList)} />
          <Stat label="Used storage" value={usedDisk(vm, vmVolumesList)} />
          <Stat label="Upload (current)" value={formatRate(vm.networkkbswrite)} />
          <Stat label="Download (current)" value={formatRate(vm.networkkbsread)} />
        </div>
        <ResourceTable vms={[vm]} volumes={vmVolumesList} />
      </section>
    )
  }

  return (
    <section className="space-y-5">
      <BackButton onClick={() => setSelectedDomain(null)} label="All domains" />
      <div>
        <h2 className="text-xl font-semibold">{selectedDomain.name}</h2>
        <p className="text-sm text-gray-500">Allocated resources and usage across all VMs</p>
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded border border-gray-200 bg-white p-4">
        <label className="text-sm">From<input type="datetime-local" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 block rounded border border-gray-300 px-2 py-1" /></label>
        <label className="text-sm">To<input type="datetime-local" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 block rounded border border-gray-300 px-2 py-1" /></label>
        <button onClick={() => openDomain(selectedDomain)} className="rounded bg-indigo-600 px-3 py-2 text-sm text-white hover:bg-indigo-700">Apply</button>
        <div className="flex gap-2 text-xs">
          {[1, 7, 30, 90].map((days) => (
            <button key={days} onClick={() => { const end = Date.now(); setStartDate(dateInput(end - days * 24 * 60 * 60 * 1000)); setEndDate(dateInput(end)) }} className="rounded border border-gray-300 px-2 py-2 hover:bg-gray-50">{days}d</button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Stat label="VMs" value={metrics.vms} />
        <Stat label="Allocated vCPU" value={metrics.cpu} />
        <Stat label="Allocated memory" value={gbFromMb(metrics.memory)} />
        <Stat label="Root disk size" value={metrics.storage ? gbFromBytes(metrics.storage) : '—'} />
        <Stat label="Used storage" value={metrics.usedStorage ? gbFromBytes(metrics.usedStorage) : '—'} />
        <Stat label="Current CPU utilization" value={`${metrics.currentCpuUtilization.toFixed(2)}%`} />
        <Stat label="Current memory" value={`${metrics.currentMemory.toFixed(2)} GB`} />
        <Stat label="Cumulative upload" value={`${metrics.upload.toFixed(2)} GB`} />
        <Stat label="Cumulative download" value={`${metrics.download.toFixed(2)} GB`} />
      </div>
      <ResourceTable vms={vms} volumes={volumes} usage={usage} snapshots={snapshots} onSelect={openVm} />
    </section>
  )
}

function ResourceTable({ vms, volumes = [], usage = [], snapshots = {}, onSelect }) {
  return (
    <div className="overflow-x-auto rounded border border-gray-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-200 bg-gray-50">
          <tr>
            {['VM', 'State', 'vCPU', 'Allocated memory (GB)', 'Current CPU', 'Current memory (GB)', 'Root disk (GB)', 'Used storage (GB)', 'Upload rate', 'Download rate'].map((heading) => (
              <th key={heading} className="px-4 py-3 font-medium text-gray-500">{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {vms.map((vm) => (
            <tr key={vm.id} className={onSelect ? 'cursor-pointer hover:bg-indigo-50' : ''} onClick={() => onSelect?.(vm)}>
              <td className="px-4 py-3 font-medium">{vm.name}</td>
              <td className="px-4 py-3">{vm.state || '—'}</td>
              <td className="px-4 py-3">{vm.cpunumber || 0}</td>
              <td className="px-4 py-3">{gbFromMb(vm.memory)}</td>
              <td className="px-4 py-3">{currentCpuPercent(vm).toFixed(2)}%</td>
              <td className="px-4 py-3">{currentMemoryGb(vm).toFixed(2)}</td>
              <td className="px-4 py-3">{rootDisk(vm, volumes)}</td>
              <td className="px-4 py-3">{usedDisk(vm, volumes)}</td>
              <td className="px-4 py-3">{formatRate(vm.networkkbswrite)}</td>
              <td className="px-4 py-3">{formatRate(vm.networkkbsread)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function BackButton({ onClick, label }) {
  return <button onClick={onClick} className="text-sm text-indigo-600 hover:underline">← {label}</button>
}

function ErrorMessage({ message }) {
  return <div className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">{message}</div>
}
