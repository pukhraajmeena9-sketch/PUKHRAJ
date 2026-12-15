import React from 'react';
import { WifiOff } from 'lucide-react';
import { Lang } from '../types/app';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  lang: Lang;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ lang }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-400 bg-amber-100 px-4 py-2 text-center text-xs font-semibold text-amber-950"
    >
      <span className="inline-flex items-center gap-1.5">
        <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-800" />
        <span>
          {lang === 'hi'
            ? 'ऑफ़लाइन मोड — लोकल डेटा सक्रिय है, नेटवर्क मिलने पर सिंक होगा।'
            : 'Offline mode — cached data is active and will sync when back online.'}
        </span>
      </span>
    </div>
  );
};
