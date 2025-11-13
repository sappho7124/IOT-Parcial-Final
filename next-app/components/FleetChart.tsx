// next-app/components/FleetChart.tsx

"use client";
import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { Line } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, ChartData, ChartOptions, TimeScale, TimeSeriesScale } from 'chart.js';
import 'chartjs-adapter-date-fns';
import { startOfMinute, startOfHour, startOfDay } from 'date-fns';

import { AggregationType } from './AggregationControls';
import { GraphSettings } from './GraphSettings';
import { DashboardCard } from './DashboardCard';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, TimeScale, TimeSeriesScale);

// --- Types ---
interface HistoricalDataPoint { _time: string; temperature?: number; humidity?: number; }
type TimeSeriesData = { x: number; y: number };
type ChartTimeUnit = 'minute' | 'hour' | 'day';

// --- Constants ---
const timeFrames = [
    { label: 'Last 10 Min', value: '10m', bucket: 'minute' },
    { label: 'Last 1 Hour', value: '1h', bucket: 'minute' },
    { label: 'Last 6 Hours', value: '6h', bucket: 'hour' },
    { label: 'Last 24 Hours', value: '24h', bucket: 'hour' },
    { label: 'Last Week', value: '168h', bucket: 'day' },
];

// --- CORE AGGREGATION FUNCTION (Updated) ---
// This function now handles all timeframes consistently.
const aggregateAllDevices = (
    data: HistoricalDataPoint[], 
    bucketType: 'minute' | 'hour' | 'day', 
    aggType: AggregationType
): { temp: TimeSeriesData[], humidity: TimeSeriesData[] } => {
    const groupedData: { [key: number]: { temps: number[], hums: number[] } } = {};
    
    const getBucket = (time: Date) => {
        if (bucketType === 'minute') return startOfMinute(time).getTime();
        if (bucketType === 'hour') return startOfHour(time).getTime();
        if (bucketType === 'day') return startOfDay(time).getTime();
        return time.getTime();
    };

    for (const p of data) {
        if (p.temperature == null && p.humidity == null) continue;
        const ts = getBucket(new Date(p._time));
        if (!groupedData[ts]) groupedData[ts] = { temps: [], hums: [] };
        if (p.temperature != null) groupedData[ts].temps.push(p.temperature);
        if (p.humidity != null) groupedData[ts].hums.push(p.humidity);
    }
    
    const aggTemp: TimeSeriesData[] = [];
    const aggHum: TimeSeriesData[] = [];

    for (const tsStr in groupedData) {
        const group = groupedData[tsStr];
        const calc = (arr: number[]) => {
            if (arr.length === 0) return null;
            switch (aggType) {
                case 'min': return Math.min(...arr);
                case 'max': return Math.max(...arr);
                default: return arr.reduce((a, b) => a + b, 0) / arr.length;
            }
        };
        const tempVal = calc(group.temps);
        const humVal = calc(group.hums);
        if (tempVal != null) aggTemp.push({ x: Number(tsStr), y: parseFloat(tempVal.toFixed(2)) });
        if (humVal != null) aggHum.push({ x: Number(tsStr), y: parseFloat(humVal.toFixed(2)) });
    }
    return { temp: aggTemp.sort((a,b)=>a.x-b.x), humidity: aggHum.sort((a,b)=>a.x-b.x) };
};

// --- Chart Options Helper ---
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

interface FleetChartProps {
    // We pass the live data stream from the main page to this component
    liveData: HistoricalDataPoint | null;
}

