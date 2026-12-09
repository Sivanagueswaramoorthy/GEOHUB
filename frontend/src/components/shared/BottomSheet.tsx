import React, { useEffect, useContext } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AppContext } from '../../context/AppContext';
import { acquireBodyScrollLock } from './PopupModal';

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  maxHeight?: string;
  showCloseButton?: boolean;
  fullScreen?: boolean;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxHeight = '90vh',
  showCloseButton = true,
  fullScreen = false,
}) => {
  const appContext = useContext(AppContext);
  const isPhoneFrame = appContext?.isPhoneFrame ?? false;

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

  const content = (
    <div
      className={`geohub-sheet-backdrop fixed inset-0 select-none ${fullScreen ? 'flex flex-col' : 'flex flex-col justify-end'}`}
      data-fullscreen={fullScreen ? 'true' : 'false'}
      data-phone-frame={isPhoneFrame ? 'true' : 'false'}
      data-desktop-centered="true"
      onClick={fullScreen ? undefined : onClose}
    >
      <div
        className="geohub-sheet-panel w-full mx-auto relative flex flex-col"
        style={!fullScreen ? { maxHeight } : undefined}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* Drag Pill Handle (Only when NOT fullScreen) */}
        {!fullScreen && (
          <div className="geohub-sheet-handle-row">
            <div className="geohub-sheet-handle" />
          </div>
        )}

        {/* Header with Title and 44px Close Button */}
        {(title || showCloseButton) && (
          <div
            className="geohub-sheet-header"
            style={fullScreen ? { paddingTop: '16px', paddingBottom: '16px' } : undefined}
          >
            <div className="flex-1 min-w-0 pr-2">
              {title && (
                <h3
                  className="geohub-sheet-title"
                  style={fullScreen ? { fontSize: '20px', lineHeight: '26px' } : undefined}
                >
                  {title}
                </h3>
              )}
              {subtitle && <p className="geohub-sheet-subtitle">{subtitle}</p>}
            </div>

            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="geohub-popup-close-btn"
                aria-label="Close"
              >
                <X size={18} strokeWidth={2.2} />
              </button>
            )}
          </div>
        )}

        {/* Sheet Content with Smooth Scroll */}
        <div
          className="geohub-sheet-body"
          style={{
            padding: fullScreen
              ? '20px 20px calc(32px + env(safe-area-inset-bottom, 0px)) 20px'
              : undefined,
            maxHeight: fullScreen ? 'none' : 'calc(90vh - 84px)',
            display: fullScreen ? 'flex' : undefined,
            flexDirection: fullScreen ? 'column' : undefined,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' && document.body
    ? createPortal(content, document.body)
    : content;
};

export default BottomSheet;
