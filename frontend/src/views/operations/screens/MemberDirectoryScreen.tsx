import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Search,
  Filter,
  Plus,
  Edit2,
  Trash2,
  Shield,
  UserCheck,
  CheckCircle2,
  Mail,
  Award,
  ChevronLeft,
  GraduationCap,
  Building,
  Key,
  Layers,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import {
  AnimatedNumber,
  ConfirmDialog,
  SearchField,
  EmptyState,
  FilterDropdownMenu,
  PopupModal,
} from '../../../components/shared';
import { canAddSquadMember, canRemoveMember } from '../../../core/permissions';
import { useApp } from '../../../context/AppContext';
import { apiClient } from '../../../api/client';

export interface ScholarRecord {
  uid: string;
  name: string;
  role: string;
  squad: string;
  isLead: boolean;
  post: string;
  email: string;
  rollNo?: string;
  department?: string;
  yearOfStudy?: string;
}

export interface OfficialPostOption {
  post: string;
  role: string;
  defaultSquad: string;
  label: string;
  uiTitle: string;
}

export const OFFICIAL_POSTS: OfficialPostOption[] = [
  {
    post: 'Member',
    role: 'student',
    defaultSquad: 'No Squad',
    label: 'Member',
    uiTitle: 'Campus Scholar Portal & Digital Pass',
  },
  {
    post: 'Club President',
    role: 'coordinator',
    defaultSquad: 'Management',
    label: 'Club President',
    uiTitle: 'Chapter President & Executive Operations',
  },
  {
    post: 'Faculty Advisor',
    role: 'faculty',
    defaultSquad: 'No Squad',
    label: 'Faculty Advisor',
    uiTitle: 'Institutional Oversight & Faculty Portal',
  },
];

export const OFFICIAL_SQUADS = [
  'No Squad',
  'Documentation',
  'Promotion',
  'Treasury',
  'Management',
] as const;

export type OfficialSquad = (typeof OFFICIAL_SQUADS)[number];

export interface ResolvedAccess {
  post: string;
  role: string;
  squad: string;
  uiTitle: string;
  description: string;
}

export const resolveRoleAndUI = (post: string, squad: string, baseRole?: string): ResolvedAccess => {
  const p = (post || '').toLowerCase().trim();
  const s = (squad || '').toLowerCase().trim();

  if (p === 'faculty advisor' || p.includes('faculty') || p.includes('advisor') || baseRole === 'faculty') {
    return {
      post: 'Faculty Advisor',
      role: 'faculty',
      squad: squad || 'No Squad',
      uiTitle: 'Institutional Oversight & Faculty Portal',
      description: 'Institutional Faculty Sign-offs & Administrative Desk',
    };
  }

  if (p === 'club president' || (p.includes('president') && !p.includes('vice')) || baseRole === 'coordinator' || baseRole === 'admin') {
    return {
      post: 'Club President',
      role: 'coordinator',
      squad: squad || 'Management',
      uiTitle: 'Chapter President & Executive Operations',
      description: 'Executive Cockpit, Member Management & Operations',
    };
  }

  // Member - squad determines role & interface
  if (s === 'documentation') {
    return {
      post: 'Member',
      role: 'documentation',
      squad: 'Documentation',
      uiTitle: 'Documentation Studio & Archival',
      description: 'Documentation Studio, Minutes & Archival Ledger',
    };
  }
  if (s === 'promotion') {
    return {
      post: 'Member',
      role: 'promotion',
      squad: 'Promotion',
      uiTitle: 'Promotion Campaigns & Media',
      description: 'Campaigns, Media & Public Broadcasts Desk',
    };
  }
  if (s === 'treasury') {
    return {
      post: 'Member',
      role: 'treasurer',
      squad: 'Treasury',
      uiTitle: 'Finance Desk & Ledger',
      description: 'Budget Approvals, Ledger & Finance Desk',
    };
  }
  if (s === 'management' || s === 'vice president') {
    return {
      post: 'Member',
      role: 'management',
      squad: 'Management',
      uiTitle: 'Operations & Squad Lead Management',
      description: 'Operations Coordination & Squad Management',
    };
  }

  return {
    post: 'Member',
    role: 'student',
    squad: 'No Squad',
    uiTitle: 'Campus Scholar Portal & Digital Pass',
    description: 'Campus Scholar Portal, Member Events & Digital ID',
  };
};

export const matchPostOption = (post?: string, role?: string): OfficialPostOption => {
  const p = (post || '').toLowerCase().trim();
  const r = (role || '').toLowerCase().trim();

  if (p === 'faculty advisor' || p.includes('faculty') || p.includes('advisor') || r === 'faculty') {
    return OFFICIAL_POSTS[2];
  }
  if (p === 'club president' || (p.includes('president') && !p.includes('vice')) || r === 'coordinator' || r === 'admin') {
    return OFFICIAL_POSTS[1];
  }
  return OFFICIAL_POSTS[0];
};

export const isSuperAdminAccount = (u: any): boolean => {
  if (!u) return false;
  const role = (u.role || '').toLowerCase().trim();
  const roll = (u.rollNo || '').toUpperCase().trim();
  const uid = (u.uid || '').toLowerCase().trim();
  const email = (u.email || '').toLowerCase().trim();
  const name = (u.name || '').toLowerCase().trim();
  const post = (u.post || '').toLowerCase().trim();

  return (
    role === 'super_admin' ||
    roll === 'SA01' ||
    uid === 'sa01' ||
    uid.includes('sa01') ||
    email.includes('superadmin') ||
    name.includes('superadmin') ||
    post.includes('superadmin') ||
    post.includes('system admin')
  );
};

export interface MemberDirectoryScreenProps {
  readOnly: boolean;
  onLogAudit: (event: string, action: string) => void;
  currentUser: any;
  onSubViewChange?: (title: string | null, onBack: (() => void) | null) => void;
}

