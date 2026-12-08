import {useEffect,useState} from 'react';
import api from '../../services/api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import TeachingIcon from '../../components/TeachingIcon';
import ChangePasswordForm from '../../components/ChangePasswordForm';
import {useAuth} from '../../context/AuthContext';
import './InternWorkspace.css';

export function useAssignedInternship(enabled = true) {
  const {user} = useAuth();
  const [result,setResult] = useState({account:null,access:false,checked:false,error:''});
  useAutoRefresh(async ({signal,isCurrent}) => {
    try {
      const {data} = await api.get('/intern/access',{signal});
      if (isCurrent()) setResult({account:user?._id,access:data.access === true,checked:true,error:''});
    } catch {
      if (isCurrent()) setResult({account:user?._id,access:false,checked:true,error:'Could not check internship access.'});
    }
  }, {enabled:enabled && Boolean(user),deps:[user?._id]});
  return result.account === user?._id ? result : {access:false,checked:false,error:''};
}

export const todayKey = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Nairobi'}).format(new Date());
export const formatInternDate = value => value ? new Date(value + 'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Nairobi'}) : '—';

export function InternAttendanceHistory({rows,onFilteredCount}) {
  const [from,setFrom] = useState('');
  const [to,setTo] = useState('');
  const filteredRows = rows.filter(row => (!from || row.date >= from) && (!to || row.date <= to));
  const hasFilter = Boolean(from || to);
  useEffect(()=>{onFilteredCount?.(filteredRows.length);},[filteredRows.length,onFilteredCount]);
  return <>
    <div className="intern-history-filters" aria-label="Filter attendance history by date">
      <label>From<input type="date" aria-label="Start date" max={to || undefined} value={from}
        onChange={event => {const value=event.target.value;setFrom(value);if(to&&value>to)setTo(value);}}/></label>
      <label>To<input type="date" aria-label="End date" min={from || undefined} value={to}
        onChange={event => {const value=event.target.value;setTo(value);if(from&&value<from)setFrom(value);}}/></label>
      {hasFilter && <button type="button" onClick={() => {setFrom('');setTo('');}}>Clear dates</button>}
    </div>
    <div className="intern-table intern-history-table"><table><thead><tr>
    <th>Date</th><th>Attendance</th><th>Type</th><th>Makeup day</th><th>Notes</th>
  </tr></thead><tbody>{filteredRows.length ? filteredRows.map(row => <tr key={row._id}>
    <td>{formatInternDate(row.date)}</td>
    <td><span className={'intern-status status-' + row.status}>{row.status}</span></td>
    <td>{row.makeupFor ? 'Makeup' : 'Regular'}</td>
    <td>{row.rescheduledDate ? <>{formatInternDate(row.rescheduledDate)}{rows.some(item => String(item.makeupFor) === row._id && ['present','late'].includes(item.status)) ? ' · Completed' : ''}</> : ['absent','excused'].includes(row.status) ? 'To be scheduled' : '—'}</td>
    <td>{row.note || '—'}</td>
  </tr>) : <tr><td className="intern-history-empty" colSpan="5"><span><TeachingIcon name="calendar" size={18}/></span><div><strong>{rows.length ? 'No records in this date range' : 'No attendance recorded yet'}</strong><small>{rows.length ? 'Try changing or clearing the date filters.' : 'Your attendance entries will appear here.'}</small></div></td></tr>}</tbody></table></div>
  </>;
}

export function InternSummary({summary}) {
  const icons = ['calendar','check','calendar','clock'];
  return <dl className="intern-stats">{[
    ['Required days',summary.required],['Completed days',summary.completed],
    ['Days remaining',summary.remaining],['Attendance',summary.percentage == null ? '—' : summary.percentage + '%'],
  ].map(([label,value],index) => <div key={label}>
    <span className="intern-stat-icon"><TeachingIcon name={icons[index]} size={18}/></span>
    <span className="intern-stat-copy"><dt>{label}</dt><dd>{value}</dd></span>
  </div>)}</dl>;
}

