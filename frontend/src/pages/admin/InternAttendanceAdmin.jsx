import {useEffect, useState} from 'react';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import api from '../../services/api';
import WeeklySchedule from '../../components/WeeklySchedule';
import {InternAttendanceHistory, InternSummary, todayKey, formatInternDate} from '../intern/InternDashboard';
import '../intern/InternWorkspace.css';

function CreateIntern({onCreated}) {
  const [form,setForm] = useState({name:'',email:'',password:'',placement:'',startDate:'',endDate:'',requiredDays:'',attendanceSchedule:[]});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try {
      const {data} = await api.post('/internships/portal/accounts',{...form,requiredDays:Number(form.requiredDays)});
      setNotice(data.accountCreated ? 'Intern account created. Share the email and password with the intern.' : 'Internship linked to the existing account. Their password stays the same.');
      setForm(current => ({...current,name:'',email:'',password:''}));
      onCreated(data.data._id);
    } catch (err) {setError(err.response?.data?.message || 'Could not create the internship.');}
    finally {setBusy(false);}
  }
  return <details className="intern-panel"><summary>Create intern account</summary>
    <p className="intern-notice">Existing student emails gain Internship access. New emails receive a separate intern account.</p>
    <form onSubmit={submit}><fieldset disabled={busy} className="intern-form">
      {[['name','Full name','text'],['email','Email','email'],['password','Password for new account','password'],
        ['placement','Placement / department','text'],['startDate','Start date','date'],['endDate','End date','date'],
        ['requiredDays','Required attendance days','number']].map(([key,label,type]) => <label key={key} className="intern-field">{label}
          <input type={type} value={form[key]} required={key !== 'password'} min={type === 'number' ? 1 : undefined}
            max={type === 'number' ? 36500 : undefined} minLength={key === 'password' && form.password ? 8 : undefined}
            autoComplete={key === 'password' ? 'new-password' : undefined}
            onChange={event => setForm(current => ({...current,[key]:event.target.value}))}/>
        </label>)}
      <div className="intern-form-wide"><WeeklySchedule value={form.attendanceSchedule}
        onChange={attendanceSchedule => setForm(current => ({...current,attendanceSchedule}))}
        title="Weekly attendance schedule" daysLabel="Work days" compact/></div>
      {error && <p role="alert" className="intern-error">{error}</p>}
      {notice && <p role="status" className="intern-notice">{notice}</p>}
      <button className="btn btn-primary" type="submit">{busy ? 'Saving…' : 'Create internship'}</button>
    </fieldset></form>
  </details>;
}

