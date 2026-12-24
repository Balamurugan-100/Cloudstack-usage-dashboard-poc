const API_BASE = import.meta.env.VITE_API_BASE_URL || `https://backend.tijzfbz6v2um.opentunnel.xyz`

async function get(path, message) {
  const response = await fetch(`${API_BASE}${path}`)
  if (!response.ok) throw new Error(message)
  return response.json()
}

export default {
  getDomains: () => get('/api/domains', 'Failed to load domains'),
  getDomainDetails: (domainId, startdate, enddate) => get(`/api/domains/${domainId}?startdate=${encodeURIComponent(startdate)}&enddate=${encodeURIComponent(enddate)}`, 'Failed to load domain details'),
  getSnapshots: (vmIds, startdate, enddate) => get(`/api/network-snapshots?vm_ids=${vmIds.join(',')}&startdate=${encodeURIComponent(startdate)}&enddate=${encodeURIComponent(enddate)}`, 'Failed to load VM history'),
  getVms: () => get('/api/vms', 'Failed to load VMs'),
  getVmDetails: (vmId) => get(`/api/vms/${vmId}`, 'Failed to load VM details'),
  getSummary: () => get('/api/summary', 'Failed to load summary'),
}
