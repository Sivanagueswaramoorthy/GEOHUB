import React, { useState } from 'react';
import { BottomSheet } from '../ui/BottomSheet';

export interface PurgeConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmPurge: () => void;
  loading?: boolean;
}

export const PurgeConfirmModal: React.FC<PurgeConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirmPurge,
  loading = false,
}) => {
  const [confirmText, setConfirmText] = useState('');

  const isPurgeEnabled = confirmText.trim().toUpperCase() === 'PURGE';

  const handlePurge = () => {
    if (!isPurgeEnabled) return;
    onConfirmPurge();
    setConfirmText('');
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Purge & Clean Slate Wipe">
      <div className="space-y-4 py-1">
        <div
          className="p-3.5 rounded-2xl text-xs leading-relaxed"
          style={{
            backgroundColor: 'rgba(217, 83, 79, 0.12)',
            border: '1px solid rgba(217, 83, 79, 0.35)',
            color: '#051F20',
          }}
        >
          <span className="font-bold" style={{ color: '#D9534F' }}>Irreversible Factory Reset:</span> This operation wipes all
          transient events, attendance records, tasks, and audit logs across the distributed database,
          resetting the system to baseline governance.
        </div>

        <div>
          <label className="block text-xs font-bold text-[#051F20] mb-1.5">
            Type{' '}
            <span
              className="font-mono px-1.5 py-0.5 rounded"
              style={{ color: '#D9534F', backgroundColor: 'rgba(217, 83, 79, 0.12)' }}
            >
              PURGE
            </span>{' '}
            to confirm:
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Type PURGE"
            className="w-full h-11 px-3.5 bg-[#F6FBF7] border border-[#DAF1DE] rounded-xl text-sm font-mono font-bold uppercase"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 rounded-xl border border-[#DAF1DE] bg-white text-xs font-bold text-[#051F20] transition cursor-pointer"
            style={{ minHeight: '44px', height: '44px' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handlePurge}
            disabled={!isPurgeEnabled || loading}
            className="px-4 rounded-xl text-xs font-bold text-white transition cursor-pointer"
            style={{
              minHeight: '44px',
              height: '44px',
              backgroundColor: '#D9534F',
              opacity: !isPurgeEnabled || loading ? 0.45 : 1,
              cursor: !isPurgeEnabled || loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? 'Wiping DB...' : 'Purge All Records'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};

export default PurgeConfirmModal;

