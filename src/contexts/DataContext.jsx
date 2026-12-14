import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { db } from '../firebase';
import { ref, onValue } from 'firebase/database';
import { useAuth } from './AuthContext';
import { getCachedNode, setCachedNode } from '../utils/localCache';

const DataContext = createContext(null);

const mapStudents = (data) => (data ? Object.keys(data).map(id => ({ id, ...data[id] })) : []);
const mapExpenses = (data) =>
  data
    ? Object.keys(data).map(id => {
        const exp = { id, ...data[id] };
        if (exp.courseName && typeof exp.courseName === 'object') {
          exp.courseName = exp.courseName.name || 'General Institute';
        }
        return exp;
      })
    : [];

export const DataProvider = ({ children }) => {
  const { currentUser } = useAuth();

  const [students, setStudents] = useState([]);
  const [studentsRaw, setStudentsRaw] = useState({});
  const [courses, setCourses] = useState([]);
  const [coursesRaw, setCoursesRaw] = useState({});
  const [feeTransactions, setFeeTransactions] = useState({});
  const [pendingFees, setPendingFees] = useState([]);
  const [pendingStudents, setPendingStudents] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [expensesRaw, setExpensesRaw] = useState({});
  const [recurringExpenses, setRecurringExpenses] = useState([]);
  const [staffSalary, setStaffSalary] = useState({});
  const [salariesList, setSalariesList] = useState([]);
  const [staffDirectory, setStaffDirectory] = useState([]);
  const [users, setUsers] = useState([]);
  const [certificates, setCertificates] = useState([]);
  const [coachingStudents, setCoachingStudents] = useState([]);
  const [coachingStudentsRaw, setCoachingStudentsRaw] = useState({});
  const [coachingFeeTransactions, setCoachingFeeTransactions] = useState({});

  const [activeInstitute, setActiveInstituteState] = useState(() => {
    try {
      return localStorage.getItem('techflex_active_institute') || 'computer';
    } catch {
      return 'computer';
    }
  });

  const setActiveInstitute = (institute) => {
    setActiveInstituteState(institute);
    try {
      localStorage.setItem('techflex_active_institute', institute);
    } catch {
      // Ignore
    }
  };

  const [loading, setLoading] = useState({
    students: true,
    courses: true,
    fees: true,
    pending: true,
    expenses: true,
    users: true,
    coachingStudents: true,
    coachingFees: true,
  });

  const userId = currentUser?.uid || null;
  const activeInstituteRef = useRef(activeInstitute);
  activeInstituteRef.current = activeInstitute;

  useEffect(() => {
    if (!userId) {
      setStudents([]);
      setStudentsRaw({});
      setCourses([]);
      setCoursesRaw({});
      setFeeTransactions({});
      setPendingFees([]);
      setPendingStudents([]);
      setExpenses([]);
      setExpensesRaw({});
      setRecurringExpenses([]);
      setStaffSalary({});
      setSalariesList([]);
      setStaffDirectory([]);
      setUsers([]);
      setCertificates([]);
      setCoachingStudents([]);
      setCoachingStudentsRaw({});
      setCoachingFeeTransactions({});
      setLoading({
        students: true,
        courses: true,
        fees: true,
        pending: true,
        expenses: true,
        users: true,
        coachingStudents: true,
        coachingFees: true,
      });
      return;
    }

    let cancelled = false;
    const unsubs = [];

    // Helper: Apply a node's data to state
    const applyNode = (nodeName, data) => {
      if (cancelled) return;
      switch (nodeName) {
        case 'students': {
          const safe = data || {};
          setStudentsRaw(safe);
          setStudents(mapStudents(data));
          setLoading(prev => (prev.students ? { ...prev, students: false } : prev));
          break;
        }
        case 'courses': {
          const safe = data || {};
          setCoursesRaw(safe);
          setCourses(data ? Object.keys(data).map(id => ({ id, ...data[id] })) : []);
          setLoading(prev => (prev.courses ? { ...prev, courses: false } : prev));
          break;
        }
        case 'fee_transactions': {
          setFeeTransactions(data || {});
          setLoading(prev => (prev.fees ? { ...prev, fees: false } : prev));
          break;
        }
        case 'pending_fee_approvals': {
          setPendingFees(data ? Object.keys(data).map(id => ({ id, ...data[id] })) : []);
          setLoading(prev => (prev.pending ? { ...prev, pending: false } : prev));
          break;
        }
        case 'pending_approvals': {
          setPendingStudents(data ? Object.keys(data).map(id => ({ id, ...data[id] })) : []);
          setLoading(prev => (prev.pendingStudents ? { ...prev, pendingStudents: false } : prev));
          break;
        }
        case 'expenses': {
          setExpensesRaw(data || {});
          setExpenses(mapExpenses(data));
          setLoading(prev => (prev.expenses ? { ...prev, expenses: false } : prev));
          break;
        }
        case 'recurring_expenses': {
          setRecurringExpenses(data ? Object.keys(data).map(id => ({ id, ...data[id] })) : []);
          break;
        }
        case 'staff_salary': {
          const safe = data || {};
          setStaffSalary(safe);
          setSalariesList(Object.keys(safe).map(id => ({ id, ...safe[id] })));
          setLoading(prev => (prev.salary ? { ...prev, salary: false } : prev));
          break;
        }
        case 'staff_directory': {
          setStaffDirectory(data ? Object.keys(data).map(id => ({ id, ...data[id] })) : []);
          break;
        }
        case 'users': {
          setUsers(data ? Object.values(data).reverse() : []);
          setLoading(prev => (prev.users ? { ...prev, users: false } : prev));
          break;
        }
        case 'generated_certificates': {
          setCertificates(data ? Object.keys(data).map(id => ({ id, ...data[id] })).reverse() : []);
          break;
        }
        case 'coaching_students': {
          setCoachingStudentsRaw(data || {});
          setCoachingStudents(data ? Object.keys(data).map(id => ({ id, ...data[id] })) : []);
          setLoading(prev => (prev.coachingStudents ? { ...prev, coachingStudents: false } : prev));
          break;
        }
        case 'coaching_fees': {
          setCoachingFeeTransactions(data || {});
          setLoading(prev => (prev.coachingFees ? { ...prev, coachingFees: false } : prev));
          break;
        }
        default:
          break;
      }
    };

    const subscribeNode = (nodeName) => {
      if (cancelled) return;
      const unsub = onValue(ref(db, nodeName), (snap) => {
        if (cancelled) return;
        const data = snap.val();
        applyNode(nodeName, data);
        setCachedNode(nodeName, data);
      });
      unsubs.push(unsub);
    };

    const allNodes = [
      'students',
      'courses',
      'fee_transactions',
      'pending_fee_approvals',
      'pending_approvals',
      'expenses',
      'recurring_expenses',
      'staff_salary',
      'staff_directory',
      'users',
      'generated_certificates',
      'coaching_students',
      'coaching_fees',
    ];

    // 1. Hydrate ALL nodes from IndexedDB immediately (~10-30ms) so UI renders instantaneously
    Promise.all(
      allNodes.map(async (node) => {
        const cached = await getCachedNode(node);
        if (cached !== null && !cancelled) {
          applyNode(node, cached);
        }
      })
    );

    // 2. Prioritize live Firebase RTDB sync by active institute so the critical viewport
    // isn't bandwidth-starved by the other ~1.5MB institute payload on slow mobile links
    const primaryInstitute = activeInstituteRef.current;
    const tier1Nodes = primaryInstitute === 'coaching'
      ? ['courses', 'users', 'coaching_students', 'coaching_fees', 'pending_fee_approvals', 'pending_approvals']
      : ['courses', 'users', 'students', 'fee_transactions', 'pending_fee_approvals', 'pending_approvals'];

    const tier2Nodes = allNodes.filter((n) => !tier1Nodes.includes(n));

    tier1Nodes.forEach(subscribeNode);

    // Attach Tier 2 listeners shortly after first paint so Analytics/BalanceSheet/Switching stay seamless
    const tier2Timer = setTimeout(() => {
      if (!cancelled) {
        tier2Nodes.forEach(subscribeNode);
      }
    }, 650);

    return () => {
      cancelled = true;
      clearTimeout(tier2Timer);
      unsubs.forEach((u) => {
        try {
          u();
        } catch {
          // Ignore
        }
      });
    };
  }, [userId]);

  const isInitialLoading = loading.students || loading.courses;

  const value = useMemo(() => ({
    students,
    studentsRaw,
    courses,
    coursesRaw,
    feeTransactions,
    pendingFees,
    pendingStudents,
    expenses,
    expensesRaw,
    recurringExpenses,
    staffSalary,
    salariesList,
    staffDirectory,
    users,
    certificates,
    coachingStudents,
    coachingStudentsRaw,
    coachingFeeTransactions,
    activeInstitute,
    setActiveInstitute,
    loading,
    isInitialLoading,
  }), [
    students,
    studentsRaw,
    courses,
    coursesRaw,
    feeTransactions,
    pendingFees,
    pendingStudents,
    expenses,
    expensesRaw,
    recurringExpenses,
    staffSalary,
    salariesList,
    staffDirectory,
    users,
    certificates,
    coachingStudents,
    coachingStudentsRaw,
    coachingFeeTransactions,
    activeInstitute,
    loading,
    isInitialLoading,
  ]);

  return (
    <DataContext.Provider value={value}>
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
