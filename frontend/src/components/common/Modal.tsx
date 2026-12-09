import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { acquireBodyScrollLock } from '../shared/PopupModal';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = '520px',
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const releaseScroll = acquireBodyScrollLock();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseScroll();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const node = (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-sheet"
        style={{ maxWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" />
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '18px', lineHeight: '24px', fontWeight: 700, color: '#051F20', fontFamily: 'var(--font-family)' }}>{title}</h3>
            {subtitle && (
              <p style={{ fontSize: '13px', lineHeight: '18px', color: '#235347', marginTop: '4px', fontFamily: 'var(--font-family)' }}>{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            className="geohub-popup-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={20} strokeWidth={1.75} />
          </button>
        </div>

        <div>{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' && document.body ? createPortal(node, document.body) : node;
};
