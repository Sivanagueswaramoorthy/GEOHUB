import '@testing-library/jest-dom/vitest';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PopupModal } from '../PopupModal';
import { ConfirmDialog } from '../ConfirmDialog';
import { BottomSheet } from '../BottomSheet';

describe('PopupModal & Unified Blur Backdrop System', () => {
  beforeEach(() => {
    document.body.style.overflow = '';
    vi.clearAllMocks();
  });

  it('portals dialog directly into document.body with blurred backdrop attributes', () => {
    const { container } = render(
      <div data-testid="parent-wrapper">
        <PopupModal
          isOpen={true}
          onClose={vi.fn()}
          title="Portal Test"
          subtitle="Frosted backdrop"
          testId="popup-portal-test"
          layer="popup"
          size="md"
        >
          <p>Popup body content</p>
        </PopupModal>
      </div>
    );

    // Must not render inside parent wrapper (escaped transform stacking context)
    const wrapper = container.querySelector('[data-testid="parent-wrapper"]');
    expect(wrapper?.querySelector('[data-testid="popup-portal-test"]')).toBeNull();

    // Must render inside document.body
    const dialog = screen.getByTestId('popup-portal-test');
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('data-layer', 'popup');
    expect(dialog).toHaveClass('geohub-popup-backdrop');
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('closes on backdrop click and Escape key when dismissible, and blocks when non-dismissible', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <PopupModal
        isOpen={true}
        onClose={onClose}
        title="Dismissible Dialog"
        testId="popup-dismissible"
        dismissible={true}
      >
        <p>Body</p>
      </PopupModal>
    );

    fireEvent.click(screen.getByTestId('popup-dismissible'));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);

    onClose.mockClear();
    rerender(
      <PopupModal
        isOpen={true}
        onClose={onClose}
        title="Mandatory Dialog"
        testId="popup-mandatory"
        layer="mandatory"
        dismissible={false}
      >
        <p>Mandatory Body</p>
      </PopupModal>
    );

    expect(screen.queryByRole('button', { name: /close dialog/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('popup-mandatory'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('layers ConfirmDialog above BottomSheet and preserves scroll lock until all popups close', () => {
    const { rerender } = render(
      <>
        <BottomSheet isOpen={true} onClose={vi.fn()} title="Profile Sheet">
          <p>Sheet content</p>
        </BottomSheet>
        <ConfirmDialog
          isOpen={true}
          onClose={vi.fn()}
          onConfirm={vi.fn()}
          title="Log out?"
          message="Confirm sign out"
        />
      </>
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(2);

    const confirmBackdrop = document.body.querySelector('[data-layer="confirm"]');
    expect(confirmBackdrop).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    // Close only ConfirmDialog -> BottomSheet remains open, body scroll remains locked
    rerender(
      <>
        <BottomSheet isOpen={true} onClose={vi.fn()} title="Profile Sheet">
          <p>Sheet content</p>
        </BottomSheet>
        <ConfirmDialog
          isOpen={false}
          onClose={vi.fn()}
          onConfirm={vi.fn()}
          title="Log out?"
          message="Confirm sign out"
        />
      </>
    );
    expect(document.body.style.overflow).toBe('hidden');

    // Close BottomSheet -> body scroll lock cleanly released
    rerender(
      <>
        <BottomSheet isOpen={false} onClose={vi.fn()} title="Profile Sheet">
          <p>Sheet content</p>
        </BottomSheet>
        <ConfirmDialog
          isOpen={false}
          onClose={vi.fn()}
          onConfirm={vi.fn()}
          title="Log out?"
          message="Confirm sign out"
        />
      </>
    );
    expect(document.body.style.overflow).toBe('');
  });
});
