import { useSearchParams } from 'react-router-dom';
import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { db } from '../firebase.js';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { ref, set, push, onValue, remove, update } from 'firebase/database';
import toast from 'react-hot-toast';
import { useModalClose, useIsMobile } from '../hooks/useModalClose';
import {
  Search,
  Download,
  Plus,
  Edit2,
  Trash2,
  User,
  Phone,
  Laptop,
  Calendar,
  GraduationCap,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  ArrowUpDown,
  BookOpen,
  DollarSign,
  ChevronDown,
  Eye,
  MessageSquare,
  Smartphone,
  MessageCircle,
  Camera,
  Upload,
  Crop,
  ZoomIn,
  Filter,
  FileText
} from 'lucide-react';
import { parseLocalDateMidday } from '../utils/monthUtils';
const ContactSyncModal = lazy(() => import('./ContactSyncModal'));
const ImageCropModal = lazy(() => import('./ImageCropModal'));
const AdmissionFormScannerModal = lazy(() => import('./AdmissionFormScannerModal'));
import { syncStudentToGoogleContacts, normalizePhoneNumber } from '../services/contactSyncService';
import { processProfileImage } from '../utils/imageUtils';

const Students = () => {
  const { currentUser, isAdmin } = useAuth();
  const { students, courses, pendingStudents } = useData();
  const [isEditing, setIsEditing] = useState(null);
  const [showQuickEnroll, setShowQuickEnroll] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCourse, setFilterCourse] = useState('');
  const [loading, setLoading] = useState(false);
  const [sortOrder, setSortOrder] = useState('desc');
  const [statusFilter, setStatusFilter] = useState('all');
  const [laptopFilter, setLaptopFilter] = useState('all');
  const [searchParams] = useSearchParams();
  const [viewingStudent, setViewingStudent] = useState(null);
  const [enlargedPhoto, setEnlargedPhoto] = useState(null);
  const [showContactSyncModal, setShowContactSyncModal] = useState(false);
  const [showMobileFilterDrawer, setShowMobileFilterDrawer] = useState(false);
  const [displayLimit, setDisplayLimit] = useState(30);
  const isMobile = useIsMobile();

  useModalClose(Boolean(isEditing), () => setIsEditing(null), loading);
  useModalClose(Boolean(viewingStudent && !enlargedPhoto), () => setViewingStudent(null));
  useModalClose(Boolean(enlargedPhoto), () => setEnlargedPhoto(null));

  useEffect(() => {
    setDisplayLimit(30);
  }, [searchTerm, filterCourse, statusFilter, laptopFilter, sortOrder]);

  useEffect(() => {
    const q = searchParams.get('search') || searchParams.get('id');
    if (q) {
      setSearchTerm(q);
    }
  }, [searchParams]);

  useEffect(() => {
    const q = searchParams.get('search') || searchParams.get('id');
    const autoView = searchParams.get('view') === 'true';
    if (q && autoView && students.length > 0) {
      const matched = students.find(s => 
        (s.student_id && s.student_id.toLowerCase() === q.toLowerCase()) ||
        (s.name && s.name.toLowerCase() === q.toLowerCase()) ||
        s.id === q
      );
      if (matched) {
        setViewingStudent(matched);
      }
    }
  }, [searchParams, students]);

  const today = new Date().toISOString().split('T')[0];

  const [showSecondaryContact, setShowSecondaryContact] = useState(false);
  const [formData, setFormData] = useState({
    name: '', contact: '', secondary_contact: '', gender: '', courseId: '', laptop_status: '',
    agreed_monthly_fee: '', admission_fee: '', createdAt: today,
    class_type: '', timeslot: '', profile_image: ''
  });

  const [cropModalData, setCropModalData] = useState({
    isOpen: false,
    imageSrc: '',
    target: null // 'form' or studentId string
  });

  const [isAdmissionScannerOpen, setIsAdmissionScannerOpen] = useState(false);

  const handleAdmissionFormApplied = (extracted) => {
    if (!extracted) return;
    setShowQuickEnroll(true);
    setFormData(prev => ({
      ...prev,
      name: extracted.name || prev.name,
      contact: extracted.contact || prev.contact,
      secondary_contact: extracted.secondary_contact || prev.secondary_contact,
      gender: (extracted.gender === 'Male' || extracted.gender === 'Female') ? extracted.gender : prev.gender,
      courseId: extracted.matchedCourseId || prev.courseId,
      timeslot: extracted.timeslot || prev.timeslot,
      class_type: extracted.class_type || prev.class_type,
      createdAt: extracted.admission_date || prev.createdAt
    }));
    if (extracted.secondary_contact) {
      setShowSecondaryContact(true);
    }
    toast.success(`Form details loaded for ${extracted.name || 'student'}! Review and complete enrollment.`);
  };

  const handleSelectImageToCrop = (e, target = 'form') => {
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
        target: target
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCropComplete = async (croppedBase64) => {
    if (!croppedBase64) return;

    if (cropModalData.target === 'form') {
      setFormData(prev => ({ ...prev, profile_image: croppedBase64 }));
      toast.success("Profile photo cropped & selected");
    } else if (typeof cropModalData.target === 'string') {
      const studentId = cropModalData.target;
      try {
        const toastId = toast.loading("Saving photo...");
        await update(ref(db, `students/${studentId}`), { profile_image: croppedBase64 });
        setViewingStudent(prev => prev ? { ...prev, profile_image: croppedBase64 } : prev);
        toast.success("Profile photo updated!", { id: toastId });
      } catch (err) {
        toast.error(err.message || "Failed to update photo");
      }
    }

    setCropModalData({ isOpen: false, imageSrc: '', target: null });
  };

  const handleDirectPhotoRemove = async (studentId) => {
    if (!studentId) return;
    if (window.confirm("Remove profile photo for this student?")) {
      try {
        await update(ref(db, `students/${studentId}`), { profile_image: null });
        setViewingStudent(prev => prev ? { ...prev, profile_image: null } : prev);
        toast.success("Profile photo removed");
      } catch (err) {
        toast.error(err.message || "Failed to remove photo");
      }
    }
  };

  const getTimeslotOptions = (classType) => {
    if (classType === 'Regular (1 Hour)') {
      return [
        "3:00 PM - 4:00 PM", "4:00 PM - 5:00 PM", "5:00 PM - 6:00 PM",
        "6:00 PM - 7:00 PM", "7:00 PM - 8:00 PM", "8:00 PM - 9:00 PM",
        "9:00 PM - 10:00 PM"
      ];
    } else if (classType === 'Alternate (2 Hours)') {
      return [
        "3:00 PM - 5:00 PM", "4:00 PM - 6:00 PM", "5:00 PM - 7:00 PM",
        "6:00 PM - 8:00 PM", "7:00 PM - 9:00 PM", "8:00 PM - 10:00 PM"
      ];
    }
    return [];
  };

  const downloadExcel = async () => {
    if (filteredStudents.length === 0) {
      toast.error("No data available to export");
      return;
    }

    const XLSX = await import('xlsx');
    const excelData = filteredStudents.map(s => ({
      "Student ID": s.student_id,
      "Name": s.name,
      "Gender": s.gender,
      "Contact": s.contact,
      "Secondary Contact": s.secondary_contact || "N/A",
      "Admission Fee": s.admission_fee || 0,
      "Admission Date": s.createdAt ? s.createdAt.split('T')[0] : "N/A",
      "Added By": s.addedBy || "N/A"
    }));

    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Students");
    XLSX.writeFile(workbook, `Student_Directory_${new Date().toLocaleDateString()}.xlsx`);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    
    if (name === 'class_type') {
      setFormData(prev => ({ ...prev, class_type: value, timeslot: '' }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }

    if (name === 'courseId' && !isEditing) {
      const selectedCourse = courses.find(c => c.id === value);
      if (selectedCourse) {
        setFormData(prev => ({
          ...prev,
          agreed_monthly_fee: selectedCourse.base_fee,
          admission_fee: selectedCourse.admission_fee || ''
        }));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    const admissionDateTime = parseLocalDateMidday(formData.createdAt).toISOString();

    try {
      if (isEditing) {
        const currentStudent = students.find(s => s.id === isEditing);
        const courseId = formData.courseId;

        const updatedStudent = {
          ...currentStudent,
          name: formData.name,
          contact: formData.contact,
          gender: formData.gender,
          laptop_status: formData.laptop_status,
          admission_fee: Number(formData.admission_fee ?? currentStudent?.admission_fee ?? 0),
          createdAt: admissionDateTime,
          ...(formData.secondary_contact ? { secondary_contact: formData.secondary_contact } : {}),
          ...(formData.profile_image ? { profile_image: formData.profile_image } : {}),
          enrolled_courses: {
            ...currentStudent.enrolled_courses,
            [courseId]: {
              ...currentStudent.enrolled_courses[courseId],
              agreed_monthly_fee: Number(formData.agreed_monthly_fee),
              class_type: formData.class_type,
              timeslot: formData.timeslot,
            }
          }
        };

        if (!formData.secondary_contact && updatedStudent.secondary_contact) {
          delete updatedStudent.secondary_contact;
        }

        if (!formData.profile_image && updatedStudent.profile_image) {
          delete updatedStudent.profile_image;
        }

        await set(ref(db, `students/${isEditing}`), updatedStudent);
        toast.success('Student profile updated!');
        syncStudentToGoogleContacts(updatedStudent).catch(() => {});
        setIsEditing(null);
      } else {
        const selectedCourse = courses.find(c => c.id === formData.courseId);
        const courseDuration = selectedCourse?.duration || "N/A";
        const allExistingIds = [...students.map(s => s.student_id), ...pendingStudents.map(s => s.student_id)];
        let nextNumber = 1;
        if (allExistingIds.length > 0) {
          const numbers = allExistingIds.map(id => {
            if (!id) return 0;
            const parts = id.split('-');
            return parseInt(parts[parts.length - 1], 10);
          });
          nextNumber = Math.max(...numbers) + 1;
        }

        const customId = `STU-${String(nextNumber).padStart(3, '0')}`;

        const payloadWithMeta = {
          student_id: customId,
          name: formData.name,
          contact: formData.contact,
          gender: formData.gender,
          laptop_status: formData.laptop_status,
          admission_fee: Number(formData.admission_fee),
          addedBy: currentUser.name || currentUser.email,
          createdAt: admissionDateTime,
          status: 'active',
          ...(formData.secondary_contact ? { secondary_contact: formData.secondary_contact } : {}),
          ...(formData.profile_image ? { profile_image: formData.profile_image } : {}),
          enrolled_courses: {
            [formData.courseId]: {
              course_name: selectedCourse?.name || 'Unknown',
              duration: courseDuration,
              agreed_monthly_fee: Number(formData.agreed_monthly_fee),
              enrolledAt: admissionDateTime,
              course_status: "active",
              class_type: formData.class_type,
              timeslot: formData.timeslot
            }
          }
        };

        if (isAdmin) {
          await set(push(ref(db, 'students')), payloadWithMeta);
          toast.success(`Enrolled: ${customId}`);

          // Automatic background sync to mobile contacts & WhatsApp (Option A)
          syncStudentToGoogleContacts(payloadWithMeta).then(res => {
            if (res?.success) {
              toast.success(`📲 Contact synced to phone: ${customId} ${formData.name.trim()} TECHFLEX`, { duration: 4000 });
            }
          }).catch(err => console.warn('Background contact sync skipped:', err));
        } else {
          await set(push(ref(db, 'pending_approvals')), { ...payloadWithMeta, status: 'pending' });
          toast.success(`Request Sent: ${customId}`);
        }
      }
      setFormData({ name: '', contact: '', secondary_contact: '', gender: '', courseId: '', laptop_status: '', agreed_monthly_fee: '', admission_fee: '', createdAt: today, class_type: '', timeslot: '', profile_image: '' });
      setShowSecondaryContact(false);
      setShowQuickEnroll(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const approveStudent = async (reqId, studentData) => {
    try {
      const { id, status: _, ...cleanData } = studentData;
      cleanData.status = 'active';
      cleanData.approvedBy = currentUser.name || currentUser.email || 'Admin';
      
      await set(push(ref(db, 'students')), cleanData);
      await remove(ref(db, `pending_approvals/${reqId}`));
      toast.success(`Approved: ${cleanData.student_id}`);

      // Automatic background sync to mobile contacts & WhatsApp (Option A)
      syncStudentToGoogleContacts(cleanData).then(res => {
        if (res?.success) {
          toast.success(`📲 Contact synced to phone: ${cleanData.student_id} ${cleanData.name.trim()} TECHFLEX`, { duration: 4000 });
        }
      }).catch(err => console.warn('Background contact sync skipped:', err));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const rejectStudent = async (reqId) => {
    if (window.confirm("Reject this student enrollment request?")) {
      try {
        await remove(ref(db, `pending_approvals/${reqId}`));
        toast.success("Request Rejected.");
      } catch (err) {
        toast.error(err.message);
      }
    }
  };

  const startEdit = (student) => {
    const courseKey = Object.keys(student.enrolled_courses || {})[0];
    const courseData = student.enrolled_courses ? student.enrolled_courses[courseKey] : null;
    setIsEditing(student.id);
    setShowSecondaryContact(Boolean(student.secondary_contact));

    // Fetch exact admission fee from database (preserving 0 instead of defaulting to empty string)
    const dbAdmissionFee = student.admission_fee !== undefined && student.admission_fee !== null
      ? student.admission_fee
      : (student.admissionFee !== undefined && student.admissionFee !== null
        ? student.admissionFee
        : 0);

    setFormData({
      name: student.name,
      contact: student.contact || '',
      secondary_contact: student.secondary_contact || '',
      gender: student.gender || '',
      laptop_status: student.laptop_status || '',
      courseId: courseKey || '',
      agreed_monthly_fee: courseData ? courseData.agreed_monthly_fee : '',
      admission_fee: dbAdmissionFee,
      createdAt: student.createdAt ? student.createdAt.split('T')[0] : today,
      class_type: courseData ? (courseData.class_type || '') : '',
      timeslot: courseData ? (courseData.timeslot || '') : '',
      profile_image: student.profile_image || ''
    });
  };

  const formatDate = (dateString) => {
    if (!dateString) return "—";
    const date = new Date(dateString);
    return isNaN(date.getTime()) ? "—" : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const filteredStudents = students.filter(s => {
    const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.contact && s.contact.includes(searchTerm)) ||
      (s.secondary_contact && s.secondary_contact.includes(searchTerm)) ||
      (s.student_id && s.student_id.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCourse = filterCourse === '' || Object.keys(s.enrolled_courses || {}).includes(filterCourse);
    
    const studentStatus = s.status || 'active';
    const matchesStatus = statusFilter === 'all' || studentStatus === statusFilter;
    
    const matchesLaptop = laptopFilter === 'all' || s.laptop_status === laptopFilter;
    
    return matchesSearch && matchesCourse && matchesStatus && matchesLaptop;
  }).sort((a, b) => {
    const idA = a.student_id || "";
    const idB = b.student_id || "";
    return sortOrder === 'asc' ? idA.localeCompare(idB) : idB.localeCompare(idA);
  });

  const handleEditCourseChange = (e) => {
    const cid = e.target.value;
    const editingStudent = students.find(s => s.id === isEditing);
    if (!editingStudent) return;
    const courseData = editingStudent.enrolled_courses ? editingStudent.enrolled_courses[cid] : null;
    setFormData(prev => ({
      ...prev,
      courseId: cid,
      agreed_monthly_fee: courseData ? courseData.agreed_monthly_fee : '',
      class_type: courseData ? (courseData.class_type || '') : '',
      timeslot: courseData ? (courseData.timeslot || '') : ''
    }));
  };

  const activeCount = students.filter(s => s.status === 'active' || !s.status).length;
  const pendingCount = pendingStudents.length;

  return (
    <div className="space-y-6">
      {/* MOBILE COMPACT HEADER (< md) */}
      <div className="flex md:hidden items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xs shrink-0">
            <GraduationCap size={18} />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900 tracking-tight leading-none">Students</h1>
            <span className="text-[11px] font-semibold text-slate-400">
              {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setIsAdmissionScannerOpen(true)}
            className="p-2 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-xl active:scale-95 transition-transform cursor-pointer"
            title="Scan Filled Admission Form"
          >
            <FileText size={16} />
          </button>
          <button
            onClick={() => setShowContactSyncModal(true)}
            className="p-2 bg-slate-900 text-white rounded-xl active:scale-95 transition-transform cursor-pointer"
            title="Sync Contacts to Phone"
          >
            <Smartphone size={16} className="text-emerald-400" />
          </button>
          <button
            onClick={downloadExcel}
            className="p-2 bg-emerald-600 text-white rounded-xl active:scale-95 transition-transform cursor-pointer"
            title="Export Excel"
          >
            <Download size={16} />
          </button>
          <button
            onClick={() => setShowQuickEnroll(!showQuickEnroll)}
            className="flex items-center gap-1 px-3 py-2 bg-blue-600 text-white rounded-xl font-bold text-xs shadow-xs active:scale-95 transition-transform cursor-pointer"
          >
            {showQuickEnroll ? <X size={14} /> : <Plus size={14} />}
            <span>{showQuickEnroll ? 'Close' : 'New'}</span>
          </button>
        </div>
      </div>

      {/* DESKTOP HEADER WITH STATS & ACTION BUTTONS (>= md) */}
      <div className="hidden md:flex flex-row items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <GraduationCap size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Student Directory</h1>
              <p className="text-sm text-slate-500">Registration, multi-course enrollment & profiles</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden lg:flex items-center gap-4 bg-slate-100/80 px-4 py-2 rounded-xl text-xs font-medium text-slate-600 border border-slate-200">
            <span>Total: <strong className="text-slate-900 font-bold">{students.length}</strong></span>
            <span className="text-slate-300">•</span>
            <span>Active: <strong className="text-emerald-700 font-bold">{activeCount}</strong></span>
            {pendingCount > 0 && (
              <>
                <span className="text-slate-300">•</span>
                <span>Pending: <strong className="text-amber-700 font-bold">{pendingCount}</strong></span>
              </>
            )}
          </div>

          <button
            onClick={() => setIsAdmissionScannerOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 rounded-xl text-sm font-semibold transition-all shadow-xs cursor-pointer"
            title="Scan student admission form (Camera, Photo, or PDF)"
          >
            <FileText size={16} />
            <span>Scan Admission Form</span>
          </button>

          <button
            onClick={() => setShowContactSyncModal(true)}
            className="flex items-center gap-2 px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-all shadow-sm cursor-pointer"
            title="Sync Student Contacts to Phone & WhatsApp (STU-012 Name TECHFLEX)"
          >
            <Smartphone size={16} className="text-emerald-400" />
            <span>Phone Sync</span>
          </button>

          <button
            onClick={downloadExcel}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-all shadow-sm shadow-emerald-600/20 cursor-pointer"
          >
            <Download size={16} />
            <span>Export Excel</span>
          </button>

          <button
            onClick={() => setShowQuickEnroll(!showQuickEnroll)}
            className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-all shadow-md shadow-blue-500/20 cursor-pointer"
          >
            {showQuickEnroll ? <X size={16} /> : <Plus size={16} />}
            <span>{showQuickEnroll ? 'Close Form' : 'New Enrollment'}</span>
          </button>
        </div>
      </div>

      {/* QUICK ENROLLMENT CARD (EXPANDABLE) */}
      {showQuickEnroll && (
        <div className="bg-white border border-blue-200/80 rounded-2xl p-5 shadow-lg shadow-blue-500/5 animate-in fade-in slide-in-from-top-3">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
            <div className="flex items-center gap-2 text-blue-700 font-semibold text-sm">
              <User size={18} />
              <span>Quick Student Enrollment</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsAdmissionScannerOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold transition-all cursor-pointer"
                title="Scan admission form to pre-fill"
              >
                <Camera size={13} />
                <span>Scan Form</span>
              </button>
              <span className="text-xs text-slate-400 hidden sm:inline">Basic fields required • Photo optional</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                name="name"
                placeholder="e.g. Ayesha Ahmed"
                value={formData.name}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-600">Primary Phone</label>
                {!showSecondaryContact && (
                  <button
                    type="button"
                    onClick={() => setShowSecondaryContact(true)}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer flex items-center gap-0.5"
                  >
                    <Plus size={11} />
                    <span>2nd Number</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                name="contact"
                placeholder="03001234567"
                value={formData.contact}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>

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
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Gender</label>
              <select
                name="gender"
                value={formData.gender}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer"
              >
                <option value="">Select Gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Laptop Status</label>
              <select
                name="laptop_status"
                value={formData.laptop_status}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer"
              >
                <option value="">Select Laptop</option>
                <option value="Has Laptop">Has Laptop</option>
                <option value="No! Provided By ins">No! Provided By Ins.</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Course</label>
              <select
                name="courseId"
                value={formData.courseId}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer"
              >
                <option value="">Select Course</option>
                {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Class Type</label>
              <select
                name="class_type"
                value={formData.class_type}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer"
              >
                <option value="">Select Class Type</option>
                <option value="Regular (1 Hour)">Regular (1 Hour)</option>
                <option value="Alternate (2 Hours)">Alternate (2 Hours)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Timeslot</label>
              <select
                name="timeslot"
                value={formData.timeslot}
                onChange={handleChange}
                required
                disabled={!formData.class_type}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all disabled:opacity-50 cursor-pointer"
              >
                <option value="">Select Timeslot</option>
                {getTimeslotOptions(formData.class_type).map(slot => (
                  <option key={slot} value={slot}>{slot}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Date</label>
              <input
                type="date"
                name="createdAt"
                value={formData.createdAt}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Fee (PKR)</label>
              <input
                type="number"
                name="admission_fee"
                placeholder="e.g. 500"
                value={formData.admission_fee}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Agreed Monthly Fee (PKR)</label>
              <input
                type="number"
                name="agreed_monthly_fee"
                placeholder="e.g. 2500"
                value={formData.agreed_monthly_fee}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>

            {/* OPTIONAL PROFILE PHOTO */}
            <div className="sm:col-span-2 md:col-span-2 lg:col-span-3 p-2.5 bg-slate-50 border border-dashed border-slate-200 rounded-xl flex items-center gap-3">
              <div className="relative shrink-0">
                {formData.profile_image ? (
                  <div className="relative group">
                    <img
                      src={formData.profile_image}
                      alt="Student Preview"
                      className="w-12 h-12 rounded-xl object-cover border-2 border-blue-500 shadow-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, profile_image: '' }))}
                      className="absolute -top-1.5 -right-1.5 bg-rose-500 hover:bg-rose-600 text-white p-0.5 rounded-full shadow-md transition-colors cursor-pointer"
                      title="Remove photo"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center text-slate-400">
                    <Camera size={18} className="opacity-50" />
                    <span className="text-[8px] font-medium text-slate-400 mt-0.5">Photo</span>
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer shadow-xs transition-colors">
                    <Upload size={12} className="text-blue-600" />
                    <span>{formData.profile_image ? 'Change Photo' : 'Upload & Crop Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSelectImageToCrop(e, 'form')}
                      className="hidden"
                    />
                  </label>
                  {formData.profile_image && (
                    <>
                      <button
                        type="button"
                        onClick={() => setCropModalData({ isOpen: true, imageSrc: formData.profile_image, target: 'form' })}
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline cursor-pointer font-medium"
                        title="Re-crop into square"
                      >
                        <Crop size={12} />
                        <span>Adjust Crop</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, profile_image: '' }))}
                        className="text-xs text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </>
                  )}
                  <span className="text-[10px] text-slate-400 hidden sm:inline">• Optional (crop anytime)</span>
                </div>
                <p className="text-[10px] text-slate-400 truncate mt-0.5">
                  Interactive square crop with zoom & rotate. Saved as Base64 in database.
                </p>
              </div>
            </div>

            <div className="sm:col-span-2 md:col-span-1 lg:col-span-1 flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-all shadow-md shadow-blue-500/20 disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Processing..." : (isAdmin ? "Confirm Enrollment" : "Submit Request")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PENDING APPROVALS ALERT */}
      {isAdmin && pendingStudents.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <AlertCircle className="text-amber-600" size={18} />
            <h3 className="text-sm font-bold text-amber-900">
              Pending Enrollment Requests ({pendingStudents.length})
            </h3>
          </div>
          <div className="overflow-x-auto rounded-xl border border-amber-200/60 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-amber-50/50 text-amber-900/80 text-xs uppercase font-semibold border-b border-amber-200/60">
                <tr>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Contact</th>
                  <th className="px-4 py-2.5">Course</th>
                  <th className="px-4 py-2.5">Added By</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {pendingStudents.map(s => (
                  <tr key={s.id} className="hover:bg-amber-50/30 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-slate-800">
                      <div className="flex items-center gap-2.5">
                        {s.profile_image ? (
                          <img
                            src={s.profile_image}
                            alt={s.name}
                            className="w-7 h-7 rounded-lg object-cover border border-amber-200 shrink-0"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-xs shrink-0">
                            {s.name?.charAt(0) || '?'}
                          </div>
                        )}
                        <span>{s.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      <div>{s.contact}</div>
                      {s.secondary_contact && (
                        <div className="text-[11px] text-slate-400">Parent: {s.secondary_contact}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {Object.values(s.enrolled_courses || {}).map((c, i) => (
                        <span key={i} className="inline-block px-2 py-0.5 bg-amber-100 text-amber-800 rounded-md text-xs font-medium mr-1">
                          {c.course_name}
                        </span>
                      ))}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs">{s.addedBy}</td>
                    <td className="px-4 py-2.5 text-right space-x-2">
                      <button
                        onClick={() => approveStudent(s.id, s)}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-all cursor-pointer shadow-sm"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => rejectStudent(s.id)}
                        className="px-2.5 py-1 bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FILTER & SEARCH TOOLBAR */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-3 sm:p-4 shadow-sm space-y-2.5">
        {/* MOBILE SEARCH & FILTER ROW (< md) */}
        <div className="block md:hidden space-y-2">
          {/* Mobile Search Bar */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search by name, ID, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Mobile Quick Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 transition-all cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Active
            </button>
            <button
              onClick={() => setStatusFilter('inactive')}
              className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 transition-all cursor-pointer ${
                statusFilter === 'inactive'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Inactive
            </button>

            <button
              onClick={() => setShowMobileFilterDrawer(!showMobileFilterDrawer)}
              className={`flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold shrink-0 transition-all border cursor-pointer ${
                showMobileFilterDrawer || filterCourse || laptopFilter !== 'all'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              <Filter size={11} />
              <span>Filters</span>
              {(filterCourse ? 1 : 0) + (laptopFilter !== 'all' ? 1 : 0) > 0 && (
                <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[9px] flex items-center justify-center font-bold">
                  {(filterCourse ? 1 : 0) + (laptopFilter !== 'all' ? 1 : 0)}
                </span>
              )}
            </button>

            <button
              onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
              className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 shrink-0 ml-auto cursor-pointer"
              title="Toggle Sort ID"
            >
              <ArrowUpDown size={11} />
              <span>{sortOrder.toUpperCase()}</span>
            </button>
          </div>

          {/* Expandable Mobile Filters Sheet */}
          {showMobileFilterDrawer && (
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2.5 animate-in fade-in slide-in-from-top-1">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Filter by Course
                </label>
                <select
                  value={filterCourse}
                  onChange={(e) => setFilterCourse(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="">All Courses</option>
                  {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Laptop Status
                </label>
                <select
                  value={laptopFilter}
                  onChange={(e) => setLaptopFilter(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="all">Laptop: All</option>
                  <option value="Has Laptop">Has Laptop</option>
                  <option value="No! Provided By ins">No! Provided By Ins.</option>
                </select>
              </div>

              {(filterCourse || laptopFilter !== 'all') && (
                <button
                  onClick={() => {
                    setFilterCourse('');
                    setLaptopFilter('all');
                  }}
                  className="text-xs text-blue-600 font-bold hover:underline cursor-pointer"
                >
                  Reset Course & Laptop Filters
                </button>
              )}
            </div>
          )}
        </div>

        {/* DESKTOP FILTER & SEARCH TOOLBAR (>= md) */}
        <div className="hidden md:flex flex-row items-center justify-between gap-3">
          {/* SEARCH BAR */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search by name, student ID, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* FILTER DROPDOWNS */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterCourse}
              onChange={(e) => setFilterCourse(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
            >
              <option value="">All Courses</option>
              {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
            >
              <option value="all">Status: All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              value={laptopFilter}
              onChange={(e) => setLaptopFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
            >
              <option value="all">Laptop: All</option>
              <option value="Has Laptop">Has Laptop</option>
              <option value="No! Provided By ins">No! Provided By Ins.</option>
            </select>

            <button
              onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-medium transition-colors cursor-pointer"
              title="Toggle Sort Order"
            >
              <ArrowUpDown size={14} />
              <span>ID: {sortOrder.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </div>

      {/* MOBILE CARDS VIEW (< md) OR DESKTOP TABLE (>= md) */}
      {isMobile ? (
      <div className="space-y-3.5">
        {filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-white rounded-2xl border border-slate-300/80 shadow-xs">
            <User size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
            <p className="text-sm font-semibold">No students match your filter criteria</p>
          </div>
        ) : (
          filteredStudents.slice(0, displayLimit).map((s) => {
            const isStudentActive = !s.status || s.status === 'active';
            return (
              <div
                key={`mob_${s.id}`}
                className="p-4 space-y-3 bg-white rounded-2xl border border-slate-300 shadow-[0_2px_10px_rgba(15,23,42,0.06)] hover:shadow-md transition-shadow relative overflow-hidden"
              >
                {/* Left status color accent bar */}
                <div className={`absolute top-0 left-0 bottom-0 w-1.5 ${isStudentActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />

                {/* Student Header */}
                <div className="flex items-start justify-between gap-3 pl-1">
                  <div className="flex items-center gap-3">
                    {s.profile_image ? (
                      <img
                        src={s.profile_image}
                        alt={s.name}
                        loading="lazy"
                        decoding="async"
                        onClick={() => setViewingStudent(s)}
                        className="w-13 h-13 rounded-2xl object-cover border-2 border-slate-200 shadow-xs shrink-0 cursor-pointer"
                      />
                    ) : (
                      <div
                        onClick={() => setViewingStudent(s)}
                        className={`w-13 h-13 rounded-2xl flex items-center justify-center text-base font-extrabold shadow-xs shrink-0 cursor-pointer ${
                          s.gender === 'Female'
                            ? 'bg-gradient-to-br from-pink-500 to-rose-600 text-white'
                            : 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white'
                        }`}
                      >
                        {s.name ? s.name.charAt(0).toUpperCase() : '?'}
                      </div>
                    )}
                    <div>
                      <div
                        onClick={() => setViewingStudent(s)}
                        className="font-extrabold text-slate-950 text-base leading-tight hover:text-blue-600 cursor-pointer"
                      >
                        {s.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="font-mono text-xs font-extrabold text-blue-900 bg-blue-100 px-2 py-0.5 rounded-md border border-blue-200">
                          {s.student_id}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded font-semibold border border-slate-200">
                          {s.gender || 'N/A'}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold uppercase tracking-wider ${
                          isStudentActive ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-slate-200 text-slate-800'
                        }`}>
                          {isStudentActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => setViewingStudent(s)}
                    className="p-2 text-slate-600 hover:text-blue-600 bg-slate-100 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer shrink-0 border border-slate-200"
                    title="View Student Dossier"
                  >
                    <Eye size={18} />
                  </button>
                </div>

                {/* Courses & Timeslot Shaded Well */}
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {Object.values(s.enrolled_courses || {}).map((course, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-1 text-xs">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-white text-slate-900 border border-slate-300 shadow-2xs">
                          {course.course_name}
                        </span>
                        {course.timeslot && (
                          <span className="text-[11px] text-slate-600 font-medium flex items-center gap-0.5">
                            <Clock size={11} className="text-slate-500" /> {course.timeslot}
                          </span>
                        )}
                        <span className="text-[11px] font-mono font-black text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                          PKR {Number(course.agreed_monthly_fee || 0).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-200 font-sans">
                    <span>Admission Fee: <strong className="font-mono text-slate-950 font-extrabold">PKR {Number(s.admission_fee || 0).toLocaleString()}</strong></span>
                    <span className="flex items-center gap-1 font-semibold text-slate-700">
                      <Laptop size={12} className="text-slate-500" /> {s.laptop_status === 'Has Laptop' ? 'Has Laptop' : 'Ins. Laptop'}
                    </span>
                  </div>
                </div>

                {/* Quick Contact & Action Buttons */}
                <div className="flex items-center justify-between pt-1 gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {s.contact && (
                      <>
                        <a
                          href={`tel:${s.contact}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors shadow-2xs"
                        >
                          <Phone size={12} />
                          <span>Call</span>
                        </a>
                        <a
                          href={`https://wa.me/${normalizePhoneNumber(s.contact).replace('+', '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors shadow-xs"
                        >
                          <MessageCircle size={13} />
                          <span>WhatsApp</span>
                        </a>
                      </>
                    )}
                    {s.secondary_contact && (
                      <a
                        href={`https://wa.me/${normalizePhoneNumber(s.secondary_contact).replace('+', '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold text-[11px] border border-emerald-300"
                        title="WhatsApp Parent"
                      >
                        <MessageCircle size={11} className="text-emerald-700" />
                        <span>Parent</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        const res = await syncStudentToGoogleContacts(s);
                        if (res?.success) toast.success(`Synced ${s.student_id} to phone contacts!`);
                        else toast.error(res?.message || 'Sync failed');
                      }}
                      className="p-2 text-slate-700 hover:text-emerald-700 bg-slate-100 hover:bg-emerald-50 rounded-xl transition-colors cursor-pointer border border-slate-200"
                      title="Sync Contact to Mobile"
                    >
                      <Smartphone size={16} />
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          onClick={() => startEdit(s)}
                          className="p-2 text-blue-700 hover:bg-blue-50 bg-blue-50/60 rounded-xl transition-colors cursor-pointer border border-blue-200"
                          title="Edit Profile"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete record for ${s.name}?`)) {
                              remove(ref(db, `students/${s.id}`));
                              toast.success("Student removed");
                            }
                          }}
                          className="p-2 text-rose-600 hover:bg-rose-50 bg-rose-50/50 rounded-xl transition-colors cursor-pointer border border-rose-200"
                          title="Delete Student"
                        >
                          <Trash2 size={16} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
      ) : (
      /* DESKTOP TABLE (>= md) */
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-slate-500 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">Student ID</th>
                <th className="px-5 py-3.5">Student Info</th>
                <th className="px-5 py-3.5">Course(s)</th>
                <th className="px-5 py-3.5">Timeslot</th>
                <th className="px-5 py-3.5">Admission Fee</th>
                <th className="px-5 py-3.5">Monthly Fee</th>
                <th className="px-5 py-3.5">Admission Date</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-400">
                    <User size={36} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm font-medium">No students match your filter criteria</p>
                  </td>
                </tr>
              ) : (
                filteredStudents.slice(0, displayLimit).map((s) => {
                  const isStudentActive = !s.status || s.status === 'active';
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/60 transition-colors group">
                      <td 
                        onClick={() => setViewingStudent(s)}
                        className="px-5 py-4 font-mono font-bold text-blue-600 text-xs hover:underline cursor-pointer"
                        title="Click to view profile"
                      >
                        {s.student_id}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {s.profile_image ? (
                            <img
                              src={s.profile_image}
                              alt={s.name}
                              loading="lazy"
                              decoding="async"
                              onClick={() => setViewingStudent(s)}
                              className="w-9 h-9 rounded-xl object-cover border border-slate-200/80 shadow-xs shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                              title="Click to view profile"
                            />
                          ) : (
                            <div 
                              onClick={() => setViewingStudent(s)}
                              className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shadow-sm shrink-0 cursor-pointer ${
                                s.gender === 'Female'
                                  ? 'bg-gradient-to-br from-pink-500 to-rose-600 text-white'
                                  : 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white'
                              }`}
                              title="Click to view profile"
                            >
                              {s.name ? s.name.charAt(0).toUpperCase() : '?'}
                            </div>
                          )}
                          <div>
                            <div 
                              onClick={() => setViewingStudent(s)}
                              className="flex items-center gap-1.5 font-semibold text-slate-800 hover:text-blue-600 cursor-pointer transition-colors"
                              title="Click to view profile"
                            >
                              <span>{s.name}</span>
                              <span className="text-[10px] px-1.5 py-0.2 bg-slate-100 text-slate-500 rounded font-normal">
                                {s.gender || 'N/A'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 mt-0.5">
                              <span className="flex items-center gap-1"><Phone size={11} /> {s.contact || 'No phone'}</span>
                              {s.contact && (
                                <a
                                  href={`https://wa.me/${normalizePhoneNumber(s.contact).replace('+', '')}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded transition-colors"
                                  title="Chat on WhatsApp"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <MessageCircle size={10} />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                              {s.secondary_contact && (
                                <>
                                  <span>•</span>
                                  <span className="flex items-center gap-1 text-slate-600">
                                    <span className="text-[10px] bg-slate-100 px-1.5 py-0.2 rounded text-slate-500 font-medium">Parent:</span>
                                    <span className="font-mono text-[11px]">{s.secondary_contact}</span>
                                  </span>
                                  <a
                                    href={`https://wa.me/${normalizePhoneNumber(s.secondary_contact).replace('+', '')}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded transition-colors"
                                    title="WhatsApp Parent"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <MessageCircle size={10} />
                                    <span>Parent</span>
                                  </a>
                                </>
                              )}
                              <span>•</span>
                              <span className="flex items-center gap-1"><Laptop size={11} /> {s.laptop_status === 'Has Laptop' ? 'Laptop ✓' : 'Ins. Laptop'}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="space-y-1">
                          {Object.values(s.enrolled_courses || {}).map((course, idx) => {
                            const isCourseActive = !course.course_status || course.course_status === 'active';
                            return (
                              <span
                                key={idx}
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium mr-1.5 ${
                                  isCourseActive
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                {course.course_name}
                              </span>
                            );
                          })}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-xs text-slate-600">
                        {Object.values(s.enrolled_courses || {}).map((course, idx) => (
                          <div key={idx} className="flex items-center gap-1 py-0.5">
                            <Clock size={11} className="text-slate-400" />
                            <span>{course.timeslot || 'Not Assigned'}</span>
                          </div>
                        ))}
                      </td>

                      <td className="px-5 py-4 font-medium text-slate-800 text-xs">
                        PKR {Number(s.admission_fee || 0).toLocaleString()}
                      </td>

                      <td className="px-5 py-4 text-xs font-semibold text-slate-800">
                        {Object.values(s.enrolled_courses || {}).map((course, idx) => (
                          <div key={idx} className="py-0.5">
                            PKR {Number(course.agreed_monthly_fee || 0).toLocaleString()}
                          </div>
                        ))}
                      </td>

                      <td className="px-5 py-4 text-xs text-slate-500">
                        <div className="flex items-center gap-1">
                          <Calendar size={12} className="text-slate-400" />
                          <span>{formatDate(s.createdAt)}</span>
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              const res = await syncStudentToGoogleContacts(s);
                              if (res?.success) toast.success(`Synced ${s.student_id} to phone contacts!`);
                              else toast.error(res?.message || 'Sync failed');
                            }}
                            className="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Sync Contact to Mobile Phonebook"
                          >
                            <Smartphone size={16} />
                          </button>
                          <button
                            onClick={() => setViewingStudent(s)}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                            title="View Student Details"
                          >
                            <Eye size={16} />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                onClick={() => startEdit(s)}
                                className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                title="Edit Profile"
                              >
                                <Edit2 size={16} />
                              </button>
                              <button
                                onClick={() => {
                                  if (window.confirm(`Delete record for ${s.name}?`)) {
                                    remove(ref(db, `students/${s.id}`));
                                    toast.success("Student removed");
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="Delete Student"
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* CLIENT-SIDE PAGINATION / LOAD MORE */}
      {filteredStudents.length > displayLimit && (
        <div className="flex items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setDisplayLimit((prev) => prev + 30)}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            Load 30 More ({Math.min(displayLimit, filteredStudents.length)} of {filteredStudents.length})
          </button>
          <button
            type="button"
            onClick={() => setDisplayLimit(filteredStudents.length)}
            className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold transition-all cursor-pointer"
          >
            Show All ({filteredStudents.length})
          </button>
        </div>
      )}

      {/* EDIT MODAL DIALOG */}
      {isEditing && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget && !loading) setIsEditing(null); }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-2.5 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95"
          >
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 shrink-0 bg-slate-50/60">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                  <Edit2 size={16} />
                </div>
                <h3 className="font-bold text-slate-800 text-base sm:text-lg truncate">Edit Student Profile</h3>
              </div>
              <button
                type="button"
                aria-label="Close Dialog"
                onClick={() => setIsEditing(null)}
                disabled={loading}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:text-slate-700 hover:bg-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600">Phone Number</label>
                    {!showSecondaryContact && (
                      <button
                        type="button"
                        onClick={() => setShowSecondaryContact(true)}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer flex items-center gap-0.5"
                      >
                        <Plus size={11} />
                        <span>Add 2nd / Parent Number</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    name="contact"
                    value={formData.contact}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                {showSecondaryContact && (
                  <div className="animate-in fade-in slide-in-from-top-1">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-600">
                        Secondary / Parent Phone <span className="text-slate-400 font-normal">(Optional)</span>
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
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Gender</label>
                  <select
                    name="gender"
                    value={formData.gender}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Laptop Status</label>
                  <select
                    name="laptop_status"
                    value={formData.laptop_status}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                  >
                    <option value="">Select Laptop</option>
                    <option value="Has Laptop">Has Laptop</option>
                    <option value="No! Provided By ins">No! Provided By Ins.</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Date</label>
                  <input
                    type="date"
                    name="createdAt"
                    value={formData.createdAt}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Fee (PKR)</label>
                  <input
                    type="number"
                    name="admission_fee"
                    value={formData.admission_fee}
                    onChange={handleChange}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              {/* PROFILE PHOTO FIELD */}
              <div className="p-3 bg-slate-50 border border-dashed border-slate-200 rounded-xl">
                <label className="block text-xs font-semibold text-slate-600 mb-2">Student Profile Picture (Optional)</label>
                <div className="flex items-center gap-3.5">
                  <div className="relative shrink-0">
                    {formData.profile_image ? (
                      <div className="relative group">
                        <img
                          src={formData.profile_image}
                          alt="Profile Preview"
                          className="w-14 h-14 rounded-xl object-cover border-2 border-blue-500 shadow-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, profile_image: '' }))}
                          className="absolute -top-1.5 -right-1.5 bg-rose-500 hover:bg-rose-600 text-white p-0.5 rounded-full shadow-md transition-colors cursor-pointer"
                          title="Remove photo"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center text-slate-400">
                        <Camera size={20} className="opacity-50" />
                        <span className="text-[9px] font-medium text-slate-400 mt-0.5">No Photo</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer shadow-xs transition-colors">
                        <Upload size={12} className="text-blue-600" />
                        <span>{formData.profile_image ? 'Replace & Crop' : 'Upload & Crop Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleSelectImageToCrop(e, 'form')}
                          className="hidden"
                        />
                      </label>
                      {formData.profile_image && (
                        <>
                          <button
                            type="button"
                            onClick={() => setCropModalData({ isOpen: true, imageSrc: formData.profile_image, target: 'form' })}
                            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline cursor-pointer font-medium"
                            title="Re-crop into square"
                          >
                            <Crop size={12} />
                            <span>Adjust Crop</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, profile_image: '' }))}
                            className="px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-lg transition-colors font-medium cursor-pointer"
                          >
                            Remove Photo
                          </button>
                        </>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">Interactive square crop with zoom & rotate. Saved as Base64 in database.</p>
                  </div>
                </div>
              </div>

              {/* COURSE SETTINGS SECTION */}
              <div className="pt-3 border-t border-slate-100">
                <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider mb-3">Enrolled Course Settings</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Select Enrolled Course to Edit</label>
                    <select
                      name="courseId"
                      value={formData.courseId}
                      onChange={handleEditCourseChange}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                    >
                      {(() => {
                        const editingStudent = students.find(s => s.id === isEditing);
                        if (editingStudent && editingStudent.enrolled_courses) {
                          return Object.keys(editingStudent.enrolled_courses).map(cid => (
                            <option key={cid} value={cid}>{editingStudent.enrolled_courses[cid].course_name}</option>
                          ));
                        }
                        return <option value="">Select Course</option>;
                      })()}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Class Type</label>
                    <select
                      name="class_type"
                      value={formData.class_type}
                      onChange={handleChange}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                    >
                      <option value="">Select Class Type</option>
                      <option value="Regular (1 Hour)">Regular (1 Hour)</option>
                      <option value="Alternate (2 Hours)">Alternate (2 Hours)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Timeslot</label>
                    <select
                      name="timeslot"
                      value={formData.timeslot}
                      onChange={handleChange}
                      required
                      disabled={!formData.class_type}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:opacity-50 cursor-pointer"
                    >
                      <option value="">Select Timeslot</option>
                      {getTimeslotOptions(formData.class_type).map(slot => (
                        <option key={slot} value={slot}>{slot}</option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Agreed Monthly Fee (PKR)</label>
                    <input
                      type="number"
                      name="agreed_monthly_fee"
                      value={formData.agreed_monthly_fee}
                      onChange={handleChange}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsEditing(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-all shadow-md shadow-blue-500/20 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? "Saving..." : "Update Student"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW STUDENT DETAILS MODAL */}
      {viewingStudent && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setViewingStudent(null); }}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-200"
        >
          <div 
            className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-2xl w-full flex flex-col max-h-[90dvh] overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-blue-100 text-blue-700 border border-blue-200">
                  {viewingStudent.student_id}
                </span>
                <span className="text-xs font-semibold text-slate-500">Student Profile Dossier</span>
              </div>

              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  (!viewingStudent.status || viewingStudent.status === 'active')
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}>
                  {(!viewingStudent.status || viewingStudent.status === 'active') ? 'Active' : 'Inactive'}
                </span>
                <button
                  onClick={() => setViewingStudent(null)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
                  title="Close Dialog"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar">
              {/* PROMINENT STUDENT IDENTITY & PHOTO HERO CARD */}
              <div className="bg-gradient-to-br from-slate-50 via-blue-50/20 to-slate-50 border border-slate-200/80 rounded-2xl p-5 shadow-xs">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                  {/* Student Photo Showcase (Large & Highly Visible) */}
                  <div className="flex flex-col items-center shrink-0">
                    <div className="relative group">
                      {viewingStudent.profile_image ? (
                        <div 
                          onClick={() => setEnlargedPhoto(viewingStudent.profile_image)}
                          className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden border-3 border-white shadow-lg shadow-blue-500/10 cursor-pointer relative group transition-transform hover:scale-[1.02]"
                          title="Click to view full size photo"
                        >
                          <img
                            src={viewingStudent.profile_image}
                            alt={viewingStudent.name}
                            className="w-full h-full object-cover"
                          />
                          {/* Hover Overlay with Zoom Icon */}
                          <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white gap-1 text-xs font-semibold backdrop-blur-2xs">
                            <ZoomIn size={18} />
                            <span>Enlarge</span>
                          </div>
                        </div>
                      ) : (
                        <div className={`w-28 h-28 sm:w-32 sm:h-32 rounded-2xl flex flex-col items-center justify-center text-white shadow-lg ${
                          viewingStudent.gender === 'Female'
                            ? 'bg-gradient-to-br from-pink-500 to-rose-600'
                            : 'bg-gradient-to-br from-blue-500 to-indigo-600'
                        }`}>
                          <span className="font-bold text-4xl">
                            {viewingStudent.name ? viewingStudent.name.charAt(0).toUpperCase() : 'S'}
                          </span>
                          <span className="text-[10px] opacity-80 mt-1 font-medium">No Photo</span>
                        </div>
                      )}

                      {/* Floating Camera Button on Photo */}
                      {isAdmin && (
                        <label
                          className="absolute -bottom-2 -right-2 p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-md border-2 border-white cursor-pointer transition-all hover:scale-110"
                          title={viewingStudent.profile_image ? "Change & crop profile photo" : "Upload & crop profile photo"}
                        >
                          <Camera size={15} />
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleSelectImageToCrop(e, viewingStudent.id)}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>

                    {/* Photo Action Controls under Photo */}
                    {isAdmin && (
                      <div className="flex items-center gap-2 mt-3">
                        {viewingStudent.profile_image ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setCropModalData({ isOpen: true, imageSrc: viewingStudent.profile_image, target: viewingStudent.id })}
                              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer"
                              title="Re-crop student photo into square"
                            >
                              <Crop size={12} />
                              <span>Crop</span>
                            </button>
                            <span className="text-slate-300">•</span>
                            <button
                              type="button"
                              onClick={() => handleDirectPhotoRemove(viewingStudent.id)}
                              className="inline-flex items-center gap-1 text-xs text-rose-500 hover:text-rose-700 hover:bg-rose-50 px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer"
                              title="Remove photo"
                            >
                              <Trash2 size={12} />
                              <span>Remove</span>
                            </button>
                          </>
                        ) : (
                          <label
                            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer border border-blue-200"
                          >
                            <Upload size={12} />
                            <span>Upload Photo</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleSelectImageToCrop(e, viewingStudent.id)}
                              className="hidden"
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Student Key Information Beside the Photo */}
                  <div className="flex-1 text-center sm:text-left min-w-0">
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight">
                      {viewingStudent.name}
                    </h2>
                    
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                        {viewingStudent.student_id}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                        {viewingStudent.gender || 'Gender: N/A'}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                        {viewingStudent.laptop_status || 'Laptop: N/A'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 mt-4 pt-3 border-t border-slate-200/60 text-xs">
                      <div className="bg-white/80 p-2.5 rounded-xl border border-slate-200/60">
                        <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">Admission Date</span>
                        <span className="font-semibold text-slate-800">{formatDate(viewingStudent.createdAt)}</span>
                      </div>
                      <div className="bg-white/80 p-2.5 rounded-xl border border-slate-200/60">
                        <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">Admission Fee</span>
                        <span className="font-bold text-slate-900">PKR {Number(viewingStudent.admission_fee || 0).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Contact Card */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Primary Contact</p>
                    <p className="text-sm font-bold font-mono text-slate-800 mt-0.5">{viewingStudent.contact || 'No phone recorded'}</p>
                  </div>
                  {viewingStudent.contact && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          const res = await syncStudentToGoogleContacts(viewingStudent);
                          if (res?.success) toast.success(`Synced ${viewingStudent.student_id} to phone contacts!`);
                          else toast.error(res?.message || 'Sync failed');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-sm"
                        title="Sync this contact to Google Contacts & Phonebook"
                      >
                        <Smartphone size={13} /> Sync to Phone
                      </button>
                      <button
                        onClick={() => {
                          const digits = viewingStudent.contact.replace(/[^0-9]/g, '');
                          const waPhone = digits.startsWith('0') ? '92' + digits.slice(1) : digits;
                          window.open(`https://wa.me/${waPhone}`, '_blank');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-sm"
                      >
                        <MessageSquare size={13} /> WhatsApp
                      </button>
                    </div>
                  )}
                </div>

                {viewingStudent.secondary_contact && (
                  <div className="pt-3 border-t border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Parent / Secondary Contact</p>
                      <p className="text-sm font-bold font-mono text-slate-800 mt-0.5">{viewingStudent.secondary_contact}</p>
                    </div>
                    <button
                      onClick={() => {
                        const digits = viewingStudent.secondary_contact.replace(/[^0-9]/g, '');
                        const waPhone = digits.startsWith('0') ? '92' + digits.slice(1) : digits;
                        window.open(`https://wa.me/${waPhone}`, '_blank');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      <MessageSquare size={13} /> WhatsApp Parent
                    </button>
                  </div>
                )}
              </div>

              {/* Enrolled Courses */}
              <div>
                <h4 className="font-bold text-slate-800 text-sm mb-3 flex items-center gap-2">
                  <GraduationCap size={16} className="text-blue-600" />
                  Enrolled Courses ({Object.keys(viewingStudent.enrolled_courses || {}).length})
                </h4>
                <div className="space-y-2.5">
                  {Object.entries(viewingStudent.enrolled_courses || {}).map(([cId, course]) => {
                    const isCourseActive = !course.course_status || course.course_status === 'active';
                    return (
                      <div key={cId} className="p-3.5 bg-white border border-slate-200 rounded-xl">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-slate-800 text-xs truncate mr-2">{course.course_name}</span>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            isCourseActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}>
                            {isCourseActive ? 'Active' : (course.course_status || 'Inactive')}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100">
                          <div>
                            <span className="text-slate-400 text-[11px] block">Timings:</span>
                            <span className="font-medium text-slate-700">{course.timeslot || 'Not Assigned'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px] block">Class Type:</span>
                            <span className="font-medium text-slate-700">{course.class_type || 'Regular'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px] block">Agreed Monthly Fee:</span>
                            <span className="font-bold text-slate-800">PKR {Number(course.agreed_monthly_fee || 0).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
              {isAdmin && (
                <button
                  onClick={() => {
                    const s = viewingStudent;
                    setViewingStudent(null);
                    startEdit(s);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
                >
                  <Edit2 size={13} /> Edit Profile
                </button>
              )}
              <div className="ml-auto">
                <button
                  onClick={() => setViewingStudent(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* PHONE & WHATSAPP CONTACT SYNC MODAL */}
      {showContactSyncModal && (
        <Suspense fallback={null}>
          <ContactSyncModal
            isOpen={showContactSyncModal}
            onClose={() => setShowContactSyncModal(false)}
            students={students}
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
            courses={courses}
            mode="computer"
          />
        </Suspense>
      )}

      {/* INTERACTIVE SQUARE IMAGE CROP MODAL */}
      {cropModalData.isOpen && (
        <Suspense fallback={null}>
          <ImageCropModal
            isOpen={cropModalData.isOpen}
            imageSrc={cropModalData.imageSrc}
            onClose={() => setCropModalData({ isOpen: false, imageSrc: '', target: null })}
            onCropComplete={handleCropComplete}
          />
        </Suspense>
      )}

      {/* FULL PHOTO LIGHTBOX PREVIEW */}
      {enlargedPhoto && (
        <div 
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[120] flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setEnlargedPhoto(null)}
        >
          <div 
            className="relative max-w-md w-full bg-slate-900 rounded-3xl p-3 shadow-2xl border border-white/10 flex flex-col items-center animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between pb-2 px-2 text-white/90">
              <span className="text-xs font-semibold">{viewingStudent?.name || 'Student Photo'}</span>
              <button
                onClick={() => setEnlargedPhoto(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors cursor-pointer"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={enlargedPhoto}
              alt="Enlarged Student Profile"
              className="w-full max-h-[70vh] object-contain rounded-2xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};


export default Students;
