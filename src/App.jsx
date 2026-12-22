import React, { useEffect, useMemo, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery, useConvexAuth } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  useSignInWithUsernamePassword,
  useSignUpWithUsernamePassword
} from "@convex-dev/auth/methods/username-password/react";
import { api } from "../convex/_generated/api";
import {
  LayoutDashboard, Users, CalendarCheck, Wallet, CalendarDays, FileSpreadsheet,
  Settings, Search, Bell, Download, Plus, Clock3, Menu, X, ChevronDown,
  CheckCircle2, AlertCircle, LogOut, RefreshCw, Cloud, WifiOff, Trash2,
  Pencil, Save, UserPlus, ClipboardList, FileText
} from "lucide-react";
import { createId } from "./storage";
import { advanceLedgerForMonth, availableAdvanceBalance } from "./advances";
import { calculatePayroll, unpaidDaysFromAttendance } from "./payroll";
import {
  attendanceDayTone,
  attendanceStatusLabel,
  getAttendanceDayStatus,
  getAttendanceCalendarMonth,
  getShiftAttendanceStatuses,
  matchesAttendanceFilter,
  shortAttendanceStatus
} from "./attendanceCalendar";

const restaurant = import.meta.env.VITE_RESTAURANT_NAME || "KATTE BY COURTYARD";
const attendanceStatusOptions = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "half_day", label: "Half Day" },
  { value: "paid_leave", label: "Paid Leave" },
  { value: "unpaid_leave", label: "Unpaid Leave" },
  { value: "weekly_off", label: "Weekly Off" },
  { value: "holiday", label: "Holiday" }
];
const menu = [
  ["Overview", LayoutDashboard], ["Employees", Users], ["Attendance", CalendarCheck],
  ["Leave", CalendarDays], ["Advances", Wallet], ["Payroll", Wallet], ["Reports & Excel", FileSpreadsheet]
];
const departments = [
  "Management", "Kitchen", "Service", "Housekeeping",
  "Accounts", "Human Resources", "Maintenance", "Marketing"
];
const designations = [
  "Restaurant Manager", "Head Chef", "Kitchen Helper", "Server", "Cashier", "HR Executive", "Accountant", "Digital Marketing "
];
const today = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);
const previousMonth = () => {
  const [year, month] = currentMonth().split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
};
const money = n => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(n || 0));
const initials = e => `${e.first_name?.[0] || ""}${e.last_name?.[0] || ""}`.toUpperCase();

