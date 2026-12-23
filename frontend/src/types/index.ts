export type FinalRole =
  | 'super_admin'
  | 'faculty'
  | 'coordinator'
  | 'documentation'
  | 'treasurer'
  | 'promotion'
  | 'volunteer'
  | 'student'
  | 'management';

export type LegacyRole =
  | 'admin'
  | 'team_admin'
  | 'member'
  | 'social_media';

export type UserRole = FinalRole | LegacyRole;

export type UserStatus = 'active' | 'pending' | 'disabled';

export interface SquadMembership {
  squad: 'Management' | 'Promotion' | 'Documentation' | 'Entertainment' | string;
  isLead: boolean;
  permissions?: 'read' | 'write';
}

export interface UserPostAssignment {
  post: string;
  squad?: 'Management' | 'Promotion' | 'Documentation' | 'Entertainment' | string;
  assignedBy: string;
  assignedAt: string;
  tenureEnd?: string; // Optional tenure end date
}

export interface UserModel {
  uid: string;
  email: string;
  rollNo?: string;
  name: string;
  role: UserRole;
  post?: string; // e.g. 'President', 'Vice President', 'Treasurer', 'Documentation Lead', 'Promotion Lead', 'Team Admin'
  tenureEnd?: string; // ISO string - optional end date after which post permissions expire
  postAssignments?: UserPostAssignment[];
  team?: 'Management' | 'Promotion' | 'Documentation' | 'Entertainment' | string;
  teamRole?: string;
  squadMemberships?: SquadMembership[];
  mustChangePassword?: boolean;
  hasCompletedProfileSetup?: boolean;
  isVolunteer: boolean;
  status: UserStatus;
  avatarUrl?: string;
  phone?: string;
  department?: string;
  yearOfStudy?: string;
  createdAt?: string;
}

export interface TeamModel {
  id: string;
  name: string;
  description: string;
  leadId: string;
  leadName: string;
  leadIds?: string[];
  leadNames?: string[];
  memberIds: string[];
  totalTasks: number;
  completedTasks: number;
  iconName: string;
}

export type EventStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'live'
  | 'done'
  | 'completed'
  | 'cancelled'
  | 'archived';

export interface VolunteerAssignments {
  documentation: string[]; // volunteer user IDs
  signageDesign: string[];
  shortlistedStudents: string[];
  foodRefreshments: string[];
}

export interface WorkDoneStatus {
  documentationDone?: boolean;
  signageDone?: boolean;
  shortlistingDone?: boolean;
  foodArranged?: boolean;
}

export interface EventMoM {
  meetingDate: string;
  attendees: string[];
  notes: string;
  actionItems: { task: string; assignedTo: string; isDone: boolean }[];
}

export interface GeotaggedPhoto {
  url: string;
  caption?: string;
  isGeotagged?: boolean;
  lat?: number;
  lng?: number;
  locationName?: string;
}

export interface EventCompletedData {
  feedbackRating?: number;
  feedbackNotes?: string;
  socialMediaLinks?: {
    instagram?: string;
    linkedin?: string;
    youtube?: string;
  };
  photos?: GeotaggedPhoto[];
  dailyNews?: string;
  documentationSummary?: string;
}

export interface EventSquadGrant {
  userId: string;
  userName?: string;
  squad: string;
  access: 'read' | 'write';
  grantedBy: string;
  grantedAt: string;
}

export type EventType = 'internal' | 'external';

export interface EventDutyItem {
  id?: string;
  squad?: string;
  assignedTo?: string;
  assignedToName?: string;
  assigneeName?: string;
  task?: string;
  workDescription?: string;
  status: 'pending' | 'in_progress' | 'done' | 'completed';
}

export interface EventActionLog {
  id?: string;
  timestamp: string;
  squad: 'Promotion' | 'Documentation' | 'Treasurer' | 'Management' | string;
  actorId?: string;
  actorName: string;
  action: string;
}

export interface EventModel {
  id: string;
  title: string;
  description: string;
  category: string;
  eventType?: EventType;
  time?: string;
  posterUrl?: string;
  venue: string;
  geoCoordinates?: { lat: number; lng: number; locationName?: string };
  geofenceEnabled?: boolean;
  geofenceRadiusMeters?: number;
  startDate: string; // ISO string
  endDate: string; // ISO string
  status: EventStatus;
  cancellationReason?: string;
  returnReason?: string;
  capacity: number;
  registeredUserIds: string[];
  volunteerIds: string[];
  assignedScannerUserIds?: string[];
  entryOtp?: string;
  exitOtp?: string;
  otpExpiresAt?: number;
  prevEntryOtp?: string;
  prevOtpExpiresAt?: number;
  squadGrants?: EventSquadGrant[];
  duties?: any;
  actionLogs?: EventActionLog[];
  budget: number;
  createdBy: string;
  attendanceCount?: number;
  qrToken?: string;
  googleFormUrl?: string;
  volunteerAssignments?: VolunteerAssignments;
  workDoneStatus?: WorkDoneStatus;
  preEventMoM?: EventMoM;
  postEventMoM?: EventMoM;
  completedData?: EventCompletedData;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  action:
    | 'role_change'
    | 'post_assignment'
    | 'post_revocation'
    | 'budget_approval'
    | 'budget_rejection'
    | 'budget_request'
    | 'event_status_change'
    | 'event_cancellation'
    | 'scanner_assignment_change'
    | 'attendance_override'
    | 'report_export'
    | string;
  targetType: 'user' | 'event' | 'budget' | 'attendance' | 'report' | 'post' | string;
  targetId: string;
  targetName: string;
  beforeState?: string;
  afterState?: string;
  details?: string;
  timestamp: string; // ISO string
}

