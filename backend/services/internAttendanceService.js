const {validDate} = require('./teacherContractService');

const fail = message => { throw Object.assign(new Error(message), {statusCode:400}); };
const dayKey = (now = new Date()) => new Date(now.getTime() + 3 * 3600000).toISOString().slice(0,10);

function requiredDays(internship) {
  if (internship.requiredDays) return internship.requiredDays;
  const days = new Set((internship.attendanceSchedule || []).map(slot => slot.day));
  let count = 0;
  for (let time = Date.parse(internship.startDate + 'T12:00:00Z');
    time <= Date.parse(internship.endDate + 'T12:00:00Z'); time += 86400000) {
    if (!days.size || days.has(new Date(time).getUTCDay())) count++;
  }
  return count;
}

function validateAttendance(internship, date, status, makeup, today = dayKey()) {
  if (!validDate(date) || date > today) fail('Choose today or a past date.');
  if (!['present','absent','late','excused'].includes(status)) fail('Choose a valid attendance status.');
  if (makeup) {
    if (!['absent','excused'].includes(makeup.status) || makeup.rescheduledDate !== date) {
      fail('This makeup day is no longer scheduled for that date.');
    }
    return;
  }
  if (date < internship.startDate || date > internship.endDate) fail('Date must be within the internship dates.');
  const days = (internship.attendanceSchedule || []).map(slot => slot.day);
  if (days.length && !days.includes(new Date(date + 'T12:00:00Z').getUTCDay())) fail('Choose an internship attendance day.');
}

function summarize(internship, attendance) {
  const completed = attendance.filter(row => ['present','late'].includes(row.status)).length;
  const target = requiredDays(internship);
  return {
    required:target, completed, remaining:Math.max(0,target-completed),
    percentage:attendance.length ? Math.round(completed / attendance.length * 100) : null,
    absent:attendance.filter(row => row.status === 'absent').length,
    excused:attendance.filter(row => row.status === 'excused').length,
  };
}
module.exports = {dayKey, requiredDays, validateAttendance, summarize};
