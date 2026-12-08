const express = require('express');
const mongoose = require('mongoose');
const {isObjectIdOrHexString} = mongoose;
const Internship = require('../models/Internship');
const Course = require('../models/Course');
const Attendance = require('../models/InternAttendance');
const User = require('../models/User');
const {hashPassword} = require('../utils/passwords');
const {asyncHandler} = require('../controllers/resourceController');
const {dayKey, validateAttendance, summarize} = require('../services/internAttendanceService');
const {validDate} = require('../services/teacherContractService');
const router = express.Router();
const fail = (message, statusCode = 400) => { throw Object.assign(new Error(message), {statusCode}); };

async function loadInternship(id, options = {}) {
  if (!mongoose.isValidObjectId(id)) fail('Choose a valid internship.');
  const record = await Internship.findById(id, null, options);
  if (!record) fail('Internship not found.',404);
  return record;
}

// Capture the response until all attendance and makeup changes have committed.
function attendanceWrite(handler) {
  return asyncHandler(async (req,res) => {
    let response;
    const work = async session => {
      req.internWriteOptions = session ? {session} : {};
      response = await handler(req);
    };
    try {
      await mongoose.connection.transaction(work);
    } catch (error) {
      if (error.code !== 20 && !error.message?.includes('Transaction numbers are only allowed')) throw error;
      await work();
    }
    res.json(response);
  });
}

router.post('/accounts', asyncHandler(async (req,res) => {
  const {name,email,password,placement,startDate,endDate,requiredDays,attendanceSchedule} = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (typeof name !== 'string' || !name.trim() || !normalizedEmail ||
      typeof placement !== 'string' || !placement.trim()) fail('Name, email and placement are required.');
  if (!validDate(startDate) || !validDate(endDate) || endDate < startDate) fail('Choose valid internship dates.');
  if (!Number.isInteger(requiredDays) || requiredDays < 1 || requiredDays > 36500) fail('Enter the required attendance days.');
  if (!Array.isArray(attendanceSchedule) || !attendanceSchedule.length) fail('Select at least one attendance day.');
  let user = await User.findOne({email:normalizedEmail});
  if (user && (!['student','intern'].includes(user.role) || !user.isActive)) fail('This email belongs to an unavailable account.',409);
  if (!user && (typeof password !== 'string' || password.length < 8 || password.length > 128)) {
    fail('New accounts need a password of 8–128 characters.');
  }
  const record = new Internship({
    studentName:name.trim(), placement:placement.trim(), startDate,endDate,requiredDays,
    totalDays:Math.round((Date.parse(endDate)-Date.parse(startDate))/86400000)+1,
    attendanceSchedule,
  });
  await record.validate();
  let created = false;
  try {
    if (!user) {
      user = await User.create({name:name.trim(),email:normalizedEmail,password:await hashPassword(password),role:'intern',isActive:true});
      created = true;
    }
    record.user = user._id;
    if (user.role === 'student') {
      const student = await require('../models/Student').findOne({user:user._id});
      if (!student) fail('Student profile not found.',404);
      record.student = student._id;
      record.studentName = user.name;
    }
    await record.save();
  } catch (error) {
    if (created) await User.deleteOne({_id:user._id});
    throw error;
  }
  res.status(201).json({success:true,data:record,accountCreated:created});
}));

