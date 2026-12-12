import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { MemberDirectoryScreen } from '../screens/MemberDirectoryScreen';
import { useApp } from '../../../context/AppContext';

vi.mock('../../../context/AppContext', () => ({
  useApp: vi.fn(),
}));

vi.mock('../../../api/client', () => ({
  apiClient: {
    setUserRole: vi.fn().mockResolvedValue({}),
  },
}));

describe('MemberDirectoryScreen DB-Backed Enrollment & Error Handling', () => {
  const mockShowToast = vi.fn();
  const mockOnLogAudit = vi.fn();
  const mockEnrollScholar = vi.fn();
  const mockEnrollScholarsBatch = vi.fn();
  const mockRemoveMember = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useApp).mockReturnValue({
      users: [
        {
          uid: 'u_fac1',
          rollNo: 'FAC01',
          name: 'Dr. Faculty',
          email: 'fac01@geohub.edu',
          role: 'faculty',
          post: 'Faculty Advisor',
          team: 'No Squad',
        },
        {
          uid: 'u_stu1',
          rollNo: '24GEO001',
          name: 'Ananya Verma',
          email: '24geo001@geohub.edu',
          role: 'student',
          post: 'Member',
          team: 'No Squad',
        },
      ],
      setUsers: vi.fn(),
      enrollScholar: mockEnrollScholar,
      enrollScholarsBatch: mockEnrollScholarsBatch,
      removeMember: mockRemoveMember,
      showToast: mockShowToast,
      setCurrentUser: vi.fn(),
    } as any);
  });

  it('awaits enrollScholar for Faculty adding a student and displays synced DB feedback', async () => {
    mockEnrollScholar.mockResolvedValueOnce({
      uid: 'u_new_1',
      rollNo: '24GEO777',
      name: 'Friend Scholar',
      email: '24geo777@geohub.edu',
      role: 'student',
      post: 'Member',
      team: 'No Squad',
      syncedToDb: true,
    });

    render(
      <MemberDirectoryScreen
        readOnly={false}
        currentUser={{
          uid: 'u_fac1',
          rollNo: 'FAC01',
          name: 'Dr. Faculty',
          email: 'fac01@geohub.edu',
          role: 'faculty',
          post: 'Faculty Advisor',
        } as any}
        onLogAudit={mockOnLogAudit}
      />
    );

    fireEvent.click(screen.getByTestId('btn-add-member'));

    fireEvent.change(screen.getByPlaceholderText('e.g. 24GEO002'), {
      target: { value: '24geo777' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. Liam Washington'), {
      target: { value: 'Friend Scholar' },
    });

    fireEvent.click(screen.getByRole('button', { name: /confirm enrollment/i }));

    await waitFor(() => {
      expect(mockEnrollScholar).toHaveBeenCalledWith(
        expect.objectContaining({
          rollNo: '24GEO777',
          name: 'Friend Scholar',
          role: 'student',
          squad: 'No Squad',
          post: 'Member',
        })
      );
    });

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringContaining('enrolled in database')
      );
    });
  });

  it('keeps form open and shows inline error instead of faking local success on duplicate rejection', async () => {
    mockEnrollScholar.mockRejectedValueOnce(
      new Error('Roll number 24GEO001 is already registered.')
    );

    render(
      <MemberDirectoryScreen
        readOnly={false}
        currentUser={{
          uid: 'u_fac1',
          rollNo: 'FAC01',
          name: 'Dr. Faculty',
          email: 'fac01@geohub.edu',
          role: 'faculty',
          post: 'Faculty Advisor',
        } as any}
        onLogAudit={mockOnLogAudit}
      />
    );

    fireEvent.click(screen.getByTestId('btn-add-member'));
    fireEvent.change(screen.getByPlaceholderText('e.g. 24GEO002'), {
      target: { value: '24GEO001' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. Liam Washington'), {
      target: { value: 'Duplicate User' },
    });
    fireEvent.click(screen.getByRole('button', { name: /confirm enrollment/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Roll number 24GEO001 is already registered/i)
      ).toBeTruthy();
    });
    expect(mockOnLogAudit).not.toHaveBeenCalled();
  });

  it('uses bulk database enrollment via enrollScholarsBatch', async () => {
    mockEnrollScholarsBatch.mockResolvedValueOnce({
      created: [
        { uid: 'u_b1', rollNo: '24GEO801', name: 'Scholar 24GEO801' },
        { uid: 'u_b2', rollNo: '24GEO802', name: 'Scholar 24GEO802' },
      ],
      skippedRollNos: [],
      syncedToDb: true,
    });

    render(
      <MemberDirectoryScreen
        readOnly={false}
        currentUser={{
          uid: 'u_fac1',
          rollNo: 'FAC01',
          name: 'Dr. Faculty',
          email: 'fac01@geohub.edu',
          role: 'faculty',
          post: 'Faculty Advisor',
        } as any}
        onLogAudit={mockOnLogAudit}
      />
    );

    fireEvent.click(screen.getByTestId('btn-add-member'));
    fireEvent.click(screen.getByRole('button', { name: /bulk range/i }));

    fireEvent.change(screen.getByPlaceholderText('e.g. 24GEO'), {
      target: { value: '24GEO' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. 001'), {
      target: { value: '801' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. 030'), {
      target: { value: '802' },
    });

    fireEvent.click(screen.getByRole('button', { name: /enroll 2 scholars/i }));

    await waitFor(() => {
      expect(mockEnrollScholarsBatch).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ rollNo: '24GEO801', role: 'student' }),
          expect.objectContaining({ rollNo: '24GEO802', role: 'student' }),
        ])
      );
    });
  });
});
