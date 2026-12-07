import { NavLink } from 'react-router-dom';
import TeachingIcon from './TeachingIcon';
import NotificationBell from './NotificationBell';
import AnnouncementCenter from './AnnouncementCenter';
import './AcademyHeader.css';

<<<<<<< HEAD
export default function AcademyHeader({role,user,avatar,onToggleMenu,onLogout,search,onSearch,pageTitle,onNotificationNavigate,internshipAccess=false}) {
  const roleName = {admin:'Admin',teacher:'Teacher',student:'Student',judge:'Judge',intern:'Intern'}[role] || 'User';
=======
export default function AcademyHeader({role,user,avatar,onToggleMenu,onLogout,search,onSearch,pageTitle,onNotificationNavigate}) {
  const roleName = {admin:'Admin',teacher:'Instructor',student:'Student',judge:'Judge',intern:'Intern'}[role] || 'User';
>>>>>>> 1381e74893529d0490e95830414b7488b71ba74d
  const accountName = role === 'admin' ? 'Telesom Academy' : user?.name || roleName;
  const searchHint = `Search ${pageTitle || 'this page'}…`;
  const initials = (role === 'admin' ? 'Telesom Academy' : user?.name || roleName).split(' ').filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase();
  const closeMenu = event => event.currentTarget.closest('details')?.removeAttribute('open');
  return <header className="dash-topbar academy-header">
    <div className="academy-header-brand"><button type="button" className="academy-menu-toggle" onClick={onToggleMenu} aria-label="Toggle sidebar"><TeachingIcon name="menu" size={22}/></button><label className="academy-header-search"><TeachingIcon name="search" size={19}/><input type="search" maxLength={200} aria-label={'Search '+pageTitle} placeholder={searchHint} value={search} onChange={event=>onSearch(event.target.value)}/></label></div>
    <div className="academy-header-actions">
      {(role === 'intern' || (role === 'student' && internshipAccess)) &&
        <NavLink to={role === 'student' ? '/student/internship' : '/intern'} className="academy-internship-portal" aria-label="Internship Portal"><TeachingIcon name="briefcase" size={18}/><span>Internship Portal</span></NavLink>}
      {!['judge','intern'].includes(role)&&<AnnouncementCenter key={`announcements:${user?._id || user?.id}`} role={role}/>}
      {!['judge','intern'].includes(role)&&<NotificationBell key={user?._id || user?.id} userId={user?._id || user?.id} onNavigate={onNotificationNavigate}/>}
      <details className="academy-account-menu"><summary><span className="academy-account-avatar">{avatar ? <img src={avatar} alt=""/> : initials}</span><span className="academy-account-identity"><strong className="academy-account-name">{accountName}</strong><small>{roleName}</small></span><span className="academy-account-chevron" aria-hidden="true">⌄</span></summary><div className="academy-account-options"><span className="academy-account-role">{roleName} account</span><NavLink to={role==='admin'?'/admin/profile':role==='judge'?'/judge/project-defenses':'/'+role+'/profile'} onClick={closeMenu}><TeachingIcon name="profile" size={16}/>{role==='admin'?'My Account':role==='judge'?'Assigned Evaluations':'My Profile'}</NavLink><button type="button" onClick={onLogout}><TeachingIcon name="arrow" size={16}/>Sign Out</button></div></details>
    </div>
  </header>;
}
