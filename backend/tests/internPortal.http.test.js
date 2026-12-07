require('dotenv').config({path:require('path').join(__dirname,'../.env')});
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const Internship = require('../models/Internship');
const Attendance = require('../models/InternAttendance');
const {hashPassword} = require('../utils/passwords');
const generateToken = require('../utils/generateToken');
const {dayKey} = require('../services/internAttendanceService');

const dbName = 'telesom_intern_test_' + crypto.randomBytes(8).toString('hex');
let server;
let connected = false;

(async () => {
  assert(process.env.MONGODB_URI && process.env.JWT_SECRET,'Test requires the existing backend database configuration.');
  await mongoose.connect(process.env.MONGODB_URI,{dbName,serverSelectionTimeoutMS:8000});
  connected = true;
  assert.equal(mongoose.connection.name,dbName);
  await Promise.all([User.init(),Attendance.init()]);
  const {app} = require('../server');
  server = app.listen(0);
  await new Promise(resolve => server.on('listening',resolve));
  const root = 'http://127.0.0.1:' + server.address().port + '/api';
  const admin = await User.create({name:'Intern Test Admin',email:'admin@intern-test.example',role:'admin',password:await hashPassword('Intern-admin-test-123')});
  const adminToken = generateToken(admin._id,0);
  async function request(method,path,body,token = adminToken) {
    const response = await fetch(root + path,{
      method,headers:{'Content-Type':'application/json',Authorization:'Bearer ' + token},
      ...(body ? {body:JSON.stringify(body)} : {}),
    });
    return {status:response.status,data:await response.json()};
  }
  const today = dayKey();
  const yesterday = dayKey(new Date(Date.now()-86400000));
  const tomorrow = dayKey(new Date(Date.now()+86400000));
  const weekday = new Date(yesterday+'T12:00:00Z').getUTCDay();
  const payload = {
    name:'Test Intern',email:'intern@intern-test.example',password:'Intern-portal-test-123',
    placement:'IT Department',startDate:yesterday,endDate:yesterday,requiredDays:1,
    attendanceSchedule:[{day:weekday,startTime:'08:00',endTime:'16:00'}],
  };
  let response = await request('POST','/internships/portal/accounts',payload);
  assert.equal(response.status,201,JSON.stringify(response.data));
  const id = response.data.data._id;
  const intern = await User.findOne({email:payload.email});
  assert.equal(intern.role,'intern');
  response = await request('POST','/auth/login',{email:payload.email,password:payload.password,role:'portal'});
  assert.equal(response.status,200,JSON.stringify(response.data));
  assert.equal(response.data.user.role,'intern');
  const internToken = response.data.token;
  assert(internToken);
  response = await request('GET','/intern',null,internToken);
  assert.equal(response.data.internships[0]._id,id);
  assert.equal(response.data.internships[0].summary.required,1);
  response = await request('PUT','/internships/portal/'+id+'/attendance',{date:yesterday,status:'present'},internToken);
  assert.equal(response.status,403);
  response = await request('PUT','/internships/portal/'+id+'/attendance',{date:yesterday,status:'absent'});
  assert.equal(response.status,200,JSON.stringify(response.data));
  const absence = response.data.attendance;
  response = await request('PUT','/internships/portal/'+id+'/attendance/'+absence._id+'/reschedule',{date:today,version:absence.__v});
  assert.equal(response.status,200,JSON.stringify(response.data));
  response = await request('GET','/intern',null,internToken);
  assert.equal(response.data.internships[0].attendance[0].rescheduledDate,today);
  response = await request('PUT','/internships/portal/'+id+'/attendance',{date:today,status:'present',makeupFor:absence._id});
  assert.equal(response.status,200,JSON.stringify(response.data));
  response = await request('GET','/intern',null,internToken);
  assert.equal(response.data.internships[0].summary.completed,1);
  assert.equal(response.data.internships[0].summary.remaining,0);
  assert.equal(response.data.internships[0].attendance.length,2,'Original absence must remain');
  response = await request('PUT','/internships/portal/'+id+'/attendance',{date:tomorrow,status:'present'});
  assert.equal(response.status,400);
  const other = await User.create({name:'Other Intern',email:'other@intern-test.example',role:'intern',password:await hashPassword('Other-intern-test-123')});
  response = await request('GET','/intern',null,generateToken(other._id,0));
  assert.deepEqual(response.data.internships,[]);
  const studentUser = await User.create({name:'Dual Student',email:'dual@intern-test.example',role:'student',studentPasswordSet:true,password:await hashPassword('Student-test-123')});
  const student = await Student.create({user:studentUser._id,studentId:'INTERN-TEST-1',status:'active'});
  await Internship.create({student:student._id,studentName:studentUser.name,startDate:yesterday,endDate:today,attendanceSchedule:payload.attendanceSchedule});
  response = await request('GET','/intern',null,generateToken(studentUser._id,0));
  assert.equal(response.data.internships.length,1);
  console.log('Intern HTTP flow passed: account creation, login, admin attendance, rescheduling, makeup completion, legacy placement access and isolation.');
})().catch(error => {console.error(error);process.exitCode=1;}).finally(async () => {
  if(server) await new Promise(resolve => server.close(resolve));
  if(connected) {
    assert.equal(mongoose.connection.name,dbName);
    assert(/^telesom_intern_test_[a-f0-9]{16}$/.test(dbName));
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});
