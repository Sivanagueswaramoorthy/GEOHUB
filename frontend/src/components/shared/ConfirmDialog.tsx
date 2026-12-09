import React, { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { PillButton } from './PillButton';
import { PopupModal } from './PopupModal';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDanger?: boolean;
  variant?: 'danger' | 'default' | string;
  requireReason?: boolean;
  reasonPlaceholder?: string;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDanger = false,
  variant,
  requireReason = false,
  reasonPlaceholder = 'Please state the reason (mandatory)...',
}) => {
  const isDangerActive = isDanger || variant === 'danger';
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setReason('');
      setError(null);
    }
  }, [isOpen]);

  const handleConfirm = () => {
    if (requireReason && !reason.trim()) {
      setError('A reason is strictly required to proceed.');
      return;
    }
    setError(null);
    onClose();
    onConfirm(reason);
  };

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      layer="confirm"
      headerVariant="bare"
      showCloseButton={false}
      ariaLabel={title}
      footer={
        <div className="flex items-center justify-end gap-2.5 w-full">
          <PillButton variant="ghost" size="sm" onClick={onClose}>
            {cancelLabel}
          </PillButton>
          <PillButton
            variant={isDangerActive ? 'destructive' : 'primary'}
            size="sm"
            onClick={handleConfirm}
          >
            {confirmLabel}
          </PillButton>
        </div>
      }
    >
      <div className="flex items-center gap-3">
        <div
          className="flex items-center justify-center shrink-0"
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '9999px',
            backgroundColor: isDangerActive ? 'rgba(217, 83, 79, 0.12)' : '#DAF1DE',
            color: isDangerActive ? '#D9534F' : '#163832',
            border: isDangerActive ? '1px solid rgba(217, 83, 79, 0.35)' : '1px solid #8EB69B',
          }}
        >
          <AlertTriangle size={18} strokeWidth={2.2} />
        </div>
        <h3
          style={{
            margin: 0,
            fontSize: '16px',
            lineHeight: '22px',
            fontWeight: 700,
            color: '#051F20',
          }}
        >
          {title}
        </h3>
      </div>

      <p
        style={{
          margin: 0,
          fontSize: '13px',
          lineHeight: '20px',
          fontWeight: 500,
          color: '#235347',
        }}
      >
        {message}
      </p>

      {requireReason && (
        <div className="flex flex-col gap-1.5">
          <textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            placeholder={reasonPlaceholder}
            rows={3}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '16px',
              border: '1px solid #DAF1DE',
              backgroundColor: '#F6FBF7',
              fontSize: '13px',
              lineHeight: '18px',
              color: '#051F20',
              fontWeight: 500,
              resize: 'none',
              outline: 'none',
            }}
          />
          {error && (
            <span style={{ fontSize: '12px', lineHeight: '16px', fontWeight: 600, color: '#D9534F' }}>
              {error}
            </span>
          )}
        </div>
      )}
    </PopupModal>
  );
};

export default ConfirmDialog;
