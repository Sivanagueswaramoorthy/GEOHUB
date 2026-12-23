import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  UserModel,
  UserRole,
  UserStatus,
  TeamModel,
  EventModel,
  TaskModel,
  TaskStatus,
  ApprovalItem,
  GalleryItem,
  AttendanceRecord,
  ClubReport,
  NotificationModel,
  MeetingModel,
  MemoryItem,
  ForumMessage,
  ExpenseItem,
  StockItem,
  BudgetChangeRequest,
  DocTemplate,
  VolunteerAssignments,
  WorkDoneStatus,
  EventCompletedData,
  SocialPost,
  CampaignPlan,
  CampaignChecklist,
  DailyNewsItem,
  AuditLogItem,
  EventStatus,
  AttendanceStatus,
} from '../types';
import {
  demoSuperAdmin,
  demoCoordinator,
  demoAdmin,
  initialUsers,
  initialTeams,
  initialEvents,
  initialTasks,
  initialApprovals,
  initialGallery,
  initialAttendance,
  initialReport,
  initialNotifications,
  initialMeetings,
  initialMemories,
  initialForumMessages,
  initialExpenses,
  initialStockItems,
  initialBudgetRequests,
  initialDocTemplates,
  initialSocialPosts,
  initialCampaignPlans,
  initialDailyNews,
} from '../data/mockData';
import { canAccessRoute, canScanForEvent, normalizeRole, getRolePermissions, validateEventOtp, OtpValidationResult } from '../core/permissions';
import { apiClient } from '../api/client';
import { checkForAppUpdate, registerDeviceTelemetry, AppVersionManifest, CheckUpdateResult } from '../core/versionChecker';

interface AppContextType {
  currentUser: UserModel;
  users: UserModel[];
  teams: TeamModel[];
  events: EventModel[];
  tasks: TaskModel[];
  approvals: ApprovalItem[];
  gallery: GalleryItem[];
  attendance: AttendanceRecord[];
  notifications: NotificationModel[];
  report: ClubReport;
  meetings: MeetingModel[];
  memories: MemoryItem[];
  forumMessages: ForumMessage[];
  expenses: ExpenseItem[];
  stockItems: StockItem[];
  budgetRequests: BudgetChangeRequest[];
  docTemplates: DocTemplate[];
  posts: SocialPost[];
  campaigns: CampaignPlan[];
  dailyNews: DailyNewsItem[];
  auditLogs: AuditLogItem[];

  // Navigation & Shell
  activeTab: string;
  selectedEventId: string | null;
  selectedTaskId: string | null;
  selectedTeamId: string | null;
  selectedUserId: string | null;
  isRoleSwitcherOpen: boolean;
  isPhoneFrame: boolean;
  isSyncing: boolean;
  syncStatus: 'connected' | 'syncing' | 'offline';
  lastSyncedAt: Date | null;
  isDbConnected: boolean;
  setIsDbConnected: (connected: boolean) => void;
  isBackendActive: boolean;
  setIsBackendActive: (active: boolean) => void;
  platformModules: Record<string, boolean>;
  toggleModule: (moduleId: string, enabled: boolean) => Promise<void>;
  toggleAllModules: (enabled: boolean) => Promise<void>;
  refreshCloudData: () => Promise<void>;
  syncWithBackend: () => Promise<void>;
  pendingSyncCount: number;
  flushPendingUserSync: () => Promise<number>;
  toast: { message: string; type?: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  hideToast: () => void;

  // Server Diagnostics & Connection Switcher
  isServerModalOpen: boolean;
  setIsServerModalOpen: (open: boolean) => void;
  serverUrl: string;
  setServerUrl: (url: string) => void;
  testServerConnection: () => Promise<{ ok: boolean; latencyMs?: number; message?: string }>;

  // OTA Push Updates
  updateInfo: AppVersionManifest | null;
  isUpdateModalOpen: boolean;
  setIsUpdateModalOpen: (open: boolean) => void;
  isUpdateMandatory: boolean;
  checkForUpdates: (manual?: boolean) => Promise<CheckUpdateResult>;

  // Authentication
  isAuthenticated: boolean;
  loginWithRole: (role: UserRole | string) => void;
  loginWithUser: (user: UserModel) => void;
  logout: () => void;

  // Setters
  setCurrentUser: (user: UserModel) => void;
  switchRole: (role: UserRole | string) => void;
  setActiveTab: (tab: string) => void;
  setSelectedEventId: (id: string | null) => void;
  setSelectedTaskId: (id: string | null) => void;
  setSelectedTeamId: (id: string | null) => void;
  setSelectedUserId: (id: string | null) => void;
  setIsRoleSwitcherOpen: (open: boolean) => void;
  setIsPhoneFrame: (val: boolean | ((prev: boolean) => boolean)) => void;

  // Business Actions
  registerForEvent: (eventId: string) => void;
  registerStudentForEvent: (eventId: string, studentId: string) => void;
  registerMultipleStudentsForEvent: (eventId: string, studentIds: string[]) => void;
  addNewStudentAndRegisterForEvent: (studentData: Omit<UserModel, 'uid'>, eventId: string) => UserModel;
  createEvent: (newEvent: Omit<EventModel, 'id' | 'registeredUserIds' | 'volunteerIds'>) => void;
  updateEventStatus: (eventId: string, newStatus: EventStatus) => { success: boolean; message: string };
  returnEventToDraft: (eventId: string, reason: string) => Promise<{ success: boolean; message: string }>;
  cancelEvent: (eventId: string, cancellationReason: string) => { success: boolean; message: string };
  assignEventScanners: (eventId: string, scannerUserIds: string[]) => { success: boolean; message: string };
  updateEventVolunteerWork: (eventId: string, assignments: VolunteerAssignments, workDone?: WorkDoneStatus) => void;
  completeEventWithData: (eventId: string, completedData: EventCompletedData) => void;
  updateTaskStatus: (taskId: string, status: TaskStatus, proofUrl?: string, proofNote?: string) => void;
  addTaskComment: (taskId: string, text: string) => void;
  createTask: (newTask: Omit<TaskModel, 'id' | 'createdAt' | 'comments'>) => void;
  approveItem: (id: string) => void;
  rejectItem: (id: string, reason: string) => void;
  recordAttendance: (eventId: string, studentId: string) => { success: boolean; message: string; record?: AttendanceRecord };
  overrideAttendance: (recordId: string, newStatus: AttendanceStatus, reason: string) => { success: boolean; message: string };
  publishEventOtp: (eventId: string, otp: string, expiresAt: number, phase?: 'entry' | 'exit') => void;
  markAttendanceWithOtp: (params: { eventId: string; studentId: string; otp: string; phase?: 'entry' | 'exit' }) => OtpValidationResult;
  addStudentToTeam: (student: Omit<UserModel, 'uid'>) => Promise<{ synced: boolean; error?: string }>;
  removeMember: (userIdOrRollNo: string) => Promise<void>;
  updateScholarProfile: (params: {
    userIdOrRollNo: string;
    role: UserRole;
    post?: string;
    squad?: string;
    name?: string;
    department?: string;
    yearOfStudy?: string;
  }) => Promise<UserModel>;
  updateUserRoleAndTeam: (uid: string, role: UserRole, team?: string, isVolunteer?: boolean, status?: UserStatus) => void;
  changeStudentPost: (
    userId: string,
    newPost: string,
    newRole: UserRole,
    department?: string,
    yearOfStudy?: string,
    tenureEnd?: string
  ) => { success: boolean; message: string };
  addAuditLog: (entry: Omit<AuditLogItem, 'id' | 'timestamp'>) => void;
  createMeeting: (meetingData: Omit<MeetingModel, 'id' | 'createdAt'>) => void;
  updateMeetingMoM: (meetingId: string, momNotes: string, actionItems: { task: string; assignedTo: string; isDone: boolean }[]) => void;
  addForumMessage: (msgData: { channelId: 'announcements' | 'coordination' | 'tech_geo' | 'general'; title?: string; content: string }) => void;
  addForumReply: (messageId: string, content: string) => void;
  likeForumMessage: (messageId: string) => void;
  addExpenseItem: (expenseData: Omit<ExpenseItem, 'id' | 'paidBy' | 'status'> & { notes?: string }) => void;
  updateExpenseItem: (id: string, updates: Partial<ExpenseItem>) => void;
  deleteExpenseItem: (id: string) => void;
  addStockItem: (item: Omit<StockItem, 'id'>) => void;
  updateStockItem: (id: string, updates: Partial<StockItem>) => void;
  deleteStockItem: (id: string) => void;
  requestBudgetChange: (teamName: string, requestedAmount: number, reason: string) => void;
  checkBudgetRequest: (id: string) => Promise<boolean>;
  approveBudgetRequest: (id: string) => Promise<boolean>;
  rejectBudgetRequest: (id: string) => Promise<boolean>;
  uploadGalleryItem: (item: Omit<GalleryItem, 'id' | 'uploadedAt'>) => void;
  updateGalleryItem: (id: string, updates: Partial<GalleryItem>) => void;
  deleteGalleryItem: (id: string) => void;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  updateEvent: (eventId: string, updatedFields: Partial<EventModel>) => void;
  togglePinForumMessage: (messageId: string) => void;
  updateBudgetAllocations: (teamName: string, newAllocation: number) => void;
  addPost: (post: Omit<SocialPost, 'id' | 'createdAt'> & { createdAt?: string }) => void;
  updatePost: (id: string, updates: Partial<SocialPost>) => void;
  deletePost: (id: string) => void;
  markPostPublished: (id: string, postUrl?: string) => void;
  submitPostForApproval: (id: string) => Promise<boolean>;
  approvePost: (id: string) => Promise<boolean>;
  rejectPost: (id: string, reason: string) => Promise<boolean>;
  approvePendingUser: (userId: string) => Promise<boolean>;
  rejectPendingUser: (userId: string) => Promise<boolean>;
  addCampaign: (campaign: Omit<CampaignPlan, 'id'>) => void;
  updateCampaignChecklist: (campaignId: string, itemKey: keyof CampaignChecklist, value: boolean) => void;
  addDailyNews: (item: Omit<DailyNewsItem, 'id'>) => void;
  updateDailyNews: (id: string, updates: Partial<DailyNewsItem>) => void;
  deleteDailyNews: (id: string) => void;
  enrollScholar: (data: {
    name: string;
    role?: UserRole;
    squad: string;
    post?: string;
    rollNo?: string;
    email?: string;
    department?: string;
    yearOfStudy?: string;
    isLead?: boolean;
    password?: string;
  }) => Promise<UserModel & { syncedToDb?: boolean; queuedOffline?: boolean; temporaryPassword?: string }>;
  enrollScholarsBatch: (
    items: Array<{
      name: string;
      role?: UserRole;
      squad: string;
      post?: string;
      rollNo: string;
      email?: string;
      department?: string;
      yearOfStudy?: string;
      password?: string;
    }>
  ) => Promise<{ created: UserModel[]; skippedRollNos: string[]; syncedToDb: boolean }>;
  completeProfileSetup: (phone: string, email: string) => Promise<boolean>;
  setUsers: React.Dispatch<React.SetStateAction<UserModel[]>>;
  setExpenses: React.Dispatch<React.SetStateAction<ExpenseItem[]>>;
  setBudgetRequests: React.Dispatch<React.SetStateAction<BudgetChangeRequest[]>>;
  setAuditLogs: React.Dispatch<React.SetStateAction<AuditLogItem[]>>;
}

export const DEFAULT_PLATFORM_MODULES: Record<string, boolean> = {
  events: true,
  members: true,
  squads: true,
  finance: true,
  qr_attendance: true,
  archives: true,
  campaigns: true,
  forum: true,
  documents: true,
};

export const AppContext = createContext<AppContextType | undefined>(undefined);

function safeParseJson<T>(raw: any, fallback: T): T {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw !== 'string') return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadPersistedState<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

function savePersistedState<T>(key: string, data: T): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(data));
    }
  } catch {
    // quota or private mode fallback
  }
}

