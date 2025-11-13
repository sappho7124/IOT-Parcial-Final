// /app/device/[deviceId]/page.tsx

"use client";

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import io, { Socket } from 'socket.io-client';
import axios from 'axios';
import { Line } from 'react-chartjs-2';
import {
    Chart as ChartJS, CategoryScale, LinearScale, PointElement,
    LineElement, Title, Tooltip, Legend, ChartData, ChartOptions, TimeScale, TimeSeriesScale
} from 'chart.js';
import 'chartjs-adapter-date-fns';

import { DashboardCard } from '../../../components/DashboardCard';

// We must register all the components we are using from Chart.js
ChartJS.register(
    CategoryScale, LinearScale, PointElement, LineElement, 
    Title, Tooltip, Legend, TimeScale, TimeSeriesScale
);

// --- Types & Constants ---
interface DeviceState {
    deviceId: string;
    is_powered_on: boolean;
    is_temp_enabled: boolean;
    is_humidity_enabled: boolean;
}
interface TelemetryData {
    deviceId: string;
    timestamp: number;
    temperature?: number;
    humidity?: number;
}
interface HistoricalDataPoint {
    _time: string;
    temperature?: number;
    humidity?: number;
}
type TimeSeriesData = { x: number; y: number };
type ChartTimeUnit = 'minute' | 'hour' | 'day';

const timeFrames = [
    { label: 'Last 10 Min', value: '10m' },
    { label: 'Last 1 Hour', value: '1h' },
    { label: 'Last 6 Hours', value: '6h' },
    { label: 'Last 24 Hours', value: '24h' },
    { label: 'Last Week', value: '168h' },
];
const MAX_LIVE_DATAPOINTS = 60;

const TEMP_HIGH_THRESHOLD = 28.0;
const TEMP_LOW_THRESHOLD = 20.0;
const HUMIDITY_HIGH_THRESHOLD = 80.0;
const HUMIDITY_LOW_THRESHOLD = 40.0;

// Chart Options Helper
const getChartOptions = (timeFrameValue: string): ChartOptions<'line'> => {
    const now = Date.now();
    let minTime: number;
    const value = parseInt(timeFrameValue.slice(0, -1));
    const unit = timeFrameValue.slice(-1);

    if (unit === 'm') minTime = now - value * 60 * 1000;
    else if (unit === 'h') minTime = now - value * 60 * 60 * 1000;
    else minTime = now - 60 * 60 * 1000;

    let timeUnit: ChartTimeUnit;
    if (unit === 'm' || (unit === 'h' && value <= 1)) timeUnit = 'minute';
    else if (unit === 'h' && value <= 24) timeUnit = 'hour';
    else timeUnit = 'day';

    return {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
            x: { type: 'time', time: { unit: timeUnit, tooltipFormat: 'PPpp' }, min: minTime, max: now },
            y: { beginAtZero: false }
        }
    };
};

// DeviceStatCard Component with Disabled State
interface DeviceStatCardProps {
    label: string;
    value: number | string;
    unit: string;
    isEnabled: boolean;
    onToggle: () => void;
    isDisabled: boolean;
    threshold?: { high: number; low: number };
}
const DeviceStatCard: React.FC<DeviceStatCardProps> = ({ label, value, unit, isEnabled, onToggle, isDisabled, threshold }) => {
    let bgColor = 'bg-slate-100';
    if (isEnabled && typeof value === 'number' && threshold) {
        if (value > threshold.high || value < threshold.low) bgColor = 'bg-red-100 border-red-300';
        else bgColor = 'bg-green-100 border-green-300';
    }
    return (
        <div className={`p-4 rounded-lg border flex items-center justify-between ${bgColor} transition-colors ${isDisabled ? 'opacity-50' : ''}`}>
            <div>
                <div className="text-sm text-gray-500">{label}</div>
                <div className="text-2xl font-bold text-gray-800">
                    {isEnabled ? `${value} ${unit}` : <span className="text-gray-400">Disabled</span>}
                </div>
            </div>
            <div className="relative inline-block w-10 align-middle select-none">
                <input type="checkbox" checked={isEnabled} onChange={onToggle} disabled={isDisabled} className="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer disabled:cursor-not-allowed checked:right-0 right-4 checked:border-green-500 border-gray-300"/>
                <label onClick={!isDisabled ? onToggle : undefined} className={`toggle-label block overflow-hidden h-6 rounded-full ${isDisabled ? 'bg-gray-200 cursor-not-allowed' : 'cursor-pointer'} ${isEnabled ? 'bg-green-500' : 'bg-gray-300'}`}></label>
            </div>
        </div>
    );
};


