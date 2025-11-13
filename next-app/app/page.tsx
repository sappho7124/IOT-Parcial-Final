// next-app/app/page.tsx

"use client";

import { useState, useEffect } from 'react';
import io, { Socket } from 'socket.io-client';
import { DeviceList } from '../components/DeviceList';
import { Device } from '../components/DeviceListItem';
import { FleetChart } from '../components/FleetChart';
import { usePersistentDeviceIds } from '../hooks/usePersistentDeviceIds';

// Types received from the WebSocket
interface TelemetryData {
    deviceId: string;
    timestamp: number;
    temperature?: number;
    humidity?: number;
}
interface DeviceState {
    deviceId: string;
    is_powered_on: boolean;
    is_temp_enabled: boolean;
    is_humidity_enabled: boolean;
}
interface LiveDataPoint {
    _time: string;
    temperature?: number;
    humidity?: number;
}

export default function Home() {
    const [socket, setSocket] = useState<Socket | null>(null);
    const { deviceIds, addDeviceId, removeDeviceId } = usePersistentDeviceIds();
    const [devices, setDevices] = useState<Device[]>([]);
    const [isConnected, setIsConnected] = useState(false);
    const [latestDataPoint, setLatestDataPoint] = useState<LiveDataPoint | null>(null);

    // Effect 1: Initialize the device list from persistent storage
    // This creates a placeholder for each device we remember.
    useEffect(() => {
        const initialDevices = deviceIds.map(id => ({
            id,
            power: false,
            temp_on: false,
            humidity_on: false,
            lastSeen: null,
        }));
        setDevices(initialDevices);
    }, [deviceIds]);

    // Effect 2: Manage WebSocket connection and listeners for state and telemetry
    useEffect(() => {
        const newSocket = io();
        setSocket(newSocket);

        const onConnect = () => setIsConnected(true);
        const onDisconnect = () => setIsConnected(false);

        // This event is fired by the server immediately upon connection
        // It provides the last known state of ALL devices.
        const onInitialStates = (initialStates: DeviceState[]) => {
            console.log("Received initial states from server:", initialStates);
            setDevices(prev => {
                const updatedDevices = [...prev];
                initialStates.forEach(state => {
                    const index = updatedDevices.findIndex(d => d.id === state.deviceId);
                    const newDeviceState = {
                        power: state.is_powered_on,
                        temp_on: state.is_temp_enabled,
                        humidity_on: state.is_humidity_enabled,
                    };
                    if (index > -1) {
                        // Update the existing device with its true state
                        updatedDevices[index] = { ...updatedDevices[index], ...newDeviceState };
                    } else {
                        // If the server knows about a device we don't, add it
                        addDeviceId(state.deviceId);
                        updatedDevices.push({ id: state.deviceId, ...newDeviceState, lastSeen: null });
                    }
                });
                return updatedDevices.sort((a,b) => a.id.localeCompare(b.id));
            });
        };

        const onNewTelemetry = (data: TelemetryData) => {
            setLatestDataPoint({
                _time: new Date(data.timestamp * 1000).toISOString(),
                temperature: data.temperature,
                humidity: data.humidity
            });
            setDevices(prev => {
                const deviceExists = prev.some(d => d.id === data.deviceId);
                if (deviceExists) {
                    // If we know the device, just update its last seen time
                    return prev.map(d => d.id === data.deviceId ? { ...d, lastSeen: data.timestamp * 1000 } : d);
                }
                // If telemetry arrives for a device we don't know, it must be new.
                // Add it to our persistent list and our state.
                addDeviceId(data.deviceId);
                return [...prev, {
                    id: data.deviceId,
                    power: true, // Assume default 'on' state until a state message corrects it
                    temp_on: true,
                    humidity_on: true,
                    lastSeen: data.timestamp * 1000
                }].sort((a, b) => a.id.localeCompare(b.id));
            });
        };

        const onStateUpdate = (state: DeviceState) => {
            setDevices(prev => {
                const deviceExists = prev.some(d => d.id === state.deviceId);
                if (deviceExists) {
                    // This is the source of truth for a device's state. Update it.
                    return prev.map(d =>
                        d.id === state.deviceId
                        ? { ...d, power: state.is_powered_on, temp_on: state.is_temp_enabled, humidity_on: state.is_humidity_enabled }
                        : d
                    );
                }
                // If a state message arrives for a brand new device, add it.
                addDeviceId(state.deviceId);
                return [...prev, {
                    id: state.deviceId,
                    power: state.is_powered_on,
                    temp_on: state.is_temp_enabled,
                    humidity_on: state.is_humidity_enabled,
                    lastSeen: null
                }].sort((a, b) => a.id.localeCompare(b.id));
            });
        };

        newSocket.on('connect', onConnect);
        newSocket.on('disconnect', onDisconnect);
        newSocket.on('initial-states', onInitialStates);
        newSocket.on('device-state-update', onStateUpdate);
        newSocket.on('new-telemetry', onNewTelemetry);

        return () => {
            newSocket.disconnect();
            newSocket.off('connect', onConnect);
            newSocket.off('disconnect', onDisconnect);
            newSocket.off('initial-states', onInitialStates);
            newSocket.off('device-state-update', onStateUpdate);
            newSocket.off('new-telemetry', onNewTelemetry);
        };
    }, [addDeviceId]);

    const handleDeleteDevice = (deviceId: string) => {
        if (window.confirm(`Are you sure you want to forget device ${deviceId}? This will remove it from your list.`)) {
            removeDeviceId(deviceId); // This will trigger the first useEffect to rebuild the list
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

                <DeviceList devices={devices} onDelete={handleDeleteDevice} />

                <FleetChart liveData={latestDataPoint} />
            </div>
        </main>
    );
}