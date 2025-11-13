// next-app/components/GraphSettings.tsx
"use client";
import React from 'react';
import { AggregationControls, AggregationType } from './AggregationControls';

interface GraphSettingsProps {
  isSmoothed: boolean;
  onSmoothChange: (value: boolean) => void;
  aggregation: AggregationType;
  onAggregationChange: (value: AggregationType) => void;
}

export const GraphSettings: React.FC<GraphSettingsProps> = (props) => {
  return (
    <details className="relative">
      <summary className="cursor-pointer py-2 px-4 text-sm font-medium rounded-md bg-slate-100 text-slate-600 hover:bg-slate-200 list-none flex items-center gap-2">
        Graph Settings
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" /></svg>
      </summary>
      <div className="absolute right-0 mt-2 w-auto bg-white rounded-lg shadow-xl p-6 z-10 border">
        <div className="space-y-6">
          <AggregationControls selected={props.aggregation} onChange={props.onAggregationChange} />
          <div className="flex items-center justify-between pt-4 border-t">
            <label htmlFor="smoothing" className="text-sm font-medium text-gray-700">Smooth Lines</label>
            <div className="relative inline-block w-10 align-middle select-none">
              <input type="checkbox" id="smoothing" checked={props.isSmoothed} onChange={(e) => props.onSmoothChange(e.target.checked)} className="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer checked:right-0 right-4 checked:border-blue-600 border-gray-300" />
              <label htmlFor="smoothing" className={`toggle-label block overflow-hidden h-6 rounded-full cursor-pointer ${props.isSmoothed ? 'bg-blue-600' : 'bg-gray-300'}`}></label>
            </div>
          </div>
        </div>
      </div>
    </details>
  );
};