import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  DownloadCloud,
  Sparkles,
  ShieldCheck,
  ArrowRight,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Zap,
  Calendar,
} from 'lucide-react';
import {
  AppVersionManifest,
  triggerApkInstallation,
  onApkDownloadProgress,
  getInstalledVersion,
} from '../../core/versionChecker';

export interface UpdateAvailableModalProps {
  isOpen: boolean;
  updateInfo: AppVersionManifest | null;
  isMandatory?: boolean;
  onClose: () => void;
}

export const UpdateAvailableModal: React.FC<UpdateAvailableModalProps> = ({
  isOpen,
  updateInfo,
  isMandatory = false,
  onClose,
}) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('Ready to install');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadCompleted, setDownloadCompleted] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsDownloading(false);
      setDownloadProgress(0);
      setStatusMessage('Ready to install');
      setDownloadError(null);
      setDownloadCompleted(false);
      return;
    }

    const unsubscribe = onApkDownloadProgress((progress, message) => {
      if (progress < 0) {
        setIsDownloading(false);
        setDownloadProgress(0);
        setDownloadCompleted(false);
        setDownloadError(
          message || 'Update download failed. Please check your connection and try again.'
        );
        setStatusMessage(message || 'Download failed');
        return;
      }

      const clamped = Math.min(100, Math.max(1, Math.round(progress)));
      setDownloadError(null);
      setDownloadProgress((prev) => Math.max(prev, clamped));
      setStatusMessage(message || 'Downloading update package...');

      if (clamped >= 100) {
        setIsDownloading(false);
        setDownloadCompleted(true);
      }
    });

    return unsubscribe;
  }, [isOpen]);

  const updateVersion = updateInfo?.version;

  const handleDismiss = useCallback(() => {
    if (updateVersion) {
      try {
        localStorage.setItem('geohub_dismissed_update_version', updateVersion);
        sessionStorage.setItem('geohub_dismissed_update_version', updateVersion);
      } catch {
        // Ignore storage quota / privacy mode errors
      }
    }
    onClose();
  }, [updateVersion, onClose]);

  useEffect(() => {
    if (!isOpen || isMandatory || isDownloading) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isMandatory, isDownloading, handleDismiss]);

  if (!isOpen || !updateInfo) return null;

  const handleStartDownload = () => {
    if (updateInfo?.version) {
      try {
        localStorage.setItem('geohub_dismissed_update_version', updateInfo.version);
        sessionStorage.setItem('geohub_dismissed_update_version', updateInfo.version);
      } catch {
        // Ignore storage quota / privacy mode errors
      }
    }
    setDownloadError(null);
    setDownloadCompleted(false);
    setIsDownloading(true);
    setDownloadProgress(1);
    setStatusMessage('Connecting to update server...');
    if (updateInfo.sha256) {
      triggerApkInstallation(updateInfo.download_url, updateInfo.sha256);
    } else {
      triggerApkInstallation(updateInfo.download_url);
    }
  };

  const installedVersion = getInstalledVersion();
  const clampedProgress = Math.min(100, Math.max(1, downloadProgress));

  const releaseNotesList = updateInfo.release_notes
    ? updateInfo.release_notes
        .split('\n')
        .map((line) => line.replace(/^[\s*\-•]+/, '').trim())
        .filter(Boolean)
    : ['Routine stability improvements and UI optimizations.'];

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
      aria-describedby="update-modal-subtitle"
      data-testid="modal-update-available"
      className="update-modal-backdrop fixed inset-0 flex items-center justify-center"
      onClick={(e) => {
        if (!isMandatory && !isDownloading && e.target === e.currentTarget) {
          handleDismiss();
        }
      }}
    >
      <div className="update-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header Band */}
        <div className="update-modal-header-band">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: '#DAF1DE',
                  color: '#163832',
                  border: '1px solid rgba(142, 182, 155, 0.55)',
                  fontSize: '12px',
                  lineHeight: '16px',
                  letterSpacing: '0.06em',
                }}
              >
                <span
                  className="animate-pulse"
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '9999px',
                    backgroundColor: '#163832',
                    display: 'inline-block',
                    flexShrink: 0,
                  }}
                />
                <span>Update Ready</span>
              </span>

              {isMandatory && (
                <span
                  className="inline-flex items-center px-3 py-1 rounded-full font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'rgba(217, 83, 79, 0.12)',
                    color: '#D9534F',
                    border: '1px solid rgba(217, 83, 79, 0.35)',
                    fontSize: '12px',
                    lineHeight: '16px',
                    letterSpacing: '0.06em',
                  }}
                >
                  Required
                </span>
              )}
            </div>

            {!isMandatory && (
              <button
                type="button"
                onClick={handleDismiss}
                disabled={isDownloading}
                aria-label="Close update modal"
                className="update-modal-close-btn"
              >
                <X size={18} strokeWidth={2.2} />
              </button>
            )}
          </div>

          {/* Hero Identity */}
          <div className="flex items-center gap-3">
            <div
              className="flex items-center justify-center shrink-0"
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '16px',
                backgroundColor: '#DAF1DE',
                border: '1px solid #8EB69B',
                color: '#163832',
                boxShadow: '0 4px 12px rgba(22, 56, 50, 0.08)',
              }}
            >
              <Zap size={22} strokeWidth={2.2} />
            </div>

            <div className="min-w-0 flex-1">
              <h2
                id="update-modal-title"
                className="font-bold truncate"
                style={{
                  fontSize: '18px',
                  lineHeight: '24px',
                  color: '#051F20',
                  letterSpacing: '-0.01em',
                }}
              >
                GeoHub v{updateInfo.version}
              </h2>
              <p
                id="update-modal-subtitle"
                className="font-medium"
                style={{
                  fontSize: '13px',
                  lineHeight: '18px',
                  color: '#235347',
                }}
              >
                New build with features &amp; stability updates
              </p>
            </div>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="update-modal-body">
          {/* Version Transition Card */}
          <div
            className="flex items-center justify-between gap-2 flex-wrap"
            style={{
              padding: '12px 14px',
              borderRadius: '16px',
              backgroundColor: '#F6FBF7',
              border: '1px solid #DAF1DE',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="font-semibold"
                style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}
              >
                Installed
              </span>
              <span
                className="font-bold"
                style={{
                  fontSize: '12px',
                  lineHeight: '16px',
                  color: '#051F20',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #DAF1DE',
                  borderRadius: '8px',
                  padding: '4px 8px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                v{installedVersion}
              </span>
            </div>

            <div
              className="flex items-center justify-center shrink-0"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '9999px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #DAF1DE',
                color: '#235347',
              }}
            >
              <ArrowRight size={14} strokeWidth={2.2} />
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <span
                className="font-semibold"
                style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}
              >
                Target
              </span>
              <span
                className="font-bold"
                style={{
                  fontSize: '12px',
                  lineHeight: '16px',
                  color: '#163832',
                  backgroundColor: '#DAF1DE',
                  border: '1px solid #8EB69B',
                  borderRadius: '8px',
                  padding: '4px 8px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                v{updateInfo.version}
              </span>
            </div>
          </div>

          {/* Release Notes Card */}
          <div
            className="flex flex-col gap-2.5"
            style={{
              padding: '14px',
              borderRadius: '18px',
              backgroundColor: '#F6FBF7',
              border: '1px solid #DAF1DE',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 font-bold uppercase"
                style={{
                  fontSize: '12px',
                  lineHeight: '16px',
                  letterSpacing: '0.06em',
                  color: '#235347',
                }}
              >
                <Sparkles size={14} style={{ color: '#163832' }} />
                <span>Release Notes</span>
              </span>

              <span
                className="font-semibold"
                style={{
                  fontSize: '12px',
                  lineHeight: '16px',
                  color: '#163832',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #DAF1DE',
                  borderRadius: '9999px',
                  padding: '2px 10px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {updateInfo.file_size_mb || '10.4 MB'}
              </span>
            </div>

            <ul
              className="flex flex-col gap-2 overflow-y-auto"
              style={{ maxHeight: '150px', paddingRight: '2px' }}
            >
              {releaseNotesList.map((note, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2"
                  style={{
                    fontSize: '13px',
                    lineHeight: '19px',
                    color: '#051F20',
                    fontWeight: 500,
                  }}
                >
                  <CheckCircle2
                    size={15}
                    style={{ color: '#163832', marginTop: '2px', flexShrink: 0 }}
                  />
                  <span className="flex-1">{note}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Package Verification & Release Date */}
          <div
            className="flex items-center justify-between gap-2 px-1"
            style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}
          >
            <div className="inline-flex items-center gap-1.5 font-semibold">
              <ShieldCheck size={15} style={{ color: '#163832' }} />
              <span>Verified Package</span>
            </div>

            <div
              className="inline-flex items-center gap-1.5 font-medium"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              <Calendar size={13} style={{ color: '#235347' }} />
              <span>{updateInfo.released_at}</span>
            </div>
          </div>

          {/* Linear 1% - 100% Progress Indicator / Error Banner */}
          {(isDownloading || downloadCompleted) && !downloadError && (
            <div
              className="flex flex-col gap-2"
              style={{
                padding: '14px',
                borderRadius: '16px',
                backgroundColor: '#F6FBF7',
                border: '1px solid #8EB69B',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  title={statusMessage}
                  className="font-semibold truncate"
                  style={{
                    fontSize: '13px',
                    lineHeight: '18px',
                    color: '#163832',
                    minWidth: 0,
                  }}
                >
                  {statusMessage}
                </span>
                <span
                  data-testid="update-progress-percent"
                  className="font-bold shrink-0"
                  style={{
                    fontSize: '13px',
                    lineHeight: '18px',
                    color: '#051F20',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {clampedProgress}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Update download progress"
                aria-valuemin={1}
                aria-valuemax={100}
                aria-valuenow={clampedProgress}
                aria-valuetext={`${clampedProgress}% - ${statusMessage}`}
                className="update-progress-track"
              >
                <div
                  className="update-progress-fill"
                  style={{
                    width: `${clampedProgress}%`,
                    transition: 'width 180ms linear',
                  }}
                />
              </div>

              <div
                className="flex items-center justify-between"
                style={{
                  fontSize: '12px',
                  lineHeight: '16px',
                  color: '#235347',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>1%</span>
                <span className="font-medium">
                  {clampedProgress >= 100 ? 'Ready to install' : 'In progress'}
                </span>
                <span>100%</span>
              </div>
            </div>
          )}

          {downloadError && (() => {
            const isPermissionAlert =
              downloadError.toLowerCase().includes('permission') ||
              downloadError.toLowerCase().includes('unknown apps');
            return (
              <div
                role="alert"
                className="flex items-start gap-2.5"
                style={{
                  padding: '12px 14px',
                  borderRadius: '16px',
                  backgroundColor: isPermissionAlert
                    ? 'rgba(242, 184, 75, 0.14)'
                    : 'rgba(217, 83, 79, 0.12)',
                  border: isPermissionAlert
                    ? '1px solid rgba(242, 184, 75, 0.40)'
                    : '1px solid rgba(217, 83, 79, 0.35)',
                  color: isPermissionAlert ? '#051F20' : '#D9534F',
                }}
              >
                <AlertCircle
                  size={18}
                  style={{
                    flexShrink: 0,
                    marginTop: '1px',
                    color: isPermissionAlert ? '#F2B84B' : '#D9534F',
                  }}
                />
                <div className="flex-1 min-w-0">
                  <p
                    className="font-bold"
                    style={{
                      fontSize: '13px',
                      lineHeight: '18px',
                      color: isPermissionAlert ? '#051F20' : '#D9534F',
                    }}
                  >
                    {isPermissionAlert ? 'Permission Required' : 'Download Failed'}
                  </p>
                  <p
                    className="font-medium"
                    style={{ fontSize: '12px', lineHeight: '16px', color: '#051F20' }}
                  >
                    {downloadError}
                  </p>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Action Footer */}
        <div className="update-modal-footer">
          {!isMandatory && (
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isDownloading}
              className="update-modal-btn-secondary"
            >
              Later
            </button>
          )}

          <button
            type="button"
            onClick={handleStartDownload}
            disabled={isDownloading}
            className="update-modal-btn-primary"
          >
            {isDownloading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Installing...</span>
              </>
            ) : downloadError ? (
              <>
                <DownloadCloud size={16} />
                <span>Retry Update</span>
              </>
            ) : (
              <>
                <DownloadCloud size={16} />
                <span>Update Now</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

export default UpdateAvailableModal;