export const FleetChart: React.FC<FleetChartProps> = ({ liveData }) => {
    const [tempChartData, setTempChartData] = useState<ChartData<'line'>>({ datasets: [] });
    const [humidityChartData, setHumidityChartData] = useState<ChartData<'line'>>({ datasets: [] });
    const [isLoading, setIsLoading] = useState(true);
    const [selectedTimeFrame, setTimeFrame] = useState('1h');
    const [isSmoothed, setSmoothed] = useState(true);
    const [aggregation, setAggregation] = useState<AggregationType>('avg');

    // Refs for the new delayed update logic
    const liveDataBuffer = useRef<HistoricalDataPoint[]>([]);
    const lastUpdateTime = useRef<number>(0);

    // Effect 1: Fetch initial historical data
    useEffect(() => {
        const activeTimeFrame = timeFrames.find(tf => tf.value === selectedTimeFrame) || timeFrames[1];
        const fetchData = async () => {
            setIsLoading(true);
            try {
                const res = await axios.get<HistoricalDataPoint[]>(`/api/history?range=${activeTimeFrame.value}`);
                const { temp, humidity } = aggregateAllDevices(res.data, activeTimeFrame.bucket as any, aggregation);
                
                // Initialize last update time to the latest historical point
                if (res.data.length > 0) {
                    lastUpdateTime.current = startOfMinute(new Date(res.data[res.data.length - 1]._time)).getTime();
                }

                setTempChartData({ datasets: [{ label: 'Fleet Temperature (°C)', data: temp, borderColor: 'rgb(255, 99, 132)', tension: isSmoothed ? 0.4 : 0, pointRadius: temp.length < 50 ? 3 : 0, backgroundColor: 'rgba(255, 99, 132, 0.5)' }]});
                setHumidityChartData({ datasets: [{ label: 'Fleet Humidity (%)', data: humidity, borderColor: 'rgb(54, 162, 235)', tension: isSmoothed ? 0.4 : 0, pointRadius: humidity.length < 50 ? 3 : 0, backgroundColor: 'rgba(54, 162, 235, 0.5)' }]});
            } catch (err) { console.error("Failed to fetch fleet data:", err); }
            setIsLoading(false);
        };
        fetchData();
    }, [selectedTimeFrame, isSmoothed, aggregation]);

    // Effect 2: Buffer incoming live data
    useEffect(() => {
        if (liveData) {
            liveDataBuffer.current.push(liveData);
        }
    }, [liveData]);

    // Effect 3: The processing timer for delayed updates
    useEffect(() => {
        const interval = setInterval(() => {
            const now = new Date();
            const currentMinuteBucket = startOfMinute(now).getTime();

            // Check if the minute has "rolled over" and there's data to process
            if (currentMinuteBucket > lastUpdateTime.current && liveDataBuffer.current.length > 0) {
                const activeTimeFrame = timeFrames.find(tf => tf.value === selectedTimeFrame) || timeFrames[1];
                const bucketToProcess = lastUpdateTime.current; // Process the last completed bucket
                
                // Get all data from the buffer that belongs to the completed bucket
                const dataForBucket = liveDataBuffer.current.filter(d => startOfMinute(new Date(d._time)).getTime() === bucketToProcess);
                
                if (dataForBucket.length > 0) {
                    const { temp, humidity } = aggregateAllDevices(dataForBucket, activeTimeFrame.bucket as any, aggregation);

                    // Update charts by appending the new single point
                    if (temp.length > 0) {
                        setTempChartData(prev => ({
                            ...prev,
                            datasets: prev.datasets.map(ds => ({ ...ds, data: [...(ds.data as TimeSeriesData[]), ...temp] }))
                        }));
                    }
                    if (humidity.length > 0) {
                        setHumidityChartData(prev => ({
                            ...prev,
                            datasets: prev.datasets.map(ds => ({ ...ds, data: [...(ds.data as TimeSeriesData[]), ...humidity] }))
                        }));
                    }
                }
                
                // Clean the buffer and update the last process time
                liveDataBuffer.current = liveDataBuffer.current.filter(d => startOfMinute(new Date(d._time)).getTime() > bucketToProcess);
                lastUpdateTime.current = currentMinuteBucket;
            }
        }, 5000); // Check every 5 seconds

        return () => clearInterval(interval);
    }, [selectedTimeFrame, aggregation]); // Rerun if these change to adapt logic

    return (
        <div className="space-y-6">
            <DashboardCard title="System Metrics Controls">
                <div className="flex flex-col sm:flex-row justify-between items-center mb-4 gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                        {timeFrames.map(tf => <button key={tf.value} onClick={() => setTimeFrame(tf.value)} className={`py-1.5 px-3 text-sm rounded-md ${selectedTimeFrame === tf.value ? 'bg-blue-600 text-white shadow' : 'bg-slate-100 hover:bg-slate-200'}`}>{tf.label}</button>)}
                    </div>
                    <GraphSettings isSmoothed={isSmoothed} onSmoothChange={setSmoothed} aggregation={aggregation} onAggregationChange={setAggregation} />
                </div>
            </DashboardCard>

            <DashboardCard title="Aggregated Fleet Temperature">
                <div className="h-[350px]">
                    {isLoading ? <div className="h-full flex items-center justify-center text-gray-400">Loading fleet data...</div> : <Line data={tempChartData} options={getChartOptions(selectedTimeFrame)} />}
                </div>
            </DashboardCard>

            <DashboardCard title="Aggregated Fleet Humidity">
                <div className="h-[350px]">
                    {isLoading ? <div className="h-full flex items-center justify-center text-gray-400">Loading fleet data...</div> : <Line data={humidityChartData} options={getChartOptions(selectedTimeFrame)} />}
                </div>
            </DashboardCard>
        </div>
    );
};