router.get('/attendance-register', asyncHandler(async (req,res) => {
  const {date} = req.query;
  const courseId = req.query.course || '';
  if (!validDate(date)) fail('Select a valid attendance date.');
  if (courseId && !isObjectIdOrHexString(courseId)) fail('Select a valid course.');
  let courseScope = {};
  if (courseId) {
    const course = await Course.findById(courseId).select('title name courseCode').lean();
    if (!course) fail('Select a valid course.');
    const labels = [...new Set([course.title,course.name,course.courseCode].filter(Boolean))];
    const legacyLabels = labels.map(label => String(label).trim());
    courseScope = {$or:[
      {course:courseId},
      {course:{$in:[null]},$or:[{courseName:{$in:legacyLabels}},{placement:{$in:legacyLabels}}]},
    ]};
  }
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay();
  const active = await Internship.find({...courseScope,startDate:{$lte:date},endDate:{$gte:date}})
    .sort({courseName:1,studentName:1}).lean();
  const courseInternshipIds = courseId ? await Internship.distinct('_id',courseScope) : null;
  const makeupSources = courseId
    ? courseInternshipIds.length ? await Attendance.find({internship:{$in:courseInternshipIds},rescheduledDate:date}).lean() : []
    : await Attendance.find({rescheduledDate:date}).lean();
  const activeIds = new Set(active.map(row => String(row._id)));
  const extraIds = [...new Set(makeupSources.map(row => String(row.internship)).filter(id => !activeIds.has(id)))];
  const extra = extraIds.length ? await Internship.find({_id:{$in:extraIds}}).lean() : [];
  const internships = [...active,...extra];
  const ids = internships.map(row => row._id);
  const dayRows = await Attendance.find({internship:{$in:ids},date}).lean();
  const relevantSources = [...new Map([...makeupSources,...dayRows].map(row => [String(row._id),row])).values()];
  const makeupChildren = relevantSources.length
    ? await Attendance.find({makeupFor:{$in:relevantSources.map(row => row._id)}}).lean() : [];
  const dayByInternship = new Map(dayRows.filter(row => !row.makeupFor).map(row => [String(row.internship),row]));
  const childBySource = new Map(makeupChildren.map(row => [String(row.makeupFor),row]));
  const toAttendance = row => {
    if (!row) return null;
    const child = childBySource.get(String(row._id));
    return {
      _id:row._id,status:row.status,note:row.note||'',__v:row.__v,
      makeupFor:row.makeupFor,rescheduledDate:row.rescheduledDate||null,
      hasMakeup:Boolean(row.rescheduledDate),makeupDate:row.rescheduledDate||null,
      makeupPending:Boolean(row.rescheduledDate&&!child),makeupRecorded:Boolean(child),
      makeupCompleted:Boolean(child&&['present','late'].includes(child.status)),
    };
  };
  const records = [];
  for (const internship of active) {
    const entry = dayByInternship.get(String(internship._id));
    const scheduled = internship.attendanceSchedule?.some(slot => slot.day === weekday) || false;
    if (!scheduled && !entry) continue;
    records.push({
      key:String(internship._id)+':regular',internship:String(internship._id),date,isMakeup:false,
      studentName:internship.studentName,courseName:internship.courseName||internship.placement||'Unassigned',
      placement:internship.placement||'',attendance:toAttendance(entry),
    });
  }
  const internshipById = new Map(internships.map(row => [String(row._id),row]));
  for (const source of makeupSources) {
    const internship = internshipById.get(String(source.internship));
    if (!internship) continue;
    const child = childBySource.get(String(source._id));
    records.push({
      key:String(internship._id)+':makeup:'+String(source._id),internship:String(internship._id),date,isMakeup:true,
      studentName:internship.studentName,courseName:internship.courseName||internship.placement||'Unassigned',
      placement:internship.placement||'',sourceDate:source.date,makeupFor:String(source._id),attendance:toAttendance(child),
    });
  }
  records.sort((a,b)=>a.courseName.localeCompare(b.courseName)||a.studentName.localeCompare(b.studentName)||Number(a.isMakeup)-Number(b.isMakeup));
  res.set('Cache-Control','no-store');
  res.json({date,records});
}));

router.get('/:id', asyncHandler(async (req,res) => {
  const record = await loadInternship(req.params.id);
  const attendance = await Attendance.find({internship:record._id}).sort({date:-1}).lean();
  res.json({internship:record,attendance,summary:summarize(record,attendance)});
}));

