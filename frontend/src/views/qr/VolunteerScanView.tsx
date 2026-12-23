import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft,
  CheckCircle2,
  AlertCircle,
  Delete,
  ArrowRight,
  KeyRound,
  ImageUp,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiClient } from '../../api/client';
import { decodeQrFromVideoFrame, decodeQrFromImageFile } from '../../utils/qrDecoder';
import { PopupModal } from '../../components/shared';

export interface VerifiedAttendeeData {
  userName: string;
  userRoll: string;
  eventName: string;
  mode: 'QR Scan' | 'Gate OTP';
  timestamp: string;
  status: string;
}

export const VolunteerScanView: React.FC = () => {
  const {
    currentUser,
    events,
    users,
    attendance,
    recordAttendance,
    markAttendanceWithOtp,
    refreshCloudData,
    setActiveTab,
  } = useApp();

  // Navigation mode: 'scanner' | 'otp'
  const [viewMode, setViewMode] = useState<'scanner' | 'otp'>('scanner');

  // Camera stream & controls
  const videoRef = useRef<HTMLVideoElement>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanLockRef = useRef<boolean>(false);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRetryKey, setCameraRetryKey] = useState<number>(0);

  // OTP Entry State (6 digits)
  const [otpDigits, setOtpDigits] = useState<string[]>([]);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  // Popup Modal State: null | 'success' | 'error'
  const [popupState, setPopupState] = useState<'success' | 'error' | null>(null);
  const [popupErrorTitle, setPopupErrorTitle] = useState<string>('Verification Failed');
  const [popupErrorMessage, setPopupErrorMessage] = useState<string>('');
  const [verifiedData, setVerifiedData] = useState<VerifiedAttendeeData | null>(null);

  const showErrorPopup = useCallback((title: string, message: string) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([80, 50, 80]);
    }
    setPopupErrorTitle(title);
    setPopupErrorMessage(message);
    setPopupState('error');
  }, []);

  const showSuccessPopup = useCallback((data: VerifiedAttendeeData) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([40, 30, 40]);
    }
    setVerifiedData(data);
    setPopupState('success');
  }, []);

  // Start / Stop Camera Stream
  useEffect(() => {
    if (viewMode !== 'scanner') {
      setCameraActive(false);
      return;
    }

    let stream: MediaStream | null = null;
    let isMounted = true;
    setCameraError(null);

    const startCamera = async () => {
      try {
        if (!navigator?.mediaDevices?.getUserMedia) {
          if (isMounted) {
            setCameraActive(false);
            setCameraError('Camera unavailable here. Upload a QR screenshot or use the 6-digit OTP.');
          }
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (!isMounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        setCameraActive(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      } catch (err: any) {
        if (isMounted) {
          setCameraActive(false);
          const msg =
            err?.name === 'NotAllowedError'
              ? 'Camera permission denied. Allow camera access, upload a QR image, or use OTP.'
              : 'Camera could not start. Upload a QR image or switch to OTP entry.';
          setCameraError(msg);
        }
      }
    };

    startCamera();

    return () => {
      isMounted = false;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [viewMode, cameraRetryKey]);

  // Verify self check-in against local registration/OTP state + online backend
  const executeOtpCheckIn = useCallback(
    async (
      code: string,
      modeLabel: 'QR Scan' | 'Gate OTP',
      explicitEventId?: string,
      qrPayload?: string
    ) => {
      const cleanCode = (code || '').trim();
      if (!cleanCode) return;

      const now = Date.now();
      const matchedLocalEvent = explicitEventId
        ? events.find((ev) => ev.id === explicitEventId)
        : events.find((ev) => {
            const activeMatch =
              ev.entryOtp === cleanCode &&
              (!ev.otpExpiresAt || now <= ev.otpExpiresAt);
            const graceMatch =
              ev.prevEntryOtp === cleanCode &&
              Boolean(ev.prevOtpExpiresAt && now <= ev.prevOtpExpiresAt);
            const exitMatch =
              ev.exitOtp === cleanCode &&
              (!ev.otpExpiresAt || now <= ev.otpExpiresAt);
            return activeMatch || graceMatch || exitMatch;
          });

      if (matchedLocalEvent) {
        const res = markAttendanceWithOtp({
          eventId: matchedLocalEvent.id,
          studentId: currentUser.uid,
          otp: cleanCode,
          phase: matchedLocalEvent.exitOtp === cleanCode ? 'exit' : 'entry',
        });

        if (res.valid) {
          setOtpError(null);
          showSuccessPopup({
            userName: currentUser.name,
            userRoll: currentUser.rollNo || currentUser.uid,
            eventName: matchedLocalEvent.title,
            mode: modeLabel,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            status: 'Present • Verified',
          });
          return;
        }

        if (res.code === 'not_registered') {
          const msg = `You are not registered for "${matchedLocalEvent.title}". Only registered students can mark attendance.`;
          if (modeLabel === 'Gate OTP') setOtpError('Not registered for this event');
          showErrorPopup('Not Registered for This Event', msg);
          return;
        }

        const errMsg = res.error || 'Invalid or expired verification code.';
        if (modeLabel === 'Gate OTP') setOtpError(errMsg);
        showErrorPopup('Verification Failed', errMsg);
        return;
      }

      // Cross-device backend verification (when OTP was generated on staff's device)
      const token = apiClient.getToken();
      if (token && !token.startsWith('geohub_jwt_mock_')) {
        setIsVerifying(true);
        try {
          const serverRes = await apiClient.checkInWithOtp({
            otp: cleanCode,
            eventId: explicitEventId,
            qrPayload,
          });
          refreshCloudData?.().catch(() => {});
          setOtpError(null);
          showSuccessPopup({
            userName: serverRes.attendee_name || currentUser.name,
            userRoll: currentUser.rollNo || currentUser.uid,
            eventName: serverRes.event_title,
            mode: modeLabel,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            status: 'Present • Verified',
          });
          return;
        } catch (err: any) {
          const detail = String(err?.message || 'Invalid or expired OTP');
          const isUnregistered = detail.toLowerCase().includes('not registered');
          if (modeLabel === 'Gate OTP') {
            setOtpError(isUnregistered ? 'Not registered for this event' : detail);
            setOtpDigits([]);
          }
          showErrorPopup(
            isUnregistered ? 'Not Registered for This Event' : 'Verification Failed',
            detail
          );
          return;
        } finally {
          setIsVerifying(false);
        }
      }

      const fallbackMsg = 'Invalid or expired verification code for active events.';
      if (modeLabel === 'Gate OTP') {
        setOtpError('Invalid or expired OTP');
        setOtpDigits([]);
      } else {
        showErrorPopup('Invalid QR or OTP', fallbackMsg);
      }
    },
    [events, currentUser, markAttendanceWithOtp, refreshCloudData, showErrorPopup, showSuccessPopup]
  );

  // Process Scanned QR Payload (from Live Camera or Uploaded Image)
  const processQrPayload = useCallback(
    async (payload: string) => {
      const text = (payload || '').trim();
      if (!text || scanLockRef.current) return;
      scanLockRef.current = true;

      try {
        // 0. Primary server-issued single-use QR token: GEO-QR:<eventId>:<phase>:<GEO-HEX>
        if (text.startsWith('GEO-QR:')) {
          const parts = text.split(':');
          const eventId = parts[1]?.trim();
          const phase = parts[2]?.trim() === 'exit' ? 'exit' : 'entry';
          const serverToken = parts[3]?.trim();
          if (eventId && serverToken) {
            setIsVerifying(true);
            try {
              const verifyRes = await apiClient.verifyQrToken(eventId, serverToken, undefined, undefined, phase);
              refreshCloudData?.().catch(() => {});
              showSuccessPopup({
                userName: verifyRes.attendee_name || 'Student',
                userRoll: verifyRes.attendee_id || '',
                eventName: events.find((e) => e.id === eventId)?.title || eventId,
                mode: 'QR Scan',
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                status: phase === 'exit' ? 'Exit • Verified' : 'Present • Verified',
              });
            } catch (err: any) {
              showErrorPopup('QR Verification Failed', String(err?.message || 'Invalid, expired, or duplicate QR token.'));
            } finally {
              setIsVerifying(false);
            }
            return;
          }
        }

        // 1. JSON QR payload: { eventId, otp }
        if (text.startsWith('{')) {
          try {
            const parsed = JSON.parse(text);
            if (parsed?.eventId && parsed?.otp) {
              await executeOtpCheckIn(String(parsed.otp), 'QR Scan', String(parsed.eventId), text);
              return;
            }
          } catch {
            // Fall through to standard parsers
          }
        }

        // 2. GEO-EVENT:<eventId>:<otp>
        if (text.startsWith('GEO-EVENT:')) {
          const parts = text.split(':');
          const eventId = parts[1]?.trim();
          const code = parts[2]?.trim();
          if (eventId && code) {
            await executeOtpCheckIn(code, 'QR Scan', eventId, text);
            return;
          }
        }

        // 3. GEO-PASS:<eventId>:<issuerUid>:<seed>:<rollNo>:<otp?>
        if (text.startsWith('GEO-PASS:')) {
          const parts = text.split(':');
          const eventId = parts[1]?.trim();
          const uid = parts[2]?.trim();
          const embeddedOtp = parts[5]?.trim();
          const targetEvent = events.find((e) => e.id === eventId);

          // Event OTP QR check-in when OTP is embedded and either matches active OTP or belongs to staff
          if (embeddedOtp && eventId) {
            const isMatchingEventOtp = targetEvent?.entryOtp === embeddedOtp;
            const isStaffQr = uid && uid !== currentUser.uid && !targetEvent?.registeredUserIds.includes(uid);
            if (isMatchingEventOtp || isStaffQr || !targetEvent) {
              await executeOtpCheckIn(embeddedOtp, 'QR Scan', eventId, text);
              return;
            }
          }

          // Staff/Volunteer scanning a Student's Personal Pass QR
          const resolvedEvent = targetEvent || events[0];
          const studentUser = users.find(
            (u) => u.uid === uid || (parts[4] && u.rollNo?.toLowerCase() === parts[4].toLowerCase())
          );

          if (!resolvedEvent || !studentUser) {
            showErrorPopup('Invalid QR Code', 'Unrecognized event or scholar pass.');
            return;
          }

          if (!resolvedEvent.registeredUserIds.includes(studentUser.uid)) {
            showErrorPopup(
              'Not Registered for This Event',
              `${studentUser.name} is not registered for "${resolvedEvent.title}". Attendance was not marked.`
            );
            return;
          }

          const existingAtt = attendance.find(
            (a) => a.eventId === resolvedEvent.id && a.userId === studentUser.uid
          );
          if (existingAtt) {
            showErrorPopup(
              'Already Checked In',
              `${studentUser.name} is already marked present for "${resolvedEvent.title}".`
            );
            return;
          }

          const recRes = recordAttendance(resolvedEvent.id, studentUser.uid);
          if (!recRes.success) {
            showErrorPopup(
              recRes.message.toLowerCase().includes('not registered')
                ? 'Not Registered for This Event'
                : 'Verification Failed',
              recRes.message
            );
            return;
          }

          showSuccessPopup({
            userName: studentUser.name,
            userRoll: studentUser.rollNo || parts[4] || studentUser.uid,
            eventName: resolvedEvent.title,
            mode: 'QR Scan',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            status: 'Present • Verified',
          });
          return;
        }

        // 4. GEO-MEMBER:<rollOrUid> (turnstile scan against active event)
        if (text.startsWith('GEO-MEMBER:')) {
          const ident = text.replace(/^GEO-MEMBER:/i, '').trim();
          const studentUser = users.find(
            (u) => u.rollNo?.toLowerCase() === ident.toLowerCase() || u.uid === ident
          );
          const resolvedEvent = events.find((e) => e.status === 'live') || events[0];
          if (!resolvedEvent || !studentUser) {
            showErrorPopup('Invalid Member Pass', 'Member pass not recognized in club directory.');
            return;
          }
          if (!resolvedEvent.registeredUserIds.includes(studentUser.uid)) {
            showErrorPopup(
              'Not Registered for This Event',
              `${studentUser.name} is not registered for "${resolvedEvent.title}". Attendance was not marked.`
            );
            return;
          }
          const recRes = recordAttendance(resolvedEvent.id, studentUser.uid);
          if (!recRes.success) {
            showErrorPopup('Verification Failed', recRes.message);
            return;
          }
          showSuccessPopup({
            userName: studentUser.name,
            userRoll: studentUser.rollNo || ident,
            eventName: resolvedEvent.title,
            mode: 'QR Scan',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            status: 'Present • Verified',
          });
          return;
        }

        // 5. Raw 6-digit numeric QR
        if (/^\d{6}$/.test(text)) {
          await executeOtpCheckIn(text, 'QR Scan', undefined, text);
          return;
        }

        showErrorPopup('Unrecognized QR Code', 'This QR code is not a valid GeoHub attendance pass.');
      } finally {
        if (!popupState) {
          setTimeout(() => {
            scanLockRef.current = false;
          }, 800);
        }
      }
    },
    [
      attendance,
      currentUser.uid,
      events,
      executeOtpCheckIn,
      popupState,
      recordAttendance,
      showErrorPopup,
      showSuccessPopup,
      users,
    ]
  );

  // Real-time dual-tier QR decoder (BarcodeDetector fast-path + jsQR canvas fallback)
  useEffect(() => {
    if (viewMode !== 'scanner' || !cameraActive || !videoRef.current || popupState !== null) return;

    if (!scanCanvasRef.current) {
      scanCanvasRef.current = document.createElement('canvas');
    }

    let active = true;
    let isDecoding = false;

    const interval = setInterval(async () => {
      if (!active || isDecoding || scanLockRef.current || !videoRef.current || popupState !== null) {
        return;
      }
      if (videoRef.current.readyState < 2) return;

      isDecoding = true;
      try {
        const decoded = await decodeQrFromVideoFrame(videoRef.current, scanCanvasRef.current);
        if (decoded && active) {
          await processQrPayload(decoded);
        }
      } catch {
        // Ignore single frame failure
      } finally {
        isDecoding = false;
      }
    }, 220);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [viewMode, cameraActive, popupState, processQrPayload]);

  // Handle Uploaded QR Image File
  const handleQrImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const decoded = await decodeQrFromImageFile(file);
    if (!decoded) {
      showErrorPopup(
        'No QR Code Detected',
        'Could not detect a clear QR code in that image. Try cropping closer or use the 6-digit OTP.'
      );
      return;
    }
    await processQrPayload(decoded);
  };

  // Handle OTP Submission
  const handleVerifyOtp = async () => {
    const code = otpDigits.join('');
    if (code.length !== 6 || isVerifying) return;
    await executeOtpCheckIn(code, 'Gate OTP');
  };

  // Handle Keypad Press (Manual submit via Enter button only)
  const handleKeypadPress = (val: string) => {
    if (otpError) setOtpError(null);
    if (otpDigits.length < 6) {
      setOtpDigits((prev) => [...prev, val]);
    }
  };

  // Handle Backspace
  const handleKeypadBackspace = () => {
    if (otpError) setOtpError(null);
    if (otpDigits.length > 0) {
      setOtpDigits((prev) => prev.slice(0, -1));
    }
  };

  // Keyboard support in OTP view
  useEffect(() => {
    if (viewMode !== 'otp' || popupState !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        handleKeypadPress(e.key);
      } else if (e.key === 'Backspace') {
        handleKeypadBackspace();
      } else if (e.key === 'Enter' && otpDigits.length === 6) {
        void executeOtpCheckIn(otpDigits.join(''), 'Gate OTP');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, popupState, otpDigits, executeOtpCheckIn]);

  // Reset popup
  const handleDismissPopup = () => {
    scanLockRef.current = false;
    setPopupState(null);
    setPopupErrorTitle('Verification Failed');
    setPopupErrorMessage('');
    setOtpError(null);
    if (viewMode === 'otp') {
      setOtpDigits([]);
    }
  };

  // ==========================================
  // RENDER: Mode 2 - OTP Entry Screen (Full Screen Edge-to-Edge)
  // ==========================================
  if (viewMode === 'otp') {
    return (
      <div
        className="relative w-full h-full select-none font-sans flex flex-col justify-between overflow-hidden animate-fadeIn"
        style={{
          height: '100vh',
          minHeight: '100vh',
          width: '100%',
          boxSizing: 'border-box',
          backgroundColor: '#FFFFFF',
          background: 'radial-gradient(circle at 50% 0%, rgba(218, 241, 222, 0.5) 0%, rgba(246, 251, 247, 0) 65%), #FFFFFF',
          color: '#051F20',
          padding: 'calc(env(safe-area-inset-top, 0px) + 20px) 24px calc(env(safe-area-inset-bottom, 0px) + 20px) 24px',
        }}
      >
        {/* Ambient Top Mint Glow */}
        <div
          style={{
            position: 'absolute',
            top: '-50px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '380px',
            height: '240px',
            borderRadius: '50%',
            backgroundColor: 'rgba(218, 241, 222, 0.6)',
            filter: 'blur(70px)',
            pointerEvents: 'none',
          }}
        />

        {/* Full Screen Constrained Content Column */}
        <div
          style={{
            position: 'relative',
            zIndex: 10,
            width: '100%',
            maxWidth: '375px',
            margin: '0 auto',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
          }}
        >
          {/* Top Bar with Scanner Back Button */}
          <div
            style={{
              position: 'relative',
              zIndex: 10,
              display: 'flex',
              alignItems: 'center',
              marginBottom: '16px',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              onClick={() => {
                setViewMode('scanner');
                setOtpDigits([]);
                setOtpError(null);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '0',
                backgroundColor: 'transparent',
                border: 'none',
                color: '#051F20',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'opacity 150ms ease',
              }}
              className="pressable"
              aria-label="Back to Scanner"
            >
              <ChevronLeft size={18} strokeWidth={2.4} />
              <span>Scanner</span>
            </button>
          </div>

          {/* Title and Subtitle (Exact Mockup Match: Left-Aligned, Sentence Case) */}
          <div style={{ textAlign: 'left', marginBottom: '24px', flexShrink: 0 }}>
            <h1
              style={{
                fontSize: '28px',
                fontWeight: 800,
                color: '#051F20',
                letterSpacing: '-0.025em',
                lineHeight: 1.2,
                margin: 0,
              }}
            >
              Enter verification code
            </h1>
            <p
              style={{
                fontSize: '13.5px',
                fontWeight: 400,
                color: '#235347',
                marginTop: '6px',
                lineHeight: 1.4,
              }}
            >
              Enter the 6-digit event OTP generated by staff to mark your attendance.
            </p>
          </div>

          {/* 6 Input Capsules Row */}
          <div style={{ marginBottom: '4px', flexShrink: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                width: '100%',
              }}
            >
              {[0, 1, 2, 3, 4, 5].map((idx) => {
                const digit = otpDigits[idx];
                const isEntered = idx < otpDigits.length;
                const isCurrent = idx === otpDigits.length;

                let borderStyle = '1px solid #DAF1DE';
                let bgStyle = '#F6FBF7';
                let shadowStyle = 'none';

                if (otpError) {
                  borderStyle = '1.5px solid #D9534F';
                  bgStyle = 'rgba(217, 83, 79, 0.12)';
                } else if (isEntered) {
                  borderStyle = '2px solid #163832';
                  bgStyle = '#FFFFFF';
                  shadowStyle = '0 2px 8px rgba(22, 56, 50, 0.08)';
                } else if (isCurrent) {
                  borderStyle = '2px solid #235347';
                  bgStyle = '#FFFFFF';
                  shadowStyle = '0 0 0 3.5px rgba(142, 182, 155, 0.45)';
                }

                return (
                  <div
                    key={idx}
                    style={{
                      width: '48px',
                      height: '64px',
                      minWidth: '48px',
                      minHeight: '64px',
                      borderRadius: '18px',
                      border: borderStyle,
                      backgroundColor: bgStyle,
                      boxShadow: shadowStyle,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '26px',
                      fontWeight: 800,
                      color: '#051F20',
                      userSelect: 'none',
                      transition: 'border-color 180ms ease, box-shadow 180ms ease, transform 150ms ease',
                    }}
                  >
                    {digit || ''}
                  </div>
                );
              })}
            </div>

            {/* Counter: '0 of 6' right-aligned directly under the 6th capsule (Exact match to uploaded image) */}
            {!otpError && (
              <div
                style={{
                  textAlign: 'right',
                  marginTop: '10px',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  color: '#235347',
                  letterSpacing: '0.01em',
                }}
              >
                {otpDigits.length} of 6
              </div>
            )}
          </div>

          {/* Inline Error Banner & Counter - Displayed when verification fails */}
          {otpError && (
            <div style={{ marginTop: '12px', flexShrink: 0 }}>
              <div
                style={{
                  width: '100%',
                  padding: '11px 16px',
                  borderRadius: '16px',
                  backgroundColor: 'rgba(217, 83, 79, 0.12)',
                  border: '1px solid rgba(217, 83, 79, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: '#D9534F',
                  fontSize: '14.5px',
                  fontWeight: 500,
                  boxSizing: 'border-box',
                }}
                className="animate-fadeIn"
                role="alert"
              >
                <AlertCircle size={18} strokeWidth={2} className="text-[#D9534F] shrink-0" />
                <span>{otpError}</span>
              </div>
              <div style={{ textAlign: 'center', marginTop: '12px', marginBottom: '6px' }}>
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: 500,
                    color: '#235347',
                    letterSpacing: '0.01em',
                    marginBottom: '6px',
                  }}
                >
                  {otpDigits.length}/6 digits entered
                </div>
                <div
                  style={{
                    width: '56px',
                    height: '3px',
                    borderRadius: '9999px',
                    backgroundColor: '#DAF1DE',
                    margin: '0 auto',
                  }}
                />
              </div>
            </div>
          )}

          {/* 3x4 Soft Circular Keypad (Comfortable Large Touch Targets) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              columnGap: '24px',
              rowGap: '18px',
              maxWidth: '316px',
              margin: 'auto auto',
              width: '100%',
              justifyItems: 'center',
            }}
          >
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleKeypadPress(num)}
                style={{
                  width: '76px',
                  height: '76px',
                  minWidth: '76px',
                  minHeight: '76px',
                  borderRadius: '50%',
                  backgroundColor: '#F6FBF7',
                  color: '#051F20',
                  fontSize: '28px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  border: 'none',
                  userSelect: 'none',
                  transition: 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background-color 150ms ease',
                }}
                className="pressable"
              >
                {num}
              </button>
            ))}

            {/* Backspace Button */}
            <button
              type="button"
              onClick={handleKeypadBackspace}
              style={{
                width: '76px',
                height: '76px',
                minWidth: '76px',
                minHeight: '76px',
                borderRadius: '50%',
                backgroundColor: '#F6FBF7',
                color: '#051F20',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                border: 'none',
                userSelect: 'none',
                transition: 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background-color 150ms ease',
              }}
              className="pressable"
              aria-label="Delete"
            >
              <Delete size={26} strokeWidth={2} />
            </button>

            {/* 0 */}
            <button
              type="button"
              onClick={() => handleKeypadPress('0')}
              style={{
                width: '76px',
                height: '76px',
                minWidth: '76px',
                minHeight: '76px',
                borderRadius: '50%',
                backgroundColor: '#F6FBF7',
                color: '#051F20',
                fontSize: '28px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                border: 'none',
                userSelect: 'none',
                transition: 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background-color 150ms ease',
              }}
              className="pressable"
            >
              0
            </button>

            {/* Submit Arrow */}
            <button
              type="button"
              onClick={handleVerifyOtp}
              disabled={otpDigits.length !== 6}
              style={{
                width: '76px',
                height: '76px',
                minWidth: '76px',
                minHeight: '76px',
                borderRadius: '50%',
                border: 'none',
                backgroundColor: otpDigits.length === 6 ? '#163832' : '#F6FBF7',
                color: otpDigits.length === 6 ? '#FFFFFF' : '#8EB69B',
                boxShadow: otpDigits.length === 6 ? '0 8px 24px rgba(22, 56, 50, 0.35)' : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: otpDigits.length === 6 ? 'pointer' : 'not-allowed',
                userSelect: 'none',
                transition: 'all 180ms ease',
              }}
              className={otpDigits.length === 6 ? 'pressable active:scale-95' : ''}
              aria-label="Submit"
            >
              <ArrowRight size={26} strokeWidth={2.5} />
            </button>
          </div>

          {/* Bottom Registration Hint Pill */}
          <div style={{ textAlign: 'center', paddingTop: '8px', flexShrink: 0 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '9999px',
                border: '1px solid #DAF1DE',
                backgroundColor: '#F6FBF7',
                fontSize: '12px',
                color: '#235347',
                fontWeight: 600,
              }}
            >
              <span>Requires active registration for the respective event</span>
            </div>
          </div>
        </div>

        {/* Result Popups */}
        {renderPopupModal()}
      </div>
    );
  }

  // ==========================================
  // RENDER: Mode 1 - Dark Camera QR Scanner
  // ==========================================
  return (
    <div
      className="relative w-full bg-black text-white select-none overflow-hidden animate-fadeIn"
      style={{
        height: '100vh',
        minHeight: '100vh',
        width: '100%',
        position: 'relative',
        backgroundColor: '#051F20',
      }}
    >
      {/* Live Video Camera Background */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 pointer-events-none ${
          cameraActive ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Dark Ambient Vignette Mask */}
      <div
        className="absolute inset-0 pointer-events-none z-1"
        style={{
          background: 'radial-gradient(circle at center, transparent 35%, rgba(5, 31, 32, 0.7) 75%, #051F20 100%)',
        }}
      />

      {/* Top Floating Back Button - Clean UI shifted comfortably down from safe-area / status bar */}
      <div
        style={{
          position: 'absolute',
          top: 'calc(env(safe-area-inset-top, 0px) + 20px)',
          left: '20px',
          zIndex: 40,
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '40px',
            height: '40px',
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: '#FFFFFF',
            cursor: 'pointer',
            userSelect: 'none',
          }}
          className="pressable"
          aria-label="Back to home"
        >
          <ChevronLeft size={28} strokeWidth={2.8} className="drop-shadow-lg" />
        </button>
      </div>

      {/* Centered Overlay Layer: Mathematically centered in viewport matching mockup */}
      <div className="absolute inset-0 flex flex-col items-center justify-center z-10 px-4 pointer-events-none">
        <div className="pointer-events-auto flex flex-col items-center">
          {/* Central Square Viewfinder Frame */}
          <div
            data-testid="qr-viewfinder-frame"
            style={{
              position: 'relative',
              width: '260px',
              height: '260px',
              minWidth: '260px',
              minHeight: '260px',
              backgroundColor: 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {/* 4 Sharp White Corner Brackets with refined curve matching mockup */}
            {/* Top-Left */}
            <div
              style={{
                position: 'absolute',
                top: '0px',
                left: '0px',
                width: '44px',
                height: '44px',
                borderTop: '4px solid #FFFFFF',
                borderLeft: '4px solid #FFFFFF',
                borderTopLeftRadius: '10px',
                pointerEvents: 'none',
                zIndex: 10,
              }}
            />
            {/* Top-Right */}
            <div
              style={{
                position: 'absolute',
                top: '0px',
                right: '0px',
                width: '44px',
                height: '44px',
                borderTop: '4px solid #FFFFFF',
                borderRight: '4px solid #FFFFFF',
                borderTopRightRadius: '10px',
                pointerEvents: 'none',
                zIndex: 10,
              }}
            />
            {/* Bottom-Left */}
            <div
              style={{
                position: 'absolute',
                bottom: '0px',
                left: '0px',
                width: '44px',
                height: '44px',
                borderBottom: '4px solid #FFFFFF',
                borderLeft: '4px solid #FFFFFF',
                borderBottomLeftRadius: '10px',
                pointerEvents: 'none',
                zIndex: 10,
              }}
            />
            {/* Bottom-Right */}
            <div
              style={{
                position: 'absolute',
                bottom: '0px',
                right: '0px',
                width: '44px',
                height: '44px',
                borderBottom: '4px solid #FFFFFF',
                borderRight: '4px solid #FFFFFF',
                borderBottomRightRadius: '10px',
                pointerEvents: 'none',
                zIndex: 10,
              }}
            />

            {/* Horizontal Animated Laser Scan Line (Sage Green #8EB69B with Glow) */}
            <div
              className="animate-scan-laser"
              style={{
                position: 'absolute',
                left: '0px',
                right: '0px',
                height: '3px',
                background: 'linear-gradient(90deg, rgba(142, 182, 155, 0) 0%, #8EB69B 15%, #8EB69B 85%, rgba(142, 182, 155, 0) 100%)',
                boxShadow: '0 0 10px #8EB69B, 0 0 20px #8EB69B, 0 0 35px rgba(142, 182, 155, 0.7)',
                borderRadius: '999px',
                pointerEvents: 'none',
                zIndex: 10,
              }}
            />
          </div>

          {/* Camera status / helper caption */}
          <p
            style={{
              marginTop: '36px',
              maxWidth: '300px',
              fontSize: '13.5px',
              fontWeight: 500,
              color: cameraError ? '#DAF1DE' : '#FFFFFF',
              textAlign: 'center',
              letterSpacing: '0.01em',
              userSelect: 'none',
              filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.6))',
            }}
          >
            {cameraError || 'Position the event or member QR code within the frame to scan'}
          </p>

          {/* Action Pill Buttons: Upload QR Image & Use OTP */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleQrImageUpload}
            data-testid="qr-image-upload-input"
            style={{ display: 'none' }}
          />
          <div className="flex flex-wrap items-center justify-center gap-3" style={{ marginTop: '20px' }}>
            {cameraError && (
              <button
                type="button"
                onClick={() => setCameraRetryKey((k) => k + 1)}
                style={{
                  border: '1.5px solid #8EB69B',
                  borderRadius: '9999px',
                  height: '46px',
                  padding: '0 20px',
                  backgroundColor: 'rgba(142, 182, 155, 0.2)',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={15} strokeWidth={2.2} />
                <span>Retry Camera</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: '1.5px solid rgba(255, 255, 255, 0.75)',
                borderRadius: '9999px',
                height: '46px',
                padding: '0 20px',
                backgroundColor: 'rgba(5, 31, 32, 0.65)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontSize: '13.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              className="pressable active:scale-95 shrink-0"
            >
              <ImageUp size={16} strokeWidth={2.2} />
              <span>Upload QR</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('otp');
                setOtpDigits([]);
                setOtpError(null);
              }}
              style={{
                border: '2px solid #FFFFFF',
                borderRadius: '9999px',
                minWidth: '150px',
                height: '46px',
                padding: '0 24px',
                backgroundColor: 'rgba(255, 255, 255, 0.14)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontSize: '14px',
                fontWeight: 700,
                letterSpacing: '0.02em',
                cursor: 'pointer',
                userSelect: 'none',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
                transition: 'all 150ms ease',
              }}
              className="pressable active:scale-95 hover:bg-white/20 shrink-0"
            >
              <KeyRound size={16} strokeWidth={2.2} />
              <span>Use OTP</span>
            </button>
          </div>
        </div>
      </div>

      {/* Result Popups */}
      {renderPopupModal()}
    </div>
  );

  // ==========================================
  // HELPER: Reusable Result Popup Modal
  // ==========================================
  function renderPopupModal() {
    if (!popupState) return null;

    if (popupState === 'success' && verifiedData) {
      return (
        <PopupModal
          isOpen={true}
          onClose={handleDismissPopup}
          size="sm"
          headerVariant="bare"
          showCloseButton={false}
          titleId="success-popup-title"
        >
          <div className="flex flex-col items-center text-center">
            {/* Green Success Check Icon */}
            <div className="w-16 h-16 rounded-full bg-[#DAF1DE] border-2 border-[#8EB69B] flex items-center justify-center text-[#163832] mb-3 shadow-md">
              <CheckCircle2 size={36} strokeWidth={2.5} />
            </div>

            {/* Header */}
            <h2 id="success-popup-title" className="text-xl font-extrabold text-[#051F20] leading-tight">
              Attendance Updated Successfully
            </h2>
            <p className="text-xs font-semibold text-[#235347] mt-1">
              Verification confirmed via {verifiedData.mode}
            </p>

            {/* Details Card */}
            <div className="w-full mt-4 p-3.5 rounded-2xl bg-[#F6FBF7] border border-[#DAF1DE] text-left flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[#235347]">Attendee:</span>
                <span className="font-bold text-[#051F20]">{verifiedData.userName}</span>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[#235347]">Roll Number:</span>
                <span className="font-bold text-[#051F20]">{verifiedData.userRoll}</span>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[#235347]">Event:</span>
                <span className="font-bold text-[#051F20] truncate max-w-[180px]">{verifiedData.eventName}</span>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold pt-1 border-t border-[#DAF1DE]">
                <span className="text-[#235347]">Status:</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-[#DAF1DE] text-[#163832] border border-[#8EB69B]">
                  {verifiedData.status}
                </span>
              </div>
            </div>

            {/* Dismiss Button */}
            <button
              type="button"
              onClick={handleDismissPopup}
              className="update-modal-btn-primary w-full mt-5"
              style={{ minHeight: '44px', height: '44px', borderRadius: '9999px' }}
            >
              Done
            </button>
          </div>
        </PopupModal>
      );
    }

    if (popupState === 'error') {
      return (
        <PopupModal
          isOpen={true}
          onClose={handleDismissPopup}
          size="sm"
          headerVariant="bare"
          showCloseButton={false}
          titleId="error-popup-title"
        >
          <div className="flex flex-col items-center text-center">
            {/* Red Alert Icon */}
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center mb-3 shadow-md"
              style={{
                backgroundColor: 'rgba(217, 83, 79, 0.12)',
                border: '2px solid rgba(217, 83, 79, 0.45)',
                color: '#D9534F',
              }}
            >
              <AlertCircle size={36} strokeWidth={2.5} />
            </div>

            {/* Header */}
            <h2 id="error-popup-title" className="text-xl font-extrabold text-[#051F20] leading-tight">
              {popupErrorTitle}
            </h2>
            <p className="text-xs font-semibold mt-1.5 px-2" style={{ color: '#D9534F' }}>
              {popupErrorMessage || 'Invalid QR code or incorrect verification code. Please check and try again.'}
            </p>

            {/* Action Buttons */}
            <div className="w-full flex flex-col gap-2" style={{ marginTop: '20px' }}>
              <button
                type="button"
                onClick={handleDismissPopup}
                className="update-modal-btn-primary w-full"
                style={{ minHeight: '44px', height: '44px', borderRadius: '9999px' }}
              >
                Try Again
              </button>

              {viewMode === 'scanner' ? (
                <button
                  type="button"
                  onClick={() => {
                    handleDismissPopup();
                    setViewMode('otp');
                  }}
                  className="w-full py-2.5 rounded-full bg-[#DAF1DE] text-[#051F20] font-bold text-xs transition-all touch-target-44 cursor-pointer"
                  style={{ minHeight: '44px' }}
                >
                  Switch to OTP Entry
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    handleDismissPopup();
                    setViewMode('scanner');
                  }}
                  className="w-full py-2.5 rounded-full bg-[#DAF1DE] text-[#051F20] font-bold text-xs transition-all touch-target-44 cursor-pointer"
                  style={{ minHeight: '44px' }}
                >
                  Return to Scanner
                </button>
              )}
            </div>
          </div>
        </PopupModal>
      );
    }

    return null;
  }
};

export default VolunteerScanView;
