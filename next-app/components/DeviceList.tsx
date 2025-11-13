// next-app/components/DeviceList.tsx
"use client";
import { Device, DeviceListItem } from './DeviceListItem';
import { DashboardCard } from './DashboardCard';

interface DeviceListProps {
  devices: Device[];
  onStateChange: (deviceId: string, state: Partial<Device>) => void;
  onDelete: (deviceId: string) => void; // Pass the delete handler down
}

export const DeviceList: React.FC<DeviceListProps> = ({ devices, onStateChange, onDelete }) => {
  return (
    <DashboardCard title="Managed Devices">
      <div className="space-y-2">
        {devices.length > 0 ? (
          devices.map(device => (
            <DeviceListItem key={device.id} device={device} onStateChange={onStateChange} onDelete={onDelete} />
          ))
        ) : (
          <p className="text-center text-gray-500 p-4">No devices found. Waiting for devices to come online or add from storage...</p>
        )}
      </div>
    </DashboardCard>
  );
};