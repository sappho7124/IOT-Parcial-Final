// next-app/components/DeviceListItem.tsx
"use client";
import axios from 'axios';
import Link from 'next/link';

// This interface is now the single source of truth for a device's state
export interface Device {
  id: string;
  power: boolean;
  temp_on: boolean;
  humidity_on: boolean;
  lastSeen: number | null;
}

interface DeviceListItemProps {
  device: Device;
  onStateChange: (deviceId: string, state: Partial<Device>) => void;
  onDelete: (deviceId: string) => void; // New prop for the delete handler
}

const sendCommand = async (deviceId: string, command: string, value: any) => {
  try { await axios.post('/api/command', { deviceId, command, value }); }
  catch (error) { console.error("Failed to send command", error); }
};

export const DeviceListItem: React.FC<DeviceListItemProps> = ({ device, onStateChange, onDelete }) => {
  const handleToggle = (key: keyof Device, command: string) => {
    const newValue = !device[key];
    onStateChange(device.id, { [key]: newValue });
    sendCommand(device.id, command, newValue);
  };

  // --- STALE DEVICE LOGIC ---
  const isStale = device.lastSeen ? (Date.now() - device.lastSeen) > 3 * 60 * 1000 : true;

  return (
    <div className={`p-4 rounded-lg shadow-sm border flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 transition-all ${isStale ? 'bg-gray-50 opacity-60' : 'bg-white hover:shadow-md'}`}>
      <div className="flex-1">
        <Link href={`/device/${device.id}`} className={`font-mono font-bold text-lg ${isStale ? 'text-gray-500' : 'text-blue-600 hover:underline'}`}>
          {device.id} {isStale && <span className="text-xs font-sans italic">(Offline)</span>}
        </Link>
        <p className="text-xs text-gray-500 mt-1">
          Last Data Received: <span className="font-mono ml-1">{device.lastSeen ? new Date(device.lastSeen).toLocaleString() : 'Never'}</span>
        </p>
      </div>

      <div className="flex flex-wrap justify-center items-center gap-4">
        {/* ... Toggles remain the same, but now reflect the real state from the `device` prop ... */}
        <div className="flex items-center gap-2" title={!device.power ? 'Device must be powered on' : ''}>
            <span className={`text-sm font-medium ${!device.power ? 'text-gray-400' : ''}`}>Temp</span>
            <button onClick={() => handleToggle('temp_on', 'set_temp')} className={`w-12 h-6 rounded-full transition-colors ${device.temp_on ? 'bg-green-500' : 'bg-gray-300'}`} disabled={!device.power}>
                <span className={`block w-4 h-4 m-1 rounded-full bg-white transform transition-transform ${device.temp_on ? 'translate-x-6' : ''}`} />
            </button>
        </div>
        <div className="flex items-center gap-2" title={!device.power ? 'Device must be powered on' : ''}>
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

        {/* --- DELETE BUTTON --- */}
        <div className="border-l pl-4">
            <button onClick={() => onDelete(device.id)} title="Forget this device" className="text-gray-400 hover:text-red-500 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm4 0a1 1 0 012 0v6a1 1 0 11-2 0V8z" clipRule="evenodd" />
                </svg>
            </button>
        </div>
      </div>
    </div>
  );
};