export default function DeviceDetailPage() {
    const params = useParams();
    const router = useRouter();
    const deviceId = params.deviceId as string;

    const [deviceState, setDeviceState] = useState<DeviceState | null>(null);
    const [socket, setSocket] = useState<Socket | null>(null);
    const [realtimeData, setRealtimeData] = useState<TelemetryData | null>(null);
    const [tempChartData, setTempChartData] = useState<ChartData<'line'>>({ datasets: [] });
    const [humidityChartData, setHumidityChartData] = useState<ChartData<'line'>>({ datasets: [] });
    const [isConnected, setIsConnected] = useState(false);
    const [selectedTimeFrame, setTimeFrame] = useState('1h');
    const [isLoading, setIsLoading] = useState(true);
    const [isSmoothed, setSmoothed] = useState(true);
    
    const tempChartRef = useRef<ChartJS<'line'>>(null);
    const humidityChartRef = useRef<ChartJS<'line'>>(null);

    const sendCommand = async (command: string, value: any) => {
        try { await axios.post('/api/command', { deviceId, command, value }); }
        catch (error) { console.error("Failed to send command", error); }
    };

    const handleToggle = (key: keyof DeviceState, command: string) => {
        if (!deviceState) return;
        const newValue = !deviceState[key];
        // Only send the command. The UI will update when the 'device-state-update' event is received.
        sendCommand(command, newValue);
    };

    // WebSocket and Data Fetching Effects
    useEffect(() => {
        if (!deviceId) return;

        const newSocket = io();
        setSocket(newSocket);
        
        const onConnect = () => {
            setIsConnected(true);
            console.log(`Requesting state for ${deviceId}...`);
            newSocket.emit('request-device-state', deviceId);
        };
        const onDisconnect = () => setIsConnected(false);
        const onNewTelemetry = (data: TelemetryData) => {
            if (data.deviceId === deviceId) {
                setRealtimeData(data);
                
                const tempChart = tempChartRef.current;
                if (tempChart?.data.datasets[0] && data.temperature != null) {
                    (tempChart.data.datasets[0].data as TimeSeriesData[]).push({ x: data.timestamp * 1000, y: data.temperature });
                    if (tempChart.data.datasets[0].data.length > MAX_LIVE_DATAPOINTS) tempChart.data.datasets[0].data.shift();
                    tempChart.update('default');
                }
                const humidityChart = humidityChartRef.current;
                if (humidityChart?.data.datasets[0] && data.humidity != null) {
                    (humidityChart.data.datasets[0].data as TimeSeriesData[]).push({ x: data.timestamp * 1000, y: data.humidity });
                    if (humidityChart.data.datasets[0].data.length > MAX_LIVE_DATAPOINTS) humidityChart.data.datasets[0].data.shift();
                    humidityChart.update('default');
                }
            }
        };
        const onStateUpdate = (state: DeviceState) => {
            if (state.deviceId === deviceId) {
                setDeviceState(state);
            }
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
    }, [deviceId]);

    useEffect(() => {
        if (!deviceId) return;
        const fetchData = async () => {
            setIsLoading(true);
            try {
                const res = await axios.get<HistoricalDataPoint[]>(`/api/history?range=${selectedTimeFrame}&deviceId=${deviceId}`);
                const data = res.data;
                const temp = data.filter(p => p.temperature != null).map(d => ({ x: new Date(d._time).getTime(), y: d.temperature! }));
                const humidity = data.filter(p => p.humidity != null).map(d => ({ x: new Date(d._time).getTime(), y: d.humidity! }));

                setTempChartData({ datasets: [{ label: 'Temperature (°C)', data: temp, borderColor: 'rgb(255, 99, 132)', tension: isSmoothed ? 0.4 : 0, pointRadius: temp.length < 50 ? 3 : 0, backgroundColor: 'rgba(255, 99, 132, 0.5)' }]});
                setHumidityChartData({ datasets: [{ label: 'Humidity (%)', data: humidity, borderColor: 'rgb(54, 162, 235)', tension: isSmoothed ? 0.4 : 0, pointRadius: humidity.length < 50 ? 3 : 0, backgroundColor: 'rgba(54, 162, 235, 0.5)' }]});
            } catch (err) { console.error(err); }
            setIsLoading(false);
        };
        fetchData();
    }, [deviceId, selectedTimeFrame, isSmoothed]);

    return (
        <main className="bg-slate-100 min-h-screen p-6">
            <div className="max-w-7xl mx-auto space-y-6">
                <header>
                    <button onClick={() => router.push('/')} className="text-sm text-blue-600 hover:underline mb-4">&larr; Back to Fleet Overview</button>
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between">
                        <h1 className="text-3xl font-bold text-gray-800">Device Dashboard: <span className="font-mono text-blue-600">{deviceId}</span></h1>
                        <div className="flex items-center gap-4 mt-4 md:mt-0">
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-bold">Device Power</span>
                                <button onClick={() => handleToggle('is_powered_on', 'set_power')} disabled={!deviceState} className={`w-12 h-6 rounded-full transition-colors ${deviceState?.is_powered_on ? 'bg-blue-600' : 'bg-gray-300'}`}>
                                    <span className={`block w-4 h-4 m-1 rounded-full bg-white transform transition-transform ${deviceState?.is_powered_on ? 'translate-x-6' : ''}`} />
                                </button>
                            </div>
                            <div className="px-4 py-2 bg-white rounded-full shadow-sm flex items-center gap-2">
                                <div className={`h-3 w-3 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
                                <span className="text-sm font-medium text-gray-700">{isConnected ? 'Connected' : 'Connecting...'}</span>
                            </div>
                        </div>
                    </div>
                </header>

                <DashboardCard title="Real-time Metrics">
                    {!deviceState ? (
                         <div className="text-center p-8 text-gray-500 animate-pulse">Waiting for device state...</div>
                    ) : deviceState.is_powered_on ? (
                        <div className="space-y-4">
                            <DeviceStatCard 
                                label="Temperature" 
                                value={realtimeData?.temperature ?? '...'}
                                unit="°C"
                                isEnabled={deviceState.is_temp_enabled}
                                onToggle={() => handleToggle('is_temp_enabled', 'set_temp')}
                                isDisabled={!deviceState}
                                threshold={{ high: TEMP_HIGH_THRESHOLD, low: TEMP_LOW_THRESHOLD }}
                            />
                            <DeviceStatCard 
                                label="Humidity" 
                                value={realtimeData?.humidity ?? '...'}
                                unit="%"
                                isEnabled={deviceState.is_humidity_enabled}
                                onToggle={() => handleToggle('is_humidity_enabled', 'set_humidity')}
                                isDisabled={!deviceState}
                                threshold={{ high: HUMIDITY_HIGH_THRESHOLD, low: HUMIDITY_LOW_THRESHOLD }}
                            />
                        </div>
                    ) : (
                        <div className="text-center p-8 text-gray-500">
                            <p className="font-semibold text-lg">Device is Powered Off</p>
                            <p className="text-sm mt-1">No telemetry is being sent. Turn the device on to see live data.</p>
                        </div>
                    )}
                </DashboardCard>
                
                <DashboardCard title="History Controls">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center justify-center gap-2">
                            {timeFrames.map(tf => (
                                <button key={tf.value} onClick={() => setTimeFrame(tf.value)} className={`py-2 px-4 text-sm font-medium rounded-md transition-colors ${selectedTimeFrame === tf.value ? 'bg-blue-600 text-white shadow-sm' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>{tf.label}</button>
                            ))}
                        </div>
                        <div className="flex items-center gap-2">
                            <input type="checkbox" id="smoothing" checked={isSmoothed} onChange={(e) => setSmoothed(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                            <label htmlFor="smoothing" className="text-sm font-medium text-gray-700">Smooth Graph</label>
                        </div>
                    </div>
                </DashboardCard>

                <div className="space-y-6">
                    <DashboardCard title="Temperature History">
                        <div className="h-[350px]">
                            {isLoading ? <div className="h-full flex items-center justify-center text-gray-400">Loading temperature data...</div> : <Line ref={tempChartRef} data={tempChartData} options={getChartOptions(selectedTimeFrame)} />}
                        </div>
                    </DashboardCard>
                    <DashboardCard title="Humidity History">
                        <div className="h-[350px]">
                            {isLoading ? <div className="h-full flex items-center justify-center text-gray-400">Loading humidity data...</div> : <Line ref={humidityChartRef} data={humidityChartData} options={getChartOptions(selectedTimeFrame)} />}
                        </div>
                    </DashboardCard>
                </div>
            </div>
        </main>
    );
}