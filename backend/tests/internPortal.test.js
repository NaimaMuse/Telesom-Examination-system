const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {requiredDays, validateAttendance, summarize} = require('../services/internAttendanceService');
const Internship = require('../models/Internship');
const Attendance = require('../models/InternAttendance');
const Student = require('../models/Student');
const User = require('../models/User');
const auth = require('../middleware/authMiddleware');
const {authorizeRoles} = require('../middleware/roleMiddleware');

const placement = {
  _id:new mongoose.Types.ObjectId(),studentName:'Intern One',startDate:'2026-12-01',endDate:'2026-12-04',
  attendanceSchedule:[{day:2,startTime:'08:00',endTime:'16:00'},{day:4,startTime:'08:00',endTime:'16:00'}],
};
assert.equal(requiredDays(placement),2);
assert.equal(requiredDays({...placement,requiredDays:5}),5);
validateAttendance(placement,'2026-12-01','present',null,'2026-12-07');
assert.throws(() => validateAttendance(placement,'2026-12-02','present',null,'2026-12-07'), /attendance day/);
assert.throws(() => validateAttendance(placement,'2026-12-08','present',null,'2026-12-07'), /past date/);
assert.throws(() => validateAttendance(placement,'2026-12-01','invalid',null,'2026-12-07'), /status/);
assert.throws(() => validateAttendance(placement,'2026-12-05','present',null,'2026-12-07'), /within/);
validateAttendance(placement,'2026-12-05','present',{status:'absent',rescheduledDate:'2026-12-05'},'2026-12-07');
assert.throws(() => validateAttendance(placement,'2026-12-05','present',{status:'present',rescheduledDate:'2026-12-05'},'2026-12-07'), /no longer/);
assert.deepEqual(summarize(placement,[
  {status:'absent'},{status:'excused'},{status:'present'},{status:'late'},
]),{required:2,completed:2,remaining:0,percentage:50,absent:1,excused:1});
assert.equal(summarize(placement,[]).percentage,null);
assert(Attendance.schema.indexes().some(([fields,options]) => fields.date === 1 && options.unique));
assert(Attendance.schema.indexes().some(([fields,options]) => fields.makeupFor === 1 && options.unique));

auth.protect = (req,res,next) => {req.user = {_id:req.testUser,role:req.testRole || 'admin'};next();};
const adminRouter = require('../routes/internshipRoutes');
const portalRouter = require('../routes/internPortalRoutes');
mongoose.connection.transaction = async work => work({});
const internUser = new mongoose.Types.ObjectId();
const otherUser = new mongoose.Types.ObjectId();
const absenceId = new mongoose.Types.ObjectId();
const absent = {_id:absenceId,internship:placement._id,date:'2026-12-01',status:'absent',__v:0,async save(){this.__v++;}};
let saved;
Internship.findById = async () => placement;
Attendance.findOne = async filter => filter._id ? absent : null;
Attendance.prototype.save = async function () { saved = this;return this; };

function request(router, method, url, body = {}, role = 'admin', user = internUser) {
  const req = {method,url,originalUrl:url,body,headers:{},testRole:role,testUser:user,query:{}};
  return new Promise((resolve,reject) => {
    const res = {statusCode:200,status(value){this.statusCode=value;return this;},set(){return this;},json(data){resolve({status:this.statusCode,data});}};
    router.handle(req,res,error => {
      if (error) resolve({status:error.statusCode || res.statusCode,error});
      else reject(new Error('Route did not respond: ' + url));
    });
  });
}

(async () => {
  let response = await request(adminRouter,'PUT','/portal/' + placement._id + '/attendance',{
    date:'2026-12-01',status:'absent',
  });
  assert.equal(response.status,200);
  assert.equal(saved.status,'absent');
  assert.equal(String(saved.markedBy),String(internUser));

  response = await request(adminRouter,'PUT','/portal/' + placement._id + '/attendance',{
    date:'2026-12-01',status:'present',
  },'intern');
  assert.equal(response.status,403,'Interns cannot mark attendance');
  response = await request(adminRouter,'GET','/portal/' + placement._id,{},'student');
  assert.equal(response.status,403,'Students cannot read admin attendance');

  const replacement = new Date();
  replacement.setUTCDate(replacement.getUTCDate()+10);
  const replacementDate = replacement.toISOString().slice(0,10);
  response = await request(adminRouter,'PUT','/portal/' + placement._id + '/attendance/' + absenceId + '/reschedule',{
    date:replacementDate,version:0,
  });
  assert.equal(response.status,200);
  assert.equal(absent.rescheduledDate,replacementDate);
  response = await request(adminRouter,'PUT','/portal/' + placement._id + '/attendance/' + absenceId + '/reschedule',{
    date:replacementDate,version:0,
  });
  assert.equal(response.status,409,'Stale reschedules must be rejected');

  let scope;
  Internship.find = filter => {
    scope = filter;
    return {sort(){return this;},lean:async()=> String(filter.user) === String(internUser) ? [placement] : []};
  };
  Attendance.find = filter => {
    assert(Array.isArray(filter.internship.$in));
    return {sort(){return this;},lean:async()=>[]};
  };
  response = await request(portalRouter,'GET','/',{},'intern',internUser);
  assert.equal(response.data.internships.length,1);
  assert.equal(String(scope.user),String(internUser));
  response = await request(portalRouter,'GET','/',{},'intern',otherUser);
  assert.deepEqual(response.data.internships,[],'Interns cannot see another user’s placement');
  Student.findOne = () => ({select(){return this;},lean:async()=>({_id:absenceId})});
  response = await request(portalRouter,'GET','/',{},'student');
  assert.equal(String(scope.$or[1].student),String(absenceId),'Legacy student placements remain accessible');
  response = await request(portalRouter,'GET','/',{},'teacher');
  assert.equal(response.status,403);
  const intern = new User({name:'Intern One',email:'intern@example.com',role:'intern',password:'hashed-password'});
  await intern.validate();
  console.log('Intern portal tests passed: required days, attendance, makeup scheduling, duplicate indexes, concurrency and role/identity scoping.');
})().catch(error => {console.error(error);process.exitCode=1;});
