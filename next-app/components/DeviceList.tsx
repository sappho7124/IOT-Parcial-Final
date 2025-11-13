// next-app/components/DeviceList.tsx
"use client";

import { Device, DeviceListItem } from './DeviceListItem';
import { DashboardCard } from './DashboardCard';

interface DeviceListProps {
  devices: Device[];
  // onStateChange is correctly removed from here
  onDelete: (deviceId: string) => void;
}

export const DeviceList: React.FC<DeviceListProps> = ({ devices, onDelete }) => {
  return (
    <DashboardCard title="Managed Devices">
      <div className="space-y-2">
        {devices.length > 0 ? (
          devices.map(device => (
            <DeviceListItem 
              key={device.id} 
              device={device} 
              onDelete={onDelete} 
            />
          ))
        ) : (
          <p className="text-center text-gray-500 p-4">
            No devices found. Waiting for devices to come online...
          </p>
        )}
      </div>
    </DashboardCard>
  );
};