router.put('/:id/attendance', attendanceWrite(async req => {
  const options = req.internWriteOptions;
  const internship = await loadInternship(req.params.id, options);
  const {date,status,note = '',makeupFor} = req.body;
  if (typeof note !== 'string' || note.length > 1000) fail('Notes must be at most 1,000 characters.');
  let source;
  if (makeupFor) {
    if (!mongoose.isValidObjectId(makeupFor)) fail('Invalid makeup day.');
    source = await Attendance.findOne({_id:makeupFor,internship:internship._id}, null, options);
    if (!source) fail('Original absence not found.',404);
  }
  validateAttendance(internship,date,status,source);
  const scheduled = await Attendance.findOne({internship:internship._id,rescheduledDate:date}, null, options);
  if (scheduled && String(scheduled._id) !== String(makeupFor)) fail('Record this day using its scheduled makeup entry.');
  let entry = await Attendance.findOne({internship:internship._id,date}, null, options);
  let cancelMakeup = false;
  if (entry) {
    if (String(entry.makeupFor || '') !== String(makeupFor || '')) fail('Another attendance entry already uses this date.',409);
    if (entry.rescheduledDate && !['absent','excused'].includes(status)) {
      if (status !== 'present' || req.body.cancelMakeup !== true) fail('Confirm cancellation of the scheduled makeup before marking Present.',409);
      if (await Attendance.exists({makeupFor:entry._id,status:{$in:['present','late']}})) fail('A completed makeup day cannot be cancelled.',409);
      cancelMakeup = true;
    }
    if (req.body.version !== entry.__v) fail('Attendance changed. Refresh and try again.',409);
    entry.set({status,note,markedBy:req.user._id,...(cancelMakeup?{rescheduledDate:undefined}:{})});
  } else {
    entry = new Attendance({internship:internship._id,date,status,note,markedBy:req.user._id,...(source ? {makeupFor:source._id} : {})});
  }
  if (source) {
    source.increment();
    await source.save(options);
  }
  await entry.save(options);
  return {success:true,attendance:entry};
}));

router.put('/:id/attendance/:attendanceId/reschedule', attendanceWrite(async req => {
  const options = req.internWriteOptions;
  const internship = await loadInternship(req.params.id, options);
  if (!mongoose.isValidObjectId(req.params.attendanceId)) fail('Invalid attendance record.');
  const entry = await Attendance.findOne({_id:req.params.attendanceId,internship:internship._id}, null, options);
  if (!entry) fail('Attendance not found.',404);
  if (!['absent','excused'].includes(entry.status)) fail('Only absent or excused days can be rescheduled.');
  const date = req.body.date;
  if (!validDate(date) || date <= entry.date || date < dayKey()) fail('Choose today or a future date after the missed day.');
  if (await Attendance.findOne({makeupFor:entry._id}, '_id', options)) fail('Attendance has already been recorded for this makeup. Reschedule the missed makeup entry instead.');
  if (await Attendance.findOne({internship:internship._id,date}, '_id', options)) fail('Attendance already exists for this date.');
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay();
  if (date >= internship.startDate && date <= internship.endDate &&
      internship.attendanceSchedule?.some(slot => slot.day === weekday)) {
    fail('Choose an additional day outside the regular internship schedule.');
  }
  if (req.body.version !== entry.__v) fail('This schedule changed. Refresh and try again.',409);
  if (entry.makeupFor) {
    const previous = await Attendance.findOne({_id:entry.makeupFor,internship:internship._id},null,options);
    if (previous?.rescheduledDate === entry.date) {
      previous.rescheduledDate = undefined;
      previous.increment();
      await previous.save(options);
    }
  }
  entry.rescheduledDate = date;
  await entry.save(options);
  return {success:true,attendance:entry};
}));

router.use((error,req,res,next) => {
  if (error.code === 11000 || error.name === 'VersionError') {
    return next(Object.assign(new Error('This attendance date was updated by another request. Refresh and try again.'),{statusCode:409}));
  }
  next(error);
});
module.exports = router;