function InternAttendanceCalendar({rows,schedule=[],startDate,endDate}) {
  const [month,setMonth] = useState(() => todayKey().slice(0,7));
  const first = new Date(month + '-01T12:00:00Z');
  const length = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const byDate = new Map(rows.map(row => [row.date,row]));
  const makeupDates = new Set(rows.filter(row => row.rescheduledDate).map(row => row.rescheduledDate));
  const scheduledDays = new Set(schedule.map(slot => slot.day));
  const move = direction => {
    const next = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+direction,1,12));
    setMonth(next.toISOString().slice(0,7));
  };
  return <section className="intern-panel intern-calendar-panel"><header className="intern-calendar-heading">
    <div className="intern-panel-title"><span className="intern-panel-icon"><TeachingIcon name="calendar" size={16}/></span><h2>Attendance calendar</h2></div>
    <div className="intern-month-controls"><button type="button" aria-label="Previous month" onClick={() => move(-1)}>‹</button>
      <strong aria-live="polite">{first.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'Africa/Nairobi'})}</strong>
      <button type="button" aria-label="Next month" onClick={() => move(1)}>›</button></div>
  </header><div className="intern-calendar">
    {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day => <strong key={day}>{day}</strong>)}
    {Array.from({length:first.getUTCDay()},(_,index) => <span key={'space-' + index}/>)}
    {Array.from({length},(_,index) => {
      const date = month + '-' + String(index+1).padStart(2,'0');
      const row = byDate.get(date);
      const inDuration = Boolean(startDate && endDate && date >= startDate && date <= endDate);
      const scheduled = inDuration && scheduledDays.has(new Date(date + 'T12:00:00Z').getUTCDay());
      const makeup = makeupDates.has(date) || Boolean(row?.makeupFor);
      const label = makeup ? 'Makeup' : scheduled ? 'Work day' : '';
      const className = makeup ? 'intern-day-makeup' : scheduled ? 'intern-day-scheduled' : '';
      return <div className={className} key={date}
        aria-current={date === todayKey() ? 'date' : undefined} aria-label={formatInternDate(date) + (label ? ' · ' + label : '')}>
        <span className="intern-calendar-day">{index+1}</span>{label && <small>{label}</small>}
      </div>;
    })}
  </div><div className="intern-calendar-legend" aria-label="Attendance status legend">
    <span className="legend-scheduled">Work day</span><span className="legend-makeup">Makeup</span>
  </div><p className="intern-notice">Present and late days count toward completion. Absent and excused days need a makeup day.</p></section>;
}

export default function InternDashboard() {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [id,setId] = useState('');
  const [historyCount,setHistoryCount] = useState(0);
  useAutoRefresh(async ({signal,isCurrent}) => {
    try {
      const {data} = await api.get('/intern',{signal});
      if (isCurrent()) {setData(data);setError('');}
    } catch (err) {if (isCurrent()) setError(err.response?.data?.message || 'Internship information could not refresh.');}
  });
  const records = data?.internships || [];
  const current = records.find(row => row._id === id) || records[0];
  const makeup = (current?.attendance || []).filter(row => row.rescheduledDate &&
    !current.attendance.some(item => String(item.makeupFor) === row._id));

  return <section className="intern-workspace">
    {error && <p className="intern-error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading internship…</p>}
    {data && !current && <p className="intern-empty">No internship has been assigned to your account yet.</p>}
    {current && <>
      {records.length > 1 && <label className="intern-field">Internship
        <select value={current._id} onChange={event => {setId(event.target.value);setHistoryCount(0);}}>
          {records.map(row => <option key={row._id} value={row._id}>{row.placement || row.courseName || row.studentName} · {formatInternDate(row.startDate)}</option>)}
        </select>
      </label>}
      <InternSummary summary={current.summary}/>
      <div className="intern-dashboard-grid">
        <InternAttendanceCalendar rows={current.attendance} schedule={current.attendanceSchedule} startDate={current.startDate} endDate={current.endDate}/>
        <div className="intern-side-stack">
          <section className="intern-panel intern-placement-card"><div className="intern-panel-title"><span className="intern-panel-icon"><TeachingIcon name="briefcase" size={16}/></span><h2>Placement details</h2></div><dl className="intern-details">
            <div><dt>Placement</dt><dd>{current.placement || current.courseName || 'Internship'}</dd></div>
            <div><dt>Start date</dt><dd>{formatInternDate(current.startDate)}</dd></div>
            <div><dt>End date</dt><dd>{formatInternDate(current.endDate)}</dd></div>
            <div><dt>Missed days</dt><dd>{current.summary.absent} absent · {current.summary.excused} excused</dd></div>
          </dl></section>
          <section className="intern-panel intern-makeup-card"><div className="intern-panel-title"><span className="intern-panel-icon"><TeachingIcon name="reschedule" size={16}/></span><h2>Makeup days</h2></div>
          {makeup.length ? <ul className="intern-makeup-list">{makeup.map(row => <li key={row._id}>
            <TeachingIcon name="calendar" size={18}/><div><strong>{formatInternDate(row.rescheduledDate)}</strong>
              <small>Replaces {formatInternDate(row.date)}{row.rescheduledDate < todayKey() ? ' · Awaiting attendance' : ''}</small>
            </div>
          </li>)}</ul> : <p className="intern-empty">No makeup days scheduled.</p>}
          {current.attendance.some(row => ['absent','excused'].includes(row.status) && !row.rescheduledDate) &&
            <p className="intern-notice">A missed day is waiting for the admin to schedule a replacement.</p>}
          </section>
        </div>
      </div>
      <section className="intern-panel intern-history-panel"><div className="intern-panel-title"><span className="intern-panel-icon"><TeachingIcon name="list" size={16}/></span><h2>Attendance history</h2><span className="intern-record-count">{historyCount} {historyCount === 1 ? 'record' : 'records'}</span></div><InternAttendanceHistory rows={current.attendance} onFilteredCount={setHistoryCount}/></section>
    </>}
  </section>;
}

export function InternAccount() {
  const {user} = useAuth();
  return <section className="intern-workspace"><header className="intern-hero"><h1>My Account</h1></header>
    <section className="intern-panel"><h2>{user?.name}</h2><p>{user?.email}</p></section>
    {user?.role === 'intern' && <ChangePasswordForm/>}
  </section>;
}
