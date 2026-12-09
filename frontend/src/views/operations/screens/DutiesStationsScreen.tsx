import React, { useState, useEffect, useMemo } from 'react';
import {
  MapPin,
  Users,
  Plus,
  Shield,
  Clock,
  CheckCircle2,
  Trash2,
  Briefcase,
  ChevronDown,
  Scan,
  Package,
  HeartPulse,
  Camera,
  ShieldCheck,
  Building2,
  Radio,
  UserCheck,
} from 'lucide-react';
import { AnimatedNumber, EmptyState, SearchField, PopupModal } from '../../../components/shared';
import { useApp } from '../../../context/AppContext';

export interface StationVolunteer {
  id: string;
  name: string;
  rollNo: string;
  duty: string;
  shift: string;
  isLead?: boolean;
  accessLevel?: 'lead' | 'scanner' | 'support';
}

export interface DutyStation {
  id: string;
  name: string;
  location: string;
  event: string;
  workScope: string;
  requiredVolunteers: number;
  assignedVolunteers: StationVolunteer[];
  stationLead: string;
}

export interface DutiesStationsScreenProps {
  readOnly: boolean;
  onLogAudit: (event: string, action: string) => void;
  currentUser: any;
}

const STORAGE_KEY = 'geohub_store_duty_stations';

export const DEFAULT_SCHOLARS = [
  { rollNo: '24GEO101', name: 'Ananya Sharma', team: 'Management' },
  { rollNo: '24GEO102', name: 'Maya Patel', team: 'Operations' },
  { rollNo: '24GEO103', name: 'Arjun Das', team: 'Technical' },
  { rollNo: '24GEO104', name: 'Rohan Verma', team: 'Media' },
  { rollNo: '24GEO105', name: 'Kavita Menon', team: 'Promotion' },
  { rollNo: '24GEO106', name: 'Pooja Iyer', team: 'Documentation' },
  { rollNo: '24GEO107', name: 'Siddharth Rao', team: 'Logistics' },
  { rollNo: '24GEO108', name: 'Vikram Joshi', team: 'Field Squad' },
  { rollNo: '24GEO109', name: 'Sneha Kulkarni', team: 'Support' },
];

export const PRESET_DUTIES = [
  'Gate & Turnstile QR Verification',
  'Participant Kit & Badge Distribution',
  'Stage AV & Lighting Systems',
  'VIP Protocol & Guest Hospitality',
  'Hydration & Emergency First-Aid',
  'Crowd Flow & Queue Marshal',
  'Field Drone Telemetry & Safety Zone',
  'Official Media & Photography Coverage',
  'Logistics & Equipment Desk',
  'Custom Duty Work...',
] as const;

// 1-tap quick duty chips with minimal labels
const QUICK_CHIPS = [
  { label: 'Gate QR', duty: 'Gate & Turnstile QR Verification', icon: Scan },
  { label: 'Kits', duty: 'Participant Kit & Badge Distribution', icon: Package },
  { label: 'Safety', duty: 'Crowd Flow & Queue Marshal', icon: Shield },
  { label: 'Drone Arena', duty: 'Field Drone Telemetry & Safety Zone', icon: Radio },
  { label: 'First Aid', duty: 'Hydration & Emergency First-Aid', icon: HeartPulse },
  { label: 'Media', duty: 'Official Media & Photography Coverage', icon: Camera },
];

const SHIFT_OPTIONS = [
  { id: '08:30 AM - 01:00 PM', label: 'Morning', time: '08:30–13:00' },
  { id: '01:00 PM - 05:30 PM', label: 'Afternoon', time: '13:00–17:30' },
  { id: 'Full Day (08:30 - 17:30)', label: 'Full Day', time: '08:30–17:30' },
  { id: 'Evening Relay (17:00 - 20:30)', label: 'Evening', time: '17:00–20:30' },
];

const CLEARANCE_OPTIONS = [
  { id: 'support' as const, label: 'Support', desc: 'Roster Duty' },
  { id: 'scanner' as const, label: 'Scanner', desc: 'QR Verification' },
  { id: 'lead' as const, label: 'Officer', desc: 'Station Lead' },
];

