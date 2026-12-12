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
  const mockUpdateScholarProfile = vi.fn();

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
      updateScholarProfile: mockUpdateScholarProfile,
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

  it('awaits updateScholarProfile when editing scholar profile and keeps modal open on rejection', async () => {
    mockUpdateScholarProfile.mockRejectedValueOnce(new Error('Permission denied in DB'));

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

    fireEvent.click(screen.getByTestId('btn-edit-member-u_stu1'));
    const nameInput = screen.getByDisplayValue('Ananya Verma');
    fireEvent.change(nameInput, { target: { value: 'Ananya Edited' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(mockUpdateScholarProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          userIdOrRollNo: '24GEO001',
          name: 'Ananya Edited',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Permission denied in DB/i)).toBeTruthy();
    });
    expect(mockOnLogAudit).not.toHaveBeenCalled();

    // Now resolve cleanly
    mockUpdateScholarProfile.mockResolvedValueOnce({
      uid: 'u_stu1',
      rollNo: '24GEO001',
      name: 'Ananya Edited',
      role: 'student',
    });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(mockOnLogAudit).toHaveBeenCalledWith(
        'Member Directory',
        expect.stringContaining('Updated scholar profile for Ananya Edited')
      );
    });
  });

  it('awaits removeMember when Faculty confirms removing a scholar', async () => {
    mockRemoveMember.mockResolvedValueOnce(undefined);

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

    fireEvent.click(screen.getByTestId('btn-remove-member-u_stu1'));
    const confirmBtns = screen.getAllByRole('button', { name: /confirm|remove/i });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);

    await waitFor(() => {
      expect(mockRemoveMember).toHaveBeenCalledWith('24GEO001');
    });
  });

  it('displays pending-sync warning banner when offline enrollments exist and triggers flushPendingUserSync on click', async () => {
    const mockFlush = vi.fn().mockResolvedValueOnce(2);
    const currentMock = vi.mocked(useApp).mock.results[0]?.value;
    vi.mocked(useApp).mockReturnValue({
      ...(currentMock || {
        users: [],
        setUsers: vi.fn(),
        enrollScholar: mockEnrollScholar,
        enrollScholarsBatch: mockEnrollScholarsBatch,
        removeMember: mockRemoveMember,
        updateScholarProfile: mockUpdateScholarProfile,
        showToast: mockShowToast,
        setCurrentUser: vi.fn(),
      }),
      pendingSyncCount: 2,
      flushPendingUserSync: mockFlush,
    } as any);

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

    const banner = screen.getByTestId('pending-sync-banner');
    expect(banner.textContent).toContain('2 scholar(s) saved only on this phone');
    fireEvent.click(screen.getByRole('button', { name: /sync now to cloud/i }));

    await waitFor(() => {
      expect(mockFlush).toHaveBeenCalledTimes(1);
    });
  });
});
