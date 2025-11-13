// next-app/app/device/[deviceId]/page.tsx

"use client";

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import io, { Socket } from 'socket.io-client';
import axios from 'axios';
import { Line } from 'react-chartjs-2';
import {
    Chart as ChartJS, CategoryScale, LinearScale, PointElement,
    LineElement, Title, Tooltip, Legend, ChartData, ChartOptions,
    TimeScale, TimeSeriesScale
} from 'chart.js';
import 'chartjs-adapter-date-fns';

import { DashboardCard } from '../../../components/DashboardCard';
import { StatCard } from '../../../components/StatCard';
import { GraphSettings } from '../../../components/GraphSettings';
import { AggregationType } from '../../../components/AggregationControls';

// Register Chart.js components. This is crucial.
ChartJS.register(
    CategoryScale, LinearScale, PointElement, LineElement,
    Title, Tooltip, Legend, TimeScale, TimeSeriesScale
);

// --- Define Types ---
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

// --- Constants ---
const timeFrames = [
    { label: 'Last 10 Min', value: '10m' },
    { label: 'Last 1 Hour', value: '1h' },
    { label: 'Last 6 Hours', value: '6h' },
    { label: 'Last 24 Hours', value: '24h' },
    { label: 'Last Week', value: '168h' },
];
const MAX_LIVE_DATAPOINTS = 60;

// --- Chart Options Helper (same as fleet chart) ---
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
            x: {
                type: 'time',
                time: { unit: timeUnit, tooltipFormat: 'PPpp' },
                min: minTime,
                max: now,
            },
            y: { beginAtZero: false }
        }
    };
};

