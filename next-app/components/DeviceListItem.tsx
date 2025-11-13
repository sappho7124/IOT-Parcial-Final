// next-app/components/DeviceListItem.tsx
"use client";
import axios from 'axios';
import Link from 'next/link';

export interface Device {
  id: string;
  power: boolean;
  temp_on: boolean;
  humidity_on: boolean;
  lastSeen: number | null; // New property for the timestamp
}

interface DeviceListItemProps {
  device: Device;
  onStateChange: (deviceId: string, state: Partial<Device>) => void;
}

const sendCommand = async (deviceId: string, command: string, value: any) => {
  try {
    await axios.post('/api/command', { deviceId, command, value });
  } catch (error) {
    console.error("Failed to send command", error);
    alert("Failed to send command. Check server logs.");
  }
};

export const DeviceListItem: React.FC<DeviceListItemProps> = ({ device, onStateChange }) => {
  const handleToggle = (key: keyof Device, command: string) => {
    const newValue = !device[key];
    onStateChange(device.id, { [key]: newValue });
    sendCommand(device.id, command, newValue);
  };

  return (
    <div className="bg-white p-4 rounded-lg shadow-sm border flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 hover:shadow-md transition-shadow">
      <div className="flex-1">
        <Link href={`/device/${device.id}`} className="font-mono font-bold text-lg text-blue-600 hover:underline">
          {device.id}
        </Link>
        <p className="text-xs text-gray-500 mt-1">
          Last Data Received: 
          <span className="font-mono ml-1">
            {device.lastSeen ? new Date(device.lastSeen).toLocaleString() : 'Waiting for data...'}
          </span>
        </p>
      </div>
    <div className="flex flex-wrap justify-center items-center gap-4">
        <div className="flex items-center gap-2" title={!device.power ? 'Device must be powered on to send data' : ''}>
          <span className={`text-sm font-medium ${!device.power ? 'text-gray-400' : ''}`}>Temp</span>
          <button onClick={() => handleToggle('temp_on', 'set_temp')} className={`w-12 h-6 rounded-full transition-colors ${device.temp_on ? 'bg-green-500' : 'bg-gray-300'}`} disabled={!device.power}>
            <span className={`block w-4 h-4 m-1 rounded-full bg-white transform transition-transform ${device.temp_on ? 'translate-x-6' : ''}`} />
          </button>
        </div>
        <div className="flex items-center gap-2" title={!device.power ? 'Device must be powered on to send data' : ''}>
          <span className={`text-sm font-medium ${!device.power ? 'text-gray-400' : ''}`}>Humidity</span>
          <button onClick={() => handleToggle('humidity_on', 'set_humidity')} className={`w-12 h-6 rounded-full transition-colors ${device.humidity_on ? 'bg-green-500' : 'bg-gray-300'}`} disabled={!device.power}>
            <span className={`block w-4 h-4 m-1 rounded-full bg-white transform transition-transform ${device.humidity_on ? 'translate-x-6' : ''}`} />
          </button>
        </div>
        <div className="flex items-center gap-2 border-l pl-4">
          <span className="text-sm font-bold">Power</span>
          <button onClick={() => handleToggle('power', 'set_power')} className={`w-12 h-6 rounded-full transition-colors ${device.power ? 'bg-blue-600' : 'bg-gray-300'}`}>
            <span className={`block w-4 h-4 m-1 rounded-full bg-white transform transition-transform ${device.power ? 'translate-x-6' : ''}`} />
          </button>
        </div>
      </div>
    </div>
  );
};