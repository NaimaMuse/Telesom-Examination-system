const express = require('express');
const mongoose = require('mongoose');
const Internship = require('../models/Internship');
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
  if (entry) {
    if (String(entry.makeupFor || '') !== String(makeupFor || '')) fail('Another attendance entry already uses this date.',409);
    if (entry.rescheduledDate && !['absent','excused'].includes(status)) fail('This absence has a scheduled makeup day. Update that makeup day instead.');
    if (req.body.version !== entry.__v) fail('Attendance changed. Refresh and try again.',409);
    entry.set({status,note,markedBy:req.user._id});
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
