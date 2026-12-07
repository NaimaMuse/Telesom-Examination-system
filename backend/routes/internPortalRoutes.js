const express = require('express');
const Internship = require('../models/Internship');
const Student = require('../models/Student');
const Attendance = require('../models/InternAttendance');
const {protect} = require('../middleware/authMiddleware');
const {authorizeRoles} = require('../middleware/roleMiddleware');
const {asyncHandler} = require('../controllers/resourceController');
const {summarize} = require('../services/internAttendanceService');
const router = express.Router();
router.use(protect, authorizeRoles('intern','student'));
router.get('/', asyncHandler(async (req,res) => {
  const student = req.user.role === 'student' ? await Student.findOne({user:req.user._id}).select('_id').lean() : null;
  const filter = student ? {$or:[{user:req.user._id},{student:student._id}]} : {user:req.user._id};
  const internships = await Internship.find(filter).sort({startDate:-1}).lean();
  const attendance = await Attendance.find({internship:{$in:internships.map(row => row._id)}}).sort({date:-1}).lean();
  res.set('Cache-Control','no-store');
  res.json({internships:internships.map(row => {
    const rows = attendance.filter(entry => String(entry.internship) === String(row._id));
    return {...row, attendance:rows, summary:summarize(row,rows)};
  })});
}));
module.exports = router;
