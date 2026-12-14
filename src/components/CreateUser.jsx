import React, { useState, lazy, Suspense } from 'react';
import { auth, db } from '../firebase.js';
import { useData } from '../contexts/DataContext';
import { createUserWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
import { ref, set, remove, update } from 'firebase/database';
import toast from 'react-hot-toast';
const ImageCropModal = lazy(() => import('./ImageCropModal'));
import { useModalClose } from '../hooks/useModalClose';
import {
  UserPlus,
  Users,
  Crown,
  BookOpen,
  Wallet,
  Key,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
  Mail,
  Lock,
  UserCheck,
  Phone,
  Camera
} from 'lucide-react';

const CreateUser = () => {
  const { users } = useData();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'teacher',
    phone: '',
    profile_image: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [cropModalData, setCropModalData] = useState({
    isOpen: false,
    imageSrc: '',
    target: null // 'form' or 'edit'
  });

  const [showEditModal, setShowEditModal] = useState(false);
  const [editFormData, setEditFormData] = useState(null);
  useModalClose(showEditModal && Boolean(editFormData), () => setShowEditModal(false));

  const roles = [
    { value: 'admin', label: 'Admin', icon: Crown, color: 'text-purple-600 bg-purple-50 border-purple-200' },
    { value: 'teacher', label: 'Teacher', icon: BookOpen, color: 'text-blue-600 bg-blue-50 border-blue-200' },
    { value: 'feescashier', label: 'Cashier', icon: Wallet, color: 'text-emerald-600 bg-emerald-50 border-emerald-200' }
  ];

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === "email" ? value.toLowerCase().trim() : value
    }));
  };

  const handleImageFileChange = (e, target = 'form') => {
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

  const handleCropComplete = (croppedBase64) => {
    if (croppedBase64) {
      if (cropModalData.target === 'form') {
        setFormData(prev => ({ ...prev, profile_image: croppedBase64 }));
        toast.success("Profile photo selected");
      } else if (cropModalData.target === 'edit') {
        setEditFormData(prev => ({ ...prev, profile_image: croppedBase64 }));
        toast.success("Profile photo updated");
      }
    }
    setCropModalData({ isOpen: false, imageSrc: '', target: null });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      );
      const user = userCredential.user;

      await set(ref(db, 'users/' + user.uid), {
        name: formData.name,
        email: formData.email,
        role: formData.role,
        phone: formData.phone || '',
        contact: formData.phone || '',
        profile_image: formData.profile_image || '',
        createdAt: new Date().toISOString(),
        uid: user.uid
      });

      toast.success(`User ${formData.name} created successfully!`);
      setFormData({ name: '', email: '', password: '', role: 'teacher', phone: '', profile_image: '' });

    } catch (err) {
      if (err.code === 'auth/email-already-in-use') toast.error("Email already exists.");
      else toast.error("Failed to create user. Check permissions.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (uid, name) => {
    if (window.confirm(`Are you sure you want to delete ${name}? Existing records associated with this user will not be affected.`)) {
      try {
        await remove(ref(db, `users/${uid}`));
        toast.success(`${name} has been deleted from the directory.`);
      } catch (err) {
        toast.error("Failed to delete user.");
      }
    }
  };

  const handleResetPassword = async (email) => {
    if (window.confirm(`Send a password reset email to ${email}?`)) {
      try {
        await sendPasswordResetEmail(auth, email);
        toast.success(`Password reset email sent to ${email}`);
      } catch (err) {
        toast.error("Failed to send reset email.");
      }
    }
  };

  const handleEditUser = (user) => {
    setEditFormData({
      uid: user.uid,
      name: user.name,
      role: user.role,
      email: user.email,
      phone: user.phone || user.contact || '',
      profile_image: user.profile_image || ''
    });
    setShowEditModal(true);
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    try {
      await update(ref(db, `users/${editFormData.uid}`), {
        name: editFormData.name,
        role: editFormData.role,
        phone: editFormData.phone || '',
        contact: editFormData.phone || '',
        profile_image: editFormData.profile_image || ''
      });
      toast.success("User profile updated successfully");
      setShowEditModal(false);
      setEditFormData(null);
    } catch (err) {
      toast.error("Failed to update user profile");
    }
  };

  return (
    <div className="space-y-6 font-sans animate-fade-in">
      {/* HEADER */}
      <header className="pb-2 border-b border-slate-200/80">
        <div className="flex items-center gap-2">
          <UserPlus className="text-blue-600" size={24} />
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">Staff & User Management</h1>
        </div>
        <p className="text-sm text-slate-500 mt-1 font-medium">Provision user credentials, configure system roles and manage login access</p>
      </header>

      {/* TWO COLUMN LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* REGISTER USER FORM (5 cols) */}
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-5">
          <h2 className="text-base font-bold text-slate-900 tracking-tight pb-3 border-b border-slate-100 flex items-center gap-2">
            <UserPlus size={18} className="text-blue-600" />
            <span>Register New User</span>
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Staff Profile Photo Picker */}
            <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="relative group shrink-0">
                <div className="w-14 h-14 rounded-2xl overflow-hidden bg-slate-200 border-2 border-dashed border-slate-300 flex items-center justify-center shadow-inner">
                  {formData.profile_image ? (
                    <img
                      src={formData.profile_image}
                      alt="Staff Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Users className="text-slate-400" size={24} />
                  )}
                </div>
                <label
                  htmlFor="user-image-input"
                  className="absolute -bottom-1 -right-1 p-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer active:scale-95 transition-all"
                  title="Upload Profile Photo"
                >
                  <Camera size={12} />
                </label>
                <input
                  type="file"
                  id="user-image-input"
                  accept="image/*"
                  onChange={(e) => handleImageFileChange(e, 'form')}
                  className="hidden"
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Staff Photo</span>
                  {formData.profile_image && (
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, profile_image: '' }))}
                      className="text-[10px] font-bold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Square cropped avatar, stored in Base64.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                Full Name *
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g. John Doe"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                Contact / Phone Number
              </label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="e.g. 0300-1234567"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="name@institute.com"
                  required
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                Temporary Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input
                  type="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="At least 6 characters"
                  required
                  minLength={6}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                Assign System Role
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {roles.map(r => {
                  const Icon = r.icon;
                  const isSelected = formData.role === r.value;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setFormData({ ...formData, role: r.value })}
                      className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      <Icon size={18} className={isSelected ? 'text-blue-600' : 'text-slate-400'} />
                      <span className="text-xs font-bold">{r.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <CheckCircle2 size={16} />
              <span>{isSubmitting ? "Provisioning..." : "Create User Account"}</span>
            </button>
          </form>
        </div>

        {/* ACTIVE USERS DIRECTORY (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between text-xs font-bold text-slate-600">
            <span>Registered Team Accounts ({users.length})</span>
            <span className="text-xs font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
              Active Directory
            </span>
          </div>

          <div className="p-4 space-y-2.5 max-h-[600px] overflow-y-auto">
            {users.length > 0 ? (
              users.map((user) => {
                let roleColor = "bg-blue-50 text-blue-700 border-blue-200";
                if (user.role === 'admin') roleColor = "bg-purple-50 text-purple-700 border-purple-200";
                if (user.role === 'feescashier') roleColor = "bg-emerald-50 text-emerald-700 border-emerald-200";

                return (
                  <div
                    key={user.uid}
                    className="p-3.5 rounded-xl border border-slate-100 bg-white hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-3 shadow-2xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {user.profile_image ? (
                        <img
                          src={user.profile_image}
                          alt={user.name}
                          className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0 shadow-2xs"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                          {user.name?.charAt(0) || 'U'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-bold text-slate-900 truncate">{user.name}</h4>
                          <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold border uppercase tracking-wider ${roleColor}`}>
                            {user.role}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono truncate">{user.email}</p>
                        {(user.phone || user.contact) && (
                          <div className="flex items-center gap-1 text-[11px] text-slate-600 font-mono mt-0.5">
                            <Phone size={10} className="text-slate-400" />
                            <a href={`tel:${user.phone || user.contact}`} className="hover:text-blue-600 hover:underline">
                              {user.phone || user.contact}
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleResetPassword(user.email)}
                        className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors"
                        title="Send Password Reset Email"
                      >
                        <Key size={14} />
                      </button>
                      <button
                        onClick={() => handleEditUser(user)}
                        className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors"
                        title="Edit User Role"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => handleDeleteUser(user.uid, user.name)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Delete User"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="p-12 text-center text-slate-400 text-xs">
                No user accounts found in the directory.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* EDIT USER MODAL */}
      {showEditModal && editFormData && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setShowEditModal(false); }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95"
          >
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 shrink-0 bg-slate-50/60">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Edit User Profile</h3>
              <button
                type="button"
                aria-label="Close Dialog"
                onClick={() => setShowEditModal(false)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:text-slate-700 hover:bg-slate-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateUser} className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4 flex-1">
              {/* Photo picker in edit modal */}
              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="relative group shrink-0">
                  <div className="w-14 h-14 rounded-2xl overflow-hidden bg-slate-200 border-2 border-dashed border-slate-300 flex items-center justify-center shadow-inner">
                    {editFormData.profile_image ? (
                      <img
                        src={editFormData.profile_image}
                        alt="Staff Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Users className="text-slate-400" size={24} />
                    )}
                  </div>
                  <label
                    htmlFor="edit-user-image-input"
                    className="absolute -bottom-1 -right-1 p-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer active:scale-95 transition-all"
                    title="Change Profile Photo"
                  >
                    <Camera size={12} />
                  </label>
                  <input
                    type="file"
                    id="edit-user-image-input"
                    accept="image/*"
                    onChange={(e) => handleImageFileChange(e, 'edit')}
                    className="hidden"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Staff Photo</span>
                    {editFormData.profile_image && (
                      <button
                        type="button"
                        onClick={() => setEditFormData(prev => ({ ...prev, profile_image: '' }))}
                        className="text-[10px] font-bold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Click camera to upload/crop a new photo.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Email (Read-Only)
                </label>
                <input
                  type="text"
                  value={editFormData.email}
                  disabled
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-xs font-mono text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Full Name
                </label>
                <input
                  type="text"
                  value={editFormData.name}
                  onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Contact / Phone Number
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                  <input
                    type="tel"
                    value={editFormData.phone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    placeholder="e.g. 0300-1234567"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Role
                </label>
                <select
                  value={editFormData.role}
                  onChange={(e) => setEditFormData({ ...editFormData, role: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold"
                >
                  <option value="admin">Administrator</option>
                  <option value="teacher">Teacher</option>
                  <option value="feescashier">Cashier</option>
                </select>
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CROP MODAL FOR USER / STAFF IMAGE */}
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
    </div>
  );
};

export default CreateUser;