export const DEFAULT_DUTY_STATIONS: DutyStation[] = [
  {
    id: 'st-01',
    name: 'Main Gate Turnstiles & Access Pass Desk',
    location: 'North Perimeter Gate 1',
    event: 'Smart Campus Drone Survey',
    workScope: 'Validate passes, scan attendance QR, and manage entry flow.',
    requiredVolunteers: 3,
    stationLead: 'Maya Patel (24GEO102)',
    assignedVolunteers: [
      {
        id: 'sv-101',
        name: 'Maya Patel',
        rollNo: '24GEO102',
        duty: 'Gate & Turnstile QR Verification',
        shift: '08:30 AM - 01:00 PM',
        isLead: true,
        accessLevel: 'lead',
      },
      {
        id: 'sv-102',
        name: 'Arjun Das',
        rollNo: '24GEO103',
        duty: 'Crowd Flow & Queue Marshal',
        shift: '08:30 AM - 01:00 PM',
        isLead: false,
        accessLevel: 'scanner',
      },
    ],
  },
  {
    id: 'st-02',
    name: 'Central Registration & Scholar Kit Booth',
    location: 'Admin Concourse Foyer',
    event: 'Smart Campus Drone Survey',
    workScope: 'Issue badges, verify registrations, and distribute sensors.',
    requiredVolunteers: 4,
    stationLead: 'Ananya Sharma (24GEO101)',
    assignedVolunteers: [
      {
        id: 'sv-103',
        name: 'Ananya Sharma',
        rollNo: '24GEO101',
        duty: 'Participant Kit & Badge Distribution',
        shift: 'Full Day (08:30 - 17:30)',
        isLead: true,
        accessLevel: 'lead',
      },
      {
        id: 'sv-104',
        name: 'Kavita Menon',
        rollNo: '24GEO105',
        duty: 'Participant Kit & Badge Distribution',
        shift: '08:30 AM - 01:00 PM',
        isLead: false,
        accessLevel: 'support',
      },
      {
        id: 'sv-105',
        name: 'Siddharth Rao',
        rollNo: '24GEO107',
        duty: 'Logistics & Equipment Desk',
        shift: '01:00 PM - 05:30 PM',
        isLead: false,
        accessLevel: 'support',
      },
    ],
  },
  {
    id: 'st-03',
    name: 'Flight Arena & Drone Telemetry Bay',
    location: 'Central Oval Ground',
    event: 'Smart Campus Drone Survey',
    workScope: 'Launch perimeter, takeoff log, and battery replenishment.',
    requiredVolunteers: 2,
    stationLead: 'Rohan Verma (24GEO104)',
    assignedVolunteers: [
      {
        id: 'sv-106',
        name: 'Rohan Verma',
        rollNo: '24GEO104',
        duty: 'Field Drone Telemetry & Safety Zone',
        shift: 'Full Day (08:30 - 17:30)',
        isLead: true,
        accessLevel: 'lead',
      },
      {
        id: 'sv-107',
        name: 'Pooja Iyer',
        rollNo: '24GEO106',
        duty: 'Field Drone Telemetry & Safety Zone',
        shift: '08:30 AM - 01:00 PM',
        isLead: false,
        accessLevel: 'support',
      },
    ],
  },
  {
    id: 'st-04',
    name: 'Bio-Reserve Observation Checkpoint',
    location: 'Wetlands Sector 4',
    event: 'Wetland Biodiversity Census',
    workScope: 'Maintain specimen recording logs and researcher safety.',
    requiredVolunteers: 3,
    stationLead: 'Vikram Joshi (24GEO108)',
    assignedVolunteers: [
      {
        id: 'sv-108',
        name: 'Vikram Joshi',
        rollNo: '24GEO108',
        duty: 'Official Media & Photography Coverage',
        shift: '08:30 AM - 01:00 PM',
        isLead: true,
        accessLevel: 'lead',
      },
      {
        id: 'sv-109',
        name: 'Maya Patel',
        rollNo: '24GEO102',
        duty: 'Hydration & Emergency First-Aid',
        shift: '01:00 PM - 05:30 PM',
        isLead: false,
        accessLevel: 'support',
      },
    ],
  },
  {
    id: 'st-05',
    name: 'Central Control & First-Aid Post',
    location: 'Student Activity Center Rm 102',
    event: 'General Operations',
    workScope: 'Central dispatch, first-aid triage, and radio coordination.',
    requiredVolunteers: 2,
    stationLead: 'Dr. Ramesh Kumar (Faculty)',
    assignedVolunteers: [
      {
        id: 'sv-110',
        name: 'Sneha Kulkarni',
        rollNo: '24GEO109',
        duty: 'Hydration & Emergency First-Aid',
        shift: 'Full Day (08:30 - 17:30)',
        isLead: false,
        accessLevel: 'support',
      },
    ],
  },
];

