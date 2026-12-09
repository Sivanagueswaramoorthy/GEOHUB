import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { acquireBodyScrollLock } from '../../../components/shared/PopupModal';

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxHeight?: string;
  showHandle?: boolean;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxHeight = '88vh',
  showHandle = true,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const releaseScroll = acquireBodyScrollLock();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseScroll();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sheetNode = (
    <div
      className="geohub-sheet-backdrop select-none"
      data-desktop-centered="true"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      {/* Sheet Container */}
      <div
        ref={sheetRef}
        className="geohub-sheet-panel"
        style={{
          maxHeight,
          paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle on Mobile */}
        {showHandle && (
          <div className="geohub-sheet-handle-row cursor-pointer" onClick={onClose}>
            <div className="geohub-sheet-handle" />
          </div>
        )}

        {/* Optional Header */}
        {title && (
          <div className="geohub-sheet-header">
            <h3 className="geohub-sheet-title truncate">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              className="geohub-popup-close-btn"
              aria-label="Close sheet"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="geohub-sheet-body space-y-4">{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' && document.body
    ? createPortal(sheetNode, document.body)
    : sheetNode;
};

export default BottomSheet;
