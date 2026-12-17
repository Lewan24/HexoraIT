import {
  BatteryCharging, Camera, CreditCard, HardDrive, Laptop, Layers, Monitor, Network,
  Phone, Printer, Receipt, Router, ScanBarcode, Server, Shield, Tablet, Tv, Video, Wifi,
  type LucideIcon,
} from 'lucide-react'
import type { AssetType } from '../api/types'

const icons: Record<AssetType, LucideIcon> = {
  Rack: Server, PatchPanel: Network, NetworkOutlet: Network, Server, Workstation: Monitor, Network: Router, Storage: HardDrive, AP: Wifi, Printer,
  Phone, Camera, Recorder: Video, VirtualMachine: Layers, Laptop, CashRegister: Receipt,
  PaymentTerminal: CreditCard, BarcodeScanner: ScanBarcode, Tablet, Monitor: Tv,
  Switch: Network, Router, Firewall: Shield, UPS: BatteryCharging,
}

export default function AssetIcon({ type, size = 12 }: { type: AssetType; size?: number }) {
  const Icon = icons[type] ?? Server
  return <Icon size={size} aria-hidden="true" />
}