export const DutiesStationsScreen: React.FC<DutiesStationsScreenProps> = ({
  readOnly,
  onLogAudit,
  currentUser,
}) => {
  const { users, events } = useApp();

  const [stations, setStations] = useState<DutyStation[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_DUTY_STATIONS;
  });

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stations));
      }
    } catch {
      // ignore
    }
  }, [stations]);

  const [selectedEvent, setSelectedEvent] = useState<string>('All Operations');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs_volunteers' | 'full'>('all');
  const [notice, setNotice] = useState<string | null>(null);

  // Modals
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showStationModal, setShowStationModal] = useState(false);
  const [targetStationForAssign, setTargetStationForAssign] = useState<DutyStation | null>(null);

  // Form states
  const initialUser = (users && users.find((u) => u.rollNo)) || null;
  const [formRollNo, setFormRollNo] = useState(initialUser?.rollNo || '24GEO102');
  const [formPersonName, setFormPersonName] = useState(initialUser?.name || 'Maya Patel');
  const [formStationId, setFormStationId] = useState<string>('');
  const [formDutyPreset, setFormDutyPreset] = useState<string>(PRESET_DUTIES[0]);
  const [formCustomDuty, setFormCustomDuty] = useState<string>('');
  const [formShift, setFormShift] = useState<string>('08:30 AM - 01:00 PM');
  const [formAccessLevel, setFormAccessLevel] = useState<'lead' | 'scanner' | 'support'>('support');

  // New Station form
  const [newStationName, setNewStationName] = useState('');
  const [newStationLocation, setNewStationLocation] = useState('North Concourse');
  const [newStationEvent, setNewStationEvent] = useState('Smart Campus Drone Survey');
  const [newStationScope, setNewStationScope] = useState('Pass validation and checkpoint clearance.');
  const [newStationRequired, setNewStationRequired] = useState<number>(3);
  const [newStationLead, setNewStationLead] = useState('Maya Patel (Lead)');

  const selectableUsers = useMemo(() => {
    const list = [...(users || [])];
    DEFAULT_SCHOLARS.forEach((s) => {
      if (!list.some((u) => u.rollNo === s.rollNo)) {
        list.push({
          uid: `u-${s.rollNo}`,
          name: s.name,
          rollNo: s.rollNo,
          team: s.team,
          email: `${s.rollNo.toLowerCase()}@geohub.org`,
          role: 'student',
        } as any);
      }
    });
    return list;
  }, [users]);

  const availableEvents = useMemo(() => {
    const list = new Set<string>();
    list.add('All Operations');
    (events || []).forEach((e) => {
      if (e.title) list.add(e.title);
    });
    stations.forEach((st) => {
      if (st.event) list.add(st.event);
    });
    list.add('General Operations');
    return Array.from(list);
  }, [events, stations]);

  const filteredStations = useMemo(() => {
    return stations.filter((st) => {
      if (selectedEvent !== 'All Operations' && st.event !== selectedEvent) {
        return false;
      }

      const isFull = st.assignedVolunteers.length >= st.requiredVolunteers;
      if (statusFilter === 'needs_volunteers' && isFull) return false;
      if (statusFilter === 'full' && !isFull) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = st.name.toLowerCase().includes(q);
        const matchLocation = st.location.toLowerCase().includes(q);
        const matchScope = st.workScope.toLowerCase().includes(q);
        const matchLead = st.stationLead.toLowerCase().includes(q);
        const matchVolunteer = st.assignedVolunteers.some(
          (v) =>
            v.name.toLowerCase().includes(q) ||
            v.rollNo.toLowerCase().includes(q) ||
            v.duty.toLowerCase().includes(q)
        );
        if (!matchName && !matchLocation && !matchScope && !matchLead && !matchVolunteer) {
          return false;
        }
      }

      return true;
    });
  }, [stations, selectedEvent, statusFilter, searchQuery]);

  const totalAssigned = useMemo(
    () => filteredStations.reduce((sum, s) => sum + s.assignedVolunteers.length, 0),
    [filteredStations]
  );
  const totalRequired = useMemo(
    () => filteredStations.reduce((sum, s) => sum + s.requiredVolunteers, 0),
    [filteredStations]
  );
  const coveragePercent = totalRequired > 0 ? Math.round((totalAssigned / totalRequired) * 100) : 0;
  const openSlotsCount = Math.max(0, totalRequired - totalAssigned);
  const fullStationsCount = useMemo(
    () =>
      filteredStations.filter(
        (s) => s.requiredVolunteers > 0 && s.assignedVolunteers.length >= s.requiredVolunteers
      ).length,
    [filteredStations]
  );

  const openAssignModal = (preselectedStation?: DutyStation) => {
    if (preselectedStation) {
      setTargetStationForAssign(preselectedStation);
      setFormStationId(preselectedStation.id);
    } else if (filteredStations.length > 0) {
      setTargetStationForAssign(filteredStations[0]);
      setFormStationId(filteredStations[0].id);
    } else if (stations.length > 0) {
      setTargetStationForAssign(stations[0]);
      setFormStationId(stations[0].id);
    } else {
      setTargetStationForAssign(null);
      setFormStationId('');
    }

    if (!formRollNo && selectableUsers.length > 0) {
      const u = selectableUsers.find((usr) => usr.rollNo) || selectableUsers[0];
      setFormRollNo(u.rollNo || '24GEO102');
      setFormPersonName(u.name);
    }

    setShowAssignModal(true);
  };

  const handleAssignDutySubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const selectedStId = formStationId || (targetStationForAssign ? targetStationForAssign.id : stations[0]?.id);
    if (!selectedStId) return;

    const personName = formPersonName.trim() || 'Assigned Scholar';
    const rollNo = formRollNo.trim() || '24GEO102';

    const effectiveDuty =
      formDutyPreset === 'Custom Duty Work...'
        ? formCustomDuty.trim() || 'Assigned Duty Task'
        : formDutyPreset;

    const newVolunteer: StationVolunteer = {
      id: `sv-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: personName,
      rollNo: rollNo,
      duty: effectiveDuty,
      shift: formShift,
      isLead: formAccessLevel === 'lead',
      accessLevel: formAccessLevel,
    };

    setStations((prev) =>
      prev.map((st) => {
        if (st.id === selectedStId) {
          return {
            ...st,
            assignedVolunteers: [...st.assignedVolunteers, newVolunteer],
          };
        }
        return st;
      })
    );

    const targetSt = stations.find((s) => s.id === selectedStId);
    const stationName = targetSt ? targetSt.name : 'Duty Station';

    onLogAudit(
      targetSt?.event || selectedEvent,
      `Assigned selective duty "${effectiveDuty}" to ${newVolunteer.name} (${newVolunteer.rollNo}) at ${stationName} with ${formAccessLevel} clearance`
    );

    setShowAssignModal(false);
    setNotice(`Assigned to ${newVolunteer.name}`);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleUnassignVolunteer = (stationId: string, volId: string, volName: string, dutyName: string) => {
    if (readOnly) return;
    setStations((prev) =>
      prev.map((st) =>
        st.id === stationId
          ? { ...st, assignedVolunteers: st.assignedVolunteers.filter((v) => v.id !== volId) }
          : st
      )
    );
    onLogAudit(selectedEvent, `Unassigned ${volName} from duty "${dutyName}"`);
    setNotice(`Unassigned ${volName}`);
    setTimeout(() => setNotice(null), 3000);
  };

  const handleCreateStationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStationName.trim()) return;

    const newStation: DutyStation = {
      id: `st-${Date.now()}`,
      name: newStationName.trim(),
      location: newStationLocation.trim() || 'Campus Operations',
      event: newStationEvent,
      workScope: newStationScope.trim() || 'General checkpoint duties.',
      requiredVolunteers: Math.max(1, Number(newStationRequired) || 2),
      assignedVolunteers: [],
      stationLead: newStationLead.trim() || `${currentUser?.name || 'Officer'} (Lead)`,
    };

    setStations((prev) => [newStation, ...prev]);
    onLogAudit(
      newStation.event,
      `Configured station "${newStation.name}"`
    );

    setShowStationModal(false);
    setNewStationName('');
    setNotice(`Station created`);
    setTimeout(() => setNotice(null), 3000);
  };

  return (
    <div
      className="select-none w-full"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        maxWidth: '100%',
        paddingBottom: '108px',
      }}
    >
      {/* 1. Balanced 4-Metric Operations KPI Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '10px',
        }}
      >
        <div
          data-testid="metric-stations"
          style={{
            padding: '14px',
            borderRadius: '20px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #DAF1DE',
            boxShadow: '0 4px 14px rgba(5, 31, 32, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{
                fontSize: '12px',
                fontWeight: 700,
                color: '#235347',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              Stations
            </span>
            <span
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '10px',
                backgroundColor: '#DAF1DE',
                color: '#163832',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <MapPin size={14} strokeWidth={2.2} />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span style={{ fontSize: '22px', fontWeight: 800, color: '#051F20', lineHeight: 1.1 }}>
              <AnimatedNumber value={filteredStations.length} />
            </span>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#235347' }}>
              Active
            </span>
          </div>
        </div>

        <div
          data-testid="metric-strength"
          style={{
            padding: '14px',
            borderRadius: '20px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #DAF1DE',
            boxShadow: '0 4px 14px rgba(5, 31, 32, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{
                fontSize: '12px',
                fontWeight: 700,
                color: '#235347',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              Strength
            </span>
            <span
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '10px',
                backgroundColor: '#DAF1DE',
                color: '#163832',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Users size={14} strokeWidth={2.2} />
            </span>
          </div>
          <div className="flex items-baseline gap-1">
            <span style={{ fontSize: '22px', fontWeight: 800, color: '#051F20', lineHeight: 1.1 }}>
              <AnimatedNumber value={totalAssigned} />
            </span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#235347' }}>
              / {totalRequired} Scholars
            </span>
          </div>
        </div>

        <div
          data-testid="metric-coverage"
          style={{
            padding: '14px',
            borderRadius: '20px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #DAF1DE',
            boxShadow: '0 4px 14px rgba(5, 31, 32, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{
                fontSize: '12px',
                fontWeight: 700,
                color: '#235347',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              Coverage
            </span>
            <span
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '10px',
                backgroundColor: '#DAF1DE',
                color: '#163832',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <CheckCircle2 size={14} strokeWidth={2.2} />
            </span>
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span style={{ fontSize: '22px', fontWeight: 800, color: '#051F20', lineHeight: 1.1 }}>
                {coveragePercent}%
              </span>
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#235347' }}>
                {fullStationsCount}/{filteredStations.length} Full
              </span>
            </div>
            <div
              style={{
                marginTop: '6px',
                width: '100%',
                height: '5px',
                borderRadius: '9999px',
                backgroundColor: '#DAF1DE',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, coveragePercent)}%`,
                  height: '100%',
                  borderRadius: '9999px',
                  backgroundColor: '#163832',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>
        </div>

        <div
          style={{
            padding: '14px',
            borderRadius: '20px',
            backgroundColor: openSlotsCount === 0 ? '#DAF1DE' : '#F6FBF7',
            border: '1px solid #8EB69B',
            boxShadow: '0 4px 14px rgba(5, 31, 32, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{
                fontSize: '12px',
                fontWeight: 700,
                color: '#163832',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              Open Slots
            </span>
            <span
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '10px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #DAF1DE',
                color: '#163832',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ShieldCheck size={14} strokeWidth={2.2} />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span style={{ fontSize: '22px', fontWeight: 800, color: '#051F20', lineHeight: 1.1 }}>
              <AnimatedNumber value={openSlotsCount} />
            </span>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#235347' }}>
              {openSlotsCount === 0 ? 'All Filled' : 'Needed'}
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '16px',
            backgroundColor: '#DAF1DE',
            border: '1px solid #8EB69B',
            color: '#051F20',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <CheckCircle2 size={16} className="text-[#163832] shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* 2. Stations Board Container */}
      <div
        style={{
          padding: '16px',
          backgroundColor: '#FFFFFF',
          borderRadius: '24px',
          border: '1px solid #DAF1DE',
          boxShadow: '0 6px 24px rgba(5, 31, 32, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        {/* Board Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            paddingBottom: '12px',
            borderBottom: '1px solid #DAF1DE',
          }}
        >
          <div className="flex items-center gap-2">
            <h2 style={{ margin: 0, fontWeight: 800, color: '#051F20', fontSize: '18px', lineHeight: 1.25 }}>
              Duty Stations
            </h2>
            <span
              style={{
                padding: '3px 10px',
                borderRadius: '9999px',
                fontSize: '12px',
                fontWeight: 700,
                backgroundColor: '#DAF1DE',
                color: '#163832',
                border: '1px solid #8EB69B',
              }}
            >
              {filteredStations.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!readOnly && (
              <button
                type="button"
                data-testid="btn-add-station"
                onClick={() => setShowStationModal(true)}
                className="touch-target-44 cursor-pointer"
                style={{
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '14px',
                  backgroundColor: '#F6FBF7',
                  border: '1px solid #8EB69B',
                  color: '#163832',
                  fontSize: '13px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Plus size={15} strokeWidth={2.4} />
                <span>Station</span>
              </button>
            )}

            <button
              type="button"
              data-testid="btn-assign-duty-header"
              onClick={() => openAssignModal()}
              className="touch-target-44 cursor-pointer"
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '14px',
                backgroundColor: '#163832',
                border: '1px solid #163832',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 4px 12px rgba(5, 31, 32, 0.14)',
              }}
            >
              <Briefcase size={15} strokeWidth={2.2} />
              <span>Assign Duty</span>
            </button>
          </div>
        </div>

        {/* Unified Controls Bar: Event Select, SearchField, Status Segmented Switch */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div style={{ position: 'relative', flex: '1 1 220px', minWidth: '190px' }}>
            <select
              data-testid="event-filter-select"
              value={selectedEvent}
              onChange={(e) => setSelectedEvent(e.target.value)}
              aria-label="Filter stations by operation"
              style={{
                width: '100%',
                height: '44px',
                paddingLeft: '14px',
                paddingRight: '38px',
                borderRadius: '14px',
                backgroundColor: '#F6FBF7',
                border: '1px solid #DAF1DE',
                fontSize: '13px',
                fontWeight: 700,
                color: '#051F20',
                outline: 'none',
                cursor: 'pointer',
                appearance: 'none',
                WebkitAppearance: 'none',
                MozAppearance: 'none',
              }}
            >
              {availableEvents.map((evt) => (
                <option key={evt} value={evt}>
                  {evt}
                </option>
              ))}
            </select>
            <ChevronDown
              size={16}
              strokeWidth={2.2}
              style={{
                position: 'absolute',
                right: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#235347',
                pointerEvents: 'none',
              }}
            />
          </div>

          <div style={{ flex: '1 1 220px', minWidth: '190px' }}>
            <SearchField
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search stations, scholars, duties..."
              style={{ height: '44px', borderRadius: '14px' }}
            />
          </div>

          <div
            role="tablist"
            aria-label="Station availability filter"
            style={{
              flex: '1 1 200px',
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '4px',
              padding: '4px',
              borderRadius: '14px',
              backgroundColor: '#F6FBF7',
              border: '1px solid #DAF1DE',
              minHeight: '44px',
              boxSizing: 'border-box',
            }}
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'needs_volunteers', label: 'Open' },
                { id: 'full', label: 'Full' },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.id)}
                  className="cursor-pointer"
                  style={{
                    minHeight: '36px',
                    borderRadius: '10px',
                    fontSize: '13px',
                    fontWeight: 700,
                    border: 'none',
                    backgroundColor: active ? '#163832' : 'transparent',
                    color: active ? '#FFFFFF' : '#235347',
                    boxShadow: active ? '0 2px 6px rgba(5, 31, 32, 0.14)' : 'none',
                    transition: 'all 0.2s ease',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Station Cards Grid (Full width on mobile, spacious 2 columns on desktop) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))',
            gap: '14px',
            paddingTop: '4px',
          }}
        >
          {filteredStations.length > 0 ? (
            filteredStations.map((st) => {
              const isFull = st.assignedVolunteers.length >= st.requiredVolunteers;
              const fillPercent =
                st.requiredVolunteers > 0
                  ? Math.min(100, Math.round((st.assignedVolunteers.length / st.requiredVolunteers) * 100))
                  : 0;

              return (
                <div
                  key={st.id}
                  data-testid={`station-card-${st.id}`}
                  style={{
                    padding: '16px',
                    borderRadius: '20px',
                    backgroundColor: '#F6FBF7',
                    border: '1px solid #DAF1DE',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '12px',
                    transition: 'border-color 0.2s ease',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3
                          style={{
                            margin: 0,
                            fontWeight: 800,
                            color: '#051F20',
                            fontSize: '15px',
                            lineHeight: 1.35,
                            wordBreak: 'break-word',
                          }}
                        >
                          {st.name}
                        </h3>
                        <div
                          className="flex flex-wrap items-center gap-2"
                          style={{ marginTop: '6px' }}
                        >
                          <span
                            className="inline-flex items-center gap-1"
                            style={{ fontSize: '12px', fontWeight: 600, color: '#235347' }}
                          >
                            <MapPin size={12} strokeWidth={2.2} />
                            <span>{st.location}</span>
                          </span>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '9999px',
                              backgroundColor: '#DAF1DE',
                              color: '#163832',
                              fontSize: '12px',
                              fontWeight: 700,
                              lineHeight: 1.4,
                            }}
                          >
                            {st.event}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0" style={{ gap: '6px' }}>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: '9999px',
                            fontSize: '12px',
                            fontWeight: 800,
                            backgroundColor: isFull ? '#DAF1DE' : '#FFFFFF',
                            color: '#051F20',
                            border: isFull ? '1px solid #8EB69B' : '1px solid #F2B84B',
                          }}
                        >
                          {st.assignedVolunteers.length}/{st.requiredVolunteers} {isFull ? 'Full' : 'Open'}
                        </span>
                        <div
                          style={{
                            width: '56px',
                            height: '5px',
                            backgroundColor: '#DAF1DE',
                            borderRadius: '9999px',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${fillPercent}%`,
                              height: '100%',
                              backgroundColor: '#163832',
                              borderRadius: '9999px',
                              transition: 'width 0.3s ease',
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Work Scope Box (wraps cleanly without truncation) */}
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '14px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #DAF1DE',
                        fontSize: '13px',
                        lineHeight: 1.45,
                        color: '#235347',
                        fontWeight: 500,
                      }}
                    >
                      {st.workScope}
                    </div>

                    {/* Assigned Roster List */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        paddingTop: '10px',
                        borderTop: '1px solid #DAF1DE',
                      }}
                    >
                      {st.assignedVolunteers.length > 0 ? (
                        st.assignedVolunteers.map((vol) => (
                          <div
                            key={vol.id}
                            style={{
                              padding: '10px 12px',
                              borderRadius: '14px',
                              backgroundColor: '#FFFFFF',
                              border: '1px solid #DAF1DE',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                            }}
                          >
                            {/* Row 1: Roll badge + Full Scholar Name + Unassign action */}
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span
                                  style={{
                                    padding: '3px 8px',
                                    borderRadius: '8px',
                                    fontFamily: 'monospace',
                                    fontWeight: 800,
                                    fontSize: '12px',
                                    backgroundColor: '#DAF1DE',
                                    color: '#163832',
                                    flexShrink: 0,
                                  }}
                                >
                                  {vol.rollNo}
                                </span>
                                <span
                                  style={{
                                    fontWeight: 800,
                                    fontSize: '14px',
                                    color: '#051F20',
                                    lineHeight: 1.3,
                                  }}
                                >
                                  {vol.name}
                                </span>
                              </div>

                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUnassignVolunteer(st.id, vol.id, vol.name, vol.duty)
                                  }
                                  className="touch-target-44 cursor-pointer shrink-0"
                                  style={{
                                    minWidth: '36px',
                                    minHeight: '36px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    borderRadius: '10px',
                                    border: 'none',
                                    backgroundColor: 'transparent',
                                    color: '#D9534F',
                                  }}
                                  title="Unassign Volunteer"
                                  aria-label={`Unassign ${vol.name}`}
                                >
                                  <Trash2 size={15} strokeWidth={2.1} />
                                </button>
                              )}
                            </div>

                            {/* Row 2: Role badge + Shift time */}
                            <div className="flex flex-wrap items-center gap-2">
                              {vol.isLead && (
                                <span
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: '9999px',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    backgroundColor: '#163832',
                                    color: '#FFFFFF',
                                  }}
                                >
                                  Station Lead
                                </span>
                              )}
                              <span
                                className="inline-flex items-center gap-1"
                                style={{
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  color: '#235347',
                                  backgroundColor: '#F6FBF7',
                                  padding: '2px 8px',
                                  borderRadius: '8px',
                                  border: '1px solid #DAF1DE',
                                }}
                              >
                                <Clock size={12} strokeWidth={2.2} />
                                <span>{vol.shift.split(' (')[0]}</span>
                              </span>
                            </div>

                            {/* Row 3: Full Readable Duty Responsibility */}
                            <div
                              style={{
                                fontSize: '13px',
                                fontWeight: 600,
                                color: '#235347',
                                lineHeight: 1.4,
                              }}
                            >
                              Duty: {vol.duty}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div
                          style={{
                            padding: '12px',
                            textAlign: 'center',
                            fontSize: '13px',
                            fontWeight: 600,
                            color: '#235347',
                            backgroundColor: '#FFFFFF',
                            borderRadius: '12px',
                            border: '1px dashed #8EB69B',
                          }}
                        >
                          No scholars assigned to this station yet.
                        </div>
                      )}
                    </div>
                  </div>

                  {!readOnly && (
                    <button
                      type="button"
                      data-testid={`btn-assign-to-${st.id}`}
                      onClick={() => openAssignModal(st)}
                      className="touch-target-44 cursor-pointer"
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        borderRadius: '14px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #8EB69B',
                        color: '#163832',
                        fontSize: '13px',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        transition: 'background-color 0.2s ease',
                      }}
                    >
                      <Plus size={15} strokeWidth={2.3} />
                      <span>{isFull ? 'Add Extra Duty' : 'Assign to Station'}</span>
                    </button>
                  )}
                </div>
              );
            })
          ) : (
            <div style={{ gridColumn: '1 / -1' }}>
              <EmptyState
                mascot="shield"
                title="No Stations Found"
                description="No duty checkpoints match this operation or filter."
                actionLabel="+ Assign Duty"
                onAction={() => openAssignModal()}
              />
              {!readOnly && (
                <div className="flex items-center justify-center gap-2" style={{ marginTop: '-12px', marginBottom: '12px' }}>
                  <button
                    type="button"
                    onClick={() => setShowStationModal(true)}
                    className="touch-target-44 cursor-pointer"
                    style={{
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '14px',
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #163832',
                      color: '#163832',
                      fontSize: '13px',
                      fontWeight: 700,
                    }}
                  >
                    + New Station
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4. CENTER FLOATING MODAL: Assign Duty */}
      <PopupModal
        isOpen={showAssignModal}
        onClose={() => setShowAssignModal(false)}
        testId="modal-assign-duty"
        size="lg"
        icon={<ShieldCheck size={20} strokeWidth={2.2} />}
        title="Assign Duty to Person & Work"
        closeLabel="Close"
      >
        <form onSubmit={handleAssignDutySubmit} className="space-y-3">
          {/* Field 1: Station */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#235347] uppercase tracking-wider flex items-center gap-1">
              <MapPin size={12} />
              <span>Station Checkpoint *</span>
            </label>
            <div className="relative">
              <select
                data-testid="select-target-station"
                required
                value={formStationId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setFormStationId(sid);
                  const found = stations.find((s) => s.id === sid);
                  setTargetStationForAssign(found || null);
                }}
                className="w-full pl-3 pr-8 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none cursor-pointer"
                style={{ minHeight: '44px', appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none' }}
              >
                <option value="">Choose Station...</option>
                {stations.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.event})
                  </option>
                ))}
              </select>
              <ChevronDown
                size={13}
                className="absolute right-3 text-[#235347] pointer-events-none"
                style={{ top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          {/* Field 2: Scholar */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#235347] uppercase tracking-wider flex items-center gap-1">
              <UserCheck size={12} />
              <span>Assignee Scholar *</span>
            </label>
            <div className="relative">
              <select
                data-testid="select-volunteer-person"
                required
                value={formRollNo}
                onChange={(e) => {
                  const roll = e.target.value;
                  setFormRollNo(roll);
                  const found = selectableUsers.find(
                    (u) => u.rollNo === roll || u.email?.startsWith(roll.toLowerCase())
                  );
                  if (found) {
                    setFormPersonName(found.name);
                  }
                }}
                className="w-full pl-3 pr-8 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none cursor-pointer"
                style={{ minHeight: '44px', appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none' }}
              >
                <option value="">Choose Scholar...</option>
                {selectableUsers
                  .filter((u) => u.rollNo)
                  .map((u) => (
                    <option key={u.uid} value={u.rollNo}>
                      {u.rollNo} — {u.name}
                    </option>
                  ))}
              </select>
              <ChevronDown
                size={13}
                className="absolute right-3 text-[#235347] pointer-events-none"
                style={{ top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          {/* Field 3: Selective Work with Quick Chips */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#235347] uppercase tracking-wider flex items-center gap-1">
              <Briefcase size={12} />
              <span>Duty Responsibility *</span>
            </label>

            {/* Quick Chips */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHIPS.map((chip) => {
                const isSelected = formDutyPreset === chip.duty;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      setFormDutyPreset(chip.duty);
                      setFormCustomDuty('');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-[#163832] text-white border-[#163832]'
                        : 'bg-[#F6FBF7] text-[#235347] border-[#DAF1DE]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <select
                data-testid="select-duty-preset"
                value={formDutyPreset}
                onChange={(e) => setFormDutyPreset(e.target.value)}
                className="w-full pl-3 pr-8 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none cursor-pointer"
                style={{ minHeight: '44px', appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none' }}
              >
                {PRESET_DUTIES.map((duty) => (
                  <option key={duty} value={duty}>
                    {duty}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={13}
                className="absolute right-3 text-[#235347] pointer-events-none"
                style={{ top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>

            {formDutyPreset === 'Custom Duty Work...' && (
              <input
                type="text"
                required
                data-testid="input-custom-duty"
                placeholder="Custom duty..."
                value={formCustomDuty}
                onChange={(e) => setFormCustomDuty(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[#163832] text-xs text-[#051F20] bg-white outline-none"
                style={{ minHeight: '44px' }}
              />
            )}
          </div>

          {/* Field 4: Shift (Segmented Pills) */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#235347] uppercase tracking-wider flex items-center gap-1">
              <Clock size={12} />
              <span>Shift</span>
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {SHIFT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormShift(opt.id)}
                  className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                    formShift === opt.id
                      ? 'bg-[#163832] text-white border-[#163832] shadow-xs'
                      : 'bg-[#F6FBF7] text-[#235347] border-[#DAF1DE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Field 5: Clearance (Segmented Pills) */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#235347] uppercase tracking-wider flex items-center gap-1">
              <Shield size={12} />
              <span>Clearance Level</span>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {CLEARANCE_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFormAccessLevel(c.id)}
                  className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                    formAccessLevel === c.id
                      ? 'bg-[#163832] text-white border-[#163832] shadow-xs'
                      : 'bg-[#F6FBF7] text-[#235347] border-[#DAF1DE]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Actions Footer */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#DAF1DE]">
            <button
              type="button"
              onClick={() => setShowAssignModal(false)}
              className="update-modal-btn-secondary"
              style={{ flex: '0 0 auto' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="btn-submit-duty"
              className="update-modal-btn-primary"
              style={{ flex: '0 0 auto' }}
            >
              <CheckCircle2 size={15} />
              <span>Deploy Duty</span>
            </button>
          </div>
        </form>
      </PopupModal>

      {/* 5. CENTER FLOATING MODAL: Create Station */}
      <PopupModal
        isOpen={showStationModal}
        onClose={() => setShowStationModal(false)}
        testId="modal-create-station"
        size="lg"
        icon={<Building2 size={20} strokeWidth={2.2} />}
        title="New Duty Station"
        closeLabel="Close"
      >
        <form onSubmit={handleCreateStationSubmit} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#235347] uppercase tracking-wider">
              Station Name *
            </label>
            <input
              type="text"
              required
              data-testid="input-station-name"
              placeholder="e.g. Pavilion Entry"
              value={newStationName}
              onChange={(e) => setNewStationName(e.target.value)}
              className="w-full px-3 rounded-xl border border-[#DAF1DE] text-xs text-[#051F20] bg-[#F6FBF7] outline-none"
              style={{ minHeight: '44px' }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#235347] uppercase tracking-wider">
                Location *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Gate 3"
                value={newStationLocation}
                onChange={(e) => setNewStationLocation(e.target.value)}
                className="w-full px-3 rounded-xl border border-[#DAF1DE] text-xs text-[#051F20] bg-[#F6FBF7] outline-none"
                style={{ minHeight: '44px' }}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#235347] uppercase tracking-wider">
                Event
              </label>
              <div className="relative">
                <select
                  value={newStationEvent}
                  onChange={(e) => setNewStationEvent(e.target.value)}
                  className="w-full pl-3 pr-8 rounded-xl border border-[#DAF1DE] text-xs font-bold text-[#051F20] bg-[#F6FBF7] outline-none"
                  style={{ minHeight: '44px', appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none' }}
                >
                  {availableEvents
                    .filter((e) => e !== 'All Operations')
                    .map((evt) => (
                      <option key={evt} value={evt}>
                        {evt}
                      </option>
                    ))}
                </select>
                <ChevronDown
                  size={13}
                  className="absolute right-3 text-[#235347] pointer-events-none"
                  style={{ top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-[#235347] uppercase tracking-wider">
              Scope
            </label>
            <input
              type="text"
              required
              placeholder="Operational responsibilities..."
              value={newStationScope}
              onChange={(e) => setNewStationScope(e.target.value)}
              className="w-full px-3 rounded-xl border border-[#DAF1DE] text-xs text-[#051F20] bg-[#F6FBF7] outline-none"
              style={{ minHeight: '44px' }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#235347] uppercase tracking-wider">
                Strength *
              </label>
              <input
                type="number"
                min={1}
                max={20}
                required
                value={newStationRequired}
                onChange={(e) => setNewStationRequired(Number(e.target.value))}
                className="w-full px-3 rounded-xl border border-[#DAF1DE] text-xs text-[#051F20] bg-[#F6FBF7] outline-none"
                style={{ minHeight: '44px' }}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#235347] uppercase tracking-wider">
                Lead Officer
              </label>
              <input
                type="text"
                placeholder="Officer name"
                value={newStationLead}
                onChange={(e) => setNewStationLead(e.target.value)}
                className="w-full px-3 rounded-xl border border-[#DAF1DE] text-xs text-[#051F20] bg-[#F6FBF7] outline-none"
                style={{ minHeight: '44px' }}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#DAF1DE]">
            <button
              type="button"
              onClick={() => setShowStationModal(false)}
              className="update-modal-btn-secondary"
              style={{ flex: '0 0 auto' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="btn-submit-station"
              className="update-modal-btn-primary"
              style={{ flex: '0 0 auto' }}
            >
              <Plus size={15} />
              <span>Create Station</span>
            </button>
          </div>
        </form>
      </PopupModal>
    </div>
  );
};

export default DutiesStationsScreen;
