import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { TreasuryScreen } from '../operations/screens/TreasuryScreen';
import { CampaignsView } from '../campaigns/CampaignsView';
import { MembersDirectoryView } from '../members/MembersDirectoryView';
import { ClubEventsView } from '../events/ClubEventsView';
import { MyQrView } from '../qr/MyQrView';
import { useApp } from '../../context/AppContext';
import { apiClient } from '../../api/client';

vi.mock('../../context/AppContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../context/AppContext')>();
  return {
    ...actual,
    useApp: vi.fn(),
  };
});

vi.mock('../../api/client', () => ({
  apiClient: {
    getToken: vi.fn(() => 'real_jwt_token_123'),
    generateQrToken: vi.fn().mockResolvedValue({
      token: 'srv_qr_abc123',
      expires_at: '2026-12-23T12:00:00Z',
      phase: 'exit',
    }),
  },
}));

describe('Round 3 Workflow UI Wiring', () => {
  const mockCheckBudgetRequest = vi.fn().mockResolvedValue(true);
  const mockApproveBudgetRequest = vi.fn().mockResolvedValue(true);
  const mockRejectBudgetRequest = vi.fn().mockResolvedValue(true);
  const mockSubmitPostForApproval = vi.fn().mockResolvedValue(true);
  const mockApprovePost = vi.fn().mockResolvedValue(true);
  const mockRejectPost = vi.fn().mockResolvedValue(true);
  const mockMarkPostPublished = vi.fn();
  const mockApprovePendingUser = vi.fn().mockResolvedValue(true);
  const mockRejectPendingUser = vi.fn().mockResolvedValue(true);
  const mockReturnEventToDraft = vi.fn().mockResolvedValue({ success: true, message: 'Returned' });
  const mockPublishEventOtp = vi.fn();
  const mockShowToast = vi.fn();

  const baseAppState = (role: string) => ({
    currentUser: {
      uid: `u_${role}`,
      rollNo: role.toUpperCase(),
      name: `Test ${role}`,
      email: `${role}@geohub.edu`,
      role,
      team: 'Management',
      isVolunteer: true,
      status: 'active',
    },
    users: [
      {
        uid: 'u_pending_1',
        rollNo: '25GEO099',
        name: 'Pending Student',
        email: '25geo099@geohub.edu',
        role: 'student',
        department: 'Geoinformatics',
        yearOfStudy: '1st Year',
        team: 'General',
        isVolunteer: true,
        status: 'pending',
      },
      {
        uid: 'u_active_1',
        rollNo: '24GEO001',
        name: 'Active Scholar',
        email: '24geo001@geohub.edu',
        role: 'volunteer',
        department: 'Geoinformatics',
        yearOfStudy: '2nd Year',
        team: 'Management',
        isVolunteer: true,
        status: 'active',
      },
    ],
    events: [
      {
        id: 'ev_sub_1',
        title: 'Submitted GIS Workshop',
        description: 'Workshop awaiting sanction',
        category: 'Workshop',
        eventType: 'internal',
        venue: 'Lab 101',
        startDate: '2026-12-28T10:00:00Z',
        endDate: '2026-12-28T12:00:00Z',
        status: 'submitted',
        capacity: 100,
        registeredUserIds: ['u_active_1'],
        volunteerIds: [],
        budget: 5000,
        createdBy: 'u_coordinator',
      },
      {
        id: 'ev_ext_1',
        title: 'External Field Survey',
        description: 'Two-phase attendance survey',
        category: 'Field',
        eventType: 'external',
        venue: 'City Lake',
        startDate: '2026-12-29T09:00:00Z',
        endDate: '2026-12-29T16:00:00Z',
        status: 'approved',
        capacity: 80,
        registeredUserIds: ['u_active_1'],
        volunteerIds: [],
        budget: 8000,
        createdBy: 'u_coordinator',
      },
      {
        id: 'ev_ret_1',
        title: 'Returned Draft Event',
        description: 'Needs budget revision',
        category: 'Workshop',
        eventType: 'internal',
        venue: 'Auditorium',
        startDate: '2026-12-30T10:00:00Z',
        endDate: '2026-12-30T12:00:00Z',
        status: 'draft',
        returnReason: 'Clarify venue booking confirmation',
        capacity: 60,
        registeredUserIds: [],
        volunteerIds: [],
        budget: 3000,
        createdBy: 'u_coordinator',
      },
    ],
    posts: [
      {
        id: 'post_draft',
        eventTitle: 'Draft Event',
        platform: 'Instagram',
        status: 'draft',
        caption: 'Draft poster caption',
        scheduledDate: '2026-12-25',
        scheduledTime: '11:00',
        createdAt: '2026-12-20T00:00:00Z',
      },
      {
        id: 'post_pending',
        eventTitle: 'Pending Event',
        platform: 'Instagram',
        status: 'pending_approval',
        caption: 'Pending approval poster caption',
        scheduledDate: '2026-12-26',
        scheduledTime: '11:00',
        createdAt: '2026-12-21T00:00:00Z',
      },
      {
        id: 'post_approved',
        eventTitle: 'Approved Event',
        platform: 'Instagram',
        status: 'approved',
        caption: 'Approved ready-to-publish poster',
        scheduledDate: '2026-12-27',
        scheduledTime: '11:00',
        createdAt: '2026-12-22T00:00:00Z',
      },
      {
        id: 'post_rejected',
        eventTitle: 'Rejected Event',
        platform: 'Instagram',
        status: 'rejected',
        reviewReason: 'Missing club logo in footer',
        caption: 'Rejected poster needing edits',
        scheduledDate: '2026-12-28',
        scheduledTime: '11:00',
        createdAt: '2026-12-22T00:00:00Z',
      },
    ],
    dailyNews: [],
    attendance: [],
    selectedEventId: null,
    setSelectedEventId: vi.fn(),
    setActiveTab: vi.fn(),
    registerForEvent: vi.fn(),
    createEvent: vi.fn(),
    cancelEvent: vi.fn(),
    refreshCloudData: vi.fn(),
    isSyncing: false,
    syncStatus: 'connected',
    requestBudgetChange: vi.fn(),
    checkBudgetRequest: mockCheckBudgetRequest,
    approveBudgetRequest: mockApproveBudgetRequest,
    rejectBudgetRequest: mockRejectBudgetRequest,
    addPost: vi.fn(),
    addDailyNews: vi.fn(),
    submitPostForApproval: mockSubmitPostForApproval,
    approvePost: mockApprovePost,
    rejectPost: mockRejectPost,
    markPostPublished: mockMarkPostPublished,
    approvePendingUser: mockApprovePendingUser,
    rejectPendingUser: mockRejectPendingUser,
    returnEventToDraft: mockReturnEventToDraft,
    publishEventOtp: mockPublishEventOtp,
    changeStudentPost: vi.fn(),
    updateUserRoleAndTeam: vi.fn(),
    showToast: mockShowToast,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('TreasuryScreen: Treasurer checks pending request; Coordinator approves only checked; faculty & super_admin cannot approve', async () => {
    const requests = [
      {
        id: 'br_pending',
        title: 'Drone Batteries',
        event: 'External Field Survey',
        amount: 4000,
        category: 'Equipment',
        requesterId: 'u_req',
        requesterName: 'Tech Lead',
        status: 'Pending' as const,
        date: '2026-12-23',
      },
      {
        id: 'br_checked',
        title: 'Banner Printing',
        event: 'Submitted GIS Workshop',
        amount: 1500,
        category: 'Printing',
        requesterId: 'u_req',
        requesterName: 'Promo Lead',
        status: 'Checked' as const,
        date: '2026-12-23',
      },
    ];

    // 1. Treasurer checks pending request
    const tState = baseAppState('treasurer');
    vi.mocked(useApp).mockReturnValue(tState as any);
    const { rerender } = render(
      <TreasuryScreen
        readOnly={false}
        canApprove={false}
        budgetRequests={requests}
        setBudgetRequests={vi.fn()}
        onLogAudit={vi.fn()}
        currentUser={tState.currentUser}
      />
    );
    fireEvent.click(screen.getByTestId('btn-check-budget-br_pending'));
    await waitFor(() => expect(mockCheckBudgetRequest).toHaveBeenCalledWith('br_pending'));
    expect(screen.queryByTestId('btn-approve-budget-br_checked')).toBeNull();

    // 2. Coordinator approves only Checked, not Pending
    const cState = baseAppState('coordinator');
    vi.mocked(useApp).mockReturnValue(cState as any);
    rerender(
      <TreasuryScreen
        readOnly={false}
        canApprove={true}
        budgetRequests={requests}
        setBudgetRequests={vi.fn()}
        onLogAudit={vi.fn()}
        currentUser={cState.currentUser}
      />
    );
    expect(screen.queryByTestId('btn-approve-budget-br_pending')).toBeNull();
    expect(screen.getByTestId('btn-approve-budget-br_checked')).toBeTruthy();

    // 3. Faculty & SuperAdmin never see Approve even if prop canApprove=true
    for (const blockedRole of ['faculty', 'super_admin']) {
      const bState = baseAppState(blockedRole);
      vi.mocked(useApp).mockReturnValue(bState as any);
      rerender(
        <TreasuryScreen
          readOnly={false}
          canApprove={true}
          budgetRequests={requests}
          setBudgetRequests={vi.fn()}
          onLogAudit={vi.fn()}
          currentUser={bState.currentUser}
        />
      );
      expect(screen.queryByTestId('btn-approve-budget-br_pending')).toBeNull();
      expect(screen.queryByTestId('btn-approve-budget-br_checked')).toBeNull();
    }
  });

  it('CampaignsView: enforces submit -> Management approve/reject (mandatory reason) -> publish, blocking super_admin', async () => {
    // Promotion submits draft, sees rejection reason, publishes only approved
    vi.mocked(useApp).mockReturnValue(baseAppState('promotion') as any);
    const { rerender } = render(<CampaignsView />);

    fireEvent.click(screen.getByTestId('btn-submit-post-post_draft'));
    await waitFor(() => expect(mockSubmitPostForApproval).toHaveBeenCalledWith('post_draft'));
    expect(screen.getByTestId('post-review-reason-post_rejected').textContent).toContain('Missing club logo');
    expect(screen.queryByTestId('btn-publish-post-post_draft')).toBeNull();
    expect(screen.queryByTestId('btn-publish-post-post_pending')).toBeNull();
    fireEvent.click(screen.getByTestId('btn-publish-post-post_approved'));
    expect(mockMarkPostPublished).toHaveBeenCalledWith('post_approved');

    // Management Lead approves & rejects pending_approval with mandatory reason
    vi.mocked(useApp).mockReturnValue(baseAppState('management') as any);
    rerender(<CampaignsView />);
    fireEvent.click(screen.getByTestId('btn-approve-post-post_pending'));
    await waitFor(() => expect(mockApprovePost).toHaveBeenCalledWith('post_pending'));

    fireEvent.click(screen.getByTestId('btn-reject-post-post_pending'));
    const confirmRejectBtn = screen.getByTestId('btn-confirm-reject-post') as HTMLButtonElement;
    expect(confirmRejectBtn.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('post-reject-reason-input'), {
      target: { value: 'Fix date typography' },
    });
    expect(confirmRejectBtn.disabled).toBe(false);
    fireEvent.click(confirmRejectBtn);
    await waitFor(() => expect(mockRejectPost).toHaveBeenCalledWith('post_pending', 'Fix date typography'));

    // SuperAdmin cannot approve or reject posters
    vi.mocked(useApp).mockReturnValue(baseAppState('super_admin') as any);
    rerender(<CampaignsView />);
    expect(screen.queryByTestId('btn-approve-post-post_pending')).toBeNull();
    expect(screen.queryByTestId('btn-reject-post-post_pending')).toBeNull();
  });

  it('MembersDirectoryView: shows Pending filter and wires Approve/Reject buttons', async () => {
    vi.mocked(useApp).mockReturnValue(baseAppState('coordinator') as any);
    render(<MembersDirectoryView />);

    const pendingChip = screen.getByTestId('filter-pending-members');
    expect(pendingChip.textContent).toContain('Pending (1)');
    fireEvent.click(pendingChip);

    expect(screen.getByText('Pending Student')).toBeTruthy();
    expect(screen.queryByText('Active Scholar')).toBeNull();

    fireEvent.click(screen.getByTestId('btn-approve-member-u_pending_1'));
    await waitFor(() => expect(mockApprovePendingUser).toHaveBeenCalledWith('u_pending_1'));

    fireEvent.click(screen.getByTestId('btn-reject-member-u_pending_1'));
    await waitFor(() => expect(mockRejectPendingUser).toHaveBeenCalledWith('u_pending_1'));
  });

  it('ClubEventsView: allows approver to return submitted event with mandatory reason and shows banner on returned draft', async () => {
    const state = baseAppState('faculty');
    state.selectedEventId = 'ev_sub_1' as any;
    vi.mocked(useApp).mockReturnValue(state as any);
    const { rerender } = render(<ClubEventsView />);

    fireEvent.click(screen.getByTestId('btn-return-event-draft'));
    const confirmBtn = screen.getByRole('button', { name: /Confirm Return/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('event-return-reason-input'), {
      target: { value: 'Attach lab permission letter' },
    });
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);
    await waitFor(() =>
      expect(mockReturnEventToDraft).toHaveBeenCalledWith('ev_sub_1', 'Attach lab permission letter')
    );

    const retState = baseAppState('coordinator');
    retState.selectedEventId = 'ev_ret_1' as any;
    vi.mocked(useApp).mockReturnValue(retState as any);
    rerender(<ClubEventsView />);
    expect(screen.getByTestId('event-return-reason-banner').textContent).toContain(
      'Clarify venue booking confirmation'
    );
  });

  it('MyQrView: shows Entry/Exit toggle only for external events and requests exit QR token', async () => {
    const intState = baseAppState('volunteer');
    intState.selectedEventId = 'ev_sub_1' as any;
    vi.mocked(useApp).mockReturnValue(intState as any);
    const first = render(<MyQrView />);
    expect(screen.queryByTestId('qr-phase-toggle')).toBeNull();
    first.unmount();

    const extState = baseAppState('volunteer');
    extState.selectedEventId = 'ev_ext_1' as any;
    vi.mocked(useApp).mockReturnValue(extState as any);
    render(<MyQrView />);

    expect(screen.getByTestId('qr-phase-toggle')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-qr-phase-exit'));
    fireEvent.click(screen.getByTestId('btn-generate-qr'));
    await waitFor(() => expect(apiClient.generateQrToken).toHaveBeenCalledWith('ev_ext_1', 'exit'));
  });
});
