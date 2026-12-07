const mongoose = require('mongoose');
const {validDate} = require('../services/teacherContractService');

const schema = new mongoose.Schema({
  internship: {type:mongoose.Schema.Types.ObjectId, ref:'Internship', required:true},
  date: {type:String, required:true, validate:validDate},
  status: {type:String, enum:['present','absent','late','excused'], required:true},
  note: {type:String, trim:true, maxlength:1000, default:''},
  makeupFor: {type:mongoose.Schema.Types.ObjectId, ref:'InternAttendance'},
  rescheduledDate: {type:String, validate:value => !value || validDate(value)},
  markedBy: {type:mongoose.Schema.Types.ObjectId, ref:'User', required:true},
}, {timestamps:true, optimisticConcurrency:true});
schema.index({internship:1,date:1}, {unique:true});
schema.index({makeupFor:1}, {unique:true, partialFilterExpression:{makeupFor:{$type:'objectId'}}});
schema.index({internship:1,rescheduledDate:1}, {
  unique:true, partialFilterExpression:{rescheduledDate:{$type:'string'}},
});
module.exports = mongoose.model('InternAttendance', schema);
