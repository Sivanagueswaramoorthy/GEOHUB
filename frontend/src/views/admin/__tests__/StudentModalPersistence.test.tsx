import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StudentFormModal } from '../modals/StudentFormModal';
import { FacultyFormModal } from '../modals/FacultyFormModal';

describe('SuperAdmin Form Modals Awaited Persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('StudentFormModal awaits onSave, uses roll-based fallback email, and stays open showing error on failure', async () => {
    const onClose = vi.fn();
    const onSave = vi.fn().mockRejectedValueOnce(new Error("User with roll number '24GEO901' already exists."));

    render(
      <StudentFormModal
        isOpen={true}
        onClose={onClose}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('e.g. 24GEO055'), {
      target: { value: '24geo901' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. Priya Sharma'), {
      target: { value: 'New Scholar' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add student/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          roll_no: '24GEO901',
          name: 'New Scholar',
          email: '24geo901@geohub.edu',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/24GEO901.*already exists/i)).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();

    // Retry succeeding closes cleanly
    onSave.mockResolvedValueOnce({ id: 'u_901' });
    fireEvent.click(screen.getByRole('button', { name: /add student/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('FacultyFormModal awaits onSave and keeps modal open showing error on rejection', async () => {
    const onClose = vi.fn();
    const onSave = vi.fn().mockRejectedValueOnce(new Error('Duplicate faculty email'));

    render(
      <FacultyFormModal
        isOpen={true}
        onClose={onClose}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('e.g. Dr. Sarah Jenkins'), {
      target: { value: 'Dr. Test Advisor' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. FAC01'), {
      target: { value: 'FAC99' },
    });
    fireEvent.click(screen.getByRole('button', { name: /confirm advisor provisioning/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          roll_no: 'FAC99',
          name: 'Dr. Test Advisor',
          email: 'fac99@geohub.edu',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Duplicate faculty email/i)).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
