// next-app/components/AggregationControls.tsx
"use client";
import React from 'react';

export type AggregationType = 'avg' | 'min' | 'max';
const aggregationOptions: { label: string; value: AggregationType }[] = [
  { label: 'Average', value: 'avg' },
  { label: 'Minimum', value: 'min' },
  { label: 'Maximum', value: 'max' },
];

interface AggregationControlsProps {
  selected: AggregationType;
  onChange: (value: AggregationType) => void;
}

export const AggregationControls: React.FC<AggregationControlsProps> = ({ selected, onChange }) => {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-medium text-gray-500 mr-2">Aggregate by:</span>
      <div className="flex items-center bg-slate-100 rounded-lg p-1">
        {aggregationOptions.map(option => (
          <button
            key={option.value}
            onClick={() => onChange(option.value)}
            className={`py-1.5 px-3 text-sm font-medium rounded-md transition-all ${
              selected === option.value
                ? 'bg-white text-blue-600 shadow-sm'
                : 'bg-transparent text-slate-600 hover:bg-white hover:text-blue-600'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
};