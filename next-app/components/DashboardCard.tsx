// next-app/components/DashboardCard.tsx

import React from 'react';

// Define the props the component will accept using a TypeScript interface
interface DashboardCardProps {
  // The title to be displayed at the top of the card
  title: string;
  
  // 'children' is a special prop in React that allows you to pass other
  // components or JSX directly inside this component's tags.
  children: React.ReactNode;
}

/**
 * A reusable container component for displaying sections of the dashboard.
 * Provides a consistent style with a title and a content area.
 */
export const DashboardCard: React.FC<DashboardCardProps> = ({ title, children }) => {
  return (
    // Main container with Tailwind CSS classes for styling
    <div className="bg-white rounded-lg shadow-md p-6">
      
      {/* Title section */}
      <h2 className="text-xl font-semibold text-gray-700 mb-4">
        {title}
      </h2>
      
      {/* Content section where the children will be rendered */}
      <div>
        {children}
      </div>
      
    </div>
  );
};