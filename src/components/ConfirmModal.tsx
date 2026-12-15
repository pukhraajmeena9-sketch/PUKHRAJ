import React from 'react';
import { ConfirmDialogState } from '../types/app';

interface ConfirmModalProps {
  dialog: ConfirmDialogState;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  dialog,
  onClose,
}) => {
  if (!dialog.isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-amber-300 bg-[#fffdf2] p-6 text-stone-900 shadow-2xl">
        <h3
          id="confirm-modal-title"
          className="text-lg font-bold text-stone-950"
        >
          {dialog.title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-stone-700">
          {dialog.description}
        </p>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-yellow-100 px-4 py-2 text-sm font-semibold text-stone-800 transition-colors hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 whitespace-nowrap shrink-0"
          >
            {dialog.cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              dialog.onConfirm();
              onClose();
            }}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 whitespace-nowrap shrink-0 ${
              dialog.variant === 'danger'
                ? 'bg-rose-600 text-white hover:bg-rose-700 focus-visible:outline-rose-600'
                : 'bg-amber-400 text-stone-950 hover:bg-amber-500 focus-visible:outline-amber-600'
            }`}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
