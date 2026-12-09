import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { VolunteerScanView } from '../VolunteerScanView';
import * as qrDecoder from '../../../utils/qrDecoder';

const mockUseApp = vi.fn();

vi.mock('../../../context/AppContext', () => ({
  useApp: () => mockUseApp(),
}));

describe('VolunteerScanView Registration-Gated OTP & QR Scanner', () => {
  const registeredEvent = {
    id: 'evt_survey_01',
    title: 'Drone Field Survey 2026',
    status: 'live',
    eventType: 'internal',
    registeredUserIds: ['u_stu_reg'],
    assignedScannerUserIds: ['u_staff_01'],
    entryOtp: '741852',
    otpExpiresAt: Date.now() + 60_000,
  };

  let mockMarkAttendanceWithOtp: ReturnType<typeof vi.fn>;
  let mockRecordAttendance: ReturnType<typeof vi.fn>;

  const buildContextValue = (userId: string, name: string, rollNo: string) => {
    mockMarkAttendanceWithOtp = vi.fn(({ eventId, studentId, otp }) => {
      if (eventId === registeredEvent.id && otp === '741852') {
        if (!registeredEvent.registeredUserIds.includes(studentId)) {
          return {
            valid: false,
            status: 'Not marked',
            code: 'not_registered',
            error: `Not registered for "${registeredEvent.title}". Only registered students can mark attendance.`,
          };
        }
        return {
          valid: true,
          status: 'Completed',
          code: 'success',
        };
      }
      return {
        valid: false,
        status: 'Not marked',
        code: 'invalid_or_expired',
        error: 'Invalid or expired OTP',
      };
    });

    mockRecordAttendance = vi.fn(() => ({ success: true, message: 'Verified' }));

    return {
      currentUser: {
        uid: userId,
        name,
        rollNo,
        role: 'student',
        email: `${rollNo.toLowerCase()}@college.edu`,
      },
      events: [registeredEvent],
      users: [
        { uid: 'u_stu_reg', name: 'Registered Scholar', rollNo: '24GEO101', role: 'student' },
        { uid: 'u_stu_unreg', name: 'Unregistered Scholar', rollNo: '24GEO999', role: 'student' },
        { uid: 'u_staff_01', name: 'Staff Host', rollNo: 'FAC01', role: 'coordinator' },
      ],
      attendance: [],
      recordAttendance: mockRecordAttendance,
      markAttendanceWithOtp: mockMarkAttendanceWithOtp,
      refreshCloudData: vi.fn().mockResolvedValue(undefined),
      setActiveTab: vi.fn(),
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const enterOtpAndSubmit = async (digits: string) => {
    fireEvent.click(screen.getByRole('button', { name: /use otp/i }));
    for (const d of digits.split('')) {
      fireEvent.click(screen.getByRole('button', { name: d }));
    }
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
  };

  it('marks Present when a registered student enters the staff-generated event OTP', async () => {
    mockUseApp.mockReturnValue(buildContextValue('u_stu_reg', 'Registered Scholar', '24GEO101'));
    render(<VolunteerScanView />);

    await enterOtpAndSubmit('741852');

    await waitFor(() => {
      expect(screen.getByText(/Attendance Updated Successfully/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Present • Verified/i)).toBeInTheDocument();
    expect(screen.getByText(/Drone Field Survey 2026/i)).toBeInTheDocument();
    expect(mockMarkAttendanceWithOtp).toHaveBeenCalledWith({
      eventId: 'evt_survey_01',
      studentId: 'u_stu_reg',
      otp: '741852',
      phase: 'entry',
    });
  });

  it('blocks an unregistered student entering valid event OTP with "Not Registered for This Event"', async () => {
    mockUseApp.mockReturnValue(buildContextValue('u_stu_unreg', 'Unregistered Scholar', '24GEO999'));
    render(<VolunteerScanView />);

    await enterOtpAndSubmit('741852');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Not Registered for This Event/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/You are not registered for "Drone Field Survey 2026"/i)).toBeInTheDocument();
    expect(screen.queryByText(/Attendance Updated Successfully/i)).not.toBeInTheDocument();
    expect(mockRecordAttendance).not.toHaveBeenCalled();
  });

  it('decodes uploaded event QR image via qrDecoder and enforces registration', async () => {
    const spy = vi
      .spyOn(qrDecoder, 'decodeQrFromImageFile')
      .mockResolvedValue('GEO-PASS:evt_survey_01:u_staff_01:seed123:FAC01:741852');

    // First test with unregistered user scanning staff's Event QR
    mockUseApp.mockReturnValue(buildContextValue('u_stu_unreg', 'Unregistered Scholar', '24GEO999'));
    const { unmount } = render(<VolunteerScanView />);

    const fileInput = screen.getByTestId('qr-image-upload-input');
    const mockFile = new File(['qr-bytes'], 'event-qr.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Not Registered for This Event/i })).toBeInTheDocument();
    });
    expect(spy).toHaveBeenCalledTimes(1);
    unmount();

    // Now test with registered user scanning exact same QR image
    mockUseApp.mockReturnValue(buildContextValue('u_stu_reg', 'Registered Scholar', '24GEO101'));
    render(<VolunteerScanView />);
    const fileInputReg = screen.getByTestId('qr-image-upload-input');
    fireEvent.change(fileInputReg, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Attendance Updated Successfully/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Verification confirmed via QR Scan/i)).toBeInTheDocument();
    spy.mockRestore();
  });
});
