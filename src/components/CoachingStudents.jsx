import React, { useState, useMemo, lazy, Suspense } from 'react';
import { db } from '../firebase';
import { ref, push, set, remove, update } from 'firebase/database';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
const ImageCropModal = lazy(() => import('./ImageCropModal'));
const ImagePreviewModal = lazy(() => import('./ImagePreviewModal'));
const AdmissionFormScannerModal = lazy(() => import('./AdmissionFormScannerModal'));
const CoachingBulkUploadModal = lazy(() => import('./CoachingBulkUploadModal'));
const CoachingReenrollModal = lazy(() => import('./CoachingReenrollModal'));
import { downloadCoachingStudentSample } from '../utils/bulkUpload';
import { useModalClose, useIsMobile } from '../hooks/useModalClose';
import {
  COACHING_GRADES,
  COACHING_FIELDS,
  isClassAboveEight
} from '../utils/admissionFormOcrParser';
export { COACHING_GRADES, COACHING_FIELDS, isClassAboveEight };
import {
  DEFAULT_ACADEMIC_SESSIONS,
  getCurrentAcademicSession,
  formatSessionDisplay,
  isSessionMatch,
  normalizeAcademicSession
} from '../utils/sessionUtils';
import {
  GraduationCap,
  Users,
  Search,
  Plus,
  Pencil,
  Trash2,
  X,
  CreditCard,
  Phone,
  Calendar,
  Building,
  UserCheck,
  UserX,
  Camera,
  CheckCircle2,
  BookOpen,
  DollarSign,
  ArrowRight,
  Filter,
  FileText,
  Upload,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Smartphone,
  Eye,
  LayoutGrid,
  List,
  ZoomIn
} from 'lucide-react';
import { syncStudentToGoogleContacts, normalizePhoneNumber } from '../services/contactSyncService';

export const getTimeslotOptions = (classType) => {
  if (classType === 'Regular (1 Hour)') {
    return [
      "3:00 PM - 4:00 PM", "4:00 PM - 5:00 PM", "5:00 PM - 6:00 PM",
      "6:00 PM - 7:00 PM", "7:00 PM - 8:00 PM", "8:00 PM - 9:00 PM",
      "9:00 PM - 10:00 PM"
    ];
  } else if (classType === 'Alternate (2 Hours)') {
    return [
      "3:00 PM - 5:00 PM", "4:00 PM - 6:00 PM", "5:00 PM - 7:00 PM",
      "5:30 PM - 7:30 PM", "6:00 PM - 8:00 PM", "7:00 PM - 9:00 PM",
      "8:00 PM - 10:00 PM"
    ];
  }
  return [
    "3:00 PM - 5:00 PM", "5:00 PM - 7:00 PM", "5:30 PM - 7:30 PM",
    "6:00 PM - 8:00 PM", "7:00 PM - 9:00 PM"
  ];
};

export const getNextCoachingRollNo = (studentsList) => {
  if (!studentsList || studentsList.length === 0) return 'TFC-001';
  const numbers = studentsList.map(s => {
    const val = s.roll_no || s.student_id || '';
    const m = val.match(/TFC-(\d+)/i);
    return m ? parseInt(m[1], 10) : 0;
  });
  const max = Math.max(0, ...numbers);
  return `TFC-${String(max + 1).padStart(3, '0')}`;
};

