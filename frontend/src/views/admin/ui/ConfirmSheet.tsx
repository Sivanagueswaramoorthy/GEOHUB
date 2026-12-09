import React from 'react';
import { BottomSheet } from './BottomSheet';

export interface ConfirmSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  affectedCount?: number;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  loading?: boolean;
}

export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  affectedCount,
  confirmLabel = 'Confirm Action',
  cancelLabel = 'Cancel',
  isDestructive = true,
  loading = false,
}) => {
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={title}>
      <div className="space-y-4 pt-1 pb-2">
        {affectedCount !== undefined && (
          <div
            className="p-3 rounded-xl flex items-center justify-between"
            style={{ backgroundColor: '#F6FBF7', border: '1px solid #DAF1DE' }}
          >
            <span className="text-xs font-bold text-[#051F20]">Affected Entities</span>
            <span
              className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full"
              style={{ backgroundColor: '#DAF1DE', color: '#163832', border: '1px solid #8EB69B' }}
            >
              {affectedCount} {affectedCount === 1 ? 'item' : 'items'}
            </span>
          </div>
        )}

        {description && (
          <p className="text-xs font-medium text-[#235347] leading-relaxed">{description}</p>
        )}

        <div className="grid grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 rounded-xl text-xs font-bold transition cursor-pointer"
            style={{
              minHeight: '44px',
              height: '44px',
              border: '1px solid #DAF1DE',
              backgroundColor: '#FFFFFF',
              color: '#235347',
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            disabled={loading}
            className="px-4 rounded-xl text-xs font-bold text-white transition shadow-sm cursor-pointer"
            style={{
              minHeight: '44px',
              height: '44px',
              backgroundColor: isDestructive ? '#D9534F' : '#163832',
              boxShadow: isDestructive
                ? '0 4px 12px rgba(217, 83, 79, 0.25)'
                : '0 4px 12px rgba(22, 56, 50, 0.22)',
            }}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};

export default ConfirmSheet;