export const MemberDirectoryScreen: React.FC<MemberDirectoryScreenProps> = ({
  readOnly,
  onLogAudit,
  currentUser,
  onSubViewChange,
}) => {
  const [deptFilter, setDeptFilter] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedMemberToEdit, setSelectedMemberToEdit] = useState<ScholarRecord | null>(null);
  const [selectedMemberToRemove, setSelectedMemberToRemove] = useState<ScholarRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Mode for Add Student
  const [enrollMode, setEnrollMode] = useState<'single' | 'bulk'>('single');

  // Form states for Add Student (Single)
  const [newRollNo, setNewRollNo] = useState('');
  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState('Geoinformatics');
  const [newYear, setNewYear] = useState('2nd Year');
  const [newEmail, setNewEmail] = useState('');
  const [newPost, setNewPost] = useState('Member');
  const [newSquad, setNewSquad] = useState('No Squad');

  // Form states for Add Student (Bulk Batch)
  const [bulkPrefix, setBulkPrefix] = useState('24GEO');
  const [bulkFrom, setBulkFrom] = useState('001');
  const [bulkTo, setBulkTo] = useState('030');
  const [bulkDept, setBulkDept] = useState('Geoinformatics');
  const [bulkYear, setBulkYear] = useState('1st Year');

  const bulkCount = useMemo(() => {
    const fromNum = parseInt(bulkFrom, 10);
    const toNum = parseInt(bulkTo, 10);
    if (isNaN(fromNum) || isNaN(toNum) || toNum < fromNum) {
      return 0;
    }
    return toNum - fromNum + 1;
  }, [bulkFrom, bulkTo]);

  // Form states for Edit
  const [editName, setEditName] = useState('');
  const [editPost, setEditPost] = useState('Member');
  const [editSquad, setEditSquad] = useState('No Squad');
  const [editDepartment, setEditDepartment] = useState('Geoinformatics');
  const [editYear, setEditYear] = useState('2nd Year');
  const [editError, setEditError] = useState<string | null>(null);

  const {
    users,
    setUsers,
    enrollScholar,
    enrollScholarsBatch,
    removeMember,
    updateScholarProfile,
    approvePendingUser,
    rejectPendingUser,
    pendingSyncCount = 0,
    flushPendingUserSync,
    showToast,
    setCurrentUser,
  } = useApp();
  const [directoryTab, setDirectoryTab] = useState<'all' | 'pending'>('all');
  const pendingMembers = useMemo(
    () => (users || []).filter((u) => !isSuperAdminAccount(u) && u.status === 'pending'),
    [users]
  );
  const [isSavingMember, setIsSavingMember] = useState(false);
  const [isFlushingSync, setIsFlushingSync] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [members, setMembers] = useState<ScholarRecord[]>(() => {
    return (users || [])
      .filter((u) => !isSuperAdminAccount(u))
      .map((u) => ({
        uid: u.uid,
        name: u.name,
        role: u.role,
        squad: u.team || 'No Squad',
        isLead: Boolean(u.squadMemberships?.some((s) => s.isLead) || u.post?.includes('Lead') || u.post?.includes('Advisor')),
        post: u.post || 'Member',
        email: u.email,
        rollNo: u.rollNo || u.uid,
        department: u.department || 'Geoinformatics',
        yearOfStudy: u.yearOfStudy || (u as any).year_of_study || '2nd Year',
      }));
  });

  useEffect(() => {
    setMembers(
      (users || [])
        .filter((u) => !isSuperAdminAccount(u))
        .map((u) => ({
          uid: u.uid,
          name: u.name,
          role: u.role,
          squad: u.team || 'No Squad',
          isLead: Boolean(u.squadMemberships?.some((s) => s.isLead) || u.post?.includes('Lead') || u.post?.includes('Advisor')),
          post: u.post || 'Member',
          email: u.email,
          rollNo: u.rollNo || u.uid,
          department: u.department || 'Geoinformatics',
          yearOfStudy: u.yearOfStudy || (u as any).year_of_study || '2nd Year',
        }))
    );
  }, [users]);

  // Synchronize top-bar header with ExploreActivitiesView: single back button and title
  useEffect(() => {
    if (showAddModal) {
      onSubViewChange?.('Add Student', () => setShowAddModal(false));
    } else {
      onSubViewChange?.(null, null);
    }
    return () => {
      onSubViewChange?.(null, null);
    };
  }, [showAddModal, onSubViewChange]);

  const availableDepartments = useMemo(() => {
    const list = Array.from(
      new Set(
        members
          .map((m) => m.department)
          .filter(Boolean) as string[]
      )
    );
    return [
      'All',
      ...Array.from(
        new Set([
          ...list,
          'Geoinformatics',
          'Computer Science',
          'Information Technology',
          'Civil Engineering',
          'AI & Data Science',
        ])
      ),
    ];
  }, [members]);

  const availableRoles = useMemo(() => {
    const list = Array.from(
      new Set(
        members
          .filter((m) => !isSuperAdminAccount(m))
          .flatMap((m) => [m.post, m.squad])
          .filter(Boolean) as string[]
      )
    );
    return [
      'All',
      ...Array.from(
        new Set([
          'Member',
          'Club President',
          'Faculty Advisor',
          'Documentation',
          'Promotion',
          'Treasury',
          'Management',
          'No Squad',
          ...list,
        ])
      ),
    ];
  }, [members]);

  const availableYears = ['All', '1st Year', '2nd Year', '3rd Year', '4th Year'];

  const isAdvancedFilterActive =
    deptFilter !== 'All' || roleFilter !== 'All' || yearFilter !== 'All';

  const handleResetFilters = () => {
    setDeptFilter('All');
    setRoleFilter('All');
    setYearFilter('All');
    setSearchQuery('');
  };

  const canRemove = canRemoveMember(currentUser);
  const canAdd = canAddSquadMember(currentUser, 'Management');

  const filteredMembers = members.filter((m) => {
    if (isSuperAdminAccount(m)) return false;

    // 1. Department Filter
    if (deptFilter !== 'All') {
      const dLower = deptFilter.toLowerCase();
      const mDeptLower = (m.department || '').toLowerCase();
      if (mDeptLower !== dLower && !mDeptLower.includes(dLower)) {
        return false;
      }
    }

    // 2. Role / Post / Squad Filter
    if (roleFilter !== 'All') {
      const rLower = roleFilter.toLowerCase();
      const mPostLower = (m.post || '').toLowerCase();
      const mRoleLower = (m.role || '').toLowerCase();
      const mSquadLower = (m.squad || '').toLowerCase();

      const matchesPost = mPostLower === rLower || mPostLower.includes(rLower);
      const matchesRole = mRoleLower === rLower;
      const matchesSquad = mSquadLower === rLower;

      if (!matchesPost && !matchesRole && !matchesSquad) {
        return false;
      }
    }

    // 3. Year of Study Filter
    if (yearFilter !== 'All') {
      const yLower = yearFilter.toLowerCase();
      const mYearLower = (m.yearOfStudy || '').toLowerCase();
      if (mYearLower !== yLower && !mYearLower.includes(yLower)) {
        return false;
      }
    }

    // 4. Search Query Filter
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      m.name.toLowerCase().includes(q) ||
      (m.rollNo || '').toLowerCase().includes(q) ||
      m.post.toLowerCase().includes(q) ||
      m.squad.toLowerCase().includes(q) ||
      (m.department || '').toLowerCase().includes(q) ||
      (m.yearOfStudy || '').toLowerCase().includes(q)
    );
  });

  const handleOpenEdit = (m: ScholarRecord) => {
    if (isSuperAdminAccount(m) && currentUser?.role !== 'super_admin') {
      if (showToast) {
        showToast('Protection Invariant: SuperAdmin profile cannot be modified from Member Directory.');
      }
      return;
    }
    setEditError(null);
    setSelectedMemberToEdit(m);
    setEditName(m.name);
    const matched = matchPostOption(m.post, m.role);
    setEditPost(matched.post);
    setEditSquad(m.squad && m.squad !== 'General' ? m.squad : matched.defaultSquad);
    setEditDepartment(m.department || 'Geoinformatics');
    setEditYear(m.yearOfStudy || '2nd Year');
  };

  const handleEditPostChange = (chosenPost: string) => {
    setEditPost(chosenPost);
    const matched = OFFICIAL_POSTS.find((p) => p.post === chosenPost);
    if (matched && matched.post !== 'Member') {
      setEditSquad(matched.defaultSquad);
    }
  };

  const handleNewPostChange = (chosenPost: string) => {
    setNewPost(chosenPost);
    const matched = OFFICIAL_POSTS.find((p) => p.post === chosenPost);
    if (matched && matched.post !== 'Member') {
      setNewSquad(matched.defaultSquad);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMemberToEdit || isSavingMember) return;

    const resolved = resolveRoleAndUI(editPost, editSquad);
    const targetRole = resolved.role;
    const finalPost = editPost.trim() || resolved.post;
    const finalSquad = editSquad || resolved.squad;
    const finalName = editName.trim() || selectedMemberToEdit.name;
    const finalDept = editDepartment.trim() || selectedMemberToEdit.department || 'Geoinformatics';
    const finalYear = editYear || selectedMemberToEdit.yearOfStudy || '2nd Year';

    setEditError(null);
    setIsSavingMember(true);
    try {
      const targetId = selectedMemberToEdit.rollNo || selectedMemberToEdit.uid;
      if (updateScholarProfile) {
        await updateScholarProfile({
          userIdOrRollNo: targetId,
          role: targetRole as any,
          post: finalPost,
          squad: finalSquad,
          name: finalName,
          department: finalDept,
          yearOfStudy: finalYear,
        });
      } else {
        await apiClient.setUserRole(targetId, targetRole, finalPost, finalSquad, {
          name: finalName,
          department: finalDept,
          year_of_study: finalYear,
        });
        setUsers((prev) =>
          prev.map((u) =>
            u.uid === selectedMemberToEdit.uid
              ? { ...u, name: finalName, post: finalPost, team: finalSquad, department: finalDept, yearOfStudy: finalYear, role: targetRole as any }
              : u
          )
        );
      }

      const updated: ScholarRecord = {
        ...selectedMemberToEdit,
        name: finalName,
        post: finalPost,
        role: targetRole,
        squad: finalSquad,
        department: finalDept,
        yearOfStudy: finalYear,
      };

      if (currentUser?.uid === selectedMemberToEdit.uid || currentUser?.rollNo === selectedMemberToEdit.rollNo) {
        if (setCurrentUser) {
          setCurrentUser({
            ...currentUser,
            name: updated.name,
            post: updated.post,
            team: updated.squad,
            department: updated.department,
            yearOfStudy: updated.yearOfStudy,
            role: targetRole as any,
          });
        }
      }

      setMembers((prev) => prev.map((m) => (m.uid === selectedMemberToEdit.uid ? updated : m)));
      onLogAudit('Member Directory', `Updated scholar profile for ${updated.name} to ${updated.post} (${targetRole}) in ${updated.squad}`);

      setSelectedMemberToEdit(null);
      setNotice(`Updated record for ${updated.name} to ${updated.post}.`);
      if (showToast) {
        showToast(`✓ Updated ${updated.name} to ${updated.post}! UI Role: ${resolved.uiTitle}`);
      }
      setTimeout(() => setNotice(null), 3500);
    } catch (err: any) {
      const msg = err?.message || 'Failed to update scholar profile in database.';
      setEditError(msg);
      if (showToast) {
        showToast(msg);
      }
    } finally {
      setIsSavingMember(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!selectedMemberToRemove || isSavingMember) return;
    if (isSuperAdminAccount(selectedMemberToRemove)) {
      if (showToast) {
        showToast('Protection Invariant: SuperAdmin root authority cannot be deleted by any role.');
      }
      setSelectedMemberToRemove(null);
      return;
    }
    setIsSavingMember(true);
    try {
      if (removeMember) {
        await removeMember(selectedMemberToRemove.rollNo || selectedMemberToRemove.uid);
      } else {
        setUsers((prev) => prev.filter((u) => u.uid !== selectedMemberToRemove.uid && !isSuperAdminAccount(u)));
      }
      setMembers((prev) => prev.filter((m) => m.uid !== selectedMemberToRemove.uid));
      onLogAudit('Member Directory', `Removed member ${selectedMemberToRemove.name} (${selectedMemberToRemove.squad})`);
      setNotice(`Removed ${selectedMemberToRemove.name} from directory.`);
      setSelectedMemberToRemove(null);
      setTimeout(() => setNotice(null), 3500);
    } catch (err: any) {
      const msg = err?.message || 'Failed to remove member from database.';
      setNotice(msg);
      if (showToast) showToast(msg);
      setSelectedMemberToRemove(null);
    } finally {
      setIsSavingMember(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRollNo.trim() || !newName.trim() || isSavingMember) return;

    const cleanRoll = newRollNo.trim().toUpperCase();
    const cleanName = newName.trim();
    const cleanEmail = newEmail.trim() || `${cleanRoll.toLowerCase()}@geohub.edu`;

    const resolved = resolveRoleAndUI(newPost, newSquad);
    const assignedRole = resolved.role as any;
    const assignedSquad = newSquad || resolved.squad;
    const assignedPost = newPost.trim() || resolved.post;

    setEnrollError(null);
    setIsSavingMember(true);
    try {
      const enrolled = await enrollScholar({
        name: cleanName,
        rollNo: cleanRoll,
        email: cleanEmail,
        role: assignedRole,
        squad: assignedSquad,
        post: assignedPost,
        department: newDept.trim() || 'Geoinformatics',
        yearOfStudy: newYear,
      });

      onLogAudit('Member Directory', `Enrolled scholar: ${enrolled.name} (${cleanRoll}) as ${assignedPost} (${assignedRole}) in ${assignedSquad}`);

      setShowAddModal(false);
      setNewRollNo('');
      setNewName('');
      setNewEmail('');
      setNewPost('Member');
      setNewSquad('No Squad');

      const syncNote = enrolled.queuedOffline ? ' (Saved ONLY on this device — server unreachable)' : '';
      const pwdNote = enrolled.temporaryPassword
        ? ` | Temp password: ${enrolled.temporaryPassword} (change on first login)`
        : ' | One-time temporary password issued (change on first login)';
      setNotice(`Enrolled ${enrolled.name} (${cleanRoll}) as ${assignedPost}. Login: ${cleanRoll}${pwdNote}${syncNote}`);
      if (showToast) {
        showToast(
          enrolled.queuedOffline
            ? `Saved ${enrolled.name} offline ONLY (server/ngrok unreachable). Start server & tap Sync Now so other phones can log in.`
            : `✓ ${enrolled.name} enrolled in database as ${assignedPost}! Login: ${cleanRoll}${pwdNote}`
        );
      }
      setTimeout(() => setNotice(null), 5000);
    } catch (err: any) {
      const msg = err?.message || 'Unable to enroll member in database.';
      setEnrollError(msg);
      if (showToast) {
        showToast(msg);
      }
    } finally {
      setIsSavingMember(false);
    }
  };

  const handleBulkAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkCount <= 0 || isSavingMember) return;

    const fromNum = parseInt(bulkFrom, 10);
    const toNum = parseInt(bulkTo, 10);
    const items = [];
    for (let i = fromNum; i <= toNum; i++) {
      const padded = i.toString().padStart(bulkFrom.length, '0');
      const roll = `${bulkPrefix}${padded}`.toUpperCase();
      items.push({
        name: `Scholar ${roll}`,
        rollNo: roll,
        email: `${roll.toLowerCase()}@geohub.edu`,
        role: 'student' as const,
        squad: 'Member',
        post: 'Member',
        department: bulkDept.trim() || 'Geoinformatics',
        yearOfStudy: bulkYear,
      });
    }

    setEnrollError(null);
    setIsSavingMember(true);
    try {
      const result = enrollScholarsBatch
        ? await enrollScholarsBatch(items)
        : { created: [], skippedRollNos: [], syncedToDb: false };
      const createdCount = result.created.length;
      const skippedCount = result.skippedRollNos.length;

      onLogAudit(
        'Member Directory',
        `Batch enrolled ${createdCount} students (${bulkPrefix}${bulkFrom} - ${bulkPrefix}${bulkTo})${skippedCount ? `, skipped ${skippedCount} existing` : ''}`
      );

      setShowAddModal(false);
      const summary = result.syncedToDb
        ? `Batch enrolled ${createdCount} students in database${skippedCount ? ` (${skippedCount} already existed)` : ''}. Default Password: geohub`
        : `Batch queued ${createdCount} students offline for DB sync. Default Password: geohub`;
      setNotice(summary);
      if (showToast) {
        showToast(`✓ ${summary}`);
      }
      setTimeout(() => setNotice(null), 5000);
    } catch (err: any) {
      const msg = err?.message || 'Batch enrollment failed.';
      setEnrollError(msg);
      if (showToast) {
        showToast(msg);
      }
    } finally {
      setIsSavingMember(false);
    }
  };

  // Rebuilt Full-Screen Add Student Page (Zero duplicate back button when managed by parent)
  if (showAddModal) {
    return (
      <div className="space-y-4 sm:space-y-5 select-none w-full max-w-full animate-fadeIn pb-16">
        {/* Only render back button if parent header is NOT handling it */}
        {!onSubViewChange && (
          <div className="flex items-center justify-between pb-3 border-b border-[#DAF1DE]">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="inline-flex items-center gap-2 bg-transparent border-0 p-0 text-xs font-bold text-[#051F20] hover:text-[#163832] cursor-pointer touch-target-44"
            >
              <ChevronLeft size={20} strokeWidth={2.5} />
              <span>Back to Member Directory</span>
            </button>
          </div>
        )}

        {/* 1. Hero Context & Mode Switcher */}
        <div
          className="p-4 sm:p-5 rounded-3xl border border-[#DAF1DE] shadow-[0_4px_16px_rgba(5,31,32,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{ background: 'linear-gradient(135deg, #FFFFFF 0%, #F6FBF7 50%, #DAF1DE 100%)' }}
        >
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#163832] inline-block ring-2 ring-[#8EB69B]"></span>
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#163832]">Member Provisioning Desk</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-[#051F20] m-0">
              Enroll Student to Registry
            </h2>
            <p className="text-xs font-medium text-[#235347] mt-0.5 leading-snug">
              Enrolls student by default as an active Member with campus event access, dynamic QR attendance, and ledger visibility.
            </p>
          </div>

          {/* Mode Switcher: Single vs Bulk */}
          <div className="flex items-center gap-1.5 p-1 bg-white/90 rounded-2xl border border-[#8EB69B]/40 shrink-0 self-start sm:self-center shadow-xs">
            <button
              type="button"
              onClick={() => { setEnrollError(null); setEnrollMode('single'); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                enrollMode === 'single'
                  ? 'bg-[#051F20] text-white shadow-xs'
                  : 'text-[#235347] hover:bg-[#DAF1DE]/40'
              }`}
            >
              Individual Student
            </button>
            <button
              type="button"
              onClick={() => { setEnrollError(null); setEnrollMode('bulk'); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                enrollMode === 'bulk'
                  ? 'bg-[#051F20] text-white shadow-xs'
                  : 'text-[#235347] hover:bg-[#DAF1DE]/40'
              }`}
            >
              Bulk Range (Batch)
            </button>
          </div>
        </div>

        {enrollError && (
          <div className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-bold">
            {enrollError}
          </div>
        )}

        {/* 2. Rebuilt Enrollment Form */}
        {enrollMode === 'single' ? (
          <form onSubmit={handleAddMember} className="space-y-4">
            {/* Card A: Academic Identity */}
            <div className="bg-white rounded-3xl p-4 sm:p-6 border border-[#DAF1DE] shadow-[0_6px_20px_rgba(5,31,32,0.04)] space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-[#DAF1DE]">
                <Users size={16} className="text-[#163832]" />
                <h3 className="font-bold text-[#051F20] text-sm sm:text-base m-0">
                  Academic Credentials
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Roll Number */}
                <div>
                  <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                    Roll Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 24GEO002"
                    value={newRollNo}
                    onChange={(e) => setNewRollNo(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832] uppercase"
                    autoFocus
                  />
                  <span className="text-xs text-[#235347] mt-1 block">
                    Institutional ID used as login username
                  </span>
                </div>

                {/* Full Name */}
                <div>
                  <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                    Scholar Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Liam Washington"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-medium text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832]"
                  />
                  <span className="text-xs text-[#235347] mt-1 block">
                    Official name as registered in college roll
                  </span>
                </div>
              </div>

              {/* Year of Study touch selector */}
              <div>
                <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                  Year of Study
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {['1st Year', '2nd Year', '3rd Year', '4th Year'].map((year) => (
                    <button
                      key={year}
                      type="button"
                      onClick={() => setNewYear(year)}
                      className={`h-10 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                        newYear === year
                          ? 'bg-[#051F20] text-white border-[#051F20] shadow-xs'
                          : 'bg-[#F6FBF7] text-[#235347] border-[#DAF1DE] hover:bg-[#DAF1DE]/50'
                      }`}
                    >
                      {year}
                    </button>
                  ))}
                </div>
              </div>

              {/* College Email (Optional) */}
              <div>
                <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                  College Email (optional)
                </label>
                <input
                  type="email"
                  placeholder={newRollNo ? `${newRollNo.toLowerCase().trim()}@geohub.edu` : 'e.g. 24geo002@geohub.edu'}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-medium text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832]"
                />
              </div>

              {/* Role & Post Designation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                    Official Post / Designation
                  </label>
                  <select
                    value={newPost}
                    onChange={(e) => handleNewPostChange(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832]"
                  >
                    {OFFICIAL_POSTS.map((opt) => (
                      <option key={opt.post} value={opt.post}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-[#235347] mt-1 block">
                    Defines platform clearance & assigned UI
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                    Assigned Squad
                  </label>
                  <select
                    value={newSquad}
                    onChange={(e) => setNewSquad(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832]"
                  >
                    {OFFICIAL_SQUADS.map((sq) => (
                      <option key={sq} value={sq}>
                        {sq}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-[#235347] mt-1 block">
                    Operating division for tasks & budget
                  </span>
                </div>
              </div>

              {/* Dynamic UI Access Preview Card */}
              {(() => {
                const resolved = resolveRoleAndUI(newPost, newSquad);
                return (
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[#DAF1DE]/60 border border-[#8EB69B]/40 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white border border-[#8EB69B]/50 flex items-center justify-center text-[#163832] shrink-0">
                        <Shield size={16} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-black text-[#051F20] block truncate">
                          {resolved.uiTitle}
                        </span>
                        <span className="text-xs font-medium text-[#235347] block truncate">
                          Assigned Portal Clearance: <strong className="font-bold uppercase">{resolved.role}</strong> • Squad: {newSquad}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#163832] text-white text-xs font-black uppercase tracking-wider shrink-0">
                      {resolved.role}
                    </span>
                  </div>
                );
              })()}

              {/* Integrated Action Deck */}
              <div className="pt-3 border-t border-[#DAF1DE] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#163832] ring-2 ring-[#8EB69B]/50 shrink-0"></span>
                  <span className="text-xs font-bold text-[#051F20]">
                    {newRollNo.trim() && newName.trim()
                      ? `${newName.trim()} (${newRollNo.trim().toUpperCase()}) ready`
                      : 'Provide roll number & full name'}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={isSavingMember}
                    onClick={() => { setEnrollError(null); setShowAddModal(false); }}
                    className="h-11 px-4 sm:px-5 rounded-full border border-[#8EB69B]/60 bg-white text-xs font-bold text-[#235347] hover:bg-[#DAF1DE]/30 hover:border-[#235347] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 text-center disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newRollNo.trim() || !newName.trim() || isSavingMember}
                    className="flex-1 sm:flex-none h-11 px-5 sm:px-6 rounded-full bg-[#163832] text-white text-xs font-bold hover:bg-[#0B2B26] active:scale-[0.98] shadow-[0_4px_14px_rgba(22,56,50,0.22)] disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <span>{isSavingMember ? 'Syncing to Database...' : 'Confirm Enrollment'}</span>
                    <CheckCircle2 size={16} className="shrink-0 text-[#8EB69B]" />
                  </button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          /* Bulk Batch Form */
          <form onSubmit={handleBulkAddMember} className="space-y-4">
            <div className="bg-white rounded-3xl p-4 sm:p-6 border border-[#DAF1DE] shadow-[0_6px_20px_rgba(5,31,32,0.04)] space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-[#DAF1DE]">
                <Layers size={16} className="text-[#163832]" />
                <h3 className="font-bold text-[#051F20] text-sm sm:text-base m-0">
                  Batch Roll Number Range
                </h3>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                  Roll Prefix *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 24GEO"
                  value={bulkPrefix}
                  onChange={(e) => setBulkPrefix(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832] uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                    From Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 001"
                    value={bulkFrom}
                    onChange={(e) => setBulkFrom(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                    To Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 030"
                    value={bulkTo}
                    onChange={(e) => setBulkTo(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none focus:border-[#163832]"
                  />
                </div>
              </div>

              {/* Live Preview Batch Count Card */}
              <div className="p-3.5 rounded-2xl bg-[#DAF1DE] border border-[#8EB69B] flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-[#163832] block">Batch Preview</span>
                  <span className="text-xs text-[#235347]">
                    Range: <strong>{bulkPrefix}{bulkFrom}</strong> → <strong>{bulkPrefix}{bulkTo}</strong>
                  </span>
                </div>
                <span className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#163832] text-white">
                  {bulkCount} Scholars
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#051F20] mb-1.5">
                  Year of Study
                </label>
                <select
                  value={bulkYear}
                  onChange={(e) => setBulkYear(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none"
                >
                  <option value="1st Year">1st Year</option>
                  <option value="2nd Year">2nd Year</option>
                  <option value="3rd Year">3rd Year</option>
                  <option value="4th Year">4th Year</option>
                </select>
              </div>

              {/* Rebuilt Integrated Action Deck */}
              <div className="pt-3 border-t border-[#DAF1DE] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#163832] ring-2 ring-[#8EB69B]/50 shrink-0"></span>
                  <span className="text-xs font-bold text-[#051F20]">
                    {bulkCount > 0
                      ? `${bulkCount} scholar${bulkCount === 1 ? '' : 's'} ready for enrollment`
                      : 'Specify a valid range'}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={isSavingMember}
                    onClick={() => { setEnrollError(null); setShowAddModal(false); }}
                    className="h-11 px-4 sm:px-5 rounded-full border border-[#8EB69B]/60 bg-white text-xs font-bold text-[#235347] hover:bg-[#DAF1DE]/30 hover:border-[#235347] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 text-center disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={bulkCount <= 0 || isSavingMember}
                    className="flex-1 sm:flex-none h-11 px-5 sm:px-6 rounded-full bg-[#163832] text-white text-xs font-bold hover:bg-[#0B2B26] active:scale-[0.98] shadow-[0_4px_14px_rgba(22,56,50,0.22)] disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <span>{isSavingMember ? 'Syncing Batch to DB...' : `Enroll ${bulkCount} Scholars`}</span>
                    <CheckCircle2 size={16} className="shrink-0 text-[#8EB69B]" />
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* 3. Recent Enrollments Mini-List */}
        <div className="p-4 sm:p-5 bg-white rounded-3xl border border-[#DAF1DE] shadow-[0_4px_16px_rgba(5,31,32,0.04)] space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-[#DAF1DE]">
            <h4 className="font-bold text-[#051F20] text-xs sm:text-sm m-0">
              Recently Enrolled Scholars ({members.slice(0, 4).length})
            </h4>
            <span className="text-xs text-[#235347] font-semibold">Active in Chapter</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {members.slice(0, 4).map((m) => (
              <div key={m.uid} className="p-2.5 rounded-xl bg-[#F6FBF7] border border-[#DAF1DE] flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#051F20]">{m.name}</div>
                  <div className="text-xs text-[#235347] font-mono">{m.rollNo}</div>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#DAF1DE] text-[#051F20] border border-[#8EB69B]/40">
                  Member
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 select-none w-full max-w-full overflow-hidden">
      {/* 1. Sleek Compact Metric Header Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
        <div className="p-2.5 sm:p-3 rounded-2xl bg-white border border-[#DAF1DE] shadow-[0_2px_6px_rgba(5,31,32,0.03)] flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#235347] uppercase tracking-wide">Scholars</span>
            <div className="w-6 h-6 rounded-lg bg-[#DAF1DE] flex items-center justify-center text-[#163832]">
              <Users size={14} />
            </div>
          </div>
          <div className="font-extrabold text-[#051F20] text-base sm:text-lg mt-1">
            <AnimatedNumber value={members.length} />
          </div>
        </div>

        <div className="p-2.5 sm:p-3 rounded-2xl bg-white border border-[#DAF1DE] shadow-[0_2px_6px_rgba(5,31,32,0.03)] flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#235347] uppercase tracking-wide">Leads</span>
            <div className="w-6 h-6 rounded-lg bg-[#DAF1DE] flex items-center justify-center text-[#163832]">
              <UserCheck size={14} />
            </div>
          </div>
          <div className="font-extrabold text-[#163832] text-base sm:text-lg mt-1">
            <AnimatedNumber value={members.filter((m) => m.isLead).length} />
          </div>
        </div>

        <div className="p-2.5 sm:p-3 rounded-2xl bg-white border border-[#DAF1DE] shadow-[0_2px_6px_rgba(5,31,32,0.03)] flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#235347] uppercase tracking-wide">Squads</span>
            <div className="w-6 h-6 rounded-lg bg-[#DAF1DE] flex items-center justify-center text-[#163832]">
              <Shield size={14} />
            </div>
          </div>
          <div className="font-extrabold text-[#051F20] text-base sm:text-lg mt-1">
            4 Active
          </div>
        </div>

        <div className="p-2.5 sm:p-3 rounded-2xl bg-[#DAF1DE]/40 border border-[#8EB69B] flex flex-col justify-between">
          <span className="text-xs font-bold text-[#163832] uppercase tracking-wide">Enrollment</span>
          {canAdd && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="mt-1 h-8 px-2.5 rounded-xl bg-[#163832] text-white text-xs font-bold hover:bg-[#0B2B26] active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs touch-target-44 w-full"
              data-testid="btn-add-member"
            >
              <Plus size={14} />
              <span>Enroll Scholar</span>
            </button>
          )}
        </div>
      </div>

      {pendingSyncCount > 0 && (
        <div
          data-testid="pending-sync-banner"
          className="p-3.5 rounded-2xl bg-[#FFFBEB] border border-[#F59E0B]/50 text-[#78350F] text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <span>
            {pendingSyncCount} scholar(s) saved only on this phone while server/ngrok was offline. Other phones cannot log in until synced to TiDB Cloud.
          </span>
          {flushPendingUserSync && (
            <button
              type="button"
              disabled={isFlushingSync}
              onClick={async () => {
                setIsFlushingSync(true);
                try {
                  const synced = await flushPendingUserSync();
                  if (synced > 0) {
                    setNotice(`Synced ${synced} pending scholar(s) to TiDB Cloud.`);
                  }
                } catch (err: any) {
                  const msg = err?.message || 'Cloud server still unreachable. Check ngrok / backend server.';
                  setNotice(msg);
                  if (showToast) showToast(msg);
                } finally {
                  setIsFlushingSync(false);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-[#163832] text-white text-xs font-bold hover:bg-[#0B2B26] transition cursor-pointer shrink-0 disabled:opacity-50"
            >
              {isFlushingSync ? 'Syncing...' : 'Sync Now to Cloud'}
            </button>
          )}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-2xl bg-[#DAF1DE] border border-[#8EB69B] text-[#051F20] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={16} className="text-[#163832]" />
          <span>{notice}</span>
        </div>
      )}

      {canAdd && (
        <div
          data-testid="member-directory-tabs"
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setDirectoryTab('all')}
            className={`h-9 px-4 rounded-full text-xs font-bold transition-all cursor-pointer ${
              directoryTab === 'all'
                ? 'bg-[#163832] text-white shadow-xs'
                : 'bg-white text-[#235347] border border-[#DAF1DE]'
            }`}
          >
            All Members ({members.length})
          </button>
          <button
            type="button"
            data-testid="tab-pending-members"
            onClick={() => setDirectoryTab('pending')}
            className={`h-9 px-4 rounded-full text-xs font-bold transition-all cursor-pointer ${
              directoryTab === 'pending'
                ? 'bg-[#163832] text-white shadow-xs'
                : 'bg-amber-50 text-amber-900 border border-amber-300'
            }`}
          >
            Pending ({pendingMembers.length})
          </button>
        </div>
      )}

      {canAdd && directoryTab === 'pending' && (
        <div
          data-testid="pending-members-panel"
          className="p-4 sm:p-6 bg-white rounded-3xl border border-amber-300 shadow-[0_4px_16px_rgba(5,31,32,0.04)] space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-[#051F20] text-base">
              Pending Member Approvals
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
              {pendingMembers.length} Pending
            </span>
          </div>
          {pendingMembers.length === 0 ? (
            <p className="text-xs text-[#235347]">No pending registrations awaiting review.</p>
          ) : (
            <div className="space-y-2.5">
              {pendingMembers.map((pm) => (
                <div
                  key={pm.uid}
                  className="p-3.5 rounded-2xl bg-[#FFFBEB] border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#051F20] truncate">
                      {pm.name}
                    </div>
                    <div className="text-xs text-[#235347] truncate">
                      {pm.rollNo || pm.uid} • {pm.email}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`btn-approve-member-${pm.uid}`}
                      onClick={() => {
                        if (approvePendingUser) {
                          void approvePendingUser(pm.uid);
                        }
                      }}
                      className="h-9 px-3.5 rounded-xl bg-[#163832] text-white text-xs font-bold hover:bg-[#0B2B26] cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      data-testid={`btn-reject-member-${pm.uid}`}
                      onClick={() => {
                        if (rejectPendingUser) {
                          void rejectPendingUser(pm.uid);
                        }
                      }}
                      className="h-9 px-3.5 rounded-xl bg-white border border-[#D9534F] text-[#D9534F] text-xs font-bold hover:bg-[#D9534F]/10 cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. Directory Content Card */}
      <div className="p-4 sm:p-6 bg-white rounded-3xl border border-[#DAF1DE] shadow-[0_4px_16px_rgba(5,31,32,0.04)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-bold text-[#051F20] text-base sm:text-lg">
            Official Scholar & Member Directory
          </h2>

          <div className="w-full sm:w-72">
            <SearchField
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search by name, roll no..."
              style={{ height: '40px' }}
            />
          </div>
        </div>

        {/* 3 Dropdown Filter Menus: Department, Role, Year */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full pt-0.5">
          <FilterDropdownMenu
            label="Department"
            prefix="Dept"
            value={deptFilter}
            options={availableDepartments}
            onChange={setDeptFilter}
            icon={<Building size={12} strokeWidth={2.2} />}
            allLabel="All Depts"
            align="left"
            className="w-full min-w-0"
            buttonClassName="w-full justify-between"
          />

          <FilterDropdownMenu
            label="Role"
            prefix="Role"
            value={roleFilter}
            options={availableRoles}
            onChange={setRoleFilter}
            icon={<Shield size={12} strokeWidth={2.2} />}
            allLabel="All Roles"
            align="left"
            className="w-full min-w-0"
            buttonClassName="w-full justify-between"
          />

          <FilterDropdownMenu
            label="Year of Study"
            prefix="Year"
            value={yearFilter}
            options={availableYears}
            onChange={setYearFilter}
            icon={<GraduationCap size={12} strokeWidth={2.2} />}
            allLabel="All Years"
            align="right"
            className="w-full min-w-0"
            buttonClassName="w-full justify-between"
          />
        </div>

        {/* Reset Filters Action Button */}
        {isAdvancedFilterActive && (
          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={handleResetFilters}
              style={{ backgroundColor: '#F6FBF7', borderColor: '#DAF1DE', color: '#051F20' }}
              className="min-h-[34px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-all hover:bg-[#DAF1DE] hover:border-[#8EB69B] active:scale-95 cursor-pointer shadow-2xs"
              title="Reset all directory filters"
              aria-label="Reset all directory filters"
            >
              <RotateCcw size={12} strokeWidth={2.2} className="text-[#235347]" />
              <span>Reset Filters</span>
            </button>
          </div>
        )}

        {/* Members Cards List (Grid on desktop, clean rows on mobile) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
          {filteredMembers.length > 0 ? (
            filteredMembers.map((m) => (
              <div
                key={m.uid}
                className="p-3 sm:p-3.5 rounded-2xl bg-[#F6FBF7] border border-[#DAF1DE] hover:border-[#8EB69B] transition-all flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-[#DAF1DE] text-[#163832] font-extrabold text-xs flex items-center justify-center shrink-0 border border-[#8EB69B]/40">
                    {m.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-[#051F20] text-xs sm:text-sm truncate">
                        {m.name}
                      </span>
                      {m.isLead && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#DAF1DE] text-[#051F20] border border-[#8EB69B] shrink-0">
                          Lead
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[#235347] truncate">
                      <span className="font-semibold text-[#163832] truncate">{m.post}</span>
                      {m.squad && m.squad !== 'No Squad' && m.squad !== 'General' && (
                        <>
                          <span>•</span>
                          <span className="text-[#235347] font-medium">{m.squad}</span>
                        </>
                      )}
                      <span>•</span>
                      <span className="font-mono text-[#051F20]">{m.rollNo || 'N/A'}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {!readOnly && !isSuperAdminAccount(m) && (
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(m)}
                      className="w-8 h-8 rounded-xl bg-white border border-[#DAF1DE] text-[#163832] hover:bg-[#DAF1DE] flex items-center justify-center cursor-pointer shadow-2xs"
                      data-testid={`btn-edit-member-${m.uid}`}
                      title="Edit Scholar"
                    >
                      <Edit2 size={13} />
                    </button>
                  )}

                  {canRemove &&
                    m.role !== 'faculty' &&
                    m.role !== 'coordinator' &&
                    m.role !== 'super_admin' &&
                    !isSuperAdminAccount(m) && (
                      <button
                        type="button"
                        onClick={() => setSelectedMemberToRemove(m)}
                        className="w-8 h-8 rounded-xl bg-white border border-[#D9534F] text-[#D9534F] hover:bg-[#D9534F]/10 flex items-center justify-center cursor-pointer shadow-2xs"
                        data-testid={`btn-remove-member-${m.uid}`}
                        title="Remove Scholar"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                </div>
              </div>
            ))
          ) : (
            <div className="col-span-full">
              <EmptyState
                mascot="leaf"
                title="No Members Found"
                description={
                  searchQuery
                    ? `No scholars match "${searchQuery}".`
                    : isAdvancedFilterActive
                    ? 'No scholars match the selected filter criteria.'
                    : 'No scholars are currently enrolled in the directory.'
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* Remove Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(selectedMemberToRemove)}
        onClose={() => setSelectedMemberToRemove(null)}
        onConfirm={handleConfirmRemove}
        title="Remove Scholar from Directory"
        message={`Are you sure you want to remove ${selectedMemberToRemove?.name} (${selectedMemberToRemove?.squad} Squad)? This action immediately revokes chapter credentials.`}
      />

      {/* Edit Scholar Modal */}
      <PopupModal
        isOpen={Boolean(selectedMemberToEdit)}
        onClose={() => setSelectedMemberToEdit(null)}
        size="lg"
        icon={<Edit2 size={18} strokeWidth={2.2} />}
        title={selectedMemberToEdit ? `Edit Scholar Profile: ${selectedMemberToEdit.name}` : 'Edit Scholar Profile'}
      >
        {selectedMemberToEdit && (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#051F20] mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[#DAF1DE] text-xs text-[#051F20] bg-[#F6FBF7]"
                style={{ minHeight: '44px' }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#051F20] mb-1">
                Official Post / Designation
              </label>
              <select
                value={editPost}
                onChange={(e) => handleEditPostChange(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none"
                style={{ minHeight: '44px' }}
              >
                {OFFICIAL_POSTS.map((opt) => (
                  <option key={opt.post} value={opt.post}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#051F20] mb-1">
                Assigned Squad
              </label>
              <select
                value={editSquad}
                onChange={(e) => setEditSquad(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none"
                style={{ minHeight: '44px' }}
              >
                {OFFICIAL_SQUADS.map((sq) => (
                  <option key={sq} value={sq}>
                    {sq}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#051F20] mb-1">
                  Department
                </label>
                <input
                  type="text"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#DAF1DE] text-xs text-[#051F20] bg-[#F6FBF7]"
                  style={{ minHeight: '44px' }}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#051F20] mb-1">
                  Year of Study
                </label>
                <select
                  value={editYear}
                  onChange={(e) => setEditYear(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none"
                  style={{ minHeight: '44px' }}
                >
                  <option value="1st Year">1st Year</option>
                  <option value="2nd Year">2nd Year</option>
                  <option value="3rd Year">3rd Year</option>
                  <option value="4th Year">4th Year</option>
                </select>
              </div>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-bold">
                {editError}
              </div>
            )}

            {/* Dynamic Role UI Interface Preview Card */}
            {(() => {
              const resolved = resolveRoleAndUI(editPost, editSquad);
              return (
                <div
                  className="p-3 rounded-2xl border flex items-center justify-between gap-2.5"
                  style={{ backgroundColor: '#DAF1DE', borderColor: '#8EB69B' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white border border-[#8EB69B] flex items-center justify-center text-[#163832] shrink-0">
                      <Shield size={16} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-black text-[#051F20] block truncate">
                        {resolved.uiTitle}
                      </span>
                      <span className="text-xs font-medium text-[#235347] block truncate">
                        Assigned Clearance: <strong className="font-bold uppercase">{resolved.role}</strong> • Squad: {editSquad}
                      </span>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#163832] text-white text-xs font-black uppercase tracking-wider shrink-0">
                    {resolved.role}
                  </span>
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#DAF1DE]">
              <button
                type="button"
                disabled={isSavingMember}
                onClick={() => { setEditError(null); setSelectedMemberToEdit(null); }}
                className="update-modal-btn-secondary"
                style={{ flex: '0 0 auto' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingMember}
                className="update-modal-btn-primary"
                style={{ flex: '0 0 auto' }}
              >
                {isSavingMember ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </PopupModal>

    </div>
  );
};

export default MemberDirectoryScreen;