export default function DeviceDetailPage() {
    const params = useParams();
    const router = useRouter();
    const deviceId = params.deviceId as string;

    // --- State & Refs ---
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

    // --- Data Fetching and WebSocket Listeners ---
    useEffect(() => {
        const newSocket = io();
        setSocket(newSocket);
        
        const onConnect = () => setIsConnected(true);
        const onDisconnect = () => setIsConnected(false);
        const onNewTelemetry = (data: TelemetryData) => {
            // CRITICAL: Only process data for THIS specific device
            if (data.deviceId === deviceId) {
                setRealtimeData(data);
                
                const tempChart = tempChartRef.current;
                if (tempChart?.data.datasets[0] && data.temperature != null) {
                    const tempData = tempChart.data.datasets[0].data as TimeSeriesData[];
                    tempData.push({ x: data.timestamp * 1000, y: data.temperature });
                    if (tempData.length > MAX_LIVE_DATAPOINTS) tempData.shift();
                    tempChart.update('default');
                }

                const humidityChart = humidityChartRef.current;
                if (humidityChart?.data.datasets[0] && data.humidity != null) {
                    const humidityData = humidityChart.data.datasets[0].data as TimeSeriesData[];
                    humidityData.push({ x: data.timestamp * 1000, y: data.humidity });
                    if (humidityData.length > MAX_LIVE_DATAPOINTS) humidityData.shift();
                    humidityChart.update('default');
                }
            }
        };

        newSocket.on('connect', onConnect);
        newSocket.on('disconnect', onDisconnect);
        newSocket.on('new-telemetry', onNewTelemetry);

        // Cleanup function
        return () => {
            newSocket.off('connect', onConnect);
            newSocket.off('disconnect', onDisconnect);
            newSocket.off('new-telemetry', onNewTelemetry);
            newSocket.disconnect();
        };
    }, [deviceId]);

    // Effect for fetching historical data
    useEffect(() => {
        if (!deviceId) return; // Don't fetch if the deviceId isn't available yet
        const fetchData = async () => {
            setIsLoading(true);
            try {
                // CRITICAL: Fetch data ONLY for this device using a query parameter
                const res = await axios.get<HistoricalDataPoint[]>(`/api/history?range=${selectedTimeFrame}&deviceId=${deviceId}`);
                const data = res.data;
                const temp = data.filter(p => p.temperature != null).map(d => ({ x: new Date(d._time).getTime(), y: d.temperature! }));
                const humidity = data.filter(p => p.humidity != null).map(d => ({ x: new Date(d._time).getTime(), y: d.humidity! }));

                setTempChartData({ datasets: [{ label: 'Temperature (°C)', data: temp, borderColor: 'rgb(255, 99, 132)', tension: isSmoothed ? 0.4 : 0, pointRadius: temp.length < 50 ? 3 : 0, backgroundColor: 'rgba(255, 99, 132, 0.5)' }]});
                setHumidityChartData({ datasets: [{ label: 'Humidity (%)', data: humidity, borderColor: 'rgb(54, 162, 235)', tension: isSmoothed ? 0.4 : 0, pointRadius: humidity.length < 50 ? 3 : 0, backgroundColor: 'rgba(54, 162, 235, 0.5)' }]});
            } catch (err) { console.error(`Failed to fetch history for ${deviceId}:`, err); }
            setIsLoading(false);
        };
        fetchData();
    }, [deviceId, selectedTimeFrame, isSmoothed]);

    if (!deviceId) {
        return <p>Loading device...</p>; // Or a proper loading spinner component
    }

    return (
        <main className="bg-slate-100 min-h-screen p-6">
            <div className="max-w-7xl mx-auto space-y-6">
                <header>
                    <button onClick={() => router.push('/')} className="text-sm text-blue-600 hover:underline mb-4 inline-flex items-center gap-1">
                        &larr; Back to Fleet Overview
                    </button>
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between">
                        <h1 className="text-3xl font-bold text-gray-800">Device Dashboard: <span className="font-mono text-blue-600">{deviceId}</span></h1>
                        <div className="mt-4 md:mt-0 px-4 py-2 bg-white rounded-full shadow-sm flex items-center gap-2">
                            <div className={`h-3 w-3 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
                            <span className="text-sm font-medium text-gray-700">{isConnected ? 'Connected' : 'Connecting...'}</span>
                        </div>
                    </div>
                </header>

                <DashboardCard title="Real-time Status">
                    {realtimeData ? (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <StatCard label="Current Temperature" value={realtimeData.temperature ?? 'N/A'} unit="°C" />
                            <StatCard label="Current Humidity" value={realtimeData.humidity ?? 'N/A'} unit="%" />
                             <div className="bg-slate-50 p-4 rounded-md border flex flex-col justify-center">
                                <div className="text-sm text-gray-500">Last Update Received</div>
                                <div className="text-lg font-mono text-gray-800 mt-1">
                                    {new Date(realtimeData.timestamp * 1000).toLocaleTimeString()}
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="p-8 text-center text-gray-500 animate-pulse">Waiting for live data from this device...</div>
                    )}
                </DashboardCard>
                
                <DashboardCard title="History Controls">
                    <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-gray-500 mr-2">Time Range:</span>
                            {timeFrames.map(tf => (
                                <button key={tf.value} onClick={() => setTimeFrame(tf.value)} className={`py-1.5 px-3 text-sm rounded-md ${selectedTimeFrame === tf.value ? 'bg-blue-600 text-white shadow' : 'bg-slate-100 hover:bg-slate-200'}`}>{tf.label}</button>
                            ))}
                        </div>
                        <div className="flex items-center gap-3 border-t sm:border-t-0 sm:border-l pt-4 sm:pt-0 sm:pl-6">
                            <label htmlFor="smoothing" className="text-sm font-medium text-gray-700 cursor-pointer">Smooth Lines</label>
                            <div className="relative inline-block w-10 mr-2 align-middle select-none transition duration-200 ease-in">
                                <input type="checkbox" name="smoothing" id="smoothing" checked={isSmoothed} onChange={(e) => setSmoothed(e.target.checked)} 
                                    className="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer checked:right-0 right-4 checked:border-blue-600 border-gray-300"/>
                                <label htmlFor="smoothing" className={`toggle-label block overflow-hidden h-6 rounded-full cursor-pointer ${isSmoothed ? 'bg-blue-600' : 'bg-gray-300'}`}></label>
                            </div>
                        </div>
                    </div>
                </DashboardCard>

                <div className="space-y-6">
                    <DashboardCard title="Temperature History">
                        <div className="h-[350px]">
                            {isLoading ? 
                                <div className="h-full flex items-center justify-center text-gray-400">Loading temperature data...</div> : 
                                <Line ref={tempChartRef} data={tempChartData} options={getChartOptions(selectedTimeFrame)} />
                            }
                        </div>
                    </DashboardCard>
                    <DashboardCard title="Humidity History">
                        <div className="h-[350px]">
                            {isLoading ? 
                                <div className="h-full flex items-center justify-center text-gray-400">Loading humidity data...</div> : 
                                <Line ref={humidityChartRef} data={humidityChartData} options={getChartOptions(selectedTimeFrame)} />
                            }
                        </div>
                    </DashboardCard>
                </div>
            </div>
        </main>
    );
}