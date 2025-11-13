// next-app/components/StatCard.tsx
import React from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  unit: string;
}

export const StatCard: React.FC<StatCardProps> = ({ label, value, unit }) => {
  return (
    // Use `bg-background`, `border-border`, etc.
    <div className="bg-background p-4 rounded-md border border-border">
      <div className="text-sm text-text-secondary">{label}</div>
      <div className="text-2xl font-bold text-text-primary">
        {value} <span className="text-lg font-medium">{unit}</span>
      </div>
    </div>
  );
};