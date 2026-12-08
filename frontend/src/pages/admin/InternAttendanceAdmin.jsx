import {useEffect,useState} from 'react';
import api from '../../services/api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import TeachingIcon from '../../components/TeachingIcon';
import {usePageSearch,matchesPageSearch} from '../../context/PageSearchContext';
import {todayKey,formatInternDate} from '../intern/InternDashboard';
import './TeacherAttendance.css';

const errorMessage = error => error.response?.data?.message || 'Could not complete the request. Try again.';
const nextDateKey = value => {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
};

export default function InternAttendanceAdmin({onBack}) {
  const [search] = usePageSearch();
  const [date,setDate] = useState(todayKey);
  const [records,setRecords] = useState([]);
  const [courseOptions,setCourseOptions] = useState([]);
  const [courseFilter,setCourseFilter] = useState('');
  const [revision,refresh] = useState(0);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [reschedule,setReschedule] = useState(null);
  const [replacement,setReplacement] = useState('');

  useAutoRefresh(async ({signal,isCurrent,initial})=>{
    if(!date) return;
    if(initial){setLoading(true);setError('');}
    try {
      const {data}=await api.get('/internships/portal/attendance-register',{
        params:{date,course:courseFilter||undefined},signal,
      });
      if(isCurrent()){
        setRecords(Array.isArray(data?.records)?data.records:[]);
        setError('');
      }
    } catch(err) {
      if(isCurrent()) setError(errorMessage(err));
    } finally {
      if(isCurrent()) setLoading(false);
    }
  },{interval:5000,deps:[date,courseFilter,revision],onError:error=>setError(errorMessage(error))});

  useEffect(()=>{
    const controller = new AbortController();
    async function loadCourses() {
      try {
        const {data} = await api.get('/internships/courses',{signal:controller.signal});
        if(!controller.signal.aborted) setCourseOptions(data.courses || []);
      } catch(err) {
        if(!controller.signal.aborted) setError(errorMessage(err));
      }
    }
    loadCourses();
    return ()=>controller.abort();
  },[]);

  const selectedCourse = courseOptions.find(course=>String(course._id)===courseFilter);
  const selectedRecords = records;
  const present = selectedRecords.filter(row=>['present','late'].includes(row.attendance?.status)).length;
  const absent = selectedRecords.filter(row=>['absent','excused'].includes(row.attendance?.status)).length;
  const unmarked = selectedRecords.length-present-absent;
  const visibleRecords = records.filter(row=>matchesPageSearch(search,row.studentName,row.courseName,row.placement,row.attendance?.status,row.isMakeup?'makeup':''));
  const statusLabels = {present:'Present',late:'Late',absent:'Absent',excused:'Excused',unmarked:'Not marked'};

  async function mark(record,status) {
    const old = record.attendance;
    const cancelMakeup = status==='present' && Boolean(old?.hasMakeup);
    if(cancelMakeup && !window.confirm('Change attendance to Present and cancel the linked makeup day?')) return;
    setBusy(true);setError('');setNotice('');
    try {
      const {data} = await api.put(`/internships/portal/${record.internship}/attendance`,{
        date,status,note:old?.note || '',makeupFor:record.makeupFor || undefined,
        version:old?.__v,cancelMakeup,
      });
      const saved = data.attendance;
      setRecords(current=>current.map(row=>row.key===record.key ? {
        ...row,attendance:{...old,...saved,hasMakeup:cancelMakeup?false:old?.hasMakeup,
          makeupDate:cancelMakeup?null:old?.makeupDate,makeupPending:cancelMakeup?false:old?.makeupPending},
      } : row));
      setNotice(status==='absent' || status==='excused' ? 'Absence saved. Schedule a makeup day from this row.' : 'Attendance saved.');
      if((status==='absent' || status==='excused') && saved?._id) {
        setReplacement('');setReschedule({...record,attendance:saved});
      }
    } catch(err) {setError(errorMessage(err));}
    finally {setBusy(false);}
  }

  async function schedule(event) {
    event.preventDefault();
    if(!reschedule?.attendance?._id || !replacement) return;
    setBusy(true);setError('');setNotice('');
    try {
      await api.put(`/internships/portal/${reschedule.internship}/attendance/${reschedule.attendance._id}/reschedule`,{
        date:replacement,version:reschedule.attendance.__v,
      });
      setNotice(`Makeup day scheduled for ${formatInternDate(replacement)}.`);
      setReschedule(null);setReplacement('');refresh(value=>value+1);
    } catch(err) {setError(errorMessage(err));}
    finally {setBusy(false);}
  }

  return <section className="teacher-attendance-page intern-register-page" aria-labelledby="intern-register-title">
    <header className="teacher-attendance-heading">
      <div className="teacher-attendance-title">
        <span className="teacher-attendance-icon"><TeachingIcon name="calendar" size={25}/></span>
        <div><p className="teacher-attendance-kicker">Internship management</p><h1 id="intern-register-title">Intern Attendance</h1>
          <p>Mark scheduled attendance and arrange makeup days for absences.</p></div>
      </div>
      <button className="teacher-attendance-makeup-link" type="button" onClick={onBack}>Student placements</button>
    </header>

    <dl className="teacher-attendance-summary" aria-label="Attendance totals">
      {[
        [selectedCourse ? `${selectedCourse.name} · internships` : 'Scheduled internships',selectedRecords.length,'clipboard','contracts'],
        ['Present',present,'check','present'],
        ['Absent',absent,'cross','absent'],
        ['Not marked',unmarked,'clock','unmarked'],
      ].map(([label,total,icon,tone])=><div className={`teacher-attendance-metric is-${tone}`} key={tone}>
        <dt><span className="teacher-attendance-metric-icon"><TeachingIcon name={icon} size={20}/></span>{label}</dt>
        <dd>{loading || (error && !records.length)?'—':total}</dd>
      </div>)}
    </dl>

    <section className="teacher-attendance-panel" aria-labelledby="intern-daily-register-title">
      <div className="teacher-attendance-toolbar">
        <h2 id="intern-daily-register-title">Daily register</h2>
        <div className="intern-register-filters">
          <label className="teacher-attendance-date">Course
            <select value={courseFilter} onChange={event=>{setCourseFilter(event.target.value);setNotice('');setError('');}} disabled={busy}>
              <option value="">All courses</option>{courseOptions.map(course=><option key={course._id} value={course._id}>{course.code ? `${course.code} · ` : ''}{course.name}</option>)}
            </select>
          </label>
          <label className="teacher-attendance-date">Attendance date
            <input className="form-control" type="date" max={todayKey()} value={date} disabled={busy}
              onChange={event=>{setDate(event.target.value);setNotice('');}}/>
          </label>
        </div>
      </div>
      {error && !reschedule && <p className="teacher-attendance-feedback is-error" role="alert">{error}</p>}
      {notice && <p className="teacher-attendance-feedback" role="status"><TeachingIcon name="check" size={17}/>{notice}</p>}
      {!date || loading || !visibleRecords.length ? <div className="teacher-attendance-empty" role="status">
        <TeachingIcon name="clipboard" size={26}/><p>{!date?'Choose an attendance date.':loading?'Loading attendance…':error?'Attendance could not be loaded.':search.trim()?'No internship records match your search.':courseFilter?`No internships in ${selectedCourse?.name || 'this course'} are scheduled for this date.`:'No internships are scheduled for this date.'}</p>
      </div> : <div className="teacher-attendance-table" tabIndex={0} role="region" aria-label="Intern daily attendance table">
        <table aria-labelledby="intern-daily-register-title"><thead><tr>
          <th scope="col">Intern</th><th scope="col">Course / placement</th><th scope="col">Attendance</th><th scope="col">Actions</th>
        </tr></thead><tbody>{visibleRecords.map(record=>{
          const status=record.attendance?.status || 'unmarked';
          const initials=(record.studentName || '?').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
          const canReschedule=['absent','excused'].includes(status);
          return <tr key={record.key}>
            <th scope="row"><div className="teacher-attendance-person"><span className="teacher-attendance-avatar" aria-hidden="true">{initials}</span>
              <div><strong>{record.studentName}</strong><small>{record.isMakeup?`Makeup day for ${formatInternDate(record.sourceDate)}`:'Scheduled internship day'}</small></div>
            </div></th>
            <td><strong>{record.courseName}</strong><small>{record.placement || 'Internship placement'}</small></td>
            <td><span className={`teacher-attendance-status is-${status}`}>{statusLabels[status] || status}</span>
              {record.attendance?.makeupPending && <small>Makeup scheduled · {formatInternDate(record.attendance.makeupDate)}</small>}
              {record.attendance?.makeupCompleted && <small>Makeup attendance recorded</small>}
            </td>
            <td><div className="teacher-attendance-actions"><div className="teacher-attendance-mark">
              <button type="button" className="attendance-present" aria-label={`Mark ${record.studentName} present`} disabled={busy || status==='present'} onClick={()=>mark(record,'present')}>
                <TeachingIcon name="check" size={15}/> Present
              </button>
              <button type="button" className="attendance-absent" aria-label={`Mark ${record.studentName} absent`} disabled={busy || status==='absent'} onClick={()=>mark(record,'absent')}>
                <TeachingIcon name="cross" size={15}/> Absent
              </button>
            </div>
            {canReschedule && (record.attendance?.makeupPending ? <span className="teacher-attendance-makeup-action">Makeup scheduled</span> : record.attendance?.makeupCompleted ? <span className="teacher-attendance-makeup-action">Makeup completed</span> :
              <button type="button" className="teacher-attendance-makeup-action" disabled={busy} onClick={()=>{setError('');setReschedule(record);setReplacement('');}}>Schedule makeup <TeachingIcon name="arrow" size={14}/></button>)}
            </div></td>
          </tr>;
        })}</tbody></table>
      </div>}
    </section>

    {reschedule && <div className="intern-reschedule-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)setReschedule(null);}}>
      <section className="intern-reschedule-dialog" role="dialog" aria-modal="true" aria-labelledby="intern-reschedule-title">
        <header><div><span>MAKEUP ATTENDANCE</span><h2 id="intern-reschedule-title">Schedule a makeup day</h2>
          <p>{reschedule.studentName} · missed {formatInternDate(reschedule.sourceDate || date)}</p></div>
          <button type="button" aria-label="Close reschedule form" disabled={busy} onClick={()=>setReschedule(null)}>×</button></header>
        <form onSubmit={schedule}><fieldset disabled={busy} className="intern-reschedule-fields">
          <label className="intern-field">Replacement date<input type="date" required min={reschedule.sourceDate ? (nextDateKey(reschedule.sourceDate)>=todayKey()?nextDateKey(reschedule.sourceDate):todayKey()) : todayKey()} value={replacement} onChange={event=>setReplacement(event.target.value)}/></label>
          {error && <p role="alert" className="intern-error">{error}</p>}
          <footer><button type="button" className="intern-reschedule-cancel" disabled={busy} onClick={()=>setReschedule(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!replacement}>{busy?'Saving…':'Schedule makeup'}</button></footer>
        </fieldset></form>
      </section>
    </div>}
  </section>;
}