const CoachingStudents = () => {
  const { coachingStudents, coachingStudentsRaw } = useData();
  const { isAdmin } = useAuth();
  const navigate = useNavigate();

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGrade, setSelectedGrade] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedSession, setSelectedSession] = useState('ALL');
  const [desktopView, setDesktopView] = useState('table'); // 'table' | 'grid'

  // Helper: format dates consistently as dd-mm-yyyy
  const formatDateDMY = (dateVal) => {
    if (!dateVal) return '—';
    if (typeof dateVal?.toDate === 'function') {
      dateVal = dateVal.toDate();
    }
    if (typeof dateVal === 'string') {
      const trimmed = dateVal.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const [y, m, d] = trimmed.split('-');
        return `${d}-${m}-${y}`;
      }
      if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(trimmed)) {
        return trimmed.replace(/\//g, '-');
      }
    }
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return '—';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  };

  // Modal States
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [viewingStudent, setViewingStudent] = useState(null);
  const [reenrollingStudent, setReenrollingStudent] = useState(null);
  const [enlargedPhoto, setEnlargedPhoto] = useState(null); // { src, title }
  const isMobile = useIsMobile();

  const today = new Date().toISOString().split('T')[0];
  const [showSecondaryContact, setShowSecondaryContact] = useState(false);

  // Form State - Streamlined matching computer students form (course -> class, no laptop, field if class > 8)
  const initialFormState = {
    roll_no: '',
    name: '',
    contact: '',
    secondary_contact: '',
    gender: 'Male',
    academic_session: getCurrentAcademicSession(),
    grade: COACHING_GRADES.find(g => g.startsWith('Class 9')) || 'Class 9 (Matric I)',
    field: 'Science',
    admission_fee: '0',
    monthly_fee: '',
    joined_date: today,
    left_date: '',
    rejoined_date: '',
    status: 'active',
    profile_image: ''
  };

  const [formData, setFormData] = useState(initialFormState);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Crop Modal State
  const [cropModalData, setCropModalData] = useState({
    isOpen: false,
    imageSrc: '',
  });

  const autoRollNo = useMemo(() => {
    return getNextCoachingRollNo(coachingStudents);
  }, [coachingStudents]);

  const [isAdmissionScannerOpen, setIsAdmissionScannerOpen] = useState(false);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);

  useModalClose(showAddModal && !isAdmissionScannerOpen && !cropModalData.isOpen && !enlargedPhoto, () => setShowAddModal(false), isSubmitting);
  useModalClose(Boolean(viewingStudent) && !enlargedPhoto, () => setViewingStudent(null));

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => {
      const updated = { ...prev, [name]: value };
      if (name === 'grade') {
        if (!isClassAboveEight(value)) {
          updated.field = '';
        } else if (!updated.field) {
          updated.field = 'Science';
        }
      }
      return updated;
    });
  };

  const handleOpenAddModal = () => {
    setEditingStudent(null);
    setShowSecondaryContact(false);
    setFormData({
      ...initialFormState,
      roll_no: autoRollNo,
      joined_date: new Date().toISOString().split('T')[0]
    });
    setShowAddModal(true);
  };

  const handleAdmissionFormApplied = (extracted) => {
    if (!extracted) return;
    setEditingStudent(null);
    const resolvedGrade = extracted.matchedGrade || extracted.grade || COACHING_GRADES.find(g => g.startsWith('Class 9')) || 'Class 9 (Matric I)';
    setFormData(prev => ({
      ...prev,
      roll_no: autoRollNo,
      name: extracted.name || prev.name,
      contact: extracted.contact || prev.contact,
      secondary_contact: extracted.secondary_contact || prev.secondary_contact,
      gender: (extracted.gender === 'Male' || extracted.gender === 'Female' || extracted.gender === 'Other') ? extracted.gender : prev.gender,
      grade: resolvedGrade,
      field: isClassAboveEight(resolvedGrade) ? (extracted.field || prev.field || 'Science') : '',
      joined_date: extracted.admission_date || prev.joined_date
    }));
    if (extracted.secondary_contact) {
      setShowSecondaryContact(true);
    }
    setShowAddModal(true);
    toast.success(`Form details loaded for ${extracted.name || 'coaching student'}! Review and complete enrollment.`);
  };

  const handleEdit = (student) => {
    setEditingStudent(student);
    const resolvedGrade = student.grade || COACHING_GRADES.find(g => g.startsWith('Class 9')) || 'Class 9 (Matric I)';
    setFormData({
      roll_no: student.roll_no || student.student_id || '',
      name: student.name || '',
      contact: student.contact || student.contact_number || '',
      secondary_contact: student.secondary_contact || student.guardian_contact || '',
      gender: student.gender || 'Male',
      academic_session: student.current_session || student.session || '2024-2025',
      grade: resolvedGrade,
      field: student.field || (isClassAboveEight(resolvedGrade) ? 'Science' : ''),
      monthly_fee: student.monthly_fee || '',
      admission_fee: student.admission_fee || '0',
      status: student.status || 'active',
      joined_date: student.joined_date || (student.createdAt ? student.createdAt.split('T')[0] : new Date().toISOString().split('T')[0]),
      left_date: student.left_date || '',
      rejoined_date: student.rejoined_date || '',
      profile_image: student.profile_image || student.photo || ''
    });
    if (student.secondary_contact || student.guardian_contact) {
      setShowSecondaryContact(true);
    } else {
      setShowSecondaryContact(false);
    }
    setShowAddModal(true);
  };

  const handleImageFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Please select a valid image file");
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setCropModalData({
        isOpen: true,
        imageSrc: event.target.result,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCropComplete = (croppedBase64) => {
    if (croppedBase64) {
      setFormData(prev => ({ ...prev, profile_image: croppedBase64 }));
      toast.success("Student photo selected");
    }
    setCropModalData({ isOpen: false, imageSrc: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Please provide the student's name");
      return;
    }

    setIsSubmitting(true);
    try {
      const sessionKey = formData.academic_session || (editingStudent?.current_session || getCurrentAcademicSession());
      const existingSessions = editingStudent?.sessions || {};
      const updatedSessions = { ...existingSessions };

      updatedSessions[sessionKey] = {
        session_name: sessionKey,
        grade: formData.grade,
        field: isClassAboveEight(formData.grade) ? (formData.field ? formData.field.trim() : '') : '',
        monthly_fee: Number(formData.monthly_fee) || 0,
        admission_fee: Number(formData.admission_fee) || 0,
        start_date: formData.joined_date || editingStudent?.joined_date || today,
        end_date: updatedSessions[sessionKey]?.end_date || '',
        status: formData.status || 'active',
        enrolled_at: updatedSessions[sessionKey]?.enrolled_at || new Date().toISOString()
      };

      const studentPayload = {
        roll_no: editingStudent ? (editingStudent.roll_no || editingStudent.student_id || formData.roll_no || autoRollNo) : autoRollNo,
        name: formData.name.trim(),
        contact: (formData.contact || '').trim(),
        contact_number: (formData.contact || '').trim(),
        secondary_contact: (formData.secondary_contact || '').trim(),
        guardian_contact: (formData.secondary_contact || '').trim(),
        gender: formData.gender || 'Male',
        current_session: sessionKey,
        sessions: updatedSessions,
        grade: formData.grade,
        field: isClassAboveEight(formData.grade) ? (formData.field ? formData.field.trim() : '') : '',
        class_type: 'Regular',
        timeslot: '',
        timing: '',
        admission_fee: Number(formData.admission_fee) || 0,
        monthly_fee: Number(formData.monthly_fee) || 0,
        joined_date: formData.joined_date,
        left_date: (formData.status === 'left' || formData.status === 'completed')
          ? (formData.left_date ? formData.left_date.trim() : (editingStudent?.left_date || ''))
          : '',
        rejoined_date: (formData.status === 'active' && editingStudent && (editingStudent.status === 'left' || editingStudent.left_date))
          ? (formData.rejoined_date ? formData.rejoined_date.trim() : (editingStudent?.rejoined_date || ''))
          : '',
        status: formData.status || 'active',
        profile_image: formData.profile_image || '',
        photo: ''
      };

      if (editingStudent) {
        await update(ref(db, `coaching_students/${editingStudent.id}`), {
          ...studentPayload,
          updatedAt: new Date().toISOString()
        });
        toast.success("Coaching student updated successfully!");
      } else {
        const newRef = push(ref(db, 'coaching_students'));
        await set(newRef, {
          ...studentPayload,
          createdAt: new Date().toISOString()
        });
        toast.success(`Student enrolled as ${formData.roll_no || autoRollNo}!`);
      }

      setShowAddModal(false);
      setEditingStudent(null);
      setFormData(initialFormState);
    } catch (err) {
      toast.error(err.message || "Failed to save student record");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (studentId, studentName) => {
    if (!window.confirm(`Are you sure you want to delete coaching record for ${studentName}?`)) return;
    try {
      await remove(ref(db, `coaching_students/${studentId}`));
      toast.success("Student record removed");
      if (viewingStudent?.id === studentId) setViewingStudent(null);
    } catch (err) {
      toast.error("Failed to delete student record");
    }
  };

  const handleToggleStatus = async (studentId, currentStatus) => {
    const nextStatus = currentStatus === 'active'
      ? 'completed'
      : currentStatus === 'completed'
        ? 'left'
        : currentStatus === 'left'
          ? 'inactive'
          : 'active';
    const updatePayload = { status: nextStatus };
    // Do NOT automatically stamp today's date, preserving previous years' historical integrity
    try {
      await update(ref(db, `coaching_students/${studentId}`), updatePayload);
      toast.success(`Status updated to ${nextStatus.toUpperCase()}`);
      if (viewingStudent?.id === studentId) {
        setViewingStudent(prev => prev ? { ...prev, ...updatePayload } : prev);
      }
    } catch (err) {
      toast.error("Failed to update status");
    }
  };

  // Filtered Students
  const filteredStudents = useMemo(() => {
    return coachingStudents.filter(s => {
      const q = searchTerm.toLowerCase();
      const matchSearch =
        !searchTerm ||
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.roll_no && s.roll_no.toLowerCase().includes(q)) ||
        (s.student_id && s.student_id.toLowerCase().includes(q)) ||
        (s.contact && s.contact.includes(q)) ||
        (s.contact_number && s.contact_number.includes(q)) ||
        (s.secondary_contact && s.secondary_contact.includes(q)) ||
        (s.guardian_contact && s.guardian_contact.includes(q)) ||
        (s.field && s.field.toLowerCase().includes(q));

      const matchGrade = selectedGrade === 'ALL' || s.grade === selectedGrade;
      const matchStatus = selectedStatus === 'ALL' || s.status === selectedStatus;
      const matchSession = selectedSession === 'ALL' ||
        isSessionMatch(s.current_session || s.session, selectedSession) ||
        (s.sessions && Object.keys(s.sessions).some(sessKey => isSessionMatch(sessKey, selectedSession)));

      return matchSearch && matchGrade && matchStatus && matchSession;
    });
  }, [coachingStudents, searchTerm, selectedGrade, selectedStatus, selectedSession]);

  // Status Metrics
  const stats = useMemo(() => {
    // If a session filter is active (not 'ALL'), compute stats for that session
    const list = selectedSession === 'ALL'
      ? coachingStudents
      : coachingStudents.filter(s =>
        isSessionMatch(s.current_session || s.session, selectedSession) ||
        (s.sessions && Object.keys(s.sessions).some(sessKey => isSessionMatch(sessKey, selectedSession)))
      );

    let active = 0, completed = 0, left = 0, inactive = 0, totalReceivable = 0;
    list.forEach(s => {
      let st = (s.status || '').toLowerCase().trim();
      let fee = Number(s.monthly_fee) || 0;

      // If a specific session is selected, check the session's own status & fee if available
      if (selectedSession !== 'ALL' && s.sessions) {
        const sessEntry = Object.entries(s.sessions).find(([k]) => isSessionMatch(k, selectedSession));
        if (sessEntry && sessEntry[1]) {
          if (sessEntry[1].status) st = String(sessEntry[1].status).toLowerCase().trim();
          if (sessEntry[1].monthly_fee !== undefined) fee = Number(sessEntry[1].monthly_fee) || 0;
        }
      }

      if (st === 'active') {
        active++;
        totalReceivable += fee;
      } else if (st === 'completed') {
        completed++;
      } else if (st === 'left' || st === 'dropped') {
        left++;
      } else {
        inactive++;
      }
    });

    return {
      active,
      completed,
      left,
      inactive,
      totalReceivable,
      total: list.length
    };
  }, [coachingStudents, selectedSession]);

  return (
    <div className="space-y-6 font-sans animate-fade-in pb-12">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center text-white shadow-md shadow-emerald-600/20 shrink-0">
            <GraduationCap size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">Coaching Students</h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wider">
                Coaching Academy
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-medium">Manage student enrollments, grades & monthly fee commitments</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={downloadCoachingStudentSample}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer"
            title="Download Excel template for coaching student entries"
          >
            <Download size={15} className="text-emerald-600" />
            <span className="hidden sm:inline">Download Template</span>
            <span className="sm:hidden">Template</span>
          </button>

          <button
            onClick={() => setIsBulkUploadOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer"
            title="Bulk upload coaching students from Excel (.xlsx) or CSV"
          >
            <Upload size={15} />
            <span className="hidden sm:inline">Bulk Upload</span>
            <span className="sm:hidden">Upload</span>
          </button>

          <button
            onClick={() => setIsAdmissionScannerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer"
            title="Scan student admission form (Camera, Photo, or PDF)"
          >
            <FileText size={15} />
            <span className="hidden sm:inline">Scan Form</span>
            <span className="sm:hidden">Scan</span>
          </button>

          <button
            onClick={() => navigate('/dashboard/coaching-reenrollment')}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200/80 font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer"
            title="Open Coaching Re-enrollment & Session Promotion Center"
          >
            <GraduationCap size={15} />
            <span className="hidden sm:inline">Re-enrollment</span>
          </button>

          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer w-fit"
          >
            <Plus size={16} />
            <span>New Student</span>
          </button>
        </div>
      </div>

      {/* KPI METRIC CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-slate-300 md:border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.06)] md:shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active Students</span>
            <span className={`w-2 h-2 rounded-full ${stats.active > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`}></span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 font-mono mt-1">{stats.active}</div>
          <p className="text-[11px] text-slate-400 mt-0.5">Currently attending classes</p>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-300 md:border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.06)] md:shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Expected Monthly</span>
            <DollarSign size={15} className="text-blue-600" />
          </div>
          <div className="text-xl font-extrabold text-blue-700 font-mono mt-1">
            PKR {stats.totalReceivable.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">Active students monthly fees</p>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-300 md:border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.06)] md:shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Completed / Passed</span>
          <div className="text-2xl font-extrabold text-indigo-700 font-mono mt-1">{stats.completed}</div>
          <p className="text-[11px] text-slate-400 mt-0.5">Session completed</p>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-300 md:border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.06)] md:shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Dropped / Inactive</span>
            <span className="text-[10px] font-bold text-slate-400 font-mono">{stats.left} left • {stats.inactive} off</span>
          </div>
          <div className="text-2xl font-extrabold text-rose-700 font-mono mt-1">{stats.left + stats.inactive}</div>
          <p className="text-[11px] text-slate-400 mt-0.5">{stats.left} dropped, {stats.inactive} inactive</p>
        </div>
      </div>

      {/* SEARCH AND FILTERS TOOLBAR */}
      <div className="bg-white p-4 rounded-2xl border border-slate-300 md:border-slate-200/80 shadow-xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            placeholder="Search by student name, roll number (TFC-001), phone..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          <div className="flex items-center gap-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl shrink-0">
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 outline-none cursor-pointer"
            >
              <option value="ALL">All Sessions</option>
              {DEFAULT_ACADEMIC_SESSIONS.map(sess => (
                <option key={sess} value={sess}>Session {formatSessionDisplay(sess)}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl shrink-0">
            <Filter size={14} className="text-slate-400" />
            <select
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 outline-none cursor-pointer"
            >
              <option value="ALL">All Classes / Grades</option>
              {COACHING_GRADES.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl shrink-0">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 outline-none cursor-pointer"
            >
              <option value="ALL">All Status</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive</option>
              <option value="completed">Completed</option>
              <option value="left">Left</option>
            </select>
          </div>

          {/* Desktop View Switcher */}
          <div className="hidden md:flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setDesktopView('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${desktopView === 'table'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
                }`}
              title="Tabular View (Desktop)"
            >
              <List size={14} />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setDesktopView('grid')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${desktopView === 'grid'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
                }`}
              title="Card Grid View"
            >
              <LayoutGrid size={14} />
              <span>Cards</span>
            </button>
          </div>
        </div>
      </div>

      {/* STUDENTS DIRECTORY GRID & TABLE */}
      {filteredStudents.length > 0 ? (
        isMobile ? (
          /* MOBILE CARDS VIEW (< md) */
          <div className="space-y-3.5">
            {filteredStudents.map(student => {
              const rollNo = student.roll_no || student.student_id || 'TFC-???';
              const photo = student.profile_image || student.photo;
              const primaryPhone = student.contact || student.contact_number;

              return (
                <div
                  key={`mob_${student.id}`}
                  className="bg-white rounded-2xl border border-slate-300 p-4 space-y-3.5 shadow-xs relative overflow-hidden"
                >
                  <div className={`absolute top-0 left-0 bottom-0 w-1.5 ${student.status === 'active' ? 'bg-emerald-500' : student.status === 'completed' ? 'bg-indigo-500' : student.status === 'inactive' ? 'bg-amber-500' : 'bg-rose-500'}`} />
                  <div className="pl-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {photo ? (
                          <img
                            src={photo}
                            alt={student.name}
                            loading="lazy"
                            decoding="async"
                            onClick={() => setEnlargedPhoto({ src: photo, title: student.name })}
                            className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 shadow-2xs cursor-zoom-in hover:opacity-90 transition-opacity"
                            title="Tap to zoom / enlarge photo"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-extrabold text-base shrink-0 shadow-inner">
                            {student.name?.charAt(0) || 'S'}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-block px-2 py-0.5 rounded-md font-mono text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200">
                              {rollNo}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">
                              {student.gender || 'Male'}
                            </span>
                          </div>
                          <h3 className="font-extrabold text-slate-900 text-sm leading-tight mt-1">
                            {student.name}
                          </h3>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleStatus(student.id, student.status)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${student.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : student.status === 'completed'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                              : student.status === 'inactive'
                                ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                          }`}
                        title="Click to change status"
                      >
                        {student.status?.toUpperCase() || 'ACTIVE'}
                      </button>
                    </div>

                    <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Class / Grade</span>
                        <div className="flex items-center gap-1 flex-wrap mt-0.5">
                          <span className="font-bold text-slate-800">{student.grade || '—'}</span>
                          {student.field && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                              {student.field}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-100">
                        <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">Monthly Fee</span>
                        <span className="font-bold text-emerald-800 font-mono block mt-0.5">
                          PKR {Number(student.monthly_fee || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {primaryPhone && (
                      <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600 font-mono">
                        <div className="flex items-center gap-1.5">
                          <Phone size={12} className="text-slate-400" />
                          <a href={`tel:${primaryPhone}`} className="hover:text-emerald-600 hover:underline">
                            {primaryPhone}
                          </a>
                        </div>
                        <a
                          href={`https://wa.me/${normalizePhoneNumber(primaryPhone).replace('+', '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-200"
                        >
                          <MessageCircle size={11} />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      onClick={() => navigate(`/dashboard/coaching-fees?studentId=${student.id}`)}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      <CreditCard size={13} />
                      <span>Collect Fee</span>
                    </button>

                    <button
                      onClick={() => setReenrollingStudent(student)}
                      className="p-2 rounded-xl border border-slate-200 hover:bg-indigo-50 text-indigo-600 text-xs font-bold transition-colors cursor-pointer"
                      title="Re-enroll / Promote in New Session"
                    >
                      <GraduationCap size={14} />
                    </button>

                    <button
                      onClick={() => setViewingStudent(student)}
                      className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
                      title="View Full Profile"
                    >
                      <BookOpen size={14} />
                    </button>

                    <button
                      onClick={() => handleEdit(student)}
                      className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-blue-600 text-xs font-bold transition-colors cursor-pointer"
                      title="Edit Record"
                    >
                      <Pencil size={14} />
                    </button>

                    {isAdmin && (
                      <button
                        onClick={() => handleDelete(student.id, student.name)}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 text-rose-600 text-xs font-bold transition-colors cursor-pointer"
                        title="Delete Record"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* DESKTOP VIEW (>= md) */
          <div>
            {desktopView === 'table' ? (
              /* TABULAR VIEW */
              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
                <div className="p-3.5 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between text-xs font-bold text-slate-600">
                  <div className="flex items-center gap-2">
                    <GraduationCap size={16} className="text-emerald-600" />
                    <span>Enrolled Coaching Students ({filteredStudents.length})</span>
                  </div>
                  <span className="text-[11px] text-slate-400 font-normal">
                    Filter: {selectedGrade === 'ALL' ? 'All Grades' : selectedGrade} • {selectedStatus === 'ALL' ? 'All Statuses' : selectedStatus}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 uppercase font-bold tracking-wider text-[11px]">
                        <th className="py-3 px-4">Roll No</th>
                        <th className="py-3 px-4">Student Info</th>
                        <th className="py-3 px-4">Class / Grade</th>
                        <th className="py-3 px-4 text-right">Admission Fee</th>
                        <th className="py-3 px-4 text-right">Monthly Fee</th>
                        <th className="py-3 px-4">Admission Date</th>
                        <th className="py-3 px-4 text-center">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredStudents.map(student => {
                        const rollNo = student.roll_no || student.student_id || 'TFC-???';
                        const photo = student.profile_image || student.photo;
                        const primaryPhone = student.contact || student.contact_number;
                        const secondaryPhone = student.secondary_contact || student.guardian_contact;

                        return (
                          <tr key={student.id} className="hover:bg-slate-50/70 transition-colors group">
                            {/* Roll No */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setViewingStudent(student)}
                                className="inline-block px-2.5 py-1 rounded-md font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                                title="Click to view full profile"
                              >
                                {rollNo}
                              </button>
                            </td>

                            {/* Student Info */}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                {photo ? (
                                  <img
                                    src={photo}
                                    alt={student.name}
                                    loading="lazy"
                                    decoding="async"
                                    onClick={() => setEnlargedPhoto({ src: photo, title: student.name })}
                                    className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0 shadow-2xs cursor-zoom-in hover:opacity-90 transition-opacity"
                                    title="Click to zoom / enlarge photo"
                                  />
                                ) : (
                                  <div
                                    onClick={() => setViewingStudent(student)}
                                    className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-extrabold text-sm shrink-0 shadow-inner cursor-pointer"
                                    title="Click to view full profile"
                                  >
                                    {student.name?.charAt(0) || 'S'}
                                  </div>
                                )}

                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      onClick={() => setViewingStudent(student)}
                                      className="font-bold text-slate-900 text-sm hover:text-emerald-700 cursor-pointer transition-colors truncate max-w-[200px]"
                                      title={student.name}
                                    >
                                      {student.name}
                                    </span>
                                    <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 shrink-0">
                                      {student.gender || 'Male'}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mt-0.5 font-mono">
                                    {primaryPhone ? (
                                      <div className="flex items-center gap-1">
                                        <Phone size={11} className="text-slate-400" />
                                        <a href={`tel:${primaryPhone}`} className="hover:text-emerald-700 hover:underline">
                                          {primaryPhone}
                                        </a>
                                        <a
                                          href={`https://wa.me/${normalizePhoneNumber(primaryPhone).replace('+', '')}`}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.2 rounded transition-colors"
                                          title="Chat on WhatsApp"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <MessageCircle size={10} />
                                          <span>WA</span>
                                        </a>
                                      </div>
                                    ) : (
                                      <span className="text-slate-400 italic text-[11px]">No phone</span>
                                    )}

                                    {secondaryPhone && (
                                      <>
                                        <span className="text-slate-300">•</span>
                                        <div className="flex items-center gap-1 text-slate-600">
                                          <span className="text-[10px] bg-slate-100 px-1 py-0.2 rounded text-slate-500 font-sans font-medium">Guardian:</span>
                                          <span>{secondaryPhone}</span>
                                          <a
                                            href={`https://wa.me/${normalizePhoneNumber(secondaryPhone).replace('+', '')}`}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-1 py-0.2 rounded transition-colors"
                                            title="WhatsApp Guardian"
                                            onClick={(e) => e.stopPropagation()}
                                          >
                                            <MessageCircle size={10} />
                                          </a>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Class / Grade */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-bold text-slate-800 text-xs">
                                {student.grade || '—'}
                              </div>
                              {student.field ? (
                                <span className="inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  {student.field}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 block mt-0.5">General</span>
                              )}
                            </td>

                            {/* Admission Fee */}
                            <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 whitespace-nowrap">
                              {Number(student.admission_fee || 0) > 0 ? (
                                `PKR ${Number(student.admission_fee).toLocaleString()}`
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>

                            {/* Monthly Fee */}
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <span className="font-mono font-extrabold text-xs text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-lg inline-block">
                                PKR {Number(student.monthly_fee || 0).toLocaleString()}
                              </span>
                            </td>

                            {/* Admission Date */}
                            <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 font-mono">
                              <div className="flex items-center gap-1.5">
                                <Calendar size={13} className="text-slate-400 shrink-0" />
                                <span>{formatDateDMY(student.joined_date || student.createdAt)}</span>
                              </div>
                            </td>

                            {/* Status */}
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(student.id, student.status)}
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${student.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : student.status === 'completed'
                                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                      : student.status === 'inactive'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                        : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                  }`}
                                title="Click to toggle status"
                              >
                                {student.status?.toUpperCase() || 'ACTIVE'}
                              </button>
                            </td>

                            {/* Actions */}
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/dashboard/coaching-fees?studentId=${student.id}`)}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                                  title="Collect or View Fee Ledger"
                                >
                                  <CreditCard size={13} />
                                  <span>Collect Fee</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await syncStudentToGoogleContacts({
                                      student_id: rollNo,
                                      name: student.name,
                                      contact: primaryPhone,
                                      secondary_contact: secondaryPhone,
                                      enrolled_courses: {
                                        c1: { course_name: `${student.grade || 'Coaching'}${student.field ? ` (${student.field})` : ''}` }
                                      },
                                      createdAt: student.joined_date || student.createdAt
                                    });
                                    if (res?.success) toast.success(`Synced ${rollNo} to phonebook!`);
                                    else toast.error(res?.message || 'Sync failed');
                                  }}
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 transition-colors cursor-pointer"
                                  title="Sync Contact to Mobile Phonebook"
                                >
                                  <Smartphone size={14} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setReenrollingStudent(student)}
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 text-indigo-600 transition-colors cursor-pointer"
                                  title="Re-enroll / Promote in New Academic Session"
                                >
                                  <GraduationCap size={14} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setViewingStudent(student)}
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
                                  title="View Full Profile"
                                >
                                  <Eye size={14} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleEdit(student)}
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 transition-colors cursor-pointer"
                                  title="Edit Record"
                                >
                                  <Pencil size={14} />
                                </button>

                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(student.id, student.name)}
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 transition-colors cursor-pointer"
                                    title="Delete Record"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              /* CARD GRID VIEW ON DESKTOP */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredStudents.map(student => {
                  const rollNo = student.roll_no || student.student_id || 'TFC-???';
                  const photo = student.profile_image || student.photo;
                  const primaryPhone = student.contact || student.contact_number;

                  return (
                    <div
                      key={`grid_${student.id}`}
                      className="bg-white rounded-2xl border border-slate-300 md:border-slate-200/80 p-4 space-y-3.5 shadow-xs hover:border-emerald-300 transition-all flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            {photo ? (
                              <img
                                src={photo}
                                alt={student.name}
                                loading="lazy"
                                decoding="async"
                                onClick={() => setEnlargedPhoto({ src: photo, title: student.name })}
                                className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 shadow-2xs cursor-zoom-in hover:opacity-90 transition-opacity"
                                title="Click to zoom / enlarge photo"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-extrabold text-base shrink-0 shadow-inner">
                                {student.name?.charAt(0) || 'S'}
                              </div>
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-block px-2 py-0.5 rounded-md font-mono text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200">
                                  {rollNo}
                                </span>
                                <span className="text-[10px] font-semibold text-slate-500">
                                  {student.gender || 'Male'}
                                </span>
                              </div>
                              <h3 className="font-extrabold text-slate-900 text-sm leading-tight mt-1">
                                {student.name}
                              </h3>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleToggleStatus(student.id, student.status)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${student.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : student.status === 'completed'
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                  : student.status === 'inactive'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                    : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                              }`}
                            title="Click to change status"
                          >
                            {student.status?.toUpperCase() || 'ACTIVE'}
                          </button>
                        </div>

                        <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Class / Grade</span>
                            <div className="flex items-center gap-1 flex-wrap mt-0.5">
                              <span className="font-bold text-slate-800">{student.grade || '—'}</span>
                              {student.field && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  {student.field}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-100">
                            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">Monthly Fee</span>
                            <span className="font-bold text-emerald-800 font-mono block mt-0.5">
                              PKR {Number(student.monthly_fee || 0).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {primaryPhone && (
                          <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600 font-mono">
                            <div className="flex items-center gap-1.5">
                              <Phone size={12} className="text-slate-400" />
                              <a href={`tel:${primaryPhone}`} className="hover:text-emerald-600 hover:underline">
                                {primaryPhone}
                              </a>
                            </div>
                            <a
                              href={`https://wa.me/${normalizePhoneNumber(primaryPhone).replace('+', '')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-200"
                            >
                              <MessageCircle size={11} />
                              <span>WhatsApp</span>
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          onClick={() => navigate(`/dashboard/coaching-fees?studentId=${student.id}`)}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                        >
                          <CreditCard size={13} />
                          <span>Collect Fee</span>
                        </button>

                        <button
                          onClick={() => setReenrollingStudent(student)}
                          className="p-2 rounded-xl border border-slate-200 hover:bg-indigo-50 text-indigo-600 text-xs font-bold transition-colors cursor-pointer"
                          title="Re-enroll / Promote in New Academic Session"
                        >
                          <GraduationCap size={14} />
                        </button>

                        <button
                          onClick={() => setViewingStudent(student)}
                          className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
                          title="View Full Profile"
                        >
                          <BookOpen size={14} />
                        </button>

                        <button
                          onClick={() => handleEdit(student)}
                          className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-blue-600 text-xs font-bold transition-colors cursor-pointer"
                          title="Edit Record"
                        >
                          <Pencil size={14} />
                        </button>

                        {isAdmin && (
                          <button
                            onClick={() => handleDelete(student.id, student.name)}
                            className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 text-rose-600 text-xs font-bold transition-colors cursor-pointer"
                            title="Delete Record"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      ) : (
        <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 text-slate-400 space-y-3">
          <GraduationCap size={44} className="mx-auto text-slate-300" />
          <h3 className="font-bold text-slate-700 text-base">No coaching students found</h3>
          <p className="text-xs max-w-sm mx-auto text-slate-400">
            {searchTerm || selectedGrade !== 'ALL' || selectedStatus !== 'ALL'
              ? "Try adjusting your search query or grade/status filter."
              : "Start by registering your first coaching student with automated roll number TFC-001."}
          </p>
          <button
            onClick={handleOpenAddModal}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer mt-2"
          >
            Enroll First Student
          </button>
        </div>
      )}

      {/* ADD / EDIT STUDENT MODAL */}
      {showAddModal && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget && !isSubmitting) setShowAddModal(false); }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95"
          >
            <div className="flex items-center justify-between gap-2 px-5 sm:px-6 py-4 border-b border-slate-100 shrink-0 bg-slate-50/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
                  <GraduationCap size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900 tracking-tight truncate">
                    {editingStudent ? `Edit Student: ${editingStudent.name}` : 'Enroll Coaching Student'}
                  </h3>
                  <span className="text-[11px] text-slate-400 font-mono font-bold">
                    Roll No: {formData.roll_no || autoRollNo}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!editingStudent && (
                  <button
                    type="button"
                    onClick={() => setIsAdmissionScannerOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold transition-all cursor-pointer"
                    title="Scan filled admission form"
                  >
                    <FileText size={13} />
                    <span>Scan Form</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close Dialog"
                  disabled={isSubmitting}
                  onClick={() => setShowAddModal(false)}
                  className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:text-slate-700 hover:bg-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4 flex-1">
              {/* Photo Upload Thumbnail / Avatar Picker */}
              <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                <div className="relative group shrink-0">
                  <div
                    onClick={() => {
                      if (formData.profile_image) {
                        setEnlargedPhoto({
                          src: formData.profile_image,
                          title: editingStudent ? editingStudent.name : (formData.name || 'Student Photo')
                        });
                      }
                    }}
                    className={`w-14 h-14 rounded-2xl overflow-hidden bg-slate-200 border-2 border-dashed border-slate-300 flex items-center justify-center shadow-inner relative ${
                      formData.profile_image ? 'cursor-zoom-in group' : ''
                    }`}
                    title={formData.profile_image ? 'Click to zoom & enlarge photo' : undefined}
                  >
                    {formData.profile_image ? (
                      <>
                        <img
                          src={formData.profile_image}
                          alt="Preview"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <ZoomIn size={16} />
                        </div>
                      </>
                    ) : (
                      <Users className="text-slate-400" size={24} />
                    )}
                  </div>
                  <label
                    htmlFor="coaching-student-photo"
                    className="absolute -bottom-1 -right-1 p-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer active:scale-95 transition-all"
                    title="Upload Student Photo"
                  >
                    <Camera size={12} />
                  </label>
                  <input
                    type="file"
                    id="coaching-student-photo"
                    accept="image/*"
                    onChange={handleImageFileChange}
                    className="hidden"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">Student Photo</span>
                    {formData.profile_image && (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setEnlargedPhoto({
                            src: formData.profile_image,
                            title: editingStudent ? editingStudent.name : (formData.name || 'Student Photo')
                          })}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
                        >
                          <ZoomIn size={11} />
                          <span>Zoom / Enlarge</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, profile_image: '' }))}
                          className="text-[10px] font-bold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                        >
                          Remove Photo
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Square crop with zoom, saved in Base64.
                  </p>
                </div>
              </div>

              {/* FORM FIELDS - Matching Students.jsx structure */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 max-h-[62vh] overflow-y-auto pr-1">
                {/* 1. Full Name */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                  <input
                    type="text"
                    name="name"
                    placeholder="e.g. Abdul Rehman"
                    value={formData.name}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-medium"
                  />
                </div>

                {/* 2. Primary Phone (Optional) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600">
                      Primary Phone <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    {!showSecondaryContact && (
                      <button
                        type="button"
                        onClick={() => setShowSecondaryContact(true)}
                        className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer flex items-center gap-0.5"
                      >
                        <Plus size={11} />
                        <span>2nd Number</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    name="contact"
                    placeholder="03001234567 (Optional)"
                    value={formData.contact}
                    onChange={handleChange}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-mono"
                  />
                </div>

                {/* 3. Secondary Phone (Expandable) */}
                {showSecondaryContact && (
                  <div className="animate-in fade-in slide-in-from-top-1">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-600">
                        2nd / Parent Phone <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSecondaryContact(false);
                          setFormData(prev => ({ ...prev, secondary_contact: '' }));
                        }}
                        className="text-[11px] text-rose-500 hover:text-rose-700 hover:underline cursor-pointer flex items-center gap-0.5"
                        title="Remove secondary phone"
                      >
                        <X size={11} />
                        <span>Remove</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      name="secondary_contact"
                      placeholder="03007654321 (Parent/Alt)"
                      value={formData.secondary_contact}
                      onChange={handleChange}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-mono"
                    />
                  </div>
                )}

                {/* 4. Gender */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Gender *</label>
                  <select
                    name="gender"
                    value={formData.gender}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer font-medium"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                {/* 5. Academic Session */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Academic Session *</label>
                  <select
                    name="academic_session"
                    value={formData.academic_session || '2024-2025'}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer font-semibold text-slate-800"
                  >
                    {DEFAULT_ACADEMIC_SESSIONS.map(sess => (
                      <option key={sess} value={sess}>Session {formatSessionDisplay(sess)}</option>
                    ))}
                  </select>
                </div>

                {/* 6. Class / Grade (replaces Course, No Laptop Field!) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
                  <select
                    name="grade"
                    value={formData.grade}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer font-semibold text-slate-800"
                  >
                    <option value="">Select Class</option>
                    {COACHING_GRADES.map(g => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>

                {/* 6. Option field if user selects class above 8 (Commerce, Science, etc.) */}
                {isClassAboveEight(formData.grade) && (
                  <div className="animate-in fade-in slide-in-from-top-1">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Field / Group * <span className="text-emerald-600 font-medium">(Commerce, Science, etc.)</span>
                    </label>
                    <select
                      name="field"
                      value={
                        COACHING_FIELDS.includes(formData.field)
                          ? formData.field
                          : (formData.field ? 'Other' : '')
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'Other') {
                          if (COACHING_FIELDS.includes(formData.field)) {
                            setFormData(prev => ({ ...prev, field: '' }));
                          }
                        } else {
                          setFormData(prev => ({ ...prev, field: val }));
                        }
                      }}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer font-semibold text-slate-800"
                    >
                      <option value="">Select Field / Group</option>
                      {COACHING_FIELDS.map(f => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                    {(!COACHING_FIELDS.includes(formData.field) || formData.field === 'Other') && (
                      <input
                        type="text"
                        placeholder="Specify field (e.g. Fine Arts, DAE)..."
                        value={formData.field === 'Other' ? '' : formData.field}
                        onChange={(e) => setFormData(prev => ({ ...prev, field: e.target.value }))}
                        required
                        className="w-full mt-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    )}
                  </div>
                )}



                {/* 9. Admission Date */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Date *</label>
                  <input
                    type="date"
                    name="joined_date"
                    value={formData.joined_date}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-medium"
                  />
                </div>

                {/* 10. Admission Fee */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Fee (PKR)</label>
                  <input
                    type="number"
                    name="admission_fee"
                    placeholder="e.g. 500"
                    value={formData.admission_fee}
                    onChange={handleChange}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-mono"
                  />
                </div>

                {/* 11. Agreed Monthly Fee */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Agreed Monthly Fee (PKR) *</label>
                  <input
                    type="number"
                    name="monthly_fee"
                    placeholder="e.g. 3000"
                    value={formData.monthly_fee}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-mono font-bold text-slate-900"
                  />
                </div>

                {/* 12. Roll Number (Non-editable) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600">Roll Number</label>
                    <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                      Auto-generated
                    </span>
                  </div>
                  <input
                    type="text"
                    name="roll_no"
                    value={editingStudent ? (formData.roll_no || editingStudent.roll_no || autoRollNo) : autoRollNo}
                    readOnly
                    disabled
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-sm font-mono font-bold text-emerald-800 cursor-not-allowed select-none opacity-90 shadow-inner"
                    title="Roll number is auto-generated and non-editable"
                  />
                </div>

                {/* 13. Status (Available when adding and editing) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Enrollment Status</label>
                  <select
                    name="status"
                    value={formData.status}
                    onChange={handleChange}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer font-medium"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="completed">Completed</option>
                    <option value="left">Left</option>
                  </select>
                </div>

                {/* Left Date or Completion Date */}
                {(formData.status === 'left' || formData.status === 'completed') && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-rose-600">
                        {formData.status === 'completed' ? 'Completion Date' : 'Date Left'}
                      </label>
                      <span className="text-[10px] text-slate-400">Optional</span>
                    </div>
                    <input
                      type="date"
                      name="left_date"
                      value={formData.left_date || ''}
                      onChange={handleChange}
                      className="w-full px-3 py-2 bg-rose-50/40 border border-rose-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all font-mono"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Leave empty to stop fee dues immediately after their last payment.
                    </p>
                  </div>
                )}

                {/* Re-admission / Rejoin Date */}
                {formData.status === 'active' && editingStudent && (editingStudent.left_date || editingStudent.status === 'left') && (
                  <div>
                    <label className="block text-xs font-semibold text-emerald-600 mb-1">
                      Re-admission / Rejoin Date
                    </label>
                    <input
                      type="date"
                      name="rejoined_date"
                      value={formData.rejoined_date || ''}
                      onChange={handleChange}
                      className="w-full px-3 py-2 bg-emerald-50/40 border border-emerald-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="flex gap-2.5 justify-end pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? "Saving..." : editingStudent ? "Save Changes" : "Enroll Student"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW STUDENT PROFILE MODAL */}
      {viewingStudent && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setViewingStudent(null); }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 sm:p-6 w-full max-w-md max-h-[90dvh] flex flex-col space-y-4 overflow-hidden animate-in fade-in zoom-in-95"
          >
            <div className="flex items-start justify-between gap-2 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                {viewingStudent.profile_image || viewingStudent.photo ? (
                  <div
                    onClick={() => setEnlargedPhoto({
                      src: viewingStudent.profile_image || viewingStudent.photo,
                      title: viewingStudent.name
                    })}
                    className="relative w-14 h-14 rounded-2xl overflow-hidden border border-slate-200 shadow-xs shrink-0 cursor-zoom-in group"
                    title="Click to zoom / enlarge photo"
                  >
                    <img
                      src={viewingStudent.profile_image || viewingStudent.photo}
                      alt={viewingStudent.name}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                      <ZoomIn size={16} />
                    </div>
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-extrabold text-xl shrink-0">
                    {viewingStudent.name?.charAt(0) || 'S'}
                  </div>
                )}
                <div className="min-w-0">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    {viewingStudent.roll_no || viewingStudent.student_id}
                  </span>
                  <h3 className="font-extrabold text-slate-900 text-base mt-1 leading-tight truncate">{viewingStudent.name}</h3>
                  {viewingStudent.father_name && (
                    <p className="text-xs text-slate-500 font-medium truncate">S/O {viewingStudent.father_name}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Dialog"
                onClick={() => setViewingStudent(null)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:text-slate-700 hover:bg-slate-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-2 text-xs flex-1 overflow-y-auto overscroll-contain">
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Academic Session:</span>
                <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                  {viewingStudent.current_session || viewingStudent.session || '2024-2025'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Class / Grade:</span>
                <span className="font-bold text-slate-800">{viewingStudent.grade || '—'}</span>
              </div>
              {viewingStudent.field && (
                <div className="flex justify-between py-1 border-b border-slate-200/60">
                  <span className="text-slate-500 font-medium">Field / Group:</span>
                  <span className="font-bold text-emerald-700">{viewingStudent.field}</span>
                </div>
              )}
              {viewingStudent.gender && (
                <div className="flex justify-between py-1 border-b border-slate-200/60">
                  <span className="text-slate-500 font-medium">Gender:</span>
                  <span className="font-bold text-slate-800">{viewingStudent.gender}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Monthly Fee:</span>
                <span className="font-mono font-bold text-emerald-700">PKR {Number(viewingStudent.monthly_fee || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Admission Fee:</span>
                <span className="font-mono font-bold text-slate-800">PKR {Number(viewingStudent.admission_fee || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Primary Contact:</span>
                <span className="font-mono font-bold text-slate-800">{viewingStudent.contact || viewingStudent.contact_number || '—'}</span>
              </div>
              {(viewingStudent.secondary_contact || viewingStudent.guardian_contact) && (
                <div className="flex justify-between py-1 border-b border-slate-200/60">
                  <span className="text-slate-500 font-medium">2nd / Guardian Contact:</span>
                  <span className="font-mono font-bold text-slate-800">{viewingStudent.secondary_contact || viewingStudent.guardian_contact}</span>
                </div>
              )}
              {viewingStudent.joined_date && (
                <div className="flex justify-between py-1 border-b border-slate-200/60">
                  <span className="text-slate-500 font-medium">Admission Date:</span>
                  <span className="font-mono text-slate-800">{viewingStudent.joined_date}</span>
                </div>
              )}
              {viewingStudent.cnic && (
                <div className="flex justify-between py-1 border-b border-slate-200/60">
                  <span className="text-slate-500 font-medium">N.I.C / B-Form:</span>
                  <span className="font-mono font-bold text-slate-800">{viewingStudent.cnic}</span>
                </div>
              )}
              {viewingStudent.address && (
                <div className="flex justify-between py-1 border-b border-slate-200/60">
                  <span className="text-slate-500 font-medium">Address:</span>
                  <span className="font-medium text-slate-800 text-right max-w-[200px]">{viewingStudent.address}</span>
                </div>
              )}
              <div className="flex justify-between py-1">
                <span className="text-slate-500 font-medium">Status:</span>
                <span className={`font-bold uppercase ${viewingStudent.status === 'active'
                    ? 'text-emerald-700'
                    : viewingStudent.status === 'completed'
                      ? 'text-indigo-700'
                      : viewingStudent.status === 'inactive'
                        ? 'text-amber-700'
                        : 'text-rose-700'
                  }`}>{viewingStudent.status || 'ACTIVE'}</span>
              </div>

              {/* Academic Sessions History */}
              {viewingStudent.sessions && Object.keys(viewingStudent.sessions).length > 0 && (
                <div className="pt-2 border-t border-slate-200/80">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <GraduationCap size={13} className="text-indigo-600" />
                      <span>Academic Sessions ({Object.keys(viewingStudent.sessions).length})</span>
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {Object.values(viewingStudent.sessions).map((sess, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold font-mono text-indigo-900">
                              {sess.session_name || 'Session'}
                            </span>
                            <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${sess.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                              }`}>
                              {sess.status || 'active'}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {sess.grade} {sess.field ? `(${sess.field})` : ''}
                            {sess.start_date ? ` • From: ${sess.start_date}` : ''}
                          </div>
                        </div>
                        <div className="text-right font-mono font-bold text-emerald-700">
                          PKR {Number(sess.monthly_fee || 0).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  const s = viewingStudent;
                  setViewingStudent(null);
                  setReenrollingStudent(s);
                }}
                className="px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs border border-indigo-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Re-enroll in New Session (Promote)"
              >
                <GraduationCap size={14} />
                <span>Re-enroll</span>
              </button>

              <button
                onClick={() => {
                  setViewingStudent(null);
                  navigate(`/dashboard/coaching-fees?studentId=${viewingStudent.id}`);
                }}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs cursor-pointer"
              >
                <CreditCard size={14} />
                <span>Open Fee Ledger</span>
              </button>
              <button
                onClick={() => {
                  const s = viewingStudent;
                  setViewingStudent(null);
                  handleEdit(s);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Edit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CROP MODAL FOR STUDENT PHOTO */}
      {cropModalData.isOpen && (
        <Suspense fallback={null}>
          <ImageCropModal
            isOpen={cropModalData.isOpen}
            imageSrc={cropModalData.imageSrc}
            onClose={() => setCropModalData({ isOpen: false, imageSrc: '' })}
            onCropComplete={handleCropComplete}
          />
        </Suspense>
      )}

      {/* ADMISSION FORM SCANNER MODAL */}
      {isAdmissionScannerOpen && (
        <Suspense fallback={null}>
          <AdmissionFormScannerModal
            isOpen={isAdmissionScannerOpen}
            onClose={() => setIsAdmissionScannerOpen(false)}
            onApply={handleAdmissionFormApplied}
            coachingGrades={COACHING_GRADES}
            mode="coaching"
          />
        </Suspense>
      )}

      {/* BULK UPLOAD MODAL */}
      {isBulkUploadOpen && (
        <Suspense fallback={null}>
          <CoachingBulkUploadModal
            isOpen={isBulkUploadOpen}
            onClose={() => setIsBulkUploadOpen(false)}
            existingStudents={coachingStudents}
          />
        </Suspense>
      )}

      {/* RE-ENROLLMENT MODAL */}
      {Boolean(reenrollingStudent) && (
        <Suspense fallback={null}>
          <CoachingReenrollModal
            isOpen={Boolean(reenrollingStudent)}
            onClose={() => setReenrollingStudent(null)}
            student={reenrollingStudent}
            onSuccess={() => setReenrollingStudent(null)}
          />
        </Suspense>
      )}

      {/* ZOOM / ENLARGE IMAGE LIGHTBOX */}
      {enlargedPhoto && (
        <Suspense fallback={null}>
          <ImagePreviewModal
            isOpen={Boolean(enlargedPhoto)}
            imageSrc={enlargedPhoto.src}
            title={enlargedPhoto.title}
            onClose={() => setEnlargedPhoto(null)}
          />
        </Suspense>
      )}
    </div>
  );
};

export default CoachingStudents;

