// next-app/components/DeviceList.tsx
"use client";
import { Device, DeviceListItem } from './DeviceListItem';
import { DashboardCard } from './DashboardCard';

interface DeviceListProps {
  devices: Device[];
  onStateChange: (deviceId: string, state: Partial<Device>) => void;
}

export const DeviceList: React.FC<DeviceListProps> = ({ devices, onStateChange }) => {
  return (
    <DashboardCard title="Managed Devices">
      <div className="space-y-2">
        {devices.length > 0 ? (
          devices.map(device => (
            <DeviceListItem key={device.id} device={device} onStateChange={onStateChange} />
          ))
        ) : (
          <p className="text-center text-gray-500 p-4 animate-pulse">Waiting for devices to come online...</p>
        )}
      </div>
    </DashboardCard>
  );
};