import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

let activeModalScrollLocks = 0;
let previousBodyOverflow: string | null = null;

export function acquireBodyScrollLock(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (activeModalScrollLocks === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeModalScrollLocks += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeModalScrollLocks = Math.max(0, activeModalScrollLocks - 1);
    if (activeModalScrollLocks === 0 && typeof document !== 'undefined') {
      document.body.style.overflow = previousBodyOverflow ?? '';
      previousBodyOverflow = null;
    }
  };
}

export type PopupModalSize = 'sm' | 'md' | 'lg' | 'xl';
export type PopupModalLayer = 'popup' | 'lightbox' | 'confirm' | 'system' | 'mandatory';

export interface PopupModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  size?: PopupModalSize;
  layer?: PopupModalLayer;
  align?: 'center' | 'top';
  dismissible?: boolean;
  showCloseButton?: boolean;
  headerVariant?: 'default' | 'bare';
  footer?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
  ariaLabel?: string;
  titleId?: string;
  subtitleId?: string;
  closeLabel?: string;
  cardClassName?: string;
  bodyClassName?: string;
}

export const PopupModal: React.FC<PopupModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  badge,
  size = 'md',
  layer = 'popup',
  align = 'center',
  dismissible = true,
  showCloseButton = true,
  headerVariant = 'default',
  footer,
  children,
  testId,
  ariaLabel,
  titleId,
  subtitleId,
  closeLabel = 'Close dialog',
  cardClassName = '',
  bodyClassName = '',
}) => {
  const autoTitleId = useId();
  const autoSubtitleId = useId();
  const resolvedTitleId = titleId || (title ? autoTitleId : undefined);
  const resolvedSubtitleId = subtitleId || (subtitle ? autoSubtitleId : undefined);

  useEffect(() => {
    if (!isOpen) return;
    const releaseScroll = acquireBodyScrollLock();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseScroll();
    };
  }, [isOpen, dismissible, onClose]);

  if (!isOpen) return null;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={resolvedTitleId}
      aria-describedby={resolvedSubtitleId}
      aria-label={!resolvedTitleId ? ariaLabel || 'Dialog' : undefined}
      data-testid={testId}
      data-layer={layer}
      data-align={align}
      className="geohub-popup-backdrop"
      onClick={(e) => {
        if (dismissible && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        data-size={size}
        className={`geohub-popup-card ${cardClassName}`.trim()}
        onClick={(e) => e.stopPropagation()}
      >
        {headerVariant === 'default' && (title || subtitle || badge || (showCloseButton && dismissible)) && (
          <div className="geohub-popup-header">
            <div className="geohub-popup-header-main">
              {badge && <div className="geohub-popup-badge-row">{badge}</div>}
              {(icon || title || subtitle) && (
                <div className="geohub-popup-title-row">
                  {icon && <div className="geohub-popup-icon-box">{icon}</div>}
                  <div className="geohub-popup-title-copy">
                    {title && (
                      <h3 id={resolvedTitleId} className="geohub-popup-title">
                        {title}
                      </h3>
                    )}
                    {subtitle && (
                      <p id={resolvedSubtitleId} className="geohub-popup-subtitle">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {showCloseButton && dismissible && (
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="geohub-popup-close-btn"
              >
                <X size={18} strokeWidth={2.2} />
              </button>
            )}
          </div>
        )}

        {headerVariant === 'bare' && showCloseButton && dismissible && (
          <div className="geohub-popup-bare-close">
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="geohub-popup-close-btn"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>
        )}

        <div className={`geohub-popup-body ${bodyClassName}`.trim()}>{children}</div>

        {footer && <div className="geohub-popup-footer">{footer}</div>}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

export default PopupModal;