// Wipe legacy cached data if local storage was created prior to clean slate epoch
try {
  if (typeof window !== 'undefined') {
    const epoch = localStorage.getItem('geohub_db_epoch');
    if (epoch !== '2026-11-18-clean-tidb-sync-v1') {
      localStorage.removeItem('geohub_store_events');
      localStorage.removeItem('geohub_store_tasks');
      localStorage.removeItem('geohub_store_expenses');
      localStorage.removeItem('geohub_store_budgetRequests');
      localStorage.removeItem('geohub_store_auditLogs');
      localStorage.removeItem('geohub_store_users');
      localStorage.removeItem('geohub_store_approvals');
      localStorage.removeItem('geohub_store_attendance');
      localStorage.removeItem('geohub_store_gallery');
      localStorage.removeItem('geohub_store_meetings');
      localStorage.removeItem('geohub_store_notifications');
      // If auth session is for a deleted demo user (not SA01 and not a provisioned user), clear it
      const rawSession = localStorage.getItem('geohub_auth_session') || sessionStorage.getItem('geohub_auth_session');
      if (rawSession) {
        try {
          const s = JSON.parse(rawSession);
          if (s?.user?.rollNo && s.user.rollNo !== 'SA01' && !s.user.rollNo.startsWith('FAC')) {
            localStorage.removeItem('geohub_auth_session');
            sessionStorage.removeItem('geohub_auth_session');
            localStorage.removeItem('geohub_access_token');
          }
        } catch {}
      }
      localStorage.setItem('geohub_db_epoch', '2026-11-18-clean-tidb-sync-v1');
    }
  }
} catch {
  // ignore
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserModel>(() => {
    try {
      const isTestEnv =
        (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test') ||
        (typeof globalThis !== 'undefined' && (globalThis as any).process?.env?.NODE_ENV === 'test');
      if (isTestEnv) {
        return demoSuperAdmin;
      }

      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem('geohub_auth_session') || sessionStorage.getItem('geohub_auth_session');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.token) {
            apiClient.setToken(parsed.token);
          }
          if (parsed?.user) {
            if (parsed.user.role === 'super_admin') {
              try {
                localStorage.removeItem('geohub_auth_session');
                sessionStorage.removeItem('geohub_auth_session');
              } catch {
                // ignore
              }
              return demoCoordinator;
            }
            return parsed.user;
          }
        }
      }
    } catch {
      // ignore
    }
    return demoCoordinator;
  });
  const [users, setUsers] = useState<UserModel[]>(() => loadPersistedState('geohub_store_users', initialUsers));
  const [teams, setTeams] = useState<TeamModel[]>(() => loadPersistedState('geohub_store_teams', initialTeams));
  const [events, setEvents] = useState<EventModel[]>(() => loadPersistedState('geohub_store_events', initialEvents));
  const [tasks, setTasks] = useState<TaskModel[]>(() => loadPersistedState('geohub_store_tasks', initialTasks));
  const [approvals, setApprovals] = useState<ApprovalItem[]>(() => loadPersistedState('geohub_store_approvals', initialApprovals));
  const [gallery, setGallery] = useState<GalleryItem[]>(() => loadPersistedState('geohub_store_gallery', initialGallery));
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => loadPersistedState('geohub_store_attendance', initialAttendance));
  const [notifications, setNotifications] = useState<NotificationModel[]>(() => loadPersistedState('geohub_store_notifications', initialNotifications));
  const [report, setReport] = useState<ClubReport>(() => loadPersistedState('geohub_store_report', initialReport));
  const [meetings, setMeetings] = useState<MeetingModel[]>(() => loadPersistedState('geohub_store_meetings', initialMeetings));
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadPersistedState('geohub_store_memories', initialMemories));
  const [forumMessages, setForumMessages] = useState<ForumMessage[]>(() => loadPersistedState('geohub_store_forumMessages', initialForumMessages));
  const [expenses, setExpenses] = useState<ExpenseItem[]>(() => loadPersistedState('geohub_store_expenses', initialExpenses));
  const [stockItems, setStockItems] = useState<StockItem[]>(() => loadPersistedState('geohub_store_stockItems', initialStockItems));
  const [budgetRequests, setBudgetRequests] = useState<BudgetChangeRequest[]>(() => loadPersistedState('geohub_store_budgetRequests', initialBudgetRequests));
  const [docTemplates, setDocTemplates] = useState<DocTemplate[]>(() => loadPersistedState('geohub_store_docTemplates', initialDocTemplates));
  const [posts, setPosts] = useState<SocialPost[]>(() => loadPersistedState('geohub_store_posts', initialSocialPosts));
  const [campaigns, setCampaigns] = useState<CampaignPlan[]>(() => loadPersistedState('geohub_store_campaigns', initialCampaignPlans));
  const [dailyNews, setDailyNews] = useState<DailyNewsItem[]>(() => loadPersistedState('geohub_store_dailyNews', initialDailyNews));
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>(() => loadPersistedState('geohub_store_auditLogs', []));

  // Auto-persist reactive states to local storage
  useEffect(() => { savePersistedState('geohub_store_users', users); }, [users]);
  useEffect(() => { savePersistedState('geohub_store_teams', teams); }, [teams]);
  useEffect(() => { savePersistedState('geohub_store_events', events); }, [events]);
  useEffect(() => { savePersistedState('geohub_store_tasks', tasks); }, [tasks]);
  useEffect(() => { savePersistedState('geohub_store_expenses', expenses); }, [expenses]);
  useEffect(() => { savePersistedState('geohub_store_budgetRequests', budgetRequests); }, [budgetRequests]);
  useEffect(() => { savePersistedState('geohub_store_auditLogs', auditLogs); }, [auditLogs]);

  const addAuditLog = (entry: Omit<AuditLogItem, 'id' | 'timestamp'>) => {
    const newLog: AuditLogItem = {
      ...entry,
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined') {
        const hash = window.location.hash.split('?')[0].replace(/^#\/?/, '').trim();
        const path = window.location.pathname.replace(/^\//, '').trim();
        if (hash === 'login' || path === 'login') return false;
        const raw = localStorage.getItem('geohub_auth_session') || sessionStorage.getItem('geohub_auth_session');
        if (raw) {
          const parsed = JSON.parse(raw);
          return Boolean(parsed?.user);
        }
        return false;
      }
    } catch {
      // ignore
    }
    return false;
  });
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;
  const [activeTab, setActiveTabState] = useState<string>('home');
  const [toast, setToast] = useState<{ message: string; type?: 'success' | 'error' | 'info' } | null>(null);

  const showToast = (message: string, type?: 'success' | 'error' | 'info') => {
    const resolvedType =
      type ||
      (message.startsWith('✓') ||
      message.toLowerCase().includes('success') ||
      message.toLowerCase().includes('selected event') ||
      message.toLowerCase().includes('copied') ||
      message.toLowerCase().includes('updated') ||
      message.toLowerCase().includes('assigned') ||
      message.toLowerCase().includes('confirmed')
        ? 'success'
        : message.toLowerCase().includes('error') ||
          message.toLowerCase().includes('denied') ||
          message.toLowerCase().includes('invalid') ||
          message.toLowerCase().includes('expired') ||
          message.toLowerCase().includes('failed') ||
          message.toLowerCase().includes('protection rule')
        ? 'error'
        : 'info');

    setToast({ message, type: resolvedType });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  };

  const hideToast = () => {
    setToast(null);
  };

  // OTA Push Update State
  const [updateInfo, setUpdateInfo] = useState<AppVersionManifest | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState<boolean>(false);
  const [isUpdateMandatory, setIsUpdateMandatory] = useState<boolean>(false);

  const checkForUpdates = useCallback(
    async (manual: boolean = false): Promise<CheckUpdateResult> => {
      try {
        const result = await checkForAppUpdate();
        if (result.hasUpdate && result.updateInfo) {
          // If the user already dismissed or started installing this version, do not re-prompt automatically on focus/visibility
          const dismissedVer =
            (typeof localStorage !== 'undefined' ? localStorage.getItem('geohub_dismissed_update_version') : null) ||
            (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('geohub_dismissed_update_version') : null);
          if (!manual && dismissedVer === result.updateInfo.version) {
            return result;
          }
          setUpdateInfo(result.updateInfo);
          setIsUpdateMandatory(result.isMandatory);
          setIsUpdateModalOpen(true);
        } else if (manual) {
          showToast(`You are on the latest version (v${result.currentVersion}).`, 'success');
        }
        return result;
      } catch {
        if (manual) {
          showToast('Could not reach the update server. Try again later.', 'error');
        }
        return {
          hasUpdate: false,
          updateInfo: null,
          isMandatory: false,
          currentVersion: '1.5.4',
          latestVersion: '1.5.4',
        };
      }
    },
    []
  );

  // Lifecycle check on app mount, window focus, and visibility resume
  useEffect(() => {
    registerDeviceTelemetry(currentUser?.rollNo || currentUser?.email);

    // Initial check on app startup
    checkForUpdates(false);

    const handleFocus = () => checkForUpdates(false);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkForUpdates(false);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    if (typeof window !== 'undefined') {
      (window as any).checkAppUpdate = (manual = true) => checkForUpdates(manual);
    }

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentUser?.rollNo, currentUser?.email, checkForUpdates]);

  const setActiveTab = (tab: string) => {
    const guard = canAccessRoute(tab, currentUser.role);
    if (!guard.allowed) {
      const target = guard.redirect || 'home';
      setActiveTabState(target);
      window.location.hash = target;
      showToast(guard.message || "You don't have access", 'error');
      return;
    }
    setActiveTabState(tab);
    window.location.hash = tab;
  };

  useEffect(() => {
    const handleUrlRoute = () => {
      const hash = window.location.hash.split('?')[0].replace(/^#\/?/, '').trim();
      const rawPath = window.location.pathname.replace(/^\//, '').trim();

      // Filter out static asset file paths, index.html, etc. inside Android WebView & web
      const isAssetPath =
        !rawPath ||
        rawPath === 'index.html' ||
        rawPath === 'assets/index.html' ||
        rawPath.startsWith('assets') ||
        rawPath.startsWith('android_asset') ||
        rawPath.includes('android_asset') ||
        rawPath.includes('.html') ||
        rawPath.includes('.js') ||
        rawPath.includes('.css');

      const cleanPath = isAssetPath ? '' : rawPath;
      const targetRoute = hash || cleanPath;

      if (!targetRoute) {
        setActiveTabState('home');
        return;
      }

      if (normalizeRole(currentUser.role) === 'super_admin') {
        const superAdminDecks = [
          'home',
          'access',
          'features',
          'logs',
          'hub',
          'faculty',
          'students',
          'matrix',
          'maintenance',
          'all',
        ];
        if (superAdminDecks.includes(targetRoute)) {
          setActiveTabState('home');
          return;
        }
        if (targetRoute === 'profile') {
          return;
        }
      }

      const guard = canAccessRoute(targetRoute, currentUser.role);
      if (!guard.allowed) {
        const target = guard.redirect || 'home';
        setActiveTabState(target);
        window.location.hash = target;
        showToast(guard.message || "You don't have access", 'error');
      } else {
        setActiveTabState(targetRoute);
      }
    };

    handleUrlRoute();

    window.addEventListener('hashchange', handleUrlRoute);
    return () => window.removeEventListener('hashchange', handleUrlRoute);
  }, [currentUser.role]);

  const [platformModules, setPlatformModules] = useState<Record<string, boolean>>(() =>
    loadPersistedState('geohub_platform_modules', DEFAULT_PLATFORM_MODULES)
  );

  useEffect(() => {
    savePersistedState('geohub_platform_modules', platformModules);
  }, [platformModules]);

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'connected' | 'syncing' | 'offline'>('connected');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // DB & Backend Module Connectivity State (Persisted in localStorage)
  const [isDbConnected, setIsDbConnectedState] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined') {
        const val = localStorage.getItem('geohub_db_connected');
        if (val !== null) return val === 'true';
      }
    } catch {}
    return true;
  });

  const [isBackendActive, setIsBackendActiveState] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined') {
        const val = localStorage.getItem('geohub_backend_active');
        if (val !== null) return val === 'true';
      }
    } catch {}
    return true;
  });

  const setIsDbConnected = useCallback((connected: boolean) => {
    setIsDbConnectedState(connected);
    try {
      localStorage.setItem('geohub_db_connected', String(connected));
      window.dispatchEvent(new Event('geohub_system_state_change'));
    } catch {}
    // Push update to central cloud server to synchronize across all devices
    apiClient.setSystemStatus({ is_db_connected: connected }).catch((err) => {
      console.warn('[AppContext] Failed to sync db state across devices:', err);
    });
  }, []);

  const setIsBackendActive = useCallback((active: boolean) => {
    setIsBackendActiveState(active);
    try {
      localStorage.setItem('geohub_backend_active', String(active));
      window.dispatchEvent(new Event('geohub_system_state_change'));
    } catch {}
    // Push update to central cloud server to synchronize across all devices
    apiClient.setSystemStatus({ is_backend_active: active }).catch((err) => {
      console.warn('[AppContext] Failed to sync backend state across devices:', err);
    });
  }, []);

  useEffect(() => {
    const handleSync = () => {
      try {
        const dbVal = localStorage.getItem('geohub_db_connected');
        if (dbVal !== null) setIsDbConnectedState(dbVal === 'true');
        const beVal = localStorage.getItem('geohub_backend_active');
        if (beVal !== null) setIsBackendActiveState(beVal === 'true');
      } catch {}
    };
    window.addEventListener('geohub_system_state_change', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('geohub_system_state_change', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const [isServerModalOpen, setIsServerModalOpen] = useState<boolean>(false);
  const [serverUrl, setServerUrlState] = useState<string>(() => apiClient.getBaseUrl());
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => {
    try {
      if (typeof window === 'undefined') return 0;
      const raw = localStorage.getItem('geohub_pending_user_sync');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  });
  const pendingSyncCountRef = useRef(pendingSyncCount);
  pendingSyncCountRef.current = pendingSyncCount;
  const sseConnectedRef = useRef(false);

  const flushPendingOutbox = useCallback(async (notifyOnSuccess = true): Promise<number> => {
    if (typeof window === 'undefined') return 0;
    let pendingList: any[] = [];
    try {
      const rawPending = localStorage.getItem('geohub_pending_user_sync');
      if (rawPending) {
        const parsed = JSON.parse(rawPending);
        if (Array.isArray(parsed)) pendingList = parsed;
      }
    } catch {}
    if (pendingList.length === 0) {
      setPendingSyncCount(0);
      return 0;
    }
    const flushRes = await apiClient.enrollUsersBatch(pendingList);
    if (flushRes) {
      localStorage.removeItem('geohub_pending_user_sync');
      setPendingSyncCount(0);
      if (notifyOnSuccess) {
        showToast(`✓ Synced ${pendingList.length} offline member(s) to TiDB Cloud`, 'success');
      }
      window.dispatchEvent(new CustomEvent('geohub_refresh_data'));
      return pendingList.length;
    }
    return 0;
  }, []);

  // Live Backend Data Synchronization with TiDB Cloud FastAPI
  const syncWithBackend = useCallback(async () => {
    if (!isBackendActive) {
      setSyncStatus('offline');
      return;
    }
    const token = apiClient.getToken();
    const hasValidToken = Boolean(token && !token.startsWith('geohub_jwt_mock_'));

    setIsSyncing(true);
    setSyncStatus((prev) => (prev === 'connected' ? 'syncing' : prev));
    try {
      // Flush any offline pending student/faculty enrollments FIRST so they reach TiDB immediately
      await flushPendingOutbox(true).catch(() => 0);

      // 1. Core Public Sync in parallel (single round-trip)
      const [eventsRes, teamsRes, modulesRes, usersRes] = await Promise.allSettled([
        apiClient.getEvents(),
        apiClient.getTeams(),
        apiClient.getPlatformModules(),
        apiClient.getUsers().catch(() => apiClient.getAdminUsers()),
      ]);

      const liveEvents = eventsRes.status === 'fulfilled' ? eventsRes.value : null;
      if (Array.isArray(liveEvents)) {
        setEvents((prev) => {
          const prevMap = new Map(prev.map((ev) => [ev.id, ev]));
          return liveEvents.map((e: any): EventModel => {
            const existing = prevMap.get(e.id);
            return {
              id: e.id,
              title: e.title,
              description: e.description || '',
              category: e.type || 'Academic',
              eventType: e.event_scope === 'external' ? 'external' : 'internal',
              venue: e.venue || 'Campus Auditorium',
              startDate: e.date_time || new Date().toISOString(),
              endDate: e.date_time || new Date().toISOString(),
              status: e.status || 'approved',
              capacity: 350,
              registeredUserIds: Array.isArray(e.registered_user_ids) ? e.registered_user_ids : [],
              volunteerIds: Array.isArray(e.volunteer_user_ids) ? e.volunteer_user_ids : [],
              assignedScannerUserIds: Array.isArray(e.assigned_scanner_user_ids) ? e.assigned_scanner_user_ids : [],
              posterUrl: e.poster_url || undefined,
              geofenceEnabled: Boolean(e.geofence_enabled),
              geofenceRadiusMeters: e.geofence_radius_meters || 100,
              cancellationReason: e.cancellation_reason || undefined,
              returnReason: e.return_reason || undefined,
              budget: Number(e.budget || 0),
              createdBy: e.created_by || 'SA01',
              attendanceCount: Number(e.attendance_count || 0),
              entryOtp: existing?.entryOtp,
              exitOtp: existing?.exitOtp,
              otpExpiresAt: existing?.otpExpiresAt,
              prevEntryOtp: existing?.prevEntryOtp,
              prevOtpExpiresAt: existing?.prevOtpExpiresAt,
            };
          });
        });
      }

      const liveTeams = teamsRes.status === 'fulfilled' ? teamsRes.value : null;
      if (Array.isArray(liveTeams)) {
        setTeams((prev) => prev.map((t) => {
          const matched = liveTeams.find((lt: any) => lt.name.toLowerCase() === t.name.toLowerCase() || lt.id === t.id);
          if (!matched) return { ...t, memberIds: [], leadIds: [] };
          return {
            ...t,
            description: matched.description || t.description,
            memberIds: matched.member_user_ids || [],
            leadIds: matched.admin_user_ids || [],
          };
        }));
      }

      const liveModules = modulesRes.status === 'fulfilled' ? modulesRes.value : null;
      if (liveModules && typeof liveModules === 'object' && !Array.isArray(liveModules)) {
        setPlatformModules((prev) => ({ ...prev, ...liveModules }));
      }

      const liveUsers = usersRes.status === 'fulfilled' ? usersRes.value : null;
      if (Array.isArray(liveUsers)) {
        const mappedUsers: UserModel[] = liveUsers.map((u: any): UserModel => ({
          uid: u.id,
          rollNo: u.roll_no,
          name: u.name,
          email: u.email,
          role: u.role || 'student',
          post: u.post || undefined,
          department: u.department || 'Geoinformatics Engineering',
          yearOfStudy: u.year_of_study || '3rd Year',
          phone: u.phone || undefined,
          team: u.team || undefined,
          teamRole: u.team_role || undefined,
          isVolunteer: Boolean(u.is_volunteer),
          status: u.status || 'active',
          squadMemberships: safeParseJson(u.squad_memberships, []),
        }));
        setUsers(mappedUsers);

        // Keep active authenticated user's role, post, squad, and status synchronized with database truth
        const activeUser = currentUserRef.current;
        if (isAuthenticatedRef.current && hasValidToken && activeUser && mappedUsers.length > 0) {
          const matchedActive = mappedUsers.find(
            (mu) =>
              mu.uid === activeUser.uid ||
              (activeUser.rollNo && mu.rollNo?.toUpperCase() === activeUser.rollNo.toUpperCase())
          );

          if (matchedActive) {
            if (matchedActive.status === 'disabled') {
              try {
                localStorage.removeItem('geohub_auth_session');
                sessionStorage.removeItem('geohub_auth_session');
              } catch {}
              apiClient.setToken(null);
              setIsAuthenticated(false);
              setActiveTabState('login');
            } else if (
              matchedActive.role !== activeUser.role ||
              matchedActive.post !== activeUser.post ||
              matchedActive.team !== activeUser.team ||
              matchedActive.name !== activeUser.name ||
              matchedActive.department !== activeUser.department ||
              matchedActive.yearOfStudy !== activeUser.yearOfStudy
            ) {
              const syncedUser: UserModel = {
                ...activeUser,
                uid: matchedActive.uid,
                name: matchedActive.name,
                role: matchedActive.role,
                post: matchedActive.post,
                team: matchedActive.team,
                department: matchedActive.department,
                yearOfStudy: matchedActive.yearOfStudy,
                squadMemberships: matchedActive.squadMemberships,
              };
              setCurrentUser(syncedUser);
              try {
                const rawLoc = localStorage.getItem('geohub_auth_session');
                const rawSes = sessionStorage.getItem('geohub_auth_session');
                if (rawLoc) {
                  const s = JSON.parse(rawLoc);
                  localStorage.setItem('geohub_auth_session', JSON.stringify({ ...s, user: syncedUser }));
                }
                if (rawSes) {
                  const s = JSON.parse(rawSes);
                  sessionStorage.setItem('geohub_auth_session', JSON.stringify({ ...s, user: syncedUser }));
                }
              } catch {}
            }
          } else if (activeUser.rollNo?.toUpperCase() !== 'SA01') {
            let isInOutbox = false;
            try {
              const rawPending = localStorage.getItem('geohub_pending_user_sync');
              if (rawPending) {
                const list = JSON.parse(rawPending);
                isInOutbox =
                  Array.isArray(list) &&
                  list.some((p: any) => p?.roll_no?.toUpperCase() === activeUser.rollNo?.toUpperCase());
              }
            } catch {}
            if (!isInOutbox) {
              try {
                localStorage.removeItem('geohub_auth_session');
                sessionStorage.removeItem('geohub_auth_session');
              } catch {}
              apiClient.setToken(null);
              setIsAuthenticated(false);
              setActiveTabState('login');
            }
          }
        }
      }

      // 2. Authenticated Workspace Sync in parallel (1 round-trip instead of 12 sequential requests)
      if (hasValidToken) {
        const [
          tasksRes,
          budgetRes,
          expensesRes,
          auditsRes,
          meetingsRes,
          forumRes,
          stockRes,
          galleryRes,
          notifsRes,
          campaignsRes,
          postsRes,
          newsRes,
        ] = await Promise.allSettled([
          apiClient.getTasks('all'),
          apiClient.getBudgetRequests(),
          apiClient.getExpenses(),
          apiClient.getAuditLogs(),
          apiClient.getMeetings(),
          apiClient.getForumMessages(),
          apiClient.getStockItems(),
          apiClient.getGalleryItems(),
          apiClient.getNotifications(),
          apiClient.getCampaigns(),
          apiClient.getPosts(),
          apiClient.getDailyNews(),
        ]);

        const liveTasks = tasksRes.status === 'fulfilled' ? tasksRes.value : null;
        if (Array.isArray(liveTasks)) {
          setTasks(liveTasks.map((t: any): TaskModel => ({
            id: t.id,
            title: t.title,
            description: t.description || '',
            priority: 'medium',
            status: t.status || 'todo',
            team: t.team_id || 'General',
            assigneeId: t.assigned_user_ids?.[0] || 'SA01',
            assigneeName: 'Assigned Scholar',
            createdById: t.created_by || 'SA01',
            createdByName: 'Coordinator',
            dueDate: t.deadline || new Date().toISOString(),
            comments: [],
            createdAt: t.created_at || new Date().toISOString(),
            proofUrl: t.proof_urls?.[0],
          })));
        }

        const liveBudget = budgetRes.status === 'fulfilled' ? budgetRes.value : null;
        if (Array.isArray(liveBudget)) {
          setBudgetRequests(liveBudget.map((b: any): BudgetChangeRequest => ({
            id: b.id,
            eventId: b.event_id || undefined,
            teamName: b.team_name,
            requestedAmount: Number(b.requested_amount || 0),
            currentAllocation: Number(b.current_allocation || 0),
            reason: b.reason,
            requestedBy: b.requested_by,
            requestedAt: b.created_at || new Date().toISOString(),
            checkedBy: b.checked_by || undefined,
            checkedAt: b.checked_at || undefined,
            status: b.status || 'pending',
          })));
        }

        const liveExpenses = expensesRes.status === 'fulfilled' ? expensesRes.value : null;
        if (Array.isArray(liveExpenses)) {
          setExpenses(liveExpenses.map((exp: any): ExpenseItem => ({
            id: exp.id,
            title: exp.title,
            amount: Number(exp.amount || 0),
            category: exp.category,
            buyingDate: exp.date || exp.created_at || new Date().toISOString(),
            eventTitle: exp.event_title || 'General Operations',
            vendorName: 'Official Vendor',
            paidBy: exp.logged_by || 'Treasurer Lead',
            approvedBy: 'Faculty Advisor',
            receiptUrl: exp.receipt_url,
            status: 'approved',
          })));
        }

        const liveAudits = auditsRes.status === 'fulfilled' ? auditsRes.value : null;
        if (Array.isArray(liveAudits)) {
          setAuditLogs(liveAudits.map((a: any): AuditLogItem => ({
            id: a.id,
            actorId: a.actor_id,
            actorName: a.actor_name,
            action: a.action,
            targetType: a.target_type,
            targetId: a.target_id,
            targetName: a.target_name,
            details: a.details,
            timestamp: a.timestamp || new Date().toISOString(),
          })));
        }

        const liveMeetings = meetingsRes.status === 'fulfilled' ? meetingsRes.value : null;
        if (Array.isArray(liveMeetings)) {
          setMeetings(liveMeetings.map((m: any): MeetingModel => ({
            id: m.id,
            title: m.title,
            type: m.type || 'general',
            eventId: m.event_id,
            eventTitle: m.event_title,
            dateTime: m.date_time || new Date().toISOString(),
            venue: m.venue || 'Campus Auditorium',
            organizerName: m.organizer_name || 'Coordinator',
            attendeeIds: Array.isArray(m.attendee_ids) ? m.attendee_ids : [],
            agenda: m.agenda || '',
            momNotes: m.mom_notes,
            actionItems: Array.isArray(m.action_items) ? m.action_items : [],
            status: m.status || 'scheduled',
            createdAt: m.created_at || new Date().toISOString(),
          })));
        }

        const liveForum = forumRes.status === 'fulfilled' ? forumRes.value : null;
        if (Array.isArray(liveForum)) {
          setForumMessages(liveForum.map((fm: any): ForumMessage => ({
            id: fm.id,
            channelId: fm.channel_id,
            authorId: fm.author_id,
            authorName: fm.author_name,
            authorRole: fm.author_role,
            authorAvatar: fm.author_avatar,
            title: fm.title,
            content: fm.content,
            timestamp: fm.timestamp,
            likes: Number(fm.likes || 0),
            likedBy: Array.isArray(fm.liked_by) ? fm.liked_by : [],
            pinned: Boolean(fm.pinned),
            replies: Array.isArray(fm.replies) ? fm.replies : [],
          })));
        }

        const liveStock = stockRes.status === 'fulfilled' ? stockRes.value : null;
        if (Array.isArray(liveStock)) {
          setStockItems(liveStock.map((s: any): StockItem => ({
            id: s.id,
            name: s.name,
            category: s.category || 'Logistics',
            quantity: Number(s.quantity || 0),
            unit: s.unit || 'pcs',
            minThreshold: Number(s.min_threshold || 5),
            unitCost: Number(s.unit_cost || 0),
            lastRestocked: s.last_restocked || '',
            location: s.location || 'Main Store',
            status: s.status || 'in_stock',
          })));
        }

        const liveGallery = galleryRes.status === 'fulfilled' ? galleryRes.value : null;
        if (Array.isArray(liveGallery)) {
          setGallery(liveGallery.map((g: any): GalleryItem => ({
            id: g.id,
            title: g.title,
            eventId: g.event_id || '',
            eventTitle: g.event_title || '',
            academicYear: g.academic_year || '2025-26',
            category: g.category || 'photos',
            url: g.url,
            thumbnailUrl: g.thumbnail_url,
            uploadedByName: g.uploaded_by_name || 'Documentation Lead',
            uploadedAt: g.uploaded_at || new Date().toISOString(),
            fileSizeBytes: g.file_size_bytes,
            caption: g.caption,
          })));
        }

        const liveNotifs = notifsRes.status === 'fulfilled' ? notifsRes.value : null;
        if (Array.isArray(liveNotifs)) {
          setNotifications(liveNotifs.map((n: any): NotificationModel => ({
            id: n.id,
            title: n.title,
            message: n.message,
            type: (n.type as any) || 'info',
            timestamp: n.created_at || new Date().toISOString(),
            isRead: Boolean(n.is_read),
          })));
        }

        const liveCampaigns = campaignsRes.status === 'fulfilled' ? campaignsRes.value : null;
        if (Array.isArray(liveCampaigns) && liveCampaigns.length > 0) {
          setCampaigns(liveCampaigns.map((c: any): CampaignPlan => ({
            id: c.id,
            title: c.title,
            eventId: '',
            eventTitle: '',
            startDate: c.start_date,
            endDate: c.end_date,
            targetAudience: c.target_audience || 'General Campus',
            status: c.status || 'planning',
            checklist: typeof c.checklist === 'string' ? JSON.parse(c.checklist) : (c.checklist || {}),
          })));
        }

        const livePosts = postsRes.status === 'fulfilled' ? postsRes.value : null;
        if (Array.isArray(livePosts) && livePosts.length > 0) {
          setPosts(livePosts.map((p: any): SocialPost => ({
            id: p.id,
            platform: (p.platform as any) || 'all',
            status: (p.status as any) || 'draft',
            caption: p.content || p.title,
            scheduledDate: p.scheduled_for,
            publishedDate: p.published_at,
            hashtags: Array.isArray(p.tags) ? p.tags : (typeof p.tags === 'string' ? JSON.parse(p.tags) : []),
            authorName: p.author_name,
            reviewedBy: p.reviewed_by || undefined,
            reviewReason: p.review_reason || undefined,
            mediaUrl: p.image_url,
            createdAt: p.created_at || new Date().toISOString(),
          })));
        }

        const liveNews = newsRes.status === 'fulfilled' ? newsRes.value : null;
        if (Array.isArray(liveNews) && liveNews.length > 0) {
          setDailyNews(liveNews.map((dn: any): DailyNewsItem => ({
            id: dn.id,
            title: dn.title,
            content: dn.content,
            date: dn.published_at || new Date().toISOString().split('T')[0],
            publishedAt: dn.published_at,
            category: dn.category || 'announcement',
            author: dn.author_name || 'System SuperAdmin',
            authorName: dn.author_name,
            hashtags: Array.isArray(dn.tags) ? dn.tags : (typeof dn.tags === 'string' ? JSON.parse(dn.tags) : []),
            status: 'published',
          })));
        }
      }

      setSyncStatus('connected');
      setLastSyncedAt(new Date());
    } catch {
      // Resilient fallback keeps local cache when server is starting up or offline
      setSyncStatus('offline');
    } finally {
      setIsSyncing(false);
    }
    },
    []
  );

  const refreshCloudData = useCallback(async () => {
    await syncWithBackend();
    showToast('✓ Synchronized with cloud server', 'success');
  }, [syncWithBackend, showToast]);

  const setServerUrl = useCallback((newUrl: string) => {
    apiClient.setBaseUrl(newUrl);
    setServerUrlState(apiClient.getBaseUrl());
    syncWithBackend();
    showToast('Server connection URL updated', 'info');
  }, [syncWithBackend, showToast]);

  const testServerConnection = useCallback(async () => {
    return await apiClient.testServerHealth();
  }, []);

  // Listen to cross-module data refresh events (e.g. from SuperAdmin operations portal)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleDataRefresh = () => {
      syncWithBackend();
    };
    window.addEventListener('geohub_refresh_data', handleDataRefresh);
    return () => {
      window.removeEventListener('geohub_refresh_data', handleDataRefresh);
    };
  }, [syncWithBackend]);

  // 1. Real-Time Multi-Device SSE Event Stream
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let unsubscribe: (() => void) | null = null;
    let reconnectTimeout: any = null;
    let isMounted = true;

    const connectSSE = () => {
      try {
        unsubscribe = apiClient.subscribeToSyncStream(
          (payload) => {
            if (!isMounted) return;
            const { type, data } = payload;

            if (type === 'SYNC_CONNECTED') {
              sseConnectedRef.current = true;
              setSyncStatus('connected');
              setLastSyncedAt(new Date());
              if (pendingSyncCountRef.current > 0) {
                syncWithBackend();
              }
              return;
            }

            if (type === 'PLATFORM_PURGED') {
              try {
                localStorage.removeItem('geohub_store_events');
                localStorage.removeItem('geohub_store_tasks');
                localStorage.removeItem('geohub_store_expenses');
                localStorage.removeItem('geohub_store_budgetRequests');
                localStorage.removeItem('geohub_store_auditLogs');
                localStorage.removeItem('geohub_store_gallery');
                localStorage.removeItem('geohub_store_attendance');
                localStorage.removeItem('geohub_store_approvals');
                localStorage.removeItem('geohub_store_users');
              } catch {}
              setEvents([]);
              setTasks([]);
              setExpenses([]);
              setBudgetRequests([]);
              setAuditLogs([]);
              setGallery([]);
              setAttendance([]);
              setApprovals([]);
              setPosts([]);
              setCampaigns([]);
              setDailyNews([]);
              syncWithBackend();
              showToast('Platform clean slate synchronized across devices', 'info');
              return;
            }

            if (type === 'EVENT_CREATED' && data?.title) {
              showToast(`✓ New event synchronized: ${data.title}`, 'info');
            } else if (type === 'EVENT_DELETED' && data?.id) {
              setEvents((prev) => prev.filter((ev) => ev.id !== data.id));
              showToast('Event removed by administrator', 'info');
            } else if (type === 'EVENT_CANCELLED' && data?.title) {
              showToast(`Event cancelled: ${data.title}`, 'info');
            } else if (type === 'MEMBER_ENROLLED' && data?.name) {
              syncWithBackend();
              showToast(`✓ New scholar enrolled: ${data.name}`, 'info');
            } else if (type === 'USER_UPDATED' && data?.name) {
              syncWithBackend();
              showToast(`✓ Profile updated: ${data.name}`, 'info');
            } else if (type === 'BATCH_USERS_UPDATED') {
              syncWithBackend();
              showToast('✓ Member records updated', 'info');
            } else if (type === 'MEMBER_DELETED') {
              syncWithBackend();
            } else if (type === 'FACULTY_PROVISIONED' && data?.name) {
              syncWithBackend();
              showToast(`✓ Faculty Advisor provisioned: ${data.name}`, 'info');
            } else if (type === 'FACULTY_UPDATED' && data?.name) {
              syncWithBackend();
              showToast(`✓ Faculty record updated: ${data.name}`, 'info');
            } else if (type === 'FACULTY_DELETED') {
              syncWithBackend();
              showToast('Faculty account updated', 'info');
            } else if (type === 'MODULE_STATUS_CHANGED' && data) {
              setPlatformModules((prev) => ({ ...prev, ...data }));
              showToast('Platform module configuration updated', 'info');
            } else if (type === 'CAMPUS_BROADCAST' && data?.title) {
              showToast(`🔔 Campus Alert: ${data.title}`, 'info');
            } else if (type === 'POST_CREATED' || type === 'POST_UPDATED') {
              showToast('✓ Media studio updated', 'info');
            } else if (type === 'CAMPAIGN_UPDATED' || type === 'DOCUMENT_UPLOADED') {
              showToast('✓ Chapter records updated', 'info');
            } else if (type === 'MEMBER_CLEARANCE_UPDATED') {
              syncWithBackend();
              showToast('Member permissions updated', 'info');
            } else if (type === 'SYSTEM_STATUS_CHANGED' && data) {
              if (typeof data.is_backend_active === 'boolean') {
                setIsBackendActiveState(data.is_backend_active);
                try {
                  localStorage.setItem('geohub_backend_active', String(data.is_backend_active));
                } catch {}
              }
              if (typeof data.is_db_connected === 'boolean') {
                setIsDbConnectedState(data.is_db_connected);
                try {
                  localStorage.setItem('geohub_db_connected', String(data.is_db_connected));
                } catch {}
              }
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('geohub_system_state_change'));
              }
              if (data.is_backend_active === false) {
                showToast('System is now under maintenance mode across all devices.', 'info');
              } else if (data.is_backend_active === true) {
                showToast('System maintenance completed. Live operations resumed.', 'success');
              }
            }

            // Always synchronize latest full authoritative state from backend
            syncWithBackend();
            setLastSyncedAt(new Date());
            setSyncStatus('connected');
          },
          () => {
            if (!isMounted) return;
            sseConnectedRef.current = false;
            setSyncStatus('offline');
            if (reconnectTimeout) clearTimeout(reconnectTimeout);
            reconnectTimeout = setTimeout(connectSSE, 5000);
          }
        );
        setSyncStatus('connected');
      } catch {
        if (isMounted) {
          sseConnectedRef.current = false;
          setSyncStatus('offline');
          reconnectTimeout = setTimeout(connectSSE, 6000);
        }
      }
    };

    connectSSE();

    return () => {
      isMounted = false;
      sseConnectedRef.current = false;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (unsubscribe) unsubscribe();
    };
  }, [syncWithBackend, showToast]);

  // 2. Adaptive Polling & On-Focus Lifecycle Synchronization
  useEffect(() => {
    const pollSystemStatus = async () => {
      try {
        const health = await apiClient.testServerHealth();
        if (health) {
          if (typeof health.is_backend_active === 'boolean') {
            setIsBackendActiveState((prev) => {
              if (prev !== health.is_backend_active) {
                try {
                  localStorage.setItem('geohub_backend_active', String(health.is_backend_active));
                  window.dispatchEvent(new Event('geohub_system_state_change'));
                } catch {}
                return health.is_backend_active!;
              }
              return prev;
            });
          }
          if (typeof health.is_db_connected === 'boolean') {
            setIsDbConnectedState((prev) => {
              if (prev !== health.is_db_connected) {
                try {
                  localStorage.setItem('geohub_db_connected', String(health.is_db_connected));
                  window.dispatchEvent(new Event('geohub_system_state_change'));
                } catch {}
                return health.is_db_connected!;
              }
              return prev;
            });
          }
        }
      } catch {}
    };

    // Avoid triggering heavy 16-call workspace sync on the Login screen so Sign In never competes for bandwidth
    if (!isAuthenticated) {
      return;
    }

    pollSystemStatus();
    syncWithBackend();

    // Adaptive foreground polling: 60s safety poll when SSE stream is healthy, 8s fallback when disconnected
    let lastPollAt = Date.now();
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const requiredGapMs = sseConnectedRef.current ? 60000 : 8000;
      if (Date.now() - lastPollAt >= requiredGapMs) {
        lastPollAt = Date.now();
        pollSystemStatus();
        syncWithBackend();
      }
    }, 8000);

    // On-focus & visibility change: immediately pull updates when user unlocks phone or switches back
    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        pollSystemStatus();
        syncWithBackend();
      }
    };

    const handleOnline = () => {
      syncWithBackend();
      setSyncStatus('connected');
    };

    const handleOffline = () => {
      setSyncStatus('offline');
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncWithBackend, isAuthenticated]);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [isRoleSwitcherOpen, setIsRoleSwitcherOpen] = useState<boolean>(false);
  const [isPhoneFrame, setIsPhoneFrame] = useState<boolean>(() => {
    try {
      localStorage.setItem('geohub_phone_frame', 'false');
      return false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('geohub_phone_frame', String(isPhoneFrame));
    } catch {
      // ignore
    }
  }, [isPhoneFrame]);

  const loginWithUser = (user: UserModel) => {
    let effectiveUser = user;
    try {
      if (typeof window !== 'undefined') {
        const isCompleted =
          user.hasCompletedProfileSetup ||
          localStorage.getItem(`geohub_profile_setup_completed_${user.uid}`) === 'true' ||
          (user.rollNo && localStorage.getItem(`geohub_profile_setup_completed_${user.rollNo.toUpperCase()}`) === 'true');
        if (isCompleted && !effectiveUser.hasCompletedProfileSetup) {
          effectiveUser = { ...effectiveUser, hasCompletedProfileSetup: true };
        }
      }
    } catch {}

    setCurrentUser(effectiveUser);
    setIsAuthenticated(true);
    setUsers((prev) => (prev.some((u) => u.uid === effectiveUser.uid) ? prev.map((u) => u.uid === effectiveUser.uid ? { ...u, ...effectiveUser } : u) : [effectiveUser, ...prev]));
    
    // Ensure auth session is safely mirrored in localStorage
    try {
      if (typeof window !== 'undefined') {
        const existing = localStorage.getItem('geohub_auth_session');
        if (!existing) {
          localStorage.setItem('geohub_auth_session', JSON.stringify({
            user: effectiveUser,
            token: apiClient.getToken() || `geohub_jwt_token_${effectiveUser.uid}`,
            rememberMe: true,
            createdAt: Date.now(),
          }));
        }
      }
    } catch {
      // ignore
    }

    switch (effectiveUser.role) {
      case 'super_admin':
      case 'admin':
      case 'coordinator':
      case 'team_admin':
      case 'social_media':
      case 'documentation':
      case 'treasurer':
      case 'member':
      case 'volunteer':
      default:
        setActiveTab('home');
        break;
    }
    setSelectedEventId(null);
    setSelectedTaskId(null);
    setSelectedTeamId(null);
    setSelectedUserId(null);
  };

  const loginWithRole = (role: UserRole | string) => {
    const norm = normalizeRole(role);
    if (norm === 'super_admin') {
      loginWithUser(demoSuperAdmin);
      return;
    }
    const existing = users.find((u) => normalizeRole(u.role) === norm && u.status === 'active');
    if (existing) {
      loginWithUser(existing);
    } else {
      loginWithUser(demoCoordinator);
    }
  };

  const switchRole = (role: UserRole | string) => {
    loginWithRole(role);
    setIsRoleSwitcherOpen(false);
  };

  const toggleModule = useCallback(
    async (moduleId: string, enabled: boolean) => {
      const updated = { ...platformModules, [moduleId]: enabled };
      setPlatformModules(updated);
      try {
        await apiClient.updatePlatformModules({ [moduleId]: enabled });
        showToast(`Module "${moduleId}" is now ${enabled ? 'ACTIVE' : 'PAUSED'}`, 'info');
      } catch (err: any) {
        showToast(err?.message || 'Failed to update module state', 'error');
      }
    },
    [platformModules, showToast]
  );

  const toggleAllModules = useCallback(
    async (enabled: boolean) => {
      const updated: Record<string, boolean> = {};
      Object.keys(platformModules).forEach((k) => {
        updated[k] = enabled;
      });
      setPlatformModules(updated);
      try {
        await apiClient.updatePlatformModules(updated);
        showToast(`All platform modules set to ${enabled ? 'ACTIVE' : 'PAUSED'}`, 'info');
      } catch (err: any) {
        showToast(err?.message || 'Failed to update modules', 'error');
      }
    },
    [platformModules, showToast]
  );

  const logout = () => {
    try {
      localStorage.removeItem('geohub_auth_session');
      sessionStorage.removeItem('geohub_auth_session');
    } catch {
      // ignore
    }
    apiClient.setToken(null);
    setIsAuthenticated(false);
    setCurrentUser(demoCoordinator);
    setActiveTabState('login');
    setSelectedEventId(null);
    setSelectedTaskId(null);
    setSelectedTeamId(null);
    setSelectedUserId(null);
    setIsRoleSwitcherOpen(false);
    if (typeof window !== 'undefined') {
      window.location.hash = 'login';
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSessionExpired = (e: any) => {
      logout();
      showToast(e?.detail?.reason || 'Signed out by admin');
    };
    window.addEventListener('geohub:session-expired', handleSessionExpired);
    return () => window.removeEventListener('geohub:session-expired', handleSessionExpired);
  }, []);

  const registerForEvent = (eventId: string) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        const isRegistered = ev.registeredUserIds.includes(currentUser.uid);
        const updatedIds = isRegistered
          ? ev.registeredUserIds.filter((id) => id !== currentUser.uid)
          : [...ev.registeredUserIds, currentUser.uid];
        return { ...ev, registeredUserIds: updatedIds };
      })
    );
    apiClient.registerForEvent(eventId).catch((err: any) => {
      console.warn('[Event Register] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const registerStudentForEvent = (eventId: string, studentId: string) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        if (ev.registeredUserIds.includes(studentId)) return ev;
        return { ...ev, registeredUserIds: [...ev.registeredUserIds, studentId] };
      })
    );
    apiClient.registerForEvent(eventId).catch((err: any) => {
      console.warn('[Event Register] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const registerMultipleStudentsForEvent = (eventId: string, studentIds: string[]) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        const toAdd = studentIds.filter((id) => !ev.registeredUserIds.includes(id));
        if (toAdd.length === 0) return ev;
        return { ...ev, registeredUserIds: [...ev.registeredUserIds, ...toAdd] };
      })
    );
  };

  const addNewStudentAndRegisterForEvent = (
    studentData: Omit<UserModel, 'uid'>,
    eventId: string
  ): UserModel => {
    const newUid = `u_${Date.now()}`;
    const newStudent: UserModel = {
      ...studentData,
      uid: newUid,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    setUsers((prev) => [...prev, newStudent]);
    if (newStudent.team) {
      setTeams((prev) =>
        prev.map((tm) => {
          if (tm.name.toLowerCase() === newStudent.team?.toLowerCase()) {
            return { ...tm, memberIds: [...tm.memberIds, newUid] };
          }
          return tm;
        })
      );
    }
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        return { ...ev, registeredUserIds: [...ev.registeredUserIds, newUid] };
      })
    );

    // Sync student enrollment with TiDB Cloud
    apiClient.enrollUser({
      name: studentData.name,
      roll_no: studentData.rollNo || `21GEO${Date.now().toString().slice(-4)}`,
      email: studentData.email || `scholar_${Date.now()}@college.edu`,
      role: studentData.role || 'student',
      department: studentData.department,
      team: studentData.team,
      team_role: studentData.teamRole,
    }).catch(() => {});

    return newStudent;
  };

  const createEvent = async (newEventData: Omit<EventModel, 'id' | 'registeredUserIds' | 'volunteerIds'>) => {
    const tempId = `event_${Date.now()}`;
    const newEvent: EventModel = {
      ...newEventData,
      id: tempId,
      registeredUserIds: [currentUser.uid],
      volunteerIds: [],
    };
    setEvents((prev) => [newEvent, ...prev]);

    try {
      let resolvedDateTime = newEventData.startDate;
      if (resolvedDateTime && !resolvedDateTime.includes('T')) {
        resolvedDateTime = `${resolvedDateTime}T10:00:00Z`;
      }
      if (!resolvedDateTime) {
        resolvedDateTime = new Date().toISOString();
      }

      const serverEvent = await apiClient.createEvent({
        title: newEventData.title,
        type: newEventData.category,
        event_scope: newEventData.eventType === 'external' ? 'external' : 'internal',
        date_time: resolvedDateTime,
        venue: newEventData.venue,
        description: newEventData.description,
        budget: newEventData.budget || 0,
        academic_year: '2026-2027',
        volunteer_user_ids: [],
        status: newEventData.status || 'approved',
      });

      if (serverEvent && serverEvent.id) {
        setEvents((prev) =>
          prev.map((ev) => (ev.id === tempId ? { ...ev, id: serverEvent.id } : ev))
        );
        showToast('✓ Event created and synchronized to cloud!', 'success');
      } else {
        showToast('✓ Event created.', 'success');
      }
    } catch (err: any) {
      console.warn('[Event Sync] Cloud server unreachable, saved locally:', err?.message);
      showToast('Event saved on this phone. Cloud sync pending.', 'info');
    }
  };

  const updateEvent = (eventId: string, updatedFields: Partial<EventModel>) => {
    const previousEvent = events.find((ev) => ev.id === eventId);
    setEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, ...updatedFields } : ev))
    );

    const payload: Record<string, any> = {};
    if (updatedFields.title !== undefined) payload.title = updatedFields.title;
    if (updatedFields.category !== undefined) payload.type = updatedFields.category;
    if (updatedFields.eventType !== undefined) {
      payload.event_scope = updatedFields.eventType === 'external' ? 'external' : 'internal';
    }
    if (updatedFields.startDate !== undefined) {
      payload.date_time = updatedFields.startDate.includes('T')
        ? updatedFields.startDate
        : `${updatedFields.startDate}T10:00:00Z`;
    }
    if (updatedFields.venue !== undefined) payload.venue = updatedFields.venue;
    if (updatedFields.description !== undefined) payload.description = updatedFields.description;
    if (updatedFields.budget !== undefined) payload.budget = updatedFields.budget;
    if (updatedFields.posterUrl !== undefined) payload.poster_url = updatedFields.posterUrl;
    if (updatedFields.geofenceEnabled !== undefined) payload.geofence_enabled = updatedFields.geofenceEnabled;
    if (updatedFields.geofenceRadiusMeters !== undefined) {
      payload.geofence_radius_meters = updatedFields.geofenceRadiusMeters;
    }

    // Status transitions must go through updateEventStatus / returnEventToDraft / cancelEvent
    if (Object.keys(payload).length > 0) {
      apiClient.updateEvent(eventId, payload).catch((err: any) => {
        if (previousEvent) {
          setEvents((prev) => prev.map((ev) => (ev.id === eventId ? previousEvent : ev)));
        }
        showToast(err?.message || 'Failed to save event changes to server.', 'error');
      });
    }
  };

  const updateTaskStatus = (taskId: string, status: TaskStatus, proofUrl?: string, proofNote?: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          status,
          proofUrl: proofUrl ?? t.proofUrl,
          proofNote: proofNote ?? t.proofNote,
          completedAt: status === 'done' ? new Date().toISOString() : undefined,
        };
      })
    );

    // Sync task status update to TiDB Cloud
    apiClient.updateTaskStatus(taskId, status).catch(() => {});
  };

  const addTaskComment = (taskId: string, text: string) => {
    const newComment = {
      id: `c_${Date.now()}`,
      authorName: currentUser.name,
      text,
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        return { ...t, comments: [...t.comments, newComment] };
      })
    );
  };

  const createTask = (newTaskData: Omit<TaskModel, 'id' | 'createdAt' | 'comments'>) => {
    const newId = `task_${Date.now()}`;
    const newTask: TaskModel = {
      ...newTaskData,
      id: newId,
      comments: [],
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [newTask, ...prev]);

    // Persist task to TiDB Cloud backend
    apiClient.createTask({
      title: newTaskData.title,
      description: newTaskData.description,
      team_id: newTaskData.team,
      assigned_user_ids: newTaskData.assigneeId ? [newTaskData.assigneeId] : [],
      deadline: newTaskData.dueDate,
      status: newTaskData.status || 'todo',
    }).then((created) => {
      if (created && created.id) {
        setTasks((prev) => prev.map((t) => (t.id === newId ? { ...t, id: created.id } : t)));
      }
    }).catch((err: any) => {
      console.warn('[Task Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const approveItem = (id: string) => {
    const item = approvals.find((a) => a.id === id);
    if (!item) return;

    // Defense in depth: Separation of duties — only Coordinator (canApproveBudget, never super_admin/faculty) can approve budgets
    if (item.type === 'budget') {
      const normRole = normalizeRole(currentUser.role);
      const perms = getRolePermissions(currentUser.role);
      if (normRole === 'super_admin' || !perms.canApproveBudget) {
        showToast('Permission denied: Only Coordinator can approve budget requests.', 'error');
        return;
      }
      if (item.applicantId === currentUser.uid) {
        showToast('Protection Rule: You cannot approve your own budget request.', 'error');
        return;
      }
      const matchedReq = budgetRequests.find((b) => b.id === item.id);
      if (matchedReq && matchedReq.status !== 'checked') {
        showToast('Budget request must be checked by Treasurer before approval.', 'error');
        return;
      }

      const token = apiClient.getToken();
      if (token && !token.startsWith('geohub_jwt_mock_')) {
        void apiClient.approveBudgetRequest(item.id)
          .then(() => {
            setApprovals((prev) =>
              prev.map((it) =>
                it.id === id
                  ? { ...it, status: 'approved', reviewedAt: new Date().toISOString(), reviewedBy: currentUser.name }
                  : it
              )
            );
            setBudgetRequests((prev) =>
              prev.map((b) => (b.id === id ? { ...b, status: 'approved' } : b))
            );
            addAuditLog({
              actorId: currentUser.uid,
              actorName: currentUser.name,
              actorRole: currentUser.role,
              action: 'budget_approval',
              targetType: item.type,
              targetId: item.id,
              targetName: item.title,
              beforeState: matchedReq?.status || 'checked',
              afterState: 'approved',
              details: `Approved ${item.type}: ${item.title} (${item.subtitle})`,
            });
            showToast('Budget request approved.', 'success');
          })
          .catch((err: any) => {
            showToast(err?.message || 'Unable to approve budget request.', 'error');
          });
        return;
      }
    }

    setApprovals((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        return {
          ...it,
          status: 'approved',
          reviewedAt: new Date().toISOString(),
          reviewedBy: currentUser.name,
        };
      })
    );

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      action: item.type === 'budget' ? 'budget_approval' : 'item_approval',
      targetType: item.type,
      targetId: item.id,
      targetName: item.title,
      beforeState: 'pending',
      afterState: 'approved',
      details: `Approved ${item.type}: ${item.title} (${item.subtitle})`,
    });
  };

  const rejectItem = (id: string, reason: string) => {
    const item = approvals.find((a) => a.id === id);
    if (item?.type === 'budget') {
      const token = apiClient.getToken();
      if (token && !token.startsWith('geohub_jwt_mock_')) {
        void apiClient.rejectBudgetRequest(id)
          .then(() => {
            setApprovals((prev) =>
              prev.map((it) =>
                it.id === id
                  ? {
                      ...it,
                      status: 'rejected',
                      rejectionReason: reason,
                      reviewedAt: new Date().toISOString(),
                      reviewedBy: currentUser.name,
                    }
                  : it
              )
            );
            setBudgetRequests((prev) =>
              prev.map((b) => (b.id === id ? { ...b, status: 'rejected' } : b))
            );
            addAuditLog({
              actorId: currentUser.uid,
              actorName: currentUser.name,
              actorRole: currentUser.role,
              action: 'budget_rejection',
              targetType: item.type,
              targetId: item.id,
              targetName: item.title,
              beforeState: 'pending',
              afterState: 'rejected',
              details: `Rejected ${item.type}. Reason: ${reason}`,
            });
            showToast('Budget request rejected.', 'info');
          })
          .catch((err: any) => {
            showToast(err?.message || 'Unable to reject budget request.', 'error');
          });
        return;
      }
    }

    setApprovals((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        return {
          ...it,
          status: 'rejected',
          rejectionReason: reason,
          reviewedAt: new Date().toISOString(),
          reviewedBy: currentUser.name,
        };
      })
    );

    if (item) {
      addAuditLog({
        actorId: currentUser.uid,
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: item.type === 'budget' ? 'budget_rejection' : 'item_rejection',
        targetType: item.type,
        targetId: item.id,
        targetName: item.title,
        beforeState: 'pending',
        afterState: 'rejected',
        details: `Rejected ${item.type}. Reason: ${reason}`,
      });
    }
  };

  const recordAttendance = (eventId: string, studentId: string) => {
    const targetEvent = events.find((e) => e.id === eventId);
    if (!targetEvent) {
      return { success: false, message: 'Event not found.' };
    }

    // Layer 3 Verification: Scanner must be explicitly assigned to this event
    const assignedScanners = targetEvent.assignedScannerUserIds || targetEvent.volunteerIds || [];
    if (!canScanForEvent(currentUser.uid, assignedScanners)) {
      return {
        success: false,
        message: 'Permission Denied: You are not assigned as an attendance scanner for this event.',
      };
    }

    const targetUser = users.find((u) => u.uid === studentId);
    if (!targetUser) {
      return { success: false, message: 'Student ID not recognized in club database.' };
    }

    // Check if student is registered for the respective event
    const isRegistered = targetEvent.registeredUserIds.includes(studentId);
    if (!isRegistered) {
      return {
        success: false,
        message: `Registration Required: ${targetUser.name} is NOT registered for "${targetEvent.title}". Only registered students can be marked for attendance.`,
      };
    }

    // Check if already checked in
    const existing = attendance.find((a) => a.eventId === eventId && a.userId === studentId);
    if (existing) {
      return { success: false, message: `Duplicate scan: ${targetUser.name} is already checked in for this event!` };
    }

    const newRecord: AttendanceRecord = {
      id: `att_${Date.now()}`,
      eventId,
      eventTitle: targetEvent.title,
      userId: targetUser.uid,
      userName: targetUser.name,
      userEmail: targetUser.email,
      team: targetUser.team,
      checkInTime: new Date().toISOString(),
      scannedByVolunteerId: currentUser.uid,
      scannedByVolunteerName: currentUser.name,
      status: 'verified',
    };

    setAttendance((prev) => [newRecord, ...prev]);

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      action: 'attendance_override',
      targetType: 'attendance',
      targetId: newRecord.id,
      targetName: targetUser.name,
      details: `Verified check-in for ${targetUser.name} at "${targetEvent.title}"`,
    });

    return { success: true, message: `Verified! Check-in confirmed for ${targetUser.name}.`, record: newRecord };
  };

  const overrideAttendance = (
    recordId: string,
    newStatus: AttendanceStatus,
    reason: string
  ): { success: boolean; message: string } => {
    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      showToast('A mandatory reason is required for manual override.', 'error');
      return { success: false, message: 'Mandatory reason required' };
    }
    const perms = getRolePermissions(currentUser.role);
    if (!perms.canOverrideAttendance) {
      showToast('Permission denied: Faculty or Coordinator role required.', 'error');
      return { success: false, message: 'Permission denied' };
    }

    setAttendance((prev) =>
      prev.map((rec) => {
        if (rec.id !== recordId) return rec;
        return {
          ...rec,
          status: newStatus,
          overrideReason: cleanReason,
          overriddenBy: currentUser.name,
        };
      })
    );

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      action: 'attendance_override',
      targetType: 'attendance',
      targetId: recordId,
      targetName: `Attendance Override (${newStatus})`,
      details: `Status set to ${newStatus}. Reason: ${cleanReason}`,
    });

    showToast(`✓ Attendance marked as ${newStatus}`);
    return { success: true, message: 'Updated' };
  };

  const publishEventOtp = (
    eventId: string,
    otp: string,
    expiresAt: number,
    phase: 'entry' | 'exit' = 'entry'
  ) => {
    const cleanOtp = (otp || '').trim();
    if (!eventId || !cleanOtp) return;

    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        if (phase === 'exit') {
          return {
            ...ev,
            exitOtp: cleanOtp,
            otpExpiresAt: expiresAt,
          };
        }
        return {
          ...ev,
          prevEntryOtp: ev.entryOtp && ev.entryOtp !== cleanOtp ? ev.entryOtp : ev.prevEntryOtp,
          prevOtpExpiresAt: ev.entryOtp && ev.entryOtp !== cleanOtp ? Date.now() + 15_000 : ev.prevOtpExpiresAt,
          entryOtp: cleanOtp,
          otpExpiresAt: expiresAt,
        };
      })
    );

    const ttlSeconds = Math.max(15, Math.round((expiresAt - Date.now()) / 1000));
    apiClient.generateEventOtp(eventId, cleanOtp, phase, ttlSeconds).catch(() => {
      // Offline/local fallback remains active in state
    });
  };

  const markAttendanceWithOtp = (params: {
    eventId: string;
    studentId: string;
    otp: string;
    phase?: 'entry' | 'exit';
  }): OtpValidationResult => {
    const targetEvent = events.find((e) => e.id === params.eventId);
    if (!targetEvent) {
      return { valid: false, status: 'Not marked', error: 'Event not found', code: 'invalid_or_expired' };
    }
    const targetUser = users.find((u) => u.uid === params.studentId || u.rollNo === params.studentId);
    if (!targetUser) {
      return { valid: false, status: 'Not marked', error: 'Student not found in club directory', code: 'not_authorized' };
    }
    const existingRec = attendance.find((a) => a.eventId === params.eventId && a.userId === targetUser.uid);
    const result = validateEventOtp({
      event: targetEvent,
      userId: targetUser.uid,
      otp: params.otp,
      phase: params.phase,
      currentAttendance: existingRec,
      scannerUserId: currentUser.uid,
      requireRegistration: true,
    });

    if (result.valid) {
      if (existingRec) {
        setAttendance((prev) =>
          prev.map((a) => {
            if (a.id !== existingRec.id) return a;
            return {
              ...a,
              status: result.status,
              ...(params.phase === 'exit' ? { exitTime: new Date().toISOString() } : { entryTime: new Date().toISOString() }),
            };
          })
        );
      } else {
        const newRec: AttendanceRecord = {
          id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          eventId: targetEvent.id,
          eventTitle: targetEvent.title,
          userId: targetUser.uid,
          userName: targetUser.name,
          userEmail: targetUser.email,
          team: targetUser.team,
          checkInTime: new Date().toISOString(),
          entryTime: new Date().toISOString(),
          scannedByVolunteerId: currentUser.uid,
          scannedByVolunteerName: currentUser.name,
          status: result.status,
        };
        setAttendance((prev) => [newRec, ...prev]);
      }

      if (targetUser.uid === currentUser.uid) {
        apiClient.checkInWithOtp({
          otp: params.otp,
          eventId: targetEvent.id,
          phase: params.phase || 'entry',
        }).catch(() => {});
      }
    }
    return result;
  };

  const updateEventStatus = (eventId: string, newStatus: EventStatus) => {
    const targetEvent = events.find((e) => e.id === eventId);
    if (!targetEvent) return { success: false, message: 'Event not found' };

    const norm = normalizeRole(currentUser.role);
    const currStatus = targetEvent.status;

    // Allowed transition map
    const allowedMap: Record<string, string[]> = {
      draft: ['submitted', 'cancelled'],
      submitted: ['approved', 'cancelled'],
      approved: ['live', 'cancelled'],
      live: ['done', 'completed', 'cancelled'],
      done: ['archived'],
      completed: ['archived'],
      archived: [],
      cancelled: [],
    };

    const allowed = allowedMap[currStatus] || [];
    if (!allowed.includes(newStatus)) {
      showToast(`Invalid transition: Cannot move event from ${currStatus} to ${newStatus}.`, 'error');
      return { success: false, message: `Invalid lifecycle transition from ${currStatus} to ${newStatus}` };
    }

    // Role enforcement per transition
    if (newStatus === 'submitted') {
      if (norm !== 'coordinator' && norm !== 'faculty') {
        showToast('Permission denied: Coordinator role required to submit events.', 'error');
        return { success: false, message: 'Coordinator role required' };
      }
    } else if (newStatus === 'approved') {
      // Coordinator CAN NEVER approve their own events. Only faculty can approve.
      if (norm !== 'faculty') {
        showToast('Permission denied: Faculty role required to approve events. Coordinators cannot approve events.', 'error');
        return { success: false, message: 'Only faculty can approve events' };
      }
    } else if (newStatus === 'archived') {
      // Only faculty can archive events
      if (norm !== 'faculty') {
        showToast('Permission denied: Only faculty can archive events.', 'error');
        return { success: false, message: 'Only faculty can archive events' };
      }
    }

    setEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, status: newStatus } : ev))
    );

    // Sync event lifecycle status with TiDB Cloud
    apiClient.updateEventStatus(eventId, newStatus).catch(() => {});

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      action: 'event_status_change',
      targetType: 'event',
      targetId: eventId,
      targetName: targetEvent.title,
      beforeState: currStatus,
      afterState: newStatus,
      details: `Status transitioned from ${currStatus} to ${newStatus}`,
    });

    showToast(`Event status updated to ${newStatus}.`, 'success');
    return { success: true, message: `Status updated to ${newStatus}` };
  };

  const cancelEvent = (eventId: string, cancellationReason: string) => {
    const cleanReason = (cancellationReason || '').trim();
    if (!cleanReason) {
      showToast('A mandatory non-empty reason is required to cancel an event.', 'error');
      return { success: false, message: 'Mandatory reason required' };
    }
    const norm = normalizeRole(currentUser.role);
    if (norm !== 'faculty' && norm !== 'coordinator' && norm !== 'super_admin') {
      showToast('Permission denied: Faculty, Coordinator, or SuperAdmin role required to cancel events.', 'error');
      return { success: false, message: 'Permission denied' };
    }
    const targetEvent = events.find((e) => e.id === eventId);
    if (!targetEvent) return { success: false, message: 'Event not found' };

    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        return {
          ...ev,
          status: 'cancelled',
          cancellationReason: cleanReason,
        };
      })
    );

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      action: 'event_cancellation',
      targetType: 'event',
      targetId: eventId,
      targetName: targetEvent.title,
      beforeState: targetEvent.status,
      afterState: 'cancelled',
      details: `Event cancelled. Reason: ${cleanReason}`,
    });

    apiClient.cancelEvent(eventId, cleanReason).catch((err: any) => {
      console.warn('[Event Cancel] Cloud server unreachable, updated locally:', err?.message);
    });

    showToast('Event has been cancelled.', 'info');
    return { success: true, message: 'Event cancelled' };
  };

  const assignEventScanners = (eventId: string, scannerUserIds: string[]) => {
    const norm = normalizeRole(currentUser.role);
    if (norm !== 'faculty' && norm !== 'coordinator' && norm !== 'management' && norm !== 'super_admin') {
      showToast('Permission denied: Management, Coordinator, Faculty, or SuperAdmin role required.', 'error');
      return { success: false, message: 'Permission denied' };
    }
    const targetEvent = events.find((e) => e.id === eventId);
    if (!targetEvent) return { success: false, message: 'Event not found' };

    setEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, assignedScannerUserIds: scannerUserIds } : ev))
    );

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      action: 'scanner_assignment_change',
      targetType: 'event',
      targetId: eventId,
      targetName: targetEvent.title,
      details: `Assigned ${scannerUserIds.length} scanners for event attendance`,
    });

    apiClient.assignEventScanners(eventId, scannerUserIds).catch((err: any) => {
      console.warn('[Scanner Assign] Cloud server unreachable, saved locally:', err?.message);
    });

    showToast('Event scanners updated successfully.', 'success');
    return { success: true, message: 'Scanners assigned successfully' };
  };

  const updateEventVolunteerWork = (
    eventId: string,
    assignments: VolunteerAssignments,
    workDone?: WorkDoneStatus
  ) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        return {
          ...ev,
          volunteerAssignments: assignments,
          workDoneStatus: workDone ?? ev.workDoneStatus,
        };
      })
    );
  };

  const completeEventWithData = (eventId: string, completedData: EventCompletedData) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        return {
          ...ev,
          status: 'completed',
          completedData,
        };
      })
    );
  };

  const queuePendingUserSync = (payload: any) => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem('geohub_pending_user_sync');
      const list = raw ? JSON.parse(raw) : [];
      const arr = Array.isArray(list) ? list : [];
      const filtered = arr.filter((item: any) => item?.roll_no?.toUpperCase() !== payload.roll_no?.toUpperCase());
      filtered.push(payload);
      localStorage.setItem('geohub_pending_user_sync', JSON.stringify(filtered));
      setPendingSyncCount(filtered.length);
    } catch {}
  };

  const addStudentToTeam = async (studentData: Omit<UserModel, 'uid'>): Promise<{ synced: boolean; error?: string }> => {
    const cleanRollNo = studentData.rollNo ? studentData.rollNo.trim().toUpperCase() : `24GEO${Math.floor(100 + Math.random() * 900)}`;
    const cleanEmail = (studentData.email?.trim() || `${cleanRollNo.toLowerCase()}@geohub.edu`).toLowerCase();
    const cleanName = studentData.name.trim();
    const tempUid = `u_${Date.now()}`;

    const newStudent: UserModel = {
      ...studentData,
      uid: tempUid,
      rollNo: cleanRollNo,
      name: cleanName,
      email: cleanEmail,
      role: 'student',
      isVolunteer: false,
      post: studentData.post || 'Student Member',
      teamRole: studentData.teamRole || 'Student',
      hasCompletedProfileSetup: false,
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    const apiPayload = {
      name: cleanName,
      roll_no: cleanRollNo,
      email: cleanEmail,
      role: 'student',
      team: newStudent.team || 'General',
      post: newStudent.post,
      department: newStudent.department || 'Geoinformatics Engineering',
      year_of_study: newStudent.yearOfStudy || '1st Year',
    };

    try {
      const res = await apiClient.enrollUser(apiPayload);
      const committedStudent: UserModel = {
        ...newStudent,
        uid: res?.id || tempUid,
        createdAt: res?.created_at || newStudent.createdAt,
      };
      setUsers((prev) => [...prev.filter((u) => u.rollNo !== cleanRollNo), committedStudent]);
      if (committedStudent.team) {
        setTeams((prev) =>
          prev.map((tm) =>
            tm.name.toLowerCase() === committedStudent.team?.toLowerCase()
              ? { ...tm, memberIds: [...new Set([...tm.memberIds, committedStudent.uid])] }
              : tm
          )
        );
      }
      addAuditLog({
        actorId: currentUser.uid,
        actorName: currentUser.name,
        action: 'student_added',
        targetType: 'user',
        targetId: committedStudent.uid,
        targetName: committedStudent.name,
        details: `Enrolled student ${committedStudent.name} (${cleanRollNo}) in TiDB (password: geohub)`,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('geohub_refresh_data'));
      }
      return { synced: true };
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      const isNetworkErr =
        errMsg.includes('Connection timed out') ||
        errMsg.includes('Unable to reach server') ||
        errMsg.includes('Failed to fetch') ||
        errMsg.includes('NetworkError');

      if (!isNetworkErr && errMsg) {
        return { synced: false, error: errMsg };
      }

      queuePendingUserSync(apiPayload);
      setUsers((prev) => [...prev.filter((u) => u.rollNo !== cleanRollNo), newStudent]);
      return { synced: false, error: 'Queued offline — will sync to database when online' };
    }
  };

  const enrollScholar = async (data: {
    name: string;
    role?: UserRole;
    squad: string;
    post?: string;
    rollNo?: string;
    email?: string;
    department?: string;
    yearOfStudy?: string;
    isLead?: boolean;
    password?: string;
  }): Promise<UserModel & { syncedToDb?: boolean; queuedOffline?: boolean; temporaryPassword?: string }> => {
    const cleanName = data.name.trim();
    const rawSquad = (data.squad || 'General').trim();
    const cleanSquad =
      rawSquad.toLowerCase() === 'member' || rawSquad.toLowerCase() === 'no squad'
        ? 'General'
        : rawSquad || 'General';
    const newUid = `u_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const cleanRollNo = (data.rollNo?.trim() || `24GEO${Math.floor(100 + Math.random() * 900)}`).toUpperCase();
    const cleanEmail = (
      data.email?.trim() || `${cleanRollNo.toLowerCase()}@geohub.edu`
    ).toLowerCase();

    const scholarRole = (data.role || 'student') as UserRole;
    const defaultPost =
      scholarRole === 'faculty'
        ? 'Faculty Advisor'
        : scholarRole === 'student'
        ? 'Student Member'
        : data.isLead
        ? `${cleanSquad} Lead`
        : `${cleanSquad} Associate`;
    const defaultTeamRole =
      scholarRole === 'faculty'
        ? 'Faculty Advisor'
        : scholarRole === 'student'
        ? 'Member'
        : data.isLead
        ? `${cleanSquad} Lead`
        : `${cleanSquad} Associate`;

    const newScholar: UserModel = {
      uid: newUid,
      name: cleanName,
      role: scholarRole,
      post: data.post || defaultPost,
      team: cleanSquad,
      teamRole: defaultTeamRole,
      rollNo: cleanRollNo,
      email: cleanEmail,
      department: data.department || 'Geoinformatics Engineering',
      yearOfStudy: data.yearOfStudy || (scholarRole === 'faculty' ? 'Faculty Staff' : '2nd Year'),
      isVolunteer: scholarRole !== 'faculty',
      hasCompletedProfileSetup: false,
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    const apiPayload: Record<string, any> = {
      name: cleanName,
      roll_no: cleanRollNo,
      email: cleanEmail,
      role: newScholar.role,
      team: cleanSquad,
      post: newScholar.post,
      department: newScholar.department,
      year_of_study: newScholar.yearOfStudy,
    };
    if (data.password && data.password.trim()) {
      apiPayload.password = data.password.trim();
    }

    try {
      const res = await apiClient.enrollUser(apiPayload);
      const committedUser: UserModel & { syncedToDb?: boolean; temporaryPassword?: string } = {
        ...newScholar,
        uid: res?.id || newUid,
        rollNo: res?.roll_no || cleanRollNo,
        role: (res?.role || scholarRole) as UserRole,
        createdAt: res?.created_at || newScholar.createdAt,
        syncedToDb: true,
        temporaryPassword: res?.temporary_password,
      };

      setUsers((prev) => [committedUser, ...prev.filter((u) => u.rollNo?.toUpperCase() !== cleanRollNo)]);
      if (cleanSquad) {
        setTeams((prev) =>
          prev.map((tm) =>
            tm.name.toLowerCase() === cleanSquad.toLowerCase()
              ? { ...tm, memberIds: [...new Set([...tm.memberIds, committedUser.uid])] }
              : tm
          )
        );
      }

      addAuditLog({
        actorId: currentUser.uid,
        actorName: currentUser.name,
        action: scholarRole === 'faculty' ? 'FACULTY_PROVISIONED' : 'scholar_enrolled',
        targetType: 'user',
        targetId: committedUser.uid,
        targetName: cleanName,
        details: `Synced ${cleanName} (${cleanRollNo}) into database as ${committedUser.post} (${committedUser.role})`,
      });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('geohub_refresh_data'));
      }
      return committedUser;
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      const isNetworkErr =
        errMsg.includes('Connection timed out') ||
        errMsg.includes('Unable to reach server') ||
        errMsg.includes('Failed to fetch') ||
        errMsg.includes('NetworkError');

      if (!isNetworkErr) {
        // Explicit server rejection (e.g. duplicate roll number, 403 permission) — do NOT fake local success
        throw err;
      }

      // Network offline: queue durable sync outbox entry and save locally until reconnected
      queuePendingUserSync(apiPayload);
      setUsers((prev) => [newScholar, ...prev.filter((u) => u.rollNo?.toUpperCase() !== cleanRollNo)]);
      showToast(`Cloud unreachable — queued ${cleanRollNo} for automatic database sync`, 'info');
      return { ...newScholar, syncedToDb: false, queuedOffline: true };
    }
  };

  const enrollScholarsBatch = async (
    items: Array<{
      name: string;
      role?: UserRole;
      squad: string;
      post?: string;
      rollNo: string;
      email?: string;
      department?: string;
      yearOfStudy?: string;
      password?: string;
    }>
  ): Promise<{ created: UserModel[]; skippedRollNos: string[]; syncedToDb: boolean }> => {
    const apiItems = items.map((item) => {
      const cleanRoll = item.rollNo.trim().toUpperCase();
      const roleVal = (item.role || 'student') as UserRole;
      const itemPayload: Record<string, any> = {
        name: item.name.trim(),
        roll_no: cleanRoll,
        email: (item.email?.trim() || `${cleanRoll.toLowerCase()}@geohub.edu`).toLowerCase(),
        role: roleVal,
        post: item.post || 'Member',
        team: item.squad === 'No Squad' || item.squad === 'Member' ? 'General' : item.squad || 'General',
        team_role: item.post || 'Member',
        department: item.department || 'Geoinformatics Engineering',
        year_of_study: item.yearOfStudy || '1st Year',
      };
      if (item.password && item.password.trim()) {
        itemPayload.password = item.password.trim();
      }
      return itemPayload;
    });

    try {
      const res = await apiClient.enrollUsersBatch(apiItems);
      const createdModels: UserModel[] = (res.created || []).map((u: any) => ({
        uid: u.id,
        rollNo: u.roll_no,
        name: u.name,
        email: u.email,
        role: (u.role || 'student') as UserRole,
        post: u.post || 'Member',
        team: u.team || 'General',
        department: u.department || 'Geoinformatics Engineering',
        yearOfStudy: u.year_of_study || '1st Year',
        isVolunteer: Boolean(u.is_volunteer),
        status: 'active',
        hasCompletedProfileSetup: false,
        createdAt: u.created_at || new Date().toISOString(),
      }));

      if (createdModels.length > 0) {
        const createdRolls = new Set(createdModels.map((m) => m.rollNo?.toUpperCase()));
        setUsers((prev) => [...createdModels, ...prev.filter((u) => !createdRolls.has(u.rollNo?.toUpperCase()))]);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('geohub_refresh_data'));
      }
      return {
        created: createdModels,
        skippedRollNos: res.skipped_roll_nos || [],
        syncedToDb: true,
      };
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      const isNetworkErr =
        errMsg.includes('Connection timed out') ||
        errMsg.includes('Unable to reach server') ||
        errMsg.includes('Failed to fetch') ||
        errMsg.includes('NetworkError');
      if (!isNetworkErr) {
        throw err;
      }
      const fallbackUsers: UserModel[] = apiItems.map((p) => {
        queuePendingUserSync(p);
        return {
          uid: `u_${Date.now()}_${p.roll_no}`,
          rollNo: p.roll_no,
          name: p.name,
          email: p.email,
          role: (p.role as UserRole) || 'student',
          post: p.post,
          team: p.team,
          department: p.department,
          yearOfStudy: p.year_of_study,
          isVolunteer: false,
          status: 'active',
        };
      });
      setUsers((prev) => [...fallbackUsers, ...prev]);
      return { created: fallbackUsers, skippedRollNos: [], syncedToDb: false };
    }
  };

  const removeMember = async (userIdOrRollNo: string): Promise<void> => {
    const target = users.find(
      (u) => u.uid === userIdOrRollNo || u.rollNo?.toUpperCase() === userIdOrRollNo.toUpperCase()
    );
    const idToDelete = target?.uid || userIdOrRollNo;
    try {
      await apiClient.deleteAdminUser(idToDelete);
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      const isIgnorable =
        msg.includes('not found') ||
        msg.includes('connection timed out') ||
        msg.includes('unable to reach server');
      if (!isIgnorable) {
        throw err;
      }
    }
    setUsers((prev) =>
      prev.filter(
        (u) =>
          u.uid !== idToDelete &&
          u.rollNo?.toUpperCase() !== userIdOrRollNo.toUpperCase()
      )
    );
    setTeams((prev) =>
      prev.map((t) => ({
        ...t,
        memberIds: (t.memberIds || []).filter((mid) => mid !== idToDelete),
        leadIds: (t.leadIds || []).filter((lid) => lid !== idToDelete),
      }))
    );
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('geohub_refresh_data'));
    }
  };

  const updateScholarProfile = async (params: {
    userIdOrRollNo: string;
    role: UserRole;
    post?: string;
    squad?: string;
    name?: string;
    department?: string;
    yearOfStudy?: string;
  }): Promise<UserModel> => {
    const cleanSquad =
      !params.squad || params.squad.toLowerCase() === 'no squad' || params.squad.toLowerCase() === 'member'
        ? 'General'
        : params.squad;
    const res = await apiClient.setUserRole(
      params.userIdOrRollNo,
      params.role,
      params.post,
      cleanSquad,
      {
        name: params.name,
        department: params.department,
        year_of_study: params.yearOfStudy,
      }
    );

    const serverUser = res?.user;
    let updatedModel: UserModel | null = null;
    setUsers((prev) =>
      prev.map((u) => {
        const matches =
          u.uid === params.userIdOrRollNo ||
          u.rollNo?.toUpperCase() === params.userIdOrRollNo.toUpperCase();
        if (!matches) return u;
        updatedModel = {
          ...u,
          name: serverUser?.name || params.name || u.name,
          role: (serverUser?.role || params.role) as UserRole,
          post: serverUser?.post || params.post || u.post,
          team: serverUser?.team || cleanSquad || u.team,
          department: serverUser?.department || params.department || u.department,
          yearOfStudy: serverUser?.year_of_study || params.yearOfStudy || u.yearOfStudy,
          squadMemberships: safeParseJson(serverUser?.squad_memberships, u.squadMemberships || []),
        };
        return updatedModel;
      })
    );

    if (
      currentUser.uid === params.userIdOrRollNo ||
      currentUser.rollNo?.toUpperCase() === params.userIdOrRollNo.toUpperCase()
    ) {
      setCurrentUser((prev) => ({
        ...prev,
        name: serverUser?.name || params.name || prev.name,
        role: (serverUser?.role || params.role) as UserRole,
        post: serverUser?.post || params.post || prev.post,
        team: serverUser?.team || cleanSquad || prev.team,
        department: serverUser?.department || params.department || prev.department,
        yearOfStudy: serverUser?.year_of_study || params.yearOfStudy || prev.yearOfStudy,
      }));
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('geohub_refresh_data'));
    }
    return (
      updatedModel || {
        ...currentUser,
        uid: serverUser?.id || params.userIdOrRollNo,
        rollNo: serverUser?.roll_no || params.userIdOrRollNo,
        name: serverUser?.name || params.name || '',
        email: serverUser?.email || '',
        role: (serverUser?.role || params.role) as UserRole,
        post: serverUser?.post || params.post,
        team: serverUser?.team || cleanSquad,
        department: serverUser?.department || params.department || 'Geoinformatics',
        yearOfStudy: serverUser?.year_of_study || params.yearOfStudy || '2nd Year',
        isVolunteer: false,
      }
    );
  };

  const completeProfileSetup = async (phone: string, email: string): Promise<boolean> => {
    const trimmedPhone = phone.trim();
    const trimmedEmail = email.trim();

    const updatedUser: UserModel = {
      ...currentUser,
      phone: trimmedPhone,
      email: trimmedEmail,
      hasCompletedProfileSetup: true,
    };

    setCurrentUser(updatedUser);

    setUsers((prev) =>
      prev.map((u) => {
        if (u.uid === updatedUser.uid || (updatedUser.rollNo && u.rollNo === updatedUser.rollNo)) {
          return { ...u, phone: trimmedPhone, email: trimmedEmail, hasCompletedProfileSetup: true };
        }
        return u;
      })
    );

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`geohub_profile_setup_completed_${updatedUser.uid}`, 'true');
        if (updatedUser.rollNo) {
          localStorage.setItem(`geohub_profile_setup_completed_${updatedUser.rollNo.toUpperCase()}`, 'true');
        }

        const rawSession = localStorage.getItem('geohub_auth_session');
        if (rawSession) {
          try {
            const sess = JSON.parse(rawSession);
            sess.user = updatedUser;
            localStorage.setItem('geohub_auth_session', JSON.stringify(sess));
          } catch {}
        }

        const rawStore = localStorage.getItem('geohub_store_users');
        if (rawStore) {
          try {
            const storedList: UserModel[] = JSON.parse(rawStore);
            const updatedList = storedList.map((u) =>
              u.uid === updatedUser.uid || (updatedUser.rollNo && u.rollNo === updatedUser.rollNo)
                ? { ...u, phone: trimmedPhone, email: trimmedEmail, hasCompletedProfileSetup: true }
                : u
            );
            localStorage.setItem('geohub_store_users', JSON.stringify(updatedList));
          } catch {}
        }
      }
    } catch {}

    try {
      apiClient
        .updateAdminUser(updatedUser.uid, {
          phone: trimmedPhone,
          email: trimmedEmail,
        })
        .catch(() => {});
    } catch {}

    showToast(`✓ Profile details verified! Welcome to GeoHub, ${updatedUser.name.split(' ')[0] || updatedUser.name}.`, 'success');
    return true;
  };

  const changeStudentPost = (
    userId: string,
    newPost: string,
    newRole: UserRole,
    department?: string,
    yearOfStudy?: string,
    tenureEnd?: string
  ) => {
    // Protection Rule 1: No self-escalation
    if (currentUser.uid === userId) {
      showToast('Protection Rule: You cannot modify your own role or posts.', 'error');
      return { success: false, message: 'No self-escalation permitted' };
    }

    // Protection Rule 2: Faculty and SuperAdmin can change roles and assign posts
    const normCurrentRole = normalizeRole(currentUser.role);
    if (normCurrentRole !== 'faculty' && normCurrentRole !== 'super_admin') {
      showToast('Protection Rule: Only Faculty and SuperAdmin can assign posts or change user roles.', 'error');
      return { success: false, message: 'Only Faculty and SuperAdmin can assign posts or change user roles' };
    }

    const targetUser = users.find((u) => u.uid === userId);
    if (!targetUser) return { success: false, message: 'User not found' };

    // Protection Rule 3: The last remaining faculty account cannot be removed or demoted
    const normTargetRole = normalizeRole(targetUser.role);
    const normNewRole = normalizeRole(newRole);
    if (normTargetRole === 'faculty' && normNewRole !== 'faculty') {
      const activeFacultyCount = users.filter(
        (u) => normalizeRole(u.role) === 'faculty' && u.status === 'active'
      ).length;
      if (activeFacultyCount <= 1) {
        showToast('Protection Rule: The last remaining Faculty account cannot be removed or demoted.', 'error');
        return { success: false, message: 'Last faculty protection: Demotion rejected' };
      }
    }

    setUsers((prev) =>
      prev.map((u) => {
        if (u.uid !== userId) return u;
        return {
          ...u,
          post: newPost,
          teamRole: newPost,
          role: normNewRole,
          department: department || u.department,
          yearOfStudy: yearOfStudy || u.yearOfStudy,
          tenureEnd: tenureEnd || u.tenureEnd,
        };
      })
    );

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      action: 'role_change',
      targetType: 'user',
      targetId: userId,
      targetName: targetUser.name,
      beforeState: `role=${targetUser.role}, post=${targetUser.post || ''}`,
      afterState: `role=${normNewRole}, post=${newPost}`,
      details: `Faculty assigned post "${newPost}" and role "${normNewRole}" (tenureEnd=${tenureEnd || 'none'})`,
    });

    showToast(`Updated ${targetUser.name}'s role to ${normNewRole} (${newPost}).`, 'success');

    apiClient
      .updateAdminUser(userId, {
        role: normNewRole,
        post: newPost,
        team_role: newPost,
        department: department || targetUser.department,
        year_of_study: yearOfStudy || targetUser.yearOfStudy,
      })
      .then(() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('geohub_refresh_data'));
        }
      })
      .catch(() => {});

    return { success: true, message: 'Role and post updated' };
  };

  const createMeeting = (meetingData: Omit<MeetingModel, 'id' | 'createdAt'>) => {
    const tempId = `meet_${Date.now()}`;
    const newMeeting: MeetingModel = {
      ...meetingData,
      id: tempId,
      createdAt: new Date().toISOString(),
    };
    setMeetings((prev) => [newMeeting, ...prev]);

    apiClient.createMeeting({
      title: meetingData.title,
      type: meetingData.type,
      event_id: meetingData.eventId,
      event_title: meetingData.eventTitle,
      date_time: meetingData.dateTime,
      venue: meetingData.venue,
      organizer_name: meetingData.organizerName,
      attendee_ids: meetingData.attendeeIds || [],
      agenda: meetingData.agenda || '',
    }).then((created) => {
      if (created && created.id) {
        setMeetings((prev) => prev.map((m) => (m.id === tempId ? { ...m, id: created.id } : m)));
      }
    }).catch((err: any) => {
      console.warn('[Meeting Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const updateMeetingMoM = (
    meetingId: string,
    momNotes: string,
    actionItems: { task: string; assignedTo: string; isDone: boolean }[]
  ) => {
    setMeetings((prev) =>
      prev.map((m) => {
        if (m.id !== meetingId) return m;
        return {
          ...m,
          momNotes,
          actionItems,
          status: 'completed',
        };
      })
    );

    apiClient.updateMeetingMoM(meetingId, momNotes, actionItems).catch((err: any) => {
      console.warn('[Meeting MoM Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const addForumMessage = (msgData: {
    channelId: 'announcements' | 'coordination' | 'tech_geo' | 'general';
    title?: string;
    content: string;
  }) => {
    const tempId = `forum_${Date.now()}`;
    const newMsg: ForumMessage = {
      id: tempId,
      channelId: msgData.channelId,
      authorId: currentUser.uid,
      authorName: currentUser.name,
      authorRole: currentUser.teamRole || currentUser.post || (currentUser.role === 'super_admin' ? 'SuperAdmin' : currentUser.role === 'admin' ? 'President' : 'Member'),
      authorAvatar: currentUser.avatarUrl,
      title: msgData.title,
      content: msgData.content,
      timestamp: new Date().toISOString(),
      likes: 0,
      replies: [],
    };
    setForumMessages((prev) => [newMsg, ...prev]);

    apiClient.createForumMessage(msgData.channelId, msgData.content, msgData.title).then((created) => {
      if (created && created.id) {
        setForumMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, id: created.id } : m)));
      }
    }).catch((err: any) => {
      console.warn('[Forum Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const addForumReply = (messageId: string, content: string) => {
    const newReply = {
      id: `rep_${Date.now()}`,
      authorId: currentUser.uid,
      authorName: currentUser.name,
      authorRole: currentUser.teamRole || currentUser.post || 'Member',
      authorAvatar: currentUser.avatarUrl,
      content,
      timestamp: new Date().toISOString(),
    };
    setForumMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        return {
          ...m,
          replies: [...(m.replies || []), newReply],
        };
      })
    );
  };

  const likeForumMessage = (messageId: string) => {
    setForumMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const alreadyLiked = m.likedBy?.includes(currentUser.uid);
        const newLikedBy = alreadyLiked
          ? m.likedBy?.filter((id) => id !== currentUser.uid) || []
          : [...(m.likedBy || []), currentUser.uid];
        return {
          ...m,
          likes: Math.max(0, m.likes + (alreadyLiked ? -1 : 1)),
          likedBy: newLikedBy,
        };
      })
    );
    apiClient.toggleLikeForumMessage(messageId).catch((err: any) => {
      console.warn('[Forum Like Sync] Cloud server unreachable:', err?.message);
    });
  };

  const togglePinForumMessage = (messageId: string) => {
    setForumMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, pinned: !m.pinned } : m))
    );
    apiClient.togglePinForumMessage(messageId).catch((err: any) => {
      console.warn('[Forum Pin Sync] Cloud server unreachable:', err?.message);
    });
  };

  const updateBudgetAllocations = (teamName: string, newAllocation: number) => {
    setReport((prev) => ({
      ...prev,
      teamMetrics: prev.teamMetrics.map((tm) =>
        tm.teamName.toLowerCase() === teamName.toLowerCase()
          ? { ...tm, budgetAllocated: newAllocation }
          : tm
      ),
    }));
  };

  const addExpenseItem = (expenseData: Omit<ExpenseItem, 'id' | 'paidBy' | 'status'> & { notes?: string }) => {
    const newExpense: ExpenseItem = {
      ...expenseData,
      id: `exp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      paidBy: `${currentUser.name} (${currentUser.post || 'Treasurer Lead'})`,
      status: 'approved',
    };
    setExpenses((prev) => [newExpense, ...prev]);

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      action: 'expense_logged',
      targetType: 'expense',
      targetId: newExpense.id,
      targetName: newExpense.title,
      details: `Logged expenditure of ₹${newExpense.amount.toLocaleString('en-IN')} for ${newExpense.title} (${newExpense.category})`,
    });

    apiClient.createExpense({
      title: newExpense.title,
      amount: newExpense.amount,
      category: newExpense.category,
      event_title: newExpense.eventTitle || 'General Club Operations',
      receipt_url: newExpense.receiptUrl,
    }).then((created) => {
      if (created && created.id) {
        setExpenses((prev) => prev.map((e) => (e.id === newExpense.id ? { ...e, id: created.id } : e)));
      }
    }).catch((err: any) => {
      console.warn('[Expense Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const updateExpenseItem = (id: string, updates: Partial<ExpenseItem>) => {
    setExpenses((prev) =>
      prev.map((e) => (e.id === id ? { ...e, ...updates } : e))
    );
    apiClient.updateExpense(id, updates).catch((err: any) => {
      console.warn('[Expense Update Sync] Cloud server unreachable:', err?.message);
    });
  };

  const deleteExpenseItem = (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    apiClient.deleteExpense(id).catch((err: any) => {
      console.warn('[Expense Delete Sync] Cloud server unreachable:', err?.message);
    });
  };

  const addStockItem = (itemData: Omit<StockItem, 'id'>) => {
    const tempId = `stock_${Date.now()}`;
    const newItem: StockItem = {
      ...itemData,
      id: tempId,
    };
    setStockItems((prev) => [newItem, ...prev]);

    apiClient.createStockItem({
      name: itemData.name,
      category: itemData.category,
      quantity: itemData.quantity,
      unit: itemData.unit,
      min_threshold: itemData.minThreshold,
      unit_cost: itemData.unitCost,
      last_restocked: itemData.lastRestocked,
      location: itemData.location,
      status: itemData.status,
    }).then((created) => {
      if (created && created.id) {
        setStockItems((prev) => prev.map((s) => (s.id === tempId ? { ...s, id: created.id } : s)));
      }
    }).catch((err: any) => {
      console.warn('[Stock Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const updateStockItem = (id: string, updates: Partial<StockItem>) => {
    setStockItems((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...updates } : s))
    );

    apiClient.updateStockItem(id, {
      name: updates.name,
      category: updates.category,
      quantity: updates.quantity,
      unit: updates.unit,
      min_threshold: updates.minThreshold,
      unit_cost: updates.unitCost,
      last_restocked: updates.lastRestocked,
      location: updates.location,
      status: updates.status,
    }).catch((err: any) => {
      console.warn('[Stock Update Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const deleteStockItem = (id: string) => {
    setStockItems((prev) => prev.filter((s) => s.id !== id));
    apiClient.deleteStockItem(id).catch((err: any) => {
      console.warn('[Stock Delete Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const requestBudgetChange = (teamName: string, requestedAmount: number, reason: string) => {
    const currentAllocation =
      report.teamMetrics.find((tm) => tm.teamName.toLowerCase() === teamName.toLowerCase())
        ?.budgetAllocated || 25000;
    const newReq: BudgetChangeRequest = {
      id: `breq_${Date.now()}`,
      teamName,
      requestedAmount,
      currentAllocation,
      reason,
      requestedBy: `${currentUser.name} (${currentUser.post || 'Treasurer Lead'})`,
      requestedAt: new Date().toISOString(),
      status: 'pending',
    };
    setBudgetRequests((prev) => [newReq, ...prev]);

    addAuditLog({
      actorId: currentUser.uid,
      actorName: currentUser.name,
      action: 'budget_requested',
      targetType: 'budget_request',
      targetId: newReq.id,
      targetName: `${teamName} Budget Petition`,
      details: `Requested ₹${requestedAmount.toLocaleString('en-IN')} for ${teamName}: ${reason}`,
    });

    // Persist budget request to TiDB Cloud backend
    apiClient.submitBudgetRequest(teamName, requestedAmount, reason).then((created) => {
      if (created && created.id) {
        setBudgetRequests((prev) => prev.map((b) => (b.id === newReq.id ? { ...b, id: created.id } : b)));
      }
    }).catch((err: any) => {
      console.warn('[Budget Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const updateUserRoleAndTeam = (uid: string, role: UserRole, team?: string, isVolunteer?: boolean, status?: UserStatus) => {
    setUsers((prev) =>
      prev.map((u) => {
        if (u.uid !== uid) return u;
        return {
          ...u,
          role,
          team: team ?? u.team,
          isVolunteer: isVolunteer ?? u.isVolunteer,
          status: status ?? u.status,
        };
      })
    );

    apiClient.updateAdminUser(uid, {
      role,
      team,
      is_volunteer: isVolunteer,
      status: status || 'active',
    }).catch(() => {});
  };

  const uploadGalleryItem = (itemData: Omit<GalleryItem, 'id' | 'uploadedAt'>) => {
    const tempId = `gal_${Date.now()}`;
    const newItem: GalleryItem = {
      ...itemData,
      id: tempId,
      uploadedAt: new Date().toISOString(),
    };
    setGallery((prev) => [newItem, ...prev]);

    apiClient.createGalleryItem({
      title: itemData.title,
      event_id: itemData.eventId,
      event_title: itemData.eventTitle,
      academic_year: itemData.academicYear,
      category: itemData.category,
      url: itemData.url,
      thumbnail_url: itemData.thumbnailUrl,
      caption: itemData.caption,
    }).then((created) => {
      if (created && created.id) {
        setGallery((prev) => prev.map((g) => (g.id === tempId ? { ...g, id: created.id } : g)));
      }
    }).catch((err: any) => {
      console.warn('[Gallery Sync] Cloud server unreachable, saved locally:', err?.message);
    });
  };

  const updateGalleryItem = (id: string, updates: Partial<GalleryItem>) => {
    setGallery((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const deleteGalleryItem = (id: string) => {
    setGallery((prev) => prev.filter((item) => item.id !== id));
    apiClient.deleteGalleryItem(id).catch((err: any) => {
      console.warn('[Gallery Delete Sync] Cloud server unreachable:', err?.message);
    });
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  };

  const markAllNotificationsAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const addPost = (postData: Omit<SocialPost, 'id' | 'createdAt'> & { createdAt?: string }) => {
    const newPost: SocialPost = {
      ...postData,
      id: `post_${Date.now()}`,
      createdAt: postData.createdAt || new Date().toISOString(),
      authorName: postData.authorName || `${currentUser.name} (${currentUser.post || 'Promotion Lead'})`,
    };
    setPosts((prev) => [newPost, ...prev]);

    apiClient.createPost({
      title: postData.caption ? postData.caption.slice(0, 50) : 'Social Post',
      content: postData.caption || '',
      platform: postData.platform || 'all',
      status: postData.status || 'draft',
      scheduled_for: postData.scheduledDate,
      published_at: postData.publishedDate,
      image_url: postData.mediaUrl,
      tags: postData.hashtags || [],
    }).catch(() => {});
  };

  const updatePost = (id: string, updates: Partial<SocialPost>) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...updates } : p))
    );

    apiClient.updatePost(id, {
      content: updates.caption,
      platform: updates.platform,
      status: updates.status,
      scheduled_for: updates.scheduledDate,
      published_at: updates.publishedDate,
      image_url: updates.mediaUrl,
      tags: updates.hashtags,
    }).catch(() => {});
  };

  const deletePost = (id: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== id));
    apiClient.deletePost(id).catch(() => {});
  };

  const markPostPublished = (id: string, postUrl?: string) => {
    const target = posts.find((p) => p.id === id);
    if (target && String(target.status).toLowerCase() !== 'approved') {
      showToast('Post must be approved by Management Lead before publishing.', 'error');
      return;
    }

    const publishedDate = new Date().toISOString().split('T')[0];
    apiClient.updatePost(id, {
      status: 'published',
      published_at: publishedDate,
    }).then(() => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                status: 'published',
                publishedDate,
                postUrl: postUrl || p.postUrl || 'https://instagram.com/geohub_live',
              }
            : p
        )
      );
      showToast('Post marked as published.', 'success');
    }).catch((err: any) => {
      showToast(err?.message || 'Unable to publish post.', 'error');
    });
  };

  const checkBudgetRequest = async (id: string): Promise<boolean> => {
    const perms = getRolePermissions(currentUser.role);
    if (normalizeRole(currentUser.role) === 'super_admin' || !perms.canCheckBudget) {
      showToast('Permission denied: Only Treasurer can check budget requests.', 'error');
      return false;
    }
    try {
      const updated = await apiClient.checkBudgetRequest(id);
      setBudgetRequests((prev) =>
        prev.map((b) =>
          b.id === id
            ? {
                ...b,
                status: 'checked',
                checkedBy: updated?.checked_by || currentUser.uid,
                checkedAt: updated?.checked_at || new Date().toISOString(),
              }
            : b
        )
      );
      showToast('Budget request checked and forwarded to Coordinator.', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to check budget request.', 'error');
      return false;
    }
  };

  const approveBudgetRequest = async (id: string): Promise<boolean> => {
    const perms = getRolePermissions(currentUser.role);
    if (normalizeRole(currentUser.role) === 'super_admin' || !perms.canApproveBudget) {
      showToast('Permission denied: Only Coordinator can approve budget requests.', 'error');
      return false;
    }
    const target = budgetRequests.find((b) => b.id === id);
    if (target && target.status !== 'checked') {
      showToast('Budget request must be checked by Treasurer first.', 'error');
      return false;
    }
    try {
      await apiClient.approveBudgetRequest(id);
      setBudgetRequests((prev) => prev.map((b) => (b.id === id ? { ...b, status: 'approved' } : b)));
      setApprovals((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'approved', reviewedBy: currentUser.name, reviewedAt: new Date().toISOString() } : a)));
      showToast('Budget request approved.', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to approve budget request.', 'error');
      return false;
    }
  };

  const rejectBudgetRequest = async (id: string): Promise<boolean> => {
    const perms = getRolePermissions(currentUser.role);
    if (normalizeRole(currentUser.role) === 'super_admin' || (!perms.canCheckBudget && !perms.canApproveBudget)) {
      showToast('Permission denied: Only Treasurer or Coordinator can reject budget requests.', 'error');
      return false;
    }
    try {
      await apiClient.rejectBudgetRequest(id);
      setBudgetRequests((prev) => prev.map((b) => (b.id === id ? { ...b, status: 'rejected' } : b)));
      setApprovals((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'rejected', reviewedBy: currentUser.name, reviewedAt: new Date().toISOString() } : a)));
      showToast('Budget request rejected.', 'info');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to reject budget request.', 'error');
      return false;
    }
  };

  const returnEventToDraft = async (
    eventId: string,
    reason: string
  ): Promise<{ success: boolean; message: string }> => {
    const cleanReason = reason.trim();
    if (!cleanReason) {
      showToast('A return reason is required.', 'error');
      return { success: false, message: 'A return reason is required.' };
    }
    const perms = getRolePermissions(currentUser.role);
    if (!perms.canApproveEvents) {
      showToast('Permission denied: You cannot return events to draft.', 'error');
      return { success: false, message: 'Permission denied.' };
    }
    try {
      await apiClient.returnEventToDraft(eventId, cleanReason);
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === eventId ? { ...ev, status: 'draft', returnReason: cleanReason } : ev
        )
      );
      showToast('Event returned to draft with reason.', 'info');
      return { success: true, message: 'Returned to draft.' };
    } catch (err: any) {
      const message = err?.message || 'Unable to return event to draft.';
      showToast(message, 'error');
      return { success: false, message };
    }
  };

  const submitPostForApproval = async (id: string): Promise<boolean> => {
    try {
      await apiClient.submitPostForApproval(id);
      setPosts((prev) =>
        prev.map((p) => (p.id === id ? { ...p, status: 'pending_approval', reviewReason: undefined } : p))
      );
      showToast('Poster submitted for Management approval.', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to submit poster for approval.', 'error');
      return false;
    }
  };

  const approvePost = async (id: string): Promise<boolean> => {
    const perms = getRolePermissions(currentUser.role);
    if (normalizeRole(currentUser.role) === 'super_admin' || !perms.canApprovePosters) {
      showToast('Permission denied: Only Management Lead can approve posters.', 'error');
      return false;
    }
    try {
      const updated = await apiClient.approvePost(id);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === id
            ? { ...p, status: 'approved', reviewedBy: updated?.reviewed_by || currentUser.uid, reviewReason: undefined }
            : p
        )
      );
      showToast('Poster approved and ready to publish.', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to approve poster.', 'error');
      return false;
    }
  };

  const rejectPost = async (id: string, reason: string): Promise<boolean> => {
    const cleanReason = reason.trim();
    if (!cleanReason) {
      showToast('Please provide a reason for rejecting this poster.', 'error');
      return false;
    }
    const perms = getRolePermissions(currentUser.role);
    if (normalizeRole(currentUser.role) === 'super_admin' || !perms.canApprovePosters) {
      showToast('Permission denied: Only Management Lead can reject posters.', 'error');
      return false;
    }
    try {
      const updated = await apiClient.rejectPost(id, cleanReason);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                status: 'rejected',
                reviewedBy: updated?.reviewed_by || currentUser.uid,
                reviewReason: updated?.review_reason || cleanReason,
              }
            : p
        )
      );
      showToast('Poster rejected with feedback.', 'info');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to reject poster.', 'error');
      return false;
    }
  };

  const approvePendingUser = async (userId: string): Promise<boolean> => {
    try {
      await apiClient.approvePendingUser(userId);
      setUsers((prev) =>
        prev.map((u) => (u.uid === userId ? { ...u, status: 'active', isVolunteer: true } : u))
      );
      showToast('Member approved and activated.', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to approve member.', 'error');
      return false;
    }
  };

  const rejectPendingUser = async (userId: string): Promise<boolean> => {
    try {
      await apiClient.rejectPendingUser(userId);
      setUsers((prev) =>
        prev.map((u) => (u.uid === userId ? { ...u, status: 'disabled' } : u))
      );
      showToast('Pending member rejected.', 'info');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to reject member.', 'error');
      return false;
    }
  };

  const addCampaign = (campaignData: Omit<CampaignPlan, 'id'>) => {
    const newCamp: CampaignPlan = {
      ...campaignData,
      id: `camp_${Date.now()}`,
    };
    setCampaigns((prev) => [newCamp, ...prev]);

    apiClient.createCampaign({
      title: campaignData.title,
      theme: (campaignData as any).theme || campaignData.title,
      target_audience: campaignData.targetAudience,
      start_date: campaignData.startDate,
      end_date: campaignData.endDate || campaignData.startDate,
      status: campaignData.status || 'planning',
      checklist: campaignData.checklist,
    }).catch(() => {});
  };

  const updateCampaignChecklist = (campaignId: string, itemKey: keyof CampaignChecklist, value: boolean) => {
    let updatedChecklist: any = null;
    setCampaigns((prev) =>
      prev.map((c) => {
        if (c.id === campaignId) {
          updatedChecklist = {
            ...c.checklist,
            [itemKey]: value,
          };
          return {
            ...c,
            checklist: updatedChecklist,
          };
        }
        return c;
      })
    );

    if (updatedChecklist) {
      apiClient.updateCampaign(campaignId, { checklist: updatedChecklist }).catch(() => {});
    }
  };

  const addDailyNews = (itemData: Omit<DailyNewsItem, 'id'>) => {
    const newItem: DailyNewsItem = {
      ...itemData,
      id: `news_${Date.now()}`,
    };
    setDailyNews((prev) => [newItem, ...prev]);

    apiClient.createDailyNews({
      title: itemData.title,
      content: itemData.content,
      category: itemData.category || 'announcement',
      source: (itemData as any).source || 'GeoHub Editorial',
      author_name: itemData.author || itemData.authorName || 'System SuperAdmin',
      published_at: itemData.publishedAt || itemData.date,
      tags: itemData.tags || itemData.hashtags || [],
    }).catch(() => {});
  };

  const updateDailyNews = (id: string, updates: Partial<DailyNewsItem>) => {
    setDailyNews((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...updates } : n))
    );

    apiClient.updateDailyNews(id, {
      title: updates.title,
      content: updates.content,
      category: updates.category,
      source: (updates as any).source || 'GeoHub Editorial',
      author_name: updates.author || updates.authorName,
      tags: updates.tags || updates.hashtags,
    }).catch(() => {});
  };

  const deleteDailyNews = (id: string) => {
    setDailyNews((prev) => prev.filter((n) => n.id !== id));
    apiClient.deleteDailyNews(id).catch(() => {});
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        users,
        teams,
        events,
        tasks,
        approvals,
        gallery,
        attendance,
        notifications,
        report,
        meetings,
        memories,
        forumMessages,
        expenses,
        docTemplates,
        isAuthenticated,
        loginWithRole,
        loginWithUser,
        logout,
        activeTab,
        selectedEventId,
        selectedTaskId,
        selectedTeamId,
        selectedUserId,
        isRoleSwitcherOpen,
        isPhoneFrame,
        isSyncing,
        syncStatus,
        lastSyncedAt,
        isDbConnected,
        setIsDbConnected,
        isBackendActive,
        setIsBackendActive,
        platformModules,
        toggleModule,
        toggleAllModules,
        refreshCloudData,
        syncWithBackend,
        pendingSyncCount,
        flushPendingUserSync: () => flushPendingOutbox(true),
        setCurrentUser,
        switchRole,
        setActiveTab,
        setSelectedEventId,
        setSelectedTaskId,
        setSelectedTeamId,
        setSelectedUserId,
        setIsRoleSwitcherOpen,
        setIsPhoneFrame,
        registerForEvent,
        registerStudentForEvent,
        registerMultipleStudentsForEvent,
        addNewStudentAndRegisterForEvent,
        createEvent,
        cancelEvent,
        updateEventVolunteerWork,
        completeEventWithData,
        updateTaskStatus,
        addTaskComment,
        createTask,
        approveItem,
        rejectItem,
        recordAttendance,
        overrideAttendance,
        publishEventOtp,
        markAttendanceWithOtp,
        addStudentToTeam,
        removeMember,
        updateUserRoleAndTeam,
        changeStudentPost,
        createMeeting,
        updateMeetingMoM,
        addForumMessage,
        addForumReply,
        likeForumMessage,
        stockItems,
        budgetRequests,
        addExpenseItem,
        updateExpenseItem,
        deleteExpenseItem,
        addStockItem,
        updateStockItem,
        deleteStockItem,
        requestBudgetChange,
        checkBudgetRequest,
        approveBudgetRequest,
        rejectBudgetRequest,
        uploadGalleryItem,
        updateGalleryItem,
        deleteGalleryItem,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        updateEvent,
        togglePinForumMessage,
        updateBudgetAllocations,
        posts,
        campaigns,
        dailyNews,
        addPost,
        updatePost,
        deletePost,
        markPostPublished,
        submitPostForApproval,
        approvePost,
        rejectPost,
        approvePendingUser,
        rejectPendingUser,
        addCampaign,
        updateCampaignChecklist,
        addDailyNews,
        updateDailyNews,
        deleteDailyNews,
        auditLogs,
        addAuditLog,
        enrollScholar,
        enrollScholarsBatch,
        updateScholarProfile,
        completeProfileSetup,
        setUsers,
        setExpenses,
        setBudgetRequests,
        setAuditLogs,
        updateEventStatus,
        returnEventToDraft,
        assignEventScanners,
        toast,
        showToast,
        hideToast,
        isServerModalOpen,
        setIsServerModalOpen,
        serverUrl,
        setServerUrl,
        testServerConnection,
        updateInfo,
        isUpdateModalOpen,
        setIsUpdateModalOpen,
        isUpdateMandatory,
        checkForUpdates,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