// ------------------------------------------
// MEETINGS & MINUTES OF MEETING (MoM)
// ------------------------------------------
export interface MeetingModel {
  id: string;
  title: string;
  type: 'pre_event' | 'post_event' | 'general';
  eventId?: string;
  eventTitle?: string;
  dateTime: string; // ISO string
  date?: string;
  time?: string;
  venue: string;
  organizerName: string;
  attendeeIds: string[];
  agenda: string;
  momNotes?: string;
  actionItems?: { task: string; assignedTo: string; isDone: boolean }[];
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt: string;
}

// ------------------------------------------
// MEMORIES HUB
// ------------------------------------------
export interface MemoryItem {
  id: string;
  title: string;
  eventId?: string;
  eventTitle: string;
  date: string;
  category: 'expedition' | 'workshop' | 'celebration' | 'field_work';
  coverUrl: string;
  mediaUrls: string[];
  geotags?: { lat: number; lng: number; locationName: string; photoUrl: string }[];
  socialLinks?: { instagram?: string; linkedin?: string; youtube?: string };
  caption: string;
  createdBy: string;
}

// ------------------------------------------
// COMMUNICATION FORUM
// ------------------------------------------
export interface ForumComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string;
  content: string;
  timestamp: string;
}

export interface ForumMessage {
  id: string;
  channelId: 'announcements' | 'coordination' | 'tech_geo' | 'general';
  authorId: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string;
  title?: string;
  content: string;
  timestamp: string;
  likes: number;
  likedBy?: string[];
  pinned?: boolean;
  replies?: ForumComment[];
}

// ------------------------------------------
// TREASURER & BUYING / BUDGET HISTORY
// ------------------------------------------
export interface ExpenseItem {
  id: string;
  eventId?: string;
  eventTitle?: string;
  title: string;
  amount: number;
  category:
    | 'Logistics'
    | 'Stage'
    | 'Printing'
    | 'Refreshments'
    | 'Equipment'
    | 'Signage & Printing'
    | 'Honorarium'
    | 'Other';
  buyingDate: string;
  vendorName: string;
  receiptUrl?: string;
  paidBy: string;
  approvedBy: string;
  status: 'approved' | 'pending' | 'rejected';
  notes?: string;
}

export interface StockItem {
  id: string;
  name: string;
  category: 'Logistics' | 'Stage' | 'Printing' | 'Refreshments' | 'Field Equipment' | 'Stationery';
  quantity: number;
  unit: string;
  minThreshold: number;
  unitCost: number; // in INR
  lastRestocked: string;
  location: string;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
}

export interface BudgetChangeRequest {
  id: string;
  eventId?: string;
  teamName: string;
  requestedAmount: number;
  currentAllocation: number;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  checkedBy?: string;
  checkedAt?: string;
  status: 'pending' | 'checked' | 'approved' | 'rejected';
}


