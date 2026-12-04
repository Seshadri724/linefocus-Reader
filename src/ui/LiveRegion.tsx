import React from 'react';

export interface LiveRegionProps {
  announcement: string;
}

export const LiveRegion: React.FC<LiveRegionProps> = ({ announcement }) => (
  <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
    {announcement}
  </div>
);