export default function InternAttendanceAdmin() {
  const [records,setRecords] = useState([]);
  const [id,setId] = useState('');
  const [detail,setDetail] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [version,setVersion] = useState(0);
  const [form,setForm] = useState({date:todayKey(),status:'present',note:'',makeupFor:''});
  const [sourceId,setSourceId] = useState('');
  const [replacement,setReplacement] = useState('');
  const [notice,setNotice] = useState('');
  useAutoRefresh(async ({signal,isCurrent}) => {
    try {
      let page = 1, pages = 1, rows = [];
      do {
        const {data} = await api.get('/internships',{params:{page,limit:100},signal});
        rows.push(...data.data);pages = data.pagination?.pages || 1;page++;
      } while(page <= pages);
      if(isCurrent()) {setRecords(rows);setError('');}
    } catch(err) {if(isCurrent()) setError(err.response?.data?.message || 'Could not load internships.');}
  },{deps:[version],enabled:!busy});
  useAutoRefresh(async ({signal,isCurrent}) => {
    if(!id) return;
    try {
      const {data} = await api.get('/internships/portal/' + id,{signal});
      if(isCurrent()) {setDetail(data);setError('');}
    } catch(err) {if(isCurrent()) {setDetail(null);setError(err.response?.data?.message || 'Could not load attendance.');}}
  },{deps:[id,version],enabled:Boolean(id) && !busy});

  const rows = detail?.attendance || [];
  useEffect(() => {
    if (!detail) return;
    const row = detail.attendance.find(item => item.date === todayKey());
    setForm({date:todayKey(),status:row?.status || 'present',note:row?.note || '',makeupFor:row?.makeupFor || ''});
  }, [detail?.internship?._id]);
  const missed = rows.filter(row => ['absent','excused'].includes(row.status) && !rows.some(other => String(other.makeupFor) === row._id));
  const scheduled = missed.filter(row => row.rescheduledDate);
  const existing = rows.find(row => row.date === form.date);
  async function saveAttendance(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try {
      await api.put('/internships/portal/' + id + '/attendance',{...form,makeupFor:form.makeupFor || undefined,version:existing?.__v});
      setNotice('Attendance saved.');setVersion(value => value + 1);
    } catch(err) {setError(err.response?.data?.message || 'Could not save attendance.');}
    finally {setBusy(false);}
  }
  async function reschedule(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try {
      await api.put('/internships/portal/' + id + '/attendance/' + sourceId + '/reschedule',{
        date:replacement,version:rows.find(row => row._id === sourceId)?.__v,
      });
      setNotice('Makeup day scheduled.');setReplacement('');setSourceId('');setVersion(value => value + 1);
    } catch(err) {setError(err.response?.data?.message || 'Could not reschedule the missed day.');}
    finally {setBusy(false);}
  }
  return <div className="intern-workspace">
    <CreateIntern onCreated={newId => {setId(newId);setDetail(null);setVersion(value => value + 1);}}/>
    <section className="intern-panel">
      <h2>Intern attendance</h2>
      <label className="intern-field">Internship
        <select value={id} disabled={busy} onChange={event => {
          setId(event.target.value);setDetail(null);setSourceId('');setNotice('');
          setForm({date:todayKey(),status:'present',note:'',makeupFor:''});
        }}><option value="">Select an intern</option>{records.map(row => <option key={row._id} value={row._id}>
          {row.studentName} · {row.placement || row.courseName || 'Internship'} · {row.startDate}
        </option>)}</select>
      </label>
      {error && <p role="alert" className="intern-error">{error}</p>}
      {notice && <p role="status" className="intern-notice">{notice}</p>}
    </section>
    {detail && <>
      <InternSummary summary={detail.summary}/>
      <div className="intern-two-columns">
        <section className="intern-panel"><h2>Mark attendance</h2><form onSubmit={saveAttendance}>
          <fieldset disabled={busy} className="intern-form">
            <label className="intern-field intern-form-wide">Attendance day
              <select value={form.makeupFor} onChange={event => {
                const source = rows.find(row => row._id === event.target.value);
                setForm({date:source?.rescheduledDate || todayKey(),status:'present',note:'',makeupFor:event.target.value});
              }}><option value="">Regular internship day</option>{scheduled.map(row => <option key={row._id} value={row._id}>
                Makeup · {formatInternDate(row.rescheduledDate)} for {formatInternDate(row.date)}
              </option>)}</select>
            </label>
            <label className="intern-field">Date<input type="date" required max={todayKey()} disabled={Boolean(form.makeupFor)}
              value={form.date} onChange={event => {
                const row = rows.find(item => item.date === event.target.value);
                setForm(current => ({...current,date:event.target.value,status:row?.status || 'present',note:row?.note || '',makeupFor:row?.makeupFor || ''}));
              }}/></label>
            <label className="intern-field">Status<select value={form.status} onChange={event => setForm(current => ({...current,status:event.target.value}))}>
              {['present','absent','late','excused'].map(status => <option key={status}>{status}</option>)}
            </select></label>
            <label className="intern-field intern-form-wide">Note<textarea maxLength={1000} value={form.note} onChange={event => setForm(current => ({...current,note:event.target.value}))}/></label>
            <button className="btn btn-primary">{busy ? 'Saving…' : existing ? 'Update attendance' : 'Save attendance'}</button>
          </fieldset>
        </form></section>
        <section className="intern-panel"><h2>Reschedule missed day</h2><form onSubmit={reschedule}>
          <fieldset disabled={busy || !missed.length} className="intern-form">
            <label className="intern-field intern-form-wide">Absent / excused day<select required value={sourceId} onChange={event => setSourceId(event.target.value)}>
              <option value="">Select a missed day</option>{missed.map(row => <option key={row._id} value={row._id}>{formatInternDate(row.date)} · {row.status}{row.rescheduledDate ? ' · Scheduled' : ''}</option>)}
            </select></label>
            <label className="intern-field intern-form-wide">Replacement date<input type="date" required min={todayKey()} value={replacement} onChange={event => setReplacement(event.target.value)}/></label>
            <p className="intern-notice intern-form-wide">Choose an additional day. The original attendance stays in the history.</p>
            <button className="btn btn-primary">{busy ? 'Saving…' : 'Schedule makeup'}</button>
          </fieldset>
        </form>{!missed.length && <p className="intern-empty">No missed days awaiting makeup.</p>}</section>
      </div>
      <section className="intern-panel"><h2>Attendance history</h2><InternAttendanceHistory rows={rows}/></section>
    </>}
  </div>;
}