// ------------------------------------------
// PRE-DEFINED DOCUMENTATION TEMPLATES
// ------------------------------------------
export interface DocTemplate {
  id: string;
  name: string;
  title?: string;
  description: string;
  category:
    | 'event_summary'
    | 'permission_letter'
    | 'budget_statement'
    | 'feedback_analysis'
    | 'meeting_minutes'
    | 'attendance_manifest'
    | 'feedback_summary';
  defaultContent: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface TaskComment {
  id: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt: string; // ISO string
}

export interface TaskModel {
  id: string;
  title: string;
  description?: string;
  team: string;
  assigneeId: string;
  assigneeName: string;
  assigneeAvatar?: string;
  createdById: string;
  createdByName: string;
  dueDate: string; // ISO string
  status: TaskStatus;
  priority: TaskPriority;
  proofUrl?: string;
  proofNote?: string;
  comments: TaskComment[];
  createdAt: string; // ISO string
  completedAt?: string; // ISO string
}

export type ApprovalType = 'event' | 'join_request' | 'budget';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface ApprovalItem {
  id: string;
  type: ApprovalType;
  title: string;
  subtitle: string;
  applicantId: string;
  applicantName: string;
  applicantEmail?: string;
  requestedTeam?: string;
  requestedRole?: string;
  requestedBudget?: number;
  details?: string;
  status: ApprovalStatus;
  createdAt: string; // ISO string
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
}

export type AttendanceStatus =
  | 'Not marked'
  | 'Entered'
  | 'Completed'
  | 'Incomplete'
  | 'verified'
  | 'flagged';

export interface AttendanceRecord {
  id: string;
  eventId: string;
  eventTitle: string;
  userId: string;
  userName: string;
  userEmail: string;
  team?: string;
  checkInTime?: string; // ISO string
  entryTime?: string; // ISO string
  exitTime?: string; // ISO string
  scannedByVolunteerId?: string;
  scannedByVolunteerName?: string;
  status: AttendanceStatus;
  overrideReason?: string;
  overriddenBy?: string;
}

export interface CommunityMessage {
  id: string;
  channelId: string; // 'general' | 'Management' | 'Promotion' | 'Documentation' | 'Entertainment'
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  senderRole?: string;
  text: string;
  photoUrl?: string;
  imageUrl?: string;
  timestamp: string;
}

export interface GalleryMediaItem {
  id: string;
  albumId: string;
  eventId: string;
  url: string;
  type: 'photo' | 'video';
  caption?: string;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface GalleryAlbum {
  id: string;
  eventId: string;
  eventTitle: string;
  date: string;
  coverUrl: string;
  mediaCount: number;
  items: GalleryMediaItem[];
}

export interface GalleryItem {
  id: string;
  title: string;
  eventId: string;
  eventTitle: string;
  academicYear: string;
  category: 'photos' | 'videos' | 'bills' | 'reports';
  url: string;
  thumbnailUrl?: string;
  uploadedByName: string;
  uploadedAt: string; // ISO string
  fileSizeBytes?: string;
  geotag?: { lat: number; lng: number; locationName: string };
  submissionStatus?: 'submitted' | 'draft' | 'verified' | 'missing';
  mediaType?: 'photo' | 'video' | 'report' | 'mom' | 'news' | 'sheet';
  caption?: string;
}

export interface TeamMetric {
  teamName: string;
  memberCount: number;
  totalTasks: number;
  completedTasks: number;
  budgetAllocated: number;
}

export interface MonthlyAttendance {
  month: string;
  count: number;
  percentage: number;
}

export interface ClubReport {
  totalMembers: number;
  activeMembers: number;
  totalEvents: number;
  completedEvents: number;
  totalAttendance: number;
  averageAttendanceRate: number;
  totalTasks: number;
  completedTasks: number;
  totalBudget: number;
  spentBudget: number;
  teamMetrics: TeamMetric[];
  monthlyAttendance: MonthlyAttendance[];
}

export type NotificationType = 'event' | 'task' | 'approval' | 'system' | 'qr';

export interface NotificationModel {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  timestamp: string; // ISO string
  isRead: boolean;
  targetRoute?: string;
  targetId?: string;
}

// ------------------------------------------
// PROMOTION & SOCIAL MEDIA CAMPAIGNS
// ------------------------------------------
export type SocialPlatform = 'Instagram' | 'LinkedIn' | 'WhatsApp' | 'YouTube' | 'Other';
export type SocialPostStatus =
  | 'Draft'
  | 'Scheduled'
  | 'Posted'
  | 'Published'
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'scheduled'
  | 'posted'
  | 'published';

export interface SocialPost {
  id: string;
  eventId?: string;
  eventTitle?: string;
  platform: SocialPlatform;
  status: SocialPostStatus;
  caption: string;
  scheduledDate?: string; // YYYY-MM-DD
  scheduledTime?: string; // HH:mm
  publishedDate?: string;
  postUrl?: string; // Live post URL
  hashtags?: string[];
  authorName?: string;
  createdBy?: string;
  reviewedBy?: string;
  reviewReason?: string;
  mediaUrl?: string;
  likesCount?: number;
  reachCount?: number;
  createdAt: string;
}

export interface CampaignChecklist {
  poster: boolean;
  teaser: boolean;
  regLink: boolean;
  reel: boolean;
  postEvent: boolean;
}

export interface CampaignPlan {
  id: string;
  title: string;
  eventId: string;
  eventTitle: string;
  startDate: string;
  endDate?: string;
  channels?: SocialPlatform[];
  targetAudience: string;
  status: 'planning' | 'active' | 'completed';
  checklist: CampaignChecklist;
  notes?: string;
}

export interface DailyNewsItem {
  id: string;
  title: string;
  date: string;
  summary?: string;
  publishedAt?: string;
  eventId?: string;
  eventTitle?: string;
  author: string;
  content: string;
  hashtags: string[];
  tags?: string[];
  category?: string;
  authorName?: string;
  isPriority?: boolean;
  status: 'draft' | 'published';
}
