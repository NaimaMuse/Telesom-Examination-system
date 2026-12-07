import './CohortWorkspace.css';
import TeachingIcon from './TeachingIcon';
import {buildReportPdf} from '../utils/reportPdf';
import MakeupScheduleDialog from './MakeupScheduleDialog';
import TeacherMakeupSchedule,{StudentMakeupSchedule} from './TeacherMakeupSchedule';
import CourseOutlineView from './CourseOutlineView';
import {Link} from 'react-router-dom';
import {useEffect,useState,useRef} from 'react';
import api from '../services/api';
import useAutoRefresh from '../hooks/useAutoRefresh';
import {usePageSearch,matchesPageSearch} from '../context/PageSearchContext';
import './AcademyWorkspace.css';
import './ReportsDesign.css';
const reportTypes=[['dropped','Dropped students'],['activities','Instructor assessments'],['exams','Exams & quizzes'],['upcoming','Upcoming activities'],['outlines','Course outlines & lessons'],['makeup','Makeup classes'],['contracts','Instructor contracts'],['progress','Student assessment progress'],['attendance','Attendance'],['cohorts','Academic years & cohorts']];
const title=k=>k.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase());
const message=e=>e.response?.data?.message||e.message||'Unable to complete the request.';
const download=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
function Status({value}){return <span className="academy-status">{value}</span>;}
function Stats({cards={}}){return <div className="academy-stats">{Object.entries(cards).map(([label,value])=><div key={label}><span>{label}</span><strong>{value??'—'}</strong></div>)}</div>;}
function Table({rows,columns}){return !rows.length?<p className="academy-empty">No records match the selected filters.</p>:<div className="academy-table"><table><thead><tr>{columns.map(k=><th key={k}>{title(k)}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={row._id||index}>{columns.map(k=><td key={k}>{row[k]===null||row[k]===undefined||row[k]===''?'—':String(row[k])}</td>)}</tr>)}</tbody></table></div>;}
function Modal({title:heading,children,onClose,busy}){return <div className="modal-overlay academy-overlay"><section className="modal-box teacher-form-modal academy-modal" role="dialog" aria-modal="true" aria-label={heading}><header className="modal-header teacher-form-header"><div><span className="teacher-form-eyebrow">TELESOM ACADEMY</span><h2 className="modal-title">{heading}</h2></div><button className="modal-close" type="button" disabled={busy} onClick={onClose} aria-label="Close form">×</button></header>{children}</section></div>;}
function Field({label,children}){return <label className="academy-field"><span>{label}</span>{children}</label>;}
function FormActions({busy,onClose}){return <footer className="modal-footer"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy?'Saving…':'Save'}</button></footer>;}
async function excelExport(rows,name){const XLSX=await import('xlsx');const book=XLSX.utils.book_new(),sheet=XLSX.utils.json_to_sheet(rows);sheet['!cols']=Object.keys(rows[0]||{}).map(()=>({wch:25}));if(sheet['!ref'])sheet['!autofilter']={ref:sheet['!ref']};XLSX.utils.book_append_sheet(book,sheet,'Report');download(new Blob([XLSX.write(book,{type:'array',bookType:'xlsx'})]),name+'.xlsx');}
function pdfExport(rows,name,filters,cards,options){download(new Blob([buildReportPdf(rows,name,filters,cards,options)],{type:'application/pdf'}),name+'.pdf');}
export function AcademyReports(){
  const [type,setType]=useState('activities'),[filters,setFilters]=useState({teacher:'',course:'',cohort:'',academicYear:'',status:'',assessmentType:'',from:'',to:''}),[data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[search]=usePageSearch();
  useEffect(()=>{setLoading(true);setData(null);},[type,JSON.stringify(filters)]);
  useAutoRefresh(async({signal,isCurrent})=>{try{const r=await api.get('/academy/reports/'+type,{params:filters,signal});if(isCurrent()){setData(r.data);setError('');}}catch(e){if(isCurrent())setError(message(e));}finally{if(isCurrent())setLoading(false);}},{deps:[type,JSON.stringify(filters)]});
  const rows=(data?.rows||[]).filter(r=>matchesPageSearch(search,...Object.values(r))).map(({status,...row})=>row),columns=[...new Set(rows.flatMap(Object.keys))],name=reportTypes.find(([k])=>k===type)?.[1]||'Report';
  const options=data?.options||{};
  return <div className="academy-workspace reports-workspace"><header className="academy-heading"><div><span className="teacher-form-eyebrow">ACADEMY REPORTS</span><h1>Reports center</h1><p>Live records, filtered totals and exports.</p></div><div className="academy-actions"><button className="btn btn-secondary" disabled={!data||loading} onClick={()=>excelExport(rows,name).catch(e=>setError(message(e)))}>Download Excel</button><button className="btn btn-primary" disabled={!data||loading} onClick={()=>pdfExport(rows,name,filters,data.cards,options)}>Download PDF</button></div></header>
    {error&&<p className="academy-error" role="alert">{error}</p>}
    <section className="academy-panel"><div className="academy-filters"><Field label="Report"><select value={type} onChange={e=>{setType(e.target.value);setFilters({teacher:'',course:'',cohort:'',academicYear:'',status:'',assessmentType:'',from:'',to:''});}}>{reportTypes.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>{[['teacher','teachers']].map(([key,source])=><Field key={key} label={key==='teacher'?'Instructor':title(key)}><select disabled={(key==='teacher'&&['dropped','cohorts'].includes(type))||(key==='course'&&type==='cohorts')} value={filters[key]} onChange={e=>{const value=e.target.value;setFilters(p=>({...p,[key]:value,...(key==='teacher'?{course:'',cohort:'',academicYear:''}:key==='course'?{cohort:'',academicYear:''}:{})}));}}><option value="">All</option>{(options[source]||[]).map(o=><option key={o._id||o} value={o._id||o}>{o.name||o}</option>)}</select></Field>)}<Field label="Course"><select disabled={type==='cohorts'} value={filters.course} onChange={e=>setFilters(p=>({...p,course:e.target.value,cohort:'',academicYear:''}))}><option value="">All courses</option>{(options.courses||[]).map(course=><option key={course._id} value={course._id}>{course.name}</option>)}</select></Field><Field label="Year / Cohort"><select value={filters.academicYear&&filters.cohort?JSON.stringify([filters.academicYear,filters.cohort]):''} onChange={e=>{const [academicYear,cohort]=e.target.value?JSON.parse(e.target.value):['',''];setFilters(p=>({...p,academicYear,cohort}));}}><option value="">All years / cohorts</option>{(options.yearCohorts||[]).map(pair=><option key={JSON.stringify([pair.academicYear,pair.cohort])} value={JSON.stringify([pair.academicYear,pair.cohort])}>{pair.academicYear} / {pair.cohort}</option>)}</select></Field>{['activities','exams','upcoming'].includes(type)&&<Field label="Assessment type"><select value={filters.assessmentType} onChange={e=>setFilters(p=>({...p,assessmentType:e.target.value}))}><option value="">All types</option>{['exam','midterm','final','practical','quiz','assessment','assignment','other'].map(t=><option key={t}>{t}</option>)}</select></Field>}{['from','to'].map(k=><Field key={k} label={k==='from'?'From date':'To date'}><input type="date" value={filters[k]} onChange={e=>setFilters(p=>({...p,[k]:e.target.value}))}/></Field>)}</div></section>
    <Stats cards={data?.cards}/>{data?.charts?.length>0&&<section className="academy-panel academy-chart" aria-label="Attendance distribution">{data.charts.map(c=><div key={c.label}><span>{title(c.label)}</span><meter min="0" max={Math.max(1,...data.charts.map(c=>c.count))} value={c.count}/><strong>{c.count}</strong></div>)}</section>}
    <section className="academy-panel"><div className="academy-heading"><h2>{name}</h2>{type==='contracts'&&<a className="btn btn-secondary" href="/admin/contracts">Manage contracts</a>}</div>{loading?<p className="academy-empty">Loading report…</p>:<Table rows={rows} columns={columns}/>}</section><p className="academy-footnote">Date filters apply to the event date. Historical records without a known date are excluded when a date range is selected. Attendance totals distinguish students from sessions.</p>
  </div>;
}
export function CohortManagement(){
  const [search]=usePageSearch();
  const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(''),[notice,setNotice]=useState('');
  const [rows,setRows]=useState([]),[form,setForm]=useState(()=>({name:'',academicYear:new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Africa/Nairobi'}).format(new Date())})),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  const [editingId,setEditingId]=useState(null);
  const yearInput=useRef(null);
  useAutoRefresh(async({signal,isCurrent})=>{try{const r=await api.get('/academy/cohorts',{signal});if(isCurrent()){setRows(r.data.cohorts);setLoadError('');}}catch(e){if(isCurrent())setLoadError(message(e));}finally{if(isCurrent())setLoading(false);}},{enabled:!busy,deps:[revision]});
  const visibleRows=rows.filter(row=>matchesPageSearch(search,row.name,row.academicYear,row.status));
  function edit(row){
    setEditingId(row._id);
    setForm({name:row.name,academicYear:row.academicYear});
    setError('');
    setNotice('');
    yearInput.current?.focus();
  }
  function cancelEdit(){
    setEditingId(null);
    setForm(previous=>({...previous,name:''}));
    setError('');
    setNotice('');
  }
  async function save(event){
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try{
      if(editingId){
        const {data}=await api.patch('/academy/cohorts/'+editingId,form);
        setRows(previous=>previous.map(row=>row._id===editingId?data.cohort:row));
      }else{
        await api.post('/academy/cohorts',form);
      }
      cancelEdit();
      setNotice(editingId?'Cohort updated successfully.':'Cohort created successfully.');
      setRevision(value=>value+1);
    }catch(error){
      setError(message(error));
    }finally{
      setBusy(false);
    }
  }
  const toggle=async row=>{setBusy(true);try{await api.patch('/academy/cohorts/'+row._id,{status:row.status==='active'?'archived':'active'});setRevision(v=>v+1);}catch(e){setError(message(e));}finally{setBusy(false);}};
  return <div className="academy-workspace cohort-workspace"><header className="cohort-page-heading"><span className="cohort-title-icon"><TeachingIcon name="graduate" size={36}/></span><h1>Academic years &amp; cohorts</h1></header>
  {loadError&&<p className="academy-error" role="alert">{loadError}</p>}
  <div className="cohort-split-workspace">
    <section className="cohort-directory" aria-label="Academic cohorts"><header><span className="cohort-directory-icon"><TeachingIcon name="users" size={30}/></span><div><h2>Cohort directory <span>{loading?'—':rows.length}</span></h2><p>Create a cohort before enrolling students.</p></div></header>
    {loading?<p className="academy-empty" role="status">Loading cohorts…</p>:!visibleRows.length?<div className="cohort-empty"><TeachingIcon name="calendar" size={32}/><h3>No cohorts yet</h3><p>Add your first cohort to organize student enrollments.</p></div>:<div className="cohort-card-grid">{visibleRows.map(r=><article className="cohort-record-card" key={r._id}><div className="cohort-record-top"><span className="cohort-calendar-icon"><TeachingIcon name="calendar" size={22}/></span><span className={'cohort-status '+(r.status==='active'?'is-active':'')}>{r.status==='active'?'Active':'Archived'}</span></div><div className="cohort-record-identity"><div><span className="cohort-year-label">ACADEMIC YEAR</span><strong className="cohort-year">{r.academicYear}</strong></div><h3>{r.name}</h3></div><footer><span><TeachingIcon name="users" size={18}/>{r.status==='active'?'Available for enrollment':'Not accepting enrollments'}</span><div className="cohort-record-actions"><button type="button" disabled={busy} className="btn btn-sm btn-secondary" aria-label={'Edit '+r.name+' ('+r.academicYear+')'} onClick={()=>edit(r)}>Edit</button><button type="button" disabled={busy} className="btn btn-sm btn-secondary" onClick={()=>toggle(r)}>{r.status==='active'?'Archive':'Reactivate'}</button></div></footer></article>)}</div>}</section>
    <section className="cohort-create-panel" aria-labelledby="cohort-create-title"><header><h2 id="cohort-create-title">{editingId?'Edit cohort':'Create cohort'}</h2><p>{editingId?'Update the cohort name or academic year.':'Set the academic year and give your cohort a name.'}</p></header><form onSubmit={save}><div className="academy-form cohort-form-grid"><Field label="Academic year"><input ref={yearInput} required disabled={busy} maxLength={30} placeholder="e.g. 2026" value={form.academicYear} onChange={e=>{setNotice('');setForm(p=>({...p,academicYear:e.target.value}));}}/></Field><Field label="Cohort name"><input required disabled={busy} maxLength={100} placeholder="e.g. Cohort 1" value={form.name} onChange={e=>{setNotice('');setForm(p=>({...p,name:e.target.value}));}}/></Field><p className="cohort-form-note"><span className="cohort-note-icon" aria-hidden="true">i</span><span>{editingId?'The academic year can be changed before records are linked to the cohort.':'Use the same academic year when enrolling students into this cohort.'}</span></p></div>{error&&<p className="academy-error" role="alert">{error}</p>}{notice&&<p className="cohort-save-notice" role="status">✓ {notice}</p>}<footer className="cohort-form-actions"><button type="submit" className="btn btn-primary" disabled={busy}><span>{busy?'Saving…':editingId?'Save changes':'Save cohort'}</span><TeachingIcon name="arrow" size={20}/></button>{editingId&&<button type="button" className="btn btn-secondary" disabled={busy} onClick={cancelEdit}>Cancel</button>}</footer></form></section>
  </div></div>;
}
export function AssessmentProgress({courseMarksOnly=false}={}){
  const [data,setData]=useState(null),[error,setError]=useState('');
  useAutoRefresh(async({signal,isCurrent})=>{try{const r=await api.get('/academy/progress',{signal});if(isCurrent()){setData(r.data);setError('');}}catch(e){if(isCurrent())setError(message(e));}});
  if(courseMarksOnly) return <details className="student-course-marks">
    <summary>Course marks</summary>
    {error ? <p className="academy-error" role="alert">{error}</p> : !data ? <p>Loading course marks…</p> :
      <div className="student-course-marks-content">
        <Table rows={data.courses} columns={['course','teacherMarks','attendanceMarks','finalMarks']}/>
      </div>}
  </details>;
  return <section className="academy-workspace academy-progress"><h2>Assessment progress</h2>{error&&<p className="academy-error" role="alert">{error}</p>}{!data?<p>Loading assessment progress…</p>:<><Stats cards={{'Assigned assessments':data.summary.total,Completed:data.summary.completed,Pending:data.summary.pending,Upcoming:data.summary.upcoming,'Earned assessment marks':data.summary.earned,'Available assessment marks':data.summary.maximum}}/><div className="academy-panel"><h3>Course marks: instructor /90 + attendance /10</h3><Table rows={data.courses} columns={['course','cohort','academicYear','teacherMarks','attendanceMarks','finalMarks','legacyNormalization']}/>{data.courses.some(c=>c.legacyNormalization)&&<p className="academy-footnote">Existing assessment allocations above 90 are proportionally normalized to 90. Original saved scores are preserved.</p>}</div><div className="academy-panel"><Table rows={data.activities} columns={['title','type','course','totalMarks','marks','date','status']}/></div></>}</section>;
}
export function TeacherPicture({editable=false}){
  const [picture,setPicture]=useState(''),[preview,setPreview]=useState(''),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useAutoRefresh(async({signal,isCurrent})=>{try{const r=await api.get('/teacher/profile',{signal});if(isCurrent())setPicture(r.data.teacher?.profilePicture||'');}catch(e){if(isCurrent())setError(message(e));}},{enabled:!file&&!busy});
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  useEffect(()=>{if(!editable){setFile(null);setPreview('');setError('');}},[editable]);
  const choose=e=>{const selected=e.target.files?.[0];e.target.value='';if(!selected)return;if(!['image/png','image/jpeg','image/webp'].includes(selected.type)||selected.size>2*1024*1024){setError('Use PNG, JPEG or WebP up to 2 MB.');return;}setFile(selected);setPreview(URL.createObjectURL(selected));setError('');};
  const save=async()=>{setBusy(true);setError('');try{const body=new FormData();body.append('file',file);const r=await api.put('/academy/profile-picture',body,{headers:{'Content-Type':'multipart/form-data'}});setPicture(r.data.picture);setFile(null);setPreview('');}catch(e){setError(message(e));}finally{setBusy(false);}};
  return <div className="academy-picture">{preview||picture?<img src={preview||picture} alt="Instructor profile"/>:<span className="academy-picture-default" aria-label="Default instructor avatar">T</span>}{editable&&<div><label className={`profile-picture-control${busy ? ' is-busy' : ''}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7.5 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2.5z"/><circle cx="12" cy="13" r="3.5"/></svg>{picture?'Change picture':'Upload picture'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={choose} className="profile-picture-input"/></label>{file&&<><button className="btn btn-primary" disabled={busy} onClick={()=>save()}>Save picture</button><button className="btn btn-secondary" disabled={busy} onClick={()=>{setFile(null);setPreview('');}}>Cancel</button></>}<p>PNG, JPEG or WebP · Maximum 2 MB</p></div>}{error&&<p className="academy-error" role="alert">{error}</p>}</div>;
}
export function CourseOutlines({role,embedded=false,contractId='',onChange,onEditingChange}){
  const [loading,setLoading]=useState(true);
  const [rows,setRows]=useState([]),[contracts,setContracts]=useState([]),[form,setForm]=useState(null),[lessonOutline,setLessonOutline]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0),[search]=usePageSearch();
  useAutoRefresh(async({signal,isCurrent})=>{try{const tasks=[api.get('/academy/outlines',{signal,params:role==='admin'?{_refresh:Date.now()}:undefined})];if(role==='teacher')tasks.push(api.get('/teacher-contracts',{signal}));const r=await Promise.all(tasks);if(isCurrent()){setRows(r[0].data.outlines);if(r[1])setContracts(r[1].data.contracts);setError('');}}catch(e){if(isCurrent())setError(message(e));}finally{if(isCurrent())setLoading(false);}},{enabled:!form&&!busy,interval:role==='admin'?5000:10000,deps:[role,revision]});
  const mutate=async work=>{setBusy(true);setError('');try{const response=await work();onChange?.(response?.data);setForm(null);setLessonOutline(null);setRevision(v=>v+1);}catch(e){setError(message(e));}finally{setBusy(false);}};
  useEffect(()=>{onEditingChange?.(!!(form||busy));},[form,busy,onEditingChange]);
  useEffect(()=>()=>onEditingChange?.(false),[onEditingChange]);
  const save=e=>{
    e.preventDefault();
    if (lessonOutline) {
      const path = '/academy/outlines/' + lessonOutline._id + '/lessons';
      const lesson = {title: form.title, subtitles: form.subtitles.map(value => value.trim()).filter(Boolean)};
      return mutate(() => form._id ? api.patch(path + '/' + form._id, lesson) : api.post(path, lesson));
    }
    const {contract, title, description, published, chapterLabel} = form;
    const chapter = {contract, title, description, published, chapterLabel};
    return mutate(() => form._id ? api.patch('/academy/outlines/' + form._id, chapter) : api.post('/academy/outlines', chapter));
  };
  const visibleRows=rows.filter(o=>(!contractId||String(o.contract)===String(contractId))&&matchesPageSearch(search,o.title,o.course?.title,o.cohort));
  const createOutline=()=>{setLessonOutline(null);setForm({title:'',description:'',contract:contractId||contracts[0]?._id||'',published:false});};
  return <div className={embedded?'teaching-outline-section':''}><CourseOutlineView rows={visibleRows} role={role} busy={busy} loading={loading} error={error} hasContracts={contracts.some(c=>!contractId||String(c._id)===String(contractId))} searching={!!search.trim()} onCreate={createOutline} onEdit={o=>{setLessonOutline(null);setForm({...o,contract:o.contract,chapterLabel:o.chapterLabel || `Chapter ${o.chapterNumber}`});}} onAddLesson={o=>{setLessonOutline(o);setForm({title:'',subtitles:['']});}} onEditLesson={(o,l)=>{setLessonOutline(o);setForm({...l,subtitles:l.subtitles?.length ? l.subtitles : [l.subtitles ? '' : l.subtitle || '']});}} onDeleteLesson={(o,l)=>{if(window.confirm(`Delete “${l.title}”?`))mutate(()=>api.delete('/academy/outlines/'+o._id+'/lessons/'+l._id));}} onToggleLesson={(o,l)=>mutate(()=>api.put('/teacher-contracts/'+o.contract+'/lessons/'+l._id+'/status',{status:l.status==='completed'?'planned':'completed'}))} onPublish={o=>mutate(()=>api.patch('/academy/outlines/'+o._id,{published:!o.published}))} onDelete={o=>{if(window.confirm(`Delete ${o.chapterLabel || `Chapter ${o.chapterNumber}`}: ${o.title}? This permanently removes its ${o.lessons.length} lessons and chapter document. This cannot be undone.`))mutate(()=>api.delete('/academy/outlines/'+o._id));}} onMoveChapter={(o,direction)=>mutate(()=>api.post('/academy/outlines/'+o._id+'/move',{direction}))} onMoveLesson={(o,l,direction)=>mutate(()=>api.post('/academy/outlines/'+o._id+'/lessons/'+l._id+'/move',{direction}))} onProgress={(o,l,progress)=>mutate(()=>api.patch('/academy/outlines/'+o._id+'/lessons/'+l._id+'/progress',{progress}))}/>{form&&<Modal title={lessonOutline?(form._id?'Edit lesson':'Add lesson'):form._id?'Edit chapter':'Create chapter'} busy={busy} onClose={()=>setForm(null)}><form onSubmit={save}><div className="modal-body academy-form">{lessonOutline&&<p className="chapter-form-context">Adding to <strong>{lessonOutline.chapterLabel || `Chapter ${lessonOutline.chapterNumber}`}: {lessonOutline.title}</strong></p>}{!lessonOutline&&<Field label="Assigned course contract"><select required disabled={!!form._id||!!contractId} value={form.contract} onChange={e=>setForm(p=>({...p,contract:e.target.value}))}>{contracts.filter(c=>!contractId||c._id===contractId).map(c=><option key={c._id} value={c._id}>{c.course?.title||c.course?.name} · {c.cohort}</option>)}</select></Field>}{!lessonOutline&&<Field label="Chapter / module label"><input type="text" placeholder="e.g. Chapter 3 or Module 3" maxLength={60} required value={form.chapterLabel??''} onChange={e=>setForm(p=>({...p,chapterLabel:e.target.value}))}/></Field>}<Field label={lessonOutline?'Title':'Chapter title'}><input placeholder={lessonOutline?'e.g. Introduction to HTML':'e.g. HTML Basics'} required maxLength={200} value={form.title} onChange={e=>setForm(p=>({...p,title:e.target.value}))}/></Field>{lessonOutline&&<div className="outline-subtitle-fields">{form.subtitles.map((subtitle,index)=><Field key={index} label={index===0 ? "Subtitle" : "Subtitle " + (index+1)}><input placeholder="Optional" maxLength={200} value={subtitle} onChange={e=>{const value=e.target.value;setForm(p=>({...p,subtitles:p.subtitles.map((item,i)=>i===index ? value : item)}));}}/></Field>)}<button type="button" className="btn btn-sm btn-secondary" aria-label="Add another subtitle" onClick={()=>setForm(p=>({...p,subtitles:[...p.subtitles,'']}))}>＋ Add subtitle</button></div>}{error&&<p className="academy-error">{error}</p>}</div><FormActions busy={busy} onClose={()=>setForm(null)}/></form></Modal>}</div>;
}
export function MakeupClasses({role,compact=false}){
  const [makeupOptions,setMakeupOptions]=useState({teachers:[],courses:[],assignments:[],cohorts:[]});
  const [search]=usePageSearch();
  const [loading,setLoading]=useState(true);
  const [rows,setRows]=useState([]),[lessons,setLessons]=useState([]),[form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useAutoRefresh(async({signal,isCurrent})=>{try{const tasks=[api.get('/academy/makeup-classes',{signal,params:role==='student'?{view:'course-notices'}:undefined})];if(role==='admin')tasks.push(api.get('/academy/missed-lessons',{signal}),api.get('/teacher-contracts/options',{signal}),api.get('/teacher-contracts',{signal}));const r=await Promise.all(tasks);if(isCurrent()){setRows(r[0].data.classes);if(r[1])setLessons(r[1].data.lessons);if(r[2])setMakeupOptions({...r[2].data,contracts:r[3]?.data.contracts||[]});setError('');setLoading(false);}}catch(e){if(isCurrent()){setError(message(e));setLoading(false);}}},{enabled:!form&&!busy,deps:[revision,role]});
  const mutate=async work=>{setBusy(true);setError('');try{await work();setForm(null);setRevision(v=>v+1);}catch(e){setError(message(e));}finally{setBusy(false);}};
  const scheduled=rows.filter(r=>r.displayStatus==='Scheduled');
  if(compact)return <section className="makeup-shortcut" aria-label="Makeup classes"><span className="makeup-shortcut-icon" aria-hidden="true">▦</span><div className="makeup-shortcut-copy"><span className="teacher-form-eyebrow">YOUR TEACHING SCHEDULE</span><h2>Makeup classes <span>{loading?'…':scheduled.length}</span></h2><p>{error?'Schedule could not refresh.':loading?'Loading your schedule…':scheduled.length?'Replacement lessons are waiting in your schedule.':'You have no scheduled makeup classes.'}</p></div><Link className="makeup-view-button" to={`/${role}/makeup`}>View Makeup Classes <span aria-hidden="true">→</span></Link></section>;
  if(role==='teacher')return <TeacherMakeupSchedule search={search} rows={rows} loading={loading} error={error} busy={busy} onComplete={async row=>{setBusy(true);setError('');try{await api.put('/academy/makeup-classes/'+row._id+'/complete');setRows(previous=>previous.map(item=>item._id===row._id?{...item,displayStatus:'Completed'}:item));setRevision(v=>v+1);return true;}catch(e){setError(message(e));return false;}finally{setBusy(false);}}}/>;
  if(role==='admin')return <><TeacherMakeupSchedule admin filterOptions={makeupOptions} search={search} rows={rows} loading={loading} error={error} busy={busy} onCreate={()=>{setError('');setForm({});}} onReschedule={row=>{setError('');setForm(row);}} onCancel={row=>{if(window.confirm('Cancel the makeup class for '+row.lesson?.title+'? The instructor will see it as cancelled.'))mutate(()=>api.patch('/academy/makeup-classes/'+row._id,{status:'cancelled'}));}}/>{form&&<MakeupScheduleDialog row={form._id?form:null} lessons={lessons.filter(l=>!rows.some(r=>r.lesson?._id===l._id&&r.status!=='cancelled'))} busy={busy} error={error} onClose={()=>{setForm(null);setError('');}} onSave={(payload,id)=>mutate(()=>id?api.patch('/academy/makeup-classes/'+id,payload):api.post('/academy/makeup-classes',payload))}/>}</>;

  return <StudentMakeupSchedule rows={rows} loading={loading} error={error}/>;
}