export default function App() {
  const [page, setPage] = useState("Overview");
  const [employees, setEmployees] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [advanceRecoveries, setAdvanceRecoveries] = useState([]);
  const [historicalPayroll, setHistoricalPayroll] = useState([]);
  const [month, setMonth] = useState(currentMonth());
  const [historyMonthFilter, setHistoryMonthFilter] = useState("");
  const [recoveryDrafts, setRecoveryDrafts] = useState({});
  const [paymentMethodDrafts, setPaymentMethodDrafts] = useState({});
  const [date, setDate] = useState(today());
  const [attendanceDepartment, setAttendanceDepartment] = useState("");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState("");
  const [editing, setEditing] = useState(null);
  const [editingAdvance, setEditingAdvance] = useState(null);
  const [editingHistory, setEditingHistory] = useState(null);
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const { isLoading: authLoading, isAuthenticated } = useConvexAuth();
  const { signOut: authSignOut } = useAuthActions();
  const workspace = useQuery(api.hrms.getWorkspace, isAuthenticated ? {} : "skip");
  const saveEmployeeMutation = useMutation(api.hrms.saveEmployee);
  const saveAttendanceBatchMutation = useMutation(api.hrms.saveAttendanceBatch);
  const saveLeaveMutation = useMutation(api.hrms.saveLeave);
  const updateLeaveStatusMutation = useMutation(api.hrms.updateLeaveStatus);
  const saveAdvanceMutation = useMutation(api.hrms.saveAdvance);
  const saveAdvanceRecoveriesMutation = useMutation(api.hrms.saveAdvanceRecoveries);
  const savePayrollHistoryMutation = useMutation(api.hrms.savePayrollHistory);
  const setPayrollPaymentStatusMutation = useMutation(api.hrms.setPayrollPaymentStatus);
  const canReadPayrollPayments = workspace?.status === "ready" &&
    ["owner", "admin", "hr"].includes(workspace.profile.role);
  const payrollPaymentRows = useQuery(
    api.hrms.getPayrollPayments,
    canReadPayrollPayments ? { payroll_month: `${month}-01` } : "skip"
  );
  const payrollPaymentsByEmployee = useMemo(
    () => new Map((payrollPaymentRows || []).map(payment => [payment.employee_id, payment])),
    [payrollPaymentRows]
  );
  const cloudProfile = workspace?.status === "ready" ? workspace.profile : null;
  const branchName = workspace?.status === "ready" ? workspace.branchName : "";

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  useEffect(() => {
    if (workspace?.status !== "ready") return;
    setEmployees(workspace.employees);
    setAttendance(workspace.attendance);
    setLeaves(workspace.leaves);
    setAdvances(workspace.advances);
    setAdvanceRecoveries(workspace.advanceRecoveries);
    setHistoricalPayroll(workspace.historicalPayroll);
  }, [workspace]);

  async function signOut() {
    try {
      await authSignOut();
    } catch (error) {
      setNotice(`Could not sign out: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const attendanceToday = attendance.filter(a => a.work_date === date);
  const dailyAttendance = attendanceStats(attendanceToday, employees.length);
  const attendanceDepartmentOptions = [...new Set(employees.map(employee => employee.department?.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const dailyRegisterEmployees = employees.filter(employee => {
    if (!attendanceDepartment) return true;
    if (attendanceDepartment === "__unassigned__") return !employee.department?.trim();
    return employee.department?.trim() === attendanceDepartment;
  });
  const dailyRegisterEmployeeIds = new Set(dailyRegisterEmployees.map(employee => employee.id));
  const dailyRegisterAttendance = attendanceToday.filter(record => dailyRegisterEmployeeIds.has(record.employee_id));
  const dailyRegisterStats = attendanceStats(dailyRegisterAttendance, dailyRegisterEmployees.length);
  const filteredEmployees = employees.filter(e => `${e.employee_code} ${e.first_name} ${e.last_name || ""} ${e.department || ""} ${e.designation || ""}`.toLowerCase().includes(search.toLowerCase()));
  const [yearNum, monthNum] = month.split("-").map(Number);
  const monthStart = `${month}-01`;
  const advanceLedger = useMemo(() => advanceLedgerForMonth(advances, advanceRecoveries, month), [advances, advanceRecoveries, month]);
  const payroll = useMemo(() => employees.filter(e => e.status === "active").map(e => {
    const records = attendance.filter(a => a.employee_id === e.id && a.work_date?.startsWith(month));
    const unpaid = unpaidDaysFromAttendance(records);
    const payrollInput = { monthlyGross: Number(e.monthly_gross || 0), year: yearNum, monthZeroBased: monthNum - 1, unpaidDays: unpaid };
    const baseCalc = calculatePayroll(payrollInput);
    const advanceRecovery = Number(advanceRecoveries.find(recovery => recovery.employee_id === e.id && recovery.payroll_month === monthStart)?.amount || 0);
    const maxAdvanceRecovery = Math.min(availableAdvanceBalance(e.id, month, advances, advanceRecoveries), baseCalc.netPay);
    const employeeAdvances = advanceLedger.filter(advance => advance.employee_id === e.id);
    const advanceAmount = employeeAdvances.reduce((total, advance) => total + Number(advance.amount || 0), 0);
    const advanceOutstanding = employeeAdvances.reduce((total, advance) => total + Number(advance.balance || 0), 0);
    const calc = calculatePayroll({ ...payrollInput, advanceRecovery });
    return { ...e, ...calc, employee_name: `${e.first_name} ${e.last_name || ""}`.trim(), monthlyGross: Number(e.monthly_gross || 0), advanceAmount, advanceOutstanding, advanceRecovery, maxAdvanceRecovery, overtime: 0, bonus: 0, otherDeductions: 0, status: "Draft" };
  }), [employees, attendance, advanceRecoveries, advances, advanceLedger, month, monthStart, yearNum, monthNum]);
  const totalAdvances = advanceLedger.reduce((total, advance) => total + Number(advance.amount || 0), 0);
  const totalAdvanceRecovered = advanceLedger.reduce((total, advance) => total + Number(advance.recovered || 0), 0);
  const totalAdvanceBalance = advanceLedger.reduce((total, advance) => total + Number(advance.balance || 0), 0);
  const filteredPayrollHistory = useMemo(() => historicalPayroll
    .filter(record => !historyMonthFilter || record.payroll_month?.startsWith(historyMonthFilter))
    .slice()
    .sort((a, b) => b.payroll_month.localeCompare(a.payroll_month) || a.employee_name.localeCompare(b.employee_name)),
    [historicalPayroll, historyMonthFilter]);
  const isManager = cloudProfile?.role === "manager";
  const visibleMenu = isManager ? menu.filter(([label]) => ["Overview", "Employees", "Attendance", "Leave"].includes(label)) : menu;

  async function persist(table, payload) {
    if (!online) {
      setNotice("Connect to the internet before saving HR records.");
      return false;
    }

    setBusy(true);
    try {
      switch (table) {
        case "employees":
          await saveEmployeeMutation({ employee: payload });
          break;
        case "attendance_records":
          await saveAttendanceBatchMutation({ records: Array.isArray(payload) ? payload : [payload] });
          break;
        case "leave_records":
          await saveLeaveMutation({ leave: payload });
          break;
        case "employee_advances":
          await saveAdvanceMutation({ advance: payload });
          break;
        case "advance_repayments":
          await saveAdvanceRecoveriesMutation({ recoveries: Array.isArray(payload) ? payload : [payload] });
          break;
        case "payroll_history":
          await savePayrollHistoryMutation({ record: payload });
          break;
        case "payroll_payments":
          await setPayrollPaymentStatusMutation(payload);
          break;
        default:
          throw new Error(`Unsupported HR record type: ${table}`);
      }
      return true;
    } catch (error) {
      setNotice(`Save failed: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function saveEmployee(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const data = {
      id: editing?.id || createId(),
      employee_code: f.get("employee_code") || `EMP${String(employees.length + 1).padStart(3, "0")}`,
      first_name: f.get("first_name"), last_name: f.get("last_name"), phone: f.get("phone"),
      email: f.get("email"), department: f.get("department"), designation: f.get("designation"),
      date_of_joining: f.get("date_of_joining"), status: f.get("status"),
      monthly_gross: Number(f.get("monthly_gross") || 0)
    };
    if (!await persist("employees", data)) return;
    setEmployees(old => editing ? old.map(x => x.id === editing.id ? data : x) : [...old, data]);
    setModal(""); setEditing(null);
    setNotice(editing ? "Employee changes saved." : "Employee added.");
  }
  async function saveAttendance(entries, workDate, employeeIds) {
    const employeeScope = new Set(employeeIds);
    const markedEmployees = employees.filter(employee => employeeScope.has(employee.id) && entries[employee.id]?.status);
    const records = markedEmployees.map(employee => {
      const existing = attendance.find(item => item.employee_id === employee.id && item.work_date === workDate);
      const entry = entries[employee.id];
      return {
        id: existing?.id || createId(), employee_id: employee.id, employee_code: employee.employee_code,
        employee_name: `${employee.first_name} ${employee.last_name || ""}`.trim(),
        work_date: workDate, status: entry.status, morning_status: null, evening_status: null,
        check_in: entry.check_in || null, check_out: entry.check_out || null,
        evening_check_in: null, evening_check_out: null,
        notes: entry.notes || ""
      };
    });
    if (!await persist("attendance_records", records)) return;
    const updatedKeys = new Set(records.map(record => `${record.employee_id}:${record.work_date}`));
    setAttendance(old => [...old.filter(item => !updatedKeys.has(`${item.employee_id}:${item.work_date}`)), ...records]);
    setDate(workDate); setModal(""); setNotice(`Daily attendance saved for ${records.length} employees.`);
  }
  async function setPayrollPayment(employee, status, paymentMethod = null) {
    const existingPayment = payrollPaymentsByEmployee.get(employee.id);
    if (status === "paid" && paymentMethod !== "cash" && paymentMethod !== "online") {
      setNotice("Select Cash or Online before marking payroll paid.");
      return;
    }
    const paymentDate = status === "paid"
      ? existingPayment?.status === "paid" ? existingPayment.payment_date || today() : today()
      : null;
    if (!await persist("payroll_payments", {
      employee_id: employee.id,
      employee_code: employee.employee_code,
      employee_name: `${employee.first_name} ${employee.last_name || ""}`.trim(),
      payroll_month: `${month}-01`,
      status,
      payment_date: paymentDate,
      payment_method: status === "paid" ? paymentMethod : null
    })) return;
    setPaymentMethodDrafts(current => {
      const next = { ...current };
      delete next[`${month}:${employee.id}`];
      return next;
    });
    const methodLabel = paymentMethod === "cash" ? "Cash" : paymentMethod === "online" ? "Online" : "";
    setNotice(status === "paid"
      ? existingPayment?.status === "paid"
        ? `${employee.first_name} ${employee.last_name || ""}'s payment method updated to ${methodLabel}.`
        : `${employee.first_name} ${employee.last_name || ""} marked paid by ${methodLabel} for ${month}.`
      : `${employee.first_name} ${employee.last_name || ""} marked unpaid for ${month}.`);
  }
  async function saveLeave(e) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    const employee = employees.find(x => x.id === f.get("employee_id"));
    if (!employee) {
      setNotice("Select a valid employee before recording leave.");
      return;
    }
    const data = {
      id: createId(), employee_id: employee.id, employee_code: employee.employee_code,
      employee_name: `${employee.first_name} ${employee.last_name || ""}`.trim(), leave_type: f.get("leave_type"),
      start_date: f.get("start_date"), end_date: f.get("end_date"), day_count: Number(f.get("day_count")),
      paid: f.get("paid") === "true", status: "pending", reason: f.get("reason") || ""
    };
    if (!await persist("leave_records", data)) return;
    setLeaves(old => [data, ...old]); setModal(""); setNotice("Leave request recorded.");
  }
  async function saveAdvance(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = Number(f.get("amount"));
    const lockEmployeeAndDate = Boolean(editingAdvance?.lockEmployeeAndDate);
    const recoveredAmount = Number(editingAdvance?.recovered || 0);
    const employeeId = lockEmployeeAndDate ? editingAdvance.employee_id : f.get("employee_id");
    const employee = employees.find(item => item.id === employeeId);
    if (editingAdvance && amount < recoveredAmount) {
      setNotice(`Advance amount cannot be lower than the ${money(recoveredAmount)} already recovered.`);
      return;
    }
    if (!employee || !Number.isFinite(amount) || amount < 0 || (!editingAdvance && amount === 0)) {
      setNotice(editingAdvance
        ? "Select an employee and enter an advance amount of zero or more."
        : "Select an employee and enter an advance amount greater than zero.");
      return;
    }
    const data = {
      id: editingAdvance?.id || createId(), employee_id: employee.id, employee_code: employee.employee_code,
      employee_name: `${employee.first_name} ${employee.last_name || ""}`.trim(),
      amount,
      issue_date: lockEmployeeAndDate ? editingAdvance.issue_date : f.get("issue_date"),
      notes: f.get("notes") || ""
    };
    if (!await persist("employee_advances", data)) return;
    setAdvances(old => editingAdvance
      ? old.map(advance => advance.id === editingAdvance.id ? data : advance)
      : [data, ...old]
    );
    setModal("");
    setEditingAdvance(null);
    setNotice(editingAdvance
      ? `Advance updated for ${data.employee_name}.`
      : `Advance of ${money(amount)} recorded for ${data.employee_name}.`);
  }
  function editAdvance(advance) {
    const latestRecoveryMonth = advanceRecoveries.reduce((latest, recovery) =>
      recovery.payroll_month.slice(0, 7) > latest ? recovery.payroll_month.slice(0, 7) : latest,
    currentMonth());
    const fullLedgerRecord = advanceLedgerForMonth(advances, advanceRecoveries, latestRecoveryMonth)
      .find(record => record.id === advance.id);
    const hasRecoveryHistory = advanceRecoveries.some(recovery => recovery.employee_id === advance.employee_id);
    setEditingAdvance({
      ...advance,
      recovered: fullLedgerRecord?.recovered || 0,
      lockEmployeeAndDate: hasRecoveryHistory
    });
    setModal("advance");
  }
  async function saveAdvanceRecoveries() {
    const changed = [];
    for (const employee of payroll) {
      if (!Object.prototype.hasOwnProperty.call(recoveryDrafts, employee.id)) continue;
      const existing = advanceRecoveries.find(recovery => recovery.employee_id === employee.id && recovery.payroll_month === monthStart);
      const amount = Number(recoveryDrafts[employee.id] || 0);
      if (!Number.isFinite(amount) || amount < 0) {
        setNotice(`Enter a valid recovery amount for ${employee.first_name} ${employee.last_name || ""}.`);
        return;
      }
      if (amount > employee.maxAdvanceRecovery) {
        setNotice(`Recovery for ${employee.first_name} ${employee.last_name || ""} cannot exceed ${money(employee.maxAdvanceRecovery)} for ${month}.`);
        return;
      }
      if (amount === 0 && !existing) continue;
      if (existing && Number(existing.amount) === amount) continue;
      changed.push({
        id: existing?.id || createId(), employee_id: employee.id, employee_code: employee.employee_code,
        employee_name: `${employee.first_name} ${employee.last_name || ""}`.trim(),
        payroll_month: monthStart, amount
      });
    }
    if (!changed.length) {
      setRecoveryDrafts({});
      setNotice("There are no advance recovery changes to save.");
      return;
    }
    if (!await persist("advance_repayments", changed)) return;
    setAdvanceRecoveries(old => [
      ...old.filter(recovery => !changed.some(item => item.employee_id === recovery.employee_id && item.payroll_month === recovery.payroll_month)),
      ...changed
    ]);
    setRecoveryDrafts({});
    setNotice(`Advance recoveries for ${month} saved and included in the payroll preview.`);
  }
  async function updateLeave(id, status) {
    const item = leaves.find(x => x.id === id); if (!item) return;
    if (!online) {
      setNotice("Connect to the internet before updating leave status.");
      return;
    }
    setBusy(true);
    try {
      await updateLeaveStatusMutation({ id, status });
      setLeaves(old => old.map(x => x.id === id ? { ...x, status } : x));
    } catch (error) {
      setNotice(`Leave update failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }
  async function saveHistoricalPayroll(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const employee = employees.find(item => item.id === f.get("employee_id"));
    const payrollMonth = f.get("payroll_month");
    if (!employee || !payrollMonth || payrollMonth >= currentMonth()) {
      setNotice("Select an employee and a payroll month before the current month.");
      return;
    }
    const amountFields = ["gross_earnings", "lop_deduction", "advance_recovery", "other_deductions", "net_pay"];
    const amounts = Object.fromEntries(amountFields.map(field => [field, Number(f.get(field))]));
    if (amountFields.some(field => !Number.isFinite(amounts[field]) || amounts[field] < 0)) {
      setNotice("Enter valid non-negative amounts for all historical payroll fields.");
      return;
    }
    const duplicate = historicalPayroll.find(record =>
      record.employee_id === employee.id && record.payroll_month === `${payrollMonth}-01` && record.id !== editingHistory?.id
    );
    if (duplicate) {
      setNotice("A payroll history record already exists for this employee and month. Edit that record instead.");
      return;
    }
    const data = {
      id: editingHistory?.id || createId(), employee_id: employee.id, employee_code: employee.employee_code,
      employee_name: `${employee.first_name} ${employee.last_name || ""}`.trim(),
      payroll_month: `${payrollMonth}-01`, ...amounts,
      payment_date: f.get("payment_date") || null, notes: f.get("notes") || ""
    };
    if (!await persist("payroll_history", data)) return;
    setHistoricalPayroll(old => editingHistory
      ? old.map(record => record.id === editingHistory.id ? data : record)
      : [data, ...old]
    );
    setModal("");
    setEditingHistory(null);
    setNotice(`Past payroll for ${data.employee_name} (${payrollMonth}) saved as entered.`);
  }
  async function downloadExcel() {
    if (!canReadPayrollPayments) {
      setNotice("Payroll payment status is not available for this account.");
      return;
    }
    if (payrollPaymentRows === undefined) {
      setNotice("Payroll payment statuses are still loading. Please try exporting again.");
      return;
    }
    try {
      const { exportWorkbook } = await import("./export.js");
      exportWorkbook({ employees, attendance, leaves, advances, advanceRecoveries, historicalPayroll, payroll, payrollPayments: payrollPaymentRows, month });
      setNotice("Excel workbook downloaded.");
    } catch (error) {
      setNotice(`Excel export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  function changePayrollMonth(value) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
    setMonth(value);
    setRecoveryDrafts({});
  }
  if (authLoading) return <div className="loading">Loading HRMS…</div>;
  if (!isAuthenticated) return <Login restaurant={restaurant} />;
  if (workspace === undefined) return <div className="loading">Loading your branch data…</div>;
  if (!workspace || workspace.status === "pending") return <AccountPending signOut={signOut} />;
  if (workspace.status === "employee") return <div className="loading">
    <div><h2>Employee access is not enabled yet</h2><p>Your login is not linked to an employee record. Ask your administrator to configure employee self-service before using this account.</p>
      <button className="btn secondary" onClick={signOut}>Sign out</button>
    </div>
  </div>;

  return <div className="shell">
    <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
      <div className="brand"><img className="brand-logo" src="/katte-logo.png" alt="Katte by Courtyard logo" /><div><b>{restaurant.toUpperCase()}</b><small>PEOPLE MANAGEMENT</small></div><button className="mobile-close" onClick={() => setMobileNav(false)}><X /></button></div>
      <details className="branch-dropdown">
        <summary className="branch"><span className="live-dot" /><div><b>{branchName}</b><small>{cloudProfile?.role} access</small></div><ChevronDown size={15} /></summary>
        <div className="branch-menu">
          <div><small>Current branch</small><b>{branchName}</b></div>
          <div><small>Access level</small><b>{cloudProfile?.role}</b></div>
          <p>Your account is assigned to this branch.</p>
        </div>
      </details>
      <div className="nav-caption">WORKSPACE</div>
      {visibleMenu.map(([label, Icon]) => <button key={label} className={`nav-item ${page === label ? "active" : ""}`} onClick={() => { setPage(label); setMobileNav(false); }}><Icon size={18} />{label}</button>)}
      <div className="side-bottom"><div className="connection"><span className={online ? "online" : "offline"} />{online ? "Connected to Convex" : "Offline — saving disabled"}<small>Live cloud data</small></div><button className="nav-item" onClick={signOut}><LogOut size={17} />Sign out</button><div className="profile"><div className="avatar">HR</div><div><b>{cloudProfile?.full_name}</b><small>{cloudProfile?.role}</small></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><button className="menu-btn" onClick={() => setMobileNav(true)}><Menu /></button><div className="breadcrumb">Workspace <span>/</span> <b>{page}</b></div><div className="top-right"><span className="mode"><span className={online ? "online" : "offline"} />{online ? "Convex cloud" : "Offline"}</span><button className="bell"><Bell size={18} /></button><div className="avatar">HR</div></div></header>
      <div className="content">
        <div className="page-head"><div><div className="eyebrow">RESTAURANT OPERATIONS / {page.toUpperCase()}</div><h1>{page === "Overview" ? "Workforce overview" : page}</h1><p>{page === "Overview" ? "Manage your people, attendance and payroll in one place." : `Manage ${page.toLowerCase()} records and workflows.`}</p></div><div className="head-actions">{!isManager && <button className="btn secondary" onClick={downloadExcel}><Download size={16} /> Excel export</button>}{page === "Employees" && !isManager && <button className="btn primary" onClick={() => { setEditing(null); setModal("employee"); }}><Plus size={16} /> Add employee</button>}{page === "Attendance" && <button className="btn primary" onClick={() => setModal("attendance")}><Plus size={16} /> Enter attendance</button>}{page === "Leave" && <button className="btn primary" onClick={() => setModal("leave")}><Plus size={16} /> Add leave</button>}{page === "Advances" && <button className="btn primary" onClick={() => { setEditingAdvance(null); setModal("advance"); }}><Plus size={16} /> Give advance</button>}</div></div>
        {notice && <div className="notice"><AlertCircle size={16} /><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}
        {page === "Attendance" && <AttendanceCalendar employees={employees} attendance={attendance} selectedDate={date} onSelectDate={setDate} />}
        {page === "Overview" && <><div className="stats">
          <Stat label="Active employees" value={employees.filter(e => e.status === "active").length} icon={Users} foot="Employee register" />
          <Stat label="Present today" value={dailyAttendance.present} icon={CalendarCheck} foot={`${date} attendance`} />
          <Stat label="Absent / unpaid" value={dailyAttendance.absent} icon={Clock3} foot={`${date} attendance`} />
          {!isManager && <Stat label="Monthly net payroll" value={money(payroll.reduce((s, p) => s + p.netPay, 0))} icon={Wallet} foot={month} />}
        </div>
          <div className="shift-dashboard-controls"><div><div className="eyebrow">ATTENDANCE SNAPSHOT</div><h2>Daily attendance</h2><p>One attendance status per employee per day.</p></div><label className="field">Work date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label></div>
          <div className="shift-dashboard-grid">
            <DailyAttendanceCard stats={dailyAttendance} onOpen={() => setPage("Attendance")} />
          </div>
          {!isManager && <section className="panel"><PanelHead title="Payroll preview" sub="Calendar-day salary calculation" /><div className="payroll-total">{money(payroll.reduce((s, p) => s + p.netPay, 0))}</div><p className="muted">Estimated net pay for {month}. Review approved attendance and deductions before approval.</p><button className="link-btn" onClick={() => setPage("Payroll")}>Review payroll →</button></section>}
          <section className="panel"><PanelHead title="Employee directory" sub="Recently added employee records" /><EmployeeTable rows={employees.slice(0, 5)} showSalary={!isManager} onEdit={isManager ? undefined : e => { setEditing(e); setModal("employee"); }} /></section></>}
        {page === "Employees" && <section className="panel"><PanelHead title="Employee master" sub={isManager ? "Employee directory" : "Employee profiles and monthly gross salary"} /><div className="table-tools"><div className="search"><Search size={16} /><input placeholder="Search name, ID, department…" value={search} onChange={e => setSearch(e.target.value)} /></div><span>{filteredEmployees.length} employees</span></div><EmployeeTable rows={filteredEmployees} showSalary={!isManager} onEdit={isManager ? undefined : e => { setEditing(e); setModal("employee"); }} /></section>}
        {page === "Attendance" && <section className="panel">
          <PanelHead title="Daily attendance register" sub="Record one attendance status per employee for the selected date." />
          <div className="table-tools">
            <label className="field">Work date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
            <label className="field">Department
              <select value={attendanceDepartment} onChange={e => setAttendanceDepartment(e.target.value)}>
                <option value="">All departments</option>
                {attendanceDepartmentOptions.map(department => <option value={department} key={department}>{department}</option>)}
                {employees.some(employee => !employee.department?.trim()) && <option value="__unassigned__">Unassigned</option>}
              </select>
            </label>
            <span>{dailyRegisterStats.recorded}/{dailyRegisterEmployees.length} employees marked</span>
          </div>
          <div className="table-wrap"><table>
            <thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>STATUS</th><th>CHECK-IN</th><th>CHECK-OUT</th><th>NOTES</th><th></th></tr></thead>
            <tbody>{dailyRegisterEmployees.map(employee => {
              const record = attendance.find(item => item.employee_id === employee.id && item.work_date === date);
              const status = getAttendanceDayStatus(record);
              return <tr key={employee.id}>
                <td><Person e={employee} /></td><td>{employee.department || "—"}</td>
                <td><span className={`pill ${status || "pending"}`}>{attendanceStatusLabel(status)}</span></td>
                <td>{record?.check_in || record?.morning_check_in || "—"}</td>
                <td>{record?.check_out || record?.evening_check_out || "—"}</td>
                <td>{record?.notes || "—"}</td>
                <td><button className="edit-btn" onClick={() => setModal("attendance")}>Edit</button></td>
              </tr>;
            })}</tbody>
          </table>{!dailyRegisterEmployees.length && <div className="empty">No employees found in this department.</div>}</div>
        </section>}
        {page === "Leave" && <section className="panel"><PanelHead title="Leave register" sub="Review paid and unpaid leave requests" /><div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>TYPE</th><th>DATES</th><th>DAYS</th><th>PAID</th><th>STATUS / ACTION</th></tr></thead><tbody>{leaves.map(l => <tr key={l.id}><td>{l.employee_name}</td><td>{l.leave_type}</td><td>{l.start_date} – {l.end_date}</td><td>{l.day_count}</td><td>{l.paid ? "Yes" : "No"}</td><td>{l.status === "pending" ? <div className="actions"><button className="tiny approve" onClick={() => updateLeave(l.id, "approved")}>Approve</button><button className="tiny reject" onClick={() => updateLeave(l.id, "rejected")}>Reject</button></div> : <span className={`pill ${l.status}`}>{l.status}</span>}</td></tr>)}</tbody></table>{!leaves.length && <div className="empty">No leave records yet.</div>}</div></section>}
        {page === "Advances" && <>
          <div className="table-tools advance-period"><label>Balance through <input type="month" value={month} onChange={e => changePayrollMonth(e.target.value)} /></label><button className="btn secondary" onClick={() => setPage("Payroll")}>Set payroll recovery →</button></div>
          <div className="stats advance-stats">
            <Stat label="Total advances" value={money(totalAdvances)} icon={Wallet} foot={`Issued through ${month}`} />
            <Stat label="Recovered" value={money(totalAdvanceRecovered)} icon={CheckCircle2} foot={`Payroll recoveries through ${month}`} />
            <Stat label="Outstanding" value={money(totalAdvanceBalance)} icon={ClipboardList} foot={`Balance through ${month}`} />
          </div>
          <section className="panel"><PanelHead title="Employee advance register" sub="Recoveries saved in Payroll reduce each employee's outstanding balance." /><div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>ISSUE DATE</th><th>ADVANCE</th><th>RECOVERED</th><th>OUTSTANDING</th><th>NOTES</th><th></th></tr></thead><tbody>{advanceLedger.map(advance => <tr key={advance.id}><td>{advance.employee_name}</td><td>{advance.issue_date}</td><td>{money(advance.amount)}</td><td>{money(advance.recovered)}</td><td><b>{money(advance.balance)}</b></td><td>{advance.notes || "—"}</td><td><button type="button" className="edit-btn" aria-label={`Edit advance for ${advance.employee_name} dated ${advance.issue_date}`} onClick={() => editAdvance(advance)}><Pencil size={14} /></button></td></tr>)}</tbody></table>{!advanceLedger.length && <div className="empty">No advances recorded through this month.</div>}</div></section>
        </>}
        {page === "Payroll" && <>
          <section className="panel payroll-controls">
            <div><label>PAYROLL MONTH</label><input type="month" value={month} onChange={e => changePayrollMonth(e.target.value)} /></div>
            <div className="formula-note"><CheckCircle2 size={16} /> Daily rate = monthly gross ÷ calendar days in month</div>
            <button className="btn secondary" onClick={saveAdvanceRecoveries}><Save size={15} /> Save recoveries</button>
            <button className="btn secondary" onClick={downloadExcel}><Download size={15} /> Export payroll</button>
          </section>
          <div className="stats"><Stat label="Gross earnings" value={money(payroll.reduce((s, p) => s + p.grossEarnings, 0))} icon={Wallet} foot="Before deductions" /><Stat label="LOP deductions" value={money(payroll.reduce((s, p) => s + p.lopDeduction, 0))} icon={ClipboardList} foot="Approved unpaid days only" /><Stat label="Net payable" value={money(payroll.reduce((s, p) => s + p.netPay, 0))} icon={CheckCircle2} foot="Draft calculation" /><Stat label="Employees" value={payroll.length} icon={Users} foot="Active employees" /></div>
          <section className="panel">
            <PanelHead title="Monthly payroll register" sub="Enter each employee's recovery and select Save recoveries to deduct it from this month's payroll preview." />
            <div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>MONTHLY GROSS</th><th>CALENDAR DAYS</th><th>UNPAID DAYS</th><th>LOP DEDUCTION</th><th>ADVANCE AMOUNT</th><th>ADVANCE RECOVERY</th><th>NET PAY</th><th>PAYMENT METHOD</th><th>PAYMENT STATUS</th><th>ACTION</th></tr></thead><tbody>{payroll.map(p => {
              const payment = payrollPaymentsByEmployee.get(p.id);
              const isPaid = payment?.status === "paid";
              const methodDraftKey = `${month}:${p.id}`;
              const selectedMethod = isPaid
                ? payment.payment_method || ""
                : paymentMethodDrafts[methodDraftKey] || "";
              return <tr key={p.id}><td><Person e={p} /></td><td>{money(p.monthlyGross)}</td><td>{p.calendarDays}</td><td>{p.unpaidDays}</td><td className="negative">{money(p.lopDeduction)}</td><td><div className="payroll-advance-amount"><b>{money(p.advanceAmount)}</b><small>Outstanding: {money(p.advanceOutstanding)}</small></div></td><td><label className="recovery-input"><input aria-label={`Advance recovery for ${p.first_name} ${p.last_name || ""}`} type="number" min="0" max={p.maxAdvanceRecovery} step=".01" value={Object.prototype.hasOwnProperty.call(recoveryDrafts, p.id) ? recoveryDrafts[p.id] : p.advanceRecovery} onChange={e => setRecoveryDrafts(old => ({ ...old, [p.id]: e.target.value }))} /><small>Maximum this month: {money(p.maxAdvanceRecovery)}</small>{p.advanceRecovery > p.maxAdvanceRecovery && <small className="negative">Saved amount exceeds current limit. Update and save.</small>}</label></td><td><b>{money(p.netPay)}</b></td><td><select aria-label={`Payment method for ${p.first_name} ${p.last_name || ""}`} value={selectedMethod} disabled={payrollPaymentRows === undefined || busy} onChange={e => {
                if (isPaid) {
                  void setPayrollPayment(p, "paid", e.target.value);
                } else {
                  setPaymentMethodDrafts(old => ({ ...old, [methodDraftKey]: e.target.value }));
                }
              }}>
                {(!isPaid || !payment.payment_method) && <option value="">Select method</option>}
                <option value="cash">Cash</option><option value="online">Online</option>
              </select></td><td><span className={`pill ${isPaid ? "approved" : "pending"}`}>{payrollPaymentRows === undefined ? "Loading" : isPaid ? `Paid ${payment.payment_date}` : "Unpaid"}</span></td><td><button type="button" className={`tiny ${isPaid ? "reject" : "approve"}`} disabled={payrollPaymentRows === undefined || busy || (!isPaid && !selectedMethod)} onClick={() => setPayrollPayment(p, isPaid ? "unpaid" : "paid", isPaid ? null : selectedMethod)}>{isPaid ? "Mark unpaid" : "Mark paid"}</button></td></tr>;
            })}</tbody></table></div>
            <div className="warning">Choose Cash or Online before marking an employee paid. The method and current date are recorded; no transfer is initiated. Payroll remains a draft preview and does not calculate statutory deductions or generate payslips.</div>
          </section>
          <section className="panel">
            <div className="history-panel-head">
              <div><h2>Past payroll history</h2><p>Store actual payroll figures for previous months.</p></div>
              <button className="btn primary" onClick={() => { setEditingHistory(null); setModal("historical-payroll"); }}><Plus size={15} /> Add past payroll</button>
            </div>
            <div className="table-tools history-filter"><label>Filter by month<input type="month" value={historyMonthFilter} onChange={e => setHistoryMonthFilter(e.target.value)} /></label><span>Historical figures are saved as entered, not recalculated.</span></div>
            <div className="table-wrap">
              <table><thead><tr><th>EMPLOYEE</th><th>PAYROLL MONTH</th><th>GROSS EARNINGS</th><th>LOP DEDUCTION</th><th>ADVANCE RECOVERY</th><th>OTHER DEDUCTIONS</th><th>NET PAY</th><th>PAYMENT DATE</th><th>NOTES</th><th></th></tr></thead>
                <tbody>{filteredPayrollHistory.map(record => <tr key={record.id}><td>{record.employee_name}</td><td>{record.payroll_month.slice(0, 7)}</td><td>{money(record.gross_earnings)}</td><td>{money(record.lop_deduction)}</td><td>{money(record.advance_recovery)}</td><td>{money(record.other_deductions)}</td><td><b>{money(record.net_pay)}</b></td><td>{record.payment_date || "—"}</td><td>{record.notes || "—"}</td><td><button className="edit-btn" aria-label={`Edit past payroll for ${record.employee_name} ${record.payroll_month.slice(0, 7)}`} onClick={() => { setEditingHistory(record); setModal("historical-payroll"); }}><Pencil size={14} /></button></td></tr>)}</tbody>
              </table>
              {!filteredPayrollHistory.length && <div className="empty">{historyMonthFilter ? "No history for the selected month." : "No past payroll records entered yet."}</div>}
            </div>
          </section>
        </>}
        {page === "Reports & Excel" && <section className="panel report-box"><div className="report-icon"><FileSpreadsheet size={30} /></div><h2>Excel reporting centre</h2><p>Download one workbook containing employee master, attendance, leave, advances, recoveries, past payroll history and the selected month's payroll preview.</p><input type="month" value={month} onChange={e => changePayrollMonth(e.target.value)} /><button className="btn primary" onClick={downloadExcel}><Download size={16} /> Download Excel workbook</button><small>Export is generated in your browser. For automated shared Excel synchronisation, configure cloud database and scheduled server-side exports.</small></section>}
      </div>
    </main>
    {modal === "historical-payroll" && <Modal title={editingHistory ? "Edit past payroll" : "Add past payroll"} close={() => { setModal(""); setEditingHistory(null); }}><form onSubmit={saveHistoricalPayroll} className="form-grid">
      <div className="warning history-warning">Enter the actual figures from the old payroll record. These values are stored as entered and do not recalculate the current payroll preview.</div>
      <Field label="Employee" required><select name="employee_id" required defaultValue={editingHistory?.employee_id || ""}><option value="" disabled>Select employee</option>{employees.map(employee => <option value={employee.id} key={employee.id}>{employee.employee_code} — {employee.first_name} {employee.last_name || ""}</option>)}</select></Field>
      <Field label="Payroll month" required><input name="payroll_month" type="month" required max={previousMonth()} defaultValue={editingHistory?.payroll_month?.slice(0, 7) || ""} /></Field>
      <Field label="Gross earnings (₹)" required><input name="gross_earnings" type="number" min="0" step=".01" required defaultValue={editingHistory?.gross_earnings ?? ""} /></Field>
      <Field label="LOP deduction (₹)" required><input name="lop_deduction" type="number" min="0" step=".01" required defaultValue={editingHistory?.lop_deduction ?? ""} /></Field>
      <Field label="Advance recovery (₹)" required><input name="advance_recovery" type="number" min="0" step=".01" required defaultValue={editingHistory?.advance_recovery ?? ""} /></Field>
      <Field label="Other deductions (₹)" required><input name="other_deductions" type="number" min="0" step=".01" required defaultValue={editingHistory?.other_deductions ?? ""} /></Field>
      <Field label="Actual net pay (₹)" required><input name="net_pay" type="number" min="0" step=".01" required defaultValue={editingHistory?.net_pay ?? ""} /></Field>
      <Field label="Payment date"><input name="payment_date" type="date" defaultValue={editingHistory?.payment_date || ""} /></Field>
      <Field label="Notes"><input name="notes" defaultValue={editingHistory?.notes || ""} placeholder="Optional" /></Field>
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={() => { setModal(""); setEditingHistory(null); }}>Cancel</button><button className="btn primary"><Save size={15} /> Save historical payroll</button></div>
    </form></Modal>}
    {modal === "advance" && <Modal title={editingAdvance ? "Edit employee advance" : "Give employee advance"} close={() => { setModal(""); setEditingAdvance(null); }}><form onSubmit={saveAdvance} className="form-grid">
      {employees.length ? <>
        <Field label="Employee" required><select name="employee_id" required defaultValue={editingAdvance?.employee_id || ""} disabled={editingAdvance?.lockEmployeeAndDate}><option value="" disabled>Select employee</option>{employees.map(employee => <option value={employee.id} key={employee.id}>{employee.employee_code} — {employee.first_name} {employee.last_name || ""}</option>)}</select></Field>
        <Field label="Advance amount (₹)" required><input name="amount" type="number" min={editingAdvance ? Number(editingAdvance.recovered || 0) : ".01"} step=".01" required defaultValue={editingAdvance?.amount ?? ""} /></Field>
        <Field label="Date given" required><input name="issue_date" type="date" required defaultValue={editingAdvance?.issue_date || today()} disabled={editingAdvance?.lockEmployeeAndDate} /></Field>
        <Field label="Notes"><input name="notes" placeholder="Optional reason or reference" defaultValue={editingAdvance?.notes || ""} /></Field>
        {editingAdvance?.lockEmployeeAndDate && <p className="attendance-save-hint">Payroll recovery history exists for this employee, so the employee and issue date are locked. The amount cannot be less than {money(editingAdvance.recovered)} already recovered.</p>}
        <div className="modal-actions"><button type="button" className="btn secondary" onClick={() => { setModal(""); setEditingAdvance(null); }}>Cancel</button><button className="btn primary"><Save size={15} /> {editingAdvance ? "Save changes" : "Save advance"}</button></div>
      </> : <><div className="empty">Add an employee before recording an advance.</div><div className="modal-actions"><button type="button" className="btn secondary" onClick={() => setModal("")}>Close</button></div></>}
    </form></Modal>}
    {modal === "employee" && <Modal title={editing ? "Edit employee" : "Add employee"} close={() => { setModal(""); setEditing(null); }}><form onSubmit={saveEmployee} className="form-grid">
      <Field label="Employee ID"><input name="employee_code" defaultValue={editing?.employee_code} placeholder="Auto-generated if blank" /></Field>
      <Field label="First name" required><input name="first_name" required defaultValue={editing?.first_name} /></Field>
      <Field label="Last name"><input name="last_name" defaultValue={editing?.last_name} /></Field>
      <Field label="Phone"><input name="phone" defaultValue={editing?.phone} /></Field>
      <Field label="Email"><input name="email" type="email" defaultValue={editing?.email} /></Field>
      <Field label="Department"><select name="department" defaultValue={editing?.department || ""}><option value="">Select department</option>{editing?.department && !departments.includes(editing.department) && <option value={editing.department}>{editing.department}</option>}{departments.map(option => <option value={option} key={option}>{option}</option>)}</select></Field>
      <Field label="Designation"><select name="designation" defaultValue={editing?.designation || ""}><option value="">Select designation</option>{editing?.designation && !designations.includes(editing.designation) && <option value={editing.designation}>{editing.designation}</option>}{designations.map(option => <option value={option} key={option}>{option}</option>)}</select></Field>
      <Field label="Joining date" required><input name="date_of_joining" type="date" required defaultValue={editing?.date_of_joining || today()} /></Field>
      <Field label="Monthly gross salary (₹)" required><input name="monthly_gross" type="number" min="0" step=".01" required defaultValue={editing?.monthly_gross} /></Field>
      <Field label="Employment status"><select name="status" defaultValue={editing?.status || "active"}><option value="active">Active</option><option value="inactive">Inactive</option><option value="terminated">Terminated</option></select></Field>
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={() => setModal("")}>Cancel</button><button className="btn primary"><Save size={15} /> Save employee</button></div>
    </form></Modal>}
    {modal === "attendance" && <Modal title="Enter attendance" className="attendance-modal" close={() => setModal("")}>
      <AttendanceForm employees={employees} attendance={attendance} date={date} initialDepartment={attendanceDepartment} onSave={saveAttendance} onCancel={() => setModal("")} />
    </Modal>}
    {modal === "leave" && <Modal title="Record leave" close={() => setModal("")}><form onSubmit={saveLeave} className="form-grid">
      <Field label="Employee" required><select name="employee_id" required>{employees.map(e => <option value={e.id} key={e.id}>{e.employee_code} — {e.first_name} {e.last_name}</option>)}</select></Field>
      <Field label="Leave type"><select name="leave_type"><option>Casual</option><option>Sick</option><option>Emergency</option><option>Other</option></select></Field>
      <Field label="Start date" required><input name="start_date" type="date" required /></Field>
      <Field label="End date" required><input name="end_date" type="date" required /></Field>
      <Field label="Number of leave days" required><input name="day_count" type="number" min=".5" step=".5" required /></Field>
      <Field label="Paid or unpaid"><select name="paid"><option value="true">Paid leave</option><option value="false">Unpaid leave</option></select></Field>
      <Field label="Reason"><input name="reason" /></Field>
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={() => setModal("")}>Cancel</button><button className="btn primary"><Save size={15} /> Save leave</button></div>
    </form></Modal>}
  </div>;
}

function Login({ restaurant }) {
  const { signIn, pending: signingIn } = useSignInWithUsernamePassword(api.auth);
  const { signUp, pending: signingUp } = useSignUpWithUsernamePassword(api.auth);
  const [mode, setMode] = useState("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const pending = signingIn || signingUp;

  async function submit(e) {
    e.preventDefault();
    setNotice("");
    try {
      const result = mode === "sign-up"
        ? await signUp({ username: email.trim().toLowerCase(), password })
        : await signIn({ username: email.trim().toLowerCase(), password });
      if (result.status === "complete") return;
      const authError = result.userError;
      if (authError.error === "USER_NOT_FOUND") setNotice("No account exists with that email.");
      else if (authError.error === "USERNAME_TAKEN") setNotice("An account already uses that email.");
      else if (authError.error === "INVALID_CREDENTIALS") setNotice("The email or password is incorrect.");
      else if (authError.error === "PASSWORD_TOO_SHORT") setNotice(`Password must be at least ${authError.minimumLength} characters.`);
      else if (authError.error === "PASSWORD_TOO_LONG") setNotice(`Password must be at most ${authError.maximumLength} characters.`);
      else if (authError.error === "PASSWORD_TOO_COMMON") setNotice("Choose a less common password.");
      else if (authError.error === "RATE_LIMITED") setNotice("Too many attempts. Wait a little and try again.");
      else setNotice("Authentication failed. Check your details and try again.");
    } catch (error) {
      setNotice(`Authentication failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return <div className="login-page"><form className="login-card" onSubmit={submit}>
    <img className="brand-logo big" src="/katte-logo.png" alt="Katte by Courtyard logo" /><div className="eyebrow">RESTAURANT HRMS</div><h1>{restaurant}</h1>
    <p>{mode === "sign-up" ? "Create a Convex account. An administrator must assign your branch and role." : "Sign in to your HR management workspace."}</p>
    {notice && <div className="warning" role="alert">{notice}</div>}
    <label>Email address<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} disabled={pending} /></label>
    <label>Password<input type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} required value={password} onChange={e => setPassword(e.target.value)} disabled={pending} /></label>
    <button className="btn primary full" disabled={pending}>{pending ? "Please wait…" : mode === "sign-up" ? "Create account" : "Sign in"}</button>
    <button type="button" className="link-btn" disabled={pending} onClick={() => { setMode(mode === "sign-up" ? "sign-in" : "sign-up"); setNotice(""); }}>
      {mode === "sign-up" ? "Already have an account? Sign in" : "Need an account? Sign up"}
    </button>
  </form></div>;
}
function AccountPending({ signOut }) {
  return <div className="loading"><div><h2>Account awaiting setup</h2><p>Your account has no active branch and role yet. Ask the workspace owner to assign them in the Convex dashboard.</p><button className="btn secondary" onClick={signOut}>Sign out</button></div></div>;
}
function Stat({ label, value, icon: Icon, foot }) { return <div className="stat"><div className="stat-head"><span>{label}</span><i><Icon size={18} /></i></div><strong>{value}</strong><small>{foot}</small></div> }
function attendanceStats(records, employeeCount) {
  const statuses = records.map(getAttendanceDayStatus).filter(Boolean);
  const absent = statuses.filter(status => status === "absent" || status === "unpaid_leave").length;
  return {
    present: statuses.filter(status => status === "present").length,
    absent,
    other: statuses.length - absent - statuses.filter(status => status === "present").length,
    recorded: statuses.length,
    notEntered: Math.max(0, employeeCount - statuses.length)
  };
}
function AttendanceCalendar({ employees, attendance, selectedDate, onSelectDate }) {
  const [month, setMonth] = useState(currentMonth());
  const [view, setView] = useState("employee");
  const [employeeId, setEmployeeId] = useState("");
  const [historyEmployeeId, setHistoryEmployeeId] = useState("");
  const [attendanceFilter, setAttendanceFilter] = useState("all");
  const calendar = useMemo(() => getAttendanceCalendarMonth(month), [month]);
  const recordsByDay = useMemo(() => new Map(
    attendance
      .filter(record => record.work_date?.startsWith(`${month}-`))
      .map(record => [`${record.employee_id}:${record.work_date}`, record])
  ), [attendance, month]);
  const selectedEmployee = employees.find(employee => employee.id === employeeId) || employees[0];

  function recordFor(employee, day) {
    return recordsByDay.get(`${employee.id}:${day}`);
  }

  const visibleCalendarDays = selectedEmployee
    ? calendar.days.filter(day => matchesAttendanceFilter(
      getAttendanceDayStatus(recordFor(selectedEmployee, day)),
      attendanceFilter
    ))
    : [];
  const selectedCalendarDate = visibleCalendarDays.includes(selectedDate) ? selectedDate : "";
  const selectedDayStatus = selectedEmployee && selectedCalendarDate
    ? getAttendanceDayStatus(recordFor(selectedEmployee, selectedCalendarDate))
    : null;
  const monthlyAttendanceSummary = calendar.days.reduce((summary, day) => {
    const status = selectedEmployee
      ? getAttendanceDayStatus(recordFor(selectedEmployee, day))
      : "";
    summary.totalDays += 1;
    if (status === "present") summary.present += 1;
    else if (status === "absent") summary.absent += 1;
    else if (status === "half_day") summary.halfDay += 1;
    else if (status === "paid_leave" || status === "unpaid_leave") summary.onLeave += 1;
    else if (!status) summary.notEntered += 1;
    else summary.other += 1;
    return summary;
  }, { totalDays: 0, present: 0, absent: 0, halfDay: 0, onLeave: 0, other: 0, notEntered: 0 });

  function dayButton(day, status, className = "") {
    const statusLabel = attendanceStatusLabel(status);
    return <button
      type="button"
      className={className}
      title={`${day}: ${statusLabel}`}
      aria-label={`${day}: ${statusLabel}`}
      onClick={() => onSelectDate(day)}
    >{shortAttendanceStatus(status)}</button>;
  }

  return <section className="panel attendance-calendar-panel">
    <PanelHead title={view === "history" ? "Attendance history" : "Monthly attendance calendar"} sub={view === "history" ? "Browse all recorded attendance, newest first." : "Review each employee’s daily attendance or compare the whole team. Select a date to view the daily register below."} />
    <div className="attendance-calendar-toolbar">
      {view !== "history" && <label className="field">Month<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>}
      <div className="attendance-calendar-tabs" role="group" aria-label="Calendar view">
        <button type="button" className={`btn ${view === "employee" ? "primary" : "secondary"}`} aria-pressed={view === "employee"} onClick={() => setView("employee")}>By employee</button>
        <button type="button" className={`btn ${view === "team" ? "primary" : "secondary"}`} aria-pressed={view === "team"} onClick={() => setView("team")}>Whole team</button>
        <button type="button" className={`btn ${view === "history" ? "primary" : "secondary"}`} aria-pressed={view === "history"} onClick={() => setView("history")}>History</button>
      </div>
      {view === "employee" && <label className="field">Employee<select value={selectedEmployee?.id || ""} onChange={event => setEmployeeId(event.target.value)} disabled={!employees.length}><option value="">Select employee</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.employee_code} — {employee.first_name} {employee.last_name || ""}</option>)}</select></label>}
      {view === "history" && <label className="field">Employee<select value={historyEmployeeId} onChange={event => setHistoryEmployeeId(event.target.value)}><option value="">All employees</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.employee_code} — {employee.first_name} {employee.last_name || ""}</option>)}</select></label>}
    </div>
    {view === "history" ? <AttendanceHistory employees={employees} employeeId={historyEmployeeId} /> : !employees.length ? <div className="empty">Add employees to view attendance calendars.</div> : view === "employee" ? <>
      <div className="attendance-day-list">
        <label className="field">Day
          <select value={selectedCalendarDate} onChange={event => onSelectDate(event.target.value)}>
            <option value="" disabled>{visibleCalendarDays.length ? "Select a day" : "No days match this status"}</option>
            {visibleCalendarDays.map(day => <option key={day} value={day}>{day}</option>)}
          </select>
        </label>
        <label className="field">Attendance
          <select value={attendanceFilter} onChange={event => setAttendanceFilter(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="present">Present</option>
            <option value="absent">Absent</option>
            <option value="half_day">Half day</option>
            <option value="paid_leave">Paid leave</option>
            <option value="unpaid_leave">Unpaid leave</option>
            <option value="weekly_off">Weekly off</option>
            <option value="holiday">Holiday</option>
            <option value="not_entered">Not entered</option>
          </select>
        </label>
        {selectedDayStatus !== null && <div className="attendance-day-summary" aria-live="polite">
          <strong>{selectedCalendarDate}</strong>
          <span>Status: {attendanceStatusLabel(selectedDayStatus)}</span>
        </div>}
      </div>
      {selectedEmployee && <div className="attendance-month-summary" aria-label={`${selectedEmployee.first_name} monthly attendance summary`}>
        <div><small>Total days</small><b>{monthlyAttendanceSummary.totalDays}</b></div>
        <div><small>Present</small><b>{monthlyAttendanceSummary.present}</b></div>
        <div><small>Absent</small><b>{monthlyAttendanceSummary.absent}</b></div>
        <div><small>Half day</small><b>{monthlyAttendanceSummary.halfDay}</b></div>
        <div><small>On leave</small><b>{monthlyAttendanceSummary.onLeave}</b></div>
        <div><small>Other</small><b>{monthlyAttendanceSummary.other}</b></div>
        <div><small>Not entered</small><b>{monthlyAttendanceSummary.notEntered}</b></div>
      </div>}
      <p className="attendance-calendar-legend">Choose a day to view its attendance status. Selecting a day also opens it in the daily register below.</p>
    </> : <div className="table-wrap attendance-team-wrap">
      <table className="attendance-team-table">
        <thead><tr><th>EMPLOYEE</th>{calendar.days.map(day => <th key={day}><button type="button" onClick={() => onSelectDate(day)} aria-label={`View ${day} in daily register`}>{Number(day.slice(-2))}</button></th>)}</tr></thead>
        <tbody>{employees.map(employee => <tr key={employee.id}>
          <td><Person e={employee} /></td>
          {calendar.days.map(day => {
            const status = getAttendanceDayStatus(recordFor(employee, day));
            const tone = attendanceDayTone(status);
            return <td key={day}>{dayButton(day, status, `attendance-team-day tone-${tone} ${selectedDate === day ? "selected" : ""}`)}</td>;
          })}
        </tr>)}</tbody>
      </table>
      <p className="attendance-calendar-legend">Each cell shows one daily attendance status. Select any cell to open that date in the daily register.</p>
    </div>}
  </section>;
}
function AttendanceHistory({ employees, employeeId }) {
  const queryArgs = employeeId ? { employeeId } : {};
  const { results, status, loadMore } = usePaginatedQuery(
    api.hrms.getAttendanceHistory,
    queryArgs,
    { initialNumItems: 25 }
  );
  const employeesById = useMemo(() => new Map(employees.map(employee => [employee.id, employee])), [employees]);

  return <>
    {status === "LoadingFirstPage" ? <div className="empty">Loading attendance history…</div> : <>
      <div className="table-tools attendance-history-summary"><span>{results.length} attendance records loaded{status === "Exhausted" ? " — entire history shown" : ""}</span></div>
      <div className="table-wrap">
        <table className="attendance-history-table">
          <thead><tr><th>DATE</th><th>EMPLOYEE</th><th>STATUS</th><th>CHECK-IN</th><th>CHECK-OUT</th><th>LEGACY SHIFT DETAILS</th><th>NOTES</th></tr></thead>
          <tbody>{results.map(record => {
            const dayStatus = getAttendanceDayStatus(record);
            const shiftStatuses = getShiftAttendanceStatuses(record);
            const legacyDetails = record.morning_status || record.evening_status
              ? [
                shiftStatuses.morning && `Morning: ${attendanceStatusLabel(shiftStatuses.morning)}`,
                shiftStatuses.evening && `Evening: ${attendanceStatusLabel(shiftStatuses.evening)}${record.evening_check_in || record.evening_check_out ? ` (${record.evening_check_in || "—"}–${record.evening_check_out || "—"})` : ""}`
              ].filter(Boolean).join(" · ")
              : "";
            const employee = employeesById.get(record.employee_id);
            return <tr key={record.id}>
              <td>{record.work_date}</td>
              <td>{employee ? <Person e={employee} /> : <div className="person"><div className="avatar small">?</div><div><b>{record.employee_name || "Former employee"}</b><small>{record.employee_code}</small></div></div>}</td>
              <td><span className={`pill ${dayStatus || "pending"}`}>{attendanceStatusLabel(dayStatus)}</span></td>
              <td>{record.check_in || record.morning_check_in || "—"}</td>
              <td>{record.check_out || record.evening_check_out || "—"}</td>
              <td>{legacyDetails || "—"}</td>
              <td>{record.notes || "—"}</td>
            </tr>;
          })}</tbody>
        </table>
        {!results.length && <div className="empty">No attendance records found.</div>}
      </div>
      {status === "CanLoadMore" || status === "LoadingMore" ? <div className="attendance-history-more"><button className="btn secondary" disabled={status === "LoadingMore"} onClick={() => loadMore(25)}>{status === "LoadingMore" ? "Loading…" : "Load more"}</button></div> : null}
    </>}
  </>;
}
function DailyAttendanceCard({ stats, onOpen }) {
  return <section className="panel shift-dashboard-card">
    <div className="shift-dashboard-card-head"><div><h2>Attendance for the day</h2><p>One status for each employee.</p></div><CalendarCheck size={18} /></div>
    <div className="mini-stats shift-dashboard-stats">
      <div><b>{stats.present}</b><small>Present</small></div>
      <div><b>{stats.absent}</b><small>Absent / unpaid</small></div>
      <div><b>{stats.other}</b><small>Leave / other</small></div>
      <div><b>{stats.notEntered}</b><small>Not entered</small></div>
    </div>
    <button className="link-btn" onClick={onOpen}>Open attendance →</button>
  </section>;
}
function PanelHead({ title, sub }) { return <div className="panel-head"><div><h2>{title}</h2><p>{sub}</p></div></div> }
function Person({ e }) { return <div className="person"><div className="avatar small">{initials(e)}</div><div><b>{e.first_name} {e.last_name}</b><small>{e.employee_code}</small></div></div> }
function EmployeeTable({ rows, onEdit, showSalary = true }) { return <div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>DESIGNATION</th>{showSalary && <th>MONTHLY GROSS</th>}<th>STATUS</th>{onEdit && <th></th>}</tr></thead><tbody>{rows.map(e => <tr key={e.id}><td><Person e={e} /></td><td>{e.department}</td><td>{e.designation}</td>{showSalary && <td>{money(e.monthly_gross)}</td>}<td><span className={`pill ${e.status}`}>{e.status}</span></td>{onEdit && <td><button className="edit-btn" onClick={() => onEdit(e)}><Pencil size={14} /></button></td>}</tr>)}</tbody></table>{!rows.length && <div className="empty">No employee records found.</div>}</div> }
function Modal({ title, close, children, className = "" }) { return <div className="backdrop" onMouseDown={close}><div className={`modal ${className}`} onMouseDown={e => e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="close-btn" onClick={close}><X /></button></div>{children}</div></div> }
function AttendanceForm({ employees, attendance, date, initialDepartment, onSave, onCancel }) {
  const [workDate, setWorkDate] = useState(date);
  const [selectedDepartment, setSelectedDepartment] = useState(initialDepartment);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const departmentOptions = [...new Set(employees.map(employee => employee.department?.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const departmentEmployees = employees.filter(employee => {
    if (!selectedDepartment) return true;
    if (selectedDepartment === "__unassigned__") return !employee.department?.trim();
    return employee.department?.trim() === selectedDepartment;
  });
  const normalizedSearch = employeeSearch.trim().toLowerCase();
  const visibleEmployees = departmentEmployees.filter(employee =>
    !normalizedSearch ||
    `${employee.first_name} ${employee.last_name || ""} ${employee.employee_code || ""}`.toLowerCase().includes(normalizedSearch)
  );
  const buildEntries = selectedDate => Object.fromEntries(employees.map(employee => {
    const record = attendance.find(item => item.employee_id === employee.id && item.work_date === selectedDate);
    return [employee.id, {
      status: getAttendanceDayStatus(record),
      check_in: record?.check_in || record?.morning_check_in || record?.evening_check_in || "",
      check_out: record?.check_out || record?.evening_check_out || record?.morning_check_out || "",
      notes: record?.notes || ""
    }];
  }));
  const [entries, setEntries] = useState(() => buildEntries(date));
  const [error, setError] = useState("");
  function updateEntry(employeeId, field, value) {
    setEntries(current => ({ ...current, [employeeId]: { ...current[employeeId], [field]: value } }));
    setError("");
  }
  function markAllPresent() {
    setEntries(current => ({
      ...current,
      ...Object.fromEntries(visibleEmployees.map(employee => [
        employee.id,
        { ...current[employee.id], status: "present" }
      ]))
    }));
    setError("");
  }
  function saveDailyAttendance() {
    if (!workDate) { setError("Select a work date before saving attendance."); return; }
    const marked = departmentEmployees.filter(employee => entries[employee.id]?.status);
    if (!marked.length) { setError("Select a status for at least one employee before saving."); return; }
    setError("");
    onSave(entries, workDate, departmentEmployees.map(employee => employee.id));
  }
  const markedCount = departmentEmployees.filter(employee => entries[employee.id]?.status).length;
  const unmarkedCount = departmentEmployees.length - markedCount;
  const dailySummary = departmentEmployees.reduce((summary, employee) => {
    const status = entries[employee.id]?.status;
    summary.total += 1;
    if (status === "present") summary.present += 1;
    else if (status === "absent") summary.absent += 1;
    else if (status === "half_day") summary.halfDay += 1;
    else if (status === "paid_leave" || status === "unpaid_leave") summary.onLeave += 1;
    return summary;
  }, { total: 0, present: 0, absent: 0, halfDay: 0, onLeave: 0 });
  return <div>
    <div className="attendance-controls">
      <label className="field">Work date<input type="date" value={workDate} onChange={e => { setWorkDate(e.target.value); setEntries(buildEntries(e.target.value)); setError(""); }} /></label>
      <label className="field">Department
        <select value={selectedDepartment} onChange={event => setSelectedDepartment(event.target.value)}>
          <option value="">All departments</option>
          {departmentOptions.map(department => <option value={department} key={department}>{department}</option>)}
          {employees.some(employee => !employee.department?.trim()) && <option value="__unassigned__">Unassigned</option>}
        </select>
      </label>
      <label className="field attendance-search-field">Search employee
        <input type="search" value={employeeSearch} onChange={event => setEmployeeSearch(event.target.value)} placeholder="Name or employee ID" />
      </label>
      <p>Mark one daily status for each employee.</p>
    </div>
    {departmentEmployees.length ?
      <>
        <p className="attendance-save-hint">Showing {visibleEmployees.length} of {departmentEmployees.length} employees.</p>
        <div className="attendance-marking-progress" aria-live="polite">
          <span>Attendance marked <strong>{markedCount} / {dailySummary.total}</strong></span>
          <small>{unmarkedCount} not marked</small>
          <progress value={markedCount} max={dailySummary.total} aria-label={`${markedCount} of ${dailySummary.total} employees marked`} />
        </div>
        <div className="attendance-form-summary" aria-live="polite">
          <div><small>Total employees</small><b>{dailySummary.total}</b></div>
          <div><small>Present</small><b>{dailySummary.present}</b></div>
          <div><small>Absent</small><b>{dailySummary.absent}</b></div>
          <div><small>Half day</small><b>{dailySummary.halfDay}</b></div>
          <div><small>On leave</small><b>{dailySummary.onLeave}</b></div>
        </div>
        <div className="attendance-bulk-actions" aria-label="Bulk attendance actions">
          <button type="button" className="btn secondary" onClick={markAllPresent}>Mark all shown present</button>
        </div>
        <div className="attendance-entry-list" aria-label="Daily employee attendance">
          {visibleEmployees.length ? visibleEmployees.map(employee => {
            const entry = entries[employee.id] || {};
            return <article className="attendance-entry-row" key={employee.id}>
              <div className="attendance-entry-main">
                <div className="attendance-entry-employee">
                  <Person e={employee} />
                </div>
                <div className="attendance-status-choices" role="group" aria-label={`Attendance status for ${employee.first_name} ${employee.last_name || ""}`}>
                  <label className="attendance-status-toggle">
                    <input
                      type="checkbox"
                      aria-label={`Mark ${employee.first_name} ${employee.last_name || ""} present`}
                      checked={entry.status === "present"}
                      onChange={event => updateEntry(employee.id, "status", event.target.checked ? "present" : "")}
                    />
                    Present
                  </label>
                  <label className="attendance-status-toggle">
                    <input
                      type="checkbox"
                      aria-label={`Mark ${employee.first_name} ${employee.last_name || ""} absent`}
                      checked={entry.status === "absent"}
                      onChange={event => updateEntry(employee.id, "status", event.target.checked ? "absent" : "")}
                    />
                    Absent
                  </label>
                  <select
                    className="attendance-status-select"
                    aria-label={`Other attendance status for ${employee.first_name} ${employee.last_name || ""}`}
                    value={entry.status === "present" || entry.status === "absent" ? "" : entry.status || ""}
                    onChange={event => updateEntry(employee.id, "status", event.target.value)}
                  >
                    <option value="">Other status</option>
                    {attendanceStatusOptions.filter(option => option.value !== "present" && option.value !== "absent").map(option =>
                      <option key={option.value} value={option.value}>{option.label}</option>
                    )}
                  </select>
                </div>
              </div>
              <div className="attendance-entry-details">
                <label>Check-in<input type="time" aria-label={`Check-in for ${employee.first_name} ${employee.last_name || ""}`} value={entry.check_in || ""} onChange={event => updateEntry(employee.id, "check_in", event.target.value)} /></label>
                <label>Check-out<input type="time" aria-label={`Check-out for ${employee.first_name} ${employee.last_name || ""}`} value={entry.check_out || ""} onChange={event => updateEntry(employee.id, "check_out", event.target.value)} /></label>
                <label className="attendance-entry-notes">Notes<input type="text" aria-label={`Attendance notes for ${employee.first_name} ${employee.last_name || ""}`} placeholder="Optional" value={entry.notes || ""} onChange={event => updateEntry(employee.id, "notes", event.target.value)} /></label>
              </div>
            </article>;
          }) : <div className="empty">No employees match your search.</div>}
        </div>
        {error && <div className="warning" role="alert">{error}</div>}
        <p className="attendance-save-hint">Only employees with a selected status are saved. Unmarked employees remain unentered.</p>
        <div className="attendance-save-actions">
          <button type="button" className="btn primary" onClick={saveDailyAttendance}><Save size={15} /> Save daily attendance ({markedCount})</button>
        </div>
      </> : <div className="empty">{employees.length ? "No employees found in this department." : "Add employees before entering attendance."}</div>
    }
    <div className="modal-actions"><button type="button" className="btn secondary" onClick={onCancel}>Close</button></div>
  </div>;
}
function Field({ label, required, children }) { return <label className="field">{label}{required && " *"}{children}</label> }
