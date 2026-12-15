import React from 'react';
import { Download } from 'lucide-react';
import { Lang } from '../types/app';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  lang: Lang;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang }) => {
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();

  if (isInstalled || !canInstall) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      aria-label={lang === 'hi' ? 'ऐप इंस्टॉल करें' : 'Install App'}
      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 transition-colors hover:bg-emerald-200 whitespace-nowrap shrink-0 cursor-pointer"
    >
      <Download className="h-3.5 w-3.5 shrink-0" />
      <span>{lang === 'hi' ? 'ऐप इंस्टॉल करें' : 'Install App'}</span>
    </button>
  );
};
