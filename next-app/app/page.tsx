// next-app/app/page.tsx
"use client";

import { useState, useEffect } from 'react';
import io, { Socket } from 'socket.io-client';
import { DeviceList } from '../components/DeviceList';
import { Device } from '../components/DeviceListItem';
import { FleetChart } from '../components/FleetChart';
import { usePersistentDevices } from '../hooks/usePersistentDevices'; // Import our new hook

interface TelemetryData { deviceId: string; timestamp: number; temperature?: number; humidity?: number; }
interface LiveDataPoint { _time: string; temperature?: number; humidity?: number; }
interface DeviceState { deviceId: string; is_powered_on: boolean; is_temp_enabled: boolean; is_humidity_enabled: boolean; }

export default function Home() {
    const [socket, setSocket] = useState<Socket | null>(null);
    const { devices, setDevices } = usePersistentDevices(); // Use the persistence hook
    const [isConnected, setIsConnected] = useState(false);
    const [latestDataPoint, setLatestDataPoint] = useState<LiveDataPoint | null>(null);

    useEffect(() => {
        const newSocket = io();
        setSocket(newSocket);

        const onConnect = () => setIsConnected(true);
        const onDisconnect = () => setIsConnected(false);
        
        const onNewTelemetry = (data: TelemetryData) => {
            setLatestDataPoint({ _time: new Date(data.timestamp * 1000).toISOString(), temperature: data.temperature, humidity: data.humidity });
            setDevices(prev => {
                const deviceExists = prev.some(d => d.id === data.deviceId);
                if (deviceExists) {
                    return prev.map(d => d.id === data.deviceId ? { ...d, lastSeen: data.timestamp * 1000 } : d);
                }
                return [...prev, { id: data.deviceId, power: true, temp_on: true, humidity_on: true, lastSeen: data.timestamp * 1000 }].sort((a, b) => a.id.localeCompare(b.id));
            });
        };

        const onStateUpdate = (state: DeviceState) => {
            setDevices(prev => {
                return prev.map(d => d.id === state.deviceId ? { ...d, power: state.is_powered_on, temp_on: state.is_temp_enabled, humidity_on: state.is_humidity_enabled } : d);
            });
        };

        newSocket.on('connect', onConnect);
        newSocket.on('disconnect', onDisconnect);
        newSocket.on('new-telemetry', onNewTelemetry);
        newSocket.on('device-state-update', onStateUpdate);

        return () => {
            newSocket.disconnect();
            newSocket.off('connect', onConnect);
            newSocket.off('disconnect', onDisconnect);
            newSocket.off('new-telemetry', onNewTelemetry);
            newSocket.off('device-state-update', onStateUpdate);
        };
    }, [setDevices]);

    const handleDeviceStateChange = (deviceId: string, stateUpdate: Partial<Device>) => {
        setDevices(prev => prev.map(device => device.id === deviceId ? { ...device, ...stateUpdate } : device));
    };

    const handleDeleteDevice = (deviceId: string) => {
        if (window.confirm(`Are you sure you want to forget device ${deviceId}? This will remove it from the list.`)) {
            setDevices(prev => prev.filter(d => d.id !== deviceId));
        }
    };

    return (
        <main className="bg-slate-100 min-h-screen p-6">
            <div className="max-w-7xl mx-auto space-y-6">
                <header className="flex flex-col md:flex-row md:items-center md:justify-between">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-800">IoT Fleet Dashboard</h1>
                        <p className="text-gray-600 text-sm mt-1">System-wide overview and device management.</p>
                    </div>
                    <div className="mt-4 md:mt-0 px-4 py-2 bg-white rounded-full shadow-sm flex items-center gap-2">
                        <div className={`h-3 w-3 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'} animate-pulse`} />
                        <span className="text-sm font-medium text-gray-700">{isConnected ? 'System Online' : 'Connecting...'}</span>
                    </div>
                </header>

                <DeviceList devices={devices} onStateChange={handleDeviceStateChange} onDelete={handleDeleteDevice} />
                
                {/* Pass the live data stream as a prop */}
                <FleetChart liveData={latestDataPoint} />
            </div>
        </main>
    );
}