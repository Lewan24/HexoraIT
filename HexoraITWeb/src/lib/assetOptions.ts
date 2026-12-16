import type { AssetStatus } from '../api/types'
export const ASSET_TYPES = [
  'Server', 'VirtualMachine', 'Workstation', 'Laptop', 'Tablet', 'Monitor', 'Phone',
  'Network', 'Switch', 'Router', 'Firewall', 'AP', 'Storage', 'UPS',
  'Printer', 'CashRegister', 'PaymentTerminal', 'BarcodeScanner', 'Camera', 'Recorder', 'Rack', 'PatchPanel', 'NetworkOutlet',
] as const
export const ASSET_STATUSES: AssetStatus[] = ['online', 'offline', 'maintenance', 'damaged', 'repair']

export const CRITICALITIES = ['Unspecified', 'Low', 'Medium', 'High', 'Critical'] as const
