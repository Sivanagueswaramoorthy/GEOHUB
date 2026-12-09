import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Mail,
  Phone,
  ArrowRight,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  Loader2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PopupModal } from '../shared/PopupModal';

export interface FirstTimeProfileSetupModalProps {
  isOpen: boolean;
}

export const FirstTimeProfileSetupModal: React.FC<FirstTimeProfileSetupModalProps> = ({ isOpen }) => {
  const { currentUser, completeProfileSetup } = useApp();

  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Initialize values from currentUser whenever the modal opens
  useEffect(() => {
    if (isOpen && currentUser) {
      if (currentUser.email && currentUser.email.includes('@')) {
        setEmail(currentUser.email);
      } else if (currentUser.rollNo) {
        setEmail(`${currentUser.rollNo.toLowerCase()}@geohub.edu`);
      }

      if (currentUser.phone) {
        const clean = currentUser.phone.replace(/[^\d]/g, '');
        const last10 = clean.slice(-10);
        if (last10.length === 10) {
          setPhone(last10);
        }
      }
    }
  }, [isOpen, currentUser]);

  // Suppress Escape key dismissal to enforce required submission for new scholars
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown, true);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  if (!isOpen || !currentUser) return null;

  const validateEmail = (val: string): boolean => {
    const clean = val.trim();
    if (!clean) {
      setEmailError('Email ID is required');
      return false;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(clean)) {
      setEmailError('Please enter a valid email address (e.g., scholar@college.edu)');
      return false;
    }
    setEmailError(null);
    return true;
  };

  const validatePhone = (val: string): boolean => {
    const cleanDigits = val.replace(/\D/g, '');
    if (!cleanDigits) {
      setPhoneError('Phone number is required');
      return false;
    }
    if (cleanDigits.length !== 10) {
      setPhoneError('Phone number must be exactly 10 digits');
      return false;
    }
    setPhoneError(null);
    return true;
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 10);
    setPhone(digitsOnly);
    if (phoneError) {
      validatePhone(digitsOnly);
    }
  };

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    if (emailError) {
      validateEmail(e.target.value);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const isEmailValid = validateEmail(email);
    const isPhoneValid = validatePhone(phone);

    if (!isEmailValid || !isPhoneValid) {
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanPhone = `+91 ${phone.replace(/\D/g, '')}`;
      const cleanEmail = email.trim().toLowerCase();
      await completeProfileSetup(cleanPhone, cleanEmail);
    } catch {
      // handled inside AppContext
    } finally {
      setIsSubmitting(false);
    }
  };

  const scholarRoleDisplay = currentUser.role ? currentUser.role.toUpperCase() : 'STUDENT';

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={() => {}}
      dismissible={false}
      showCloseButton={false}
      layer="mandatory"
      size="md"
      testId="modal-first-time-setup"
      titleId="first-time-setup-title"
      icon={<GraduationCap size={22} strokeWidth={2.2} />}
      title="Complete Your Profile"
      subtitle={
        <>
          Welcome, <strong style={{ color: '#051F20', fontWeight: 700 }}>{currentUser.name}</strong>! Enter contact details.
        </>
      }
      badge={
        <div className="flex items-center justify-between w-full gap-2">
          <span
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full font-bold uppercase tracking-wider"
            style={{
              backgroundColor: '#DAF1DE',
              color: '#163832',
              border: '1px solid rgba(142, 182, 155, 0.55)',
              fontSize: '12px',
              lineHeight: '16px',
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
              }}
            />
            <span>Profile Verification</span>
          </span>
          <span
            className="inline-flex items-center px-3 py-1 rounded-full font-bold uppercase tracking-wider"
            style={{
              backgroundColor: 'rgba(242, 184, 75, 0.16)',
              color: '#051F20',
              border: '1px solid rgba(242, 184, 75, 0.45)',
              fontSize: '12px',
              lineHeight: '16px',
            }}
          >
            Required
          </span>
        </div>
      }
    >
      {/* Scholar Information Dossier (Read-Only Confirmation) */}
      <div
        className="flex flex-col gap-2"
        style={{
          padding: '12px 14px',
          borderRadius: '16px',
          backgroundColor: '#F6FBF7',
          border: '1px solid #DAF1DE',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 font-semibold"
            style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}
          >
            <Sparkles size={14} style={{ color: '#163832' }} />
            <span>Scholar Identity</span>
          </span>
          <span
            className="font-bold uppercase"
            style={{
              fontSize: '12px',
              lineHeight: '16px',
              color: '#163832',
              backgroundColor: '#DAF1DE',
              padding: '2px 10px',
              borderRadius: '9999px',
              border: '1px solid #8EB69B',
            }}
          >
            {scholarRoleDisplay}
          </span>
        </div>

        <div
          className="grid grid-cols-2 gap-2 pt-2"
          style={{ borderTop: '1px solid #DAF1DE' }}
        >
          <div>
            <span
              className="uppercase font-bold block"
              style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}
            >
              Reg Number
            </span>
            <p
              className="font-mono font-bold"
              style={{ fontSize: '13px', lineHeight: '18px', color: '#051F20' }}
            >
              {currentUser.rollNo || 'Not Assigned'}
            </p>
          </div>
          <div className="min-w-0">
            <span
              className="uppercase font-bold block"
              style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}
            >
              Department
            </span>
            <p
              className="font-semibold truncate"
              style={{ fontSize: '13px', lineHeight: '18px', color: '#051F20' }}
              title={currentUser.department || 'Geoinformatics'}
            >
              {currentUser.department || 'Geoinformatics Engineering'}
            </p>
          </div>
        </div>
      </div>

      {/* Form Body */}
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
        {/* Email ID Field */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="setup-email-input"
            className="font-bold flex items-center gap-1.5"
            style={{ fontSize: '12px', lineHeight: '16px', color: '#051F20' }}
          >
            <Mail size={14} style={{ color: '#163832' }} />
            <span>Official Email ID</span>
            <span style={{ color: '#D9534F' }}>*</span>
          </label>
          <div className="relative">
            <input
              id="setup-email-input"
              data-testid="first-time-email-input"
              type="email"
              value={email}
              onChange={handleEmailChange}
              onBlur={() => validateEmail(email)}
              placeholder="e.g. 24geo181@geohub.edu"
              style={{
                width: '100%',
                minHeight: '44px',
                padding: '10px 38px 10px 14px',
                borderRadius: '14px',
                border: emailError ? '1px solid #D9534F' : '1px solid #DAF1DE',
                backgroundColor: emailError ? 'rgba(217, 83, 79, 0.06)' : '#FFFFFF',
                fontSize: '14px',
                lineHeight: '20px',
                fontWeight: 500,
                color: '#051F20',
                outline: 'none',
              }}
              autoComplete="email"
              required
            />
            {email && !emailError && (
              <CheckCircle2
                size={16}
                style={{ position: 'absolute', right: '12px', top: '14px', color: '#163832' }}
              />
            )}
          </div>
          {emailError ? (
            <p
              className="font-semibold flex items-center gap-1"
              style={{ fontSize: '12px', lineHeight: '16px', color: '#D9534F' }}
            >
              <AlertCircle size={13} />
              <span>{emailError}</span>
            </p>
          ) : (
            <p style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}>
              Used for official notifications, attendance certificates, and workshop passes.
            </p>
          )}
        </div>

        {/* Phone Number Field */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="setup-phone-input"
            className="font-bold flex items-center gap-1.5"
            style={{ fontSize: '12px', lineHeight: '16px', color: '#051F20' }}
          >
            <Phone size={14} style={{ color: '#163832' }} />
            <span>Official Contact Number</span>
            <span style={{ color: '#D9534F' }}>*</span>
          </label>
          <div className="relative flex items-center">
            <div
              className="flex items-center font-bold"
              style={{
                position: 'absolute',
                left: '12px',
                fontSize: '13px',
                color: '#235347',
                borderRight: '1px solid #DAF1DE',
                paddingRight: '10px',
              }}
            >
              <span>+91</span>
            </div>
            <input
              id="setup-phone-input"
              data-testid="first-time-phone-input"
              type="tel"
              value={phone}
              onChange={handlePhoneChange}
              onBlur={() => validatePhone(phone)}
              placeholder="98765 43210"
              style={{
                width: '100%',
                minHeight: '44px',
                padding: '10px 38px 10px 62px',
                borderRadius: '14px',
                border: phoneError ? '1px solid #D9534F' : '1px solid #DAF1DE',
                backgroundColor: phoneError ? 'rgba(217, 83, 79, 0.06)' : '#FFFFFF',
                fontSize: '14px',
                lineHeight: '20px',
                fontFamily: 'monospace',
                fontWeight: 600,
                color: '#051F20',
                outline: 'none',
              }}
              autoComplete="tel"
              maxLength={10}
              required
            />
            {phone && phone.length === 10 && !phoneError && (
              <CheckCircle2
                size={16}
                style={{ position: 'absolute', right: '12px', top: '14px', color: '#163832' }}
              />
            )}
          </div>
          {phoneError ? (
            <p
              className="font-semibold flex items-center gap-1"
              style={{ fontSize: '12px', lineHeight: '16px', color: '#D9534F' }}
            >
              <AlertCircle size={13} />
              <span>{phoneError}</span>
            </p>
          ) : (
            <p style={{ fontSize: '12px', lineHeight: '16px', color: '#235347' }}>
              Required for SMS OTP authentication, emergency attendance, and squad alerts.
            </p>
          )}
        </div>

        {/* Submission Notice */}
        <div
          className="flex items-start gap-2"
          style={{
            padding: '10px 12px',
            borderRadius: '14px',
            backgroundColor: '#F6FBF7',
            border: '1px solid #DAF1DE',
            fontSize: '12px',
            lineHeight: '17px',
            color: '#163832',
          }}
        >
          <ShieldCheck size={15} style={{ color: '#163832', flexShrink: 0, marginTop: '1px' }} />
          <span>
            All details are saved securely to your institutional record. This setup popup will <strong>not</strong> appear again on your next login.
          </span>
        </div>

        {/* Submit Action Button */}
        <button
          type="submit"
          data-testid="first-time-submit-btn"
          disabled={isSubmitting}
          className="update-modal-btn-primary w-full"
          style={{ minHeight: '48px', height: '48px', marginTop: '4px' }}
        >
          {isSubmitting ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>Activating Profile...</span>
            </>
          ) : (
            <>
              <span>Complete Setup & Continue</span>
              <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>
    </PopupModal>
  );
};

export default FirstTimeProfileSetupModal;
