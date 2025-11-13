// next-app/app/page.tsx

"use client";

import { useState, useEffect } from 'react';
import io, { Socket } from 'socket.io-client';
import { DeviceList } from '../components/DeviceList';
import { Device } from '../components/DeviceListItem';
import { FleetChart } from '../components/FleetChart';

// We need the full telemetry data to pass down
interface TelemetryData {
    deviceId: string;
    timestamp: number;
    temperature?: number;
    humidity?: number;
}
// This matches the HistoricalDataPoint type for the buffer
interface LiveDataPoint {
    _time: string;
    temperature?: number;
    humidity?: number;
}

export default function Home() {
    const [socket, setSocket] = useState<Socket | null>(null);
    const [devices, setDevices] = useState<Device[]>([]);
    const [isConnected, setIsConnected] = useState(false);
    // New state to hold the most recent data point
    const [latestDataPoint, setLatestDataPoint] = useState<LiveDataPoint | null>(null);

    // Effect for Socket connection and device discovery/timestamp updates
    useEffect(() => {
        const newSocket = io();
        setSocket(newSocket);

        const onConnect = () => setIsConnected(true);
        const onDisconnect = () => setIsConnected(false);
        const onNewTelemetry = (data: TelemetryData) => {
            // Update the live data point to pass to the chart component
            setLatestDataPoint({
                _time: new Date(data.timestamp * 1000).toISOString(),
                temperature: data.temperature,
                humidity: data.humidity
            });

            setDevices(prevDevices => {
                const deviceExists = prevDevices.some(d => d.id === data.deviceId);
                if (deviceExists) {
                    return prevDevices.map(d => 
                        d.id === data.deviceId ? { ...d, lastSeen: data.timestamp * 1000 } : d
                    );
                } else {
                    return [...prevDevices, {
                        id: data.deviceId,
                        power: true,
                        temp_on: true,
                        humidity_on: true,
                        lastSeen: data.timestamp * 1000,
                    }].sort((a, b) => a.id.localeCompare(b.id));
                }
            });
        };

        newSocket.on('connect', onConnect);
        newSocket.on('disconnect', onDisconnect);
        newSocket.on('new-telemetry', onNewTelemetry);

        return () => {
            newSocket.off('connect', onConnect);
            newSocket.off('disconnect', onDisconnect);
            newSocket.off('new-telemetry', onNewTelemetry);
            newSocket.disconnect();
        };
    }, []);

    const handleDeviceStateChange = (deviceId: string, stateUpdate: Partial<Device>) => {
        setDevices(prev =>
            prev.map(device =>
                device.id === deviceId ? { ...device, ...stateUpdate } : device
            )
        );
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

                <DeviceList devices={devices} onStateChange={handleDeviceStateChange} />
                
                {/* Pass the live data stream as a prop */}
                <FleetChart liveData={latestDataPoint} />

            </div>
        </main>
    );
}